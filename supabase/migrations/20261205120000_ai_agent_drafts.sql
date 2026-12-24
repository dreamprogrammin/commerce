-- ============================================================================
-- «Прокачать ИИ», агент, шаг 2: черновики текстов «На одобрение» (5 декабря 2026)
--
-- План агента согласован владельцем 4.12: каждый день агент берёт страницы на
-- 8–25 месте в Google с наибольшими показами (товары и разделы), пишет
-- черновик — описание и SEO-описание товара, SEO-текст и заголовок раздела —
-- и кладёт в список «На одобрение»: было / стало, по каким запросам писалось,
-- «Одобрить», «Отклонить», «Одобрить все». Решения владельца: 5 черновиков в
-- день, черновик ждёт решения 2 недели, бюджет агента $10 в месяц (журнал —
-- ai_agent_log из 20261204120000).
--
--   • ai_agent_drafts — черновик: страница, было (before) и стало (after) —
--     ключи это колонки products/categories; запросы, место, показы; токены.
--   • ai_agent_draft_decide — одобрить или отклонить. Одобрение пишет текст
--     на страницу, только если её не правили после черновика (иначе —
--     outdated, текст страницы не тронут).
--
-- Сам сайт до одобрения не меняется. Пишет сервер ключом сервиса после
-- requireAdmin. Прежние объекты не пересоздаются.
-- ============================================================================

-- ── 0. Проверка состояния ──────────────────────────────────────────────────
DO $$
BEGIN
  IF to_regclass('public.ai_agent_log') IS NULL OR to_regclass('public.ai_knowledge_phrases') IS NULL THEN
    RAISE EXCEPTION 'нет журнала агента — сначала 20261204120000_ai_knowledge_cleanup';
  END IF;
  IF to_regclass('public.ai_agent_drafts') IS NOT NULL OR to_regprocedure('public.ai_agent_draft_decide(bigint, boolean, uuid)') IS NOT NULL THEN
    RAISE EXCEPTION 'ai_agent_drafts уже есть — миграция применена?';
  END IF;
END $$;

-- ── 1. Черновики ───────────────────────────────────────────────────────────
CREATE TABLE public.ai_agent_drafts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- Решения ждём 2 недели (владелец, 4.12.2026), дальше — expired
  expires_at timestamptz NOT NULL DEFAULT now() + interval '14 days',
  page_kind text NOT NULL CHECK (page_kind IN ('product', 'category')),
  product_id uuid REFERENCES public.products(id) ON DELETE CASCADE,
  category_id uuid REFERENCES public.categories(id) ON DELETE CASCADE,
  -- Адрес страницы, как его видит Google (/catalog/products/…)
  page text NOT NULL CHECK (page ~ '^/'),
  -- pending — ждёт; approved — текст на сайте; rejected — отклонён (страница в очередь больше не идёт);
  -- expired — 2 недели без решения; outdated — страницу правили после черновика, текст не тронут
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'expired', 'outdated')),
  -- Было / стало: ключи — колонки страницы, только из списка ниже
  before jsonb NOT NULL,
  after jsonb NOT NULL,
  -- Запросы, по которым писалось: [{phrase, impressions, position}]
  queries jsonb NOT NULL DEFAULT '[]'::jsonb,
  impressions integer NOT NULL CHECK (impressions >= 0),
  position numeric(6, 2) NOT NULL CHECK (position > 0),
  -- Что поправить руками: длины, вырезанная разметка
  warnings jsonb NOT NULL DEFAULT '[]'::jsonb,
  model text NOT NULL,
  input_tokens integer NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens integer NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  cost_usd numeric(10, 4) NOT NULL DEFAULT 0 CHECK (cost_usd >= 0),
  decided_at timestamptz,
  decided_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  CONSTRAINT ai_agent_drafts_page_ref CHECK (
    (page_kind = 'product' AND product_id IS NOT NULL AND category_id IS NULL)
    OR (page_kind = 'category' AND category_id IS NOT NULL AND product_id IS NULL)
  ),
  -- Колонки страницы — только эти: у товара описание и SEO-описание, у раздела текст и заголовок
  CONSTRAINT ai_agent_drafts_fields CHECK (
    jsonb_typeof(after) = 'object' AND after <> '{}'::jsonb AND jsonb_typeof(before) = 'object'
    AND CASE page_kind
      WHEN 'product' THEN after - ARRAY['description', 'seo_description', 'meta_description'] = '{}'::jsonb
      ELSE after - ARRAY['seo_text', 'seo_title', 'meta_title'] = '{}'::jsonb
    END
  ),
  CONSTRAINT ai_agent_drafts_decided CHECK (
    (status <> 'pending' OR decided_at IS NULL) AND (status NOT IN ('approved', 'rejected') OR decided_at IS NOT NULL)
  )
);
COMMENT ON TABLE public.ai_agent_drafts IS
  '«Прокачать ИИ»: черновики текстов агента «На одобрение» — было / стало, запросы, цена (5.12.2026)';

