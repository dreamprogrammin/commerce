import { DESCRIBER_TASKS } from './buyTeam'
import { plural } from './restockOrder'

/**
 * «Совет» агентов (18.12.2026), шаг 1 — доклады. Владелец: агенты
 * собираются каждый день, делятся данными, и видно, как они приходят к
 * выводу. Доклад — факты из таблиц самого агента за период, без ИИ: выдумать
 * тут нечего. Сервер (server/utils/council.ts) собирает сырые цифры, здесь —
 * из них текст и факты. На факты в шаге 2 ссылаются выводы Главного.
 *
 * Ведёт совет Главный (22.12.2026, новый дизайн сцены; до этого — отдельный
 * Ведущий): за столом семеро. В базе его слова как ведущего — `host`, доклад —
 * `main`; на странице это один робот (councilSeatOf в utils/councilStage.ts).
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
  round: number
  turns: number
  queue: { to: Exclude<CouncilSpeaker, 'host'>, question: string }[]
  concluding: boolean
  lastTurnAt: string | null
  /** «Одобрить»: владелец принял план */
  approvedAt: string | null
}

export interface CouncilMessage {
  id: number
  at: string
  speaker: CouncilSpeaker
  kind: 'report' | 'question' | 'answer' | 'conclusion' | 'note'
  body: string
  facts: CouncilFact[]
  addressee: Exclude<CouncilSpeaker, 'host'> | null
  refs: { speaker: Exclude<CouncilSpeaker, 'host'>, label: string }[]
}

export interface CouncilConclusion {
  id: number
  meetingId: number
  createdAt: string
  kind: 'action' | 'postponed' | 'owner'
  text: string
  /** 2–3 слова на стикер; у выводов до 24.12 и слишком длинных — пусто */
  title: string | null
  why: string | null
  refs: { speaker: Exclude<CouncilSpeaker, 'host'>, label: string }[]
  status: 'open' | 'done' | 'rejected'
  decidedAt: string | null
}

export interface CouncilPage {
  installed: boolean
  /** Миграция шага 2 (20261218140000) применена */
  talk: boolean
  /** Миграция плана (20261224120000) применена — «Одобрить» прямо на «Совете» */
  plan: boolean
  meetings: CouncilMeeting[]
  current: { meeting: CouncilMeeting, messages: CouncilMessage[], conclusions: CouncilConclusion[] } | null
  /** Бюджет совета за месяц по Алматы */
  budget: { spentUsd: number, budgetUsd: number }
  /** Сбор по расписанию (шаг 5): installed — миграция 20261221120000; siteUrl — куда стучится расписание */
  schedule: { installed: boolean, siteUrl: string | null }
}

/** Кто за столом — по порядку докладов. about — для модели, job — чем занят, строка на карточке */
export const COUNCIL_SEATS: { id: Exclude<CouncilSpeaker, 'host'>, name: string, team: string, about: string, job: string }[] = [
  { id: 'main', name: 'Главный', team: 'SEO', about: 'что видит Google', job: 'Ведёт совет и смотрит, что видит Google' },
  { id: 'counter', name: 'Счётчик спроса', team: 'SEO', about: 'что ищут', job: 'Считает, что ищут покупатели' },
  { id: 'checker', name: 'Проверяющий', team: 'SEO', about: 'поднялись ли страницы', job: 'Следит, поднялись ли мы в поиске' },
  { id: 'reader', name: 'Читатель', team: 'Закуп', about: 'что предлагают поставщики', job: 'Читает, что предлагают поставщики' },
  { id: 'assessor', name: 'Оценщик', team: 'Закуп', about: 'ищут ли новинки', job: 'Оценивает, ищут ли новинки' },
  { id: 'describer', name: 'Описатель', team: 'Закуп', about: 'что заведено на сайт', job: 'Пишет описания товаров на сайте' },
  { id: 'seller', name: 'Продавец', team: 'Магазин', about: 'заказы, корзины, вопросы', job: 'Следит за заказами и вопросами' },
]

