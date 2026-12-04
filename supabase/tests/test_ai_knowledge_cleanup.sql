-- Агент «Прокачать ИИ», шаг 1: чистка запросов (миграция 20261204120000_ai_knowledge_cleanup).
--
-- Только на ЛОКАЛЬНОЙ базе:
--   psql "postgresql://supabase_admin:postgres@127.0.0.1:54322/postgres" -X -At \
--     -f supabase/tests/test_ai_knowledge_cleanup.sql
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

INSERT INTO public.ai_knowledge_rules (kind, text) VALUES ('stop', 'проверка ручной стоп'), ('rule', 'проверка правило владельца');
SELECT pg_temp.ok((SELECT bool_and(source = 'owner' AND reason IS NULL) FROM public.ai_knowledge_rules WHERE text LIKE 'проверка %'),
                  'прежний путь записи — «владелец», без причины');
INSERT INTO public.ai_knowledge_rules (kind, text, source, reason) VALUES ('stop', 'проверка на каспи', 'auto', 'чужой магазин'), ('stop', 'проверка que marca', 'ai', 'вопрос на испанском');
SELECT pg_temp.ok((SELECT count(*) FROM public.ai_knowledge_rules WHERE source IN ('auto', 'ai') AND text LIKE 'проверка %') = 2, 'агент пишет стоп с источником и причиной');
SELECT pg_temp.ok(pg_temp.fails($q$INSERT INTO public.ai_knowledge_rules (kind, text, source) VALUES ('rule', 'проверка правило агента', 'ai')$q$, '%ai_knowledge_rules_rule_by_owner%'),
                  'правило для текстов агент не пишет');
SELECT pg_temp.ok(pg_temp.fails($q$INSERT INTO public.ai_knowledge_rules (kind, text, source) VALUES ('stop', 'проверка x', 'robot')$q$, '%ai_knowledge_rules_source_check%'),
                  'источник — только owner, auto, ai');
SELECT pg_temp.ok(pg_temp.fails($q$INSERT INTO public.ai_knowledge_rules (kind, text, source, reason) VALUES ('stop', 'проверка y', 'ai', '')$q$, '%ai_knowledge_rules_reason_check%'),
                  'пустая причина — нельзя');

INSERT INTO public.ai_knowledge_checks (phrase, verdict, checked_by) VALUES ('проверка lego', 'ok', 'ai');
SELECT pg_temp.ok(pg_temp.fails($q$INSERT INTO public.ai_knowledge_checks (phrase, verdict, checked_by) VALUES ('проверка lego', 'stop', 'ai')$q$, '%duplicate key%'),
                  'запрос проверяется один раз');
SELECT pg_temp.ok(pg_temp.fails($q$INSERT INTO public.ai_knowledge_checks (phrase, verdict, checked_by) VALUES ('проверка z', 'maybe', 'ai')$q$, '%ai_knowledge_checks_verdict_check%'),
                  'вердикт — ok, stop, returned');

INSERT INTO public.ai_agent_log (task, status, summary, cost_usd) VALUES ('cleanup', 'done', 'проверка', 0.0123);
SELECT pg_temp.ok((SELECT cost_usd = 0.0123 FROM public.ai_agent_log WHERE summary = 'проверка'), 'журнал агента — деньги до сотой цента');
SELECT pg_temp.ok(pg_temp.fails($q$INSERT INTO public.ai_agent_log (task, status, summary) VALUES ('Чистка!', 'done', 'x')$q$, '%ai_agent_log_task_check%'),
                  'задача — латинский код');

SELECT pg_temp.ok(NOT has_table_privilege('authenticated', 'public.ai_knowledge_checks', 'SELECT')
                  AND NOT has_table_privilege('anon', 'public.ai_agent_log', 'SELECT')
                  AND has_table_privilege('service_role', 'public.ai_knowledge_checks', 'INSERT')
                  AND has_table_privilege('service_role', 'public.ai_agent_log', 'INSERT')
                  AND NOT has_table_privilege('service_role', 'public.ai_agent_log', 'DELETE'),
                  'таблицы — только серверу; журнал не стирается');

ROLLBACK;
