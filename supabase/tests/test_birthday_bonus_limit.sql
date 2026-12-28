-- Проверка: подарок ко дню рождения и подбор игрушек
-- (миграция 20261228120000_birthday_bonus_limit).
--
-- Только на ЛОКАЛЬНОЙ базе, где миграция уже применена:
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -X -At \
--     -f supabase/tests/test_birthday_bonus_limit.sql
-- До применения миграции — тем же файлом, подключив её перед ним в одной
-- транзакции: `BEGIN; \i <миграция> \i <этот файл>` (откат в конце снимет и её).
--
-- Всё идёт в одной транзакции и откатывается: после прогона база прежняя.
-- Проваленная проверка останавливает прогон с текстом «ПРОВАЛ: …».
--
-- ⚠️ Триггеры заказов и уведомлений на локальной базе стучатся в БОЕВЫЕ
-- эдж-функции (docs/HANDOFF.md). Внутри транзакции они выключены. Не убирать.

\set ON_ERROR_STOP 1
BEGIN;

ALTER TABLE public.orders DISABLE TRIGGER USER;
ALTER TABLE public.notifications DISABLE TRIGGER USER;
ALTER TABLE public.products DISABLE TRIGGER USER;

CREATE FUNCTION pg_temp.ok(cond boolean, what text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  IF cond IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'ПРОВАЛ: %', what;
  END IF;
  RETURN 'ок  ' || what;
END $$;

INSERT INTO auth.users (id, instance_id, aud, role, email) VALUES
  ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'parent-a@example.test'),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'parent-b@example.test');
\set parent '00000000-0000-4000-8000-0000000000a2'
\set other '00000000-0000-4000-8000-0000000000b2'

-- ── Подарок ко дню рождения ─────────────────────────────────────────────────
-- Та же функция, но с заданным «сегодня»: тело берётся из базы, меняется только
-- current_date. Иначе 29 февраля и Новый год пришлось бы ждать.
SELECT replace(replace(pg_get_functiondef('public.check_birthday_notifications()'::regprocedure),
  'public.check_birthday_notifications()', 'pg_temp.birthdays_today()'), 'current_date', 'current_setting(''test.today'')::date') \gexec

DELETE FROM public.children;
DELETE FROM public.bonus_transactions WHERE transaction_type = 'birthday';

CREATE FUNCTION pg_temp.kid(p_name text, p_born date) RETURNS uuid LANGUAGE sql AS $$
  INSERT INTO public.children (user_id, name, gender, birth_date)
  VALUES ('00000000-0000-4000-8000-0000000000a2', p_name, 'female', p_born) RETURNING id $$;
-- Прогон в указанный день: сколько бонусов пришло
CREATE FUNCTION pg_temp.run(p_today date) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE v_before integer; v_after integer;
BEGIN
  SELECT active_bonus_balance INTO v_before FROM public.profiles WHERE id = '00000000-0000-4000-8000-0000000000a2';
  PERFORM set_config('test.today', p_today::text, true);
  PERFORM pg_temp.birthdays_today();
  SELECT active_bonus_balance INTO v_after FROM public.profiles WHERE id = '00000000-0000-4000-8000-0000000000a2';
  RETURN v_after - v_before;
END $$;
CREATE FUNCTION pg_temp.notes(p_like text) RETURNS bigint LANGUAGE sql AS $$
  SELECT count(*) FROM public.notifications WHERE user_id = '00000000-0000-4000-8000-0000000000a2' AND body LIKE p_like $$;

SELECT pg_temp.kid('Аня', '2022-06-15') AS anya \gset
SELECT pg_temp.ok(pg_temp.run('2026-06-07') = 0, 'подарок: за восемь дней рано');
SELECT pg_temp.ok(pg_temp.run('2026-06-08') = 1000, 'подарок: за неделю — 1000');
SELECT pg_temp.ok(pg_temp.notes('Через 7 дней Аня исполнится 4 года!%Вам начислено 1000 бонусов!') = 1, 'подарок: напоминание — «4 года» и про бонусы');
SELECT pg_temp.ok(count(*) = 1 AND bool_and(description = 'Бонусы ко дню рождения Аня (4 года)' AND balance_after = 1000), 'подарок: в истории бонусов «4 года»')
  FROM public.bonus_transactions WHERE user_id = :'parent' AND transaction_type = 'birthday';
