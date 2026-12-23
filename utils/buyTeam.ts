import type { TeamMain, TeamMood, TeamRobot, TeamStep, TeamView } from './aiAgentTeam'
import { AI_BUDGET_OUT } from './aiAgentTeam'
import { narrowLevel, offerNarrow, queryLists } from './offerQueries'
import { plural } from './restockOrder'

/*
 * «Умный закуп», команда роботов (11 декабря 2026). Владелец: «чтобы они
 * реально ходили к умному закупу и делали работу на самом деле там уже есть
 * агент который мерит спрос новинки и пишет описание сео но нужно чтобы также
 * командно делали»; план — docs/HANDOFF.md, 9.12. Ответы владельца 11.12:
 *
 * - трое новых — Читатель, Оценщик, Описатель; Главный один на всех;
 * - DataForSEO — Оценщик запускает «Узнать спрос» сам, не чаще раза в сутки;
 * - бюджет ИИ закупу — отдельный, $10 в месяц (у «Прокачать ИИ» — свои $10);
 * - тексты — черновиком на одобрение, на сайт — только после «Одобрить».
 *
 * Шаг 1 плана — на бою 11.12 (только чтение): за 30 дней 1 772 поста, все
 * прочитаны; сбор — кнопкой, раз в 1–9 дней (2.12 — 499, 11.12 — 480 постов);
 * чтение на Claude Haiku 5.5 ≈ $0,0005 за пост; «Узнать спрос» — 5 раз за
 * месяц, $0,09 за 1 000 фраз, последний — 1.12. Товаров сайта без описания
 * нет (0 из 190 активных) — Описатель пишет тексты новинкам поставщиков с
 * высоким спросом: «Одобрить» открывает «На сайт» с готовым текстом.
 */

export type BuyAgentId = 'reader' | 'assessor' | 'describer'
export type BuyStepId = 'collect' | 'assess' | 'demand' | 'serp' | 'describe'

export const BUY_STEPS: readonly { id: BuyStepId, robot: BuyAgentId, title: string }[] = [
  { id: 'collect', robot: 'reader', title: 'Собрать и прочитать посты' },
  { id: 'assess', robot: 'assessor', title: 'Подобрать запросы новинкам' },
  { id: 'demand', robot: 'assessor', title: 'Узнать спрос в Google' },
  { id: 'serp', robot: 'assessor', title: 'Посмотреть выдачу Google' },
  { id: 'describe', robot: 'describer', title: 'Написать тексты новинкам' },
]

export const BUY_ROBOTS: Record<BuyAgentId, { name: string, whom: string, job: string }> = {
  reader: { name: 'Читатель', whom: 'Читателя', job: 'Собирает посты поставщиков и читает их' },
  assessor: { name: 'Оценщик', whom: 'Оценщика', job: 'Узнаёт, ищут ли новинки' },
  describer: { name: 'Описатель', whom: 'Описателя', job: 'Пишет тексты новинкам со спросом' },
}

/** Бюджет закупа на модель — свой, отдельно от «Прокачать ИИ» (владелец, 11.12.2026) */
export const BUY_BUDGET_USD = 10

/** Задачи закупа в журнале агента (ai_agent_log.task); расход — в своём бюджете */
export const BUY_TASKS = { collect: 'buy_collect', assess: 'buy_assess', demand: 'buy_demand', serp: 'buy_serp', describe: 'buy_describe' } as const satisfies Record<BuyStepId, string>
export const isBuyTask = (task: string) => task.startsWith('buy_')
/**
 * Текст на группу вариантов из формы товара (14.12.2026): пишет Описатель по
 * кнопке владельца, платит бюджет закупа. В дневной лимит робота не входит —
 * это не новинка из очереди, а просьба владельца.
 */
export const BUY_GROUP_TASK = 'buy_group'

/**
 * Не раньше ли `at` (время из базы) начала `since`. Только числами: база отдаёт
 * время в UTC (+00:00), а начало дня по Алматы — в +05:00; строкой запуск
 * с 00:00 до 05:00 по Алматы выходил «вчерашним» до конца дня (стенд, 11.12.2026)
 */
export function isSince(at: string | null | undefined, since: string): boolean {
  return !!at && Date.parse(at) >= Date.parse(since)
}
const TASK_ROBOT: Record<string, BuyAgentId> = { buy_collect: 'reader', buy_assess: 'assessor', buy_demand: 'assessor', buy_serp: 'assessor', buy_describe: 'describer', buy_group: 'describer' }

