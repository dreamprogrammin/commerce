-- Подарок ко дню рождения — один на каждый день рождения ребёнка и не больше
-- трёх в год на покупателя.
--
-- Подбор игрушек — одним правилом для «Подобрали для вас» и для идей ко дню
-- рождения. Раньше условие по возрасту было написано в двух местах по-разному, а
-- порядок шёл только по продажам: двенадцатилетнему предлагались батарейки и
-- книжка «от полутора лет», а отсутствующее и уже купленное не отсеивалось.
--
-- Прежние тела сняты с прода 28.12.2026, на них и рассчитана проверка ниже.

DO $check$
DECLARE v_bad text;
BEGIN
  SELECT string_agg(e.n, ', ') INTO v_bad
  FROM (VALUES ('check_birthday_notifications', 'cd32db465a9d44941d04d3bb64b07422'),
               ('get_personalized_recommendations', '0092e48bb373807f231eb35901742d6b')) e(n, h)
  WHERE (SELECT array_agg(md5(regexp_replace(p.prosrc, '\s+', '', 'g'))) FROM pg_proc p
         WHERE p.pronamespace = 'public'::regnamespace AND p.proname = e.n) IS DISTINCT FROM ARRAY[e.h];
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'База не та, под которую готовилась миграция: %', v_bad;
  END IF;
END $check$;