export const COUNCIL_SPEAKER_NAME: Record<CouncilSpeaker, string> = {
  ...Object.fromEntries(COUNCIL_SEATS.map(s => [s.id, s.name])) as Record<Exclude<CouncilSpeaker, 'host'>, string>,
  host: 'Главный',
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
  seller: { orders: number, revenue: number, cancelled: number, carts: number, cartsSum: number, cartTop: { name: string, qty: number }[], wishTop: { name: string, people: number }[], unanswered: number }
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
  const describerFacts: CouncilFact[] = logFacts(raw.log, [...DESCRIBER_TASKS], 'Написал текстов')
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
  if (s.wishTop.length)
    sellerFacts.push({ label: 'Чаще всего добавляли в избранное', value: s.wishTop.map(t => `${t.name} — ${count(t.people, 'человек', 'человека', 'человек')}`).join(', ') })
  if (s.unanswered)
    sellerFacts.push({ label: 'Вопросы покупателей без ответа', value: n(s.unanswered) })
  out.push(report('seller', sellerFacts, 'Заказов, брошенных корзин, избранного и вопросов за период нет.'))

  return out
}

// ---------- шаг 2: Главный ведёт, живые реплики (18.12.2026) ----------

export type CouncilSeatId = Exclude<CouncilSpeaker, 'host'>
export const COUNCIL_SEAT_IDS = COUNCIL_SEATS.map(s => s.id)
/** Кого спрашивает Главный: всех, кроме себя — свой доклад у него и так перед глазами */
export const COUNCIL_ASKABLE: CouncilSeatId[] = COUNCIL_SEAT_IDS.filter(id => id !== 'main')

/** Договорено с владельцем: не больше 3 кругов и 15 реплик, около 120 ₸ на совет, $10 в месяц */
export const COUNCIL_MAX_ROUNDS = 3
export const COUNCIL_MAX_TURNS = 15
export const COUNCIL_MEETING_CAP_USD = 0.26
export const COUNCIL_BUDGET_USD = 10
/** Вопросов Главного за круг */
export const COUNCIL_QUESTIONS_PER_ROUND = 3

export interface CouncilQuestion { to: CouncilSeatId, question: string }
export interface CouncilRef { speaker: CouncilSeatId, label: string }

export interface CouncilState {
  round: number
  turns: number
  queue: CouncilQuestion[]
  concluding: boolean
  costUsd: number
}

export type CouncilTurn
  = | { kind: 'open' }
    | { kind: 'answer', to: CouncilSeatId, question: string }
    | { kind: 'review' }
    | { kind: 'conclude', forced: boolean }

/**
 * Чья реплика следующая. Итог Главный подводит сам, когда спрашивать нечего,
 * после третьего круга, на последней реплике из 15 и когда совет подошёл к
 * своему потолку денег — тогда итог «вынужденный».
 */
export function nextCouncilTurn(s: CouncilState): CouncilTurn {
  const lastTurn = s.turns >= COUNCIL_MAX_TURNS - 1
  const broke = s.costUsd >= COUNCIL_MEETING_CAP_USD * 0.85
  if (s.concluding || lastTurn || broke)
    return { kind: 'conclude', forced: !s.concluding }
  if (s.round === 0)
    return { kind: 'open' }
  if (s.queue.length)
    return { kind: 'answer', to: s.queue[0]!.to, question: s.queue[0]!.question }
  if (s.round >= COUNCIL_MAX_ROUNDS)
    return { kind: 'conclude', forced: false }
  return { kind: 'review' }
}

