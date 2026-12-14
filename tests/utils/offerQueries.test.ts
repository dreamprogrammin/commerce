import { describe, expect, it } from 'vitest'
import { filterByDemand } from '@/utils/offerDemand'
import { demandCoverage, markedQueries, narrowLevel, normalizeQueries, normalizeQuery, offerNarrow, parseQueriesReply, QUERIES_MARK, queryLists } from '@/utils/offerQueries'

/** Точный спрос у товаров поставщиков (18.11.2026): «работает слишком широко, типа по запросу «куклы»». */

describe('normalizeQuery — фраза, которую примут Google Ads и база', () => {
  it('строчными, знаки и дефис — пробелом, ё — е', () => {
    expect(normalizeQuery('  Кукла «Барби» — Ветеринар! ')).toBe('кукла барби ветеринар')
    expect(normalizeQuery('Человек-паук фигурка')).toBe('человек паук фигурка')
    expect(normalizeQuery('ёлка игрушечная')).toBe('елка игрушечная')
    expect(normalizeQuery('hot wheels трек')).toBe('hot wheels трек')
  })
  it('одно слово, длиннее 6 слов или 60 знаков, чужие буквы, не строка — мимо', () => {
    expect(normalizeQuery('кукла')).toBeNull()
    expect(normalizeQuery('раз два три четыре пять шесть семь')).toBeNull()
    expect(normalizeQuery(`кукла ${'а'.repeat(60)}`)).toBeNull()
    expect(normalizeQuery('玩具 кукла')).toBeNull()
    expect(normalizeQuery(5)).toBeNull()
  })
  it('список товара: без повторов и не больше четырёх (с синонимом, 14.12.2026)', () => {
    expect(normalizeQueries(['Кукла Барби', 'кукла барби', 'кукла', 'кукла с питомцем', 'кукла доктор', 'кукла пупс', 'кукла врач'])).toEqual(['кукла барби', 'кукла с питомцем', 'кукла доктор', 'кукла пупс'])
    expect(normalizeQueries('не список')).toEqual([])
  })
})

describe('parseQueriesReply', () => {
  it('по номерам из запроса; чужие и повторные — мимо; ```json``` — тоже', () => {
    const raw = '```json\n{"items":[{"id":"0.0","queries":["Кукла Барби ветеринар","кукла"]},{"id":"9.9","queries":["лишнее слово"]},{"id":"0.0","queries":["повтор фразы"]},{"id":"1.0","queries":[]}]}\n```'
    expect([...parseQueriesReply(raw, ['0.0', '1.0'])]).toEqual([['0.0', ['кукла барби ветеринар']], ['1.0', []]])
  })
  it('не JSON или без items — ошибка', () => {
    expect(() => parseQueriesReply('Не могу', ['0.0'])).toThrow()
    expect(() => parseQueriesReply('{"x":1}', ['0.0'])).toThrow('items')
  })
})

describe('offerNarrow — точный спрос по самой частой фразе', () => {
  const volumes = { 'кукла барби ветеринар': 140, 'кукла с питомцем': null, 'машинка на пульте': 1600 }
  it('самая частая из проверенных; непроверенные — в конце', () => {
    const n = offerNarrow([['кукла с питомцем', 'кукла барби ветеринар', 'кукла барби доктор']], volumes)
    expect(n).toMatchObject({ phrase: 'кукла барби ветеринар', volume: 140, checked: true })
    expect(n!.phrases.map(p => p.phrase)).toEqual(['кукла барби ветеринар', 'кукла с питомцем', 'кукла барби доктор'])
    expect(n!.phrases[2]).toEqual({ phrase: 'кукла барби доктор', volume: null, checked: false })
  })
  it('проверены, но ищут редко — 0; не проверены — checked false; фраз нет — null', () => {
    expect(offerNarrow([['кукла с питомцем']], volumes)).toMatchObject({ phrase: null, volume: 0, checked: true })
    expect(offerNarrow([['кукла новая серия']], volumes)).toMatchObject({ checked: false })
    expect(offerNarrow(null, volumes)).toBeNull()
    expect(offerNarrow([[]], volumes)).toBeNull()
  })
  it('товар поста отдельно', () => {
    const q = [['кукла барби ветеринар'], ['машинка на пульте']]
    expect(offerNarrow(q, volumes)!.volume).toBe(1600)
    expect(offerNarrow(q, volumes, 0)!.volume).toBe(140)
  })
})

