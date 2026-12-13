-- Выдача Google по фразам (миграция 20261213140000_market_phrase_checks).
--
-- Только на ЛОКАЛЬНОЙ базе, где миграция уже применена:
--   docker exec -i supabase_db_gvsdevsvzgcivpphcuai psql -U postgres -X -At \
--     < supabase/tests/test_market_phrase_checks.sql
-- До применения — тем же файлом, подключив миграцию перед ним в одной
-- транзакции (откат в конце снимет и её):
--   { echo 'BEGIN;'; cat supabase/migrations/20261213140000_market_phrase_checks.sql \
--     supabase/tests/test_market_phrase_checks.sql; } | docker exec -i … psql -U postgres -X -At
--
-- Всё в одной транзакции с откатом. Проваленная проверка останавливает прогон
-- с текстом «ПРОВАЛ: …».

\set ON_ERROR_STOP 1
BEGIN;

CREATE FUNCTION pg_temp.ok(cond boolean, what text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  IF cond IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'ПРОВАЛ: %', what;
  END IF;
  RETURN 'ок  ' || what;
END $$;

-- Команда отказана базой — каким кодом; прошла — NULL. Роль и след команды
-- снимает откат вложенной транзакции: исключение здесь бывает всегда
CREATE FUNCTION pg_temp.refused(cmd text, as_role text DEFAULT NULL) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  IF as_role IS NOT NULL THEN
    EXECUTE format('SET LOCAL ROLE %I', as_role);
  END IF;
  EXECUTE cmd;
  RAISE EXCEPTION USING errcode = 'P0099';
EXCEPTION
  WHEN SQLSTATE 'P0099' THEN RETURN NULL;
  WHEN OTHERS THEN RETURN SQLSTATE;
END $$;

-- ── Таблица ─────────────────────────────────────────────────────────────────
SELECT pg_temp.ok(to_regclass('public.market_phrase_checks') IS NOT NULL, 'таблица есть');
SELECT pg_temp.ok(
  (SELECT string_agg(column_name, ',' ORDER BY ordinal_position) FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'market_phrase_checks')
  = 'phrase,checked_at,total,shops,results,related,questions,cost,requested_by',
  'колонки на месте');
SELECT pg_temp.ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.market_phrase_checks'::regclass), 'RLS включена');

-- ── Доступ: витрине и браузеру админки — нет, серверу — да ──────────────────
SELECT pg_temp.ok(NOT has_table_privilege('anon', 'public.market_phrase_checks', 'SELECT'), 'anon не читает');
SELECT pg_temp.ok(NOT has_table_privilege('authenticated', 'public.market_phrase_checks', 'SELECT'), 'authenticated не читает');
SELECT pg_temp.ok(NOT has_table_privilege('authenticated', 'public.market_phrase_checks', 'INSERT'), 'authenticated не пишет');
SELECT pg_temp.ok(has_table_privilege('service_role', 'public.market_phrase_checks', 'INSERT,SELECT,UPDATE,DELETE'), 'service_role пишет и читает');

SELECT pg_temp.ok(pg_temp.refused($$SELECT count(*) FROM public.market_phrase_checks$$, 'authenticated') = '42501', 'вошедший пользователь — permission denied');
SELECT pg_temp.ok(pg_temp.refused($$SELECT count(*) FROM public.market_phrase_checks$$, 'anon') = '42501', 'аноним — permission denied');
SELECT pg_temp.ok(pg_temp.refused($$SELECT count(*) FROM public.market_phrase_checks$$, 'service_role') IS NULL, 'сервер читает');

-- ── Запись сервера ──────────────────────────────────────────────────────────
SET LOCAL ROLE service_role;
INSERT INTO public.market_phrase_checks (phrase, total, shops, results, related, questions, cost)
VALUES ('робот собака проба', 10, 7,
  '[{"position": 1, "domain": "kaspi.kz", "url": "https://kaspi.kz/shop/p/x", "title": "Робот-собака", "shop": true}]',
  '{робот собака на пульте}', '{Сколько стоит робот собака?}', 0.002);
RESET ROLE;
SELECT pg_temp.ok((SELECT shops = 7 AND results -> 0 ->> 'domain' = 'kaspi.kz' AND checked_at = now() AND requested_by IS NULL
  FROM public.market_phrase_checks WHERE phrase = 'робот собака проба'), 'сервер записал выдачу');

-- Повтор через 30 дней — той же строкой
SET LOCAL ROLE service_role;
INSERT INTO public.market_phrase_checks (phrase, total, shops, cost) VALUES ('робот собака проба', 10, 3, 0.002)
ON CONFLICT (phrase) DO UPDATE SET total = excluded.total, shops = excluded.shops, results = excluded.results,
  related = excluded.related, questions = excluded.questions, cost = excluded.cost, checked_at = excluded.checked_at;
RESET ROLE;
SELECT pg_temp.ok((SELECT count(*) = 1 AND min(shops) = 3 AND min(results::text) = '[]' FROM public.market_phrase_checks WHERE phrase = 'робот собака проба'),
  'повтор — та же строка, новая выдача');

-- ── Ограничения ─────────────────────────────────────────────────────────────
SELECT pg_temp.ok(pg_temp.refused($$INSERT INTO public.market_phrase_checks (phrase, total, shops) VALUES ('проба много', 3, 4)$$) = '23514',
  'магазинов больше, чем результатов, — отказ');
SELECT pg_temp.ok(pg_temp.refused($$INSERT INTO public.market_phrase_checks (phrase, total, shops) VALUES (' проба пробел', 1, 0)$$) = '23514',
  'фраза с пробелом по краю — отказ');
SELECT pg_temp.ok(pg_temp.refused($$INSERT INTO public.market_phrase_checks (phrase, total, shops) VALUES ('я', 1, 0)$$) = '23514',
  'фраза короче 2 знаков — отказ');
SELECT pg_temp.ok(pg_temp.refused($$INSERT INTO public.market_phrase_checks (phrase, total, shops, results) VALUES ('проба объект', 1, 0, '{}')$$) = '23514',
  'результаты не списком — отказ');
SELECT pg_temp.ok(pg_temp.refused($$INSERT INTO public.market_phrase_checks (phrase, total, shops) VALUES ('проба минус', -1, 0)$$) = '23514',
  'отрицательное число результатов — отказ');

ROLLBACK;
