-- «Золотые эталоны» для Писателя и Описателя (16.12.2026).
--
-- Владелец: «Прокачать интеллект наших ИИ-агентов („Описатель“ и „Писатель“)
-- через механизм In-Context Learning (Few-Shot)… Роботы должны обучаться на
-- лучших текстах». Кнопка «В эталоны» в «На одобрение» одобряет черновик и
-- кладёт его текст сюда. Перед каждым текстом Писатель (черновики «Прокачать
-- ИИ») и Описатель (тексты новинкам, «На сайт», форма товара) берут два
-- случайных эталона того же вида и подражают их стилю, тону и структуре.
--
-- Пишет и читает только сервер админки (service_role), как ai_agent_drafts:
-- витрине и вошедшим таблица и функция закрыты.
--
-- Прежние функции не меняются. Повторный запуск падает на проверке ниже.

-- ── 0. Состояние ────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF to_regclass('public.ai_gold_examples') IS NOT NULL THEN
    RAISE EXCEPTION 'ai_gold_examples уже есть — миграция применена?';
  END IF;
  IF to_regproc('public.get_random_gold_examples') IS NOT NULL THEN
    RAISE EXCEPTION 'get_random_gold_examples уже есть — миграция применена?';
  END IF;
  IF to_regclass('public.ai_agent_drafts') IS NULL THEN
    RAISE EXCEPTION 'нет ai_agent_drafts — сначала 20261205120000_ai_agent_drafts';
  END IF;
END $$;

-- ── 1. Эталоны ──────────────────────────────────────────────────────────────
CREATE TABLE public.ai_gold_examples (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL CHECK (entity_type IN ('product', 'category', 'brand')),
  -- Товар, раздел или бренд, чей текст стал эталоном
  entity_name text NOT NULL CHECK (btrim(entity_name) <> ''),
  meta_title text,
  meta_description text,
  -- Большой текст: описание товара, SEO-текст раздела, «О бренде» — HTML
  body_text text,
  -- Почему этот текст стал эталоном
  notes text,
  -- Выключенный эталон в промпт не идёт; строку оставляем — видно, что было
  is_active boolean NOT NULL DEFAULT true,
  -- Черновик, из которого эталон: один черновик — один эталон
  source_draft_id bigint UNIQUE REFERENCES public.ai_agent_drafts(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ai_gold_examples_has_text CHECK (
    coalesce(btrim(meta_title), '') <> ''
    OR coalesce(btrim(meta_description), '') <> ''
    OR coalesce(btrim(body_text), '') <> ''
  )
);

COMMENT ON TABLE public.ai_gold_examples IS
  'Эталонные тексты: Писатель и Описатель подражают им (few-shot). Кладёт кнопка «В эталоны» в «На одобрение».';

ALTER TABLE public.ai_gold_examples ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_gold_examples FROM anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON public.ai_gold_examples TO service_role;

-- ── 2. Эталоны для промпта ──────────────────────────────────────────────────
-- Случайные активные эталоны нужного вида; не больше 5, чтобы промпт не рос
CREATE FUNCTION public.get_random_gold_examples(p_entity_type text, p_limit integer DEFAULT 2)
RETURNS SETOF public.ai_gold_examples
LANGUAGE sql
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT *
  FROM public.ai_gold_examples
  WHERE is_active AND entity_type = p_entity_type
  ORDER BY random()
  LIMIT least(greatest(coalesce(p_limit, 2), 0), 5)
$$;

REVOKE ALL ON FUNCTION public.get_random_gold_examples(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_random_gold_examples(text, integer) TO service_role;

-- ── 3. Проверка результата ──────────────────────────────────────────────────
DO $$
BEGIN
  IF (SELECT count(*) FROM pg_proc
      WHERE pronamespace = 'public'::regnamespace AND proname = 'get_random_gold_examples') <> 1 THEN
    RAISE EXCEPTION 'get_random_gold_examples — не одна версия';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.ai_gold_examples'::regclass) THEN
    RAISE EXCEPTION 'ai_gold_examples без RLS';
  END IF;
  IF has_table_privilege('anon', 'public.ai_gold_examples', 'SELECT')
     OR has_table_privilege('authenticated', 'public.ai_gold_examples', 'SELECT') THEN
    RAISE EXCEPTION 'эталоны видит витрина';
  END IF;
  IF has_function_privilege('anon', 'public.get_random_gold_examples(text, integer)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.get_random_gold_examples(text, integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'эталоны может звать витрина';
  END IF;
  IF NOT has_function_privilege('service_role', 'public.get_random_gold_examples(text, integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'сервер админки не может звать эталоны';
  END IF;
END $$;
