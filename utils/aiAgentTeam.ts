import type { AgentNextPage, AgentTeamPulse } from './aiAgentDrafts'
import { plural } from './restockOrder'

/*
 * «Прокачать ИИ», команда агентов (7 декабря 2026). Владелец: «я там сделал
 * робота он типа главный агент оркестратор и должен пинать других агентов …
 * другим агентам тоже должен быть аватар робота … анимации их работ в
 * действительности и над ними облака о чём они думают и что планируют
 * делать»; на план — «начинай».
 *
 * Главный, пока открыта страница, по очереди будит тех, у кого есть работа:
 * налив → чистка → спрос → итоги → черновики. Здесь — кто чем занят, о чём
 * думает и что сделает дальше: только по живым цифрам, без модели.
 *
 * 8.12.2026 владелец: роботы бегают по всей админке, «но при этом работа должна
 * в действительности идти». Обход живёт в самой админке, с любой её страницы.
 * Там точных цифр «Прокачать ИИ» нет (они тяжёлые — все запросы покупателей):
 * обход видит лёгкую сводку, и пара чисел в ней неизвестна — null.
 */

export type TeamAgentId = 'cleaner' | 'counter' | 'checker' | 'writer'
export type TeamRobotId = 'main' | TeamAgentId
export type TeamStepId = 'pour' | 'clean' | 'demand' | 'results' | 'drafts'
/** wait — ещё не дошёл; run — идёт; done — сделано; skip — работы не было; fail — не вышло */
export type TeamStepStatus = 'wait' | 'run' | 'done' | 'skip' | 'fail'
/** read, weigh, write — роботы «Умного закупа» (utils/buyTeam.ts, 11.12.2026): газета, весы, перо */
export type TeamMood = 'drink' | 'wake' | 'clean' | 'count' | 'check' | 'type' | 'read' | 'weigh' | 'write' | 'sleep' | 'happy' | 'wait' | 'ready'
  /** За столом «Совета» (21.12.2026): говорит, слушает говорящего, совет перенесён */
  | 'talk' | 'listen' | 'sad'

export const TEAM_STEPS: readonly { id: TeamStepId, robot: TeamRobotId, title: string }[] = [
  { id: 'pour', robot: 'main', title: 'Налить свежее из Google' },
  { id: 'clean', robot: 'cleaner', title: 'Почистить новые запросы' },
  { id: 'demand', robot: 'counter', title: 'Пересчитать спрос' },
  { id: 'results', robot: 'checker', title: 'Проверить итоги' },
  { id: 'drafts', robot: 'writer', title: 'Написать черновики' },
]

export const TEAM_ROBOTS: Record<TeamRobotId, { name: string, whom: string, job: string }> = {
  main: { name: 'Главный', whom: 'Главного', job: 'Пьёт данные из Google и будит остальных' },
  cleaner: { name: 'Чистильщик', whom: 'Чистильщика', job: 'Убирает мусор из запросов' },
  counter: { name: 'Счётчик спроса', whom: 'Счётчика спроса', job: 'Считает, что ищут чаще' },
  checker: { name: 'Проверяющий', whom: 'Проверяющего', job: 'Смотрит, поднялась ли страница' },
  writer: { name: 'Писатель', whom: 'Писателя', job: 'Пишет черновики текстов' },
}

/** Задача журнала агента → робот: сбой сегодня зажигает его лампу */
const TASK_ROBOT: Record<string, TeamAgentId> = { cleanup: 'cleaner', demand: 'counter', result: 'checker', draft: 'writer' }

/** «Радуется» — неделю после итога «поднял страницу» */
export const TEAM_HAPPY_DAYS = 7

