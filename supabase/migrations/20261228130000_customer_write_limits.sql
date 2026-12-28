-- ============================================================================
-- Что покупатель пишет в базу сам, а что — только магазин.
--
-- Сайту напрямую от покупателя нужно немногое: имя и телефон, отключение
-- Telegram, отзыв на проверку, вопрос о товаре. Заказы, бонусы, публикация
-- отзывов и ответы магазина идут через функции базы. Правила доступа писались в
-- разное время и были шире этого списка — здесь они к нему сведены.
--
-- Прежним остаётся всё, что работает от имени магазина: функции базы (они
-- исполняются от владельца), эдж-функции и сервер сайта (service_role), админка.
-- ============================================================================

DO $$
BEGIN
  IF (SELECT md5(regexp_replace(prosrc, '\s', '', 'g')) FROM pg_proc
       WHERE oid = to_regprocedure('public.get_dashboard_stats()'))
     IS DISTINCT FROM '09d1e67aaa8de814cf46e9e471bad405' THEN
    RAISE EXCEPTION 'get_dashboard_stats не та, что на бою 28.12.2026, — переснять тело';
  END IF;
  IF to_regprocedure('public.protect_profile_shop_fields()') IS NOT NULL THEN
    RAISE EXCEPTION 'права покупателя уже сведены — миграция не для этой базы';
  END IF;
END $$;

-- ── Профиль ─────────────────────────────────────────────────────────────────
-- Перечислено разрешённое, а не запрещённое: колонка, которая появится в
-- профиле позже, по умолчанию закрыта.
--
-- SECURITY INVOKER — нарочно. Внутри функций базы current_user — их владелец, а
-- у запроса из браузера — authenticated; с DEFINER отличить их было бы нельзя.
CREATE FUNCTION public.protect_profile_shop_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $function$
DECLARE
  v_own CONSTANT text[] := ARRAY['first_name', 'last_name', 'phone', 'avatar_url', 'telegram_chat_id', 'updated_at'];
BEGIN
  IF current_user NOT IN ('anon', 'authenticated')
     OR public.current_user_has_role_internal('admin') THEN
    RETURN NEW;
  END IF;

  IF (to_jsonb(NEW) - v_own) IS DISTINCT FROM (to_jsonb(OLD) - v_own)
     -- Telegram покупатель только отключает: привязывает бот, по коду.
     OR (NEW.telegram_chat_id IS NOT NULL AND NEW.telegram_chat_id IS DISTINCT FROM OLD.telegram_chat_id) THEN
    RAISE EXCEPTION 'Это поле профиля меняет только магазин' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER trigger_protect_profile_shop_fields
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_shop_fields();

-- Профиль заводит регистрация (handle_new_user) и ensure_profile_exists().
DROP POLICY IF EXISTS "Service role can insert profiles" ON public.profiles;

-- ── Заказы ──────────────────────────────────────────────────────────────────
-- Заказ создаёт только функция: она считает сумму, остаток и бонусы сама.
DROP POLICY IF EXISTS "Allow order creation" ON public.orders;
DROP POLICY IF EXISTS "Allow order creation for guests and users" ON public.orders;
DROP POLICY IF EXISTS "Allow adding items to orders" ON public.order_items;

-- Предшественница create_user_order: сайт её давно не зовёт.
REVOKE EXECUTE ON FUNCTION public.create_order(jsonb, text, text, jsonb, jsonb, integer) FROM PUBLIC, anon, authenticated;

-- ── Отзывы: автор отправляет на проверку, публикует магазин ─────────────────
DROP POLICY IF EXISTS "Users create own reviews" ON public.product_reviews;
CREATE POLICY "Users create own reviews" ON public.product_reviews
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id AND is_published = false);

DROP POLICY IF EXISTS "Users update own unpublished reviews" ON public.product_reviews;
CREATE POLICY "Users update own unpublished reviews" ON public.product_reviews
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id AND is_published = false)
  WITH CHECK ((SELECT auth.uid()) = user_id AND is_published = false);

DROP POLICY IF EXISTS "review_images_author_insert" ON public.review_images;
CREATE POLICY "review_images_author_insert" ON public.review_images
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.product_reviews r
     WHERE r.id = review_images.review_id
       AND r.user_id = (SELECT auth.uid())
       AND r.is_published = false
  ));

-- Файлы лежат как reviews/<номер отзыва>/<файл>: загрузка — в папку своего
-- отзыва, удаление — того, что загружено самим.
DROP POLICY IF EXISTS "review_images_storage_auth_upload" ON storage.objects;
CREATE POLICY "review_images_storage_auth_upload" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'review-images'
    AND EXISTS (
      SELECT 1 FROM public.product_reviews r
       WHERE r.id::text = (storage.foldername(objects.name))[2]
         AND r.user_id = (SELECT auth.uid())
         AND r.is_published = false
    )
  );

