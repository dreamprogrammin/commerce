-- Приёмка товаров: задание на телефон и сверка на ноутбуке
-- (миграция 20261128120000_receiving_tasks).
--
-- Только на ЛОКАЛЬНОЙ базе, где миграция уже применена:
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -X -q \
--     -f supabase/tests/test_receiving_tasks.sql
-- До применения — тем же файлом, подключив миграцию перед ним в одной
-- транзакции: `BEGIN; \i <миграция> \i <этот файл>` (откат в конце снимет и её).
--
-- Всё в одной транзакции с откатом; пройденная проверка — NOTICE «ok …»,
-- проваленная останавливает прогон.
--
-- ⚠️ Триггер уведомлений на локальной базе может стучаться в БОЕВЫЕ функции
-- (docs/HANDOFF.md, app_settings) — внутри транзакции он выключен.

\set ON_ERROR_STOP 1
BEGIN;

ALTER TABLE public.notifications DISABLE TRIGGER USER;

-- Администратор и покупатель — свои, в транзакции
INSERT INTO auth.users (id, email) VALUES (gen_random_uuid(), 'receiving-admin@example.test') RETURNING id AS admin_id \gset
INSERT INTO auth.users (id, email) VALUES (gen_random_uuid(), 'receiving-buyer@example.test') RETURNING id AS user_id \gset
INSERT INTO public.profiles (id) VALUES (:'admin_id'), (:'user_id') ON CONFLICT (id) DO NOTHING;
ALTER TABLE public.profiles DISABLE TRIGGER USER;
UPDATE public.profiles SET role = 'admin' WHERE id = :'admin_id';
UPDATE public.profiles SET role = 'user' WHERE id = :'user_id';
ALTER TABLE public.profiles ENABLE TRIGGER USER;
CREATE TEMP TABLE t_ids AS SELECT :'admin_id'::uuid AS admin_id, :'user_id'::uuid AS user_id;

DO $$
DECLARE
  v_admin uuid := (SELECT admin_id FROM t_ids);
  v_user uuid := (SELECT user_id FROM t_ids);
  s uuid; t uuid; p1 uuid; p2 uuid; p3 uuid; p4 uuid; o1 uuid; o2 uuid; o3 uuid; o4 uuid;
  n1 integer; n2 integer; n3 integer;
  v jsonb; v_task uuid; v_task_t uuid; v_task2 uuid;
  v_hint text; v_msg text; v_ok boolean;
  v_row receiving_tasks%ROWTYPE;
