-- «Совет» агентов, шаг 2 (18.12.2026): Ведущий, живые реплики и выводы.
--
-- Договорено с владельцем: без него совет не начинается — старт кнопкой
-- «Начать совет»; реплики идут, пока страница открыта (каждую просит
-- страница), ушёл — пауза, вернулся — продолжение. Не больше 3 кругов и
-- 15 реплик, около 120 ₸ на совет, отдельный бюджет $10 в месяц. Вывод —
-- только со ссылкой на факты докладов, иначе тема «перенесена»; тему,
-- перенесённую второй раз, Ведущий отдаёт владельцу.
--
-- Выводы ложатся в «Умный закуп» → «Что сделать сейчас» с кнопками
-- «Сделано» и «Не то»; ответы владельца Ведущий видит на следующих советах.
--
-- Функций нет, прежние не меняются. Повторный запуск падает на проверке ниже.

DO $$
BEGIN
  IF to_regclass('public.ai_council_meetings') IS NULL THEN
    RAISE EXCEPTION 'нет ai_council_meetings — сначала 20261218120000_ai_council';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ai_council_meetings' AND column_name = 'round') THEN
    RAISE EXCEPTION 'ai_council_meetings.round уже есть — миграция применена?';
  END IF;
  IF to_regclass('public.ai_council_conclusions') IS NOT NULL THEN
    RAISE EXCEPTION 'ai_council_conclusions уже есть — миграция применена?';
  END IF;
END $$;

ALTER TABLE public.ai_council_meetings
  -- Круг обсуждения: 0 — Ведущий ещё не открыл, дальше 1–3
  ADD COLUMN round smallint NOT NULL DEFAULT 0 CHECK (round BETWEEN 0 AND 3),
  -- Реплик модели за совет
  ADD COLUMN turns smallint NOT NULL DEFAULT 0 CHECK (turns >= 0),
  -- Вопросы Ведущего, на которые агенты ещё не ответили: [{ to, question }]
  ADD COLUMN queue jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(queue) = 'array'),
  -- Ведущий сказал «подводим итог» — следующая реплика его, с выводами
  ADD COLUMN concluding boolean NOT NULL DEFAULT false,
  -- Реплику сейчас пишет модель: вторая вкладка ждёт, а не шлёт вторую
  ADD COLUMN lock_until timestamptz,
  -- Последняя реплика или старт — по ним страница видит паузу
  ADD COLUMN last_turn_at timestamptz;

ALTER TABLE public.ai_council_messages
  -- Кому вопрос Ведущего
  ADD COLUMN addressee text CHECK (addressee IN ('main', 'counter', 'checker', 'assessor', 'describer', 'reader', 'seller')),
  -- На какие факты докладов опирается реплика: [{ speaker, label }]
  ADD COLUMN refs jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(refs) = 'array');

CREATE TABLE public.ai_council_conclusions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  meeting_id bigint NOT NULL REFERENCES public.ai_council_meetings (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- action — что сделать; postponed — не хватило данных; owner — решите сами
  kind text NOT NULL CHECK (kind IN ('action', 'postponed', 'owner')),
  text text NOT NULL CHECK (length(text) BETWEEN 1 AND 1000),
  -- Почему перенесено или вопрос владельцу
  why text CHECK (length(why) <= 1000),
  refs jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(refs) = 'array'),
  -- Ответ владельца в «Умном закупе»
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'rejected')),
  decided_at timestamptz,
  decided_by uuid
);

CREATE INDEX ai_council_conclusions_open ON public.ai_council_conclusions (created_at DESC) WHERE status = 'open';
CREATE INDEX ai_council_conclusions_meeting ON public.ai_council_conclusions (meeting_id, id);

-- Только сервер (service_role)
ALTER TABLE public.ai_council_conclusions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_council_conclusions FROM anon, authenticated;
GRANT ALL ON public.ai_council_conclusions TO service_role;
