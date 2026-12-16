-- «Золотые эталоны» (миграция 20261216130000_ai_gold_examples).
--
-- Только на ЛОКАЛЬНОЙ базе:
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -X -At \
--     -f supabase/tests/test_ai_gold_examples.sql
-- До применения — `BEGIN; \i <миграция> \i <этот файл>`. Всё откатывается.
--
-- Владелец 16.12.2026: Писатель и Описатель учатся на лучших текстах — перед
-- текстом берут два случайных активных эталона того же вида.

\set ON_ERROR_STOP 1
BEGIN;

CREATE FUNCTION pg_temp.ok(cond boolean, what text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  IF cond IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'ПРОВАЛ: %', what;
  END IF;
  RETURN 'ок  ' || what;
END $$;
-- Вставка падает с нужным кодом ошибки
CREATE FUNCTION pg_temp.fails(p_sql text, p_state text) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN false;
EXCEPTION WHEN OTHERS THEN
  RETURN SQLSTATE = p_state;
END $$;

-- ── 0. Таблица и доступ ─────────────────────────────────────────────────────
SELECT pg_temp.ok(to_regclass('public.ai_gold_examples') IS NOT NULL, 'таблица эталонов есть');
SELECT pg_temp.ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.ai_gold_examples'::regclass), 'RLS включён');
SELECT pg_temp.ok(NOT has_table_privilege('anon', 'public.ai_gold_examples', 'SELECT')
                  AND NOT has_table_privilege('authenticated', 'public.ai_gold_examples', 'SELECT')
                  AND NOT has_table_privilege('authenticated', 'public.ai_gold_examples', 'INSERT'),
                  'витрина и вошедшие эталонов не видят и не пишут');
SELECT pg_temp.ok(has_table_privilege('service_role', 'public.ai_gold_examples', 'INSERT')
                  AND has_function_privilege('service_role', 'public.get_random_gold_examples(text, integer)', 'EXECUTE'),
                  'сервер админки пишет эталоны и зовёт выборку');
SELECT pg_temp.ok(NOT has_function_privilege('anon', 'public.get_random_gold_examples(text, integer)', 'EXECUTE')
                  AND NOT has_function_privilege('authenticated', 'public.get_random_gold_examples(text, integer)', 'EXECUTE'),
                  'выборку эталонов витрина звать не может');

-- ── 1. Что не ляжет ─────────────────────────────────────────────────────────
SELECT pg_temp.ok(pg_temp.fails($$INSERT INTO public.ai_gold_examples (entity_type, entity_name, body_text) VALUES ('blog', 'Статья', '<p>т</p>')$$, '23514'),
                  'вид — только товар, раздел или бренд');
SELECT pg_temp.ok(pg_temp.fails($$INSERT INTO public.ai_gold_examples (entity_type, entity_name, meta_title, body_text) VALUES ('product', 'Пусто', ' ', '')$$, '23514'),
                  'эталон без текста не ляжет');
SELECT pg_temp.ok(pg_temp.fails($$INSERT INTO public.ai_gold_examples (entity_type, entity_name, body_text) VALUES ('product', '  ', '<p>т</p>')$$, '23514'),
                  'эталон без имени не ляжет');

-- ── 2. Выборка для промпта ──────────────────────────────────────────────────
INSERT INTO public.ai_gold_examples (entity_type, entity_name, meta_description, body_text, is_active) VALUES
  ('product', 'Эталон товара 1', 'SEO 1', '<p>Текст 1</p>', true),
  ('product', 'Эталон товара 2', 'SEO 2', '<p>Текст 2</p>', true),
  ('product', 'Эталон товара 3', 'SEO 3', '<p>Текст 3</p>', true),
  ('product', 'Выключенный эталон', 'SEO 4', '<p>Текст 4</p>', false),
  ('category', 'Эталон раздела', NULL, '<p>Раздел</p>', true);

SELECT pg_temp.ok((SELECT count(*) FROM public.get_random_gold_examples('product')) = 2, 'по умолчанию — два эталона');
SELECT pg_temp.ok((SELECT bool_and(entity_type = 'product' AND is_active) FROM public.get_random_gold_examples('product', 5)),
                  'только нужного вида и только активные');
SELECT pg_temp.ok((SELECT count(*) FROM public.get_random_gold_examples('product', 50)) = 3, 'выключенный не идёт: активных товаров три');
SELECT pg_temp.ok((SELECT count(*) FROM public.get_random_gold_examples('product', 0)) = 0
                  AND (SELECT count(*) FROM public.get_random_gold_examples('product', -3)) = 0, 'ноль и меньше — пусто');
SELECT pg_temp.ok((SELECT entity_name FROM public.get_random_gold_examples('category')) = 'Эталон раздела', 'раздел — свои эталоны');
SELECT pg_temp.ok((SELECT count(*) FROM public.get_random_gold_examples('brand')) = 0, 'эталонов бренда нет — пусто, без ошибки');

-- Больше пяти не отдаёт: промпт не растёт
INSERT INTO public.ai_gold_examples (entity_type, entity_name, body_text)
SELECT 'category', 'Раздел ' || g, '<p>р</p>' FROM generate_series(1, 6) g;
SELECT pg_temp.ok((SELECT count(*) FROM public.get_random_gold_examples('category', 50)) = 5, 'не больше пяти за раз');

-- Случайные: за 40 вызовов по одному выпадают разные. Лимит зависит от g —
-- иначе планировщик позовёт функцию один раз и раздаст результат всем строкам
SELECT pg_temp.ok((SELECT count(DISTINCT r.id) FROM generate_series(1, 40) g, LATERAL public.get_random_gold_examples('product', 1 + 0 * g) r) >= 2,
                  'эталоны случайные, не одни и те же');

-- ── 3. Один черновик — один эталон ──────────────────────────────────────────
WITH d AS (
  INSERT INTO public.ai_agent_drafts (page_kind, category_id, page, before, after, impressions, position, model)
  SELECT 'category', id, '/catalog/test-gold', '{}'::jsonb, '{"seo_text": "<p>Черновик</p>"}'::jsonb, 30, 12, 'test'
  FROM public.categories ORDER BY id LIMIT 1
  RETURNING id
)
SELECT id AS draft FROM d \gset
INSERT INTO public.ai_gold_examples (entity_type, entity_name, body_text, source_draft_id)
VALUES ('category', 'Из черновика', '<p>Черновик</p>', :draft);
SELECT pg_temp.ok(pg_temp.fails(format($$INSERT INTO public.ai_gold_examples (entity_type, entity_name, body_text, source_draft_id) VALUES ('category', 'Ещё раз', '<p>Черновик</p>', %s)$$, :draft), '23505'),
                  'тот же черновик второй раз в эталоны не ляжет');

ROLLBACK;