export interface TeamFacts {
  /** Search Console: ключ, пора ли наливать, когда налито */
  gsc: { key: boolean, stale: boolean, at: string | null }
  merchantStale: boolean
  /**
   * Чистка: запросов последнего налива, непроверенных, спрятано всего; null — миграции нет.
   * left null — сколько, неизвестно (лёгкая сводка), но после налива ещё не чистили
   */
  cleanup: { total: number, left: number | null, hidden: number } | null
  /** Спрос товаров: пора пересчитать (раз в день), товаров, с цифрой; null — миграции нет */
  demand: { due: boolean, products: number, withVolume: number } | null
  /** Итоги: пора проверить, ждут 4 недели, ближайший день, ключ Search Console, последний «поднял»; null — миграции нет */
  results: { due: number, waiting: number, nextDay: string | null, key: boolean, lastBetter: { name: string, at: string } | null } | null
  /** Черновики; null — миграции нет. queue null — длина очереди неизвестна (лёгкая сводка): решит сервер. globalOut — кончился общий бюджет ИИ */
  writer: { key: boolean, spentUsd: number, budgetUsd: number, globalOut: boolean, today: number, perDay: number, pending: number, queue: number | null, next: AgentNextPage | null, failing: boolean } | null
  /** Что лежит на складе — облако Главного */
  know: { phrases: number, shopping: number | null, rules: number, examples: number }
  /** Сбои сегодня по роботам (журнал агента) */
  failed: Record<TeamAgentId, number>
  /**
   * Что идёт прямо сейчас: в этой вкладке; налив, чистка и черновик — и в
   * любой другой (аренды на сервере, черновик с 6.12, налив и чистка с 8.12.2026)
   */
  busy: { pouring: boolean, cleaning: boolean, counting: boolean, checking: boolean, writing: boolean }
}

/**
 * Лёгкая сводка для обхода со всей админки (8.12.2026): без запросов
 * покупателей и без очереди Писателя — только счётчики и время. Чего в ней
 * нет, обход узнаёт делом: чистит после налива, а пустую очередь называет сервер.
 */
export interface TeamLight {
  gsc: TeamFacts['gsc']
  merchantStale: boolean
  /** left: 0 — чистить нечего, null — налив был позже чистки */
  cleanup: { total: number, left: 0 | null, hidden: number } | null
  demand: { products: number, withVolume: number } | null
  results: { waiting: number, nextDay: string | null, key: boolean, lastBetter: { name: string, at: string } | null } | null
  writer: { key: boolean, spentUsd: number, budgetUsd: number, globalOut: boolean, perDay: number } | null
  know: TeamFacts['know']
  pulse: AgentTeamPulse | null
}

/**
 * Чем кончился налив (8.12.2026): done — налито; fail — нет, причина в
 * уведомлении; busy — налив уже идёт (другая вкладка или начат до
 * перезагрузки); fresh — пока страница была открыта, налила другая вкладка
 */
export type TeamPour = 'done' | 'fail' | 'busy' | 'fresh'

/** Search Console и Merchant наливаются разом — общий итог шага; null — этот не наливали */
export function teamPourOf(parts: readonly (TeamPour | null)[]): TeamPour {
  for (const p of ['fail', 'done', 'busy'] as const) {
    if (parts.includes(p))
      return p
  }
  return 'fresh'
}

/** S и R — шаги и роботы команды: у «Умного закупа» свои (utils/buyTeam.ts) */
export interface TeamStep<S extends string = TeamStepId> {
  id: S
  status: TeamStepStatus
  /** Почему шаг идёт или пропущен, что вышло */
  note: string | null
}

export interface TeamRobot<R extends string = TeamRobotId> {
  id: R
  name: string
  job: string
  mood: TeamMood
  /** Подпись под роботом */
  label: string
  /** Облако: о чём думает сейчас */
  think: string
  /** Облако: что сделает дальше */
  next: string
  /** Сбой сегодня — красная лампа */
  failed: boolean
  /** Куда сходить владельцу: ждёт одобрения, нет ключа, итоги */
  link?: { to: string, text: string }
}

export interface TeamPlanLine<S extends string = TeamStepId, R extends string = TeamRobotId> extends TeamStep<S> {
  title: string
  robot: R
}

export interface TeamMain<A extends string = TeamAgentId, S extends string = TeamStepId> extends TeamRobot {
  /** Кого будит сейчас — на него смотрит, к нему бежит искра */
  target: A | null
  /** План на сегодня — шаги обхода с отметками */
  plan: TeamPlanLine<S, A | 'main'>[]
  money: string | null
}

