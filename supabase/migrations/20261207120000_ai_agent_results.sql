-- ============================================================================
-- «Прокачать ИИ», агент, шаг 3: проверка результата (7 декабря 2026)
--
-- План агента согласован владельцем 4.12 (порядок 1 → 2 → 4 → 3 → 5): через
-- 4 недели после одобрения агент сравнивает место и клики страницы в Google
-- до и после. Тексты, которые подняли страницу, становятся образцами для
-- следующих заданий; не помогшие — страница снова в очереди.
--
-- Результат — у самого одобренного черновика (одна проверка на черновик):
--   • result — окна дат и цифры Search Console: страница и весь сайт до/после;
--   • result_verdict — better / same / worse / no-data;
--   • result_at — когда проверено (NULL — ещё не проверялся).
--
-- Пишет сервер ключом сервиса (UPDATE у service_role уже есть с 20261205120000).
-- Прежние объекты не пересоздаются.
-- ============================================================================

-- ── 0. Проверка состояния ──────────────────────────────────────────────────
DO $$
BEGIN
  IF to_regclass('public.ai_agent_drafts') IS NULL THEN
    RAISE EXCEPTION 'нет ai_agent_drafts — сначала 20261205120000_ai_agent_drafts';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ai_agent_drafts' AND column_name IN ('result', 'result_verdict', 'result_at')) THEN
    RAISE EXCEPTION 'результат у ai_agent_drafts уже есть — миграция применена?';
  END IF;
END $$;

-- ── 1. Результат у черновика ───────────────────────────────────────────────
ALTER TABLE public.ai_agent_drafts
  ADD COLUMN result jsonb,
  ADD COLUMN result_verdict text CHECK (result_verdict IN ('better', 'same', 'worse', 'no-data')),
  ADD COLUMN result_at timestamptz,
  -- Проверяется только одобренный (текст был на сайте), и все три поля — вместе
  ADD CONSTRAINT ai_agent_drafts_result CHECK (
    (result IS NULL AND result_verdict IS NULL AND result_at IS NULL)
    OR (status = 'approved' AND jsonb_typeof(result) = 'object' AND result_verdict IS NOT NULL AND result_at IS NOT NULL)
  );

COMMENT ON COLUMN public.ai_agent_drafts.result IS
  'Шаг 3: окна дат и цифры Search Console — страница и сайт до/после одобрения (7.12.2026)';
COMMENT ON COLUMN public.ai_agent_drafts.result_verdict IS
  'Шаг 3: better — поднял страницу (образец для заданий), same, worse, no-data — мало показов';

-- Ждущие проверки: одобренные без результата
CREATE INDEX ai_agent_drafts_result_due ON public.ai_agent_drafts (decided_at) WHERE status = 'approved' AND result_at IS NULL;

-- ── 2. Проверка результата ─────────────────────────────────────────────────
DO $$
BEGIN
  IF (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ai_agent_drafts' AND column_name IN ('result', 'result_verdict', 'result_at')) <> 3 THEN
    RAISE EXCEPTION 'колонки результата не появились';
  END IF;
  IF has_table_privilege('anon', 'public.ai_agent_drafts', 'SELECT') OR has_table_privilege('authenticated', 'public.ai_agent_drafts', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.ai_agent_drafts', 'UPDATE') THEN
    RAISE EXCEPTION 'права ai_agent_drafts не те';
  END IF;
END $$;
