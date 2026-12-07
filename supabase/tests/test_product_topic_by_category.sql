-- «Прокачать ИИ»: тема товара — по его разделу (миграция 20261207130000_product_topic_by_category).
--
-- Только на ЛОКАЛЬНОЙ базе:
--   psql "postgresql://supabase_admin:postgres@127.0.0.1:54322/postgres" -X -At \
--     -f supabase/tests/test_product_topic_by_category.sql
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

-- Чистая сцена: темы и товары локальной базы не мешают
UPDATE public.market_demand_topics SET is_active = false;
UPDATE public.products SET is_active = false;

INSERT INTO public.categories (id, name, slug, href, parent_id) VALUES
  ('00000000-0000-4000-8000-0000000001c1', 'Конструкторы пробы', 'konstruktory-proby', '/catalog/konstruktory-proby', NULL),
  ('00000000-0000-4000-8000-0000000001c2', 'Мальчикам пробы', 'malchikam-proby', '/catalog/konstruktory-proby/malchikam-proby', '00000000-0000-4000-8000-0000000001c1'),
  ('00000000-0000-4000-8000-0000000001c3', 'Игрушки пробы', 'igrushki-proby', '/catalog/igrushki-proby', NULL);
INSERT INTO public.market_demand_topics (id, name, kind, keywords, match_terms, is_active) VALUES
  ('00000000-0000-4000-8000-0000000001e1', 'Конструктор проба', 'type', ARRAY['конструктор проба'], ARRAY['конструктор'], true),
  ('00000000-0000-4000-8000-0000000001e2', 'Трансформеры проба', 'type', ARRAY['трансформер проба'], ARRAY['трансформер'], true),
  ('00000000-0000-4000-8000-0000000001e3', 'Пробафраншиза', 'franchise', ARRAY['пробафраншиза'], ARRAY['пробафраншиз'], true);
INSERT INTO public.market_demand_keywords (keyword, search_volume) VALUES
  ('конструктор проба', 3780), ('трансформер проба', 22520), ('пробафраншиза', 50000)
ON CONFLICT (keyword) DO UPDATE SET search_volume = EXCLUDED.search_volume;
INSERT INTO public.products (id, name, slug, price, category_id, is_active, stock_quantity) VALUES
  -- Как поезд Smoneo на бою: в «Конструкторах», совпадает с обеими темами
  ('00000000-0000-4000-8000-0000000001d1', 'Конструктор поезд-трансформер', 'proba-temy-1', 9990, '00000000-0000-4000-8000-0000000001c1', true, 1),
  -- В подразделе: тема — по родителю «Конструкторы»
  ('00000000-0000-4000-8000-0000000001d2', 'Конструктор робот-трансформер', 'proba-temy-2', 9990, '00000000-0000-4000-8000-0000000001c2', true, 1),
  -- Раздел ни с одной темой не совпадает — как раньше: из видов — с бо́льшим спросом
  ('00000000-0000-4000-8000-0000000001d3', 'Конструктор машина-трансформер', 'proba-temy-3', 9990, '00000000-0000-4000-8000-0000000001c3', true, 1),
  -- Франшиза с огромным спросом не перебивает тему раздела
  ('00000000-0000-4000-8000-0000000001d4', 'Пробафраншиза конструктор', 'proba-temy-4', 9990, '00000000-0000-4000-8000-0000000001c1', true, 1),
  -- Без раздела — как раньше
  ('00000000-0000-4000-8000-0000000001d5', 'Трансформер без раздела', 'proba-temy-5', 9990, NULL, true, 1);

SELECT public.product_search_volume_refresh();

SELECT pg_temp.ok((SELECT topic_name = 'Конструктор проба' AND search_volume = 3780 FROM public.product_search_volume WHERE product_id = '00000000-0000-4000-8000-0000000001d1'),
  'товар в «Конструкторах» — тема «Конструктор», а не «Трансформеры» с бо́льшим спросом');
SELECT pg_temp.ok((SELECT topic_name = 'Конструктор проба' FROM public.product_search_volume WHERE product_id = '00000000-0000-4000-8000-0000000001d2'),
  'в подразделе — тема по родительскому разделу');
SELECT pg_temp.ok((SELECT topic_name = 'Трансформеры проба' FROM public.product_search_volume WHERE product_id = '00000000-0000-4000-8000-0000000001d3'),
  'раздел без темы — как раньше: из видов с бо́льшим спросом');
SELECT pg_temp.ok((SELECT topic_name = 'Конструктор проба' FROM public.product_search_volume WHERE product_id = '00000000-0000-4000-8000-0000000001d4'),
  'франшиза с бо́льшим спросом не перебивает тему раздела');
SELECT pg_temp.ok((SELECT topic_name = 'Трансформеры проба' FROM public.product_search_volume WHERE product_id = '00000000-0000-4000-8000-0000000001d5'),
  'без раздела — как раньше');
SELECT pg_temp.ok((SELECT count(*) = 1 FROM pg_proc WHERE proname = 'product_search_volume_refresh' AND pronamespace = 'public'::regnamespace),
  'одна версия функции');

ROLLBACK;
