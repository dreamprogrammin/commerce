-- ============================================================================
-- Приёмка товаров: задание на телефон и сверка на ноутбуке (28 ноября 2026)
--
-- Владелец 28.11: «я выбираю поставщика — можно его выделить или поставить
-- галочку, и сверху будут меню типа „выгрузить на телефон“, и на телефон
-- передаются данные товаров о поставке; второй пункт — если товары были
-- приняты через телефон, то „загрузить из телефона“, и туда загружаются
-- товары, которые были приняты по факту, и далее мы сверяем со списком».
-- Решения владельца в окне вопросов: остаток прибавляет только ноутбук
-- («Принять»), телефон только считает и отправляет; каждый поставщик —
-- отдельный документ на телефоне.
--
--   • receiving_tasks — задание: поставщик, его заказы, выгруженные на
--     телефон (order_ids), день и статус: sent («на телефоне») → uploaded
--     («посчитано») → done («принято»); cancelled — отозвано с ноутбука.
--     Активное задание (sent, uploaded) у поставщика одно — уникальный индекс.
--   • counts — счёт телефона { "<product_id>": штук }; base — сколько штук по
--     заказам задания было принято, когда телефон начинал счёт. Приняли
--     что-то в обход телефона (окном «Принять» в «Поставках») — base не
--     совпадёт, и счёт, в котором те же коробки, второй раз не примется.
--     revision — номер присланного счёта: ноутбук принимает тот, что видел.
--   • admin_send_receiving_tasks — «Выгрузить на телефон»: заказы
--     группируются по поставщику; у поставщика уже есть задание на телефоне —
--     его состав заменяется; посчитанное и ещё не принятое — отказ.
--   • admin_upload_receiving_count — телефон: «Отправить на ноутбук».
--     Повторная отправка до «Принять» заменяет счёт.
--   • admin_receive_receiving_task — ноутбук: «Принять» итог сверки. Штуки
--     товара раскладываются по заказам задания — старым первым, до
--     заказанного; лишнее — последнему. Каждый заказ принимает
--     admin_receive_supplier_order (20261126140000): остатки, «Товар снова в
--     наличии», показ новых товаров, — всё в одной транзакции.
--   • admin_cancel_receiving_task — «Отозвать с телефона».
--
-- Таблица закрыта RLS без политик, функции — только ключу сервиса: их зовут
-- маршруты /api/admin/receiving* после requireAdmin, кто сделал — параметром,
-- сверяется с profiles.role (как 20261031160000_supplier_orders). Прежние
-- функции не пересоздаются: живая сборка с master этой миграции не замечает.
-- ============================================================================

-- ── 0. Проверка состояния ────────────────────────────────────────────────────
DO $$
BEGIN
  IF to_regclass('public.receiving_tasks') IS NOT NULL THEN
    RAISE EXCEPTION 'receiving_tasks уже есть — миграция применена?';
  END IF;
  IF to_regprocedure('public.admin_receive_supplier_order(uuid, jsonb, uuid, boolean)') IS NULL THEN
    RAISE EXCEPTION 'нет admin_receive_supplier_order(uuid, jsonb, uuid, boolean) — сначала 20261126140000_supplier_deliveries';
  END IF;
  IF (SELECT count(*) FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'supplier_orders' AND column_name IN ('expected_at', 'planned_at')) <> 2 THEN
    RAISE EXCEPTION 'нет дат поставки — сначала 20261126140000 и 20261127120000';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc
             WHERE pronamespace = 'public'::regnamespace
               AND proname IN ('admin_send_receiving_tasks', 'admin_upload_receiving_count',
                               'admin_receive_receiving_task', 'admin_cancel_receiving_task')) THEN
    RAISE EXCEPTION 'функции заданий приёмки уже есть';
  END IF;
END $$;

