import { describe, expect, it } from 'vitest'
import { agentFailureText, agentMonthStart, akJunkReason, akPageWords, cleanupMessage, parseCleanupReply } from '../../utils/aiKnowledgeCleanup'

/** Агент «Прокачать ИИ», шаг 1 (4.12.2026): чистка запросов. Примеры — со снимка боя 3.12. */

describe('akJunkReason — правила без ИИ', () => {
  it('бренды латиницей, номера наборов и короткие названия — не трогает', () => {
    for (const p of ['lego kz', 'sluban', 'cada ferrari 488', 'defa lucy beauty', 'mattel', 'zuru robo alive', 'lego 76287', 'e88', 'e88 pro', 'лол', 'l.o.l. surprise', 'hot wheels lightning boost pack', 'mq-6106', 'толокар', 'кукла барби', 'uhti', 'lol surprise dolls'])
      expect(akJunkReason(p), p).toBeNull()
  })
  it('чужие магазины — словом целиком', () => {
    for (const p of ['каспи', 'на каспи найди', 'найди на озон', 'найди на озоне', 'ozon', 'кукла лол детский мир', 'lego kaspi kz'])
      expect(akJunkReason(p), p).toBe('чужой магазин')
    // «озон» внутри слова — не магазин
    expect(akJunkReason('сезонные игрушки')).toBeNull()
  })
  it('обрывки, чужая письменность, набор согласных', () => {
    expect(akJunkReason('да')).toBe('слишком короткий')
    expect(akJunkReason('йа')).toBe('слишком короткий')
    expect(akJunkReason('هاي كم سعرها')).toBe('не на русском и не на казахском')
    expect(akJunkReason('חוקי המשחק')).toBe('не на русском и не на казахском')
    expect(akJunkReason('hzjj')).toBe('набор букв')
    expect(akJunkReason('njkjrfh')).toBe('набор букв')
    // Вопросы Lens на испанском — решает модель, не правило
    expect(akJunkReason('que marca es')).toBeNull()
  })
})

/**
 * 6.12.2026: на бою агент спрятал 35 запросов про свои товары. Названия — с
 * боя, запросы — те самые, что были спрятаны правилом «набор букв» и моделью.
 */
describe('akPageWords — запрос про свою страницу', () => {
  const KEYCAP = 'Антистресс-брелок Кейкап HZJJ-9 — 9 механических клавиш, LED-подсветка, для детей от 6 лет'
  const BATTERY = 'Батарейки СОНИ пальчиковые солевые тип АА 1.5V — 4 шт в упаковке для RC-игрушек'
  it('коды моделей — целиком: «5566y», «hzjj», «2135», «yhc», «171-49»', () => {
    expect(akPageWords('5566y', ['Толокар-машинка Sport 5566Y жёлтый, со звуковыми и световыми эффектами, 60х28х37 см', 'Толокар'])).toEqual(['5566y'])
    expect(akPageWords('hzjj', [KEYCAP, 'Антистресс'])).toEqual(['hzjj'])
    expect(akPageWords('2135', ['Радиоуправляемый экскаватор MOKA 2135 — подвижный ковш', 'MokaToys'])).toEqual(['2135'])
    expect(akPageWords('yhc', ['Пистолет мыльных пузырей YHC-01 — 2 бутылочки раствора'])).toEqual(['yhc'])
    expect(akPageWords('171-49', ['Детская кухня Modern Kitchen 922-171 — 49 предметов'])).toEqual(['171'])
    expect(akPageWords('2136', ['Радиоуправляемый экскаватор MOKA 2135'])).toEqual([])
  })
  it('слова — в другой форме: падеж, число, ё', () => {
    expect(akPageWords('кейкапы антистресс', [KEYCAP])).toEqual(['кейкапы', 'антистресс'])
    expect(akPageWords('косметика для девочек 10 лет', ['Детская косметика'])).toEqual(['косметика'])
    expect(akPageWords('пальчиковые батарейки аа', [BATTERY, 'Батарейки'])).toEqual(['пальчиковые', 'батарейки'])
    expect(akPageWords('ионика инструмент купить', ['Музыкальные инструменты'])).toEqual(['инструмент'])
    expect(akPageWords('тренажер божья коровка', ['Тренажёр «Божья коровка» LITTLE BESSN 4 в 1'])).toEqual(['тренажер', 'божья', 'коровка'])
    expect(akPageWords('movier.lol', ['Набор-сюрприз L.O.L. Surprise Movie Magic 576471'])).toEqual(['movier'])
  })
  it('общие слова и чужое — не в счёт', () => {
    expect(akPageWords('что это за игрушка', ['Развивающие игрушки', 'Hola Toys'])).toEqual([])
    expect(akPageWords('игрушки игрушки', ['Девочкам'])).toEqual([])
    expect(akPageWords('кактус на казахском', ['Музыкальный кактус HYXRZ 32 см — поёт на казахском'])).toEqual(['кактус'])
    expect(akPageWords('this brand', ['MG Toys'])).toEqual([])
    expect(akPageWords('que marca es', ['MG Toys'])).toEqual([])
    expect(akPageWords('njkjrfh', ['Толокар'])).toEqual([])
    expect(akPageWords('lol uh', ['Куклы L.O.L', 'L.O.L. Surprise'])).toEqual([])
    expect(akPageWords('lego', ['Legoland'])).toEqual([])
  })
  it('страница без названия (главная, каталог) — не защищает', () => {
    expect(akPageWords('косметика для девочек', [])).toEqual([])
  })
})