/**
 * Канал — собрать, если прошлому сбору больше 6 ч. Посты выходят ~50 в день
 * на оба канала: цена — за прочитанные посты, а не за частоту сбора
 */
export const COLLECT_EVERY_MS = 6 * 3_600_000
/** Описателю — не больше 5 текстов в день: Claude Sonnet 5.5 с фото, ≈ 2 цента за текст */
export const DESCRIBE_PER_DAY = 5
/** Сбоев Описателя за день, после которых он ждёт завтра — модель не платится по кругу */
export const DESCRIBE_FAILS_PER_DAY = 3

export interface BuyFacts {
  /** Каналы: всего, пора собрать, последний сбор; null — миграции сбора нет */
  /**
   * due — пора собрать; failing — сбор сбоил за 6 ч: повтор через 6 ч, как
   * после сбора; failNote — причина последнего сбоя (без названия канала)
   */
  channels: { total: number, due: number, failing: number, failNote: string | null, lastAt: string | null } | null
  /** Новые прочитанные товары, ждущие запросов и разбора ИИ; null — миграции нет */
  assess: { queries: number, guess: number | null } | null
  /**
   * DataForSEO: ключ, фраз ждут проверки, проверка идёт, сегодня Оценщик или
   * владелец уже запускали, последний запуск; null — миграции точного спроса нет
   */
  demand: { key: boolean, unchecked: number, pending: boolean, today: boolean, lastAt: string | null } | null
  /**
   * Выдача Google (13.12.2026, utils/serpCheck.ts): ключ DataForSEO; ходовых
   * фраз (от 100 поисков), чью выдачу за 30 дней не смотрели; посмотрено
   * сегодня и можно в день; сбоил ли сегодня. null — миграции выдачи нет
   */
  serp: { key: boolean, due: number, today: number, perDay: number, failing: boolean } | null
  /**
   * Описатель: новинок с высоким спросом без текста, написано сегодня, в день
   * можно, сбоил ли сегодня; pending — его тексты, ждущие владельца (пост ещё «новый»)
   */
  describe: { candidates: number, today: number, perDay: number, failing: boolean, pending: number } | null
  /** Ключи моделей: чтения постов и «Текстов для сайта» */
  key: { read: boolean, write: boolean }
  money: { spentUsd: number, budgetUsd: number, globalOut: boolean }
  /** Идёт прямо сейчас — в любой вкладке (аренды на сервере) */
  busy: { collecting: boolean, assessing: boolean, checking: boolean, describing: boolean }
  /** Сбои сегодня по роботам (журнал агента) */
  failed: Record<BuyAgentId, number>
}

export function buyFailures(log: readonly { task: string, status: string }[]): Record<BuyAgentId, number> {
  const out: Record<BuyAgentId, number> = { reader: 0, assessor: 0, describer: 0 }
  for (const l of log) {
    const robot = TASK_ROBOT[l.task]
    if (robot && l.status === 'failed')
      out[robot]++
  }
  return out
}

export const buyMoneyOut = (m: BuyFacts['money']) => m.spentUsd >= m.budgetUsd || m.globalOut
/** Почему модель не зовут — в заметку шага: свой бюджет закупа или общий на весь сайт */
export const buyMoneyWhy = (m: BuyFacts['money'] | undefined) => m?.globalOut ? 'общий бюджет ИИ кончился' : 'бюджет закупа на месяц кончился'

const n = (v: number) => v.toLocaleString('ru-RU')

