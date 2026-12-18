import { plural } from './restockOrder'

/**
 * «Совет» агентов (18.12.2026), шаг 1 — доклады. Владелец: агенты
 * собираются каждый день, делятся данными, и видно, как они приходят к
 * выводу. Доклад — факты из таблиц самого агента за период, без ИИ: выдумать
 * тут нечего. Сервер (server/utils/council.ts) собирает сырые цифры, здесь —
 * из них текст и факты. На факты в шаге 2 ссылаются выводы Ведущего.
 */

export type CouncilSpeaker = 'main' | 'counter' | 'checker' | 'assessor' | 'describer' | 'reader' | 'seller' | 'host'
export type CouncilStatus = 'gathered' | 'running' | 'paused' | 'done' | 'postponed' | 'cancelled'

export interface CouncilFact {
  label: string
  value: string
  hint?: string
}

export interface CouncilReport {
  speaker: CouncilSpeaker
  body: string
  facts: CouncilFact[]
}

export interface CouncilMeeting {
  id: number
  status: CouncilStatus
  periodFrom: string
  periodTo: string
  gatheredAt: string
  startedAt: string | null
  finishedAt: string | null
  summary: string | null
  costUsd: number
}

export interface CouncilMessage {
  id: number
  at: string
  speaker: CouncilSpeaker
  kind: 'report' | 'question' | 'answer' | 'conclusion' | 'note'
  body: string
  facts: CouncilFact[]
}

export interface CouncilPage {
  installed: boolean
  meetings: CouncilMeeting[]
  current: { meeting: CouncilMeeting, messages: CouncilMessage[] } | null
}

/** Кто за столом — по порядку докладов */
export const COUNCIL_SEATS: { id: Exclude<CouncilSpeaker, 'host'>, name: string, team: string, about: string }[] = [
  { id: 'main', name: 'Главный', team: 'SEO', about: 'что видит Google' },
  { id: 'counter', name: 'Счётчик спроса', team: 'SEO', about: 'что ищут' },
  { id: 'checker', name: 'Проверяющий', team: 'SEO', about: 'поднялись ли страницы' },
  { id: 'reader', name: 'Читатель', team: 'Закуп', about: 'что предлагают поставщики' },
  { id: 'assessor', name: 'Оценщик', team: 'Закуп', about: 'ищут ли новинки' },
  { id: 'describer', name: 'Описатель', team: 'Закуп', about: 'что заведено на сайт' },
  { id: 'seller', name: 'Продавец', team: 'Магазин', about: 'заказы, корзины, вопросы' },
]

export const COUNCIL_SPEAKER_NAME: Record<CouncilSpeaker, string> = {
  ...Object.fromEntries(COUNCIL_SEATS.map(s => [s.id, s.name])) as Record<Exclude<CouncilSpeaker, 'host'>, string>,
  host: 'Ведущий',
}

export const COUNCIL_STATUS_LABEL: Record<CouncilStatus, string> = {
  gathered: 'Собрался, ждёт вас',
  running: 'Идёт',
  paused: 'На паузе',
  done: 'Состоялся',
  postponed: 'Перенесён',
  cancelled: 'Не состоялся',
}

/** Доклады — за сутки, если совета ещё не было; после долгого перерыва — не больше недели */
export const COUNCIL_DEFAULT_HOURS = 24
export const COUNCIL_MAX_DAYS = 7

export function councilPeriod(lastDoneTo: string | null, now = new Date()): { from: string, to: string } {
  const to = now.getTime()
  const floor = to - COUNCIL_MAX_DAYS * 86_400_000
  const last = lastDoneTo ? Date.parse(lastDoneTo) : Number.NaN
  const from = Number.isFinite(last) && last < to ? Math.max(last, floor) : to - COUNCIL_DEFAULT_HOURS * 3_600_000
  return { from: new Date(from).toISOString(), to: new Date(to).toISOString() }
}

/** Журнал агента за период — по задачам */
export interface CouncilLogRow { task: string, status: string, summary: string, at: string }