-- ── 1. Таблица ───────────────────────────────────────────────────────────────
CREATE TABLE public.receiving_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE CASCADE,
  -- Заказы поставщика в задании; строки и номера — в supplier_orders
  order_ids uuid[] NOT NULL CHECK (cardinality(order_ids) BETWEEN 1 AND 50),
  -- День «Приёмки товаров», с которого выгрузили
  day date NOT NULL,
  status text NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'uploaded', 'done', 'cancelled')),
  -- Счёт телефона: { "<product_id>": штук }, только больше нуля
  counts jsonb CHECK (counts IS NULL OR jsonb_typeof(counts) = 'object'),
  -- Принято по заказам задания, штук, когда телефон начинал счёт
  base integer CHECK (base IS NULL OR base >= 0),
  -- Сколько раз телефон присылал счёт
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  -- Что принял ноутбук после сверки: [{ product_id, quantity }]
  accepted jsonb CHECK (accepted IS NULL OR jsonb_typeof(accepted) = 'array'),
  sent_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  uploaded_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  uploaded_at timestamptz,
  closed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  closed_at timestamptz,
  CONSTRAINT receiving_tasks_counted CHECK (
    status NOT IN ('uploaded', 'done') OR (counts IS NOT NULL AND base IS NOT NULL AND uploaded_at IS NOT NULL AND revision > 0)),
  CONSTRAINT receiving_tasks_closed CHECK ((status IN ('done', 'cancelled')) = (closed_at IS NOT NULL))
);

COMMENT ON TABLE public.receiving_tasks IS
  'Приёмка товаров: задание на телефон — заказы поставщика, счёт телефона и приёмка на ноутбуке (28.11.2026)';

-- У поставщика на телефоне — один документ
CREATE UNIQUE INDEX receiving_tasks_one_active ON public.receiving_tasks (supplier_id) WHERE status IN ('sent', 'uploaded');
CREATE INDEX receiving_tasks_supplier ON public.receiving_tasks (supplier_id, sent_at DESC);

ALTER TABLE public.receiving_tasks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.receiving_tasks FROM anon, authenticated;
-- Сервер читает ключом сервиса; пишут только функции ниже
GRANT SELECT ON public.receiving_tasks TO service_role;

