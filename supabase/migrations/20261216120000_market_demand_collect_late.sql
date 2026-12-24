-- Ответ DataForSEO на «Узнать спрос» терялся, если админку закрыть (16.12.2026).
--
-- Заявку шлёт pg_net, ответ ложится в net._http_response и живёт там
-- pg_net.ttl — на бою 6 часов. Разбирает его market_demand_collect(), а её
-- зовут страница «Спрос», Оценщик закупа (пока открыта админка) и cron
-- «Market Demand Collect» — тот только 5-го числа, 04:00–06:59 UTC. Оценщик
-- шлёт заявку раз в день, в любое время: закрыли админку больше чем на 6 ч —
-- ответ стёрт, заявка «Ответа от DataForSEO нет». На бою так ушли заявки
-- 12.12 и 15.12 (забраны через 8,5 и 10 ч); денег на счёте не было, потерь
-- нет, но с деньгами пропадал бы оплаченный ответ (~$0,09 за 1 000 фраз).
--
-- Страховка: раз в 10 минут база сама разбирает ответы, если заявка ушла
-- больше 15 минут назад, а страница и роботы её не забрали. Свежие заявки и
-- очередь «похожих» (заявка ещё не ушла) повода не дают — их, как раньше,
-- ведут страница и роботы; стражи, которые держат заявку в ожидании минуты,
-- страховка не трогает. market_demand_collect() не меняется: двух сборщиков
-- разом разводит её FOR UPDATE SKIP LOCKED. Под cron таймаута нет (у роли
-- postgres на бою statement_timeout не задан), поэтому большой ответ
-- разбирается сразу, а не откладывается в «Market Demand Collect Big».

-- ── 0. Состояние ────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF to_regprocedure('public.market_demand_collect()') IS NULL THEN
    RAISE EXCEPTION 'нет market_demand_collect() — база не та';
  END IF;
  IF position('SKIP LOCKED' IN pg_get_functiondef('public.market_demand_collect()'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'market_demand_collect() без SKIP LOCKED — двое сборщиков разберут ответ дважды';
  END IF;
  IF to_regproc('public.market_demand_collect_late') IS NOT NULL THEN
    RAISE EXCEPTION 'market_demand_collect_late уже есть — миграция применена?';
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'Market Demand Collect Late') THEN
    RAISE EXCEPTION 'задача «Market Demand Collect Late» уже есть';
  END IF;
END $$;

-- ── 1. Страховка ────────────────────────────────────────────────────────────
CREATE FUNCTION public.market_demand_collect_late()
RETURNS integer
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM market_demand_runs
                 WHERE status = 'pending' AND request_id IS NOT NULL
                   AND requested_at < now() - interval '15 minutes') THEN
    RETURN 0;
  END IF;
  RETURN market_demand_collect();
END $$;

REVOKE ALL ON FUNCTION public.market_demand_collect_late() FROM PUBLIC, anon, authenticated;

SELECT cron.schedule(
  'Market Demand Collect Late',
  '*/10 * * * *',
  $cron$SELECT public.market_demand_collect_late()$cron$
);

-- ── 2. Проверка результата ──────────────────────────────────────────────────
DO $$
BEGIN
  IF (SELECT count(*) FROM pg_proc
      WHERE pronamespace = 'public'::regnamespace AND proname = 'market_demand_collect_late') <> 1 THEN
    RAISE EXCEPTION 'market_demand_collect_late — не одна версия';
  END IF;
  IF (SELECT count(*) FROM cron.job
      WHERE jobname = 'Market Demand Collect Late' AND active AND schedule = '*/10 * * * *'
        AND command = 'SELECT public.market_demand_collect_late()') <> 1 THEN
    RAISE EXCEPTION 'задача «Market Demand Collect Late» не заведена';
  END IF;
  IF has_function_privilege('anon', 'public.market_demand_collect_late()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.market_demand_collect_late()', 'EXECUTE') THEN
    RAISE EXCEPTION 'страховку может звать витрина';
  END IF;
END $$;