/** Вопросы Главного → очередь следующего круга; спрашивать нечего — подводим итог */
export function afterHostTalk(s: CouncilState, questions: { to: string, question: string }[]): Pick<CouncilState, 'round' | 'queue' | 'concluding'> {
  const seen = new Set<string>()
  const queue: CouncilQuestion[] = []
  for (const q of questions) {
    const text = String(q.question ?? '').trim().slice(0, 600)
    if (!COUNCIL_ASKABLE.includes(q.to as CouncilSeatId) || !text || seen.has(`${q.to}|${text}`))
      continue
    seen.add(`${q.to}|${text}`)
    queue.push({ to: q.to as CouncilSeatId, question: text })
  }
  const room = COUNCIL_MAX_TURNS - s.turns - 2 // эта реплика и итог
  const fit = queue.slice(0, Math.max(0, Math.min(COUNCIL_QUESTIONS_PER_ROUND, room)))
  if (!fit.length || s.round >= COUNCIL_MAX_ROUNDS)
    return { round: s.round, queue: [], concluding: true }
  return { round: s.round + 1, queue: fit, concluding: false }
}

/** Ключ факта: «кто | подпись» — так на него ссылаются реплики и выводы */
export function councilFactIndex(reports: { speaker: CouncilSpeaker, facts: CouncilFact[] }[]): Map<string, CouncilFact> {
  const index = new Map<string, CouncilFact>()
  for (const r of reports) {
    for (const f of r.facts)
      index.set(`${r.speaker}|${f.label}`, f)
  }
  return index
}

/** Ссылки только на существующие факты: выдуманную модель не протащит */
export function realRefs(refs: { speaker?: string, label?: string }[] | null | undefined, index: Map<string, CouncilFact>, speaker?: CouncilSeatId): CouncilRef[] {
  const out: CouncilRef[] = []
  for (const r of refs ?? []) {
    const who = (speaker ?? r.speaker) as CouncilSeatId
    const label = String(r.label ?? '').trim()
    if (index.has(`${who}|${label}`) && !out.some(o => o.speaker === who && o.label === label))
      out.push({ speaker: who, label })
  }
  return out
}

/** Столько знаков помещается на стикере и в плане на столе */
export const COUNCIL_TITLE_MAX = 24

/** Заголовок стикера: длиннее места — по целым словам, без повисшего «и», «на», «для» в конце */
export function councilTitle(raw: unknown): string | null {
  const text = String(raw ?? '').replace(/\s+/g, ' ').trim().replace(/[.…]+$/, '')
  if (text.length <= COUNCIL_TITLE_MAX)
    return text || null
  const words: string[] = []
  for (const w of text.split(' ')) {
    if ([...words, w].join(' ').length > COUNCIL_TITLE_MAX)
      break
    words.push(w)
  }
  while (words.length && /^(?:.{1,2}|для|под|над|при|без|или|про)$/i.test(words.at(-1)!))
    words.pop()
  return words.join(' ').replace(/[,;:—–-]+$/, '').trim() || null
}

export interface CouncilVerdict {
  actions: { text: string, title: string | null, refs: CouncilRef[] }[]
  postponed: { text: string, why: string }[]
  owner: { text: string, why: string }[]
  /** Выводы без опоры на факты — отброшены */
  dropped: number
}

/** Итог Главного: вывод без ссылки на настоящий факт не проходит */
export function councilVerdict(reply: { conclusions?: { text?: string, title?: string, refs?: { speaker?: string, label?: string }[] }[], postponed?: { topic?: string, why?: string }[], owner?: { topic?: string, question?: string }[] }, index: Map<string, CouncilFact>): CouncilVerdict {
  const clean = (t: unknown, max = 1000) => String(t ?? '').trim().slice(0, max)
  const actions: CouncilVerdict['actions'] = []
  let dropped = 0
  for (const c of reply.conclusions ?? []) {
    const text = clean(c.text)
    const refs = realRefs(c.refs, index)
    if (text && refs.length)
      actions.push({ text, title: councilTitle(c.title), refs })
    else if (text)
      dropped++
  }
  return {
    actions,
    postponed: (reply.postponed ?? []).map(p => ({ text: clean(p.topic), why: clean(p.why) })).filter(p => p.text),
    owner: (reply.owner ?? []).map(p => ({ text: clean(p.topic), why: clean(p.question) })).filter(p => p.text),
    dropped,
  }
}

