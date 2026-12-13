-- Выдача Google по фразам новинок (13.12.2026).
--
-- Владелец про карточку робота-собаки: «клиент не ищет так… подключить
-- агентов через внешние сервисы и видеть реальный результат». Сколько раз
-- ищут фразу, DataForSEO уже отвечает (market_demand_keywords). Этого мало,
-- чтобы понять, КАК ищут: магазины Google показывает по фразе или статьи и
-- видео, как товар называют первые результаты, что Google подсказывает и о
-- чём спрашивают.
--
-- Здесь — строка на фразу: первые 10 обычных результатов Google (Казахстан,
-- русский) с отметкой «магазин», «Похожие запросы», «Похожие вопросы», цена
-- запроса. Пишет сервер (server/utils/serpCheck.ts) по ответу DataForSEO
-- serp/google/organic/live/advanced, $0,002 за выдачу:
--   - Оценщик закупа — до 10 фраз в день, от 100 поисков в месяц;
--   - владелец — кнопкой на карточке.
-- Читают «Товары поставщиков» и Описатель. Повтор — через 30 дней.
--
-- Функции не меняются. Повторный запуск упадёт на CREATE TABLE — так и задумано.

CREATE TABLE public.market_phrase_checks (
  phrase text PRIMARY KEY CHECK (phrase = btrim(phrase) AND length(phrase) BETWEEN 2 AND 200),
  checked_at timestamptz NOT NULL DEFAULT now(),
  -- Обычные результаты (без рекламы): сколько разобрано и сколько из них магазины
  total smallint NOT NULL CHECK (total BETWEEN 0 AND 100),
  shops smallint NOT NULL CHECK (shops BETWEEN 0 AND total),
  -- [{position, domain, url, title, shop}] — по порядку выдачи
  results jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(results) = 'array'),
  -- «Похожие запросы» и «Похожие вопросы» Google
  related text[] NOT NULL DEFAULT '{}',
  questions text[] NOT NULL DEFAULT '{}',
  -- Цена запроса у DataForSEO, $
  cost numeric(10, 4),
  -- Кто запустил: владелец кнопкой или админка, в которой шёл обход роботов
  requested_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

-- Свежие выдачи (30 дней) и «сколько посмотрено сегодня» — по времени
CREATE INDEX market_phrase_checks_checked_at ON public.market_phrase_checks (checked_at);

-- Только сервер (service_role): ни витрине, ни браузеру админки напрямую
ALTER TABLE public.market_phrase_checks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.market_phrase_checks FROM anon, authenticated;
GRANT ALL ON public.market_phrase_checks TO service_role;