-- Одна страница — один ждущий черновик
CREATE UNIQUE INDEX ai_agent_drafts_pending_product ON public.ai_agent_drafts (product_id) WHERE status = 'pending';
CREATE UNIQUE INDEX ai_agent_drafts_pending_category ON public.ai_agent_drafts (category_id) WHERE status = 'pending';
CREATE INDEX ai_agent_drafts_created ON public.ai_agent_drafts (created_at DESC);

ALTER TABLE public.ai_agent_drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_agent_drafts FROM anon, authenticated, service_role;
-- Удалять черновики незачем: решённые — история, по ней агент не берёт страницу повторно
GRANT SELECT, INSERT, UPDATE ON public.ai_agent_drafts TO service_role;

-- ── 2. Одобрить / отклонить ────────────────────────────────────────────────
-- Ответ: approved, rejected, outdated (страницу правили — не тронута), expired,
-- not-pending (уже решён), not-found.
CREATE FUNCTION public.ai_agent_draft_decide(p_id bigint, p_approve boolean, p_admin uuid)
RETURNS text
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_draft public.ai_agent_drafts%ROWTYPE;
  v_table text;
  v_target uuid;
  v_key text;
  v_same boolean;
  v_set text := '';
BEGIN
  SELECT * INTO v_draft FROM public.ai_agent_drafts WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 'not-found';
  END IF;
  IF v_draft.status <> 'pending' THEN
    RETURN 'not-pending';
  END IF;
  IF v_draft.expires_at < now() THEN
    UPDATE public.ai_agent_drafts SET status = 'expired' WHERE id = p_id;
    RETURN 'expired';
  END IF;
  IF NOT p_approve THEN
    UPDATE public.ai_agent_drafts SET status = 'rejected', decided_at = now(), decided_by = p_admin WHERE id = p_id;
    RETURN 'rejected';
  END IF;

  IF v_draft.page_kind = 'product' THEN
    v_table := 'products';
    v_target := v_draft.product_id;
  ELSE
    v_table := 'categories';
    v_target := v_draft.category_id;
  END IF;

  -- Колонки — только из списка (CHECK выше), значения — параметрами
  FOR v_key IN SELECT jsonb_object_keys(v_draft.after) LOOP
    IF v_key NOT IN ('description', 'seo_description', 'meta_description', 'seo_text', 'seo_title', 'meta_title') THEN
      RAISE EXCEPTION 'черновик % пишет чужую колонку %', p_id, v_key;
    END IF;
    EXECUTE format('SELECT %I IS NOT DISTINCT FROM $1 FROM public.%I WHERE id = $2 FOR UPDATE', v_key, v_table)
      INTO v_same USING v_draft.before ->> v_key, v_target;
    IF v_same IS DISTINCT FROM true THEN
      UPDATE public.ai_agent_drafts SET status = 'outdated' WHERE id = p_id;
      RETURN 'outdated';
    END IF;
    v_set := v_set || format('%I = $1 ->> %L, ', v_key, v_key);
  END LOOP;

  EXECUTE format('UPDATE public.%I SET %s updated_at = now() WHERE id = $2', v_table, v_set)
    USING v_draft.after, v_target;
  UPDATE public.ai_agent_drafts SET status = 'approved', decided_at = now(), decided_by = p_admin WHERE id = p_id;
  RETURN 'approved';
END $$;

COMMENT ON FUNCTION public.ai_agent_draft_decide(bigint, boolean, uuid) IS
  '«На одобрение»: одобрить (текст — на страницу, если её не правили после черновика) или отклонить (5.12.2026)';
REVOKE ALL ON FUNCTION public.ai_agent_draft_decide(bigint, boolean, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ai_agent_draft_decide(bigint, boolean, uuid) TO service_role;

-- ── 3. Проверка результата ─────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.ai_agent_drafts'::regclass) THEN
    RAISE EXCEPTION 'ai_agent_drafts без RLS';
  END IF;
  IF has_table_privilege('anon', 'public.ai_agent_drafts', 'SELECT') OR has_table_privilege('authenticated', 'public.ai_agent_drafts', 'SELECT')
     OR has_table_privilege('service_role', 'public.ai_agent_drafts', 'DELETE') OR NOT has_table_privilege('service_role', 'public.ai_agent_drafts', 'INSERT') THEN
    RAISE EXCEPTION 'права ai_agent_drafts не те';
  END IF;
  IF has_function_privilege('authenticated', 'public.ai_agent_draft_decide(bigint, boolean, uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.ai_agent_draft_decide(bigint, boolean, uuid)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.ai_agent_draft_decide(bigint, boolean, uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'ai_agent_draft_decide открыта не только серверу';
  END IF;
  IF (SELECT count(*) FROM pg_proc WHERE proname = 'ai_agent_draft_decide' AND pronamespace = 'public'::regnamespace) <> 1 THEN
    RAISE EXCEPTION 'ai_agent_draft_decide — не одна версия';
  END IF;
END $$;