export function councilSummary(v: CouncilVerdict, forced: boolean): string {
  if (!v.actions.length) {
    const why = v.postponed[0]?.why || 'ни один вывод не опирается на факты докладов'
    return `Перенесено: ${why}`.slice(0, 2000)
  }
  const parts = [`Выводов: ${v.actions.length}`]
  if (v.postponed.length)
    parts.push(`перенесено тем: ${v.postponed.length}`)
  if (v.owner.length)
    parts.push(`вам решить: ${v.owner.length}`)
  if (forced)
    parts.push('итог подведён по лимиту')
  return `${parts.join(', ')}.`
}

// ---------- тексты для модели ----------

const SPEAKER_ENUM = [...COUNCIL_SEAT_IDS]
const ASK_ENUM = [...COUNCIL_ASKABLE]

export const COUNCIL_HOST_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['say', 'questions'],
  properties: {
    say: { type: 'string' },
    questions: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['to', 'question'], properties: { to: { type: 'string', enum: ASK_ENUM }, question: { type: 'string' } } },
    },
  },
} as const

export const COUNCIL_ANSWER_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['say', 'refs'],
  properties: {
    say: { type: 'string' },
    refs: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['label'], properties: { label: { type: 'string' } } } },
  },
} as const

export const COUNCIL_CONCLUDE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['say', 'conclusions', 'postponed', 'owner'],
  properties: {
    say: { type: 'string' },
    conclusions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'text', 'refs'],
        properties: {
          title: { type: 'string' },
          text: { type: 'string' },
          refs: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['speaker', 'label'], properties: { speaker: { type: 'string', enum: SPEAKER_ENUM }, label: { type: 'string' } } } },
        },
      },
    },
    postponed: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['topic', 'why'], properties: { topic: { type: 'string' }, why: { type: 'string' } } } },
    owner: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['topic', 'question'], properties: { topic: { type: 'string' }, question: { type: 'string' } } } },
  },
} as const

const SHOP = 'интернет-магазин детских игрушек «Ухтышка» в Алматы (uhti.kz): сайт, закуп у поставщиков из Telegram, продвижение в Google'

export function councilHostSystem(turn: 'open' | 'review' | 'conclude'): string {
  const base = [
    `Ты — Главный: ведёшь ежедневный совет агентов и сам сидишь за столом. Магазин — ${SHOP}. Владелец смотрит и читает каждую реплику.`,
    `Доклад [main] — твой собственный: ${COUNCIL_SEATS[0]!.about}. Остальные агенты: ${COUNCIL_SEATS.filter(s => s.id !== 'main').map(s => `${s.id} — ${s.name} (${s.about})`).join('; ')}.`,
    'Пиши по-русски, коротко и по делу, без воды и без похвалы агентам. Цифры — только из докладов, ничего не выдумывай.',
    'Цель совета — 1–5 конкретных действий для владельца на сегодня: что докупить, что завести на сайт, какую страницу или текст поправить, на что ответить. Ищи связи между докладами: спрос растёт, а товара нет; товар лежит в корзинах, а не покупают; вопрос без ответа; агент сломался.',
  ]
  if (turn === 'conclude') {
    base.push(
      'Сейчас — итог. conclusions — действия; у каждого refs — факты докладов, на которых он стоит: speaker и label ТОЧНО как в докладе. Действие без опоры на факт не пиши — его не примут.',
      `title — то же действие для стикера: 2–3 слова, не длиннее ${COUNCIL_TITLE_MAX} знаков с пробелами, начинай с глагола, без точки: «Завести конструкторы», «Ответить покупателям».`,
      'postponed — темы, по которым фактов не хватило: topic и why (чего не хватает).',
      'owner — темы, которые уже переносили на прошлом совете (список ниже): второй раз не переноси, отдай владельцу — topic и question.',
      'Выводы, которые владелец отклонил («Не то»), не повторяй. say — одна-две фразы итога вслух.',
    )
  }
  else {
    base.push(
      turn === 'open'
        ? 'Сейчас — открытие: say — одна-две фразы, с чего начнём; questions — до 3 вопросов конкретным агентам по их докладам, там, где факт неясен или связан с фактом другого агента.'
        : 'Сейчас — между кругами: say — что поняли из ответов; questions — до 3 новых вопросов, только если ответ реально изменит вывод. Если всё ясно — questions пустой, перейдём к итогу.',
      'Агент знает только свой доклад: не спрашивай его о чужих данных. Себя не спрашивай: о своих цифрах говори в say.',
    )
  }
  return base.join('\n')
}

