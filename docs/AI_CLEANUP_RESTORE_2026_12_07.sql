-- ═══════════════════════════════════════════════════════════════════════════
--  «Прокачать ИИ», чистка: вернуть запросы про свои страницы — 07.12.2026
-- ═══════════════════════════════════════════════════════════════════════════
--
--  ЗАПИСЬ В БОЕВУЮ БАЗУ — ЗАПУСКАТЬ ТОЛЬКО ПО СЛОВУ ВЛАДЕЛЬЦА:
--    supabase db query --linked --agent no -f docs/AI_CLEANUP_RESTORE_2026_12_07.sql
--  Ожидаемо: одна строка «возвращено сейчас 31 · возвращены раньше 0 ·
--  осталось спрятанными 0». Что владелец успел вернуть сам кнопкой «Вернуть»,
--  во втором числе. Повторный запуск ничего не меняет (31 во втором числе).
--  Состояние не то — ошибка «не в том состоянии, ничего не изменено: …».
--
--  ЧТО СЕЙЧАС (боевая база, чтение 6–7.12): чистка шага 1 до исправления 6.12
--  (`fix/ai-cleanup-guard`) прятала запросы, которые привели на страницу с
--  тем же словом в названии: коды моделей («5566y», «hzjj», «2135»), бренды
--  («hstar», «hola 9»), товары, которые в магазине есть («кейкап антистресс»,
--  «мой первый ноутбук», «пальчиковые батарейки аа»). Модель не видела, куда
--  привёл запрос. Из 137 спрятанных таких 35 — посчитано тем же `akPageWords`,
--  что теперь в коде. Здесь 31: без 4 спорных («¡hola!», «sima land
--  казахстан», «машинки на», «movier.lol») — их владелец решает сам. Не
--  ловит правило и остаются спрятанными (вернуть кнопкой): «тени для девочек»,
--  «мерзость марвел лего», «купить ионику», «filleo», «куклафан», «tatalki».
--
--  ЧТО ДЕЛАЕТ:
--   1. страж: каждый из 31 — либо спрятан агентом (правило «stop» от ai/auto
--      и проверка «stop»), либо владелец его уже вернул (правила нет, проверка
--      «returned»), либо его уже вернул этот файл; иначе — ничего не меняется;
--   2. спрятанным агентом — правило «stop» удаляется, проверка → «ok» от auto
--      с причиной «в названии страницы: … · возвращён по проверке агента 6.12»,
--      как сделала бы исправленная чистка: агент их больше не возьмёт;
--   3. возвращённые владельцем не трогаются.

BEGIN;

CREATE TEMP TABLE restore_list (phrase text PRIMARY KEY, words text NOT NULL) ON COMMIT DROP;
INSERT INTO restore_list VALUES
  ('171-49', '171'),
  ('171/49', '171'),
  ('2135', '2135'),
  ('22005', '22005'),
  ('55012', '55012'),
  ('5566y', '5566y'),
  ('hola 9', 'hola'),
  ('hstar', 'hstar'),
  ('hzjj', 'hzjj'),
  ('yhc', 'yhc'),
  ('а432', 'а432'),
  ('брелок кейкап', 'брелок, кейкап'),
  ('гидроэлектрический робот', 'гидроэлектрический, робот'),
  ('игрушечный гроб', 'гроб'),
  ('игрушка гроб', 'гроб'),
  ('ионика инструмент', 'инструмент'),
  ('ионика инструмент купить', 'инструмент'),
  ('кактус на казахском', 'кактус'),
  ('календарь с косметикой для детей', 'календарь, косметикой'),
  ('кейкап антистресс', 'кейкап, антистресс'),
  ('кейкап брелок', 'кейкап, брелок'),
  ('кейкапы антистресс', 'кейкапы, антистресс'),
  ('косметика для девочек 10 лет', 'косметика'),
  ('косметика для девочек 11 лет', 'косметика'),
  ('косметика для девочек 9 лет', 'косметика'),
  ('косметика для девочка', 'косметика'),
  ('косметика для детей 9 лет', 'косметика'),
  ('мой первый ноутбук', 'первый, ноутбук'),
  ('ноутбук орфограмма', 'ноутбук'),
  ('пальчиковая батарейка', 'пальчиковая, батарейка'),
  ('пальчиковые батарейки аа', 'пальчиковые, батарейки');

DO $$
DECLARE bad text;
BEGIN
  SELECT string_agg(l.phrase, ', ' ORDER BY l.phrase) INTO bad
  FROM restore_list l
  LEFT JOIN public.ai_knowledge_rules r ON r.kind = 'stop' AND r.text = l.phrase
  LEFT JOIN public.ai_knowledge_checks c ON c.phrase = l.phrase
  WHERE NOT coalesce(
    (r.source IN ('ai', 'auto') AND c.verdict = 'stop')
    OR (r.id IS NULL AND c.verdict = 'returned')
    OR (r.id IS NULL AND c.verdict = 'ok' AND c.reason LIKE '%· возвращён по проверке агента 6.12'),
    false);
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'не в том состоянии, ничего не изменено: %', bad;
  END IF;
END $$;

DELETE FROM public.ai_knowledge_rules r USING restore_list l, public.ai_knowledge_checks c
WHERE r.kind = 'stop' AND r.source IN ('ai', 'auto') AND r.text = l.phrase
  AND c.phrase = l.phrase AND c.verdict = 'stop';

UPDATE public.ai_knowledge_checks c
SET verdict = 'ok', checked_by = 'auto', reason = left('в названии страницы: ' || l.words || ' · возвращён по проверке агента 6.12', 200), checked_at = now()
FROM restore_list l
WHERE c.phrase = l.phrase AND c.verdict = 'stop';

DO $$
DECLARE hidden int; done int;
BEGIN
  SELECT count(*) INTO hidden FROM public.ai_knowledge_rules r JOIN restore_list l ON l.phrase = r.text WHERE r.kind = 'stop';
  SELECT count(*) INTO done FROM public.ai_knowledge_checks c JOIN restore_list l ON l.phrase = c.phrase WHERE c.verdict IN ('ok', 'returned');
  IF hidden <> 0 OR done <> 31 THEN
    RAISE EXCEPTION 'не сошлось, ничего не изменено: спрятанными осталось %, возвращены %', hidden, done;
  END IF;
END $$;

SELECT
  count(*) FILTER (WHERE c.verdict = 'ok' AND c.checked_at = now()) AS "возвращено сейчас",
  count(*) FILTER (WHERE c.verdict = 'returned' OR (c.verdict = 'ok' AND c.checked_at <> now())) AS "возвращены раньше",
  (SELECT count(*) FROM public.ai_knowledge_rules r JOIN restore_list l ON l.phrase = r.text WHERE r.kind = 'stop') AS "осталось спрятанными"
FROM restore_list l JOIN public.ai_knowledge_checks c ON c.phrase = l.phrase;

COMMIT;
