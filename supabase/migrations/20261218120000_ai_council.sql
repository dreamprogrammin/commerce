-- «Совет» агентов (18.12.2026), шаг 1 из 5: совещания и их протокол.
--
-- Владелец: «для них нужно сделать такой штаб, где они могут собираться
-- каждый день и делиться данными… я как основатель должен видеть, как они
-- совещаются и как главные агенты между собой приходят к какому-либо
-- выводу». Правила, о которых договорились:
--   - сбор в 10:00 по Алматы (шаг 5), без владельца совет не начинается,
--     ждёт до 20:00 — не пришёл, совет дня отменяется;
--   - не больше 3 кругов и 15 реплик; без вывода на фактах — «перенесено»;
--   - отдельный бюджет «Совета» — $10 в месяц (шаг 2).
--
-- Шаг 1 — только доклады: каждый агент говорит фактами из своих таблиц за
-- период, без ИИ. Пишет сервер (server/utils/council.ts) по кнопке «Собрать
-- совет»; читает страница «Совет». Реплики Ведущего, выводы и расход — те же
-- таблицы, шаг 2.
--
-- Функций нет, прежние не меняются. Повторный запуск падает на проверке ниже.

DO $$
BEGIN
  IF to_regclass('public.ai_council_meetings') IS NOT NULL OR to_regclass('public.ai_council_messages') IS NOT NULL THEN
    RAISE EXCEPTION 'таблицы совета уже есть — миграция применена?';
  END IF;
  IF to_regclass('public.ai_agent_log') IS NULL THEN
    RAISE EXCEPTION 'нет ai_agent_log — база не та';
  END IF;
END $$;

CREATE TABLE public.ai_council_meetings (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- gathered — доклады готовы, ждут владельца; running/paused — идёт (шаг 2);
  -- done — с выводами; postponed — к выводу не пришли; cancelled — владелец не пришёл
  status text NOT NULL DEFAULT 'gathered' CHECK (status IN ('gathered', 'running', 'paused', 'done', 'postponed', 'cancelled')),
  -- За какой отрезок доклады: с конца прошлого состоявшегося совета
  period_from timestamptz NOT NULL,
  period_to timestamptz NOT NULL,
  gathered_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  -- Кто собрал: администратор или null — расписание (шаг 5)
  gathered_by uuid,
  -- Итог одной строкой: выводы, причина переноса или отмены
  summary text CHECK (length(summary) <= 2000),
  cost_usd numeric(10, 6) NOT NULL DEFAULT 0 CHECK (cost_usd >= 0),
  CHECK (period_to > period_from)
);

-- Открытый совет — один: второй сбор, пока первый не закрыт, не создаёт нового
CREATE UNIQUE INDEX ai_council_meetings_one_open ON public.ai_council_meetings ((true))
  WHERE status IN ('gathered', 'running', 'paused');
CREATE INDEX ai_council_meetings_gathered ON public.ai_council_meetings (gathered_at DESC);

CREATE TABLE public.ai_council_messages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  meeting_id bigint NOT NULL REFERENCES public.ai_council_meetings (id) ON DELETE CASCADE,
  at timestamptz NOT NULL DEFAULT now(),
  -- Кто говорит: агенты команд, Продавец (заказы и корзины), Ведущий (шаг 2)
  speaker text NOT NULL CHECK (speaker IN ('main', 'counter', 'checker', 'assessor', 'describer', 'reader', 'seller', 'host')),
  kind text NOT NULL CHECK (kind IN ('report', 'question', 'answer', 'conclusion', 'note')),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  -- Факты доклада: [{ label, value, hint? }] — на них потом ссылаются выводы
  facts jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(facts) = 'array'),
  model text,
  input_tokens integer CHECK (input_tokens >= 0),
  output_tokens integer CHECK (output_tokens >= 0),
  cost_usd numeric(10, 6) CHECK (cost_usd >= 0)
);

CREATE INDEX ai_council_messages_meeting ON public.ai_council_messages (meeting_id, id);

-- Только сервер (service_role): ни витрине, ни браузеру админки напрямую
ALTER TABLE public.ai_council_meetings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_council_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_council_meetings, public.ai_council_messages FROM anon, authenticated;
GRANT ALL ON public.ai_council_meetings, public.ai_council_messages TO service_role;