DROP POLICY IF EXISTS "review_images_storage_auth_delete" ON storage.objects;
CREATE POLICY "review_images_storage_auth_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'review-images' AND owner_id = (SELECT auth.uid())::text);

-- ── Вопросы: спрашивает покупатель, отвечает магазин ────────────────────────
DROP POLICY IF EXISTS "Auth users create questions" ON public.product_questions;
CREATE POLICY "Auth users create questions" ON public.product_questions
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND answer_text IS NULL AND answered_at IS NULL AND answered_by IS NULL AND is_auto_generated IS NOT TRUE
  );

DROP POLICY IF EXISTS "Enable insert for authenticated users" ON public.category_questions;
CREATE POLICY "Enable insert for authenticated users" ON public.category_questions
  FOR INSERT TO authenticated
  WITH CHECK (
    ((SELECT auth.uid()) = user_id AND answer_text IS NULL AND answered_at IS NULL AND is_auto_generated IS NOT TRUE)
    OR (SELECT public.is_admin())
  );

DROP POLICY IF EXISTS "Enable insert for authenticated users" ON public.brand_questions;
CREATE POLICY "Enable insert for authenticated users" ON public.brand_questions
  FOR INSERT TO authenticated
  WITH CHECK (
    ((SELECT auth.uid()) = user_id AND answer_text IS NULL AND answered_at IS NULL AND is_auto_generated IS NOT TRUE)
    OR (SELECT public.is_admin())
  );

DROP POLICY IF EXISTS "Authenticated users can ask country questions" ON public.country_questions;
CREATE POLICY "Authenticated users can ask country questions" ON public.country_questions
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id AND answer_text IS NULL AND answered_at IS NULL AND is_auto_generated IS NOT TRUE);

DROP POLICY IF EXISTS "Authenticated users can ask material questions" ON public.material_questions;
CREATE POLICY "Authenticated users can ask material questions" ON public.material_questions
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id AND answer_text IS NULL AND answered_at IS NULL AND is_auto_generated IS NOT TRUE);

DROP POLICY IF EXISTS "Authenticated users can ask product line questions" ON public.product_line_questions;
CREATE POLICY "Authenticated users can ask product line questions" ON public.product_line_questions
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id AND answer_text IS NULL AND answered_at IS NULL AND is_auto_generated IS NOT TRUE);

-- ── Фото товаров: правит админ, смотрят все (правило чтения отдельное) ──────
DROP POLICY IF EXISTS "Admins can manage product images" ON public.product_images;
CREATE POLICY "Admins can manage product images" ON public.product_images
  FOR ALL TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

-- ── Чтение хранилища: названные бакеты — всем, остальное — админу ───────────
-- Новый бакет закрыт, пока его не внесли в этот список. Картинки сайта отдаются
-- по публичным ссылкам мимо этих правил, на витрину список не влияет.
DROP POLICY IF EXISTS "Public read access for images" ON storage.objects;
CREATE POLICY "Public read access for images" ON storage.objects
  FOR SELECT TO public
  USING (
    bucket_id = ANY (ARRAY['product-images', 'category-images', 'brand-logos', 'product-line-logos', 'slides-images',
                           'banners', 'review-images', 'animations', 'menu-item-images'])
    OR (SELECT public.current_user_has_role_internal('admin'))
  );

-- ── Сводка продаж на главной админки — только админу ────────────────────────
-- Тело снято с боя 28.12.2026, добавлена проверка в начале.
CREATE OR REPLACE FUNCTION public.get_dashboard_stats()
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  result JSON;
  month_start TIMESTAMPTZ := date_trunc('month', now());
