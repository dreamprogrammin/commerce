-- ============================================================================
-- Раздел «Пароли» — хранилище паролей и секретов владельца.
--
-- Владелец 21.12.2026: «в саму админку не нужно, а вот именно в этот раздел
-- сделать нужно — там будут хранилище паролей аккаунтов и т. д. секреты»;
-- на вопрос о мастер-пароле — «да, делай с мастер-паролем».
--
-- Две защиты:
--   1. Мастер-пароль. Записи шифруются в браузере (AES-GCM, ключ из
--      мастер-пароля через PBKDF2-SHA256), сюда попадает только шифр. Без
--      мастер-пароля их не прочитать ни по базе, ни по серверу. Забыт —
--      восстановить нельзя.
--   2. Подтверждение в Telegram. Раздел открывается, только когда владелец
--      нажмёт «Да, это я» в сообщении бота; открыт 15 минут на одном
--      устройстве. Ссылка в сообщении — одноразовая, на 5 минут.
--
-- Таблицы — только для service_role (маршруты админки проверяют роль и
-- открытие раздела). Токены здесь только хешами (sha256).
-- ============================================================================

DO $$
BEGIN
  IF to_regclass('public.vault_items') IS NOT NULL OR to_regclass('public.vault_meta') IS NOT NULL OR to_regclass('public.vault_unlocks') IS NOT NULL THEN
    RAISE EXCEPTION 'раздел «Пароли» уже заведён';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'internal_function_headers') THEN
    RAISE EXCEPTION 'нет internal_function_headers()';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    RAISE EXCEPTION 'нет pg_net';
  END IF;
END $$;

-- Соль и проверочный шифр мастер-пароля — одна строка на весь сайт
CREATE TABLE public.vault_meta (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  salt text NOT NULL CHECK (length(salt) BETWEEN 16 AND 100),
  iterations integer NOT NULL CHECK (iterations BETWEEN 100000 AND 10000000),
  verifier_iv text NOT NULL CHECK (length(verifier_iv) BETWEEN 12 AND 40),
  verifier text NOT NULL CHECK (length(verifier) BETWEEN 16 AND 400),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);

-- Запись целиком (название, ссылка, логин, пароль, заметка) — один шифр
CREATE TABLE public.vault_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  iv text NOT NULL CHECK (length(iv) BETWEEN 12 AND 40),
  ciphertext text NOT NULL CHECK (length(ciphertext) BETWEEN 16 AND 200000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);

-- Запросы на открытие и открытые сессии
CREATE TABLE public.vault_unlocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  session_hash text NOT NULL UNIQUE,
  device text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'denied', 'closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  decided_at timestamptz,
  open_until timestamptz
);
CREATE INDEX vault_unlocks_admin_created ON public.vault_unlocks (admin_id, created_at DESC);

ALTER TABLE public.vault_meta ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vault_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vault_unlocks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.vault_meta, public.vault_items, public.vault_unlocks FROM anon, authenticated;
GRANT ALL ON public.vault_meta, public.vault_items, public.vault_unlocks TO service_role;

/**
 * Сообщение владельцам: «Открыть раздел «Пароли» — это вы?» с кнопкой на
 * страницу подтверждения. Возвращает, скольким владельцам ушло (0 — нет
 * принятого владельца с Telegram, раздел тогда не откроется).
 */
CREATE FUNCTION public.vault_unlock_notify(p_url text, p_who text, p_device text)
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
  IF p_url !~ '^https?://[^/\s]+/confirm/vault\?t=[A-Za-z0-9_-]{40,}$' THEN
    RAISE EXCEPTION 'неверная ссылка подтверждения';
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
        'title', 'Открыть раздел «Пароли» — это вы?',
        'body', format('Вход: %s. Устройство: %s. Ссылка действует 5 минут и открывает раздел только на этом устройстве. Если это не вы — не нажимайте и смените пароль Google.', left(coalesce(p_who, ''), 120), left(coalesce(p_device, ''), 120)),
        'buttons', jsonb_build_array(jsonb_build_object('text', 'Да, это я', 'url', p_url))));
    v_sent := v_sent + 1;
  END LOOP;
  RETURN v_sent;
END $$;

REVOKE EXECUTE ON FUNCTION public.vault_unlock_notify(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vault_unlock_notify(text, text, text) TO service_role;

DO $$
BEGIN
  IF has_table_privilege('authenticated', 'public.vault_items', 'SELECT')
     OR has_table_privilege('anon', 'public.vault_items', 'SELECT')
     OR has_table_privilege('authenticated', 'public.vault_unlocks', 'SELECT')
     OR has_table_privilege('authenticated', 'public.vault_meta', 'SELECT')
     OR has_function_privilege('authenticated', 'public.vault_unlock_notify(text, text, text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'раздел «Пароли» доступен гостю или покупателю';
  END IF;
END $$;
