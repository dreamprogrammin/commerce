-- Проверка хранилища знаний ИИ «Прокачать ИИ» (миграция 20261203120000_ai_knowledge).
--
-- Только на ЛОКАЛЬНОЙ базе, где миграция уже применена:
--   docker exec -i supabase_db_gvsdevsvzgcivpphcuai psql -U postgres -X -At \
--     < supabase/tests/test_ai_knowledge.sql
-- До применения — тем же файлом, подключив миграцию перед ним в одной
-- транзакции (откат в конце снимет и её):
--   { echo 'BEGIN;'; cat supabase/migrations/20261203120000_ai_knowledge.sql \
--     supabase/tests/test_ai_knowledge.sql; } | docker exec -i … psql -U postgres -X -At
--
-- Всё в одной транзакции с откатом. Проваленная проверка останавливает прогон
-- с текстом «ПРОВАЛ: …».

\set ON_ERROR_STOP 1
BEGIN;

CREATE FUNCTION pg_temp.ok(cond boolean, what text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  IF cond IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'ПРОВАЛ: %', what;
  END IF;
  RETURN 'ок  ' || what;
END $$;

-- Текст ошибки запроса или «без ошибки» — для проверок отказов.
CREATE FUNCTION pg_temp.err(q text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE q;
  RETURN 'без ошибки';
EXCEPTION WHEN OTHERS THEN
  RETURN SQLERRM;
END $$;

-- ── Данные ──────────────────────────────────────────────────────────────────
-- Счёт «новых» — по всему хранилищу: оно пустое на время проверки (откат вернёт)
DELETE FROM public.ai_knowledge_phrases;
DELETE FROM public.ai_knowledge_refreshes;
DELETE FROM public.ai_knowledge_rules;

INSERT INTO auth.users (id, email) VALUES (gen_random_uuid(), 'ak-admin@example.test') RETURNING id AS admin_id \gset
INSERT INTO auth.users (id, email) VALUES (gen_random_uuid(), 'ak-buyer@example.test') RETURNING id AS buyer_id \gset
INSERT INTO public.profiles (id) VALUES (:'admin_id'), (:'buyer_id') ON CONFLICT (id) DO NOTHING;
-- Роль меняет только администратор (protect_profile_role_update) — триггер на время выключен
ALTER TABLE public.profiles DISABLE TRIGGER USER;
UPDATE public.profiles SET role = 'admin' WHERE id = :'admin_id';
UPDATE public.profiles SET role = 'user' WHERE id = :'buyer_id';
ALTER TABLE public.profiles ENABLE TRIGGER USER;

INSERT INTO public.categories (name, slug, href) VALUES ('Проба знаний', 'probe-ak-sql', '/catalog/probe-ak-sql') RETURNING id AS cat \gset
INSERT INTO public.brands (name, slug) VALUES ('Проба знаний бренд', 'probe-ak-sql-brand') RETURNING id AS brand \gset
INSERT INTO public.products (name, slug, price, category_id, brand_id) VALUES ('Проба знаний товар', 'probe-ak-sql-tovar', 1000, :'cat', :'brand') RETURNING id AS prod \gset

-- ── Первое обновление ───────────────────────────────────────────────────────
SELECT public.ai_knowledge_save_search_console('2026-09-01', '2026-11-29', jsonb_build_array(
  jsonb_build_object('phrase', 'толокар', 'page', '/catalog/probe/tolokar', 'page_kind', 'category', 'category_id', :'cat'::uuid, 'impressions', 10, 'clicks', 0, 'position', 9),
  jsonb_build_object('phrase', 'толокар', 'page', '/catalog/probe/tolokar', 'page_kind', 'category', 'category_id', :'cat'::uuid, 'impressions', 323, 'clicks', 5, 'position', 7.456),
  jsonb_build_object('phrase', 'толокар', 'page', '/catalog/products/probe', 'page_kind', 'product', 'product_id', :'prod'::uuid, 'category_id', :'cat'::uuid, 'brand_id', :'brand'::uuid, 'impressions', 40, 'clicks', 1, 'position', 12),
  jsonb_build_object('phrase', 'lego kz', 'page', '/brand/probe', 'page_kind', 'brand', 'brand_id', :'brand'::uuid, 'impressions', 125, 'clicks', 2, 'position', 16),
  jsonb_build_object('phrase', 'удалённый', 'page', '/catalog/products/gone', 'page_kind', 'product', 'product_id', gen_random_uuid(), 'impressions', 3, 'clicks', 0, 'position', 30)
), :'admin_id') AS r1 \gset

SELECT pg_temp.ok((:'r1'::jsonb->>'phrases')::int = 3 AND (:'r1'::jsonb->>'pages')::int = 4 AND (:'r1'::jsonb->>'new_phrases')::int = 3,
                  'первое обновление: 3 запроса, 4 страницы, новых — 3');
SELECT pg_temp.ok((SELECT impressions = 323 AND position = 7.46 FROM public.ai_knowledge_phrases
                   WHERE page = '/catalog/probe/tolokar' AND phrase = 'толокар'),
                  'повтор «запрос × страница» — одна строка, с бо́льшими показами; место — до сотых');
SELECT pg_temp.ok((SELECT product_id IS NULL FROM public.ai_knowledge_phrases WHERE page = '/catalog/products/gone'),
                  'ссылка на несуществующий товар — пусто, а не ошибка');
SELECT pg_temp.ok((SELECT product_id = :'prod' AND category_id = :'cat' AND brand_id = :'brand'
                   FROM public.ai_knowledge_phrases WHERE page = '/catalog/products/probe'),
                  'страница товара — со ссылками на товар, его раздел и бренд');
SELECT pg_temp.ok((SELECT requested_by = :'admin_id' AND window_start = '2026-09-01' AND window_end = '2026-11-29'
                          AND phrases = 3 AND pages = 4 AND new_phrases = 3
                   FROM public.ai_knowledge_refreshes WHERE id = (:'r1'::jsonb->>'refresh_id')::bigint),
                  'запись обновления: кто, окно и счёт');

-- ── Второе обновление ───────────────────────────────────────────────────────
UPDATE public.ai_knowledge_phrases SET first_seen = '2026-11-01', last_seen = '2026-11-01';
SELECT public.ai_knowledge_save_search_console('2026-09-02', '2026-11-30', jsonb_build_array(
  jsonb_build_object('phrase', 'толокар', 'page', '/catalog/probe/tolokar', 'page_kind', 'category', 'category_id', :'cat'::uuid, 'impressions', 330, 'clicks', 6, 'position', 7),
  jsonb_build_object('phrase', 'толкалки', 'page', '/catalog/probe/tolokar', 'page_kind', 'category', 'category_id', :'cat'::uuid, 'impressions', 141, 'clicks', 0, 'position', 9)
), :'admin_id') AS r2 \gset

SELECT pg_temp.ok((:'r2'::jsonb->>'phrases')::int = 2 AND (:'r2'::jsonb->>'pages')::int = 1 AND (:'r2'::jsonb->>'new_phrases')::int = 1,
                  'второе обновление: новых — 1 («толкалки»)');
SELECT pg_temp.ok((SELECT first_seen = '2026-11-01' AND last_seen = current_date AND impressions = 330
                          AND refresh_id = (:'r2'::jsonb->>'refresh_id')::bigint
                   FROM public.ai_knowledge_phrases WHERE page = '/catalog/probe/tolokar' AND phrase = 'толокар'),
                  'знакомый запрос: первое знакомство прежнее, показы и обновление — новые');
SELECT pg_temp.ok((SELECT refresh_id = (:'r1'::jsonb->>'refresh_id')::bigint FROM public.ai_knowledge_phrases WHERE phrase = 'lego kz'),
                  'выпавший из окна запрос остался со старым обновлением');
SELECT pg_temp.ok((SELECT count(*) = 2 FROM public.ai_knowledge_phrases WHERE refresh_id = (:'r2'::jsonb->>'refresh_id')::bigint),
                  'в последнем обновлении — только его 2 строки');

-- ── Отказы ──────────────────────────────────────────────────────────────────
SELECT pg_temp.ok(pg_temp.err(format('SELECT public.ai_knowledge_save_search_console(%L, %L, %L::jsonb, %L)', '2026-09-02', '2026-11-30', '[]', :'buyer_id'))
                  = 'Обновлять знания ИИ может только администратор', 'покупатель знания не обновляет');
SELECT pg_temp.ok(pg_temp.err($$SELECT public.ai_knowledge_save_search_console('2026-09-02', '2026-11-30', '[]', NULL)$$)
                  = 'Обновлять знания ИИ может только администратор', 'без администратора — отказ');
SELECT pg_temp.ok(pg_temp.err(format('SELECT public.ai_knowledge_save_search_console(%L, %L, %L::jsonb, %L)', '2026-11-30', '2026-09-02', '[]', :'admin_id'))
                  = 'Неверное окно дат', 'перевёрнутое окно — отказ');
SELECT pg_temp.ok(pg_temp.err(format('SELECT public.ai_knowledge_save_search_console(%L, %L, %L::jsonb, %L)', '2025-01-01', '2026-11-30', '[]', :'admin_id'))
                  = 'Неверное окно дат', 'окно длиннее 500 дней — отказ');
SELECT pg_temp.ok(pg_temp.err(format('SELECT public.ai_knowledge_save_search_console(%L, %L, %L::jsonb, %L)', '2026-09-02', '2026-11-30', '{}', :'admin_id'))
                  = 'Неверный список запросов', 'не массив — отказ');
SELECT pg_temp.ok((SELECT count(*) = 2 FROM public.ai_knowledge_refreshes), 'отказы обновлений не записали');

-- ── Правила и «не использовать» ─────────────────────────────────────────────
INSERT INTO public.ai_knowledge_rules (kind, text, created_by) VALUES ('rule', 'Пиши «толокар», а не «каталка»', :'admin_id'), ('stop', 'игрушка', :'admin_id');
SELECT pg_temp.ok(pg_temp.err($$INSERT INTO public.ai_knowledge_rules (kind, text) VALUES ('stop', 'игрушка')$$) <> 'без ошибки',
                  'повтор «не использовать» — отказ');
SELECT pg_temp.ok(pg_temp.err($$INSERT INTO public.ai_knowledge_rules (kind, text) VALUES ('rule', 'игрушка')$$) = 'без ошибки',
                  'тот же текст правилом — можно: виды разные');
SELECT pg_temp.ok(pg_temp.err($$INSERT INTO public.ai_knowledge_rules (kind, text) VALUES ('stop', ' пробел ')$$) <> 'без ошибки',
                  'текст с пробелами по краям — отказ');
SELECT pg_temp.ok(pg_temp.err($$INSERT INTO public.ai_knowledge_rules (kind, text) VALUES ('other', 'чужой вид')$$) <> 'без ошибки',
                  'чужой вид — отказ');

-- ── Права ───────────────────────────────────────────────────────────────────
SET LOCAL ROLE anon;
SELECT pg_temp.ok(pg_temp.err('SELECT 1 FROM public.ai_knowledge_phrases LIMIT 1') <> 'без ошибки', 'anon: запросы закрыты');
SELECT pg_temp.ok(pg_temp.err('SELECT 1 FROM public.ai_knowledge_rules LIMIT 1') <> 'без ошибки', 'anon: правила закрыты');
SELECT pg_temp.ok(pg_temp.err($$SELECT public.ai_knowledge_save_search_console('2026-01-01', '2026-01-02', '[]', NULL)$$) LIKE 'permission denied%',
                  'anon: функция закрыта');
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT pg_temp.ok(pg_temp.err('SELECT 1 FROM public.ai_knowledge_refreshes LIMIT 1') <> 'без ошибки', 'authenticated: обновления закрыты');
SELECT pg_temp.ok(pg_temp.err('SELECT 1 FROM public.ai_knowledge_rules LIMIT 1') <> 'без ошибки', 'authenticated: правила закрыты');
SELECT pg_temp.ok(pg_temp.err($$SELECT public.ai_knowledge_save_search_console('2026-01-01', '2026-01-02', '[]', NULL)$$) LIKE 'permission denied%',
                  'authenticated: функция закрыта');
RESET ROLE;
SET LOCAL ROLE service_role;
SELECT pg_temp.ok(pg_temp.err('SELECT count(*) FROM public.ai_knowledge_phrases') = 'без ошибки', 'service_role читает запросы');
SELECT pg_temp.ok(pg_temp.err($$INSERT INTO public.ai_knowledge_rules (kind, text) VALUES ('rule', 'Проба ключа сервиса')$$) = 'без ошибки',
                  'service_role пишет правила');
SELECT pg_temp.ok(pg_temp.err($$INSERT INTO public.ai_knowledge_phrases (source, phrase, page, page_kind, impressions, clicks, refresh_id) VALUES ('search_console', 'x', '/', 'home', 1, 0, 1)$$) <> 'без ошибки',
                  'service_role пишет запросы только функцией');
SELECT pg_temp.ok(pg_temp.err(format('SELECT public.ai_knowledge_save_search_console(%L, %L, %L::jsonb, %L)', '2026-09-03', '2026-12-01', '[]', :'admin_id')) = 'без ошибки',
                  'service_role вызывает функцию');
RESET ROLE;

ROLLBACK;