describe('уровень и «Высокий спрос» по точным фразам', () => {
  const volumes = { 'а б': 10, 'в г': 50, 'д е': 300, 'ж з': 2000, 'и к': null }
  it('по числу поисков в месяц (30.11.2026): от 100 — высокий, от 30 — средний, меньше — низкий', () => {
    const v = { ...volumes, 'л м': 100, 'н о': 99, 'п р': 30, 'с т': 20 }
    const at = (phrase: string) => narrowLevel(offerNarrow([[phrase]], v))
    expect(['ж з', 'д е', 'л м', 'н о', 'в г', 'п р', 'с т', 'а б'].map(at)).toEqual(['high', 'high', 'high', 'mid', 'mid', 'mid', 'low', 'low'])
    expect(at('и к')).toBe('none')
    expect(at('новая фраза')).toBe('unknown')
    expect(narrowLevel(null)).toBe('unknown')
    // Одна фраза с цифрой — тоже по числу, а не «средний» за неимением соседей
    expect(narrowLevel(offerNarrow([['а б']], { 'а б': 10 }))).toBe('low')
    expect(narrowLevel(offerNarrow([['ж з']], { 'ж з': 2000 }))).toBe('high')
  })
  it('«кукла» темы не делает куклу высокой — решают её фразы; сверху больший спрос', () => {
    const topics = [{ topic_id: 'doll', name: 'Кукла', kind: 'type' as const, keywords: ['кукла'], match_terms: ['кукл'], is_active: true, volume_avg3: 13533, trend_pct: null, season_soon: false, our_total: 0, our_in_stock: 0 }]
    const offer = (caption: string, queries: string[][] | null) => ({ caption, items: null, queries })
    const list = [offer('кукла fashion', [['а б']]), offer('кукла барби', [['д е']]), offer('машинка', [['ж з']]), offer('кукла без фраз', null)]
    expect(filterByDemand(list, topics, 'high', volumes).map(o => o.caption)).toEqual(['машинка', 'кукла барби'])
    // Без точного спроса (нет миграции) — как прежде, по темам
    expect(filterByDemand(list, topics, 'high', null).length).toBe(0)
  })
})

/**
 * Доли товаров на карточке «Спрос в Google» (макет «SupplierChannels.dc.html»,
 * 1.12.2026): «Точный · Примерный · Без цифр · Ждут». Владелец 30.11: «нужны
 * только правдивые цифры» — доли складываются в число товаров.
 */
describe('demandCoverage', () => {
  const volumes = { 'кукла барби купить': 40, 'кукла hx11': null, 'машинка такси': 0, 'пазл 1000': null }
  const guessVolumes = { 'кукла модная': 720, 'игрушка заяц': null }

  it('цифра у точной фразы — «Точный», даже если есть и у примерного', () => {
    const c = demandCoverage([{ items: 1, queries: [['кукла hx11', 'кукла барби купить']], guess: ['кукла модная'] }], volumes, guessVolumes, true)
    expect(c).toEqual({ exact: 1, approx: 0, none: 0, waiting: 0 })
  })

  it('точные проверены без цифр, у примерного цифра — «Примерный»; 0 поисков — не цифра', () => {
    const c = demandCoverage([{ items: 2, queries: [['кукла hx11'], ['машинка такси']], guess: ['кукла модная', 'кукла модная'] }], volumes, guessVolumes, true)
    expect(c).toEqual({ exact: 0, approx: 2, none: 0, waiting: 0 })
  })

  it('всё проверено, цифр нет — «Без цифр»; модель не поняла вещь — тоже', () => {
    const c = demandCoverage([{ items: 2, queries: [['пазл 1000'], ['кукла hx11']], guess: ['игрушка заяц', null] }], volumes, guessVolumes, true)
    expect(c).toEqual({ exact: 0, approx: 0, none: 2, waiting: 0 })
  })

  it('«Ждут»: фраз нет, разбора нет, точная или примерная фраза не проверена', () => {
    const c = demandCoverage([
      { items: 2, queries: null, guess: ['кукла модная', null] }, // примерная с цифрой — уже «Примерный»
      { items: 1, queries: [['пазл 1000']], guess: null },
      { items: 1, queries: [['пазл 1000', 'пазл новый']], guess: ['игрушка заяц'] },
      { items: 1, queries: [['пазл 1000']], guess: ['конструктор магнитный'] },
    ], volumes, guessVolumes, true)
    expect(c).toEqual({ exact: 0, approx: 1, none: 0, waiting: 4 })
  })

  it('без миграции разбора примерного не ждём: проверенные точные без цифр — «Без цифр»', () => {
    const c = demandCoverage([{ items: 2, queries: [['пазл 1000'], ['кукла барби купить']], guess: null }], volumes, {}, false)
    expect(c).toEqual({ exact: 1, approx: 0, none: 1, waiting: 0 })
  })

  it('товаров в посте больше, чем списков фраз, — недостающие без фраз; доли сходятся с числом товаров', () => {
    const posts = [{ items: 3, queries: [['кукла барби купить']], guess: [null, null, null] }]
    const c = demandCoverage(posts, volumes, guessVolumes, true)
    expect(c).toEqual({ exact: 1, approx: 0, none: 2, waiting: 0 })
    expect(c.exact + c.approx + c.none + c.waiting).toBe(3)
  })
})

