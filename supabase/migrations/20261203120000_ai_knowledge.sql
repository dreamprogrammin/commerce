-- ============================================================================
-- «Прокачать ИИ»: хранилище знаний для текстов ИИ (3 декабря 2026)
--
-- Владелец 2–3.12: «отдельный раздел — прокачать ИИ, где можно вгрузить ему
-- данные и там же видеть, чему научился ИИ, чтобы он писал то, что хотят найти
-- клиенты»; «может для неё тогда сделать хранилище знаний?»; «мы это делаем,
-- чтобы ИИ писал более ориентированные тексты, чтобы попадать как можно лучше
-- в топ, и база знаний нужна для того, чтобы ИИ мог становиться умнее».
--
--   • ai_knowledge_refreshes — обновления из источника (сейчас — Search
--     Console): окно дат, сколько запросов и страниц, сколько из них новых.
--   • ai_knowledge_phrases — как ищут покупатели: запрос и страница сайта, на
--     которую Google по нему приводил, что это за страница (товар, раздел,
--     бренд) — с показами, кликами и средним местом за окно. Строка остаётся
--     и после того, как запрос выпал из окна: first_seen — когда хранилище его
--     узнало, refresh_id — последнее обновление, где он был. ИИ получает
--     только строки последнего обновления.
--   • ai_knowledge_rules — правила владельца («пиши так») и запросы «не
--     использовать».
--   • ai_knowledge_save_search_console — обновление целиком в одной
--     транзакции: запись обновления и запросов.
--
-- Таблицы закрыты RLS без политик: сервер читает их ключом сервиса после
-- requireAdmin; запросы пишет только функция ниже, кто обновил — параметром,
-- сверяется с profiles.role. Правила пишет сервер ключом сервиса. Прежние
-- объекты не трогаются: живая сборка с master этой миграции не замечает.
-- ============================================================================

-- ── 0. Проверка состояния ──────────────────────────────────────────────────
DO $$
BEGIN
  IF to_regclass('public.ai_knowledge_refreshes') IS NOT NULL
     OR to_regclass('public.ai_knowledge_phrases') IS NOT NULL
     OR to_regclass('public.ai_knowledge_rules') IS NOT NULL THEN
    RAISE EXCEPTION 'хранилище знаний ИИ уже есть — миграция применена?';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc
             WHERE pronamespace = 'public'::regnamespace AND proname = 'ai_knowledge_save_search_console') THEN
    RAISE EXCEPTION 'ai_knowledge_save_search_console уже есть';
  END IF;
  IF to_regprocedure('public.search_console_key_get()') IS NULL THEN
    RAISE EXCEPTION 'нет search_console_key_get() — сначала 20261202120000_search_console_key';
  END IF;
END $$;

-- ── 1. Таблицы ─────────────────────────────────────────────────────────────
CREATE TABLE public.ai_knowledge_refreshes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source text NOT NULL CHECK (source IN ('search_console')),
  window_start date NOT NULL,
  window_end date NOT NULL CHECK (window_end >= window_start),
  -- Разных запросов и страниц в обновлении; new_phrases — запросов, которых
  -- хранилище до него не знало
  phrases integer NOT NULL DEFAULT 0 CHECK (phrases >= 0),
  pages integer NOT NULL DEFAULT 0 CHECK (pages >= 0),
  new_phrases integer NOT NULL DEFAULT 0 CHECK (new_phrases >= 0),
  requested_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.ai_knowledge_refreshes IS
  '«Прокачать ИИ»: обновления хранилища знаний из Search Console (3.12.2026)';