SELECT pg_temp.ok(pg_temp.run('2026-06-08') = 0, 'подарок: второй запуск в тот же день — ничего');
UPDATE public.children SET name = 'Анна' WHERE id = :'anya';
SELECT pg_temp.ok(pg_temp.run('2026-06-08') = 0, 'подарок: имя уточнили — ничего');
UPDATE public.children SET birth_date = '2022-09-20' WHERE id = :'anya';
SELECT pg_temp.ok(pg_temp.run('2026-09-13') = 0, 'подарок: дату уточнили — в этом году уже был');
UPDATE public.children SET birth_date = '2022-02-10' WHERE id = :'anya';
SELECT pg_temp.ok(pg_temp.run('2027-02-03') = 1000, 'подарок: следующий день рождения — снова, хотя года ещё не прошло');

-- Два за один день рождения, если он в январе: напоминание приходит в декабре
DELETE FROM public.children;
SELECT 1 FROM pg_temp.kid('Дана', '2020-01-05');
SELECT pg_temp.ok(array[pg_temp.run('2027-12-29'), pg_temp.run('2027-12-29'), pg_temp.run('2028-12-29')] = array[1000, 0, 1000], 'подарок: январский день рождения — по одному в год');

DELETE FROM public.children;
SELECT 1 FROM pg_temp.kid('Лия', '2028-02-29');
SELECT pg_temp.ok(array[pg_temp.run('2029-02-21'), pg_temp.run('2029-02-22')] = array[1000, 0], 'подарок: родившимся 29 февраля в обычный год — к 28-му');
SELECT pg_temp.ok(array[pg_temp.run('2032-02-21'), pg_temp.run('2032-02-22')] = array[0, 1000], 'подарок: а в високосный — к 29-му');
SELECT 1 FROM pg_temp.kid('Мира', '2040-02-20');
SELECT pg_temp.ok(pg_temp.run('2040-02-13') = 0, 'подарок: в день самого рождения и раньше — ничего');

-- Не больше трёх в год
DELETE FROM public.children;
SELECT 1 FROM generate_series(1, 5) n, LATERAL pg_temp.kid('Ребёнок ' || n, '2030-07-15') k;
SELECT pg_temp.ok(pg_temp.run('2034-07-08') = 3000, 'три в год: пятеро детей — 3000');
SELECT pg_temp.ok(pg_temp.notes('Через 7 дней Ребёнок _ исполнится 4 года!%') = 5, 'три в год: напоминания — про всех пятерых');
SELECT pg_temp.ok(pg_temp.notes('Через 7 дней Ребёнок _ исполнится 4 года!%1000 бонусов%') = 3, 'три в год: обещание бонусов — только в трёх');
DELETE FROM public.children;
SELECT 1 FROM pg_temp.kid('Новый', '2030-08-15');
SELECT pg_temp.ok(pg_temp.run('2034-08-08') = 0, 'три в год: ребёнка завели заново — ничего');
DELETE FROM public.children;
SELECT 1 FROM pg_temp.kid('Новый', '2030-08-15');
SELECT pg_temp.ok(pg_temp.run('2035-08-08') = 1000, 'три в год: в следующем году счёт с нуля');