-- ── 2. «Выгрузить на телефон» ────────────────────────────────────────────────
CREATE FUNCTION public.admin_send_receiving_tasks(p_order_ids uuid[], p_day date, p_admin_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_ids uuid[];
  v_number integer;
  v_group record;
  v_task receiving_tasks%ROWTYPE;
  v_result jsonb := '[]'::jsonb;
BEGIN
  IF (SELECT role FROM profiles WHERE id = p_admin_id) IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Выгружать приёмку на телефон может только администратор';
  END IF;
  IF p_day IS NULL THEN
    RAISE EXCEPTION 'Не указан день приёмки';
  END IF;
  v_ids := ARRAY(SELECT DISTINCT x FROM unnest(p_order_ids) AS x WHERE x IS NOT NULL);
  IF cardinality(v_ids) = 0 THEN
    RAISE EXCEPTION 'Не выбран ни один поставщик';
  END IF;
  IF cardinality(v_ids) > 200 THEN
    RAISE EXCEPTION 'Слишком много заказов за раз';
  END IF;

  -- Заказы — под блокировку по порядку id: «Принять» в ту же секунду подождёт
  PERFORM 1 FROM supplier_orders WHERE id = ANY (v_ids) ORDER BY id FOR UPDATE;
  IF (SELECT count(*) FROM supplier_orders WHERE id = ANY (v_ids)) <> cardinality(v_ids) THEN
    RAISE EXCEPTION 'Заказ не найден — обновите страницу';
  END IF;
  SELECT number INTO v_number FROM supplier_orders
  WHERE id = ANY (v_ids) AND status NOT IN ('ordered', 'in_transit')
  ORDER BY number LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Заказ №% уже закрыт или ещё не отправлен поставщику — обновите страницу', v_number;
  END IF;

  FOR v_group IN
    SELECT o.supplier_id, s.name, array_agg(o.id ORDER BY o.number) AS ids
    FROM supplier_orders o
    JOIN suppliers s ON s.id = o.supplier_id
    WHERE o.id = ANY (v_ids)
    GROUP BY o.supplier_id, s.name
    ORDER BY o.supplier_id
  LOOP
    SELECT * INTO v_task FROM receiving_tasks
    WHERE supplier_id = v_group.supplier_id AND status IN ('sent', 'uploaded')
    FOR UPDATE;
    IF FOUND AND v_task.status = 'uploaded' THEN
      RAISE EXCEPTION 'У «%» счёт с телефона ждёт сверки — сначала примите его или отзовите', v_group.name;
    END IF;
    IF FOUND THEN
      UPDATE receiving_tasks
      SET order_ids = v_group.ids, day = p_day, sent_by = p_admin_id, sent_at = now()
      WHERE id = v_task.id
      RETURNING * INTO v_task;
    ELSE
      INSERT INTO receiving_tasks (supplier_id, order_ids, day, sent_by)
      VALUES (v_group.supplier_id, v_group.ids, p_day, p_admin_id)
      RETURNING * INTO v_task;
    END IF;
    v_result := v_result || jsonb_build_object(
      'id', v_task.id,
      'supplier_id', v_task.supplier_id,
      'order_ids', to_jsonb(v_task.order_ids),
      'status', v_task.status,
      'sent_at', v_task.sent_at);
  END LOOP;
  RETURN v_result;
END;
$function$;

-- ── 3. Телефон: «Отправить на ноутбук» ───────────────────────────────────────
CREATE FUNCTION public.admin_upload_receiving_count(p_task_id uuid, p_counts jsonb, p_base integer, p_admin_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_task receiving_tasks%ROWTYPE;
  v_number integer;
  v_base integer;
  v_counts jsonb;
BEGIN
  IF (SELECT role FROM profiles WHERE id = p_admin_id) IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Отправлять счёт приёмки может только администратор';
  END IF;
  SELECT * INTO v_task FROM receiving_tasks WHERE id = p_task_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Задание на приёмку не найдено';
  END IF;
  IF v_task.status = 'done' THEN
    RAISE EXCEPTION 'Эта поставка уже принята на ноутбуке';
  END IF;
  IF v_task.status = 'cancelled' THEN
    RAISE EXCEPTION 'Задание отозвано с ноутбука — счёт не отправить. Пусть поставщика выгрузят на телефон заново';
  END IF;

  IF jsonb_typeof(p_counts) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Не передан счёт';
  END IF;
  -- CASE — порядок проверок: число не из JSON-числа не приводится
  IF EXISTS (SELECT 1 FROM jsonb_each(p_counts) AS e
             WHERE CASE WHEN jsonb_typeof(e.value) = 'number'
                        THEN e.value::numeric <> trunc(e.value::numeric) OR e.value::numeric NOT BETWEEN 0 AND 9999
                        ELSE true END) THEN
    RAISE EXCEPTION 'Посчитать можно от 0 до 9999 штук';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_counts) AS k
             WHERE k !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$') THEN
    RAISE EXCEPTION 'В счёте неверный товар';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_counts) AS k
             WHERE NOT EXISTS (SELECT 1 FROM supplier_order_items i
                               WHERE i.order_id = ANY (v_task.order_ids) AND i.product_id = k::uuid)) THEN
    RAISE EXCEPTION 'В счёте товар не из заказов поставщика — обновите страницу';
  END IF;
  SELECT jsonb_object_agg(e.key, e.value::numeric::integer) INTO v_counts
  FROM jsonb_each(p_counts) AS e
  WHERE e.value::numeric > 0;
  IF v_counts IS NULL THEN
    RAISE EXCEPTION 'Ничего не посчитано';
  END IF;

  SELECT number INTO v_number FROM supplier_orders
  WHERE id = ANY (v_task.order_ids) AND status NOT IN ('ordered', 'in_transit')
  ORDER BY number LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Заказ №% уже закрыт — счёт не отправить. Пусть поставщика выгрузят на телефон заново', v_number;
  END IF;
  -- Пока шёл счёт, по заказам приняли в обход телефона — в счёте те же коробки
  SELECT coalesce(sum(received_quantity), 0) INTO v_base
  FROM supplier_order_items WHERE order_id = ANY (v_task.order_ids);
  IF p_base IS DISTINCT FROM v_base THEN
    RAISE EXCEPTION 'Пока шёл счёт, по заказам поставщика уже принимали товар — этот счёт устарел'
      USING HINT = 'stale';
  END IF;

  UPDATE receiving_tasks
  SET status = 'uploaded', counts = v_counts, base = v_base, revision = revision + 1,
      uploaded_by = p_admin_id, uploaded_at = now()
  WHERE id = p_task_id
  RETURNING * INTO v_task;

  RETURN jsonb_build_object(
    'id', v_task.id,
    'status', v_task.status,
    'revision', v_task.revision,
    'uploaded_at', v_task.uploaded_at,
    'units', (SELECT sum(e.value::integer) FROM jsonb_each_text(v_counts) AS e));
