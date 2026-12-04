import { describe, expect, it } from 'vitest'
import { agentMonthStart, akJunkReason, cleanupMessage, parseCleanupReply } from '../../utils/aiKnowledgeCleanup'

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

describe('parseCleanupReply', () => {
  it('номера из пачки, вердикты typo/offtopic; чужие, повторы и пустая причина', () => {
    const raw = '```json\n{"flags":[{"i":0,"verdict":"offtopic","reason":"вопрос на испанском"},{"i":0,"verdict":"typo","reason":"повтор"},{"i":7,"verdict":"typo","reason":"чужой номер"},{"i":2,"verdict":"typo","reason":"  "},{"i":1,"verdict":"ok","reason":"x"}]}\n```'
    expect([...parseCleanupReply(raw, 3)]).toEqual([[0, { verdict: 'offtopic', reason: 'вопрос на испанском' }], [2, { verdict: 'typo', reason: 'опечатка' }]])
  })
  it('не JSON или без flags — ошибка', () => {
    expect(() => parseCleanupReply('нет', 1)).toThrow()
    expect(() => parseCleanupReply('{"x":1}', 1)).toThrow('flags')
  })
  it('сообщение — запросы с номерами', () => {
    expect(cleanupMessage(['lego', 'que marca es'])).toBe('Запросы:\n0. lego\n1. que marca es')
  })
})

describe('agentMonthStart — месяц по Алматы', () => {
  it('1 декабря 02:00 по Алматы — уже декабрь', () => {
    expect(agentMonthStart(new Date('2026-11-30T21:00:00Z'))).toBe('2026-12-01T00:00:00+05:00')
    expect(agentMonthStart(new Date('2026-11-30T18:00:00Z'))).toBe('2026-11-01T00:00:00+05:00')
  })
})