/** Есть ли у шага работа и почему — по живым цифрам, без модели */
export function buyWork(f: BuyFacts, id: BuyStepId): { has: boolean, why: string } {
  const money = buyMoneyOut(f.money)
  switch (id) {
    case 'collect': {
      const c = f.channels
      if (!c?.total)
        return { has: false, why: 'каналов поставщиков нет' }
      if (!c.due && c.failing)
        return { has: false, why: `${n(c.failing)} ${plural(c.failing, 'канал не собрался', 'канала не собрались', 'каналов не собрались')} — повтор через 6 ч` }
      if (!c.due)
        return { has: false, why: 'все каналы собраны за 6 ч' }
      if (f.busy.collecting)
        return { has: false, why: 'собирает другая вкладка' }
      if (!f.key.read)
        return { has: false, why: 'нет ключа модели чтения' }
      if (money)
        return { has: false, why: buyMoneyWhy(f.money) }
      return { has: true, why: `${n(c.due)} ${plural(c.due, 'канал ждёт', 'канала ждут', 'каналов ждут')} сбора` }
    }
    case 'assess': {
      const a = f.assess
      const left = a ? Math.max(a.queries, a.guess ?? 0) : 0
      if (!left)
        return { has: false, why: 'все новинки разобраны' }
      if (f.busy.assessing)
        return { has: false, why: 'разбирает другая вкладка' }
      if (money)
        return { has: false, why: buyMoneyWhy(f.money) }
      return { has: true, why: `${n(left)} ${plural(left, 'новинка ждёт', 'новинки ждут', 'новинок ждут')} запросов` }
    }
    case 'demand': {
      const d = f.demand
      if (!d)
        return { has: false, why: 'точного спроса ещё нет в базе' }
      if (d.pending)
        return { has: true, why: 'Google отвечает — забрать цифры' }
      if (!d.key)
        return { has: false, why: 'нет ключа DataForSEO' }
      if (!d.unchecked)
        return { has: false, why: 'все фразы проверены' }
      if (d.today)
        return { has: false, why: `сегодня уже проверяли; ${n(d.unchecked)} ${plural(d.unchecked, 'фраза ждёт', 'фразы ждут', 'фраз ждут')} завтра` }
      return { has: true, why: `${n(d.unchecked)} ${plural(d.unchecked, 'фраза ждёт', 'фразы ждут', 'фраз ждут')} проверки` }
    }
    case 'serp': {
      // Деньги — с баланса DataForSEO ($0,002 за выдачу), не из бюджета модели
      const s = f.serp
      if (!s)
        return { has: false, why: 'выдачи Google ещё нет в базе' }
      if (!s.due)
        return { has: false, why: 'ходовых фраз без свежей выдачи нет' }
      if (!s.key)
        return { has: false, why: 'нет ключа DataForSEO' }
      if (s.today >= s.perDay)
        return { has: false, why: `на сегодня всё: ${n(s.today)} из ${n(s.perDay)}` }
      if (s.failing)
        return { has: false, why: 'DataForSEO сегодня сбоил — завтра' }
      if (f.busy.checking)
        return { has: false, why: 'смотрит другая вкладка' }
      return { has: true, why: `${n(s.due)} ${plural(s.due, 'ходовая фраза ждёт', 'ходовые фразы ждут', 'ходовых фраз ждут')} выдачи Google` }
    }
    case 'describe': {
      const w = f.describe
      if (!w?.candidates)
        return { has: false, why: 'новинок с высоким спросом без текста нет' }
      if (w.today >= w.perDay)
        return { has: false, why: `на сегодня всё: ${n(w.today)} из ${n(w.perDay)}` }
      if (w.failing)
        return { has: false, why: 'модель сегодня сбоила — завтра' }
      if (f.busy.describing)
        return { has: false, why: 'пишет другая вкладка' }
      if (!f.key.write)
        return { has: false, why: 'нет ключа Anthropic' }
      if (money)
        return { has: false, why: buyMoneyWhy(f.money) }
      return { has: true, why: `${n(w.candidates)} ${plural(w.candidates, 'новинка', 'новинки', 'новинок')} с высоким спросом без текста` }
    }
  }
}

/** Текст Описателя для «На одобрение» (server/utils/buyAgent.ts, buyTexts) */
export interface BuyText {
  offerId: string
  /** Номер товара в посте — как в адресе «На сайт» */
  item: number
  name: string
  /** Начало описания без разметки */
  excerpt: string
  /** Фраза спроса и поисков в месяц, по которым Описатель выбрал товар */
  phrase: string | null
  volume: number | null
  writtenAt: string
  photoUrl: string | null
  postUrl: string
  /** Пост: new — ждёт владельца, added — на сайте, skipped — «Не брать» */
  status: 'new' | 'added' | 'skipped'
}

export interface BuyCandidate {
  offerId: string
  /** Номер товара в посте */
  item: number
  /** Лучшая проверенная фраза и поисков в месяц по ней */
  phrase: string
  volume: number
}

/**
 * Кому Описатель пишет текст: товары постов с высоким спросом — лучшая
 * проверенная фраза от 100 поисков в месяц (narrowLevel, как фильтр «Высокий
 * спрос» на «Товарах поставщиков»), от частых к редким. skip — `id:номер`
 * товаров с текстом, уже лежащих у нас или со сбоем сегодня.
 */
