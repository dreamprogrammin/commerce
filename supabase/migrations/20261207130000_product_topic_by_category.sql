-- ============================================================================
-- «Прокачать ИИ»: тема товара — по его разделу (7 декабря 2026)
--
-- Проверка агента 6–7.12 (docs/HANDOFF.md, п. 3): «Конструктор Smoneo …
-- Поезд-трансформер» совпал и с темой «Конструктор» (3 780 в месяц), и с
-- «Трансформеры» (22 520); обе — вид товара, и из равных бралась с бо́льшим
-- спросом — «Трансформеры». Товар лежит в «Конструкторах». Владелец 7.12:
-- «да начинай» (на предложение «тема товара по его разделу»).
--
-- Теперь у product_search_volume_refresh() порядок такой:
--   1. тема, признак которой есть в названии раздела товара или его родителей;
--   2. вид товара главнее франшизы (как было);
--   3. из равных — с бо́льшим спросом (как было).
-- Тело снято с боя pg_get_functiondef 7.12 — совпало с 20261206120000; меняется
-- только порядок выбора темы. Сигнатура та же — CREATE OR REPLACE, перегрузки нет.
-- В конце — пересчёт кеша: иначе до завтра агент видел бы прежние темы.
-- ============================================================================

-- ── 0. Проверка состояния ──────────────────────────────────────────────────
DO $$
DECLARE
  v_def text;
BEGIN
  IF (SELECT count(*) FROM pg_proc WHERE proname = 'product_search_volume_refresh' AND pronamespace = 'public'::regnamespace) <> 1 THEN
    RAISE EXCEPTION 'product_search_volume_refresh — не одна версия или нет вовсе: сначала 20261206120000';
  END IF;
  v_def := pg_get_functiondef('public.product_search_volume_refresh()'::regprocedure);
  IF position('ORDER BY p.id, (tv.kind = ''type'') DESC, tv.volume DESC NULLS LAST, tv.name' IN v_def) = 0 THEN
    RAISE EXCEPTION 'product_search_volume_refresh не та, под которую писалась миграция (порядок тем уже менялся?)';
  END IF;
END $$;

-- ── 1. Тема — по разделу ───────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.product_search_volume_refresh()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_products integer;
  v_matched integer;
  v_with integer;
BEGIN
  -- Два пересчёта разом (дашборд и «На одобрение» открыты вместе) — второй ждёт
  PERFORM pg_advisory_xact_lock(hashtext('product_search_volume_refresh'));

  -- WHERE true: в PostgREST включён safeupdate, DELETE без WHERE он отвергает
  DELETE FROM public.product_search_volume WHERE true;
  WITH RECURSIVE chain AS (
    -- Раздел и его родители (глубже 10 уровней не бывает; ограничение — от петли)
    SELECT c.id AS root, c.parent_id, c.name, 0 AS depth FROM public.categories c
    UNION ALL
    SELECT ch.root, p.parent_id, p.name, ch.depth + 1
    FROM chain ch JOIN public.categories p ON p.id = ch.parent_id
    WHERE ch.depth < 10
  ), cat_path AS (
    SELECT root AS id, lower(string_agg(name, ' ')) AS names FROM chain GROUP BY root
  ), topic_volume AS (
    SELECT t.id, t.name, t.kind, t.match_terms, t.keywords,
           (SELECT sum(k.search_volume)::integer FROM public.market_demand_keywords k
             WHERE k.keyword = ANY (t.keywords) AND k.search_volume IS NOT NULL) AS volume
    FROM public.market_demand_topics t
    WHERE t.is_active
  ), matched AS (
    SELECT DISTINCT ON (p.id) p.id AS product_id, tv.id AS topic_id, tv.name AS topic_name, tv.volume
    FROM public.products p
    LEFT JOIN public.brands b ON b.id = p.brand_id
    LEFT JOIN public.categories c ON c.id = p.category_id
    LEFT JOIN cat_path cp ON cp.id = p.category_id
    JOIN topic_volume tv ON EXISTS (
      SELECT 1
      FROM unnest(CASE WHEN cardinality(tv.match_terms) > 0 THEN tv.match_terms ELSE tv.keywords END) AS term
      WHERE lower(concat_ws(' ', p.name, b.name, c.name)) ~ public.market_demand_term_regex(term)
    )
    WHERE p.is_active
    -- Тема раздела (или его родителя) главнее; дальше — вид товара главнее франшизы; из равных — с бо́льшим спросом
    ORDER BY p.id,
      EXISTS (
        SELECT 1
        FROM unnest(CASE WHEN cardinality(tv.match_terms) > 0 THEN tv.match_terms ELSE tv.keywords END) AS term
        WHERE coalesce(cp.names, '') ~ public.market_demand_term_regex(term)
      ) DESC,
      (tv.kind = 'type') DESC, tv.volume DESC NULLS LAST, tv.name
  )
  INSERT INTO public.product_search_volume (product_id, search_volume, topic_id, topic_name)
  SELECT product_id, volume, topic_id, topic_name FROM matched;

  SELECT count(*) INTO v_products FROM public.products WHERE is_active;
  SELECT count(*), count(*) FILTER (WHERE search_volume IS NOT NULL) INTO v_matched, v_with FROM public.product_search_volume;
  RETURN jsonb_build_object('products', v_products, 'matched', v_matched, 'with_volume', v_with);
END $$;

COMMENT ON FUNCTION public.product_search_volume_refresh() IS
  '«Прокачать ИИ»: пересчитать спрос тем у активных товаров; тема раздела главнее (6–7.12.2026)';
REVOKE ALL ON FUNCTION public.product_search_volume_refresh() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.product_search_volume_refresh() TO service_role;

-- ── 2. Пересчёт кеша ───────────────────────────────────────────────────────
SELECT public.product_search_volume_refresh();

-- ── 3. Проверка результата ─────────────────────────────────────────────────
DO $$
BEGIN
  IF (SELECT count(*) FROM pg_proc WHERE proname = 'product_search_volume_refresh' AND pronamespace = 'public'::regnamespace) <> 1 THEN
    RAISE EXCEPTION 'product_search_volume_refresh — не одна версия';
  END IF;
  IF has_function_privilege('authenticated', 'public.product_search_volume_refresh()', 'EXECUTE')
     OR has_function_privilege('anon', 'public.product_search_volume_refresh()', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.product_search_volume_refresh()', 'EXECUTE') THEN
    RAISE EXCEPTION 'product_search_volume_refresh открыта не только серверу';
  END IF;
END $$;
