-- Битые имена иконок в текстах Писателя (миграция 20261216140000_icon_names_fix).
--
-- Только на ЛОКАЛЬНОЙ базе:
--   psql "postgresql://supabase_admin:postgres@127.0.0.1:54322/postgres" -X -At \
--     -f supabase/tests/test_icon_names_fix.sql
-- До применения — `BEGIN; \i <миграция> \i <этот файл>`. Всё откатывается.
-- Разовую правку текстов этот файл не проверяет — она прошла при применении;
-- как её проверяли до применения, записано в docs/HANDOFF.md (16.12).

\set ON_ERROR_STOP 1
BEGIN;

CREATE FUNCTION pg_temp.ok(cond boolean, what text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  IF cond IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'ПРОВАЛ: %', what;
  END IF;
  RETURN 'ок  ' || what;
END $$;

-- ── Замена ─────────────────────────────────────────────────────────────────
SELECT pg_temp.ok(public.fix_icon_names(
  '<h2 data-icon="fluent-emoji-flat:doll">К</h2><h3 data-icon="fluent-emoji-flat:superhero">Г</h3><ul><li data-icon="fluent-emoji-flat:direct-hit">а</li><li data-icon="fluent-emoji-flat:mermaid">б</li><li data-icon="fluent-emoji-flat:bulldozer">в</li><li data-icon="fluent-emoji-flat:direct-hit">г</li></ul>')
  = '<h2 data-icon="fluent-emoji-flat:princess">К</h2><h3 data-icon="fluent-emoji-flat:person-superhero">Г</h3><ul><li data-icon="fluent-emoji-flat:bullseye">а</li><li data-icon="fluent-emoji-flat:spiral-shell">б</li><li data-icon="fluent-emoji-flat:building-construction">в</li><li data-icon="fluent-emoji-flat:bullseye">г</li></ul>',
  'пять имён из прежнего списка промпта — на существующие, каждое вхождение');
SELECT pg_temp.ok(public.fix_icon_names('<li data-icon="fluent-emoji-flat:gem">а</li><li data-icon="fluent-emoji-flat:gem-stone">б</li>')
  = '<li data-icon="fluent-emoji-flat:gem-stone">а</li><li data-icon="fluent-emoji-flat:gem-stone">б</li>',
  'правильное имя, начинающееся как ошибочное (gem-stone), не задето');
SELECT pg_temp.ok(public.fix_icon_names('<li data-icon="fluent-emoji-flat:racing-car">а</li><p>direct-hit</p>') = '<li data-icon="fluent-emoji-flat:racing-car">а</li><p>direct-hit</p>',
  'существующие имена и слова в тексте не трогает');
SELECT pg_temp.ok(public.fix_icon_names(NULL) IS NULL AND public.fix_icon_names('') = '', 'пусто — как было');
SELECT pg_temp.ok(public.fix_icon_names_jsonb('{"seo_text": "<li data-icon=\"fluent-emoji-flat:direct-hit\">а</li>", "seo_title": null, "n": 1}'::jsonb)
  = '{"seo_text": "<li data-icon=\"fluent-emoji-flat:bullseye\">а</li>", "seo_title": null, "n": 1}'::jsonb,
  'в объекте — строки исправлены, null и числа как были');
SELECT pg_temp.ok(public.fix_icon_names_jsonb('{}'::jsonb) = '{}'::jsonb AND public.fix_icon_names_jsonb('[1]'::jsonb) = '[1]'::jsonb, 'пустой объект и не объект — как были');

-- ── Черновик Писателя ──────────────────────────────────────────────────────
INSERT INTO public.categories (id, name, slug, href, seo_text, seo_title) VALUES
  ('00000000-0000-4000-8000-0000000000d1', 'Проба иконок', 'proba-ikonok', '/catalog/proba-ikonok', '<h2 data-icon="fluent-emoji-flat:doll">Было</h2>', NULL);

-- Сервер пишет черновик ролью service_role — так же и здесь: триггер под ней
-- должен дотянуться до замены. Проверки — после RESET ROLE: временные функции
-- теста принадлежат администратору базы.
SET LOCAL ROLE service_role;
INSERT INTO public.ai_agent_drafts (page_kind, category_id, page, before, after, impressions, position, model)
  VALUES ('category', '00000000-0000-4000-8000-0000000000d1', '/catalog/proba-ikonok',
          '{"seo_text": "<h2 data-icon=\"fluent-emoji-flat:doll\">Было</h2>", "seo_title": null}',
          '{"seo_text": "<h2 data-icon=\"fluent-emoji-flat:racing-car\">Стало</h2><ul><li data-icon=\"fluent-emoji-flat:direct-hit\">Как выбрать</li></ul>", "seo_title": "Проба | Ухтышка"}',
          300, 9, 'm');
RESET ROLE;

SELECT pg_temp.ok((SELECT after ->> 'seo_text' = '<h2 data-icon="fluent-emoji-flat:racing-car">Стало</h2><ul><li data-icon="fluent-emoji-flat:bullseye">Как выбрать</li></ul>'
                     AND after ->> 'seo_title' = 'Проба | Ухтышка'
                   FROM public.ai_agent_drafts WHERE category_id = '00000000-0000-4000-8000-0000000000d1'),
  'черновик сохранён уже с исправленными именами (роль сервера)');
SELECT pg_temp.ok((SELECT before ->> 'seo_text' = '<h2 data-icon="fluent-emoji-flat:doll">Было</h2>' FROM public.ai_agent_drafts WHERE category_id = '00000000-0000-4000-8000-0000000000d1'),
  'before не тронут — это страница как есть');

SET LOCAL ROLE service_role;
UPDATE public.ai_agent_drafts SET after = '{"seo_text": "<li data-icon=\"fluent-emoji-flat:superhero\">а</li>"}'::jsonb
  WHERE category_id = '00000000-0000-4000-8000-0000000000d1';
RESET ROLE;
SELECT pg_temp.ok((SELECT after ->> 'seo_text' = '<li data-icon="fluent-emoji-flat:person-superhero">а</li>' FROM public.ai_agent_drafts WHERE category_id = '00000000-0000-4000-8000-0000000000d1'),
  'правка текста черновика — тоже исправлена');
UPDATE public.ai_agent_drafts SET after = '{"seo_text": "<h2 data-icon=\"fluent-emoji-flat:racing-car\">Стало</h2><ul><li data-icon=\"fluent-emoji-flat:direct-hit\">Как выбрать</li></ul>"}'::jsonb
  WHERE category_id = '00000000-0000-4000-8000-0000000000d1';

-- Одобрение пишет на страницу исправленный текст; before совпал со страницей — не outdated
SELECT pg_temp.ok(public.ai_agent_draft_decide((SELECT id FROM public.ai_agent_drafts WHERE category_id = '00000000-0000-4000-8000-0000000000d1'), true, NULL) = 'approved',
  'одобрение — approved');
SELECT pg_temp.ok((SELECT seo_text = '<h2 data-icon="fluent-emoji-flat:racing-car">Стало</h2><ul><li data-icon="fluent-emoji-flat:bullseye">Как выбрать</li></ul>'
                   FROM public.categories WHERE id = '00000000-0000-4000-8000-0000000000d1'),
  'на странице — исправленные имена');

-- ── Права ──────────────────────────────────────────────────────────────────
SELECT pg_temp.ok(NOT has_function_privilege('anon', 'public.fix_icon_names(text)', 'EXECUTE')
                  AND NOT has_function_privilege('authenticated', 'public.fix_icon_names(text)', 'EXECUTE')
                  AND NOT has_function_privilege('authenticated', 'public.fix_icon_names_jsonb(jsonb)', 'EXECUTE')
                  AND has_function_privilege('service_role', 'public.fix_icon_names_jsonb(jsonb)', 'EXECUTE'),
                  'замена — только серверу');

ROLLBACK;