export interface TeamView<A extends string = TeamRobotId, S extends string = TeamStepId> {
  main: TeamMain<A, S>
  /** В порядке обхода */
  agents: TeamRobot<A>[]
}

const DAY = 86_400_000
const n = (v: number) => v.toLocaleString('ru-RU')
const usd = (v: number) => `$${v.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const dayMonth = (ymd: string) => new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${ymd}T00:00:00Z`))
const when = (iso: string) => new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Almaty' }).format(new Date(iso))
const monthOf = (now: Date) => new Intl.DateTimeFormat('ru-RU', { month: 'long', timeZone: 'Asia/Almaty' }).format(now)
/** Первое число следующего месяца по Алматы: «1 января» */
function nextMonthFirst(now: Date): string {
  const [y, m] = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Almaty' }).format(now).split('-').map(Number)
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(y!, m!, 1)))
}
const newPhrases = (v: number) => `${n(v)} ${plural(v, 'новый запрос', 'новых запроса', 'новых запросов')}`
const ofTexts = (v: number) => `${n(v)} ${plural(v, 'текста', 'текстов', 'текстов')}`
const drafts = (v: number) => `${n(v)} ${plural(v, 'черновик', 'черновика', 'черновиков')}`
const writerOut = (w: NonNullable<TeamFacts['writer']>) => w.globalOut || w.spentUsd >= w.budgetUsd

export function teamSteps(): TeamStep[] {
  return TEAM_STEPS.map(s => ({ id: s.id, status: 'wait', note: null }))
}

export function teamFailures(log: readonly { task: string, status: string }[]): Record<TeamAgentId, number> {
  const out: Record<TeamAgentId, number> = { cleaner: 0, counter: 0, checker: 0, writer: 0 }
  for (const l of log) {
    const robot = TASK_ROBOT[l.task]
    if (robot && l.status === 'failed')
      out[robot]++
  }
  return out
}

/** Есть ли у шага работа сейчас и почему — Главный будит только таких; why — в план и в облако */
export function teamWork(f: TeamFacts, id: TeamStepId): { has: boolean, why: string } {
  switch (id) {
    case 'pour': {
      const what = [f.gsc.stale && 'Search Console', f.merchantStale && 'Merchant Center'].filter(Boolean).join(' и ')
      if (what)
        return { has: true, why: what }
      if (!f.gsc.key)
        return { has: false, why: 'нет ключа Search Console' }
      return { has: false, why: f.gsc.at ? `свежее — налито ${when(f.gsc.at)}` : 'свежее' }
    }
    case 'clean': {
      const c = f.cleanup
      if (!c)
        return { has: false, why: 'нужна миграция' }
      if (c.left === null)
        return { has: true, why: 'новые запросы после налива' }
      return c.left > 0 ? { has: true, why: newPhrases(c.left) } : { has: false, why: 'нечего — все запросы проверены' }
    }
    case 'demand': {
      if (!f.demand)
        return { has: false, why: 'нужна миграция' }
      return f.demand.due ? { has: true, why: 'сегодня ещё не считал' } : { has: false, why: 'сегодня уже посчитан' }
    }
    case 'results': {
      const r = f.results
      if (!r)
        return { has: false, why: 'нужна миграция' }
      if (r.due > 0)
        return r.key ? { has: true, why: `у ${ofTexts(r.due)} прошло 4 недели` } : { has: false, why: 'нет ключа Search Console' }
      return { has: false, why: r.nextDay ? `ближайший итог ${dayMonth(r.nextDay)}` : 'проверять нечего' }
    }
    case 'drafts': {
      const w = f.writer
      if (!w)
        return { has: false, why: 'нужна миграция' }
      if (!w.key)
        return { has: false, why: 'нет ключа ИИ' }
      if (writerOut(w))
        return { has: false, why: w.globalOut ? 'общий бюджет ИИ кончился' : 'бюджет на месяц кончился' }
      if (w.failing)
        return { has: false, why: 'модель сегодня сбоила' }
      if (w.today >= w.perDay)
        return { has: false, why: `на сегодня всё: ${w.today} из ${w.perDay}` }
      if (w.queue !== null && w.queue <= 0)
        return { has: false, why: 'очередь пуста' }
      return { has: true, why: `сегодня ещё ${w.perDay - w.today} из ${w.perDay}` }
    }
  }
}

