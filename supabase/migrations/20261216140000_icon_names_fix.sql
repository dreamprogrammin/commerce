-- Битые имена иконок в текстах Писателя (16.12.2026).
--
-- Что случилось. В списке иконок промпта (constants/adminPrompts.ts) стояли
-- пять имён, которых нет в наборе fluent-emoji-flat: doll, bulldozer,
-- superhero, mermaid, direct-hit. На таком имени сайт рисует пустое место
-- 20–24 px перед заголовком или пунктом. Писатель («Прокачать ИИ») брал имена
-- из этого списка, а его черновики ложатся на страницу функцией
-- ai_agent_draft_decide — мимо проверки иконок, которая с 21.09.2026 стоит в
-- сторах админки (composables/admin/useIconNameGuard.ts). 7–9 декабря
-- одобрено 16 таких черновиков: 15 разделов и товар с пустыми иконками, страж
-- check-icon-names-db.mjs против боя красный.
--
-- Список в промпте исправлен в коде (fix/prompt-icon-names). Здесь то, что
-- код не достанет:
--   1. fix_icon_names(text) — та же замена, что справочник ICON_NAME_FIXES в
--      utils/iconNames.ts; пары сверяет tests/utils/iconNames.test.ts;
--   2. триггер на ai_agent_drafts: черновик сохраняется уже с исправленными
--      именами, какой бы сборкой сайта он ни был написан;
--   3. разовая правка — тексты товаров, разделов, брендов, линеек и связок
--      «раздел + бренд» и черновики на одобрении. У черновика правятся и
--      before, и after: before — вместе со страницей, иначе одобрение сочтёт
--      страницу правленой после черновика (outdated).
--
-- Незнакомое имя, которого нет в справочнике, база не исправит — набора иконок
-- она не знает. Такие ловит check-icon-names-db.mjs.

-- ── 0. Состояние ───────────────────────────────────────────────────────────
DO $$
BEGIN
  IF to_regclass('public.ai_agent_drafts') IS NULL THEN
    RAISE EXCEPTION 'нет ai_agent_drafts — сначала 20261205120000_ai_agent_drafts';
  END IF;
  IF to_regprocedure('public.fix_icon_names(text)') IS NOT NULL
     OR to_regprocedure('public.fix_icon_names_jsonb(jsonb)') IS NOT NULL
     OR to_regprocedure('public.ai_agent_drafts_fix_icons()') IS NOT NULL THEN
    RAISE EXCEPTION 'fix_icon_names уже есть — миграция применена?';
  END IF;
END $$;

