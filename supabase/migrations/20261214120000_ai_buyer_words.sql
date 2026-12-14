-- База знаний «Как ищут покупатели» (14.12.2026).
--
-- Владелец: «база знаний нужна, чтобы агенты пополняли свои знания и всё
-- туда накапливалось и хранилось». И про Описателя: «писать текст, а не
-- выдуманный и не узконаправленный», а пока на DataForSEO нет денег — «то,
-- что есть в базе знаний, оттуда брать».
--
-- Строка — слово покупателя для вида товара («робот собака»): запрос с
-- поисками в месяц, запрос Search Console с показами, заголовок магазина из
-- выдачи Google, подсказка «с этим ищут», вопрос. Пишет сервер:
--   - выдача Google (server/utils/serpCheck.ts) — при каждой проверке;
--   - Описатель (server/utils/contentWriter.ts) — запросы с числами и
--     Search Console, которые он отдал модели.
-- Ничего не удаляется: повтор обновляет числа и last_seen. Читает Описатель
-- по виду товара и страница «Прокачать ИИ».
--
-- Функций нет, прежние не меняются. Повторный запуск падает на проверке ниже.

DO $$
BEGIN
  IF to_regclass('public.ai_buyer_words') IS NOT NULL THEN
    RAISE EXCEPTION 'ai_buyer_words уже есть — миграция применена?';
  END IF;
  IF to_regclass('public.market_phrase_checks') IS NULL THEN
    RAISE EXCEPTION 'нет market_phrase_checks — сначала 20261213140000_market_phrase_checks';
  END IF;
END $$;

CREATE TABLE public.ai_buyer_words (
  -- Вид товара — запрос разбора ИИ, строчными
  kind text NOT NULL CHECK (kind = btrim(kind) AND length(kind) BETWEEN 2 AND 200),
  phrase text NOT NULL CHECK (phrase = btrim(phrase) AND length(phrase) BETWEEN 2 AND 200),
  source text NOT NULL CHECK (source IN ('volume', 'serp_title', 'serp_related', 'serp_question', 'search_console', 'synonym')),
  -- Поисков в месяц (volume) или показов за 3 месяца (search_console)
  volume integer CHECK (volume >= 0),
  -- Сайт магазина — у заголовков выдачи
  domain text CHECK (length(domain) <= 200),
  first_seen timestamptz NOT NULL DEFAULT now(),
  last_seen timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (kind, phrase, source)
);

-- Раздел «Как ищут покупатели» на «Прокачать ИИ» — свежие сверху
CREATE INDEX ai_buyer_words_last_seen ON public.ai_buyer_words (last_seen DESC);

-- Только сервер (service_role): ни витрине, ни браузеру админки напрямую
ALTER TABLE public.ai_buyer_words ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_buyer_words FROM anon, authenticated;
GRANT ALL ON public.ai_buyer_words TO service_role;
