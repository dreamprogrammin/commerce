-- Проверка: что покупатель пишет в базу сам, а что — только магазин
-- (миграция 20261228130000_customer_write_limits).
--
-- Только на ЛОКАЛЬНОЙ базе, где миграция уже применена:
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -X -At \
--     -f supabase/tests/test_customer_write_limits.sql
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
ALTER TABLE public.guest_checkouts DISABLE TRIGGER USER;
ALTER TABLE public.notifications DISABLE TRIGGER USER;

CREATE FUNCTION pg_temp.ok(cond boolean, what text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  IF cond IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'ПРОВАЛ: %', what;
  END IF;
  RETURN 'ок  ' || what;
END $$;

-- Запрос так, как он приходит из браузера: роль authenticated (или anon) и номер
-- вошедшего. Возвращает число затронутых строк либо текст отказа: в проверках
-- сверяется и причина, иначе за отказ сошла бы любая ошибка в самом запросе.
CREATE FUNCTION pg_temp.as_client(p_role text, p_uid uuid, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', p_role)::text, true);
  EXECUTE format('SET LOCAL ROLE %I', p_role);
  EXECUTE q;
  GET DIAGNOSTICS n = ROW_COUNT;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN n::text;
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN 'отказ: ' || SQLERRM;
END $$;

-- ── Данные ──────────────────────────────────────────────────────────────────
-- Покупатели заводятся как при регистрации — заодно видно, что она работает.
INSERT INTO auth.users (id, instance_id, aud, role, email, raw_user_meta_data) VALUES
  ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'buyer-a@example.test', '{"first_name":"Айгуль"}'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'buyer-b@example.test', '{"first_name":"Берик"}');
\set buyer '00000000-0000-4000-8000-0000000000a1'
\set other '00000000-0000-4000-8000-0000000000b1'
SELECT id AS admin FROM public.profiles WHERE role = 'admin' ORDER BY created_at LIMIT 1 \gset
SELECT (array_agg(id ORDER BY final_price DESC, id))[1] AS prod_a,
       (array_agg(id ORDER BY final_price DESC, id))[2] AS prod_b
  FROM public.products WHERE is_active AND stock_quantity > 3 AND final_price > 500 \gset

SELECT pg_temp.ok(count(*) = 2 AND bool_and(role = 'user' AND active_bonus_balance = 0 AND pending_bonus_balance = 0),
  'регистрация заводит профиль: роль user, бонусов ноль')
  FROM public.profiles WHERE id IN (:'buyer', :'other');
UPDATE public.profiles SET active_bonus_balance = 700, telegram_chat_id = 910000000001 WHERE id = :'buyer';
INSERT INTO public.offline_customers (first_name, phone, phone_digits)
VALUES ('Карточка проверки', '+77000000013', public.kz_phone_digits('+77000000013')) RETURNING id AS card \gset

-- ── Профиль ─────────────────────────────────────────────────────────────────
SELECT pg_temp.ok(pg_temp.as_client('authenticated', :'buyer',
  format('UPDATE public.profiles SET first_name = %L, last_name = %L, phone = %L WHERE id = %L', 'Айгуль', 'Проверочная', '+77000000011', :'buyer')) = '1',
  'профиль: имя, фамилию и телефон покупатель меняет');
SELECT pg_temp.ok(pg_temp.as_client('authenticated', :'buyer', format('UPDATE public.profiles SET %s WHERE id = %L', change, :'buyer')) LIKE 'отказ: ' || reason,
  'профиль: покупатель не меняет ' || what)
  FROM (VALUES ('active_bonus_balance = 999', 'активные бонусы', '%меняет только магазин'),
               ('pending_bonus_balance = 999', 'ожидающие бонусы', '%меняет только магазин'),
               ('has_received_welcome_bonus = true', 'отметку о приветственном бонусе', '%меняет только магазин'),
               ('telegram_chat_id = 910000000002', 'привязку Telegram на чужую', '%меняет только магазин'),
               ('created_at = now() - interval ''1 year''', 'дату регистрации', '%меняет только магазин'),
               ('role = ''admin''', 'роль', '%нет прав на изменение роли%')) v(change, what, reason);
SELECT pg_temp.ok(active_bonus_balance = 700 AND pending_bonus_balance = 0 AND NOT has_received_welcome_bonus AND role = 'user',
  'профиль: после отказов всё прежнее') FROM public.profiles WHERE id = :'buyer';
SELECT pg_temp.ok(pg_temp.as_client('authenticated', :'buyer',
  format('UPDATE public.profiles SET telegram_chat_id = NULL WHERE id = %L', :'buyer')) = '1', 'профиль: Telegram покупатель отключает');
SELECT pg_temp.ok(pg_temp.as_client('authenticated', :'buyer',
  format('UPDATE public.profiles SET first_name = %L WHERE id = %L', 'Чужой', :'other')) = '0', 'профиль: чужой не меняется');
DELETE FROM public.profiles WHERE id = :'other';
SELECT pg_temp.ok(pg_temp.as_client('authenticated', :'buyer',
  format('INSERT INTO public.profiles (id, first_name) VALUES (%L, %L)', :'other', 'Берик')) LIKE 'отказ:%row-level security%', 'профиль: напрямую не создаётся');
SELECT pg_temp.as_client('authenticated', :'other', 'SELECT public.ensure_profile_exists()') AS made \gset
SELECT pg_temp.ok(:'made' = '1' AND count(*) = 1, 'профиль: функция сайта заводит недостающий') FROM public.profiles WHERE id = :'other';
SELECT pg_temp.ok(pg_temp.as_client('authenticated', :'admin',
  format('UPDATE public.profiles SET active_bonus_balance = 800 WHERE id = %L', :'buyer')) = '1', 'профиль: админ бонусы меняет');

-- ── Заказы ──────────────────────────────────────────────────────────────────
SELECT pg_temp.ok(pg_temp.as_client('authenticated', :'buyer',
  format('INSERT INTO public.orders (user_id, status, total_amount, final_amount, bonuses_spent, delivery_method) VALUES (%L, ''new'', 1, 1, 5, ''pickup'')', :'buyer')) LIKE 'отказ:%row-level security%',
  'заказ: покупатель не вписывает его в таблицу сам');
SELECT pg_temp.ok(pg_temp.as_client('anon', NULL,
  format('INSERT INTO public.orders (offline_customer_id, status, total_amount, final_amount, delivery_method) VALUES (%L, ''new'', 1, 1, ''pickup'')', :'card')) LIKE 'отказ:%row-level security%',
  'заказ: гость не вписывает его в таблицу сам');
SELECT pg_temp.ok(pg_temp.as_client('authenticated', :'buyer',
  format('SELECT public.create_user_order(jsonb_build_array(jsonb_build_object(''product_id'', %L, ''quantity'', 1)), ''pickup'', p_bonuses_to_spend => 300)', :'prod_a')) = '1',
  'заказ: через сайт с бонусами оформляется');
SELECT id AS ord FROM public.orders WHERE user_id = :'buyer' ORDER BY created_at DESC LIMIT 1 \gset
SELECT pg_temp.ok(active_bonus_balance = 500, 'заказ: 300 бонусов списались') FROM public.profiles WHERE id = :'buyer';
SELECT pg_temp.ok(pg_temp.as_client('authenticated', :'buyer',
  format('INSERT INTO public.order_items (order_id, product_id, quantity, price_at_purchase) VALUES (%L, %L, 1, 1)', :'ord', :'prod_b')) LIKE 'отказ:%row-level security%',
  'заказ: товар в готовый заказ покупатель не дописывает');
SELECT pg_temp.ok(pg_temp.as_client('authenticated', :'buyer', format('SELECT public.cancel_order(%L, ''orders'', ''client'')', :'ord')) = '1',
  'заказ: отмена работает');
SELECT pg_temp.ok(active_bonus_balance = 800, 'заказ: бонусы вернулись после отмены') FROM public.profiles WHERE id = :'buyer';
SELECT pg_temp.ok(pg_temp.as_client('anon', NULL,
  format('SELECT public.create_guest_checkout(jsonb_build_array(jsonb_build_object(''product_id'', %L, ''quantity'', 1)), ''{"name":"Гость","email":"g@example.test","phone":"+77000000012"}''::jsonb, ''pickup'')', :'prod_a')) = '1',
  'заказ: гость через сайт оформляет');
SELECT pg_temp.ok(NOT has_function_privilege(r, 'public.create_order(jsonb, text, text, jsonb, jsonb, integer)', 'EXECUTE'),
  'заказ: старая функция закрыта для ' || r) FROM unnest(ARRAY['anon', 'authenticated']) r;

-- ── Отзывы ──────────────────────────────────────────────────────────────────
SELECT pg_temp.ok(pg_temp.as_client('authenticated', :'buyer',
  format('INSERT INTO public.product_reviews (product_id, user_id, rating, text, is_published) VALUES (%L, %L, 5, ''сразу на сайт'', true)', :'prod_a', :'buyer')) LIKE 'отказ:%row-level security%',
  'отзыв: сразу опубликованным не ложится');
SELECT pg_temp.ok(pg_temp.as_client('authenticated', :'buyer',
  format('INSERT INTO public.product_reviews (product_id, user_id, rating, text) VALUES (%L, %L, 5, ''на проверку'')', :'prod_a', :'buyer')) = '1',
  'отзыв: на проверку отправляется');
SELECT id AS rev FROM public.product_reviews WHERE user_id = :'buyer' \gset
SELECT pg_temp.ok(pg_temp.as_client('authenticated', :'buyer', format('UPDATE public.product_reviews SET is_published = true WHERE id = %L', :'rev')) LIKE 'отказ:%row-level security%',
  'отзыв: автор сам не публикует');
SELECT pg_temp.ok(pg_temp.as_client('authenticated', :'buyer', format('UPDATE public.product_reviews SET text = ''поправленный'' WHERE id = %L', :'rev')) = '1',
  'отзыв: до публикации автор правит текст');
SELECT pg_temp.ok(pg_temp.as_client('authenticated', :'buyer',
  format('INSERT INTO public.review_images (review_id, image_url) VALUES (%L, ''reviews/x/0.webp'')', :'rev')) = '1', 'фото отзыва: до публикации добавляется');
SELECT pg_temp.ok(pg_temp.as_client('authenticated', :'buyer',
  format('INSERT INTO storage.objects (bucket_id, name, owner_id) VALUES (''review-images'', %L, %L)', 'reviews/' || :'rev' || '/0_1.webp', :'buyer')) = '1',
  'файл отзыва: в папку своего отзыва загружается');
SELECT pg_temp.ok(pg_temp.as_client('authenticated', :'other',
  format('INSERT INTO storage.objects (bucket_id, name, owner_id) VALUES (''review-images'', %L, %L)', 'reviews/' || :'rev' || '/9_9.webp', :'other')) LIKE 'отказ:%row-level security%',
  'файл отзыва: в чужую папку не загружается');
SELECT set_config('storage.allow_delete_query', 'true', true) \gset
SELECT pg_temp.ok(pg_temp.as_client('authenticated', :'other',
  format('DELETE FROM storage.objects WHERE bucket_id = ''review-images'' AND name = %L', 'reviews/' || :'rev' || '/0_1.webp')) = '0', 'файл отзыва: чужой не удаляется');
SELECT pg_temp.ok(pg_temp.as_client('authenticated', :'admin', format('UPDATE public.product_reviews SET is_published = true WHERE id = %L', :'rev')) = '1',
  'отзыв: админ публикует');
SELECT pg_temp.ok(active_bonus_balance = 1300, 'отзыв: за опубликованный приходит 500 бонусов') FROM public.profiles WHERE id = :'buyer';
SELECT pg_temp.ok(pg_temp.as_client('authenticated', :'buyer',
  format('INSERT INTO public.review_images (review_id, image_url) VALUES (%L, ''reviews/x/1.webp'')', :'rev')) LIKE 'отказ:%row-level security%', 'фото отзыва: к опубликованному не добавляется');
SELECT pg_temp.ok(pg_temp.as_client('authenticated', :'buyer',
  format('DELETE FROM storage.objects WHERE bucket_id = ''review-images'' AND name = %L', 'reviews/' || :'rev' || '/0_1.webp')) = '1', 'файл отзыва: свой удаляется');

-- ── Вопросы: спросить можно, ответить за магазин — нет ──────────────────────
SELECT pg_temp.ok(pg_temp.as_client('authenticated', :'buyer',
    format('INSERT INTO public.%I (%I, user_id, question_text) VALUES (%L, %L, ''Вопрос?'')', t, col, ref, :'buyer')) = '1', 'вопрос: задаётся — ' || t)
  FROM (SELECT 'product_questions' t, 'product_id' col, :'prod_a'::text ref
        UNION ALL SELECT 'category_questions', 'category_id', (SELECT id::text FROM public.categories LIMIT 1)
        UNION ALL SELECT 'brand_questions', 'brand_id', (SELECT id::text FROM public.brands LIMIT 1)
        UNION ALL SELECT 'country_questions', 'country_id', (SELECT id::text FROM public.countries LIMIT 1)
        UNION ALL SELECT 'material_questions', 'material_id', (SELECT id::text FROM public.materials LIMIT 1)
        UNION ALL SELECT 'product_line_questions', 'product_line_id', (SELECT id::text FROM public.product_lines LIMIT 1)) x;
SELECT pg_temp.ok(pg_temp.as_client('authenticated', :'buyer',
    format('INSERT INTO public.%I (%I, user_id, question_text, answer_text, answered_at) VALUES (%L, %L, ''Вопрос?'', ''Ответ'', now())', t, col, ref, :'buyer')) LIKE 'отказ:%row-level security%', 'вопрос: со своим ответом не ложится — ' || t)
  FROM (SELECT 'product_questions' t, 'product_id' col, :'prod_a'::text ref
        UNION ALL SELECT 'category_questions', 'category_id', (SELECT id::text FROM public.categories LIMIT 1)
        UNION ALL SELECT 'brand_questions', 'brand_id', (SELECT id::text FROM public.brands LIMIT 1)
        UNION ALL SELECT 'country_questions', 'country_id', (SELECT id::text FROM public.countries LIMIT 1)
        UNION ALL SELECT 'material_questions', 'material_id', (SELECT id::text FROM public.materials LIMIT 1)
        UNION ALL SELECT 'product_line_questions', 'product_line_id', (SELECT id::text FROM public.product_lines LIMIT 1)) x;
SELECT pg_temp.ok(pg_temp.as_client('authenticated', :'admin',
  format('UPDATE public.product_questions SET answer_text = ''Ответ магазина'', answered_at = now() WHERE product_id = %L AND user_id = %L', :'prod_a', :'buyer')) = '1',
  'вопрос: админ отвечает');

-- ── Фото товаров ────────────────────────────────────────────────────────────
SELECT product_id AS prod_img FROM public.product_images GROUP BY 1 ORDER BY count(*) DESC, 1 LIMIT 1 \gset
SELECT pg_temp.ok(pg_temp.as_client('authenticated', :'buyer', format('UPDATE public.product_images SET alt_text = ''х'' WHERE product_id = %L', :'prod_img')) = '0', 'фото товара: покупатель не меняет');
SELECT pg_temp.ok(pg_temp.as_client('authenticated', :'buyer', format('DELETE FROM public.product_images WHERE product_id = %L', :'prod_img')) = '0', 'фото товара: покупатель не удаляет');
SELECT pg_temp.ok(pg_temp.as_client('authenticated', :'buyer', format('INSERT INTO public.product_images (product_id, image_url) VALUES (%L, ''x.webp'')', :'prod_img')) LIKE 'отказ:%row-level security%', 'фото товара: покупатель не добавляет');
SELECT pg_temp.ok(pg_temp.as_client('anon', NULL, format('SELECT 1 FROM public.product_images WHERE product_id = %L', :'prod_img'))::int > 0, 'фото товара: видны без входа');
SELECT pg_temp.ok(pg_temp.as_client('authenticated', :'admin', format('INSERT INTO public.product_images (product_id, image_url, display_order) VALUES (%L, ''proverka.webp'', 99)', :'prod_img')) = '1', 'фото товара: админ добавляет');
SELECT pg_temp.ok(pg_temp.as_client('authenticated', :'admin', format('DELETE FROM public.product_images WHERE product_id = %L AND image_url = ''proverka.webp''', :'prod_img')) = '1', 'фото товара: админ удаляет');

-- ── Закрытое хранилище и сводка продаж ──────────────────────────────────────
INSERT INTO storage.objects (bucket_id, name) VALUES ('supplier-photos', 'proverka/1.webp'), ('product-images', 'proverka/1.webp');
SELECT pg_temp.ok(pg_temp.as_client(r, u, 'SELECT 1 FROM storage.objects WHERE bucket_id = ''supplier-photos''') = '0', 'фото поставщиков: не видит ' || who)
  FROM (VALUES ('anon', NULL::uuid, 'посетитель'), ('authenticated', :'buyer'::uuid, 'покупатель')) v(r, u, who);
SELECT pg_temp.ok(pg_temp.as_client('authenticated', :'admin', 'SELECT 1 FROM storage.objects WHERE bucket_id = ''supplier-photos''')::int > 0, 'фото поставщиков: видит админ');
SELECT pg_temp.ok(pg_temp.as_client('anon', NULL, 'SELECT 1 FROM storage.objects WHERE bucket_id = ''product-images'' AND name = ''proverka/1.webp''') = '1', 'фото товаров в хранилище: видны всем, как раньше');
SELECT pg_temp.ok(pg_temp.as_client(r, u, 'SELECT public.get_dashboard_stats()') ~ '^отказ: (Доступ запрещён|permission denied for function)', 'сводка продаж: не отдаётся — ' || who)
  FROM (VALUES ('anon', NULL::uuid, 'посетитель'), ('authenticated', :'buyer'::uuid, 'покупатель')) v(r, u, who);
SELECT pg_temp.ok(pg_temp.as_client('authenticated', :'admin', 'SELECT public.get_dashboard_stats()') = '1', 'сводка продаж: админу отдаётся');

ROLLBACK;
\echo 'Все проверки пройдены, транзакция откатана.'
