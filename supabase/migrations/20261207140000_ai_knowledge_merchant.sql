-- ============================================================================
-- «Прокачать ИИ»: канистра Merchant Center (7 декабря 2026)
--
-- Владелец 7.12: «загрузка из мерчант центра должна быть тоже простой … типа
-- канистры с данными»; на план — «начинай». Кнопка «Налить» читает Merchant API
-- (тот же сервисный аккаунт, что у Search Console): показы и клики каждого
-- товара во вкладке Google «Покупки» за 3 месяца и допущен ли он к показу.
-- Агент ставит в очереди первыми товары «много показов, мало кликов».
--
-- Чтение Merchant API 7.12 (2.09–5.12 по 91 день): 58 товаров с показами,
-- 5 061 показ, 30 кликов; к показу допущены все 191. offer_id = products.id.
--
-- Налив — строкой ai_merchant_refreshes, товары — ai_merchant_products; пишет
-- только ai_merchant_save() одной транзакцией (сервер ключом сервиса, после
-- проверки администратора). Наливы копятся; ИИ читает последний.
-- ============================================================================

-- ── 0. Проверка состояния ──────────────────────────────────────────────────
DO $$
BEGIN
  IF to_regclass('public.ai_knowledge_refreshes') IS NULL THEN
    RAISE EXCEPTION 'нет хранилища знаний — сначала 20261203120000_ai_knowledge';
  END IF;
  IF to_regclass('public.ai_merchant_refreshes') IS NOT NULL OR to_regclass('public.ai_merchant_products') IS NOT NULL
     OR EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'ai_merchant_save' AND pronamespace = 'public'::regnamespace) THEN
    RAISE EXCEPTION 'канистра Merchant Center уже есть — миграция применена?';
  END IF;
END $$;

-- ── 1. Наливы и товары ─────────────────────────────────────────────────────
CREATE TABLE public.ai_merchant_refreshes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  by_user uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  window_start date NOT NULL,
  window_end date NOT NULL CHECK (window_end >= window_start),
  products integer NOT NULL CHECK (products >= 0),
  impressions integer NOT NULL CHECK (impressions >= 0),
  clicks integer NOT NULL CHECK (clicks >= 0),
  -- Товаров не допущено к показу (статус не ELIGIBLE)
  not_eligible integer NOT NULL CHECK (not_eligible >= 0)
);
COMMENT ON TABLE public.ai_merchant_refreshes IS
  '«Прокачать ИИ»: наливы из Merchant Center — показы и клики товаров во вкладке «Покупки» (7.12.2026)';

CREATE TABLE public.ai_merchant_products (
  refresh_id bigint NOT NULL REFERENCES public.ai_merchant_refreshes(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  impressions integer NOT NULL CHECK (impressions >= 0),
  clicks integer NOT NULL CHECK (clicks >= 0),
  -- Статус Merchant Center: ELIGIBLE, NOT_ELIGIBLE_OR_DISAPPROVED, PENDING…; null — товара нет в отчёте статусов
  status text CHECK (status IS NULL OR status ~ '^[A-Z_]{1,60}$'),
  PRIMARY KEY (refresh_id, product_id)
);
COMMENT ON TABLE public.ai_merchant_products IS
  '«Прокачать ИИ»: товар × налив Merchant Center — показы, клики, статус (7.12.2026)';

ALTER TABLE public.ai_merchant_refreshes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_merchant_products ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_merchant_refreshes FROM anon, authenticated, service_role;
REVOKE ALL ON public.ai_merchant_products FROM anon, authenticated, service_role;
GRANT SELECT ON public.ai_merchant_refreshes TO service_role;
GRANT SELECT ON public.ai_merchant_products TO service_role;

-- ── 2. Запись налива ───────────────────────────────────────────────────────
-- p_rows: [{ "product_id": uuid, "impressions": int, "clicks": int, "status": text|null }];
-- id не наших товаров (удалённые, чужой фид) пропускаются молча
CREATE FUNCTION public.ai_merchant_save(p_user uuid, p_window_start date, p_window_end date, p_rows jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_id bigint;
  v_products integer;
  v_impressions integer;
  v_clicks integer;
  v_not integer;
  v_skipped integer;
BEGIN
  IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'p_rows — не массив';
  END IF;
  IF p_user IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user AND role = 'admin') THEN
    RAISE EXCEPTION 'наливать может только администратор';
  END IF;
  -- Два налива разом — второй ждёт
  PERFORM pg_advisory_xact_lock(hashtext('ai_merchant_save'));

  INSERT INTO public.ai_merchant_refreshes (by_user, window_start, window_end, products, impressions, clicks, not_eligible)
  VALUES (p_user, p_window_start, p_window_end, 0, 0, 0, 0) RETURNING id INTO v_id;

  INSERT INTO public.ai_merchant_products (refresh_id, product_id, impressions, clicks, status)
  SELECT v_id, pr.id, greatest(coalesce((r->>'impressions')::integer, 0), 0), greatest(coalesce((r->>'clicks')::integer, 0), 0), nullif(r->>'status', '')
  FROM jsonb_array_elements(p_rows) r
  JOIN public.products pr ON pr.id::text = r->>'product_id'
  ON CONFLICT (refresh_id, product_id) DO NOTHING;

  SELECT count(*), coalesce(sum(impressions), 0), coalesce(sum(clicks), 0), count(*) FILTER (WHERE status IS NOT NULL AND status <> 'ELIGIBLE')
  INTO v_products, v_impressions, v_clicks, v_not
  FROM public.ai_merchant_products WHERE refresh_id = v_id;
  v_skipped := jsonb_array_length(p_rows) - v_products;

  UPDATE public.ai_merchant_refreshes
  SET products = v_products, impressions = v_impressions, clicks = v_clicks, not_eligible = v_not
  WHERE id = v_id;

  RETURN jsonb_build_object('id', v_id, 'products', v_products, 'impressions', v_impressions, 'clicks', v_clicks, 'not_eligible', v_not, 'skipped', v_skipped);
END $$;

COMMENT ON FUNCTION public.ai_merchant_save(uuid, date, date, jsonb) IS
  '«Прокачать ИИ»: налить из Merchant Center — одной транзакцией (7.12.2026)';
REVOKE ALL ON FUNCTION public.ai_merchant_save(uuid, date, date, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ai_merchant_save(uuid, date, date, jsonb) TO service_role;

-- ── 3. Проверка результата ─────────────────────────────────────────────────
DO $$
BEGIN
  IF (SELECT count(*) FROM pg_proc WHERE proname = 'ai_merchant_save' AND pronamespace = 'public'::regnamespace) <> 1 THEN
    RAISE EXCEPTION 'ai_merchant_save — не одна версия';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.ai_merchant_products'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.ai_merchant_refreshes'::regclass) THEN
    RAISE EXCEPTION 'канистра Merchant без RLS';
  END IF;
  IF has_table_privilege('anon', 'public.ai_merchant_products', 'SELECT') OR has_table_privilege('authenticated', 'public.ai_merchant_products', 'SELECT')
     OR has_table_privilege('service_role', 'public.ai_merchant_products', 'INSERT')
     OR NOT has_table_privilege('service_role', 'public.ai_merchant_products', 'SELECT') THEN
    RAISE EXCEPTION 'права ai_merchant_products не те';
  END IF;
  IF has_function_privilege('authenticated', 'public.ai_merchant_save(uuid, date, date, jsonb)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.ai_merchant_save(uuid, date, date, jsonb)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.ai_merchant_save(uuid, date, date, jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'ai_merchant_save открыта не только серверу';
  END IF;
END $$;