-- Начисления до миграции — без года в журнале; напоминание сверх трёх — одно на имя
DELETE FROM public.children;
DELETE FROM public.notifications WHERE user_id = :'parent';
DELETE FROM public.bonus_transactions WHERE user_id = :'parent';
INSERT INTO public.bonus_transactions (user_id, amount, transaction_type, status, created_at)
SELECT :'parent', 1000, 'birthday', 'completed', d::timestamptz FROM unnest(array[current_date, current_date, current_date]) d;
SELECT 1 FROM pg_temp.kid('Яна', (current_date + 7 - interval '20 years')::date);
SELECT pg_temp.ok(pg_temp.run(current_date) = 0 AND pg_temp.notes('Через 7 дней Яна %') = 1, 'прежние начисления считаются: три было — только напоминание');
SELECT pg_temp.ok(pg_temp.run(current_date) = 0 AND pg_temp.notes('Через 7 дней Яна %') = 1, 'напоминание сверх трёх не повторяется');
SELECT 1 FROM pg_temp.kid('Ян', (current_date + 7 - interval '24 years')::date);
SELECT pg_temp.ok(pg_temp.run(current_date) = 0 AND pg_temp.notes('Через 7 дней Ян %') = 1, 'Яну напоминание приходит, хотя Яне уже было');
UPDATE public.bonus_transactions SET created_at = created_at - interval '1 year' WHERE user_id = :'parent';
SELECT pg_temp.ok(pg_temp.run(current_date) = 2000, 'прошлогодние начисления этому году не мешают');
SELECT pg_temp.ok(public.check_birthday_notifications() = 'Обработано: 0 уведомлений о днях рождения', 'настоящая функция сегодня: обоим уже подарено');
SELECT pg_temp.ok(NOT has_function_privilege(r, 'public.check_birthday_notifications()', 'EXECUTE'), 'начисление запускает только расписание: ' || r || ' — нет')
  FROM unnest(array['anon', 'authenticated']) r;

-- ── Подбор ──────────────────────────────────────────────────────────────────
-- Витрина своя: у остальных товаров на время проверки нет остатка
UPDATE public.products SET stock_quantity = 0;
INSERT INTO public.categories (id, name, slug, href)
SELECT ('00000000-0000-4000-8000-00000000c00' || n)::uuid, 'Раздел ' || n, 'proverka-' || n, '/catalog/proverka-' || n FROM generate_series(1, 5) n;
CREATE TEMP TABLE shelf (name text, cat integer, mn integer, mx integer, gender text, sold integer, stock integer, model text) ON COMMIT DROP;
INSERT INTO shelf VALUES
  ('Книжка малышам',     1,  18, NULL, 'unisex', 0, 5, NULL),
  ('Пирамидка до трёх',  1,  12,   36, 'unisex', 0, 5, NULL),
  ('Сортер до нуля',     1,  12,    0, 'unisex', 0, 5, NULL),
  ('Кукла 1',            2,  36, NULL, 'female', 9, 5, NULL),
  ('Кукла 2',            2,  36, NULL, 'female', 8, 5, NULL),
  ('Кукла 3',            2,  36, NULL, 'female', 7, 5, NULL),
  ('Машинка',            3,  36, NULL, 'male',   6, 5, NULL),
  ('Набор от четырёх',   3,  48, NULL, 'unisex', 0, 5, NULL),
  ('Набор от десяти',    3, 120, NULL, 'unisex', 0, 5, NULL),
  ('Самокат жёлтый',     4,  36, NULL, 'unisex', 0, 5, 'proverka-samokat'),
  ('Самокат синий',      4,  36, NULL, 'unisex', 0, 5, 'proverka-samokat'),
  ('Кончился',           4,  48, NULL, 'unisex', 5, 0, NULL),
  ('Батарейки',          5, 144, NULL, 'unisex', 99, 5, NULL);
INSERT INTO public.products (name, slug, price, category_id, min_age_months, max_age_months, gender, sales_count, stock_quantity, model_group_id, is_active)
SELECT name, 'proverka-' || row_number() OVER (), 1000, ('00000000-0000-4000-8000-00000000c00' || cat)::uuid, mn, mx, gender, sold, stock, model, true FROM shelf;
UPDATE public.products SET accessory_ids = array[(SELECT id FROM public.products WHERE slug = 'proverka-13')] WHERE slug = 'proverka-7';
INSERT INTO public.product_images (product_id, image_url, display_order)
SELECT id, u, o FROM public.products, (VALUES ('proverka/b.webp', 1), ('proverka/a.webp', 0)) v(u, o) WHERE slug = 'proverka-4';