-- Что из наличия предложить покупателю. Возраст и пол пустые — подходит любое.
--
-- Не предлагаются: купленное (и та же модель другого цвета) и то, что привязано
-- к товарам как дополнение, — батарейки, упаковка. От модели с несколькими
-- цветами берётся один.
--
-- Порядок: сначала по две игрушки из раздела, чтобы подбор не состоял из одних
-- кукол; среди них — чем ближе «от N лет» к возрасту ребёнка, тем раньше.
CREATE FUNCTION public.pick_toys(
  p_user_id uuid,
  p_limit integer,
  p_age_months integer DEFAULT NULL,
  p_gender text DEFAULT NULL
)
 RETURNS TABLE(product_id uuid, place bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  WITH bought AS (
    SELECT DISTINCT COALESCE(b.model_group_id, b.id::text) AS model
    FROM public.orders o
    JOIN public.order_items oi ON oi.order_id = o.id
    JOIN public.products b ON b.id = oi.product_id
    WHERE o.user_id = p_user_id AND o.status <> 'cancelled'
  ),
  fit AS (
    SELECT
      p.id,
      p.category_id,
      COALESCE(p.sales_count, 0) AS sold,
      COALESCE(p_age_months - COALESCE(p.min_age_months, 0), 0) AS age_gap,
      row_number() OVER (
        PARTITION BY COALESCE(p.model_group_id, p.id::text)
        ORDER BY p.sales_count DESC NULLS LAST, random()
      ) AS colour
    FROM public.products p
    WHERE p.is_active
      AND p.stock_quantity > 0
      AND COALESCE(p.model_group_id, p.id::text) NOT IN (SELECT model FROM bought)
      AND NOT EXISTS (SELECT 1 FROM public.products main WHERE p.id = ANY (main.accessory_ids))
      AND (p_gender IS NULL OR p.gender IS NULL OR p.gender IN ('unisex', p_gender))
      AND (p_age_months IS NULL OR (
        p_age_months >= COALESCE(p.min_age_months, 0)
        AND (
          p.max_age_months IS NULL
          -- «от 6 до 0» — верхней границы нет, как и на сайте (utils/productAge.ts)
          OR p.max_age_months <= COALESCE(p.min_age_months, 0)
          -- «до 3 лет» подходит и в 3 года 5 месяцев
          OR p_age_months <= p.max_age_months + CASE WHEN p.max_age_months % 12 = 0 THEN 11 ELSE 0 END
        )
      ))
  ),
  shelved AS (
    SELECT f.*, random() AS dice,
      row_number() OVER (PARTITION BY f.category_id ORDER BY f.age_gap, f.sold DESC, random()) AS on_shelf
    FROM fit f
    WHERE f.colour = 1
  )
  SELECT s.id, row_number() OVER (ORDER BY (s.on_shelf - 1) / 2, s.age_gap, s.sold DESC, s.dice)
  FROM shelved s
  ORDER BY 2
  LIMIT p_limit;
$function$;

GRANT EXECUTE ON FUNCTION public.pick_toys(uuid, integer, integer, text) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_personalized_recommendations(p_user_id uuid, p_limit integer DEFAULT 10)
 RETURNS TABLE(id uuid, name text, slug text, description text, price numeric, final_price numeric, category_id uuid, bonus_points_award integer, stock_quantity integer, sales_count integer, is_active boolean, min_age_years integer, max_age_years integer, gender text, accessory_ids uuid[], is_accessory boolean, barcode text, brand_id uuid, origin_country_id integer, material_id integer, discount_percentage numeric, created_at timestamp with time zone, updated_at timestamp with time zone, product_images json)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  v_ids uuid[];
BEGIN
  -- Есть дети: по возрасту и полу каждого, дети — по очереди
  SELECT array_agg(t.product_id ORDER BY t.place) INTO v_ids
  FROM (
    SELECT k.product_id, min(k.place) AS place
    FROM public.children c
    CROSS JOIN LATERAL public.pick_toys(
      p_user_id,
      p_limit,
      (EXTRACT(YEAR FROM age(c.birth_date)) * 12 + EXTRACT(MONTH FROM age(c.birth_date)))::integer,
      c.gender
    ) k
    WHERE c.user_id = p_user_id
    GROUP BY k.product_id
    ORDER BY min(k.place)
    LIMIT p_limit
  ) t;

  -- Детей нет: из разделов, которые покупатель смотрел, но не то, что уже видел
  IF v_ids IS NULL THEN
    SELECT array_agg(t.product_id ORDER BY t.place) INTO v_ids
    FROM (
      SELECT k.product_id, k.place
      FROM public.pick_toys(p_user_id, NULL) k
      JOIN public.products p ON p.id = k.product_id
      WHERE p.category_id IN (
          SELECT seen.category_id
          FROM public.product_views v
          JOIN public.products seen ON seen.id = v.product_id
          WHERE v.user_id = p_user_id
        )
        AND NOT EXISTS (
          SELECT 1 FROM public.product_views v
          WHERE v.user_id = p_user_id AND v.product_id = p.id
        )
      ORDER BY k.place
      LIMIT p_limit
    ) t;
  END IF;

  -- Ничего не смотрел: популярное
  IF v_ids IS NULL THEN
    SELECT array_agg(k.product_id ORDER BY k.place) INTO v_ids
    FROM public.pick_toys(p_user_id, p_limit) k;
  END IF;

  RETURN QUERY
  SELECT
    p.id, p.name, p.slug, p.description, p.price, p.final_price, p.category_id, p.bonus_points_award,
    p.stock_quantity, p.sales_count, p.is_active, p.min_age_years, p.max_age_years, p.gender,
    p.accessory_ids, p.is_accessory, p.barcode, p.brand_id, p.origin_country_id, p.material_id,
    p.discount_percentage, p.created_at, p.updated_at,
    COALESCE((
      SELECT json_agg(
        json_build_object(
          'id', pi.id, 'product_id', pi.product_id, 'image_url', pi.image_url,
          'alt_text', pi.alt_text, 'display_order', pi.display_order,
          'blur_placeholder', pi.blur_placeholder, 'created_at', pi.created_at
        ) ORDER BY pi.display_order
      )
      FROM public.product_images pi
      WHERE pi.product_id = p.id
    ), '[]'::json)
  FROM unnest(v_ids) WITH ORDINALITY AS pick(product_id, place)
  JOIN public.products p ON p.id = pick.product_id
  ORDER BY pick.place;
END;
$function$;

CREATE OR REPLACE FUNCTION public.check_birthday_notifications()
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  -- Напоминаем за неделю
  v_day CONSTANT date := current_date + 7;
  v_year CONSTANT integer := EXTRACT(YEAR FROM v_day);
  v_child record;
  v_with_bonus boolean;
  v_balance integer;
  v_start text;
  v_age text;
  v_ideas text;
  v_link text;
  v_processed integer := 0;
BEGIN
  FOR v_child IN
    SELECT c.id, c.user_id, c.name, c.gender, (v_year - EXTRACT(YEAR FROM c.birth_date))::integer AS years
    FROM public.children c
    JOIN public.profiles p ON p.id = c.user_id
    -- Дата в будущем — описка. Кто родился 29 февраля, в обычный год празднует 28-го.
    WHERE EXTRACT(YEAR FROM c.birth_date) < v_year
      AND (c.birth_date + make_interval(years => (v_year - EXTRACT(YEAR FROM c.birth_date))::integer))::date = v_day
    ORDER BY c.created_at, c.id
  LOOP
    -- Подарок — один на день рождения этого года. Смотрим журнал бонусов, а не
    -- карточку ребёнка: имя и дату в ней покупатель может уточнить.
    CONTINUE WHEN EXISTS (
      SELECT 1 FROM public.bonus_transactions b
      WHERE b.user_id = v_child.user_id
        AND b.transaction_type = 'birthday'
        AND b.metadata->>'child_id' = v_child.id::text
        AND b.metadata->>'birthday_year' = v_year::text
    );

    -- И не больше трёх в год на покупателя. В начислениях до этой миграции год не
    -- записан: день рождения был через неделю после них.
    v_with_bonus := (
      SELECT count(*) < 3 FROM public.bonus_transactions b
      WHERE b.user_id = v_child.user_id
        AND b.transaction_type = 'birthday'
        AND COALESCE(b.metadata->>'birthday_year', EXTRACT(YEAR FROM b.created_at::date + 7)::text) = v_year::text
    );

    v_start := format('Через 7 дней %s исполнится ', v_child.name);

    -- Сверх трёх — напоминание без подарка, одно на имя в год
    CONTINUE WHEN NOT v_with_bonus AND EXISTS (
      SELECT 1 FROM public.notifications n
      WHERE n.user_id = v_child.user_id
        AND n.type = 'birthday_reminder'
        AND EXTRACT(YEAR FROM n.created_at::date + 7) = v_year
        AND starts_with(n.body, v_start)
    );

    v_age := v_child.years || CASE
      WHEN v_child.years % 10 = 1 AND v_child.years % 100 <> 11 THEN ' год'
      WHEN v_child.years % 10 BETWEEN 2 AND 4 AND v_child.years % 100 NOT BETWEEN 12 AND 14 THEN ' года'
      ELSE ' лет'
    END;

    SELECT string_agg(p.name, ', ' ORDER BY k.place),
           (array_agg('/catalog/products/' || p.slug ORDER BY k.place))[1]
      INTO v_ideas, v_link
      FROM public.pick_toys(v_child.user_id, 3, v_child.years * 12, v_child.gender) k
      JOIN public.products p ON p.id = k.product_id;

    IF v_with_bonus THEN
      UPDATE public.profiles
      SET active_bonus_balance = active_bonus_balance + 1000
      WHERE id = v_child.user_id
      RETURNING active_bonus_balance INTO v_balance;

      INSERT INTO public.bonus_transactions (
        user_id, amount, transaction_type, status, balance_after, description, metadata
      ) VALUES (
        v_child.user_id, 1000, 'birthday', 'completed', v_balance,
        format('Бонусы ко дню рождения %s (%s)', v_child.name, v_age),
        jsonb_build_object('child_id', v_child.id, 'birthday_year', v_year)
      );
    END IF;

    INSERT INTO public.notifications (user_id, type, title, body, link, is_read)
    VALUES (
      v_child.user_id,
      'birthday_reminder',
      '🎂 Скоро день рождения!',
      v_start || v_age || '!'
        || COALESCE(E'\nИдеи подарков: ' || v_ideas || '.', '')
        || CASE WHEN v_with_bonus THEN E'\n🎁 Вам начислено 1000 бонусов!' ELSE '' END,
      COALESCE(v_link, '/catalog'),
      false
    );

    v_processed := v_processed + 1;
  END LOOP;

  RETURN format('Обработано: %s уведомлений о днях рождения', v_processed);
END;
$function$;

-- Запускает расписание, посетителям она не нужна
REVOKE EXECUTE ON FUNCTION public.check_birthday_notifications() FROM PUBLIC, anon, authenticated;

DO $check$
BEGIN
  IF (SELECT count(*) FROM pg_proc WHERE pronamespace = 'public'::regnamespace
      AND proname IN ('pick_toys', 'get_personalized_recommendations', 'check_birthday_notifications')) <> 3 THEN
    RAISE EXCEPTION 'У одной из функций осталось две версии';
  END IF;
  IF has_function_privilege('authenticated', 'public.check_birthday_notifications()', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.pick_toys(uuid, integer, integer, text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.get_personalized_recommendations(uuid, integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Права на функции не те';
  END IF;
END $check$;
