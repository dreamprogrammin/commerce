import type { OfferDemandTopic } from '@/utils/offerDemand'
import { describe, expect, it } from 'vitest'
import { compareByDemand, demandBounds, demandLevel, demandLevelBounds, demandLevelLabel, filterByDemand, offerDemand, offerEstimate, offerEvidence, offerLevel, offerMeaning, termRegex, topicDraft, topicMatches, topicSiteDemand } from '@/utils/offerDemand'
import { offerNarrow } from '@/utils/offerQueries'

function topic(over: Partial<OfferDemandTopic>): OfferDemandTopic {
  return {
    topic_id: 't',
    name: 'Тема',
    kind: 'type',
    keywords: [],
    match_terms: [],
    is_active: true,
    volume_avg3: 1000,
    trend_pct: null,
    season_soon: false,
    our_total: 0,
    our_in_stock: 0,
    ...over,
  }
}
const item = (name: string, brand: string | null = null) => ({ name, article: null, brand, price: null, priceFrom: null, imagePrice: null, priceNote: null, age: null, confidence: 'high' as const, doubt: null })
const offer = (caption: string, items: ReturnType<typeof item>[] | null = null) => ({ caption, items })

describe('termRegex — как market_demand_term_regex', () => {
  it('начало слова, кириллица: «стич» находит «Стич», но не «пластичный»', () => {
    expect(termRegex('стич').test('игрушка стич 30 см')).toBe(true)
    expect(termRegex('стич').test('пластичный')).toBe(false)
    expect(termRegex('стич').test('стичи и ко')).toBe(true)
  })
  it('«*» — что угодно между частями; точка и плюс — сами знаки', () => {
    expect(termRegex('кукольн*дом').test('кукольный большой дом')).toBe(true)
    expect(termRegex('3+').test('возраст 3+')).toBe(true)
    expect(termRegex('3+').test('возраст 33')).toBe(false)
    expect(termRegex('ж.д').test('жxд')).toBe(false)
  })
})

describe('topicMatches', () => {
  it('признаки главнее фраз; без признаков — фразы', () => {
    expect(topicMatches({ keywords: ['лабубу купить'], match_terms: ['лабубу', 'labubu'] }, 'labubu macaron')).toBe(true)
    expect(topicMatches({ keywords: ['толокар'], match_terms: [] }, 'толокар машинка')).toBe(true)
    expect(topicMatches({ keywords: ['толокар'], match_terms: ['каталка'] }, 'толокар машинка')).toBe(false)
  })
})

describe('offerDemand', () => {
  const topics = [
    topic({ topic_id: 'lab', name: 'Лабубу', kind: 'franchise', match_terms: ['лабубу', 'labubu'], volume_avg3: 2400, trend_pct: 35, our_total: 0 }),
    topic({ topic_id: 'doll', name: 'Куклы', match_terms: ['кукл'], volume_avg3: 900, our_total: 12, our_in_stock: 7 }),
    topic({ topic_id: 'off', name: 'Отключена', match_terms: ['кукл'], volume_avg3: 99999, is_active: false }),
  ]
  it('по прочитанному ИИ названию и бренду; несколько тем — с бо́льшим спросом; отключённые — мимо', () => {
    expect(offerDemand(offer('', [item('Кукла', 'Labubu')]), topics)).toEqual({ topicId: 'lab', name: 'Лабубу', volume: 2400, trendPct: 35, seasonSoon: false, ourTotal: 0, ourInStock: 0, site: null })
    expect(offerDemand(offer('', [item('Кукла Барби')]), topics)?.topicId).toBe('doll')
  })
  it('непрочитанный пост — по подписи; ничего не нашлось — null', () => {
    expect(offerDemand(offer('Новинка! ЛАБУБУ в наличии'), topics)?.topicId).toBe('lab')
    expect(offerDemand(offer('Машинка на пульте', [item('Машинка')]), topics)).toBeNull()
  })
})