-- Подбор глазами самого покупателя: роль и номер — как из браузера
CREATE FUNCTION pg_temp.picks(p_uid uuid, p_for uuid, p_limit integer DEFAULT 50) RETURNS text[] LANGUAGE plpgsql AS $$
DECLARE v text[];
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT array_agg(r.name ORDER BY r.n) INTO v
    FROM (SELECT g.name, row_number() OVER () AS n FROM public.get_personalized_recommendations(p_for, p_limit) g) r;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN COALESCE(v, '{}');
END $$;
CREATE FUNCTION pg_temp.child_only(p_months integer, p_gender text) RETURNS void LANGUAGE sql AS $$
  DELETE FROM public.children;
  INSERT INTO public.children (user_id, name, gender, birth_date)
  VALUES ('00000000-0000-4000-8000-0000000000a2', 'Дитя', p_gender, (current_date - make_interval(months => p_months) - interval '1 day')::date) $$;

SELECT 1 FROM pg_temp.child_only(50, 'female');
SELECT pg_temp.picks(:'parent', :'parent') AS girl4 \gset
SELECT pg_temp.ok((:'girl4'::text[])[1] = 'Набор от четырёх', 'подбор: ближнее по возрасту — первым');
SELECT pg_temp.ok(cardinality(array(SELECT unnest((:'girl4'::text[])[1:4]) INTERSECT SELECT unnest(array['Кукла 1', 'Кукла 2', 'Кукла 3']))) = 2, 'подбор: из раздела — сначала две, третья кукла дальше');
SELECT pg_temp.ok('Кукла 3' = ANY (:'girl4'), 'подбор: но и она есть');
SELECT pg_temp.ok('Машинка' <> ALL (:'girl4'), 'подбор: девочке — без игрушек для мальчиков');
SELECT pg_temp.ok('Набор от десяти' <> ALL (:'girl4'), 'подбор: без игрушек на вырост');
SELECT pg_temp.ok('Кончился' <> ALL (:'girl4'), 'подбор: без того, чего нет в наличии');
SELECT pg_temp.ok(cardinality(array(SELECT x FROM unnest(:'girl4'::text[]) x WHERE x LIKE 'Самокат%')) = 1, 'подбор: из двух цветов самоката — один');
SELECT pg_temp.ok('Сортер до нуля' = ANY (:'girl4') AND 'Пирамидка до трёх' <> ALL (:'girl4'), 'подбор: «до 0» — без верхней границы, «до 3 лет» в четыре года — уже нет');
SELECT pg_temp.ok(cardinality(pg_temp.picks(:'parent', :'parent', 3)) = 3, 'подбор: не больше, чем просили');

SELECT 1 FROM pg_temp.child_only(41, 'female');
SELECT pg_temp.ok('Пирамидка до трёх' = ANY (pg_temp.picks(:'parent', :'parent')), 'подбор: «до 3 лет» в 3 года 5 месяцев ещё подходит');
SELECT 1 FROM pg_temp.child_only(150, 'male');
SELECT pg_temp.picks(:'parent', :'parent') AS boy12 \gset
SELECT pg_temp.ok((:'boy12'::text[])[1] = 'Набор от десяти' AND (:'boy12'::text[])[2] = 'Набор от четырёх', 'подбор: двенадцатилетнему — от самых взрослых к малышовым');
SELECT pg_temp.ok('Батарейки' <> ALL (:'boy12'), 'подбор: батарейки — не подарок');

-- Двое детей — поровну
INSERT INTO public.children (user_id, name, gender, birth_date) VALUES (:'parent', 'Малыш', 'female', (current_date - interval '13 months')::date);
SELECT pg_temp.picks(:'parent', :'parent', 4) AS two \gset
SELECT pg_temp.ok(:'two'::text[] && array['Пирамидка до трёх', 'Сортер до нуля'] AND 'Набор от десяти' = ANY (:'two'), 'подбор: двое детей — первыми идут игрушки обоим');

-- Купленное
SELECT 1 FROM pg_temp.child_only(50, 'female');
INSERT INTO public.orders (id, user_id, status, total_amount, final_amount, delivery_method) VALUES
  ('00000000-0000-4000-8000-0000000000f1', :'parent', 'delivered', 1, 1, 'pickup'),
  ('00000000-0000-4000-8000-0000000000f2', :'parent', 'cancelled', 1, 1, 'pickup'),
  ('00000000-0000-4000-8000-0000000000f3', :'other', 'delivered', 1, 1, 'pickup');