export function councilAgentSystem(seat: CouncilSeatId): string {
  const s = COUNCIL_SEATS.find(x => x.id === seat)!
  return [
    `Ты — ${s.name}, агент команды «${s.team}» магазина детских игрушек «Ухтышка» (${s.about}). Ты на ежедневном совете, отвечаешь Главному; владелец читает.`,
    'Отвечай только по своему докладу ниже, 1–3 предложения, по-русски, без воды. Чего в докладе нет — так и скажи: «этого я не знаю», и что нужно, чтобы узнать. Цифры не выдумывай.',
    'refs — подписи фактов из своего доклада, на которые опираешься, точно как в докладе.',
  ].join('\n')
}

/** Доклады — для Главного все, для агента — только его */
export function councilReportsText(reports: { speaker: CouncilSpeaker, body: string, facts: CouncilFact[] }[], only?: CouncilSeatId): string {
  return reports
    .filter(r => r.speaker !== 'host' && (!only || r.speaker === only))
    .map((r) => {
      const head = `[${r.speaker}] ${COUNCIL_SPEAKER_NAME[r.speaker]}`
      if (!r.facts.length)
        return `${head}: ${r.body}`
      return [head, ...r.facts.map(f => `- ${f.label}: ${f.value}${f.hint ? ` (${f.hint})` : ''}`)].join('\n')
    })
    .join('\n\n')
}

/** Разговор на совете — для следующей реплики */
export function councilTalkText(messages: { speaker: CouncilSpeaker, kind: string, body: string, addressee?: CouncilSeatId | null }[]): string {
  return messages
    .filter(m => m.kind !== 'report')
    .map(m => `${COUNCIL_SPEAKER_NAME[m.speaker]}${m.addressee ? ` → ${COUNCIL_SPEAKER_NAME[m.addressee]}` : ''}: ${m.body}`)
    .join('\n')
}

export interface CouncilHistory {
  /** Ответы владельца на прошлые выводы */
  decided: { text: string, status: 'done' | 'rejected' }[]
  /** Темы, перенесённые на прошлом состоявшемся или перенесённом совете */
  postponed: string[]
}

export function councilHistoryText(h: CouncilHistory): string {
  const lines: string[] = []
  const rejected = h.decided.filter(d => d.status === 'rejected')
  const done = h.decided.filter(d => d.status === 'done')
  if (rejected.length)
    lines.push('Владелец отклонил («Не то») — не повторять:', ...rejected.map(d => `- ${d.text}`))
  if (done.length)
    lines.push('Владелец сделал:', ...done.map(d => `- ${d.text}`))
  if (h.postponed.length)
    lines.push('Перенесено на прошлом совете (второй раз — владельцу):', ...h.postponed.map(t => `- ${t}`))
  return lines.length ? lines.join('\n') : 'Прошлых решений владельца ещё нет.'
}

// ---------- Стол с роботами (шаг 3, 21.12.2026) ----------