describe('filterByDemand', () => {
  const topics = [
    topic({ topic_id: 'a', match_terms: ['лабубу'], volume_avg3: 2400 }),
    topic({ topic_id: 'b', match_terms: ['кукл'], volume_avg3: 900 }),
    topic({ topic_id: 'c', match_terms: ['пазл'], volume_avg3: null }),
    topic({ topic_id: 'd', match_terms: ['мяч'], volume_avg3: 300 }),
    topic({ topic_id: 'e', match_terms: ['робот'], volume_avg3: 5000 }),
  ]
  const list = [offer('кукла'), offer('машинка'), offer('лабубу'), offer('пазл'), offer('мяч'), offer('робот')]
  it('«Все» — как было', () => {
    expect(filterByDemand(list, topics, 'all')).toEqual(list)
  })
  it('«Высокий спрос» — уровень «высокий», как метка на фото; сверху больший', () => {
    // Темы с цифрами 300, 900, 2400, 5000 — верхняя треть от 2400
    expect(filterByDemand(list, topics, 'high').map(o => o.caption)).toEqual(['робот', 'лабубу'])
  })
  it('«Высокий спрос» — тем с цифрами меньше трёх: высокого нет ни у кого', () => {
    expect(filterByDemand(list, topics.slice(0, 3), 'high')).toEqual([])
  })
  it('«Темы нет» — ни одна тема не нашла', () => {
    expect(filterByDemand(list, topics, 'none').map(o => o.caption)).toEqual(['машинка'])
  })
})

describe('topicDraft', () => {
  it('бренд, иначе два слова названия; не прочитан — null', () => {
    expect(topicDraft(offer('', [item('Кукла с аксессуарами', 'Barbie')]))).toEqual({ name: 'Barbie', keyword: 'barbie' })
    expect(topicDraft(offer('', [item('Конструктор «Город» 500 деталей')]))).toEqual({ name: 'Конструктор Город', keyword: 'конструктор город' })
    expect(topicDraft(offer('Подпись'))).toBeNull()
  })
})

describe('уровень спроса', () => {
  const t = (v: number | null, active = true) => ({ is_active: active, volume_avg3: v })
  it('границы — трети тем с цифрами; без цифр, нули и отключённые не в счёт; меньше трёх — null', () => {
    expect(demandLevelBounds([t(100), t(200), t(300), t(400), t(500), t(600), t(null), t(0), t(99999, false)])).toEqual({ mid: 300, high: 500 })
    expect(demandLevelBounds([t(100), t(200)])).toBeNull()
  })
  it('уровни', () => {
    const b = { mid: 300, high: 500 }
    expect(demandLevel({ volume: 2400 }, b)).toBe('high')
    expect(demandLevel({ volume: 500 }, b)).toBe('high')
    expect(demandLevel({ volume: 300 }, b)).toBe('mid')
    expect(demandLevel({ volume: 120 }, b)).toBe('low')
    expect(demandLevel({ volume: 0 }, b)).toBe('none')
    expect(demandLevel({ volume: null }, b)).toBe('unknown')
    expect(demandLevel(null, b)).toBe('unknown')
    expect(demandLevel({ volume: 50 }, null)).toBe('mid')
  })
})

/*
 * 21.11.2026, владелец: «что-то везде нет данных о спросе». На бою DataForSEO
 * ответил на одну фразу товара из 884 («кукла с коляской», пришла с «Новыми
 * запросами» 20.11), и страница перешла на точный спрос у всех: 917 из 918
 * товаров — «Спрос: нет данных», «Высокий спрос» пуст, хотя темы с цифрами
 * у товаров есть. Непроверенные фразы — уровень по теме.
 */
