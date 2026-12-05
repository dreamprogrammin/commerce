-- Агент «Прокачать ИИ», шаг 2: черновики «На одобрение» (миграция 20261205120000_ai_agent_drafts).
--
-- Только на ЛОКАЛЬНОЙ базе:
--   psql "postgresql://supabase_admin:postgres@127.0.0.1:54322/postgres" -X -At \
--     -f supabase/tests/test_ai_agent_drafts.sql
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

INSERT INTO public.categories (id, name, slug, href, seo_text, seo_title) VALUES
  ('00000000-0000-4000-8000-0000000000c1', 'Проба агента', 'proba-agenta', '/catalog/proba-agenta', '<p>Старый текст</p>', NULL);
INSERT INTO public.products (id, name, slug, price, category_id, is_active, stock_quantity, description, seo_description) VALUES
  ('00000000-0000-4000-8000-0000000000a1', 'Толокар проба', 'tolokar-proba-agenta', 15990, '00000000-0000-4000-8000-0000000000c1', true, 3, '<p>Было</p>', NULL),
  ('00000000-0000-4000-8000-0000000000a2', 'Кукла проба', 'kukla-proba-agenta', 9990, '00000000-0000-4000-8000-0000000000c1', true, 3, '<p>Было 2</p>', 'SEO было');

CREATE TEMP TABLE d AS SELECT 1 AS x;
INSERT INTO public.ai_agent_drafts (page_kind, product_id, page, before, after, impressions, position, model)
  VALUES ('product', '00000000-0000-4000-8000-0000000000a1', '/catalog/products/tolokar-proba-agenta',
          '{"description": "<p>Было</p>", "seo_description": null}', '{"description": "<p>Стало</p>", "seo_description": "Толокар — купить в Ухтышке"}', 120, 11.5, 'anthropic/claude-sonnet-5-5');

SELECT pg_temp.ok(pg_temp.fails($q$INSERT INTO public.ai_agent_drafts (page_kind, product_id, page, before, after, impressions, position, model)
  VALUES ('product', '00000000-0000-4000-8000-0000000000a1', '/x', '{}', '{"description": "y"}', 1, 9, 'm')$q$, '%ai_agent_drafts_pending_product%'),
  'у страницы один ждущий черновик');
SELECT pg_temp.ok(pg_temp.fails($q$INSERT INTO public.ai_agent_drafts (page_kind, product_id, page, before, after, impressions, position, model)
  VALUES ('product', '00000000-0000-4000-8000-0000000000a2', '/x', '{}', '{"name": "Другое имя"}', 1, 9, 'm')$q$, '%ai_agent_drafts_fields%'),
  'название и чужие колонки черновик не пишет');
SELECT pg_temp.ok(pg_temp.fails($q$INSERT INTO public.ai_agent_drafts (page_kind, category_id, page, before, after, impressions, position, model)
  VALUES ('category', '00000000-0000-4000-8000-0000000000c1', '/x', '{}', '{"description": "y"}', 1, 9, 'm')$q$, '%ai_agent_drafts_fields%'),
  'у раздела — только SEO-текст и заголовок');
SELECT pg_temp.ok(pg_temp.fails($q$INSERT INTO public.ai_agent_drafts (page_kind, product_id, category_id, page, before, after, impressions, position, model)
  VALUES ('product', '00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-0000000000c1', '/x', '{}', '{"description": "y"}', 1, 9, 'm')$q$, '%ai_agent_drafts_page_ref%'),
  'черновик — ровно одной страницы');

-- Одобрить: текст на странице, черновик одобрен
SELECT pg_temp.ok(public.ai_agent_draft_decide((SELECT max(id) FROM public.ai_agent_drafts), true, NULL) = 'approved', 'одобрить — approved');
SELECT pg_temp.ok((SELECT description = '<p>Стало</p>' AND seo_description = 'Толокар — купить в Ухтышке' AND name = 'Толокар проба' FROM public.products WHERE id = '00000000-0000-4000-8000-0000000000a1'),
  'одобренный текст — на странице, название прежнее');
SELECT pg_temp.ok((SELECT status = 'approved' AND decided_at IS NOT NULL FROM public.ai_agent_drafts WHERE id = (SELECT max(id) FROM public.ai_agent_drafts)), 'черновик помечен одобренным');
SELECT pg_temp.ok(public.ai_agent_draft_decide((SELECT max(id) FROM public.ai_agent_drafts), false, NULL) = 'not-pending', 'решённый второй раз не решается');
SELECT pg_temp.ok(public.ai_agent_draft_decide(-1, true, NULL) = 'not-found', 'нет такого — not-found');

