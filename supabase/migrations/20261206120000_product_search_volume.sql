-- ============================================================================
-- «Прокачать ИИ», агент, шаг 4: спрос у товаров (6 декабря 2026)
--
-- План агента согласован владельцем 4.12 (порядок 1 → 2 → 4 → 3 → 5); шаг 4
-- выбран 6.12: «поле спроса у товаров». У каждого активного товара — сколько
-- раз в месяц ищут его тему в Google по Казахстану: тема «Спроса»
-- (market_demand_topics), с которой товар совпадает так же, как на странице
-- «Спрос» (market_demand_summary: название, бренд и раздел против
-- market_demand_term_regex). Тема вида товара («Толокары») главнее франшизы
-- («LEGO» — 22 520 в месяц перебила бы всё); число — сумма средних за 12
-- месяцев по фразам темы (market_demand_keywords, DataForSEO).
--
-- Кеш — отдельной таблицей, а не колонкой products: ежедневный пересчёт не
-- трогает products.updated_at и всё, что от него зависит. Пересчитывает агент
-- раз в день; витрину не меняет — только очередь черновиков (шаг 2) ставит
-- вперёд страницы с большим спросом.
--
-- ai_agent_drafts.search_volume — спрос страницы на момент черновика, для
-- карточки «На одобрение» и будущей проверки результата (шаг 3).
-- ============================================================================

-- ── 0. Проверка состояния ──────────────────────────────────────────────────
DO $$
BEGIN
  IF to_regclass('public.ai_agent_drafts') IS NULL THEN
    RAISE EXCEPTION 'нет черновиков агента — сначала 20261205120000_ai_agent_drafts';
  END IF;
  IF to_regclass('public.market_demand_topics') IS NULL OR to_regclass('public.market_demand_keywords') IS NULL
     OR to_regprocedure('public.market_demand_term_regex(text)') IS NULL THEN
    RAISE EXCEPTION 'нет «Спроса» — market_demand_topics, market_demand_keywords, market_demand_term_regex';
  END IF;
  IF to_regclass('public.product_search_volume') IS NOT NULL OR to_regprocedure('public.product_search_volume_refresh()') IS NOT NULL
     OR EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ai_agent_drafts' AND column_name = 'search_volume') THEN
    RAISE EXCEPTION 'product_search_volume уже есть — миграция применена?';
  END IF;
END $$;

-- ── 1. Кеш спроса ──────────────────────────────────────────────────────────
CREATE TABLE public.product_search_volume (
  product_id uuid PRIMARY KEY REFERENCES public.products(id) ON DELETE CASCADE,
  -- Поисков в месяц по Казахстану (среднее за 12 месяцев); null — у темы ещё нет цифр
  search_volume integer CHECK (search_volume IS NULL OR search_volume >= 0),
  topic_id uuid REFERENCES public.market_demand_topics(id) ON DELETE SET NULL,
  topic_name text NOT NULL,
  refreshed_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.product_search_volume IS
  '«Прокачать ИИ», шаг 4: спрос темы товара в Google по Казахстану — кеш, агент пересчитывает раз в день (6.12.2026)';

ALTER TABLE public.product_search_volume ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_search_volume FROM anon, authenticated, service_role;
GRANT SELECT ON public.product_search_volume TO service_role;

ALTER TABLE public.ai_agent_drafts
  ADD COLUMN search_volume integer CONSTRAINT ai_agent_drafts_search_volume_check CHECK (search_volume IS NULL OR search_volume >= 0);
COMMENT ON COLUMN public.ai_agent_drafts.search_volume IS
  'Спрос страницы в Google по Казахстану на момент черновика (6.12.2026)';

-- ── 2. Пересчёт ────────────────────────────────────────────────────────────
-- Ответ: {products — активных, matched — с темой, with_volume — с числом}
CREATE FUNCTION public.product_search_volume_refresh()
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
  WITH topic_volume AS (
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
    JOIN topic_volume tv ON EXISTS (
      SELECT 1
      FROM unnest(CASE WHEN cardinality(tv.match_terms) > 0 THEN tv.match_terms ELSE tv.keywords END) AS term
      WHERE lower(concat_ws(' ', p.name, b.name, c.name)) ~ public.market_demand_term_regex(term)
    )
    WHERE p.is_active
    -- Вид товара главнее франшизы; из равных — с бо́льшим спросом
    ORDER BY p.id, (tv.kind = 'type') DESC, tv.volume DESC NULLS LAST, tv.name
  )
  INSERT INTO public.product_search_volume (product_id, search_volume, topic_id, topic_name)
  SELECT product_id, volume, topic_id, topic_name FROM matched;

  SELECT count(*) INTO v_products FROM public.products WHERE is_active;
  SELECT count(*), count(*) FILTER (WHERE search_volume IS NOT NULL) INTO v_matched, v_with FROM public.product_search_volume;
  RETURN jsonb_build_object('products', v_products, 'matched', v_matched, 'with_volume', v_with);
END $$;

COMMENT ON FUNCTION public.product_search_volume_refresh() IS
  '«Прокачать ИИ», шаг 4: пересчитать спрос тем у активных товаров (6.12.2026)';
REVOKE ALL ON FUNCTION public.product_search_volume_refresh() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.product_search_volume_refresh() TO service_role;

-- ── 3. Проверка результата ─────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.product_search_volume'::regclass) THEN
    RAISE EXCEPTION 'product_search_volume без RLS';
  END IF;
  IF has_table_privilege('anon', 'public.product_search_volume', 'SELECT') OR has_table_privilege('authenticated', 'public.product_search_volume', 'SELECT')
     OR has_table_privilege('service_role', 'public.product_search_volume', 'INSERT') OR NOT has_table_privilege('service_role', 'public.product_search_volume', 'SELECT') THEN
    RAISE EXCEPTION 'права product_search_volume не те';
  END IF;
  IF has_function_privilege('authenticated', 'public.product_search_volume_refresh()', 'EXECUTE')
     OR has_function_privilege('anon', 'public.product_search_volume_refresh()', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.product_search_volume_refresh()', 'EXECUTE') THEN
    RAISE EXCEPTION 'product_search_volume_refresh открыта не только серверу';
  END IF;
END $$;