/**
 * Правило подбора 2.12.2026 — первая фраза сам товар («модель солнечной
 * системы»): владелец — «он слишком узко ищет и поэтому цифр нет». Пометка
 * правила лежит первой в списке фраз товара и фразой не считается.
 */
describe('пометка правила в списке фраз', () => {
  it('queryLists: по товару только строки — пометка мимо; не список — null', () => {
    expect(queryLists([[{ v: 2 }, 'модель солнечной системы', 'модель солнечной системы вращается'], ['кукла барби'], 'не список', [5, null]]))
      .toEqual([['модель солнечной системы', 'модель солнечной системы вращается'], ['кукла барби'], [], []])
    expect(queryLists(null)).toBeNull()
    expect(queryLists({ v: 2 })).toBeNull()
  })

  it('markedQueries: пометка первой; подобранное прежде — новая первая фраза впереди прежних, без повторов', () => {
    const fresh = ['модель солнечной системы', 'модель солнечной системы с проекцией', 'проектор звездного неба планеты']
    expect(markedQueries(fresh)).toEqual([QUERIES_MARK, ...fresh])
    // Прежние фразы DataForSEO уже проверял — новые уточнённые на проверку второй раз не идут
    expect(markedQueries(fresh, ['модель солнечной системы с проекцией', 'солнечная система проектор для детей']))
      .toEqual([QUERIES_MARK, 'модель солнечной системы', 'модель солнечной системы с проекцией', 'солнечная система проектор для детей'])
    expect(markedQueries(fresh, ['модель солнечной системы'])).toEqual([QUERIES_MARK, 'модель солнечной системы'])
    // Прежде модель на товар не ответила — фраз не было: берутся все новые
    expect(markedQueries(fresh, [])).toEqual([QUERIES_MARK, ...fresh])
    // Модель не ответила и сейчас — одна пометка: второй раз товар не берём
    expect(markedQueries([])).toEqual([{ v: 3 }])
    expect(markedQueries([], ['кукла барби доктор'])).toEqual([{ v: 3 }, 'кукла барби доктор'])
    expect(JSON.stringify(markedQueries(['кукла барби']))).toBe('[{"v":3},"кукла барби"]')
  })

  it('правило 3: синоним — четвёртой фразой; у подобранного прежде встаёт в конец, прежние не трогаются', () => {
    const fresh = ['робот собака', 'робот собака на пульте', 'робот собака интерактивная', 'собака на пульте управления']
    expect(markedQueries(fresh)).toEqual([QUERIES_MARK, ...fresh])
    expect(markedQueries(fresh, ['робот собака', 'робот собака на пульте']))
      .toEqual([QUERIES_MARK, 'робот собака', 'робот собака на пульте', 'собака на пульте управления'])
    // Синонима нет — как прежде
    expect(markedQueries(fresh.slice(0, 3), ['робот собака на пульте'])).toEqual([QUERIES_MARK, 'робот собака', 'робот собака на пульте'])
  })

  it('пометка не мешает точному спросу и долям', () => {
    const lists = queryLists(JSON.parse('[[{"v": 2}, "модель солнечной системы", "модель солнечной системы с проекцией"]]'))
    const volumes = { 'модель солнечной системы': 90, 'модель солнечной системы с проекцией': null }
    expect(offerNarrow(lists, volumes)).toMatchObject({ phrase: 'модель солнечной системы', volume: 90, checked: true })
    expect(offerNarrow(lists, volumes)?.phrases.map(p => p.phrase)).toEqual(['модель солнечной системы', 'модель солнечной системы с проекцией'])
    expect(demandCoverage([{ items: 1, queries: lists, guess: null }], volumes, {}, false)).toEqual({ exact: 1, approx: 0, none: 0, waiting: 0 })
  })
})