INSERT INTO public.order_items (order_id, product_id, quantity, price_at_purchase)
SELECT o::uuid, p.id, 1, 1 FROM (VALUES
  ('00000000-0000-4000-8000-0000000000f1', 'Кукла 1'), ('00000000-0000-4000-8000-0000000000f1', 'Самокат синий'),
  ('00000000-0000-4000-8000-0000000000f2', 'Кукла 2'), ('00000000-0000-4000-8000-0000000000f3', 'Кукла 3')) v(o, n)
  JOIN public.products p ON p.name = v.n AND p.slug LIKE 'proverka-%';
SELECT pg_temp.picks(:'parent', :'parent') AS after \gset
SELECT pg_temp.ok('Кукла 1' <> ALL (:'after'), 'подбор: купленное не предлагается');
SELECT pg_temp.ok('Самокат жёлтый' <> ALL (:'after') AND 'Самокат синий' <> ALL (:'after'), 'подбор: и та же модель другого цвета');
SELECT pg_temp.ok('Кукла 2' = ANY (:'after'), 'подбор: из отменённого заказа — предлагается');
SELECT pg_temp.ok('Кукла 3' = ANY (:'after'), 'подбор: чужие покупки не мешают');
SELECT pg_temp.ok(product_images->0->>'image_url' = 'proverka/a.webp' AND json_array_length(product_images) = 2, 'подбор: фото приходят по порядку')
  FROM public.get_personalized_recommendations(:'other', 50) WHERE name = 'Кукла 1';

-- Идеи в напоминании — тем же правилом
DELETE FROM public.notifications WHERE user_id = :'parent';
DELETE FROM public.children;
SELECT 1 FROM pg_temp.kid('Асель', (current_date + 7 - interval '12 years')::date);
SELECT 1 FROM pg_temp.run(current_date);
SELECT body AS note, link AS note_link FROM public.notifications WHERE user_id = :'parent' ORDER BY created_at DESC LIMIT 1 \gset
SELECT pg_temp.ok(:'note' LIKE 'Через 7 дней Асель исполнится 12 лет!%Идеи подарков: Набор от десяти, Набор от четырёх, %', 'идеи подарка: ближнее по возрасту первым');
SELECT pg_temp.ok(:'note' NOT LIKE '%Батарейки%' AND :'note' NOT LIKE '%Кукла 1%' AND :'note' NOT LIKE '%Самокат%', 'идеи подарка: без батареек и купленного');
SELECT pg_temp.ok(:'note_link' = '/catalog/products/proverka-9', 'идеи подарка: ссылка — на первую');

-- Без детей
DELETE FROM public.children;
INSERT INTO public.product_views (user_id, product_id) SELECT :'parent', id FROM public.products WHERE slug = 'proverka-5';
SELECT pg_temp.ok(pg_temp.picks(:'parent', :'parent') = array['Кукла 3'], 'без детей: из просмотренного раздела, без виденного и купленного');
DELETE FROM public.product_views WHERE user_id = :'parent';
SELECT pg_temp.picks(:'other', :'other') AS popular \gset
SELECT pg_temp.ok((:'popular'::text[])[1:3] = array['Кукла 1', 'Кукла 2', 'Машинка'], 'без детей и просмотров: популярное, до двух из раздела');
SELECT 1 FROM pg_temp.child_only(3, 'female');
SELECT pg_temp.ok(cardinality(pg_temp.picks(:'parent', :'parent')) > 0, 'по возрасту ничего нет — подбор всё равно не пустой');
SELECT 1 FROM pg_temp.child_only(150, 'male');
SELECT pg_temp.ok((pg_temp.picks(:'other', :'parent'))[1] = 'Кукла 1', 'чужой номер детей не раскрывает: приходит популярное');

ROLLBACK;
\echo 'Все проверки пройдены, транзакция откатана.'
