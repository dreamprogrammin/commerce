-- Агент «Прокачать ИИ», шаг 3: проверка результата (миграция 20261207120000_ai_agent_results).
--
-- Только на ЛОКАЛЬНОЙ базе:
--   psql "postgresql://supabase_admin:postgres@127.0.0.1:54322/postgres" -X -At \
--     -f supabase/tests/test_ai_agent_results.sql
-- До применения — `BEGIN; \i <миграция> \i <этот файл>`. Всё откатывается.

\set ON_ERROR_STOP 1
BEGIN;

CREATE FUNCTION pg_temp.ok(cond boolean, what text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  IF cond IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'ПРОВАЛ: %', what;
  END IF;
  RETURN 'ок  ' || what;
END $$;
CREATE FUNCTION pg_temp.fails(sql text, pattern text) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE sql;
  RETURN false;
EXCEPTION WHEN others THEN
  RETURN SQLERRM LIKE pattern;
END $$;

INSERT INTO public.categories (id, name, slug, href) VALUES
  ('00000000-0000-4000-8000-0000000000c7', 'Проба результата', 'proba-rezultata', '/catalog/proba-rezultata');
INSERT INTO public.products (id, name, slug, price, category_id, is_active, stock_quantity, description) VALUES
  ('00000000-0000-4000-8000-0000000000a7', 'Толокар проба результата', 'tolokar-proba-rezultata', 15990, '00000000-0000-4000-8000-0000000000c7', true, 3, '<p>Было</p>'),
  ('00000000-0000-4000-8000-0000000000a8', 'Кукла проба результата', 'kukla-proba-rezultata', 9990, '00000000-0000-4000-8000-0000000000c7', true, 3, '<p>Было</p>');

INSERT INTO public.ai_agent_drafts (page_kind, product_id, page, before, after, impressions, position, model)
  VALUES ('product', '00000000-0000-4000-8000-0000000000a7', '/catalog/products/tolokar-proba-rezultata',
          '{"description": "<p>Было</p>"}', '{"description": "<p>Стало</p>"}', 120, 11.5, 'm'),
         ('product', '00000000-0000-4000-8000-0000000000a8', '/catalog/products/kukla-proba-rezultata',
          '{"description": "<p>Было</p>"}', '{"description": "<p>Стало</p>"}', 90, 14, 'm');
CREATE TEMP TABLE ids AS
  SELECT (SELECT id FROM public.ai_agent_drafts WHERE product_id = '00000000-0000-4000-8000-0000000000a7') AS a,
         (SELECT id FROM public.ai_agent_drafts WHERE product_id = '00000000-0000-4000-8000-0000000000a8') AS b;

SELECT pg_temp.ok((SELECT result IS NULL AND result_verdict IS NULL AND result_at IS NULL FROM public.ai_agent_drafts WHERE id = (SELECT a FROM ids)),
  'новый черновик — без результата');
SELECT pg_temp.ok(pg_temp.fails(format($q$UPDATE public.ai_agent_drafts SET result = '{}', result_verdict = 'better', result_at = now() WHERE id = %s$q$, (SELECT b FROM ids)), '%ai_agent_drafts_result%'),
  'ждущий решения не проверяется — текста на сайте ещё нет');

SELECT public.ai_agent_draft_decide((SELECT a FROM ids), true, NULL);
SELECT pg_temp.ok(pg_temp.fails(format($q$UPDATE public.ai_agent_drafts SET result_verdict = 'better' WHERE id = %s$q$, (SELECT a FROM ids)), '%ai_agent_drafts_result%'),
  'итог без цифр и даты не пишется');
SELECT pg_temp.ok(pg_temp.fails(format($q$UPDATE public.ai_agent_drafts SET result = '{}', result_verdict = 'отлично', result_at = now() WHERE id = %s$q$, (SELECT a FROM ids)), '%result_verdict%'),
  'итог — только better / same / worse / no-data');
SELECT pg_temp.ok(pg_temp.fails(format($q$UPDATE public.ai_agent_drafts SET result = '[]', result_verdict = 'same', result_at = now() WHERE id = %s$q$, (SELECT a FROM ids)), '%ai_agent_drafts_result%'),
  'цифры — объект');

UPDATE public.ai_agent_drafts SET result = '{"before": {"clicks": 2}, "after": {"clicks": 5}}', result_verdict = 'better', result_at = now() WHERE id = (SELECT a FROM ids);
SELECT pg_temp.ok((SELECT result_verdict = 'better' AND (result -> 'after' ->> 'clicks')::int = 5 FROM public.ai_agent_drafts WHERE id = (SELECT a FROM ids)),
  'одобренный — результат записан');

-- Индекс ждущих проверки: одобренные без результата
SELECT pg_temp.ok((SELECT count(*) = 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'ai_agent_drafts_result_due'), 'индекс ждущих проверки есть');

-- Права: сервер обновляет, браузер не видит
SELECT pg_temp.ok(has_column_privilege('service_role', 'public.ai_agent_drafts', 'result', 'UPDATE')
  AND NOT has_table_privilege('authenticated', 'public.ai_agent_drafts', 'SELECT')
  AND NOT has_table_privilege('anon', 'public.ai_agent_drafts', 'SELECT'), 'результат пишет только сервер');

ROLLBACK;
