-- ============================================================================
-- Раздел «Пароли»: вход кодом из Telegram вместо кнопки «Да, это я».
--
-- Владелец 21.12.2026: «я думал сделать генератор кода как аутентификатор,
-- а код генерируется в тг и каждый раз меняется, если мне нужно войти, а на
-- входе раздела сделать типа анимацию сейфа».
--
-- Как теперь: «Открыть» → бот присылает 6 цифр → их вводят на дверце сейфа
-- в той же вкладке. Код:
--   • новый на каждый запрос; новый запрос гасит прежний;
--   • 5 минут, один раз, только в той вкладке, что просила (хеш кода
--     посолен сессией вкладки — без неё код бесполезен даже по базе);
--   • 5 неверных попыток — сгорел.
-- Ссылка в сообщении осталась, но только «Это не я» — открыть ею нельзя.
--
-- Порядок выкатки: эта миграция, потом фронт. Прежнюю функцию
-- vault_unlock_notify сносим: её зовёт только сборка dev до этой ветки, а
-- раздел владелец ещё не заводил.
-- ============================================================================

DO $$
BEGIN
  IF to_regclass('public.vault_unlocks') IS NULL THEN
    RAISE EXCEPTION 'нет vault_unlocks — сначала 20261222120000_secret_vault';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'vault_unlocks' AND column_name IN ('code_hash', 'attempts')) THEN
    RAISE EXCEPTION 'вход кодом уже заведён';
  END IF;
  IF to_regprocedure('public.vault_unlock_notify(text, text, text)') IS NULL THEN
    RAISE EXCEPTION 'нет vault_unlock_notify(text, text, text) — база не та, под которую писалась миграция';
  END IF;
END $$;

ALTER TABLE public.vault_unlocks
  ADD COLUMN code_hash text CHECK (code_hash IS NULL OR code_hash ~ '^[0-9a-f]{64}$'),
  ADD COLUMN attempts smallint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5);

/**
 * Сообщение владельцам: код для раздела и кнопка «Это не я». Код — в
 * заголовке, чтобы был виден сразу в уведомлении. Возвращает, скольким
 * владельцам ушло (0 — нет принятого владельца с Telegram).
 */
CREATE FUNCTION public.vault_code_notify(p_code text, p_deny_url text, p_who text, p_device text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'pg_temp'
AS $$
DECLARE
  v_functions text;
  v_owner record;
  v_sent integer := 0;
BEGIN
  IF p_code !~ '^[0-9]{6}$' THEN
    RAISE EXCEPTION 'неверный код';
  END IF;
  IF p_deny_url !~ '^https?://[^/\s]+/confirm/vault\?t=[A-Za-z0-9_-]{40,}$' THEN
    RAISE EXCEPTION 'неверная ссылка «Это не я»';
  END IF;
  SELECT value INTO v_functions FROM app_settings WHERE key = 'functions_url';
  FOR v_owner IN
    SELECT telegram_user_id FROM staff WHERE role = 'owner' AND status = 'approved' AND telegram_user_id IS NOT NULL
  LOOP
    PERFORM net.http_post(
      url := coalesce(v_functions, 'https://gvsdevsvzgcivpphcuai.supabase.co/functions/v1') || '/send-user-telegram',
      headers := public.internal_function_headers(),
      body := jsonb_build_object(
        'chat_id', v_owner.telegram_user_id,
        'title', format('Код для раздела «Пароли»: %s %s', left(p_code, 3), right(p_code, 3)),
        'body', format('Введите его на сайте, на дверце сейфа. Код действует 5 минут, подходит один раз и только в той вкладке, где нажали «Открыть». Никому его не сообщайте.%sВход: %s. Устройство: %s.%sЕсли это не вы — нажмите «Это не я» и смените пароль Google.', E'\n\n', left(coalesce(p_who, ''), 120), left(coalesce(p_device, ''), 120), E'\n\n'),
        'buttons', jsonb_build_array(jsonb_build_object('text', 'Это не я', 'url', p_deny_url))));
    v_sent := v_sent + 1;
  END LOOP;
  RETURN v_sent;
END $$;

REVOKE EXECUTE ON FUNCTION public.vault_code_notify(text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vault_code_notify(text, text, text, text) TO service_role;

DROP FUNCTION public.vault_unlock_notify(text, text, text);

DO $$
BEGIN
  IF (SELECT count(*) FROM pg_proc WHERE proname IN ('vault_code_notify', 'vault_unlock_notify') AND pronamespace = 'public'::regnamespace) <> 1 THEN
    RAISE EXCEPTION 'должна остаться ровно одна функция сообщения';
  END IF;
  IF has_function_privilege('authenticated', 'public.vault_code_notify(text, text, text, text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.vault_code_notify(text, text, text, text)', 'EXECUTE')
     OR has_table_privilege('authenticated', 'public.vault_unlocks', 'SELECT') THEN
    RAISE EXCEPTION 'раздел «Пароли» доступен гостю или покупателю';
  END IF;
END $$;
