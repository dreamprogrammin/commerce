-- ============================================================================
-- Ключ администратора Anthropic — для карточки «Claude» в «Платных сервисах».
--
-- Владелец 21.12.2026: «есть такое платформа (platform.claude.com, Billing) —
-- мы можем так же сделать, чтобы я реально мог отслеживать, как на Vercel».
-- Расход в долларах Anthropic отдаёт только по ключу администратора
-- (sk-ant-admin…, Admin API: /v1/organizations/analytics/cost). Обычный ключ
-- роботов (ai_key_anthropic) эти отчёты не открывает, поэтому запись отдельная.
--
-- Ключ — в Vault, читать может только service_role (маршруты админки после
-- проверки роли). Браузеру — только последние 4 символа.
-- ============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname IN ('anthropic_admin_key_set', 'anthropic_admin_key_get', 'anthropic_admin_key_delete', 'anthropic_admin_key_status')) THEN
    RAISE EXCEPTION 'функции ключа администратора Anthropic уже есть';
  END IF;
  IF to_regclass('vault.secrets') IS NULL THEN
    RAISE EXCEPTION 'нет Vault';
  END IF;
END $$;

CREATE FUNCTION public.anthropic_admin_key_set(p_key text, p_admin uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_key text := btrim(p_key);
  v_desc text := format('Ключ администратора Anthropic (расход), задан администратором %s', p_admin);
  v_id uuid;
BEGIN
  IF v_key IS NULL OR length(v_key) > 300 OR v_key !~ '^sk-ant-admin[A-Za-z0-9_-]{20,}$' THEN
    RAISE EXCEPTION 'Ключ не похож на ключ администратора Anthropic (sk-ant-admin…)';
  END IF;
  SELECT id INTO v_id FROM vault.secrets WHERE name = 'anthropic_admin_key';
  IF v_id IS NULL THEN
    PERFORM vault.create_secret(v_key, 'anthropic_admin_key', v_desc);
  ELSE
    PERFORM vault.update_secret(v_id, v_key, 'anthropic_admin_key', v_desc);
  END IF;
END;
$$;

CREATE FUNCTION public.anthropic_admin_key_delete()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  DELETE FROM vault.secrets WHERE name = 'anthropic_admin_key';
$$;

CREATE FUNCTION public.anthropic_admin_key_get()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'anthropic_admin_key';
$$;

CREATE FUNCTION public.anthropic_admin_key_status()
RETURNS TABLE (last4 text, updated_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT right(decrypted_secret, 4), updated_at FROM vault.decrypted_secrets WHERE name = 'anthropic_admin_key';
$$;

REVOKE EXECUTE ON FUNCTION public.anthropic_admin_key_set(text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.anthropic_admin_key_delete() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.anthropic_admin_key_get() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.anthropic_admin_key_status() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.anthropic_admin_key_set(text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.anthropic_admin_key_delete() TO service_role;
GRANT EXECUTE ON FUNCTION public.anthropic_admin_key_get() TO service_role;
GRANT EXECUTE ON FUNCTION public.anthropic_admin_key_status() TO service_role;

DO $$
BEGIN
  IF has_function_privilege('anon', 'public.anthropic_admin_key_get()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.anthropic_admin_key_get()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.anthropic_admin_key_set(text, uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'ключ администратора Anthropic доступен гостю или покупателю';
  END IF;
END $$;