describe('точный спрос проверен не у всех — остальные по теме', () => {
  const topics = [
    topic({ topic_id: 'labubu', name: 'Лабубу', match_terms: ['лабубу'], volume_avg3: 9000 }),
    topic({ topic_id: 'cars', name: 'Машинки', match_terms: ['машинк'], volume_avg3: 3000 }),
    topic({ topic_id: 'puzzle', name: 'Пазлы', match_terms: ['пазл'], volume_avg3: 100 }),
  ]
  const volumes = { 'кукла с коляской': 140 }
  const o = (caption: string, queries: string[][] | null) => ({ caption, items: null, queries })
  const list = [o('Кукла с коляской', [['кукла с коляской']]), o('Лабубу macaron', [['лабубу macaron купить']]), o('Пазл 1000', null), o('Слайм', [['слайм купить']])]
  const level = (x: (typeof list)[number]) => offerLevel(offerNarrow(x.queries, volumes), offerDemand(x, topics), demandLevelBounds(topics))

  it('метка: проверенная фраза — по ней, непроверенная или нет фраз — по теме, нет темы — «нет данных»', () => {
    // «Кукла с коляской» — 140 поисков в месяц, высокий; до 30.11.2026 одна фраза с цифрой давала «средний»
    expect(list.map(level)).toEqual(['high', 'high', 'low', 'unknown'])
  })
  it('«Высокий спрос» не пуст: по фразе и по теме, фраза — первой', () => {
    expect(filterByDemand(list, topics, 'high', volumes).map(x => x.caption)).toEqual(['Кукла с коляской', 'Лабубу macaron'])
  })
  it('порядок: сначала проверенные фразы, внутри — больший спрос', () => {
    const fr = (phrase: string, volume: number) => ({ phrase: null, volume, phrases: [{ phrase, checked: true, volume }], checked: true })
    const rows = [{ n: null, d: { volume: 9000 } }, { n: fr('а', 140), d: { volume: 3000 } }, { n: fr('б', 900), d: null }, { n: null, d: { volume: 20000 } }]
    const est = (r: (typeof rows)[number]) => offerEstimate({ narrow: r.n, demand: r.d }, { topic: null })
    expect([...rows].sort((a, b) => compareByDemand(est(a), est(b))).map(r => r.n ? `фраза ${r.n.volume}` : `тема ${r.d!.volume}`)).toEqual(['фраза 900', 'фраза 140', 'тема 20000', 'тема 9000'])
  })
})

/*
 * 22.11.2026, владелец: «для товаров ии должен еще делать примерный поиск а
 * не обязательно по названию товара то есть какой либо анализ». ИИ разбирает
 * товар: как такую вещь ищут («игрушечный пылесос») и тема по смыслу.
 */