describe('parseCleanupReply', () => {
  it('номера из пачки, вердикты typo/offtopic; чужие, повторы и пустая причина', () => {
    const raw = '```json\n{"flags":[{"i":0,"verdict":"offtopic","reason":"вопрос на испанском"},{"i":0,"verdict":"typo","reason":"повтор"},{"i":7,"verdict":"typo","reason":"чужой номер"},{"i":2,"verdict":"typo","reason":"  "},{"i":1,"verdict":"ok","reason":"x"}]}\n```'
    expect([...parseCleanupReply(raw, 3)]).toEqual([[0, { verdict: 'offtopic', reason: 'вопрос на испанском' }], [2, { verdict: 'typo', reason: 'опечатка' }]])
  })
  it('не JSON или без flags — ошибка', () => {
    expect(() => parseCleanupReply('нет', 1)).toThrow()
    expect(() => parseCleanupReply('{"x":1}', 1)).toThrow('flags')
  })
  it('сообщение — запросы с номерами и страницей, куда привёл запрос (не больше двух названий)', () => {
    expect(cleanupMessage([{ phrase: 'lego' }, { phrase: 'que marca es', pages: ['MG Toys'] }, { phrase: 'тени для девочек', pages: ['Набор теней', 'Детская косметика', 'Бренд'] }]))
      .toBe('Запросы:\n0. lego\n1. que marca es → MG Toys\n2. тени для девочек → Набор теней; Детская косметика')
  })
})

describe('agentFailureText — сбой модели словами агента (6.12.2026)', () => {
  it('«прочитайте позже» из чтения постов — на то, что агент сделает сам', () => {
    expect(agentFailureText('Провайдер перегружен — прочитайте позже', 'страницу агент возьмёт завтра')).toBe('Провайдер перегружен — страницу агент возьмёт завтра')
    expect(agentFailureText('Модель не ответила вовремя — прочитайте позже', 'страницу агент возьмёт завтра')).toBe('Модель не ответила вовремя — страницу агент возьмёт завтра')
    expect(agentFailureText('Ответ не поместился в 8000 токенов', 'страницу агент возьмёт завтра')).toBe('Ответ не поместился в 8000 токенов — страницу агент возьмёт завтра')
  })
})

describe('agentMonthStart — месяц по Алматы', () => {
  it('1 декабря 02:00 по Алматы — уже декабрь', () => {
    expect(agentMonthStart(new Date('2026-11-30T21:00:00Z'))).toBe('2026-12-01T00:00:00+05:00')
    expect(agentMonthStart(new Date('2026-11-30T18:00:00Z'))).toBe('2026-11-01T00:00:00+05:00')
  })
})
