-- Агент «Прокачать ИИ», шаг 4: спрос у товаров (миграция 20261206120000_product_search_volume).
--
-- Только на ЛОКАЛЬНОЙ базе:
--   psql "postgresql://supabase_admin:postgres@127.0.0.1:54322/postgres" -X -At \
--     -f supabase/tests/test_product_search_volume.sql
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

-- Чистая сцена: темы и товары локальной базы не мешают счёту
UPDATE public.market_demand_topics SET is_active = false;
UPDATE public.products SET is_active = false;

INSERT INTO public.categories (id, name, slug, href) VALUES ('00000000-0000-4000-8000-0000000000c2', 'Проба спроса', 'proba-sprosa', '/catalog/proba-sprosa');
INSERT INTO public.brands (id, name, slug) VALUES ('00000000-0000-4000-8000-0000000000b2', 'Пробабренд', 'probabrend');
INSERT INTO public.market_demand_topics (id, name, kind, keywords, match_terms, is_active) VALUES
  ('00000000-0000-4000-8000-0000000000e1', 'Толокары проба', 'type', ARRAY['толокар проба', 'толокар детский проба'], ARRAY['толокар'], true),
  ('00000000-0000-4000-8000-0000000000e2', 'Пробабренд франшиза', 'franchise', ARRAY['пробабренд'], ARRAY['пробабренд'], true),
  ('00000000-0000-4000-8000-0000000000e3', 'Самокаты проба', 'type', ARRAY['самокат проба'], ARRAY['самокат'], true),
  ('00000000-0000-4000-8000-0000000000e4', 'Выключенная', 'type', ARRAY['кукла проба'], ARRAY['кукла'], false);
INSERT INTO public.market_demand_keywords (keyword, search_volume) VALUES
  ('толокар проба', 900), ('толокар детский проба', 300), ('пробабренд', 22000), ('кукла проба', 5000)
ON CONFLICT (keyword) DO UPDATE SET search_volume = EXCLUDED.search_volume;
INSERT INTO public.products (id, name, slug, price, category_id, brand_id, is_active, stock_quantity) VALUES
  ('00000000-0000-4000-8000-0000000000d1', 'Толокар машинка', 'proba-sprosa-1', 9990, '00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-0000000000b2', true, 1),
  ('00000000-0000-4000-8000-0000000000d2', 'Набор фигурок', 'proba-sprosa-2', 9990, '00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-0000000000b2', true, 1),
  ('00000000-0000-4000-8000-0000000000d3', 'Самокат трёхколёсный', 'proba-sprosa-3', 9990, '00000000-0000-4000-8000-0000000000c2', NULL, true, 0),
  ('00000000-0000-4000-8000-0000000000d4', 'Кукла скрытая', 'proba-sprosa-4', 9990, '00000000-0000-4000-8000-0000000000c2', NULL, false, 1),
  ('00000000-0000-4000-8000-0000000000d5', 'Мяч резиновый', 'proba-sprosa-5', 9990, '00000000-0000-4000-8000-0000000000c2', NULL, true, 1);

SELECT public.product_search_volume_refresh() AS r \gset
SELECT pg_temp.ok(:'r'::jsonb = '{"products": 4, "matched": 3, "with_volume": 2}'::jsonb, 'ответ — активных, с темой, с числом: ' || :'r');
SELECT pg_temp.ok((SELECT search_volume = 1200 AND topic_name = 'Толокары проба' FROM public.product_search_volume WHERE product_id = '00000000-0000-4000-8000-0000000000d1'),
  'вид товара главнее франшизы; число — сумма фраз темы');
SELECT pg_temp.ok((SELECT search_volume = 22000 AND topic_name = 'Пробабренд франшиза' FROM public.product_search_volume WHERE product_id = '00000000-0000-4000-8000-0000000000d2'),
  'вида нет — франшиза (по бренду)');
SELECT pg_temp.ok((SELECT search_volume IS NULL AND topic_name = 'Самокаты проба' FROM public.product_search_volume WHERE product_id = '00000000-0000-4000-8000-0000000000d3'),
  'у темы нет цифр — null, тема видна');
SELECT pg_temp.ok(NOT EXISTS (SELECT 1 FROM public.product_search_volume WHERE product_id IN ('00000000-0000-4000-8000-0000000000d4', '00000000-0000-4000-8000-0000000000d5')),
  'скрытый товар и товар без темы — нет строки; выключенная тема не считается');

-- Пересчёт заменяет прежнее
UPDATE public.market_demand_keywords SET search_volume = 100 WHERE keyword = 'толокар детский проба';
UPDATE public.products SET is_active = false WHERE id = '00000000-0000-4000-8000-0000000000d2';
SELECT xmin::text AS before_xmin FROM public.products WHERE id = '00000000-0000-4000-8000-0000000000d1' \gset
SELECT public.product_search_volume_refresh() AS r2 \gset
SELECT pg_temp.ok((SELECT search_volume FROM public.product_search_volume WHERE product_id = '00000000-0000-4000-8000-0000000000d1') = 1000
  AND NOT EXISTS (SELECT 1 FROM public.product_search_volume WHERE product_id = '00000000-0000-4000-8000-0000000000d2'),
  'второй пересчёт — новые цифры, скрытый ушёл');
-- xmin строки меняется при любом UPDATE — пересчёт товар не переписывал
SELECT pg_temp.ok((SELECT xmin::text FROM public.products WHERE id = '00000000-0000-4000-8000-0000000000d1') = :'before_xmin',
  'товар не переписан — кеш в своей таблице');

INSERT INTO public.ai_agent_drafts (page_kind, product_id, page, before, after, impressions, position, model, search_volume)
  VALUES ('product', '00000000-0000-4000-8000-0000000000d1', '/x', '{}', '{"description": "y"}', 1, 9, 'm', 1000);
SELECT pg_temp.ok((SELECT search_volume FROM public.ai_agent_drafts WHERE product_id = '00000000-0000-4000-8000-0000000000d1') = 1000, 'спрос — и в черновике');

SELECT pg_temp.ok(NOT has_table_privilege('authenticated', 'public.product_search_volume', 'SELECT')
                  AND NOT has_function_privilege('authenticated', 'public.product_search_volume_refresh()', 'EXECUTE')
                  AND has_function_privilege('service_role', 'public.product_search_volume_refresh()', 'EXECUTE')
                  AND NOT has_table_privilege('service_role', 'public.product_search_volume', 'DELETE'),
                  'кеш и пересчёт — только серверу');

ROLLBACK;
