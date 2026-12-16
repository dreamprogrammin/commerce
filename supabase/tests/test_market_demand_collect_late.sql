-- Страховка сборщика спроса (миграция 20261216120000_market_demand_collect_late).
--
-- Только на ЛОКАЛЬНОЙ базе:
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -X -At \
--     -f supabase/tests/test_market_demand_collect_late.sql
-- До применения — `BEGIN; \i <миграция> \i <этот файл>`. Всё откатывается.
--
-- 15.12.2026 на бою: Оценщик отправил заявку спроса в 06:18 UTC, админку
-- закрыли и открыли в 16:20 — ответ уже стёрт (pg_net.ttl — 6 ч), заявка
-- «Ответа от DataForSEO нет». Забирать ответы круглые сутки было некому:
-- cron «Market Demand Collect» работает только 5-го числа, 04:00–06:59 UTC.

\set ON_ERROR_STOP 1
BEGIN;

CREATE FUNCTION pg_temp.ok(cond boolean, what text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  IF cond IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'ПРОВАЛ: %', what;
  END IF;
  RETURN 'ок  ' || what;
END $$;
-- Ответ «Узнать спрос»: p_n фраз с числами
CREATE FUNCTION pg_temp.reply(p_tag text, p_n integer) RETURNS text LANGUAGE sql AS $$
  SELECT jsonb_build_object('status_code', 20000, 'cost', 0.09, 'tasks', jsonb_build_array(jsonb_build_object(
    'status_code', 20000, 'status_message', 'Ok.', 'result', jsonb_agg(jsonb_build_object(
      'keyword', 'страховка ' || p_tag || ' ' || g, 'search_volume', 100 + g, 'competition_index', 10, 'cpc', 0.5,
      'monthly_searches', jsonb_build_array(jsonb_build_object('year', 2026, 'month', 11, 'search_volume', 100 + g)))))))::text
  FROM generate_series(1, p_n) g
$$;
-- Заявка Оценщика, ушедшая p_age назад; ответ DataForSEO уже лежит у pg_net
CREATE FUNCTION pg_temp.sent(p_id bigint, p_content text, p_age interval) RETURNS bigint LANGUAGE sql AS $$
  WITH resp AS (
    INSERT INTO net._http_response (id, status_code, content, timed_out, error_msg, created)
    VALUES (p_id, 200, p_content, false, NULL, now() - p_age + interval '1 minute') RETURNING id
  )
  INSERT INTO public.market_demand_runs (kind, status, scheduled, keywords_sent, request_id, requested_at)
  SELECT 'offers', 'pending', false, 3, id, now() - p_age FROM resp RETURNING id
$$;

-- 0) Ответы забирает планировщик круглые сутки, а не только 5-го числа
SELECT pg_temp.ok(EXISTS (SELECT 1 FROM cron.job
                          WHERE active AND command LIKE '%market\_demand\_collect%'
                            AND split_part(schedule, ' ', 2) = '*' AND split_part(schedule, ' ', 3) = '*'),
                  'ответы спроса забирает планировщик круглые сутки');

-- 1) Задача и права
SELECT pg_temp.ok((SELECT count(*) FROM cron.job
                   WHERE jobname = 'Market Demand Collect Late' AND active AND schedule = '*/10 * * * *'
                     AND command = 'SELECT public.market_demand_collect_late()') = 1,
                  'задача «Market Demand Collect Late» — раз в 10 минут');
SELECT pg_temp.ok((SELECT schedule FROM cron.job WHERE jobname = 'Market Demand Collect') = '*/10 4-6 5 * *',
                  'плановый сбор 5-го числа — как был');
SELECT pg_temp.ok(NOT has_function_privilege('anon', 'public.market_demand_collect_late()', 'EXECUTE')
                  AND NOT has_function_privilege('authenticated', 'public.market_demand_collect_late()', 'EXECUTE'),
                  'витрина и вошедший покупатель страховку не зовут');

UPDATE public.market_demand_runs SET status = 'failed' WHERE status = 'pending';

-- 2) Заявка ушла 20 минут назад, ответ лежит, никто не забрал — страховка разбирает
SELECT pg_temp.sent(990101, pg_temp.reply('поздняя', 3), interval '20 minutes') AS late \gset
SELECT public.market_demand_collect_late() AS done \gset
SELECT pg_temp.ok(:done = 1 AND (SELECT status = 'done' AND items = 3 AND cost = 0.09 FROM public.market_demand_runs WHERE id = :late),
                  'заявке 20 минут, ответ никто не забрал — разобран');
SELECT pg_temp.ok((SELECT count(*) FROM public.market_demand_keywords WHERE keyword LIKE 'страховка поздняя %' AND search_volume > 100) = 3,
                  'цифры фраз легли в спрос');

-- 3) Свежая заявка — не трогать: её заберут страница или Оценщик
SELECT pg_temp.sent(990102, pg_temp.reply('свежая', 2), interval '5 minutes') AS fresh \gset
SELECT public.market_demand_collect_late() AS done \gset
SELECT pg_temp.ok(:done = 0 AND (SELECT status FROM public.market_demand_runs WHERE id = :fresh) = 'pending',
                  'заявке 5 минут — ждёт страницу или Оценщика');

-- 4) Очередь «похожих» без ушедшей заявки — не повод: её ведёт страница
INSERT INTO public.market_demand_runs (kind, status, scheduled, keywords_sent, request_id, requested_at, attempts)
VALUES ('ideas', 'pending', false, 1, NULL, now() - interval '2 hours', 0) RETURNING id AS queued \gset
SELECT public.market_demand_collect_late() AS done \gset
SELECT pg_temp.ok(:done = 0 AND (SELECT status FROM public.market_demand_runs WHERE id = :queued) = 'pending',
                  'очередь «похожих», заявка не уходила — страховка не трогает');

-- 5) Есть опоздавшая — разбирается всё, как со страницы
SELECT pg_temp.sent(990103, pg_temp.reply('опоздавшая', 1), interval '40 minutes') AS late2 \gset
SELECT public.market_demand_collect_late() AS done \gset
SELECT pg_temp.ok(:done = 3, 'с опоздавшей разобрано всё, что ждало: ' || :done);
SELECT pg_temp.ok((SELECT status FROM public.market_demand_runs WHERE id = :late2) = 'done'
                  AND (SELECT status FROM public.market_demand_runs WHERE id = :fresh) = 'done',
                  'опоздавшая и свежая — разобраны');
SELECT pg_temp.ok((SELECT status = 'failed' AND error = 'Запрос так и не ушёл в DataForSEO' FROM public.market_demand_runs WHERE id = :queued),
                  'очередь старше часа — «Запрос так и не ушёл», как и со страницы');

ROLLBACK;
