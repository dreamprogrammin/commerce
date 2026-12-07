-- «Прокачать ИИ»: канистра Merchant Center (миграция 20261207140000_ai_knowledge_merchant).
--
-- Только на ЛОКАЛЬНОЙ базе. До применения — `BEGIN; \i <миграция> \i <этот файл>`. Всё откатывается.

\set ON_ERROR_STOP 1
BEGIN;

CREATE FUNCTION pg_temp.ok(cond boolean, what text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  IF cond IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'ПРОВАЛ: %', what;
  END IF;
  RETURN 'ок  ' || what;
END $$;

INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-4000-8000-0000000002a1', 'merchant-admin@proba.local'),
  ('00000000-0000-4000-8000-0000000002a2', 'merchant-user@proba.local');
INSERT INTO public.profiles (id) VALUES ('00000000-0000-4000-8000-0000000002a1'), ('00000000-0000-4000-8000-0000000002a2') ON CONFLICT (id) DO NOTHING;
-- Роль меняет только администратор (protect_profile_role_update) — триггер на время выключен
ALTER TABLE public.profiles DISABLE TRIGGER USER;
UPDATE public.profiles SET role = 'admin' WHERE id = '00000000-0000-4000-8000-0000000002a1';
UPDATE public.profiles SET role = 'user' WHERE id = '00000000-0000-4000-8000-0000000002a2';
ALTER TABLE public.profiles ENABLE TRIGGER USER;
INSERT INTO public.products (id, name, slug, price, is_active, stock_quantity) VALUES
  ('00000000-0000-4000-8000-0000000002b1', 'Проба Покупок 1', 'proba-pokupok-1', 1000, true, 1),
  ('00000000-0000-4000-8000-0000000002b2', 'Проба Покупок 2', 'proba-pokupok-2', 1000, true, 1);

SET LOCAL ROLE service_role;
SELECT pg_temp.ok((public.ai_merchant_save('00000000-0000-4000-8000-0000000002a1', '2026-09-06', '2026-12-05', '[
  {"product_id": "00000000-0000-4000-8000-0000000002b1", "impressions": 300, "clicks": 1, "status": "ELIGIBLE"},
  {"product_id": "00000000-0000-4000-8000-0000000002b2", "impressions": 40, "clicks": 2, "status": "NOT_ELIGIBLE_OR_DISAPPROVED"},
  {"product_id": "00000000-0000-4000-8000-0000000002ff", "impressions": 999, "clicks": 9, "status": "ELIGIBLE"},
  {"product_id": "не uuid", "impressions": 1, "clicks": 0}
]'::jsonb) - 'id') = '{"products": 2, "impressions": 340, "clicks": 3, "not_eligible": 1, "skipped": 2}'::jsonb,
  'налив: только наши товары, суммы и недопущенные посчитаны, чужие пропущены');
SELECT pg_temp.ok((SELECT products = 2 AND impressions = 340 AND clicks = 3 AND not_eligible = 1 AND window_end = '2026-12-05' FROM public.ai_merchant_refreshes ORDER BY id DESC LIMIT 1),
  'строка налива — с теми же суммами и окном');
SELECT pg_temp.ok((SELECT impressions = 300 AND clicks = 1 AND status = 'ELIGIBLE' FROM public.ai_merchant_products WHERE product_id = '00000000-0000-4000-8000-0000000002b1'),
  'товар — показы, клики, статус');
SELECT pg_temp.ok((public.ai_merchant_save('00000000-0000-4000-8000-0000000002a1', '2026-09-07', '2026-12-06', '[]'::jsonb) ->> 'products') = '0',
  'второй налив пустой — отдельной строкой, прежний не тронут');
SELECT pg_temp.ok((SELECT count(*) = 2 FROM public.ai_merchant_products), 'наливы копятся');
DO $$ BEGIN
  PERFORM public.ai_merchant_save('00000000-0000-4000-8000-0000000002a2', '2026-09-06', '2026-12-05', '[]'::jsonb);
  RAISE EXCEPTION 'ПРОВАЛ: не администратор налил';
EXCEPTION WHEN raise_exception THEN
  IF SQLERRM LIKE 'ПРОВАЛ%' THEN RAISE; END IF;
END $$;
SELECT 'ок  не администратор — отказ';
DO $$ BEGIN
  INSERT INTO public.ai_merchant_products (refresh_id, product_id, impressions, clicks) VALUES (1, '00000000-0000-4000-8000-0000000002b1', 1, 1);
  RAISE EXCEPTION 'ПРОВАЛ: сервер пишет мимо функции';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;
SELECT 'ок  писать в таблицу напрямую нельзя — только функцией';
RESET ROLE;

SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM public.ai_merchant_save('00000000-0000-4000-8000-0000000002a1', '2026-09-06', '2026-12-05', '[]'::jsonb);
  RAISE EXCEPTION 'ПРОВАЛ: authenticated зовёт функцию';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;
SELECT 'ок  из браузера функцию не позвать';
RESET ROLE;

ROLLBACK;
