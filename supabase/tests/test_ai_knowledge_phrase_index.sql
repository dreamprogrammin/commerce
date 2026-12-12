-- Налив знаний ИИ укладывается в предел базы (миграция 20261213120000_ai_knowledge_phrase_index).
--
-- Только на ЛОКАЛЬНОЙ базе, где миграция уже применена:
--   docker exec -i supabase_db_gvsdevsvzgcivpphcuai psql -U postgres -X -At \
--     < supabase/tests/test_ai_knowledge_phrase_index.sql
-- До применения — тем же файлом, подключив миграцию перед ним в одной
-- транзакции (откат в конце снимет и её):
--   { echo 'BEGIN;'; cat supabase/migrations/20261213120000_ai_knowledge_phrase_index.sql \
--     supabase/tests/test_ai_knowledge_phrase_index.sql; } | docker exec -i … psql -U postgres -X -At
--
-- Проверка по времени — тем же пределом, что у PostgREST (statement_timeout 8 с
-- у authenticator): без индекса повторный налив 25 001 фразы поверх 20 000
-- идёт ~100 с и отменяется, с индексом — 2–3 с. Всё в одной транзакции с
-- откатом. Проваленная проверка останавливает прогон с текстом «ПРОВАЛ: …».

\set ON_ERROR_STOP 1
BEGIN;
SET LOCAL statement_timeout = 0;

CREATE FUNCTION pg_temp.ok(cond boolean, what text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  IF cond IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'ПРОВАЛ: %', what;
  END IF;
  RETURN 'ок  ' || what;
END $$;

-- Налив фраз «проба индекс 0…n-1» на одну страницу товара: итог функции и
-- сколько миллисекунд; отменён по пределу — так и сказано
CREATE FUNCTION pg_temp.pour(n integer, admin uuid, prod uuid) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  t timestamptz := clock_timestamp();
  r jsonb;
BEGIN
  r := public.ai_knowledge_save_search_console('2026-09-01', '2026-11-29', (
    SELECT jsonb_agg(jsonb_build_object('phrase', 'проба индекс ' || i, 'page', '/catalog/products/probe-ak-index',
      'page_kind', 'product', 'product_id', prod, 'impressions', 1 + i % 7, 'clicks', 0, 'position', 20))
    FROM generate_series(0, n - 1) i), admin);
  RETURN r || jsonb_build_object('ms', round(extract(epoch FROM clock_timestamp() - t) * 1000));
EXCEPTION WHEN query_canceled THEN
  RETURN jsonb_build_object('canceled', true, 'ms', round(extract(epoch FROM clock_timestamp() - t) * 1000));
END $$;

-- ── Данные ──────────────────────────────────────────────────────────────────
-- Счёт «новых» — по всему хранилищу: оно пустое на время проверки (откат вернёт)
DELETE FROM public.ai_knowledge_phrases;
DELETE FROM public.ai_knowledge_refreshes;

INSERT INTO auth.users (id, email) VALUES (gen_random_uuid(), 'ak-index-admin@example.test') RETURNING id AS admin_id \gset
INSERT INTO public.profiles (id) VALUES (:'admin_id') ON CONFLICT (id) DO NOTHING;
-- Роль меняет только администратор (protect_profile_role_update) — триггер на время выключен
ALTER TABLE public.profiles DISABLE TRIGGER USER;
UPDATE public.profiles SET role = 'admin' WHERE id = :'admin_id';
ALTER TABLE public.profiles ENABLE TRIGGER USER;
INSERT INTO public.products (name, slug, price) VALUES ('Проба индекса знаний', 'probe-ak-index-tovar', 1000) RETURNING id AS prod \gset

-- ── Индекс ──────────────────────────────────────────────────────────────────
SELECT pg_temp.ok(EXISTS (
  SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'ai_knowledge_phrases'
    AND indexname = 'ai_knowledge_phrases_source_phrase' AND indexdef LIKE '%(source, phrase)'),
  'индекс ai_knowledge_phrases (source, phrase) есть');

-- ── Первый налив: 20 000 новых — без предела, это подготовка ────────────────
SELECT pg_temp.pour(20000, :'admin_id', :'prod') AS first \gset
SELECT pg_temp.ok((:'first'::jsonb ->> 'phrases')::int = 20000 AND (:'first'::jsonb ->> 'new_phrases')::int = 20000,
                  format('первый налив — 20 000 фраз, все новые: %s', :'first'));

-- ── Повторный налив под пределом PostgREST: 25 001, из них 20 000 уже есть ──
SET LOCAL statement_timeout = '8s';
SELECT pg_temp.pour(25001, :'admin_id', :'prod') AS second \gset
SET LOCAL statement_timeout = 0;
SELECT pg_temp.ok(NOT (:'second'::jsonb ? 'canceled'),
                  format('налив 25 001 фразы поверх 20 000 укладывается в 8 с: %s', :'second'));
SELECT pg_temp.ok((:'second'::jsonb ->> 'phrases')::int = 25001 AND (:'second'::jsonb ->> 'new_phrases')::int = 5001
                  AND (:'second'::jsonb ->> 'pages')::int = 1,
                  format('итог тот же: 25 001 фраза, новых 5 001, страница одна: %s', :'second'));
SELECT pg_temp.ok((SELECT count(*) FROM public.ai_knowledge_phrases WHERE refresh_id = (:'second'::jsonb ->> 'refresh_id')::bigint) = 25001,
                  'все 25 001 — у нового обновления');

ROLLBACK;