export function describeCandidates(rows: readonly { id: string, search_queries: unknown }[], volumes: Record<string, number | null>, skip: ReadonlySet<string> = new Set()): BuyCandidate[] {
  const out: BuyCandidate[] = []
  for (const r of rows) {
    const lists = queryLists(r.search_queries)
    if (!lists)
      continue
    for (let item = 0; item < lists.length; item++) {
      if (skip.has(`${r.id}:${item}`))
        continue
      const narrow = offerNarrow(lists, volumes, item)
      if (narrow?.phrase && narrowLevel(narrow) === 'high')
        out.push({ offerId: r.id, item, phrase: narrow.phrase, volume: narrow.volume })
    }
  }
  return out.sort((a, b) => b.volume - a.volume || a.offerId.localeCompare(b.offerId) || a.item - b.item)
}

// ---------- облака ----------

export type BuyStep = TeamStep<BuyStepId>
export type BuyRobot = TeamRobot<BuyAgentId>
export type BuyView = TeamView<BuyAgentId, BuyStepId>

export function buySteps(): BuyStep[] {
  return BUY_STEPS.map(s => ({ id: s.id, status: 'wait', note: null }))
}

const usd = (v: number) => `$${v.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const when = (iso: string) => new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Almaty' }).format(new Date(iso))
const monthOf = (now: Date) => new Intl.DateTimeFormat('ru-RU', { month: 'long', timeZone: 'Asia/Almaty' }).format(now)
const MODELS_LINK = { to: '/admin/ai', text: 'Открыть «Модели ИИ»' }
const SUPPLIERS_LINK = { to: '/admin/suppliers', text: 'Открыть «Поставщики»' }
const DEMAND_LINK = { to: '/admin/demand', text: 'Открыть «Спрос на рынке»' }
export const BUY_TEXTS_LINK = { to: '/admin/ai-drafts#buy-texts', text: 'Открыть «На одобрение»' }

function bot(id: BuyAgentId, mood: TeamMood, label: string, think: string, next: string, failed: boolean, link?: BuyRobot['link']): BuyRobot {
  return { id, name: BUY_ROBOTS[id].name, job: BUY_ROBOTS[id].job, mood, label, think, next, failed, ...(link ? { link } : {}) }
}
const stepOf = (steps: readonly BuyStep[], id: BuyStepId) => steps.find(s => s.id === id)
/** Звать модель не на что. Бюджет закупа обновится первого числа, общий — когда его пополнит владелец */
function broke(id: BuyAgentId, m: BuyFacts['money'], failed: boolean, link?: BuyRobot['link']): BuyRobot {
  return m.globalOut
    ? bot(id, 'sleep', 'спит', AI_BUDGET_OUT.think, AI_BUDGET_OUT.next, failed, link ?? AI_BUDGET_OUT.link)
    : bot(id, 'sleep', 'спит', 'Бюджет закупа на месяц кончился', 'Проснусь первого числа', failed, link)
}

function reader(f: BuyFacts, steps: readonly BuyStep[]): BuyRobot {
  const c = f.channels
  const failed = f.failed.reader > 0
  const run = stepOf(steps, 'collect')
  if (!c)
    return bot('reader', 'sleep', 'спит', 'Сбора постов ещё нет на этой базе', 'Проснусь после миграции', failed)
  if (run?.status === 'run' || f.busy.collecting)
    return bot('reader', 'read', 'читает посты', run?.status === 'run' && run.note ? `Собираю и читаю: ${run.note}` : 'Собираю новые посты поставщиков и читаю фото', 'Потом — Оценщику: подобрать новинкам запросы', failed)
  if (!c.total)
    return bot('reader', 'wait', 'ждёт каналы', 'Каналов поставщиков нет — читать нечего', 'Добавьте канал у поставщика: «⋯» → «Редактировать»', failed, SUPPLIERS_LINK)
  if (!f.key.read)
    return bot('reader', 'wait', 'ждёт ключ', 'Нечем читать фото постов — нет ключа модели', 'Ключ — на странице «Модели ИИ»', failed, MODELS_LINK)
  if (c.due && buyMoneyOut(f.money))
    return broke('reader', f.money, failed)
  if (!c.due && c.failing) {
    const what = `${n(c.failing)} ${plural(c.failing, 'канал не собрался', 'канала не собрались', 'каналов не собрались')}`
    return bot('reader', 'wait', 'ждёт канал', c.failNote ? `${what}: ${c.failNote}` : what, 'Попробую снова через 6 ч после сбоя', failed, SUPPLIERS_LINK)
  }
  if (c.due)
    return bot('reader', 'ready', 'ждёт очереди', `${n(c.due)} ${plural(c.due, 'канал ждёт', 'канала ждут', 'каналов ждут')} сбора`, 'Соберу и прочитаю, когда Главный разбудит', failed)
  return bot('reader', 'sleep', 'спит', c.lastAt ? `Всё собрано — последний сбор ${when(c.lastAt)}` : 'Всё собрано', 'Соберу снова через 6 ч после прошлого сбора', failed)
}

function assessor(f: BuyFacts, steps: readonly BuyStep[]): BuyRobot {
  const failed = f.failed.assessor > 0
  const a = f.assess
  const d = f.demand
  const s = f.serp
  const assessing = stepOf(steps, 'assess')
  const asking = stepOf(steps, 'demand')
  const looking = stepOf(steps, 'serp')
  if (!a && !d)
    return bot('assessor', 'sleep', 'спит', 'Оценки новинок ещё нет на этой базе', 'Проснусь после миграции', failed)
  if (assessing?.status === 'run' || f.busy.assessing)
    return bot('assessor', 'weigh', 'взвешивает', 'Подбираю новинкам запросы покупателей: как такую вещь ищут', 'Потом — спрошу Google, сколько их ищут', failed)
  if (asking?.status === 'run')
    return bot('assessor', 'weigh', 'спрашивает Google', asking.note ? `Спрашиваю Google: ${asking.note}` : 'Спрашиваю Google, сколько ищут новинки', 'Потом — посмотрю, что Google показывает по ходовым', failed)
  if (looking?.status === 'run' || f.busy.checking)
    return bot('assessor', 'weigh', 'смотрит Google', looking?.status === 'run' && looking.note ? `Смотрю выдачу Google: ${looking.note}` : 'Смотрю, что Google показывает по ходовым фразам: магазины или статьи', 'Потом — Описателю: тексты по живой выдаче', failed)
  const left = a ? Math.max(a.queries, a.guess ?? 0) : 0
  if (left && buyMoneyOut(f.money))
    return broke('assessor', f.money, failed)
  if (left)
    return bot('assessor', 'ready', 'ждёт очереди', `${n(left)} ${plural(left, 'новинка ждёт', 'новинки ждут', 'новинок ждут')} запросов`, 'Подберу, когда Главный разбудит', failed)
  if (d?.pending)
    return bot('assessor', 'ready', 'ждёт Google', 'Google считает, сколько ищут новинки', 'Заберу цифры при следующем обходе', failed)
  if (d?.unchecked && !d.key)
    return bot('assessor', 'wait', 'ждёт ключ', `${n(d.unchecked)} ${plural(d.unchecked, 'фраза ждёт', 'фразы ждут', 'фраз ждут')} проверки — нет ключа DataForSEO`, 'Ключ — на странице «Спрос на рынке»', failed, DEMAND_LINK)
  if (d?.unchecked && !d.today)
    return bot('assessor', 'ready', 'ждёт очереди', `${n(d.unchecked)} ${plural(d.unchecked, 'фраза ждёт', 'фразы ждут', 'фраз ждут')} проверки в Google`, 'Спрошу Google — раз в день, $0,09 до 1 000 фраз', failed)
  const seeing = buyWork(f, 'serp')
  if (seeing.has)
    return bot('assessor', 'ready', 'ждёт очереди', seeing.why, 'Посмотрю — до 10 фраз в день, $0,002 за фразу', failed)
  if (d?.unchecked)
    return bot('assessor', 'sleep', 'спит', 'Сегодня Google уже спрашивали', `Завтра — ${n(d.unchecked)} ${plural(d.unchecked, 'фраза', 'фразы', 'фраз')}`, failed)
  if (s?.due && s.key && s.today >= s.perDay)
    return bot('assessor', 'sleep', 'спит', `Выдачу Google сегодня смотрел: ${n(s.today)} из ${n(s.perDay)}`, `Завтра — ещё до ${n(s.perDay)} фраз`, failed)
  return bot('assessor', 'sleep', 'спит', 'Все новинки оценены', 'Новые посты Читателя — оценю', failed)
}

function describer(f: BuyFacts, steps: readonly BuyStep[]): BuyRobot {
  const failed = f.failed.describer > 0
  const w = f.describe
  const run = stepOf(steps, 'describe')
  if (!w)
    return bot('describer', 'sleep', 'спит', 'Спроса новинок ещё нет на этой базе', 'Проснусь после миграции', failed)
  const link = w.pending ? BUY_TEXTS_LINK : undefined
  const waiting = w.pending ? `Ждут вас: ${n(w.pending)} ${plural(w.pending, 'текст', 'текста', 'текстов')}` : null
  if (run?.status === 'run' || f.busy.describing)
    return bot('describer', 'write', 'пишет', 'Пишу текст новинке с высоким спросом: название, описание, раздел', 'Потом — вам на одобрение', failed, link)
  if (!w.candidates)
    return bot('describer', waiting ? 'wait' : 'sleep', waiting ? 'ждёт вас' : 'спит', waiting ?? 'Новинок с высоким спросом без текста нет', 'Оценщик найдёт ходовые — напишу', failed, link)
  if (!f.key.write)
    return bot('describer', 'wait', 'ждёт ключ', 'Пишет только Claude — нет ключа Anthropic', 'Ключ — на странице «Модели ИИ»', failed, MODELS_LINK)
  if (buyMoneyOut(f.money))
    return broke('describer', f.money, failed, link)
  if (w.failing)
    return bot('describer', 'sleep', 'спит', 'Модель сегодня сбоила — не плачу за повтор', 'Попробую завтра', failed, link)
  if (w.today >= w.perDay)
    return bot('describer', waiting ? 'wait' : 'sleep', waiting ? 'ждёт вас' : 'спит', waiting ?? `На сегодня всё: ${n(w.today)} из ${n(w.perDay)}`, `Завтра — ещё до ${n(w.perDay)}`, failed, link)
  return bot('describer', 'ready', 'ждёт очереди', `${n(w.candidates)} ${plural(w.candidates, 'новинка', 'новинки', 'новинок')} с высоким спросом без текста`, waiting ? `${waiting}; напишу ещё, когда Главный разбудит` : 'Напишу, когда Главный разбудит — до 5 в день', failed, link)
}

function main(f: BuyFacts, steps: readonly BuyStep[], now: Date): TeamMain<BuyAgentId, BuyStepId> {
  const plan = BUY_STEPS.map(s => ({ ...(stepOf(steps, s.id) ?? { id: s.id, status: 'wait' as const, note: null }), title: s.title, robot: s.robot }))
  const running = plan.find(p => p.status === 'run')
  const upcoming = (after: number) => {
    for (const p of plan.slice(after)) {
      if (p.status !== 'wait')
        continue
      const w = buyWork(f, p.id)
      if (w.has)
        return `${BUY_ROBOTS[p.robot].name}: ${w.why}`
    }
    return null
  }
  const failed = plan.some(p => p.status === 'fail')
  const money = `Бюджет закупа за ${monthOf(now)}: ${usd(f.money.spentUsd)} из ${usd(f.money.budgetUsd)}`
  const base = (mood: TeamMood, label: string, think: string, next: string, target: BuyAgentId | null = null): TeamMain<BuyAgentId, BuyStepId> =>
    ({ id: 'main', name: 'Главный', job: 'Будит команду закупа', mood, label, think, next, failed, target, plan, money })
  if (running) {
    const who = BUY_ROBOTS[running.robot]
    const then = upcoming(plan.indexOf(running) + 1)
    return base('wake', `будит ${who.whom}`, `Бужу ${who.whom}${running.note ? `: ${running.note}` : ''}`, then ? `Потом — ${then}` : 'Потом — закупу спать', running.robot)
  }
  if (plan.every(p => p.status === 'wait')) {
    const first = upcoming(0)
    return base('ready', 'смотрит план', 'Смотрю, у кого в закупе есть работа', first ? `Сначала — ${first}` : 'Работы в закупе нет — всем спать')
  }
  if (plan.some(p => p.status === 'wait')) {
    const then = upcoming(0)
    return base('ready', 'обходит закуп', 'Смотрю, у кого в закупе есть работа', then ? `Потом — ${then}` : 'Потом — закупу спать')
  }
  return base('ready', 'план выполнен', 'Закуп обойдён', 'Обойду снова, когда откроете админку')
}

export function buyView(f: BuyFacts, steps: readonly BuyStep[], now = new Date()): BuyView {
  return { main: main(f, steps, now), agents: [reader(f, steps), assessor(f, steps), describer(f, steps)] }
}