BEGIN
  INSERT INTO suppliers (name) VALUES ('Проверка S') RETURNING id INTO s;
  INSERT INTO suppliers (name) VALUES ('Проверка T') RETURNING id INTO t;
  INSERT INTO products (name, slug, price, stock_quantity, is_active, supplier_id) VALUES ('П1', 'receiving-test-p1', 1000, 0, true, s) RETURNING id INTO p1;
  INSERT INTO products (name, slug, price, stock_quantity, is_active, supplier_id) VALUES ('П2', 'receiving-test-p2', 1000, 5, true, s) RETURNING id INTO p2;
  INSERT INTO products (name, slug, price, stock_quantity, is_active, supplier_id) VALUES ('П3', 'receiving-test-p3', 1000, 1, true, s) RETURNING id INTO p3;
  INSERT INTO products (name, slug, price, stock_quantity, is_active, supplier_id) VALUES ('П4', 'receiving-test-p4', 1000, 0, true, t) RETURNING id INTO p4;
  -- o1: П1 5 (2 уже пришло), П2 3; o2: П1 4, П3 2; o3 (поставщик T): П4 6
  INSERT INTO supplier_orders (supplier_id, status, expected_at) VALUES (s, 'in_transit', current_date) RETURNING id, number INTO o1, n1;
  INSERT INTO supplier_orders (supplier_id, status, expected_at) VALUES (s, 'ordered', current_date) RETURNING id, number INTO o2, n2;
  INSERT INTO supplier_orders (supplier_id, status, expected_at) VALUES (t, 'ordered', current_date) RETURNING id, number INTO o3, n3;
  INSERT INTO supplier_order_items (order_id, product_id, product_name, quantity, received_quantity) VALUES
    (o1, p1, 'П1', 5, 2), (o1, p2, 'П2', 3, 0), (o2, p1, 'П1', 4, 0), (o2, p3, 'П3', 2, 0), (o3, p4, 'П4', 6, 0);

  -- ── Выгрузить на телефон ──
  BEGIN
    PERFORM admin_send_receiving_tasks(ARRAY[o1], current_date, v_user);
    RAISE EXCEPTION 'не-администратор выгрузил';
  EXCEPTION WHEN raise_exception THEN
    GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT;
    IF v_msg NOT LIKE 'Выгружать приёмку%' THEN RAISE; END IF;
  END;
  RAISE NOTICE 'ok  не-администратор — отказ';

  v := admin_send_receiving_tasks(ARRAY[o2, o1, o3, o1], current_date, v_admin);
  IF jsonb_array_length(v) <> 2 THEN RAISE EXCEPTION 'заданий не 2: %', v; END IF;
  SELECT * INTO v_row FROM receiving_tasks WHERE supplier_id = s;
  v_task := v_row.id;
  IF v_row.order_ids <> ARRAY[o1, o2] OR v_row.status <> 'sent' OR v_row.sent_by <> v_admin OR v_row.revision <> 0 THEN
    RAISE EXCEPTION 'задание S: %', row_to_json(v_row);
  END IF;
  SELECT id INTO v_task_t FROM receiving_tasks WHERE supplier_id = t;
  RAISE NOTICE 'ok  выгрузка: по заданию на поставщика, заказы по номерам, повтор id не мешает';

  v := admin_send_receiving_tasks(ARRAY[o1], current_date + 1, v_admin);
  SELECT * INTO v_row FROM receiving_tasks WHERE supplier_id = s AND status = 'sent';
  IF v_row.id <> v_task OR v_row.order_ids <> ARRAY[o1] OR v_row.day <> current_date + 1 THEN
    RAISE EXCEPTION 'повторная выгрузка: %', row_to_json(v_row);
  END IF;
  PERFORM admin_send_receiving_tasks(ARRAY[o1, o2], current_date, v_admin);
  IF (SELECT count(*) FROM receiving_tasks WHERE supplier_id = s) <> 1 THEN RAISE EXCEPTION 'второе задание S'; END IF;
  RAISE NOTICE 'ok  повторная выгрузка — то же задание, состав и день заменены';

  BEGIN
    INSERT INTO receiving_tasks (supplier_id, order_ids, day) VALUES (s, ARRAY[o1], current_date);
    RAISE EXCEPTION 'второе активное задание вставилось';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  RAISE NOTICE 'ok  второе активное задание у поставщика — нарушение уникальности';

  BEGIN
    PERFORM admin_send_receiving_tasks(ARRAY[gen_random_uuid()], current_date, v_admin);
    RAISE EXCEPTION 'несуществующий заказ выгрузился';
  EXCEPTION WHEN raise_exception THEN
    GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT;
    IF v_msg NOT LIKE 'Заказ не найден%' THEN RAISE; END IF;
  END;
  INSERT INTO supplier_orders (supplier_id, status) VALUES (t, 'cancelled') RETURNING id INTO o4;
  BEGIN
    PERFORM admin_send_receiving_tasks(ARRAY[o3, o4], current_date, v_admin);
    RAISE EXCEPTION 'отменённый заказ выгрузился';
  EXCEPTION WHEN raise_exception THEN
    GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT;
    IF v_msg NOT LIKE 'Заказ №% уже закрыт%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM admin_send_receiving_tasks(ARRAY[]::uuid[], current_date, v_admin);
    RAISE EXCEPTION 'пустая выгрузка прошла';
  EXCEPTION WHEN raise_exception THEN
    GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT;
    IF v_msg NOT LIKE 'Не выбран%' THEN RAISE; END IF;
  END;
  RAISE NOTICE 'ok  нет заказа, закрытый заказ, пусто — отказ';

  -- ── Телефон: отправить счёт ──
  BEGIN
    PERFORM admin_upload_receiving_count(v_task, jsonb_build_object(p1, 9), 0, v_admin);
    RAISE EXCEPTION 'счёт с неверной базой принят';
  EXCEPTION WHEN raise_exception THEN
    GET STACKED DIAGNOSTICS v_hint = PG_EXCEPTION_HINT;
    IF v_hint IS DISTINCT FROM 'stale' THEN RAISE; END IF;
  END;
  RAISE NOTICE 'ok  база не та (2 уже принято, телефон думал 0) — отказ с подсказкой stale';

  FOR v IN SELECT x FROM unnest(ARRAY[
      jsonb_build_object(p1, 'много'), jsonb_build_object(p1, 1.5), jsonb_build_object(p1, -1),
      jsonb_build_object(p1, 10000), jsonb_build_object('не-uuid', 1), jsonb_build_object(p4, 1),
      jsonb_build_object(p2, 0), '[]'::jsonb]) AS x LOOP
    v_ok := false;
    BEGIN
      PERFORM admin_upload_receiving_count(v_task, v, 2, v_admin);
    EXCEPTION WHEN raise_exception THEN v_ok := true;
    END;
    IF NOT v_ok THEN RAISE EXCEPTION 'счёт % принят', v; END IF;
  END LOOP;
  RAISE NOTICE 'ok  строка, дробь, минус, 10000, не-uuid, товар другого поставщика, все нули, не объект — отказ';

  v := admin_upload_receiving_count(v_task, jsonb_build_object(p1, 9, p2, 0, p3, 2), 2, v_admin);
  SELECT * INTO v_row FROM receiving_tasks WHERE id = v_task;
  IF v_row.status <> 'uploaded' OR v_row.counts <> jsonb_build_object(p1, 9, p3, 2) OR v_row.base <> 2 OR v_row.revision <> 1
     OR (v ->> 'units')::integer <> 11 OR (v ->> 'revision')::integer <> 1 THEN
    RAISE EXCEPTION 'после отправки: % / %', row_to_json(v_row), v;
  END IF;
  RAISE NOTICE 'ok  счёт отправлен: нули выброшены, база 2, номер счёта 1, 11 шт.';

  v := admin_upload_receiving_count(v_task, jsonb_build_object(p1, 8, p3, 2), 2, v_admin);
  SELECT * INTO v_row FROM receiving_tasks WHERE id = v_task;
  IF v_row.revision <> 2 OR v_row.counts <> jsonb_build_object(p1, 8, p3, 2) THEN RAISE EXCEPTION 'повторный счёт: %', row_to_json(v_row); END IF;
  RAISE NOTICE 'ok  повторная отправка заменила счёт, номер 2';

  BEGIN
    PERFORM admin_send_receiving_tasks(ARRAY[o1], current_date, v_admin);
    RAISE EXCEPTION 'выгрузка поверх посчитанного прошла';
  EXCEPTION WHEN raise_exception THEN
    GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT;
    IF v_msg NOT LIKE 'У «Проверка S» счёт с телефона ждёт сверки%' THEN RAISE; END IF;
  END;
  RAISE NOTICE 'ok  выгрузка поверх посчитанного — отказ';

  -- ── Ноутбук: принять ──
  BEGIN
    PERFORM admin_receive_receiving_task(v_task, jsonb_build_array(jsonb_build_object('product_id', p1, 'quantity', 9)), 1, v_admin, false);
    RAISE EXCEPTION 'принят старый счёт';
  EXCEPTION WHEN raise_exception THEN
    GET STACKED DIAGNOSTICS v_hint = PG_EXCEPTION_HINT;
    IF v_hint IS DISTINCT FROM 'recount' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM admin_receive_receiving_task(v_task_t, jsonb_build_array(jsonb_build_object('product_id', p4, 'quantity', 1)), 0, v_admin, false);
    RAISE EXCEPTION 'принято без счёта телефона';
  EXCEPTION WHEN raise_exception THEN
    GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT;
    IF v_msg <> 'Телефон ещё не прислал счёт' THEN RAISE; END IF;
  END;
  FOR v IN SELECT x FROM unnest(ARRAY[
      jsonb_build_array(jsonb_build_object('product_id', p4, 'quantity', 1)),
      jsonb_build_array(jsonb_build_object('product_id', p1, 'quantity', 1), jsonb_build_object('product_id', p1, 'quantity', 2)),
      jsonb_build_array(jsonb_build_object('product_id', p1, 'quantity', 10000)),
      jsonb_build_array(jsonb_build_object('product_id', p1, 'quantity', 0)),
      '{}'::jsonb]) AS x LOOP
    v_ok := false;
    BEGIN
      PERFORM admin_receive_receiving_task(v_task, v, 2, v_admin, false);
    EXCEPTION WHEN raise_exception THEN v_ok := true;
    END;
    IF NOT v_ok THEN RAISE EXCEPTION 'приёмка % прошла', v; END IF;
  END LOOP;
  BEGIN
    PERFORM admin_receive_receiving_task(v_task, jsonb_build_array(jsonb_build_object('product_id', p1, 'quantity', 1)), 2, v_user, false);
    RAISE EXCEPTION 'не-администратор принял';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  RAISE NOTICE 'ok  старый номер счёта (recount), без счёта, чужой товар, повтор, 10000, все нули, не массив, не-администратор — отказ';

  -- Итог сверки: П1 9 (на ноутбуке поправили с 8), П2 0, П3 2. o1 П1: ждём 3 → 3;
  -- o2 П1: последний — всё остальное 6 (2 лишних); П3 2 → o2
  v := admin_receive_receiving_task(v_task, jsonb_build_array(
         jsonb_build_object('product_id', p1, 'quantity', 9),
         jsonb_build_object('product_id', p2, 'quantity', 0),
         jsonb_build_object('product_id', p3, 'quantity', 2)), 2, v_admin, false);
  IF (v ->> 'units')::integer <> 11 OR jsonb_array_length(v -> 'orders') <> 2 OR v -> 'untouched' <> '[]'::jsonb THEN
    RAISE EXCEPTION 'итог: %', v;
  END IF;
  IF (SELECT received_quantity FROM supplier_order_items WHERE order_id = o1 AND product_id = p1) <> 5
     OR (SELECT received_quantity FROM supplier_order_items WHERE order_id = o2 AND product_id = p1) <> 6
     OR (SELECT received_quantity FROM supplier_order_items WHERE order_id = o2 AND product_id = p3) <> 2
     OR (SELECT received_quantity FROM supplier_order_items WHERE order_id = o1 AND product_id = p2) <> 0 THEN
    RAISE EXCEPTION 'раскладка по заказам не та';
  END IF;
  IF (SELECT stock_quantity FROM products WHERE id = p1) <> 9 OR (SELECT stock_quantity FROM products WHERE id = p3) <> 3
     OR (SELECT stock_quantity FROM products WHERE id = p2) <> 5 THEN
    RAISE EXCEPTION 'остатки не те';
  END IF;
  IF (SELECT status FROM supplier_orders WHERE id = o1) <> 'in_transit' OR (SELECT status FROM supplier_orders WHERE id = o2) <> 'received' THEN
    RAISE EXCEPTION 'статусы заказов: % %', (SELECT status FROM supplier_orders WHERE id = o1), (SELECT status FROM supplier_orders WHERE id = o2);
  END IF;
  IF (SELECT count(*) FROM stock_receipts WHERE order_id IN (o1, o2)) <> 3 THEN RAISE EXCEPTION 'журнал приёмки не 3 строки'; END IF;
  SELECT * INTO v_row FROM receiving_tasks WHERE id = v_task;
  IF v_row.status <> 'done' OR v_row.closed_by <> v_admin OR v_row.closed_at IS NULL OR jsonb_array_length(v_row.accepted) <> 3 THEN
    RAISE EXCEPTION 'задание после приёмки: %', row_to_json(v_row);
  END IF;
  RAISE NOTICE 'ok  принято 11: П1 3 в №% и 6 в №% (лишнее — последнему), П3 2; №% в пути (П2 не пришёл), №% закрыт; журнал, остатки, задание done', n1, n2, n1, n2;

  BEGIN
    PERFORM admin_receive_receiving_task(v_task, jsonb_build_array(jsonb_build_object('product_id', p1, 'quantity', 1)), 2, v_admin, false);
    RAISE EXCEPTION 'принято второй раз';
  EXCEPTION WHEN raise_exception THEN
    GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT;
    IF v_msg <> 'Эта поставка уже принята' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM admin_cancel_receiving_task(v_task, v_admin);
    RAISE EXCEPTION 'принятое отозвано';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  BEGIN
    PERFORM admin_upload_receiving_count(v_task, jsonb_build_object(p1, 1), 13, v_admin);
    RAISE EXCEPTION 'счёт в принятое';
  EXCEPTION WHEN raise_exception THEN
    GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT;
    IF v_msg <> 'Эта поставка уже принята на ноутбуке' THEN RAISE; END IF;
  END;
  RAISE NOTICE 'ok  принятое: второй раз, отозвать, прислать счёт — отказ';

  -- ── Сверка устарела: приняли окном «Принять» после счёта телефона ──
  v := admin_send_receiving_tasks(ARRAY[o1], current_date, v_admin);
  v_task2 := (v -> 0 ->> 'id')::uuid;
  IF v_task2 = v_task THEN RAISE EXCEPTION 'после done — то же задание'; END IF;
  PERFORM admin_upload_receiving_count(v_task2, jsonb_build_object(p2, 3), 5, v_admin);
  PERFORM admin_receive_supplier_order(o1, jsonb_build_array(jsonb_build_object('product_id', p2, 'quantity', 1)), v_admin, false);
  BEGIN
    PERFORM admin_receive_receiving_task(v_task2, jsonb_build_array(jsonb_build_object('product_id', p2, 'quantity', 3)), 1, v_admin, false);
    RAISE EXCEPTION 'устаревшая сверка принята';
  EXCEPTION WHEN raise_exception THEN
    GET STACKED DIAGNOSTICS v_hint = PG_EXCEPTION_HINT;
    IF v_hint IS DISTINCT FROM 'stale' THEN RAISE; END IF;
  END;
  RAISE NOTICE 'ok  новое задание после принятого; приняли в обход после счёта — сверка устарела (stale)';

  -- ── Отозвать ──
  v := admin_cancel_receiving_task(v_task2, v_admin);
  IF v ->> 'status' <> 'cancelled' THEN RAISE EXCEPTION 'не отозвано: %', v; END IF;
  v := admin_cancel_receiving_task(v_task2, v_admin);
  IF v ->> 'status' <> 'cancelled' THEN RAISE EXCEPTION 'повторный отзыв: %', v; END IF;
  BEGIN
    PERFORM admin_upload_receiving_count(v_task2, jsonb_build_object(p2, 3), 6, v_admin);
    RAISE EXCEPTION 'счёт в отозванное';
  EXCEPTION WHEN raise_exception THEN
    GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT;
    IF v_msg NOT LIKE 'Задание отозвано%' THEN RAISE; END IF;
  END;
  RAISE NOTICE 'ok  отозвать: посчитанное — можно, повтор — без ошибки, счёт в отозванное — отказ';

  -- ── «Остального не будет» ──
  -- T: o3 (П4 6, ничего не приходило) и o5 (П4 2, уже пришло 1). Телефон насчитал П4 0 → закрыть:
  -- o5 закрывается (по нему приходило), o3 остаётся открытым
  INSERT INTO supplier_orders (supplier_id, status, expected_at) VALUES (t, 'in_transit', current_date) RETURNING id INTO o4;
  INSERT INTO supplier_order_items (order_id, product_id, product_name, quantity, received_quantity) VALUES (o4, p4, 'П4', 2, 1);
  PERFORM admin_cancel_receiving_task(v_task_t, v_admin);
  v := admin_send_receiving_tasks(ARRAY[o3, o4], current_date, v_admin);
  v_task_t := (v -> 0 ->> 'id')::uuid;
  PERFORM admin_upload_receiving_count(v_task_t, jsonb_build_object(p4, 1), 1, v_admin);
  BEGIN
    PERFORM admin_receive_receiving_task(v_task_t, jsonb_build_array(jsonb_build_object('product_id', p4, 'quantity', 0)), 1, v_admin, false);
    RAISE EXCEPTION 'нули без закрытия приняты';
  EXCEPTION WHEN raise_exception THEN
    GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT;
    IF v_msg <> 'Не указано, сколько пришло' THEN RAISE; END IF;
  END;
  v := admin_receive_receiving_task(v_task_t, jsonb_build_array(jsonb_build_object('product_id', p4, 'quantity', 0)), 1, v_admin, true);
  IF (SELECT status FROM supplier_orders WHERE id = o4) <> 'received' OR (SELECT status FROM supplier_orders WHERE id = o3) <> 'ordered'
     OR v -> 'untouched' <> to_jsonb(ARRAY[n3]) OR (v ->> 'units')::integer <> 0 THEN
    RAISE EXCEPTION 'закрыть: % / o3 % o4 %', v, (SELECT status FROM supplier_orders WHERE id = o3), (SELECT status FROM supplier_orders WHERE id = o4);
  END IF;
  RAISE NOTICE 'ok  «остального не будет»: по чему приходило — закрыт, по чему ничего — открыт (№% в untouched)', n3;

  -- Ничего не пришло ни по одному заказу — закрывать нечего
  v := admin_send_receiving_tasks(ARRAY[o3], current_date, v_admin);
  v_task_t := (v -> 0 ->> 'id')::uuid;
  PERFORM admin_upload_receiving_count(v_task_t, jsonb_build_object(p4, 1), 0, v_admin);
  BEGIN
    PERFORM admin_receive_receiving_task(v_task_t, jsonb_build_array(jsonb_build_object('product_id', p4, 'quantity', 0)), 1, v_admin, true);
    RAISE EXCEPTION 'закрыт заказ, по которому ничего не пришло';
  EXCEPTION WHEN raise_exception THEN
    GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT;
    IF v_msg NOT LIKE 'По заказам поставщика ничего не пришло%' THEN RAISE; END IF;
  END;
  IF (SELECT status FROM receiving_tasks WHERE id = v_task_t) <> 'uploaded' THEN RAISE EXCEPTION 'задание сменило статус после отказа'; END IF;
  RAISE NOTICE 'ok  ничего не пришло и «закрыть» — отказ, задание осталось посчитанным';

  -- Закрытый после выгрузки заказ: счёт не отправить
  v := admin_cancel_receiving_task(v_task_t, v_admin);
  v := admin_send_receiving_tasks(ARRAY[o3], current_date, v_admin);
  v_task_t := (v -> 0 ->> 'id')::uuid;
  UPDATE supplier_orders SET status = 'cancelled' WHERE id = o3;
  BEGIN
    PERFORM admin_upload_receiving_count(v_task_t, jsonb_build_object(p4, 1), 0, v_admin);
    RAISE EXCEPTION 'счёт по отменённому заказу';
  EXCEPTION WHEN raise_exception THEN
    GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT;
    IF v_msg NOT LIKE 'Заказ №% уже закрыт%' THEN RAISE; END IF;
  END;
  RAISE NOTICE 'ok  заказ отменили после выгрузки — счёт не отправить';
END $$;

-- Права: anon и authenticated — ни таблицы, ни функций
SET LOCAL ROLE anon;
DO $$
BEGIN
  BEGIN
    PERFORM count(*) FROM public.receiving_tasks;
    RAISE EXCEPTION 'anon читает receiving_tasks';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.admin_cancel_receiving_task(gen_random_uuid(), gen_random_uuid());
    RAISE EXCEPTION 'anon вызвал функцию';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RAISE NOTICE 'ok  anon: таблица и функции закрыты';
END $$;
RESET ROLE;
SET LOCAL ROLE service_role;
DO $$
BEGIN
  PERFORM count(*) FROM public.receiving_tasks;
  BEGIN
    PERFORM public.admin_cancel_receiving_task(gen_random_uuid(), gen_random_uuid());
    RAISE EXCEPTION 'функция без администратора прошла';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Отзывать задание может только администратор' THEN RAISE; END IF;
  END;
  RAISE NOTICE 'ok  ключ сервиса: читает таблицу, функцию зовёт (дальше её проверка администратора)';
END $$;
RESET ROLE;
ROLLBACK;