/**
 * Порядок реплик за столом — он же порядок стенограммы. Главный пишет заметку и
 * все вопросы круга разом, а агенты отвечают по одному — поэтому вопрос ставится
 * прямо перед ответом того, кого спросили: «Главный → Счётчик», «Счётчик»,
 * «Главный → Проверяющий», «Проверяющий». Вопрос, ответа на который ещё нет,
 * идёт последним — только тому, кто пишет сейчас (next); остальные ждут своей
 * очереди. Вопрос, на который ответа уже не будет (итог подведён по лимиту), —
 * перед следующим словом Главного, а у закрытого совета (next — null) — в конце:
 * из стенограммы ничего не пропадает. Доклады за стол не идут — они карточками.
 */
export function councilScenePlan<T extends Pick<CouncilMessage, 'id' | 'speaker' | 'kind' | 'addressee'>>(messages: T[], next: CouncilSpeaker | null): T[] {
  const asked: T[] = []
  const out: T[] = []
  const questionTo = (who: CouncilSpeaker) => {
    const i = asked.findIndex(q => q.addressee === who)
    return i < 0 ? [] : asked.splice(i, 1)
  }
  for (const m of [...messages].sort((a, b) => a.id - b.id)) {
    if (m.kind === 'report')
      continue
    if (m.kind === 'question' && m.addressee)
      asked.push(m)
    else
      out.push(...(m.speaker === 'host' ? asked.splice(0) : questionTo(m.speaker)), m)
  }
  out.push(...(next === null ? asked : questionTo(next)))
  return out
}

/** Сколько держать реплику в облачке, мс: прочитать начало и не заскучать */
export function councilSceneDwell(body: string): number {
  return Math.min(9000, 2500 + body.length * 35)
}

// ---------- Роботы уходят на совет (шаг 4, 21.12.2026) ----------

/** Совет «идёт», если последняя реплика (или начало) не старше этого: ушли со страницы — роботы вернутся */
export const COUNCIL_LIVE_MS = 5 * 60_000

/** Участники совета — их места на «Прокачать ИИ» и «Умном закупе» пустеют */
export const COUNCIL_SEAT_SET: ReadonlySet<string> = new Set(COUNCIL_SEATS.map(s => s.id))

/**
 * Идёт ли совет прямо сейчас — для табличек «На совете». Начатый и брошенный
 * совет висит «идёт» до конца дня, поэтому нужна свежая реплика, начало или
 * реплика, которая пишется сейчас (замок).
 */
export function councilIsLive(m: { status: string, startedAt: string | null, lastTurnAt: string | null, lockUntil: string | null }, now: Date): boolean {
  if (m.status !== 'running')
    return false
  const t = now.getTime()
  if (m.lockUntil && Date.parse(m.lockUntil) > t)
    return true
  const last = Math.max(m.lastTurnAt ? Date.parse(m.lastTurnAt) : 0, m.startedAt ? Date.parse(m.startedAt) : 0)
  return t - last <= COUNCIL_LIVE_MS
}

// ---------- Сбор по расписанию (шаг 5, 21.12.2026) ----------

/**
 * Адрес сайта для расписания: «dev.uhti.kz», «https://dev.uhti.kz/admin» →
 * «https://dev.uhti.kz». Только https и только имя сайта — расписание
 * дописывает путь само, а кнопка в Telegram открывается лишь по https.
 * Пусто — расписание выключено (null). Не адрес — ошибка с причиной.
 */
export function councilSiteUrl(input: string): { ok: true, url: string | null } | { ok: false, error: string } {
  const raw = input.trim()
  if (!raw)
    return { ok: true, url: null }
  let u: URL
  try {
    u = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`)
  }
  catch {
    return { ok: false, error: 'Это не адрес сайта' }
  }
  if (u.protocol !== 'https:')
    return { ok: false, error: 'Нужен адрес с https://' }
  if (!/^[a-z\d-]+(?:\.[a-z\d-]+)+$/i.test(u.hostname) || u.username || u.password)
    return { ok: false, error: 'Это не адрес сайта' }
  return { ok: true, url: `https://${u.host.toLowerCase()}` }
}