-- Страницу правили после черновика — одобрение её не трогает
INSERT INTO public.ai_agent_drafts (page_kind, product_id, page, before, after, impressions, position, model)
  VALUES ('product', '00000000-0000-4000-8000-0000000000a2', '/catalog/products/kukla-proba-agenta',
          '{"description": "<p>Было 2</p>", "seo_description": "SEO было"}', '{"description": "<p>Агент</p>", "seo_description": "SEO агент"}', 50, 14, 'm');
UPDATE public.products SET seo_description = 'Правка владельца' WHERE id = '00000000-0000-4000-8000-0000000000a2';
SELECT pg_temp.ok(public.ai_agent_draft_decide((SELECT max(id) FROM public.ai_agent_drafts), true, NULL) = 'outdated', 'страницу правили — outdated');
SELECT pg_temp.ok((SELECT description = '<p>Было 2</p>' AND seo_description = 'Правка владельца' FROM public.products WHERE id = '00000000-0000-4000-8000-0000000000a2'),
  'правка владельца не затёрта, описание не тронуто');

-- Отклонить; 2 недели без решения — expired
INSERT INTO public.ai_agent_drafts (page_kind, product_id, page, before, after, impressions, position, model)
  VALUES ('product', '00000000-0000-4000-8000-0000000000a2', '/x', '{"description": "<p>Было 2</p>"}', '{"description": "<p>Агент 2</p>"}', 50, 14, 'm');
SELECT pg_temp.ok(public.ai_agent_draft_decide((SELECT max(id) FROM public.ai_agent_drafts), false, NULL) = 'rejected', 'отклонить — rejected');
SELECT pg_temp.ok((SELECT description FROM public.products WHERE id = '00000000-0000-4000-8000-0000000000a2') = '<p>Было 2</p>', 'отклонённый — страница не тронута');
INSERT INTO public.ai_agent_drafts (page_kind, product_id, page, before, after, impressions, position, model, created_at, expires_at)
  VALUES ('product', '00000000-0000-4000-8000-0000000000a2', '/x', '{"description": "<p>Было 2</p>"}', '{"description": "<p>Агент 3</p>"}', 50, 14, 'm', now() - interval '15 days', now() - interval '1 day');
SELECT pg_temp.ok(public.ai_agent_draft_decide((SELECT max(id) FROM public.ai_agent_drafts), true, NULL) = 'expired', '2 недели прошло — expired');
SELECT pg_temp.ok((SELECT description FROM public.products WHERE id = '00000000-0000-4000-8000-0000000000a2') = '<p>Было 2</p>', 'просроченный не пишет на страницу');

-- Раздел: SEO-текст и заголовок
INSERT INTO public.ai_agent_drafts (page_kind, category_id, page, before, after, impressions, position, model)
  VALUES ('category', '00000000-0000-4000-8000-0000000000c1', '/catalog/proba-agenta',
          '{"seo_text": "<p>Старый текст</p>", "seo_title": null}', '{"seo_text": "<h2>Новый</h2><p>текст</p>", "seo_title": "Проба для детей в Алматы | Ухтышка"}', 300, 9, 'm');
SELECT pg_temp.ok(public.ai_agent_draft_decide((SELECT max(id) FROM public.ai_agent_drafts), true, NULL) = 'approved', 'раздел — approved');
SELECT pg_temp.ok((SELECT seo_text = '<h2>Новый</h2><p>текст</p>' AND seo_title = 'Проба для детей в Алматы | Ухтышка' FROM public.categories WHERE id = '00000000-0000-4000-8000-0000000000c1'),
  'раздел — SEO-текст и заголовок на странице');

SELECT pg_temp.ok(NOT has_table_privilege('authenticated', 'public.ai_agent_drafts', 'SELECT')
                  AND NOT has_function_privilege('authenticated', 'public.ai_agent_draft_decide(bigint, boolean, uuid)', 'EXECUTE')
                  AND has_function_privilege('service_role', 'public.ai_agent_draft_decide(bigint, boolean, uuid)', 'EXECUTE')
                  AND NOT has_table_privilege('service_role', 'public.ai_agent_drafts', 'DELETE'),
                  'черновики и решение — только серверу');

ROLLBACK;