BEGIN
  IF coalesce(auth.role(), '') IN ('anon', 'authenticated') AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Доступ запрещён: сводка продаж — только администратору' USING ERRCODE = '42501';
  END IF;

  SELECT json_build_object(
    'revenue_month', (
      SELECT COALESCE(SUM(amount), 0) FROM (
        SELECT final_amount AS amount FROM orders
        WHERE status IN ('confirmed', 'delivered') AND created_at >= month_start
        UNION ALL
        SELECT final_amount AS amount FROM guest_checkouts
        WHERE status IN ('confirmed', 'delivered') AND created_at >= month_start
      ) sub
    ),
    'revenue_total', (
      SELECT COALESCE(SUM(amount), 0) FROM (
        SELECT final_amount AS amount FROM orders
        WHERE status IN ('confirmed', 'delivered')
        UNION ALL
        SELECT final_amount AS amount FROM guest_checkouts
        WHERE status IN ('confirmed', 'delivered')
      ) sub
    ),
    'orders_month', (
      SELECT COUNT(*) FROM (
        SELECT id FROM orders WHERE created_at >= month_start AND status != 'cancelled'
        UNION ALL
        SELECT id FROM guest_checkouts WHERE created_at >= month_start AND status != 'cancelled'
      ) sub
    ),
    'orders_total', (
      SELECT COUNT(*) FROM (
        SELECT id FROM orders WHERE status != 'cancelled'
        UNION ALL
        SELECT id FROM guest_checkouts WHERE status != 'cancelled'
      ) sub
    ),
    'orders_pending', (
      SELECT COUNT(*) FROM (
        SELECT id FROM orders WHERE status IN ('new', 'pending')
        UNION ALL
        SELECT id FROM guest_checkouts WHERE status IN ('new', 'pending')
      ) sub
    ),
    'orders_delivered', (
      SELECT COUNT(*) FROM (
        SELECT id FROM orders WHERE status = 'delivered'
        UNION ALL
        SELECT id FROM guest_checkouts WHERE status = 'delivered'
      ) sub
    ),
    'avg_order_month', (
      SELECT COALESCE(ROUND(AVG(amount)), 0) FROM (
        SELECT final_amount AS amount FROM orders
        WHERE status IN ('confirmed', 'delivered') AND created_at >= month_start
        UNION ALL
        SELECT final_amount AS amount FROM guest_checkouts
        WHERE status IN ('confirmed', 'delivered') AND created_at >= month_start
      ) sub
    ),
    'top_products', (
      SELECT COALESCE(json_agg(row_to_json(t)), '[]'::json) FROM (
        SELECT
          p.id,
          p.name,
          p.price,
          p.sales_count,
          (SELECT pi.image_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.display_order LIMIT 1) AS image_url
        FROM products p
        WHERE p.sales_count > 0
        ORDER BY p.sales_count DESC
        LIMIT 5
      ) t
    ),
    'revenue_by_day', (
      SELECT COALESCE(json_agg(row_to_json(t) ORDER BY t.day), '[]'::json) FROM (
        SELECT
          d.day::date AS day,
          COALESCE(SUM(sub.amount), 0) AS revenue,
          COALESCE(COUNT(sub.id), 0) AS order_count
        FROM generate_series(
          (now() - interval '6 days')::date,
          now()::date,
          '1 day'::interval
        ) AS d(day)
        LEFT JOIN (
          SELECT id, final_amount AS amount, created_at::date AS day FROM orders
          WHERE status IN ('confirmed', 'delivered') AND created_at >= now() - interval '7 days'
          UNION ALL
          SELECT id, final_amount AS amount, created_at::date AS day FROM guest_checkouts
          WHERE status IN ('confirmed', 'delivered') AND created_at >= now() - interval '7 days'
        ) sub ON sub.day = d.day::date
        GROUP BY d.day
      ) t
    )
  ) INTO result;

  RETURN result;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.get_dashboard_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_dashboard_stats() TO authenticated, service_role;

-- ── Проверка итога ──────────────────────────────────────────────────────────
DO $$
DECLARE
  v_left text;
BEGIN
  SELECT string_agg(format('%s: «%s»', tablename, policyname), '; ') INTO v_left
    FROM pg_policies
   WHERE schemaname = 'public'
     AND tablename IN ('profiles', 'orders', 'order_items', 'product_images')
     AND cmd IN ('INSERT', 'ALL')
     AND roles && ARRAY['public', 'anon', 'authenticated']::name[]
     AND coalesce(qual, '') || coalesce(with_check, '') !~ '(is_admin|has_role_internal)';
  IF v_left IS NOT NULL THEN
    RAISE EXCEPTION 'остались лишние правила записи — %', v_left;
  END IF;

  SELECT string_agg(policyname, '; ') INTO v_left
    FROM pg_policies
   WHERE schemaname = 'storage' AND tablename = 'objects' AND cmd IN ('SELECT', 'ALL') AND btrim(qual) = 'true';
  IF v_left IS NOT NULL THEN
    RAISE EXCEPTION 'хранилище читается целиком — %', v_left;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger
                  WHERE tgrelid = 'public.profiles'::regclass AND tgname = 'trigger_protect_profile_shop_fields' AND tgenabled = 'O') THEN
    RAISE EXCEPTION 'защита полей профиля не включилась';
  END IF;

  IF has_function_privilege('anon', 'public.get_dashboard_stats()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.create_order(jsonb, text, text, jsonb, jsonb, integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'функции остались открытыми';
  END IF;
END $$;