describe('примерный спрос — разбор ИИ', () => {
  const topics = [
    topic({ topic_id: 'cars', name: 'Машинки', match_terms: ['машинк'], volume_avg3: 9000 }),
    topic({ topic_id: 'kitchen', name: 'Детская кухня', match_terms: ['кухн'], volume_avg3: 3000 }),
    topic({ topic_id: 'puzzle', name: 'Пазлы', match_terms: ['пазл'], volume_avg3: 100 }),
    topic({ topic_id: 'off', name: 'Отключённая', match_terms: ['трюмо'], volume_avg3: 50000, is_active: false }),
  ]
  const g = (query: string | null, topic: string | null = null) => ({ query, topic })
  interface Row { caption: string, items: null, queries: string[][] | null, guess: ({ query: string | null, topic: string | null } | null)[] | null }
  const o = (caption: string, queries: string[][] | null, guess: Row['guess']): Row => ({ caption, items: null, queries, guess })

  it('тема по смыслу — та, что выбрал ИИ; из нескольких — с бо́льшим спросом; отключённая и чужая — мимо', () => {
    expect(offerMeaning([g('игровое кафе', 'kitchen')], topics)?.name).toBe('Детская кухня')
    expect(offerMeaning([g(null, 'puzzle'), g(null, 'cars')], topics)?.name).toBe('Машинки')
    expect(offerMeaning([g(null, 'off'), g(null, 'нет-такой')], topics)).toBeNull()
    expect(offerMeaning([null, g('игрушечный пылесос')], topics)).toBeNull()
    expect(offerMeaning(null, topics)).toBeNull()
  })

  it('по порядку: точная фраза с цифрой, примерный запрос с цифрой, тема, тема по смыслу', () => {
    const volumes = { 'кафе hola с продуктами': 30, 'полицейская машина hola': null }
    const guessVolumes = { 'игровое кафе': 700, 'полицейская машина игрушка': 400, 'детское трюмо': null }
    const bounds = demandBounds(topics)
    const at = (r: Row) => offerEstimate(offerEvidence(r, topics, volumes, guessVolumes), bounds)
    // Точная фраза с цифрой — по ней, хоть примерный и больше
    expect(at(o('Кафе HOLA', [['кафе hola с продуктами']], [g('игровое кафе', 'kitchen')]))).toEqual({ level: 'mid', source: 'narrow', volume: 30 })
    // По названию не ищут — по примерному запросу, а не «спроса нет»
    expect(at(o('Полицейская машина HOLA', [['полицейская машина hola']], [g('полицейская машина игрушка', 'cars')]))).toEqual({ level: 'high', source: 'type', volume: 400 })
    // Примерный без цифр — тема по смыслу
    expect(at(o('Трюмо Kids', null, [g('детское трюмо', 'kitchen')]))).toEqual({ level: 'mid', source: 'meaning', volume: 3000 })
    // Тема по признакам — раньше темы по смыслу
    expect(at(o('Кухня с плитой', null, [g(null, 'puzzle')]))).toMatchObject({ source: 'topic', volume: 3000 })
    // Ничего — «нет данных»
    expect(at(o('Слайм', null, [g(null)]))).toEqual({ level: 'unknown', source: null, volume: 0 })
  })

  it('точные фразы проверены, цифр нет, и ни примерного, ни темы — «спроса нет»', () => {
    const volumes = { 'слайм hola': null }
    const est = offerEstimate(offerEvidence(o('Слайм HOLA', [['слайм hola']], null), topics, volumes, {}), demandBounds(topics))
    expect(est).toEqual({ level: 'none', source: 'narrow', volume: 0 })
  })

  it('без разбора (до миграции 20261122120000) — как прежде, по фразам и темам', () => {
    const volumes = { 'машинка hola купить': 5000 }
    const r = o('Машинка HOLA', [['машинка hola купить']], null)
    const e = offerEvidence(r, topics, volumes, null)
    expect(e.type).toBeNull()
    expect(e.meaning).toBeNull()
    expect(offerEstimate(e, demandBounds(topics))).toEqual({ level: 'high', source: 'narrow', volume: 5000 })
  })

  it('у примерных запросов та же шкала, что у точных фраз: число поисков, соседи её не сдвигают', () => {
    const guessVolumes = { 'игрушечный пылесос': 20, 'игровое кафе': 40, 'детское трюмо': 100, 'коляска для кукол': 2000 }
    const at = (q: string) => offerEstimate(offerEvidence(o('X', null, [g(q)]), topics, { 'а б': 5000 }, guessVolumes), demandBounds(topics)).level
    expect(['коляска для кукол', 'детское трюмо', 'игровое кафе', 'игрушечный пылесос'].map(at)).toEqual(['high', 'high', 'mid', 'low'])
  })

  it('«Темы нет» — ни по признакам, ни по смыслу; «Высокий спрос» — и по разбору, после точных фраз', () => {
    // Точные фразы: 5 000 поисков — высокий, 10 и 20 — низкий
    const volumes = { 'машинка hola купить': 5000, 'а б': 10, 'в г': 20 }
    const guessVolumes = { 'игровое кафе': 9000, 'детское трюмо': 10, 'игрушечный пылесос': 20 }
    const list = [
      o('Кафе', null, [g('игровое кафе', 'kitchen')]),
      o('Трюмо', null, [g('детское трюмо')]),
      o('Машинка HOLA', [['машинка hola купить']], null),
      o('Пылесос', null, null),
    ]
    expect(filterByDemand(list, topics, 'none', volumes, guessVolumes).map(x => x.caption)).toEqual(['Трюмо', 'Пылесос'])
    expect(filterByDemand(list, topics, 'high', volumes, guessVolumes).map(x => x.caption)).toEqual(['Машинка HOLA', 'Кафе'])
  })
})

/*
 * 30.11.2026, владелец: «почему он пишет спрос высокий, когда всё
 * отрицательно» — «Мусоровоз»: по названию не ищут, «игрушечный мусоровоз» —
 * 20 поисков в месяц, тема падает, а метка — «Спрос высокий». Уровень считался
 * третями своих фраз, а на бою у большинства — минимальные для Google 10:
 * граница «высокого» у запросов разбора легла на 20, у точных фраз — на 10.
 * «Короче, нужны только правдивые цифры» — уровень по числу поисков.
 */