END;
$function$;

-- ── 4. Ноутбук: «Принять» итог сверки ────────────────────────────────────────
CREATE FUNCTION public.admin_receive_receiving_task(p_task_id uuid, p_items jsonb, p_revision integer, p_admin_id uuid, p_close boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_task receiving_tasks%ROWTYPE;
  v_number integer;
  v_base integer;
  v_item record;
  v_line record;
  v_left integer;
  v_take integer;
  v_alloc jsonb := '{}'::jsonb;
  v_order record;
  v_items jsonb;
  v_res jsonb;
  v_units integer := 0;
  v_notified integer := 0;
  v_received jsonb := '[]'::jsonb;
  v_shown jsonb := '[]'::jsonb;
  v_orders jsonb := '[]'::jsonb;
  v_untouched jsonb := '[]'::jsonb;
BEGIN
  IF (SELECT role FROM profiles WHERE id = p_admin_id) IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Принимать товар может только администратор';
  END IF;
  SELECT * INTO v_task FROM receiving_tasks WHERE id = p_task_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Задание на приёмку не найдено';
  END IF;
  IF v_task.status = 'sent' THEN
    RAISE EXCEPTION 'Телефон ещё не прислал счёт';
  END IF;
  IF v_task.status = 'done' THEN
    RAISE EXCEPTION 'Эта поставка уже принята';
  END IF;
  IF v_task.status = 'cancelled' THEN
    RAISE EXCEPTION 'Задание отозвано — принимать нечего';
  END IF;
  IF p_revision IS DISTINCT FROM v_task.revision THEN
    RAISE EXCEPTION 'Телефон прислал новый счёт — загрузите его заново'
      USING HINT = 'recount';
  END IF;

  -- Заказы — под блокировку по порядку id, как в «Выгрузить на телефон»
  PERFORM 1 FROM supplier_orders WHERE id = ANY (v_task.order_ids) ORDER BY id FOR UPDATE;
  SELECT number INTO v_number FROM supplier_orders
  WHERE id = ANY (v_task.order_ids) AND status NOT IN ('ordered', 'in_transit')
  ORDER BY number LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Заказ №% уже закрыт — отзовите задание и выгрузите поставщика на телефон заново', v_number;
  END IF;
  SELECT coalesce(sum(received_quantity), 0) INTO v_base
  FROM supplier_order_items WHERE order_id = ANY (v_task.order_ids);
  IF v_base <> v_task.base THEN
    RAISE EXCEPTION 'После счёта на телефоне по заказам поставщика уже принимали товар — сверка устарела: отзовите задание и посчитайте заново'
      USING HINT = 'stale';
  END IF;

  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Не переданы строки приёмки';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_to_recordset(p_items) AS r(product_id uuid, quantity integer)
             WHERE r.product_id IS NULL OR r.quantity IS NULL OR r.quantity NOT BETWEEN 0 AND 9999) THEN
    RAISE EXCEPTION 'Принять можно от 0 до 9999 штук';
  END IF;
  IF (SELECT count(*) - count(DISTINCT r.product_id)
      FROM jsonb_to_recordset(p_items) AS r(product_id uuid, quantity integer)) > 0 THEN
    RAISE EXCEPTION 'Товар повторяется в приёмке';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_to_recordset(p_items) AS r(product_id uuid, quantity integer)
             WHERE NOT EXISTS (SELECT 1 FROM supplier_order_items i
                               WHERE i.order_id = ANY (v_task.order_ids) AND i.product_id = r.product_id)) THEN
    RAISE EXCEPTION 'В приёмке товар не из заказов поставщика';
  END IF;
  IF NOT p_close AND NOT EXISTS (SELECT 1 FROM jsonb_to_recordset(p_items) AS r(product_id uuid, quantity integer)
                                 WHERE r.quantity > 0) THEN
    RAISE EXCEPTION 'Не указано, сколько пришло';
  END IF;

  -- Раскладка по заказам: старые первыми, до заказанного; лишнее — последнему
  FOR v_item IN SELECT r.product_id, r.quantity
                FROM jsonb_to_recordset(p_items) AS r(product_id uuid, quantity integer)
                WHERE r.quantity > 0 ORDER BY r.product_id LOOP
    v_left := v_item.quantity;
    FOR v_line IN
      SELECT o.id AS order_id,
             greatest(i.quantity - i.received_quantity, 0) AS rest,
             row_number() OVER (ORDER BY o.number DESC) = 1 AS is_last
      FROM supplier_order_items i
      JOIN supplier_orders o ON o.id = i.order_id
      WHERE i.order_id = ANY (v_task.order_ids) AND i.product_id = v_item.product_id
      ORDER BY o.number
    LOOP
      v_take := CASE WHEN v_line.is_last THEN v_left ELSE least(v_left, v_line.rest) END;
      IF v_take > 0 THEN
        v_alloc := jsonb_set(v_alloc, ARRAY[v_line.order_id::text],
          coalesce(v_alloc -> v_line.order_id::text, '{}'::jsonb) || jsonb_build_object(v_item.product_id::text, v_take));
        v_left := v_left - v_take;
      END IF;
      EXIT WHEN v_left = 0;
    END LOOP;
  END LOOP;

  FOR v_order IN SELECT id, number FROM supplier_orders WHERE id = ANY (v_task.order_ids) ORDER BY number LOOP
    SELECT coalesce(jsonb_agg(jsonb_build_object('product_id', e.key, 'quantity', e.value::integer) ORDER BY e.key), '[]'::jsonb)
    INTO v_items
    FROM jsonb_each_text(coalesce(v_alloc -> v_order.id::text, '{}'::jsonb)) AS e;
    IF jsonb_array_length(v_items) = 0 THEN
      -- Этому заказу сегодня ничего. «Остального не будет» закрывает его, только
      -- если по нему что-то пришло раньше; иначе он остаётся открытым — его отменяют
      v_items := NULL;
      IF p_close THEN
        SELECT jsonb_build_array(jsonb_build_object('product_id', product_id, 'quantity', 0)) INTO v_items
        FROM supplier_order_items
        WHERE order_id = v_order.id AND received_quantity > 0 AND product_id IS NOT NULL
        LIMIT 1;
      END IF;
      IF v_items IS NULL THEN
        v_untouched := v_untouched || to_jsonb(v_order.number);
        CONTINUE;
      END IF;
    END IF;
    v_res := admin_receive_supplier_order(v_order.id, v_items, p_admin_id, p_close);
    v_units := v_units + (v_res ->> 'units')::integer;
    v_notified := v_notified + (v_res ->> 'notified')::integer;
    v_received := v_received || coalesce(v_res -> 'received', '[]'::jsonb);
    v_shown := v_shown || coalesce(v_res -> 'shown', '[]'::jsonb);
    v_orders := v_orders || jsonb_build_object(
      'id', v_order.id, 'number', v_order.number, 'status', v_res ->> 'status', 'units', (v_res ->> 'units')::integer);
  END LOOP;

  IF jsonb_array_length(v_orders) = 0 THEN
    RAISE EXCEPTION 'По заказам поставщика ничего не пришло — принимать и закрывать нечего. Такой заказ отменяют на странице поставщика';
  END IF;

  UPDATE receiving_tasks
  SET status = 'done',
      accepted = (SELECT coalesce(jsonb_agg(jsonb_build_object('product_id', r.product_id, 'quantity', r.quantity) ORDER BY r.product_id), '[]'::jsonb)
                  FROM jsonb_to_recordset(p_items) AS r(product_id uuid, quantity integer)),
      closed_by = p_admin_id,
      closed_at = now()
  WHERE id = p_task_id;

  RETURN jsonb_build_object(
    'id', p_task_id,
    'units', v_units,
    'notified', v_notified,
    'received', v_received,
    'shown', v_shown,
    'orders', v_orders,
    'untouched', v_untouched);