const DRAFTS_LINK = { to: '/admin/ai-drafts', text: 'Открыть «На одобрение»' }
const MODELS_LINK = { to: '/admin/ai', text: 'Открыть «Модели ИИ»' }
/** Общий бюджет ИИ (23.12.2026) — один на все сервисы сайта: задаёт и пополняет его владелец */
export const AI_BUDGET_OUT = { think: 'Общий бюджет ИИ кончился', next: 'Проснусь, когда бюджет пополнится', link: { to: '/admin/services', text: 'Открыть «Платные сервисы»' } }

function robot(id: TeamRobotId, mood: TeamMood, label: string, think: string, next: string, failed: boolean, link?: TeamRobot['link']): TeamRobot {
  return { id, name: TEAM_ROBOTS[id].name, job: TEAM_ROBOTS[id].job, mood, label, think, next, failed, ...(link ? { link } : {}) }
}

function cleaner(f: TeamFacts, now: Date): TeamRobot {
  const c = f.cleanup
  const failed = f.failed.cleaner > 0
  if (!c)
    return robot('cleaner', 'sleep', 'спит', 'Чистки ещё нет на этой базе', 'Проснусь после миграции', failed)
  if (f.busy.cleaning)
    return robot('cleaner', 'clean', 'метёт', c.left ? `Разбираю ${newPhrases(c.left)}: мусор и чужие магазины — в «Не использовать»` : 'Разбираю новые запросы: мусор и чужие магазины — в «Не использовать»', 'Потом — спать до следующего налива', failed)
  // Правила проходят и без ключа; что осталось — разбирает только модель
  // left null — сколько, неизвестно (лёгкая сводка с другой страницы админки), но после налива ещё не чистили
  const unchecked = c.left === null ? 'После налива есть непроверенные запросы' : `Непроверенных запросов: ${n(c.left)}`
  if ((c.left === null || c.left > 0) && f.writer && !f.writer.key)
    return robot('cleaner', 'sleep', 'спит', `${unchecked} — без ключа ИИ их не разобрать`, 'Проснусь, когда появится ключ на «Модели ИИ»', failed, MODELS_LINK)
  if ((c.left === null || c.left > 0) && f.writer?.globalOut)
    return robot('cleaner', 'sleep', 'спит', `${unchecked}. ${AI_BUDGET_OUT.think} — разобрать нечем`, AI_BUDGET_OUT.next, failed, AI_BUDGET_OUT.link)
  if ((c.left === null || c.left > 0) && f.writer && writerOut(f.writer))
    return robot('cleaner', 'sleep', 'спит', `${unchecked}. Деньги на ${monthOf(now)} кончились — разобрать нечем`, `Проснусь ${nextMonthFirst(now)}`, failed)
  if (c.left === null || c.left > 0)
    return robot('cleaner', 'ready', 'ждёт очереди', unchecked, 'Почищу, когда Главный разбудит', failed)
  return robot('cleaner', 'sleep', 'спит', c.total ? `Проверены все запросы: ${n(c.total)}, в «Не использовать» убрал ${n(c.hidden)}` : 'Запросов ещё нет — жду налива', 'Проснусь, когда Главный нальёт новые запросы', failed)
}

function counter(f: TeamFacts): TeamRobot {
  const d = f.demand
  const failed = f.failed.counter > 0
  if (!d)
    return robot('counter', 'sleep', 'спит', 'Спроса товаров ещё нет на этой базе', 'Проснусь после миграции', failed)
  if (f.busy.counting)
    return robot('counter', 'count', 'считает', 'Пересчитываю спрос товаров по цифрам «Спроса»', 'Потом Писатель возьмёт первыми страницы, которые ищут чаще', failed)
  if (d.due)
    return robot('counter', 'ready', 'ждёт очереди', 'Сегодня спрос ещё не пересчитан', 'Посчитаю, когда Главный разбудит', failed)
  return robot('counter', 'sleep', 'спит', d.withVolume ? `У ${n(d.withVolume)} из ${n(d.products)} товаров есть цифра спроса` : 'Цифр спроса нет — Писатель смотрит на показы в Google', 'Пересчитаю завтра', failed)
}