export interface CouncilRaw {
  log: CouncilLogRow[]
  main: { refreshes: number, phrases: number, newPhrases: number, top: { phrase: string, impressions: number, clicks: number, position: number | null }[] }
  counter: { growing: { name: string, volume: number, trend: number }[], falling: { name: string, volume: number, trend: number }[], seasonSoon: string[], missing: { name: string, volume: number }[] } | null
  checker: { results: Partial<Record<'better' | 'same' | 'worse' | 'no-data', number>>, pending: number, created: number }
  reader: { offers: number, read: number, errors: number, channels: number, waiting: number }
  assessor: { checks: number, phrases: string[] }
  describer: { products: number, words: number }
  seller: { orders: number, revenue: number, cancelled: number, carts: number, cartsSum: number, cartTop: { name: string, qty: number }[], unanswered: number }
}

const n = (v: number) => v.toLocaleString('ru-RU').replace(/\s/g, ' ')
const count = (v: number, one: string, few: string, many: string) => `${n(v)} ${plural(v, one, few, many)}`
const tenge = (v: number) => `${n(Math.round(v))}\u00A0₸`
const pct = (v: number) => `${v > 0 ? '+' : ''}${v}%`

/** Сводка журнала агента: удачные, сбои и последний сбой */
function logFacts(log: CouncilLogRow[], tasks: string[], doneLabel: string): CouncilFact[] {
  const mine = log.filter(r => tasks.includes(r.task))
  const done = mine.filter(r => r.status === 'done').length
  const failed = mine.filter(r => r.status === 'failed')
  const facts: CouncilFact[] = []
  if (done)
    facts.push({ label: doneLabel, value: n(done) })
  if (failed.length) {
    const last = failed.reduce((a, b) => (a.at > b.at ? a : b))
    facts.push({ label: 'Сбои', value: n(failed.length), hint: last.summary.slice(0, 200) })
  }
  return facts
}

function report(speaker: CouncilReport['speaker'], facts: CouncilFact[], quiet: string): CouncilReport {
  if (!facts.length)
    return { speaker, body: quiet, facts }
  const body = facts.map(f => `${f.label}: ${f.value}`).join('; ')
  return { speaker, body: `${body.charAt(0).toUpperCase()}${body.slice(1)}.`, facts }
}

