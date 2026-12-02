-- Ключ Google Search Console для админки (2 декабря 2026).
--
-- Владелец 2.12: «в серч консоли если клики по страницам можно примерно по ним
-- делать ориентир а также прокачивать сео», на предложение блока на «Умном
-- закупе» — «это нам нужно будет … обучить ИИ на основе таких потоковых
-- данных». Сайт сам читает Search Console: что из наших товаров видят в
-- Google и какие страницы стоят у порога первой страницы выдачи.
--
-- Ключ — JSON-файл сервисного аккаунта Google; его создаёт владелец и выбирает
-- в админке. В Vault лежит одной записью {client_email, private_key}, сайт
-- читает его только сервером и только на чтение Search Console
-- (webmasters.readonly). Наружу из функций уходит лишь адрес аккаунта — его
-- владелец добавляет в Search Console пользователем.

-- ── 0. Проверка состояния ────────────────────────────────────────────────────
DO $$
BEGIN
  IF to_regprocedure('public.search_console_key_set(text, text, uuid)') IS NOT NULL
     OR to_regprocedure('public.search_console_key_get()') IS NOT NULL
     OR to_regprocedure('public.search_console_key_status()') IS NOT NULL
     OR to_regprocedure('public.search_console_key_delete()') IS NOT NULL THEN
    RAISE EXCEPTION 'функции ключа Search Console уже есть';
  END IF;
  IF to_regclass('vault.secrets') IS NULL THEN
    RAISE EXCEPTION 'нет Vault';
  END IF;
END $$;

-- ── 1. Ключ ──────────────────────────────────────────────────────────────────
CREATE FUNCTION public.search_console_key_set(p_email text, p_private_key text, p_admin uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_email text := lower(btrim(p_email));
  v_key text := btrim(p_private_key);
  v_desc text := format('Ключ Google Search Console, задан администратором %s', p_admin);
  v_id uuid;
BEGIN
  IF v_email IS NULL OR v_email !~ '^[a-z0-9._-]{1,64}@[a-z0-9.-]{1,100}\.gserviceaccount\.com$' THEN
    RAISE EXCEPTION 'Это не адрес сервисного аккаунта Google';
  END IF;
  IF v_key IS NULL OR length(v_key) < 500 OR length(v_key) > 10000
     OR v_key NOT LIKE '-----BEGIN PRIVATE KEY-----%' OR v_key NOT LIKE '%-----END PRIVATE KEY-----' THEN
    RAISE EXCEPTION 'Это не закрытый ключ сервисного аккаунта Google';
  END IF;
  SELECT id INTO v_id FROM vault.secrets WHERE name = 'search_console_key';
  IF v_id IS NULL THEN
    PERFORM vault.create_secret(jsonb_build_object('client_email', v_email, 'private_key', v_key)::text, 'search_console_key', v_desc);
  ELSE
    PERFORM vault.update_secret(v_id, jsonb_build_object('client_email', v_email, 'private_key', v_key)::text, 'search_console_key', v_desc);
  END IF;
END;
$$;

CREATE FUNCTION public.search_console_key_delete()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  DELETE FROM vault.secrets WHERE name = 'search_console_key';
$$;

CREATE FUNCTION public.search_console_key_get()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT decrypted_secret::jsonb FROM vault.decrypted_secrets WHERE name = 'search_console_key';
$$;

-- Без закрытого ключа: адрес аккаунта и когда задан
CREATE FUNCTION public.search_console_key_status()
RETURNS TABLE (client_email text, updated_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT decrypted_secret::jsonb ->> 'client_email', updated_at
  FROM vault.decrypted_secrets WHERE name = 'search_console_key';
$$;

REVOKE EXECUTE ON FUNCTION public.search_console_key_set(text, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.search_console_key_delete() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.search_console_key_get() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.search_console_key_status() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_console_key_set(text, text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.search_console_key_delete() TO service_role;
GRANT EXECUTE ON FUNCTION public.search_console_key_get() TO service_role;
GRANT EXECUTE ON FUNCTION public.search_console_key_status() TO service_role;

-- ── 2. Проверка результата ───────────────────────────────────────────────────
DO $$
BEGIN
  IF has_function_privilege('authenticated', 'public.search_console_key_get()', 'EXECUTE')
     OR has_function_privilege('anon', 'public.search_console_key_get()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.search_console_key_status()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.search_console_key_set(text, text, uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.search_console_key_delete()', 'EXECUTE') THEN
    RAISE EXCEPTION 'ключ Search Console доступен гостю или покупателю';
  END IF;
END $$;
