-- ============================================================================
-- «Прокачать ИИ», агент, шаг 1: чистка запросов без владельца (4 декабря 2026)
--
-- План агента согласован владельцем 4.12: после обновления из Google новые
-- запросы проходят правила без ИИ (чужие магазины, чужая письменность, набор
-- согласных, обрывки) и пакетом — дешёвую модель («опечатка / не про нас /
-- нормальный»). Отсеянное сразу в «Не использовать» с пометкой и причиной —
-- вернуть одной кнопкой (решение владельца: «прятать сразу»). Бюджет агента —
-- $10 в месяц.
--
--   • ai_knowledge_rules.source — кто положил: owner (руками), auto (правило),
--     ai (модель); reason — почему. Лимит 500 «не использовать» — только на
--     ручные.
--   • ai_knowledge_checks — запрос уже проверен: ok, stop (спрятан) или
--     returned (владелец вернул — второй раз не прячем). Один раз на запрос.
--   • ai_agent_log — журнал агента: что сделал, сколько токенов и денег.
--     Отсюда же — расход агента за месяц.
--
-- Пишет сервер ключом сервиса после requireAdmin. Прежние объекты не
-- пересоздаются: живая сборка без этой миграции работает как прежде.
-- ============================================================================

-- ── 0. Проверка состояния ──────────────────────────────────────────────────
DO $$
BEGIN
  IF to_regclass('public.ai_knowledge_rules') IS NULL OR to_regclass('public.ai_knowledge_phrases') IS NULL THEN
    RAISE EXCEPTION 'нет хранилища знаний — сначала 20261203120000_ai_knowledge';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'ai_knowledge_rules' AND column_name IN ('source', 'reason')) THEN
    RAISE EXCEPTION 'ai_knowledge_rules.source/reason уже есть — миграция применена?';
  END IF;
  IF to_regclass('public.ai_knowledge_checks') IS NOT NULL OR to_regclass('public.ai_agent_log') IS NOT NULL THEN
    RAISE EXCEPTION 'ai_knowledge_checks или ai_agent_log уже есть';
  END IF;
END $$;

-- ── 1. Кто спрятал запрос ──────────────────────────────────────────────────
ALTER TABLE public.ai_knowledge_rules
  ADD COLUMN source text NOT NULL DEFAULT 'owner' CONSTRAINT ai_knowledge_rules_source_check CHECK (source IN ('owner', 'auto', 'ai')),
  ADD COLUMN reason text CONSTRAINT ai_knowledge_rules_reason_check CHECK (reason IS NULL OR length(reason) BETWEEN 1 AND 200);
-- Правило для текстов пишет только владелец
ALTER TABLE public.ai_knowledge_rules
  ADD CONSTRAINT ai_knowledge_rules_rule_by_owner CHECK (kind = 'stop' OR source = 'owner');

COMMENT ON COLUMN public.ai_knowledge_rules.source IS
  'Кто положил: owner — владелец, auto — правило агента, ai — модель агента (4.12.2026)';
COMMENT ON COLUMN public.ai_knowledge_rules.reason IS
  'Почему агент спрятал запрос — показывается в «Не использовать»';

-- ── 2. Проверенные запросы ─────────────────────────────────────────────────
CREATE TABLE public.ai_knowledge_checks (
  phrase text PRIMARY KEY CHECK (length(phrase) BETWEEN 1 AND 200 AND phrase = btrim(phrase)),
  -- ok — годный; stop — спрятан агентом; returned — владелец вернул, больше не прятать
  verdict text NOT NULL CHECK (verdict IN ('ok', 'stop', 'returned')),
  checked_by text NOT NULL CHECK (checked_by IN ('auto', 'ai', 'owner')),
  reason text CHECK (reason IS NULL OR length(reason) BETWEEN 1 AND 200),
  checked_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.ai_knowledge_checks IS
  '«Прокачать ИИ»: запросы, которые агент уже проверил, — один раз на запрос (4.12.2026)';

-- ── 3. Журнал агента ───────────────────────────────────────────────────────
CREATE TABLE public.ai_agent_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  -- cleanup — чистка запросов; дальше шаги агента добавят свои
  task text NOT NULL CHECK (task ~ '^[a-z_]{3,40}$'),
  -- done — сделано; skipped — пропущено (нет денег, ключа); failed — ошибка
  status text NOT NULL CHECK (status IN ('done', 'skipped', 'failed')),
  summary text NOT NULL CHECK (length(summary) BETWEEN 1 AND 500),
  details jsonb,
  model text,
  input_tokens integer NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens integer NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  cost_usd numeric(10, 4) NOT NULL DEFAULT 0 CHECK (cost_usd >= 0),
  admin_id uuid REFERENCES auth.users(id) ON DELETE SET NULL
);
COMMENT ON TABLE public.ai_agent_log IS
  '«Прокачать ИИ»: журнал агента — что сделал, токены и $; расход за месяц — отсюда (4.12.2026)';
CREATE INDEX ai_agent_log_at ON public.ai_agent_log (at DESC);

ALTER TABLE public.ai_knowledge_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_agent_log ENABLE ROW LEVEL SECURITY;
-- Права по умолчанию Supabase дают ключу сервиса всё — журнал только дописывается
REVOKE ALL ON public.ai_knowledge_checks, public.ai_agent_log FROM anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ai_knowledge_checks TO service_role;
GRANT SELECT, INSERT ON public.ai_agent_log TO service_role;

-- ── 4. Проверка результата ─────────────────────────────────────────────────
DO $$
DECLARE
  v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['public.ai_knowledge_checks', 'public.ai_agent_log'] LOOP
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = v_table::regclass) THEN
      RAISE EXCEPTION '% без RLS', v_table;
    END IF;
    IF has_table_privilege('anon', v_table, 'SELECT') OR has_table_privilege('authenticated', v_table, 'SELECT') THEN
      RAISE EXCEPTION '% открыта не только серверу', v_table;
    END IF;
    IF NOT has_table_privilege('service_role', v_table, 'INSERT') THEN
      RAISE EXCEPTION 'ключ сервиса не пишет %', v_table;
    END IF;
  END LOOP;
  IF has_table_privilege('service_role', 'public.ai_agent_log', 'DELETE') OR has_table_privilege('service_role', 'public.ai_agent_log', 'UPDATE') THEN
    RAISE EXCEPTION 'журнал агента ключ сервиса не правит и не стирает';
  END IF;
  IF EXISTS (SELECT 1 FROM public.ai_knowledge_rules WHERE source <> 'owner') THEN
    RAISE EXCEPTION 'прежние правила должны остаться ручными';
  END IF;
END $$;