describe('уровень по фразе — по числу поисков, а не по соседям', () => {
  const topics = [topic({ topic_id: 'cars', name: 'Машинки', match_terms: ['машинк'], volume_avg3: 5400 })]
  const g = (query: string) => ({ query, topic: 'cars' })
  const o = (caption: string, queries: string[][] | null, guess: { query: string, topic: string }[] | null) => ({ caption, items: null, queries, guess })
  // Как на бою 30.11: у запросов разбора 179 из 315 — по 10 и 32 — по 20; у точных фраз 100 из 115 — по 10
  const rare = (prefix: string, n: number, volume: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${prefix} ${i}`, volume]))
  const guessVolumes = { ...rare('редкий', 179, 10), ...rare('реже', 31, 20), 'игрушечный мусоровоз': 20, 'игровое кафе': 400 }
  const volumes = { ...rare('название', 99, 10), 'кукла hola ветеринар': 10, 'машинка hola купить': 260 }

  it('20 поисков в месяц — не «высокий», хоть остальные запросы и по 10', () => {
    const list = [
      o('Мусоровоз ECO RECYCLE', null, [g('игрушечный мусоровоз')]),
      o('Кафе', null, [g('игровое кафе')]),
      o('Кукла HOLA ветеринар', [['кукла hola ветеринар']], null),
      o('Машинка HOLA', [['машинка hola купить']], null),
    ]
    expect(filterByDemand(list, topics, 'high', volumes, guessVolumes).map(x => x.caption)).toEqual(['Машинка HOLA', 'Кафе'])
  })

  it('метка — по числу поисков: 20 и 10 — «низкий», 260 и 400 — «высокий»', () => {
    const at = (x: ReturnType<typeof o>) => offerEstimate(offerEvidence(x, topics, volumes, guessVolumes), demandBounds(topics))
    expect(at(o('Мусоровоз ECO RECYCLE', null, [g('игрушечный мусоровоз')]))).toEqual({ level: 'low', source: 'type', volume: 20 })
    expect(at(o('Кукла HOLA ветеринар', [['кукла hola ветеринар']], null))).toEqual({ level: 'low', source: 'narrow', volume: 10 })
    expect(at(o('Машинка HOLA', [['машинка hola купить']], null))).toEqual({ level: 'high', source: 'narrow', volume: 260 })
    expect(at(o('Кафе', null, [g('игровое кафе')]))).toEqual({ level: 'high', source: 'type', volume: 400 })
  })
})

describe('offerLevel — уровень без разбора ИИ', () => {
  it('точные фразы проверены без цифр, а у темы цифры есть — по теме (22.11.2026), а не «спроса нет»', () => {
    const n = offerNarrow([['кукла hola ветеринар']], { 'кукла hola ветеринар': null })
    expect(offerLevel(n, { volume: 2400 }, { mid: 300, high: 500 })).toBe('high')
    expect(offerLevel(n, null, { mid: 300, high: 500 })).toBe('none')
  })
})

describe('метка «по теме» (1.12.2026)', () => {
  // Трети тем: 100 · 3 000 · 5 400 — «Машинки» высокий, «Детская кухня» средний
  const topics = [
    topic({ topic_id: 'cars', name: 'Машинки', match_terms: ['машинк'], volume_avg3: 5400 }),
    topic({ topic_id: 'kitchen', name: 'Детская кухня', match_terms: ['кухн'], volume_avg3: 3000 }),
    topic({ topic_id: 'puzzle', name: 'Пазлы', match_terms: ['пазл'], volume_avg3: 100 }),
  ]
  const o = (caption: string, queries: string[][] | null, guess: { query: string | null, topic: string | null }[] | null) => ({ caption, items: null, queries, guess })
  const label = (x: ReturnType<typeof o>, volumes: Record<string, number | null> = {}, guessVolumes: Record<string, number | null> = {}) =>
    demandLevelLabel(offerEstimate(offerEvidence(x, topics, volumes, guessVolumes), demandBounds(topics)))

  it('своих цифр у товара нет — уровень темы, подписан «по теме»', () => {
    // Как мусоровоз владельца, только и у примерного запроса цифры нет: уровень дают «Машинки»
    expect(label(o('Машинка-мусоровоз ECO', [['мусоровоз eco']], [{ query: 'игрушечный мусоровоз', topic: 'cars' }]), { 'мусоровоз eco': null }, { 'игрушечный мусоровоз': null })).toBe('Спрос высокий · по теме')
    // Тема по смыслу (подобрал ИИ) — тоже тема
    expect(label(o('Трюмо Kids', null, [{ query: null, topic: 'kitchen' }]))).toBe('Спрос средний · по теме')
  })

  it('цифра у точной фразы или примерного запроса — метка самого товара, без подписи', () => {
    expect(label(o('Машинка HOLA', [['машинка hola купить']], null), { 'машинка hola купить': 260 })).toBe('Спрос высокий')
    expect(label(o('Мусоровоз ECO', null, [{ query: 'игрушечный мусоровоз', topic: 'cars' }]), {}, { 'игрушечный мусоровоз': 20 })).toBe('Спрос низкий')
  })

  it('«спроса нет» по проверенным фразам и «нет данных» — без подписи; ноль у темы — с подписью', () => {
    expect(label(o('Слайм HOLA', [['слайм hola']], null), { 'слайм hola': null })).toBe('Спроса нет')
    expect(label(o('Слайм', null, null))).toBe('Спрос: нет данных')
    expect(demandLevelLabel({ level: 'none', source: 'topic' })).toBe('Спроса нет · по теме')
  })
})

describe('показы сайта в Google по темам — шаг 5 агента (7.12.2026)', () => {
  const phrases = [
    { phrase: 'кукла лол', impressions: 300 },
    { phrase: 'кукла лол', impressions: 50 }, // тот же запрос на другой странице
    { phrase: 'куклы лол купить', impressions: 40 },
    { phrase: 'лол каспи', impressions: 500 }, // «не использовать»
    { phrase: 'толокар', impressions: 200 },
  ]
  const lol = topic({ topic_id: 'lol', match_terms: ['лол'], volume_avg3: null })
  const toloc = topic({ topic_id: 'tol', match_terms: ['толокар'], volume_avg3: null })
  const off = topic({ topic_id: 'off', match_terms: ['кукл'], is_active: false })

  it('складывает показы запросов темы, «не использовать» и выключенные темы — мимо', () => {
    const site = topicSiteDemand([lol, toloc, off], phrases, new Set(['лол каспи']))
    expect(site.get('lol')).toEqual({ impressions: 390, queries: 2, top: 'кукла лол' })
    expect(site.get('tol')).toEqual({ impressions: 200, queries: 1, top: 'толокар' })
    expect(site.has('off')).toBe(false)
  })

  it('у темы нет цифр DataForSEO — уровень по показам сайта, подпись «по Google»', () => {
    const topics = [
      topic({ topic_id: 'a', match_terms: ['лол'], volume_avg3: null, site: { impressions: 900, queries: 9, top: 'кукла лол' } }),
      topic({ topic_id: 'b', match_terms: ['мяч'], volume_avg3: null, site: { impressions: 100, queries: 3, top: 'мяч' } }),
      topic({ topic_id: 'c', match_terms: ['кубик'], volume_avg3: null, site: { impressions: 10, queries: 1, top: 'кубик' } }),
    ]
    const est = offerEstimate(offerEvidence(offer('Кукла LOL сюрприз', [item('Кукла ЛОЛ')]), topics), demandBounds(topics))
    expect(est).toEqual({ level: 'high', source: 'site', volume: 900 })
    expect(demandLevelLabel(est)).toBe('Спрос высокий · по Google')
  })

  it('цифры DataForSEO есть — уровень по ним, показы сайта не мешают', () => {
    const topics = [topic({ topic_id: 'a', match_terms: ['лол'], volume_avg3: 5000, site: { impressions: 1, queries: 1, top: 'лол' } })]
    expect(offerEstimate(offerEvidence(offer('Кукла ЛОЛ'), topics), demandBounds(topics)).source).toBe('topic')
  })

  it('без цифр у обеих тем товар берёт тему с бо́льшими показами сайта', () => {
    const topics = [
      topic({ topic_id: 'small', name: 'Куклы', match_terms: ['кукл'], volume_avg3: null, site: { impressions: 20, queries: 1, top: 'кукла' } }),
      topic({ topic_id: 'big', name: 'Куклы L.O.L', match_terms: ['лол'], volume_avg3: null, site: { impressions: 800, queries: 5, top: 'кукла лол' } }),
    ]
    expect(offerDemand(offer('Кукла ЛОЛ'), topics)?.topicId).toBe('big')
  })

  it('прежний offerLevel (без показов) — как раньше: нет цифр — нет данных', () => {
    const t = topic({ match_terms: ['лол'], volume_avg3: null, site: { impressions: 900, queries: 9, top: 'кукла лол' } })
    expect(offerLevel(null, offerDemand(offer('Кукла ЛОЛ'), [t]), null)).toBe('unknown')
  })
})
