-- «Совет» агентов, шаг 5 из 5 (21.12.2026): сбор по расписанию и Telegram.
--
-- Владелец: совет собирается сам каждый день в 10:00 по Алматы, ждёт его до
-- 20:00 («совет не начинается без меня, даже если опаздываю»), о сборе пишет
-- в Telegram тем же ботом, что и о заказах; адрес сайта — настройкой в админке.
--
-- Как устроено:
--   - «Council Gather», 05:00 UTC = 10:00 Алматы: council_tick() шлёт POST на
--     <адрес сайта>/api/cron/council-gather с x-internal-secret из Vault (тот же
--     секрет, что у эдж-функций). Доклады собирает сайт (server/utils/council.ts),
--     сервер сверяет секрет через council_cron_secret_ok(). Адреса нет — сбора
--     нет: код совета пока только на dev.uhti.kz, а uhti.kz крутит master.
--   - Новый совет без администратора (собран расписанием) — триггер пишет
--     принятым владельцам (staff, role owner) через send-user-telegram с кнопкой
--     «Открыть совет». Собранный руками — без сообщения: владелец и так здесь.
--   - «Council Close», 15:00 UTC = 20:00 Алматы: council_close_day() — не начатый
--     совет «не состоялся», начатый и брошенный (5 минут без реплик) «перенесён».
--     Идущий прямо сейчас не трогается — договорят.
--
-- Адрес сайта — app_settings.council_site_url (пишет админка, «Совет» →
-- «Расписание»). Адрес функций — app_settings.functions_url, как у остальных
-- триггеров: на бою строки нет, на стенде — свой.

-- ── 0. Проверка состояния ────────────────────────────────────────────────────
DO $$
BEGIN
  IF to_regclass('public.ai_council_meetings') IS NULL
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ai_council_meetings' AND column_name = 'last_turn_at') THEN
    RAISE EXCEPTION 'нет совета шагов 1–2 — нужны миграции 20261218120000 и 20261218140000';
  END IF;
  IF to_regclass('public.app_settings') IS NULL OR to_regprocedure('public.internal_function_headers()') IS NULL OR to_regclass('public.staff') IS NULL THEN
    RAISE EXCEPTION 'нет app_settings, internal_function_headers() или staff';
  END IF;
  IF to_regprocedure('public.council_tick()') IS NOT NULL
     OR to_regprocedure('public.council_close_day()') IS NOT NULL
     OR to_regprocedure('public.council_cron_secret_ok(text)') IS NOT NULL
     OR EXISTS (SELECT 1 FROM cron.job WHERE jobname IN ('Council Gather', 'Council Close')) THEN
    RAISE EXCEPTION 'расписание совета уже есть';
  END IF;
END $$;

-- ── 1. Секрет вызова: сервер сайта сверяет заголовок, не читая сам секрет ─────
CREATE FUNCTION public.council_cron_secret_ok(p_secret text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(length(p_secret) > 0 AND p_secret = (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'internal_functions_secret'), false)
$$;
REVOKE ALL ON FUNCTION public.council_cron_secret_ok(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.council_cron_secret_ok(text) TO service_role;

-- ── 2. 10:00 — собрать совет на сайте ────────────────────────────────────────
CREATE FUNCTION public.council_tick()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'pg_temp'
AS $$
DECLARE
  v_site text;
BEGIN
  SELECT value INTO v_site FROM app_settings WHERE key = 'council_site_url';
  IF v_site IS NULL OR v_site !~ '^https?://[^/\s]+$' THEN
    RAISE NOTICE 'совет: адрес сайта не задан — сбора нет';
    RETURN NULL;
  END IF;
  RETURN net.http_post(
    url := v_site || '/api/cron/council-gather',
    body := '{}'::jsonb,
    headers := public.internal_function_headers(),
    timeout_milliseconds := 60000);
END $$;
REVOKE EXECUTE ON FUNCTION public.council_tick() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.council_tick() TO service_role;

-- ── 3. Собран расписанием — сообщение владельцам ─────────────────────────────
CREATE FUNCTION public.council_notify_gathered()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'pg_temp'
AS $$
DECLARE
  v_functions text;
  v_site text;
  v_owner record;
BEGIN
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
        'title', 'Совет агентов собран',
        'body', 'Доклады за сутки готовы. Совет ждёт вас до 20:00 и начнётся, когда вы нажмёте «Начать совет». Не получится — не состоится, доклады перейдут в завтрашний.',
        'buttons', CASE WHEN v_site ~ '^https://[^/\s]+$'
          THEN jsonb_build_array(jsonb_build_object('text', 'Открыть совет', 'url', v_site || '/admin/council?id=' || NEW.id))
          ELSE '[]'::jsonb END));
  END LOOP;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'council_notify_gathered: %', SQLERRM;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.council_notify_gathered() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER council_notify_gathered
  AFTER INSERT ON public.ai_council_meetings
  FOR EACH ROW WHEN (NEW.gathered_by IS NULL AND NEW.status = 'gathered')
  EXECUTE FUNCTION public.council_notify_gathered();

-- ── 4. 20:00 — закрыть день ──────────────────────────────────────────────────
CREATE FUNCTION public.council_close_day()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'pg_temp'
AS $$
DECLARE
  v_cancelled integer;
  v_postponed integer;
BEGIN
  UPDATE ai_council_meetings
     SET status = 'cancelled', finished_at = now(),
         summary = 'Не состоялся: вас не было до 20:00. Его доклады войдут в следующий совет.'
   WHERE status = 'gathered';
  GET DIAGNOSTICS v_cancelled = ROW_COUNT;
  -- Начатый и брошенный: 5 минут без реплик и никто не пишет. Идущий — договорят
  UPDATE ai_council_meetings
     SET status = 'postponed', finished_at = now(), lock_until = NULL,
         summary = 'Перенесено: обсуждение не дошло до итога до 20:00. Его доклады войдут в следующий совет.'
   WHERE status IN ('running', 'paused')
     AND (lock_until IS NULL OR lock_until < now())
     AND greatest(coalesce(last_turn_at, '-infinity'), coalesce(started_at, '-infinity')) < now() - interval '5 minutes';
  GET DIAGNOSTICS v_postponed = ROW_COUNT;
  RETURN v_cancelled + v_postponed;
END $$;
REVOKE EXECUTE ON FUNCTION public.council_close_day() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.council_close_day() TO service_role;

-- ── 5. Расписание ────────────────────────────────────────────────────────────
SELECT cron.schedule('Council Gather', '0 5 * * *', $cron$SELECT public.council_tick()$cron$);
SELECT cron.schedule('Council Close', '0 15 * * *', $cron$SELECT public.council_close_day()$cron$);

-- ── 6. Проверка результата ───────────────────────────────────────────────────
DO $$
BEGIN
  IF (SELECT count(*) FROM cron.job WHERE jobname IN ('Council Gather', 'Council Close')) <> 2 THEN
    RAISE EXCEPTION 'задач совета не две';
  END IF;
  IF has_function_privilege('anon', 'public.council_cron_secret_ok(text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.council_cron_secret_ok(text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.council_tick()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.council_close_day()', 'EXECUTE') THEN
    RAISE EXCEPTION 'функции совета доступны гостю или покупателю';
  END IF;
  IF (SELECT count(*) FROM pg_trigger WHERE tgname = 'council_notify_gathered' AND NOT tgisinternal) <> 1 THEN
    RAISE EXCEPTION 'триггер сообщения о совете не один';
  END IF;
END $$;