END;
$function$;

-- ── 5. «Отозвать с телефона» ─────────────────────────────────────────────────
CREATE FUNCTION public.admin_cancel_receiving_task(p_task_id uuid, p_admin_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_task receiving_tasks%ROWTYPE;
BEGIN
  IF (SELECT role FROM profiles WHERE id = p_admin_id) IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Отзывать задание может только администратор';
  END IF;
  SELECT * INTO v_task FROM receiving_tasks WHERE id = p_task_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Задание на приёмку не найдено';
  END IF;
  IF v_task.status = 'done' THEN
    RAISE EXCEPTION 'Эта поставка уже принята — отзывать нечего';
  END IF;
  IF v_task.status IN ('sent', 'uploaded') THEN
    UPDATE receiving_tasks
    SET status = 'cancelled', closed_by = p_admin_id, closed_at = now()
    WHERE id = p_task_id
    RETURNING * INTO v_task;
  END IF;
  RETURN jsonb_build_object('id', v_task.id, 'status', v_task.status);
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_send_receiving_tasks(uuid[], date, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_send_receiving_tasks(uuid[], date, uuid) TO service_role;
REVOKE ALL ON FUNCTION public.admin_upload_receiving_count(uuid, jsonb, integer, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_upload_receiving_count(uuid, jsonb, integer, uuid) TO service_role;
REVOKE ALL ON FUNCTION public.admin_receive_receiving_task(uuid, jsonb, integer, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_receive_receiving_task(uuid, jsonb, integer, uuid, boolean) TO service_role;
REVOKE ALL ON FUNCTION public.admin_cancel_receiving_task(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_cancel_receiving_task(uuid, uuid) TO service_role;

-- ── 6. Проверка результата ───────────────────────────────────────────────────
DO $$
DECLARE
  v_fn text;
BEGIN
  IF (SELECT count(*) FROM pg_proc
      WHERE pronamespace = 'public'::regnamespace
        AND proname IN ('admin_send_receiving_tasks', 'admin_upload_receiving_count',
                        'admin_receive_receiving_task', 'admin_cancel_receiving_task')) <> 4 THEN
    RAISE EXCEPTION 'функций заданий приёмки не по одной';
  END IF;
  FOREACH v_fn IN ARRAY ARRAY[
    'public.admin_send_receiving_tasks(uuid[], date, uuid)',
    'public.admin_upload_receiving_count(uuid, jsonb, integer, uuid)',
    'public.admin_receive_receiving_task(uuid, jsonb, integer, uuid, boolean)',
    'public.admin_cancel_receiving_task(uuid, uuid)'] LOOP
    IF has_function_privilege('anon', v_fn, 'EXECUTE') OR has_function_privilege('authenticated', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'функция % открыта не только ключу сервиса', v_fn;
    END IF;
    IF NOT has_function_privilege('service_role', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'у ключа сервиса нет %', v_fn;
    END IF;
  END LOOP;
  IF has_table_privilege('anon', 'public.receiving_tasks', 'SELECT')
     OR has_table_privilege('authenticated', 'public.receiving_tasks', 'SELECT') THEN
    RAISE EXCEPTION 'receiving_tasks открыта не только серверу';
  END IF;
  IF NOT has_table_privilege('service_role', 'public.receiving_tasks', 'SELECT') THEN
    RAISE EXCEPTION 'ключ сервиса не читает receiving_tasks';
  END IF;
END $$;