CREATE TABLE public.ai_knowledge_phrases (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source text NOT NULL CHECK (source IN ('search_console')),
  -- Нижний регистр и одиночные пробелы — приводит сервер
  phrase text NOT NULL CHECK (length(phrase) BETWEEN 1 AND 200 AND phrase = btrim(phrase)),
  -- Путь страницы сайта без хоста, «/» — главная
  page text NOT NULL CHECK (length(page) BETWEEN 1 AND 500),
  page_kind text NOT NULL CHECK (page_kind IN ('home', 'catalog', 'category', 'category-brand', 'brand', 'brands', 'product', 'other')),
  -- Страница товара — его раздел и бренд; раздел · бренд — оба
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  category_id uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  brand_id uuid REFERENCES public.brands(id) ON DELETE SET NULL,
  impressions integer NOT NULL CHECK (impressions >= 0),
  clicks integer NOT NULL CHECK (clicks >= 0),
  position numeric(6, 2) CHECK (position > 0),
  first_seen date NOT NULL DEFAULT current_date,
  last_seen date NOT NULL DEFAULT current_date,
  refresh_id bigint NOT NULL REFERENCES public.ai_knowledge_refreshes(id),
  UNIQUE (source, page, phrase)
);
COMMENT ON TABLE public.ai_knowledge_phrases IS
  '«Прокачать ИИ»: как ищут покупатели — запрос, страница сайта, показы, клики, место (3.12.2026)';

CREATE INDEX ai_knowledge_phrases_refresh ON public.ai_knowledge_phrases (refresh_id);
CREATE INDEX ai_knowledge_phrases_category ON public.ai_knowledge_phrases (category_id) WHERE category_id IS NOT NULL;
CREATE INDEX ai_knowledge_phrases_brand ON public.ai_knowledge_phrases (brand_id) WHERE brand_id IS NOT NULL;
CREATE INDEX ai_knowledge_phrases_product ON public.ai_knowledge_phrases (product_id) WHERE product_id IS NOT NULL;

CREATE TABLE public.ai_knowledge_rules (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- rule — правило для текстов ИИ; stop — запрос, который ИИ не получает
  kind text NOT NULL CHECK (kind IN ('rule', 'stop')),
  text text NOT NULL CHECK (length(text) BETWEEN 1 AND 500 AND text = btrim(text)),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (kind, text)
);
COMMENT ON TABLE public.ai_knowledge_rules IS
  '«Прокачать ИИ»: правила владельца для текстов ИИ и запросы «не использовать» (3.12.2026)';

ALTER TABLE public.ai_knowledge_refreshes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_knowledge_phrases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_knowledge_rules ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_knowledge_refreshes, public.ai_knowledge_phrases, public.ai_knowledge_rules FROM anon, authenticated;
-- Запросы и обновления пишет только функция ниже; правила — сервер
REVOKE ALL ON public.ai_knowledge_refreshes, public.ai_knowledge_phrases FROM service_role;
GRANT SELECT ON public.ai_knowledge_refreshes, public.ai_knowledge_phrases TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ai_knowledge_rules TO service_role;

