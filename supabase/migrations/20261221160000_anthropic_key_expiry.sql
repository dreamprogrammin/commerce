-- ============================================================================
-- Срок ключа администратора Anthropic — напоминание в Telegram.
--
-- Владелец 21.12.2026: «я бы хотел видеть еще там истечение срока ключа».
-- Срок у Anthropic не узнать (в Admin API его нет), поэтому дату вписывает
-- владелец в карточке «Claude»: app_settings.anthropic_admin_key_expires
-- (YYYY-MM-DD). Раз в сутки в 10:00 по Алматы «Claude Key Remind» смотрит,
-- не осталось ли до срока 7 дней или меньше, и один раз на каждую дату пишет
-- принятым владельцам через send-user-telegram — тем же ботом, что о заказах.
-- О чём уже напомнили — app_settings.anthropic_admin_key_reminded.
--
-- Кнопка ведёт на «Платные сервисы» сайта, где стоит код карточки — по тому
-- же адресу, что задан для совета (council_site_url); нет адреса — без кнопки.
-- ============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'anthropic_key_remind') THEN
    RAISE EXCEPTION 'напоминание о ключе Anthropic уже есть';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'anthropic_admin_key_status') THEN
    RAISE EXCEPTION 'сначала миграция 20261221140000_anthropic_admin_key';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'internal_function_headers') THEN
    RAISE EXCEPTION 'нет internal_function_headers()';
  END IF;
  IF to_regclass('cron.job') IS NULL OR NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    RAISE EXCEPTION 'нет pg_cron или pg_net';
  END IF;
END $$;

/** Напомнить о сроке ключа, если пора. Возвращает, сколько сообщений поставлено в очередь */
CREATE FUNCTION public.anthropic_key_remind(p_now timestamptz DEFAULT now())
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'pg_temp'
AS $$
DECLARE
  v_raw text;
  v_expires date;
  v_today date := (p_now AT TIME ZONE 'Asia/Almaty')::date;
  v_days integer;
  v_functions text;
  v_site text;
  v_title text;
  v_body text;
  v_owner record;
  v_sent integer := 0;
BEGIN
  -- Ключа нет — напоминать не о чем
  IF NOT EXISTS (SELECT 1 FROM public.anthropic_admin_key_status()) THEN
    RETURN 0;
  END IF;
  SELECT value INTO v_raw FROM app_settings WHERE key = 'anthropic_admin_key_expires';
  IF v_raw IS NULL OR v_raw !~ '^\d{4}-\d{2}-\d{2}$' THEN
    RETURN 0;
  END IF;
  v_expires := v_raw::date;
  v_days := v_expires - v_today;
  IF v_days > 7 OR EXISTS (SELECT 1 FROM app_settings WHERE key = 'anthropic_admin_key_reminded' AND value = v_raw) THEN
    RETURN 0;
  END IF;

  v_title := CASE WHEN v_days < 0 THEN 'Ключ Anthropic истёк' ELSE 'Ключ Anthropic скоро истечёт' END;
  v_body := CASE
    WHEN v_days < 0 THEN format('Ключ администратора для карточки «Claude» истёк %s. Карточка больше не показывает расход.', to_char(v_expires, 'DD.MM.YYYY'))
    WHEN v_days = 0 THEN 'Ключ администратора для карточки «Claude» истекает сегодня.'
    ELSE format('Ключ администратора для карточки «Claude» действует до %s — осталось дней: %s.', to_char(v_expires, 'DD.MM.YYYY'), v_days)
  END || ' Создайте новый: platform.claude.com → Settings → Admin keys, и вставьте его в карточку «Claude» кнопкой «Сменить».';

  SELECT value INTO v_functions FROM app_settings WHERE key = 'functions_url';
  SELECT value INTO v_site FROM app_settings WHERE key = 'council_site_url';
  FOR v_owner IN
    SELECT telegram_user_id FROM staff WHERE role = 'owner' AND status = 'approved' AND telegram_user_id IS NOT NULL
  LOOP
    PERFORM net.http_post(
      url := coalesce(v_functions, 'https://gvsdevsvzgcivpphcuai.supabase.co/functions/v1') || '/send-user-telegram',
      headers := public.internal_function_headers(),
      body := jsonb_build_object(
        'chat_id', v_owner.telegram_user_id,
        'title', v_title,
        'body', v_body,
        'buttons', CASE WHEN v_site ~ '^https://[^/\s]+$'
          THEN jsonb_build_array(jsonb_build_object('text', 'Открыть «Платные сервисы»', 'url', v_site || '/admin/services'))
          ELSE '[]'::jsonb END));
    v_sent := v_sent + 1;
  END LOOP;

  -- Нет владельца с Telegram — не отмечаем: напомним, когда появится
  IF v_sent > 0 THEN
    INSERT INTO app_settings (key, value, updated_at) VALUES ('anthropic_admin_key_reminded', v_raw, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();
  END IF;
  RETURN v_sent;
END $$;

REVOKE EXECUTE ON FUNCTION public.anthropic_key_remind(timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.anthropic_key_remind(timestamptz) TO service_role;

-- 10:00 по Алматы = 05:00 UTC
SELECT cron.schedule('Claude Key Remind', '0 5 * * *', 'SELECT public.anthropic_key_remind()');

DO $$
BEGIN
  IF (SELECT count(*) FROM cron.job WHERE jobname = 'Claude Key Remind') <> 1 THEN
    RAISE EXCEPTION 'задача Claude Key Remind не встала';
  END IF;
  IF has_function_privilege('authenticated', 'public.anthropic_key_remind(timestamptz)', 'EXECUTE') THEN
    RAISE EXCEPTION 'напоминание доступно покупателю';
  END IF;
END $$;