function checker(f: TeamFacts, now: Date): TeamRobot {
  const r = f.results
  const failed = f.failed.checker > 0
  if (!r)
    return robot('checker', 'sleep', 'спит', 'Проверки итогов ещё нет на этой базе', 'Проснусь после миграции', failed)
  const later = r.nextDay ? `Следующий итог — ${dayMonth(r.nextDay)}` : 'Проверю через 4 недели после одобрения'
  if (f.busy.checking)
    return robot('checker', 'check', 'проверяет', `Сравниваю место в Google до и после у ${ofTexts(r.due)}`, 'Сработавшие — Писателю в образцы', failed)
  if (!r.key && (r.due > 0 || r.waiting > 0))
    return robot('checker', 'sleep', 'спит', 'Нет ключа Search Console — проверять нечем', 'Проснусь, когда появится ключ', failed)
  if (r.due > 0)
    return robot('checker', 'ready', 'ждёт очереди', `У ${ofTexts(r.due)} прошло 4 недели`, 'Проверю, когда Главный разбудит', failed)
  if (r.lastBetter && now.getTime() - Date.parse(r.lastBetter.at) < TEAM_HAPPY_DAYS * DAY)
    return robot('checker', 'happy', 'радуется', `Ура! Страница «${r.lastBetter.name}» поднялась в Google — текст в образцы`, later, failed, { to: '/admin/ai-drafts', text: 'Итоги — на «На одобрение»' })
  return robot('checker', 'sleep', 'спит', r.waiting ? `На сайте ${n(r.waiting)} ${plural(r.waiting, 'текст', 'текста', 'текстов')} — жду 4 недели` : 'Проверять нечего — жду одобренных текстов', later, failed)
}

function writer(f: TeamFacts, now: Date): TeamRobot {
  const w = f.writer
  const failed = f.failed.writer > 0
  if (!w)
    return robot('writer', 'sleep', 'спит', 'Черновиков ещё нет на этой базе', 'Проснусь после миграции', failed)
  // Аренда черновика на сервере — пишет сейчас, из какой бы вкладки ни позвали
  if (f.busy.writing)
    return robot('writer', 'type', 'пишет', `Пишу ${Math.min(w.today + 1, w.perDay)}-й черновик из ${w.perDay} за сегодня`, 'Готовый — к вам на одобрение', failed)
  if (!w.key)
    return robot('writer', 'sleep', 'спит', 'Нет ключа ИИ — без него не пишу', 'Проснусь, когда появится ключ на «Модели ИИ»', failed, MODELS_LINK)
  if (w.globalOut)
    return robot('writer', 'sleep', 'спит', `${AI_BUDGET_OUT.think} — писать не на что`, AI_BUDGET_OUT.next, failed, AI_BUDGET_OUT.link)
  if (writerOut(w))
    return robot('writer', 'sleep', 'спит', `Деньги на ${monthOf(now)} кончились: ${usd(w.spentUsd)} из ${usd(w.budgetUsd)}`, `Проснусь ${nextMonthFirst(now)}`, failed)
  if (w.failing)
    return robot('writer', 'sleep', 'спит', 'Модель сегодня сбоила — больше не пробую', 'Продолжу завтра', failed)
  const waitYou = `Жду вас: ${drafts(w.pending)} на одобрении`
  if (w.today >= w.perDay)
    return w.pending ? robot('writer', 'wait', 'ждёт вас', waitYou, `Завтра — следующие ${w.perDay}`, failed, DRAFTS_LINK) : robot('writer', 'sleep', 'спит', `На сегодня всё: ${w.today} из ${w.perDay}`, `Завтра — следующие ${w.perDay}`, failed)
  if (w.queue !== null && w.queue <= 0) {
    const later = 'Проснусь, когда в Google появятся новые страницы'
    return w.pending ? robot('writer', 'wait', 'ждёт вас', waitYou, later, failed, DRAFTS_LINK) : robot('writer', 'sleep', 'спит', 'Очередь пуста: нет страниц на 8–25 месте от 30 показов', later, failed)
  }
  const think = w.next
    ? `Следующая — «${w.next.name}»: ${n(w.next.impressions)} ${plural(w.next.impressions, 'показ', 'показа', 'показов')}, ${Math.max(1, Math.round(w.next.position))}-е место`
    : w.queue === null
      ? 'Возьму следующую страницу из очереди'
      : `В очереди ${n(w.queue)} ${plural(w.queue, 'страница', 'страницы', 'страниц')}`
  return robot('writer', 'ready', 'готов писать', think, `Сегодня ещё ${w.perDay - w.today} из ${w.perDay}${w.pending ? `; ждут вас: ${n(w.pending)}` : ''}`, failed, w.pending ? DRAFTS_LINK : undefined)
}