-- ── 2. Обновление из Search Console ────────────────────────────────────────
-- p_rows — [{phrase, page, page_kind, product_id, category_id, brand_id,
-- impressions, clicks, position}]; запрос и страница — один раз (сервер
-- складывает повторы). Ссылка на товар, раздел или бренд, удалённый между
-- чтением и записью, — без ссылки.
CREATE FUNCTION public.ai_knowledge_save_search_console(p_window_start date, p_window_end date, p_rows jsonb, p_admin uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_refresh bigint;
  v_phrases integer;
  v_pages integer;
  v_new integer;
BEGIN
  IF p_admin IS NULL OR NOT EXISTS (SELECT 1 FROM profiles WHERE id = p_admin AND role = 'admin') THEN
    RAISE EXCEPTION 'Обновлять знания ИИ может только администратор';
  END IF;
  IF p_window_start IS NULL OR p_window_end IS NULL OR p_window_end < p_window_start
     OR p_window_end - p_window_start > 500 THEN
    RAISE EXCEPTION 'Неверное окно дат';
  END IF;
  IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(p_rows) > 50000 THEN
    RAISE EXCEPTION 'Неверный список запросов';
  END IF;

  INSERT INTO ai_knowledge_refreshes (source, window_start, window_end, requested_by)
  VALUES ('search_console', p_window_start, p_window_end, p_admin)
  RETURNING id INTO v_refresh;

  -- Подзапросы WITH видят таблицу до вставки: «новые» — те, которых не было
  WITH incoming AS (
    SELECT DISTINCT ON (r.page, r.phrase)
      r.phrase, r.page, r.page_kind, r.product_id, r.category_id, r.brand_id,
      r.impressions, r.clicks, round(r.position, 2) AS position
    FROM jsonb_to_recordset(p_rows) AS r(phrase text, page text, page_kind text, product_id uuid,
                                         category_id uuid, brand_id uuid, impressions integer,
                                         clicks integer, position numeric)
    ORDER BY r.page, r.phrase, r.impressions DESC
  ), saved AS (
    INSERT INTO ai_knowledge_phrases (source, phrase, page, page_kind, product_id, category_id, brand_id,
                                      impressions, clicks, position, refresh_id)
    SELECT 'search_console', i.phrase, i.page, i.page_kind,
           (SELECT p.id FROM products p WHERE p.id = i.product_id),
           (SELECT c.id FROM categories c WHERE c.id = i.category_id),
           (SELECT b.id FROM brands b WHERE b.id = i.brand_id),
           i.impressions, i.clicks, i.position, v_refresh
    FROM incoming i
    ON CONFLICT (source, page, phrase) DO UPDATE
      SET page_kind = EXCLUDED.page_kind,
          product_id = EXCLUDED.product_id,
          category_id = EXCLUDED.category_id,
          brand_id = EXCLUDED.brand_id,
          impressions = EXCLUDED.impressions,
          clicks = EXCLUDED.clicks,
          position = EXCLUDED.position,
          last_seen = current_date,
          refresh_id = EXCLUDED.refresh_id
    RETURNING 1
  )
  SELECT count(DISTINCT i.phrase), count(DISTINCT i.page),
         count(DISTINCT i.phrase) FILTER (WHERE NOT EXISTS (
           SELECT 1 FROM ai_knowledge_phrases p WHERE p.source = 'search_console' AND p.phrase = i.phrase))
  INTO v_phrases, v_pages, v_new
  FROM incoming i;

  UPDATE ai_knowledge_refreshes SET phrases = v_phrases, pages = v_pages, new_phrases = v_new WHERE id = v_refresh;

  RETURN jsonb_build_object('refresh_id', v_refresh, 'phrases', v_phrases, 'pages', v_pages, 'new_phrases', v_new);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.ai_knowledge_save_search_console(date, date, jsonb, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ai_knowledge_save_search_console(date, date, jsonb, uuid) TO service_role;

-- ── 3. Проверка прав ───────────────────────────────────────────────────────
DO $$
DECLARE
  v_fn text := 'public.ai_knowledge_save_search_console(date, date, jsonb, uuid)';
  v_table text;
BEGIN
  IF (SELECT count(*) FROM pg_proc
      WHERE pronamespace = 'public'::regnamespace AND proname = 'ai_knowledge_save_search_console') <> 1 THEN
    RAISE EXCEPTION 'ai_knowledge_save_search_console не одна';
  END IF;
  IF has_function_privilege('anon', v_fn, 'EXECUTE') OR has_function_privilege('authenticated', v_fn, 'EXECUTE') THEN
    RAISE EXCEPTION 'функция % открыта не только ключу сервиса', v_fn;
  END IF;
  IF NOT has_function_privilege('service_role', v_fn, 'EXECUTE') THEN
    RAISE EXCEPTION 'у ключа сервиса нет %', v_fn;
  END IF;
  FOREACH v_table IN ARRAY ARRAY['public.ai_knowledge_refreshes', 'public.ai_knowledge_phrases', 'public.ai_knowledge_rules'] LOOP
    IF has_table_privilege('anon', v_table, 'SELECT') OR has_table_privilege('authenticated', v_table, 'SELECT')
       OR has_table_privilege('anon', v_table, 'INSERT') OR has_table_privilege('authenticated', v_table, 'INSERT') THEN
      RAISE EXCEPTION '% открыта не только серверу', v_table;
    END IF;
    IF NOT has_table_privilege('service_role', v_table, 'SELECT') THEN
      RAISE EXCEPTION 'ключ сервиса не читает %', v_table;
    END IF;
  END LOOP;
  IF has_table_privilege('service_role', 'public.ai_knowledge_phrases', 'INSERT') THEN
    RAISE EXCEPTION 'запросы пишет только ai_knowledge_save_search_console';
  END IF;
  IF NOT has_table_privilege('service_role', 'public.ai_knowledge_rules', 'INSERT') THEN
    RAISE EXCEPTION 'ключ сервиса не пишет правила';
  END IF;
END $$;
