-- «Совет» агентов: «Одобрить», «Изменить», «Не делать» и кадр «Работа»
-- (22.12.2026, дизайн Claude Design, этап 2).
--
-- До этого владелец отвечал на каждый вывод отдельно в «Умном закупе». Теперь
-- план дня принимается целиком прямо на «Совете»: approved_at — когда одобрен,
-- снятые пункты становятся «не то» и Главный их не повторяет. «Сделано» — как и
-- раньше, в «Умном закупе».
--
-- title — 2–3 слова на стикер, пишет модель вместе с выводом. У старых выводов
-- пусто: на стикере начало фразы, как сейчас.
--
-- Все кнопки — один запрос, council_plan(): отклонить, вернуть и одобрить надо
-- разом, иначе сбой посередине оставит план наполовину принятым.
-- Повторный запуск падает на проверке ниже.

DO $$
BEGIN
  IF to_regclass('public.ai_council_conclusions') IS NULL THEN
    RAISE EXCEPTION 'нет ai_council_conclusions — сначала 20261218140000_ai_council_talk';
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND ((table_name = 'ai_council_meetings' AND column_name IN ('approved_at', 'approved_by'))
        OR (table_name = 'ai_council_conclusions' AND column_name = 'title'))
  ) THEN
    RAISE EXCEPTION 'план совета уже заведён — миграция применена?';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = 'council_plan') THEN
    RAISE EXCEPTION 'council_plan уже есть — миграция применена?';
  END IF;
END $$;

ALTER TABLE public.ai_council_meetings
  ADD COLUMN approved_at timestamptz,
  ADD COLUMN approved_by uuid;

ALTER TABLE public.ai_council_conclusions
  ADD COLUMN title text CHECK (char_length(title) BETWEEN 1 AND 24);

-- p_reject — какие дела не делаем; остальные отклонённые возвращаются в план,
-- сделанные не трогаем. Отвечает кодом: ok, missing, closed (не состоялся или
-- уже есть совет свежее), foreign (чужой вывод), empty (одобрять нечего).
CREATE FUNCTION public.council_plan(p_id bigint, p_reject bigint[], p_approve boolean, p_admin uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_status text;
  v_reject bigint[] := coalesce(p_reject, '{}');
BEGIN
  -- Замок на совет: две вкладки отвечают по очереди
  SELECT status INTO v_status FROM public.ai_council_meetings WHERE id = p_id FOR UPDATE;
  IF v_status IS NULL THEN
    RETURN 'missing';
  END IF;
  IF v_status <> 'done' OR EXISTS (SELECT 1 FROM public.ai_council_meetings WHERE id > p_id) THEN
    RETURN 'closed';
  END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(v_reject) AS r(id)
    WHERE NOT EXISTS (SELECT 1 FROM public.ai_council_conclusions c WHERE c.id = r.id AND c.meeting_id = p_id AND c.kind = 'action')
  ) THEN
    RETURN 'foreign';
  END IF;
  IF p_approve AND NOT EXISTS (
    SELECT 1 FROM public.ai_council_conclusions c
    WHERE c.meeting_id = p_id AND c.kind = 'action' AND (c.status = 'done' OR c.id <> ALL (v_reject))
  ) THEN
    RETURN 'empty';
  END IF;

  UPDATE public.ai_council_conclusions
  SET status = 'rejected', decided_at = now(), decided_by = p_admin
  WHERE meeting_id = p_id AND kind = 'action' AND status = 'open' AND id = ANY (v_reject);

  UPDATE public.ai_council_conclusions
  SET status = 'open', decided_at = NULL, decided_by = NULL
  WHERE meeting_id = p_id AND kind = 'action' AND status = 'rejected' AND id <> ALL (v_reject);

  UPDATE public.ai_council_meetings
  SET approved_at = CASE WHEN p_approve THEN now() END,
      approved_by = CASE WHEN p_approve THEN p_admin END
  WHERE id = p_id;
  RETURN 'ok';
END;
$$;

-- Только сервер (service_role)
REVOKE ALL ON FUNCTION public.council_plan(bigint, bigint[], boolean, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.council_plan(bigint, bigint[], boolean, uuid) TO service_role;

DO $$
BEGIN
  IF (SELECT count(*) FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = 'council_plan') <> 1 THEN
    RAISE EXCEPTION 'council_plan должна быть одна';
  END IF;
  IF has_function_privilege('anon', 'public.council_plan(bigint, bigint[], boolean, uuid)', 'EXECUTE')
    OR has_function_privilege('authenticated', 'public.council_plan(bigint, bigint[], boolean, uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'council_plan открыта не только серверу';
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