export function councilReports(raw: CouncilRaw): CouncilReport[] {
  const out: CouncilReport[] = []

  // Главный — Search Console
  const m = raw.main
  const mainFacts: CouncilFact[] = []
  if (m.refreshes) {
    mainFacts.push({ label: 'Забрал из Search Console', value: count(m.phrases, 'запрос', 'запроса', 'запросов') })
    mainFacts.push({ label: 'Новых запросов', value: n(m.newPhrases) })
  }
  if (m.top.length) {
    mainFacts.push({
      label: 'Чаще всего показывают по',
      value: m.top.map(t => `«${t.phrase}» — ${n(t.impressions)}`).join(', '),
      hint: 'показов за последнее окно Search Console',
    })
  }
  out.push(report('main', mainFacts, 'Новых данных из Search Console за период нет.'))

  // Счётчик спроса
  const c = raw.counter
  const counterFacts: CouncilFact[] = logFacts(raw.log, ['demand'], 'Пересчитал спрос')
  if (c) {
    if (c.growing.length)
      counterFacts.push({ label: 'Растёт', value: c.growing.map(t => `«${t.name}» ${pct(t.trend)} (${n(t.volume)} в мес.)`).join(', ') })
    if (c.falling.length)
      counterFacts.push({ label: 'Падает', value: c.falling.map(t => `«${t.name}» ${pct(t.trend)} (${n(t.volume)} в мес.)`).join(', ') })
    if (c.seasonSoon.length)
      counterFacts.push({ label: 'Скоро сезон', value: c.seasonSoon.map(s => `«${s}»`).join(', ') })
    if (c.missing.length)
      counterFacts.push({ label: 'Ищут, а у нас нет в наличии', value: c.missing.map(t => `«${t.name}» (${n(t.volume)} в мес.)`).join(', ') })
  }
  out.push(report('counter', counterFacts, c ? 'Спрос за период не менялся.' : 'Цифр спроса пока нет.'))

  // Проверяющий — итоги черновиков Писателя
  const k = raw.checker
  const checkerFacts: CouncilFact[] = logFacts(raw.log, ['result'], 'Проверил страниц')
  const verdicts: [keyof typeof k.results, string][] = [['better', 'поднялись'], ['same', 'без изменений'], ['worse', 'упали'], ['no-data', 'мало данных']]
  const got = verdicts.filter(([v]) => k.results[v])
  if (got.length)
    checkerFacts.push({ label: 'Итоги через 4 недели', value: got.map(([v, t]) => `${t} — ${n(k.results[v]!)}`).join(', ') })
  if (k.created)
    checkerFacts.push({ label: 'Писатель написал черновиков', value: n(k.created) })
  if (k.pending)
    checkerFacts.push({ label: 'Ждут вашего решения', value: count(k.pending, 'черновик', 'черновика', 'черновиков') })
  out.push(report('checker', checkerFacts, 'Итогов и новых черновиков за период нет.'))

  // Читатель — посты поставщиков
  const r = raw.reader
  const readerFacts: CouncilFact[] = []
  if (r.offers)
    readerFacts.push({ label: 'Новых постов поставщиков', value: n(r.offers), hint: `из ${count(r.channels, 'канала', 'каналов', 'каналов')}` })
  if (r.read)
    readerFacts.push({ label: 'Прочитал', value: count(r.read, 'пост', 'поста', 'постов') })
  if (r.errors)
    readerFacts.push({ label: 'Не прочлось', value: n(r.errors) })
  if (r.waiting)
    readerFacts.push({ label: 'Ждут разбора в «Товарах поставщиков»', value: n(r.waiting) })
  readerFacts.push(...logFacts(raw.log, ['buy_collect'], 'Обходов каналов'))
  out.push(report('reader', readerFacts, 'Новых постов поставщиков за период нет.'))

  // Оценщик — спрос на новинки и выдача
  const a = raw.assessor
  const assessorFacts: CouncilFact[] = logFacts(raw.log, ['buy_assess', 'buy_demand', 'buy_serp'], 'Оценок спроса')
  if (a.checks)
    assessorFacts.push({ label: 'Посмотрел выдачу Google', value: count(a.checks, 'запрос', 'запроса', 'запросов'), hint: a.phrases.slice(0, 5).map(p => `«${p}»`).join(', ') })
  out.push(report('assessor', assessorFacts, 'Новинок на оценку за период не было.'))

  // Описатель
  const d = raw.describer
  const describerFacts: CouncilFact[] = logFacts(raw.log, ['buy_describe'], 'Написал текстов')
  if (d.products)
    describerFacts.push({ label: 'Новых товаров на сайте', value: n(d.products) })
  if (d.words)
    describerFacts.push({ label: 'В базу «Как ищут покупатели» добавлено', value: count(d.words, 'слово', 'слова', 'слов') })
  out.push(report('describer', describerFacts, 'Новых текстов и товаров за период нет.'))

  // Продавец — заказы, корзины, вопросы; без имён и телефонов
  const s = raw.seller
  const sellerFacts: CouncilFact[] = []
  if (s.orders)
    sellerFacts.push({ label: 'Заказов', value: n(s.orders), hint: `на ${tenge(s.revenue)}` })
  if (s.cancelled)
    sellerFacts.push({ label: 'Отменено', value: n(s.cancelled) })
  if (s.carts)
    sellerFacts.push({ label: 'Брошенных корзин', value: n(s.carts), hint: `на ${tenge(s.cartsSum)}` })
  if (s.cartTop.length)
    sellerFacts.push({ label: 'Чаще всего лежит в корзинах', value: s.cartTop.map(t => `${t.name} — ${n(t.qty)}\u00A0шт.`).join(', ') })
  if (s.unanswered)
    sellerFacts.push({ label: 'Вопросы покупателей без ответа', value: n(s.unanswered) })
  out.push(report('seller', sellerFacts, 'Заказов, брошенных корзин и вопросов за период нет.'))

  return out
}