function knowLine(k: TeamFacts['know']): string {
  const parts = [`${n(k.phrases)} ${plural(k.phrases, 'запрос', 'запроса', 'запросов')} из Google`]
  if (k.shopping !== null)
    parts.push(`${n(k.shopping)} ${plural(k.shopping, 'товар', 'товара', 'товаров')} из «Покупок»`)
  parts.push(`${n(k.rules)} ${plural(k.rules, 'ваше правило', 'ваших правила', 'ваших правил')}`, `${n(k.examples)} ${plural(k.examples, 'образец', 'образца', 'образцов')}`)
  return `Я знаю ${parts.join(', ')}.`
}

function main(f: TeamFacts, steps: readonly TeamStep[], now: Date): TeamMain {
  const plan = TEAM_STEPS.map(s => ({ ...(steps.find(x => x.id === s.id) ?? { id: s.id, status: 'wait' as const, note: null }), title: s.title, robot: s.robot }))
  const running = plan.find(p => p.status === 'run')
  // Дальше — следующий шаг, у которого и правда есть работа
  const upcoming = (after: number) => {
    for (const p of plan.slice(after)) {
      if (p.status !== 'wait')
        continue
      const w = teamWork(f, p.id)
      if (w.has)
        return `${p.robot === 'main' ? p.title : TEAM_ROBOTS[p.robot].name}: ${w.why}`
    }
    return null
  }
  const failed = plan.some(p => p.status === 'fail')
  const money = f.writer ? `Расход агента за ${monthOf(now)}: ${usd(f.writer.spentUsd)} из ${usd(f.writer.budgetUsd)}` : null
  const base = (mood: TeamMood, label: string, think: string, next: string, target: TeamAgentId | null = null): TeamMain =>
    ({ ...robot('main', mood, label, think, next, failed), target, plan, money })

  if (f.busy.pouring || running?.id === 'pour') {
    const then = upcoming(plan.findIndex(p => p.id === 'pour') + 1)
    return base('drink', 'пьёт данные', `Пью свежее: ${running?.id === 'pour' && running.note ? running.note : 'Search Console'}`, then ? `Потом — ${then}` : 'Потом — всем спать до завтра')
  }
  if (running && running.robot !== 'main') {
    const who = TEAM_ROBOTS[running.robot]
    const then = upcoming(plan.indexOf(running) + 1)
    return base('wake', `будит ${who.whom}`, `Бужу ${who.whom}${running.note ? `: ${running.note}` : ''}`, then ? `Потом — ${then}` : 'Потом — всем спать до завтра', running.robot as TeamAgentId)
  }
  if (plan.every(p => p.status === 'wait')) {
    const first = upcoming(0)
    return base('ready', 'смотрит план', 'Смотрю, у кого есть работа', first ? `Сначала — ${first}` : 'Работы ни у кого нет — всем спать до завтра')
  }
  if (plan.some(p => p.status === 'wait')) {
    const then = upcoming(0)
    return base('ready', 'обходит команду', 'Смотрю, у кого есть работа', then ? `Потом — ${then}` : 'Потом — всем спать до завтра')
  }
  return base('ready', 'план выполнен', knowLine(f.know), 'Завтра обойду всех снова — когда откроете админку')
}

export function teamView(f: TeamFacts, steps: readonly TeamStep[], now = new Date()): TeamView {
  return {
    main: main(f, steps, now),
    agents: [cleaner(f, now), counter(f), checker(f, now), writer(f, now)],
  }
}