-- ── 1. Замена ──────────────────────────────────────────────────────────────
-- Слева — имена, которых нет в наборе, справа — те, что есть. Кавычка — часть
-- шаблона: иначе «gem» задело бы правильное «gem-stone».
CREATE FUNCTION public.fix_icon_names(p_html text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE PARALLEL SAFE
SET search_path = ''
AS $$
DECLARE
  v_html text := p_html;
  v_pair record;
BEGIN
  IF v_html IS NULL OR strpos(v_html, 'data-icon="fluent-emoji-flat:') = 0 THEN
    RETURN v_html;
  END IF;
  FOR v_pair IN SELECT * FROM (VALUES
    ('direct-hit', 'bullseye'),
    ('gem', 'gem-stone'),
    ('superhero', 'person-superhero'),
    ('dinosaur', 'sauropod'),
    ('treasure-chest', 'gem-stone'),
    ('doll', 'princess'),
    ('bulldozer', 'building-construction'),
    ('squeeze-bottle', 'relieved-face'),
    ('mermaid', 'spiral-shell')
  ) AS t(bad, good) LOOP
    v_html := replace(v_html, 'data-icon="fluent-emoji-flat:' || v_pair.bad || '"', 'data-icon="fluent-emoji-flat:' || v_pair.good || '"');
  END LOOP;
  RETURN v_html;
END $$;

COMMENT ON FUNCTION public.fix_icon_names(text) IS
  'Имена иконок, которых нет в fluent-emoji-flat, — на существующие; пары как ICON_NAME_FIXES в utils/iconNames.ts (16.12.2026)';

-- Поля черновика: строки — через fix_icon_names, остальное как есть
CREATE FUNCTION public.fix_icon_names_jsonb(p_fields jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE PARALLEL SAFE
SET search_path = ''
AS $$
  SELECT CASE WHEN jsonb_typeof(p_fields) IS DISTINCT FROM 'object' THEN p_fields ELSE
    coalesce((
      SELECT jsonb_object_agg(e.key, CASE WHEN jsonb_typeof(e.value) = 'string' THEN to_jsonb(public.fix_icon_names(e.value #>> '{}')) ELSE e.value END)
      FROM jsonb_each(p_fields) AS e
    ), '{}'::jsonb)
  END
$$;

COMMENT ON FUNCTION public.fix_icon_names_jsonb(jsonb) IS
  'fix_icon_names для каждого строкового поля объекта — для было / стало черновиков агента (16.12.2026)';

REVOKE ALL ON FUNCTION public.fix_icon_names(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fix_icon_names_jsonb(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fix_icon_names(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.fix_icon_names_jsonb(jsonb) TO service_role;

-- ── 2. Черновик — уже с исправленными именами ──────────────────────────────
-- Только after: before — это страница как есть, по нему одобрение проверяет,
-- что её не правили после черновика.
CREATE FUNCTION public.ai_agent_drafts_fix_icons()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.after := public.fix_icon_names_jsonb(NEW.after);
  RETURN NEW;
END $$;

COMMENT ON FUNCTION public.ai_agent_drafts_fix_icons() IS
  'Триггер ai_agent_drafts: имена иконок в тексте черновика — через fix_icon_names (16.12.2026)';
REVOKE ALL ON FUNCTION public.ai_agent_drafts_fix_icons() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER ai_agent_drafts_fix_icons
  BEFORE INSERT OR UPDATE OF after ON public.ai_agent_drafts
  FOR EACH ROW EXECUTE FUNCTION public.ai_agent_drafts_fix_icons();

-- ── 3. Разовая правка ──────────────────────────────────────────────────────
-- Поля — те же, что читает check-icon-names-db.mjs. Триггеры товаров на такую
-- правку не отзываются: они смотрят на остаток, цену, адрес и возраст.
DO $$
DECLARE
  v_products integer;
  v_categories integer;
  v_brands integer;
  v_lines integer;
  v_pairs integer;
  v_drafts integer;
BEGIN
  UPDATE public.products
  SET description = public.fix_icon_names(description), seo_text = public.fix_icon_names(seo_text)
  WHERE public.fix_icon_names(description) IS DISTINCT FROM description
     OR public.fix_icon_names(seo_text) IS DISTINCT FROM seo_text;
  GET DIAGNOSTICS v_products = ROW_COUNT;

  UPDATE public.categories
  SET description = public.fix_icon_names(description), seo_text = public.fix_icon_names(seo_text)
  WHERE public.fix_icon_names(description) IS DISTINCT FROM description
     OR public.fix_icon_names(seo_text) IS DISTINCT FROM seo_text;
  GET DIAGNOSTICS v_categories = ROW_COUNT;

  UPDATE public.brands
  SET description = public.fix_icon_names(description), seo_text = public.fix_icon_names(seo_text)
  WHERE public.fix_icon_names(description) IS DISTINCT FROM description
     OR public.fix_icon_names(seo_text) IS DISTINCT FROM seo_text;
  GET DIAGNOSTICS v_brands = ROW_COUNT;

  UPDATE public.product_lines
  SET description = public.fix_icon_names(description)
  WHERE public.fix_icon_names(description) IS DISTINCT FROM description;
  GET DIAGNOSTICS v_lines = ROW_COUNT;

  UPDATE public.category_brand_seo
  SET seo_text = public.fix_icon_names(seo_text)
  WHERE public.fix_icon_names(seo_text) IS DISTINCT FROM seo_text;
  GET DIAGNOSTICS v_pairs = ROW_COUNT;

  UPDATE public.ai_agent_drafts
  SET before = public.fix_icon_names_jsonb(before), after = public.fix_icon_names_jsonb(after)
  WHERE status = 'pending'
    AND (public.fix_icon_names_jsonb(before) IS DISTINCT FROM before OR public.fix_icon_names_jsonb(after) IS DISTINCT FROM after);
  GET DIAGNOSTICS v_drafts = ROW_COUNT;

  RAISE NOTICE 'Иконки исправлены: товаров %, разделов %, брендов %, линеек %, связок «раздел + бренд» %, черновиков на одобрении %',
    v_products, v_categories, v_brands, v_lines, v_pairs, v_drafts;
END $$;

-- ── 4. Проверка результата ─────────────────────────────────────────────────
DO $$
BEGIN
  IF public.fix_icon_names('<h2 data-icon="fluent-emoji-flat:doll">К</h2><li data-icon="fluent-emoji-flat:direct-hit">x</li><li data-icon="fluent-emoji-flat:gem-stone">y</li>')
     IS DISTINCT FROM '<h2 data-icon="fluent-emoji-flat:princess">К</h2><li data-icon="fluent-emoji-flat:bullseye">x</li><li data-icon="fluent-emoji-flat:gem-stone">y</li>' THEN
    RAISE EXCEPTION 'fix_icon_names меняет не то';
  END IF;
  IF EXISTS (SELECT 1 FROM public.products WHERE public.fix_icon_names(description) IS DISTINCT FROM description OR public.fix_icon_names(seo_text) IS DISTINCT FROM seo_text)
     OR EXISTS (SELECT 1 FROM public.categories WHERE public.fix_icon_names(description) IS DISTINCT FROM description OR public.fix_icon_names(seo_text) IS DISTINCT FROM seo_text)
     OR EXISTS (SELECT 1 FROM public.brands WHERE public.fix_icon_names(description) IS DISTINCT FROM description OR public.fix_icon_names(seo_text) IS DISTINCT FROM seo_text)
     OR EXISTS (SELECT 1 FROM public.product_lines WHERE public.fix_icon_names(description) IS DISTINCT FROM description)
     OR EXISTS (SELECT 1 FROM public.category_brand_seo WHERE public.fix_icon_names(seo_text) IS DISTINCT FROM seo_text)
     OR EXISTS (SELECT 1 FROM public.ai_agent_drafts WHERE status = 'pending' AND (public.fix_icon_names_jsonb(before) IS DISTINCT FROM before OR public.fix_icon_names_jsonb(after) IS DISTINCT FROM after)) THEN
    RAISE EXCEPTION 'после правки остались известные битые имена иконок';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'ai_agent_drafts_fix_icons' AND tgrelid = 'public.ai_agent_drafts'::regclass AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'нет триггера ai_agent_drafts_fix_icons';
  END IF;
  IF has_function_privilege('anon', 'public.fix_icon_names(text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.fix_icon_names(text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.fix_icon_names_jsonb(jsonb)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.fix_icon_names_jsonb(jsonb)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.fix_icon_names_jsonb(jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'права fix_icon_names не те';
  END IF;
  IF (SELECT count(*) FROM pg_proc WHERE proname IN ('fix_icon_names', 'fix_icon_names_jsonb', 'ai_agent_drafts_fix_icons') AND pronamespace = 'public'::regnamespace) <> 3 THEN
    RAISE EXCEPTION 'fix_icon_names — не по одной версии';
  END IF;
END $$;
