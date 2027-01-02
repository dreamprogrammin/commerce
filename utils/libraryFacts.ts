import type { AgentDraftsState } from './aiAgentDrafts'
import type { TeamMood, TeamStepId, TeamStepStatus, TeamView } from './aiAgentTeam'
import type { AkPanel } from './aiKnowledge'
import type { AkAgentLogEntry } from './aiKnowledgeCleanup'
import type { BuyerWord } from './buyerWords'
import type { BuyStep } from './buyTeam'
import type { LibraryJob, LibraryMode, LibraryRobotId, LibraryShelfId, LibraryVisit } from './libraryScene'
import type { LibraryLive, LibraryPour } from './libraryStage'
import type { LibraryFacts } from './libraryView'
import type { PhraseShelf } from './studio/phrases'
import { akFreshLevel } from './aiKnowledgeFlow'
import { isLibraryVisit, LIBRARY_ROBOTS, LIBRARY_STEP_IDS, LIBRARY_STEPS, LIBRARY_VISITS } from './libraryScene'
import { plural } from './restockOrder'

/*
 * «Библиотека Ухтышки» (Claude Design, 23.12.2026): данные страницы → сцена.
 *
 * Чистые функции, своих запросов нет. libraryLive() — что происходит на самом
 * деле: по этому роботы ходят. libraryPage() — что показать сейчас: пилюля,
 * строка, доска и облако идут за сценой, а числа на табличках — сразу из базы.
 */

export interface LibraryLogEntry {
  at: string
  who: LibraryRobotId
  text: string
  cost: number
}
export interface LibraryRoadFacts { today: number, perDay: number, pending: number, waiting: number, better: number, same: number, worse: number }
export interface LibraryPage extends LibraryFacts {
  /** Пилюля и строка рядом с ней */
  tone: 'run' | 'ready' | 'ask' | 'fail' | 'council' | 'wait'
  pill: string
  line: string
  /** Под зданием на телефоне: «Сейчас: …» и что дальше */
  now: { text: string, next: string } | null
  /** Одна главная кнопка библиотеки; у остальных состояний её нет */
  cta: { text: string, does: 'drafts' | 'pour' } | null
  link: { text: string, to: string } | null
  /** «Дорога одного текста» */
  road: LibraryRoadFacts
  /** Журнал: свежие первыми */
  log: readonly LibraryLogEntry[]
  /** out — кончился общий бюджет ИИ: модель не зовут, хотя свой расход агента мал */
  money: { month: string, spent: number, budget: number, out: boolean }
  /** Товары, которые Merchant Center не допустил к показу, — в карточке его трубы */
  denied: number
}

type Ok = Extract<AkPanel, { state: 'ok' }>
export interface LibrarySource {
  /** Ответ /api/admin/ai-knowledge; null — ещё грузится */
  panel: Ok | null
  /** Черновики обхода (useAgentDrafts); null — ещё не прочитаны */
  drafts: AgentDraftsState | null
  /** «Как ищут покупатели»; null — ещё не прочитаны */
  words: readonly BuyerWord[] | null
  /** Обход: роботы, план, идёт ли он */
  view: TeamView
  running: boolean
  /** По каким трубам идёт почта: refreshing и merchantRefreshing */
  pour: Record<LibraryPour, boolean>
  /** Шаги «Умного закупа» — по ним приходят гости */
  buy: readonly BuyStep[]
  /** Полка «Фразы для баннеров» из «Студии»; null — ещё не прочитана */
  banners?: PhraseShelf | null
  atCouncil: boolean
}

/** Что сейчас на сцене: роботы идут чуть позади настоящей работы */
export interface LibraryShown {
  job: LibraryJob | null
  later: readonly LibraryJob[]
  /** Дело запустили кнопкой, а не обходом */
  byHand: boolean
  /** Облака на начало дела: пока робот несёт бумажки, работа уже кончилась */
  words: LibraryFacts['words']
}
export const LIBRARY_QUIET: LibraryShown = { job: null, later: [], byHand: false, words: {} }

// ---------- время и деньги ----------

const TZ = 'Asia/Almaty'
const DAY = 86_400_000
const almaty = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('ru-RU', { timeZone: TZ, ...o }).format(d)
const dayOf = (d: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: TZ }).format(d)
/** «25 ноя» — на закладку книги: длиннее не помещается */
const MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']
function dayMonth(at: number): string {
  const d = new Date(at)
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`
}
/** «сегодня, 05:12», «вчера, 05:12», «21 декабря, 05:12» — по Алматы */
export function libraryWhen(iso: string, now = new Date()): string {
  const at = new Date(iso)
  const day = dayOf(at)
  const name = day === dayOf(now) ? 'сегодня' : day === dayOf(new Date(now.getTime() - DAY)) ? 'вчера' : almaty(at, { day: 'numeric', month: 'long' })
  return `${name}, ${almaty(at, { hour: '2-digit', minute: '2-digit' })}`
}
export const libraryUsd = (n: number) => `$${n.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const count = (n: number, one: string, few: string, many: string) => `${n.toLocaleString('ru-RU')} ${plural(n, one, few, many)}`

// ---------- что происходит ----------

/** По этим лицам видно, что робот правда работает: в обходе, по кнопке и из другой вкладки */
const WORKS: Record<TeamStepId, TeamMood> = { pour: 'drink', clean: 'clean', demand: 'count', results: 'check', drafts: 'type' }
/** Гость приходит, когда шаг «Умного закупа» сделан; Описатель — следом за Оценщиком, за новыми словами */
const CALLS: Record<Exclude<LibraryVisit, 'banners'>, { step: BuyStep['id'], when: readonly TeamStepStatus[] }> = {
  words: { step: 'serp', when: ['done'] },
  paid: { step: 'demand', when: ['done'] },
  describe: { step: 'serp', when: ['done'] },
}

function planOf(s: LibrarySource) {
  return Object.fromEntries(LIBRARY_STEP_IDS.map(id => [id, s.view.main.plan.find(x => x.id === id)?.status ?? 'wait'])) as Record<TeamStepId, TeamStepStatus>
}
const merchantOf = (p: Ok | null) => p?.merchant && p.merchant !== 'not-installed' ? p.merchant : null
const trayOf = (s: LibrarySource) => s.drafts?.pending.length ?? s.panel?.flow?.pending ?? 0

/** Кто сломался: деньги кончились, шаг не вышел, нет ключа модели; красная лампа — и за сбой в журнале сегодня */
function trouble(s: LibrarySource) {
  const { panel: p, view } = s
  const plan = planOf(s)
  const noModel = s.drafts?.key === false
  // Общий бюджет ИИ — один на весь сайт: кончается и тогда, когда агент почти ничего не потратил
  const shared = !noModel && !!s.drafts?.globalOut
  const broke = shared || (!noModel && !!p?.cleanup && p.cleanup.spentUsd >= p.cleanup.budgetUsd)
  const step = LIBRARY_STEP_IDS.find(id => plan[id] === 'fail')
  const noKey = !!p && p.key !== 'ok'
  // Без почты писать не по чему: сначала ключ Search Console, потом ключ модели
  const who = broke ? 'writer' as const : step ? LIBRARY_STEPS[step].robot : noModel && !noKey ? 'writer' as const : null
  return { broke, shared, step, noKey, noModel, who, lamp: who ?? view.agents.find(a => a.failed)?.id ?? null }
}

/** Состояние, когда на сцене никто не работает. Порядок важен: сначала то, что мешает смотреть остальное */
function quietMode(s: LibrarySource): LibraryMode {
  const { panel: p } = s
  if (!p)
    return 'loading'
  if (s.atCouncil)
    return 'council'
  // Обход идёт, но сейчас между шагами: Главный смотрит, у кого есть работа
  if (s.running && LIBRARY_STEP_IDS.some(id => ['run', 'done', 'fail'].includes(planOf(s)[id])))
    return 'tour'
  const { who, noKey } = trouble(s)
  if (who || noKey)
    return 'failed'
  if (!p.refresh && !merchantOf(p))
    return 'first'
  return trayOf(s) ? 'waiting' : 'done'
}

export function libraryLive(s: LibrarySource): LibraryLive {
  const { panel: p, view } = s
  const plan = planOf(s)
  const mood = Object.fromEntries([view.main, ...view.agents].map(r => [r.id, r.mood]))
  const steps = Object.fromEntries(LIBRARY_STEP_IDS.map(id => [id, plan[id] === 'run' || mood[LIBRARY_STEPS[id].robot] === WORKS[id]])) as Record<TeamStepId, boolean>
  const calls = Object.fromEntries((Object.keys(CALLS) as (keyof typeof CALLS)[]).map(v => [v, s.buy.some(b => b.id === CALLS[v].step && CALLS[v].when.includes(b.status))])) as Record<keyof typeof CALLS, boolean>
  const mode = quietMode(s)
  return {
    // Дизайнер приходит, когда на полке лежат фразы, которые владелец ещё не разобрал
    busy: { ...steps, ...calls, banners: !!s.banners?.found.length },
    fail: Object.fromEntries(LIBRARY_STEP_IDS.map(id => [id, plan[id] === 'fail'])),
    round: s.running,
    pour: s.pour,
    marks: { gsc: p?.refresh?.at ?? null, merchant: merchantOf(p)?.at ?? null, stops: p?.stops.length ?? 0, examples: p?.flow?.verdicts.better ?? 0, tray: trayOf(s) },
    rest: { mode, failed: mode === 'failed' ? trouble(s).who : null, away: s.atCouncil ? ['main', 'counter', 'checker'] : [] },
  }
}

// ---------- журнал и дорога ----------

/** Задача журнала → робот */
const TASK: Record<string, LibraryRobotId> = { cleanup: 'cleaner', demand: 'counter', result: 'checker', draft: 'writer' }

/**
 * Шаги, сделанные сегодня. Страницу открыли второй раз за день — обход их пропускает,
 * но на доске это галочка: прочерк — только когда сегодня и правда было нечего делать
 */
function doneToday(p: Ok | null, now: Date): TeamStepId[] {
  const today = dayOf(now)
  const at = (iso?: string) => !!iso && dayOf(new Date(iso)) === today
  const log = (p?.cleanup?.log ?? []).filter(l => l.status === 'done' && at(l.at)).map(l => TASK[l.task])
  return LIBRARY_STEP_IDS.filter(id => id === 'pour' ? at(p?.refresh?.at) : log.includes(LIBRARY_STEPS[id].robot))
}

/** Записи агента и две почты: её Главный в журнал не пишет. Свежие первыми */
export function libraryLog(p: Ok | null, now = new Date()): LibraryLogEntry[] {
  const merchant = merchantOf(p)
  const rows: { at: string, who: LibraryRobotId, text: string, cost: number }[] = (p?.cleanup?.log ?? []).map((l: AkAgentLogEntry) => ({ at: l.at, who: TASK[l.task] ?? 'main', text: l.summary, cost: l.costUsd }))
  if (p?.refresh)
    rows.push({ at: p.refresh.at, who: 'main', text: `Почта из Google: ${count(p.refresh.phrases, 'запрос', 'запроса', 'запросов')} по ${count(p.refresh.pages, 'странице', 'страницам', 'страницам')}, новых — ${p.refresh.newPhrases.toLocaleString('ru-RU')}`, cost: 0 })
  if (merchant)
    rows.push({ at: merchant.at, who: 'main', text: `Почта Merchant Center: ${count(merchant.products, 'товар', 'товара', 'товаров')}, ${count(merchant.impressions, 'показ', 'показа', 'показов')} в «Покупках»${merchant.notEligible ? `, не допущено к показу — ${merchant.notEligible.toLocaleString('ru-RU')}` : ''}`, cost: 0 })
  return rows.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).map(r => ({ ...r, at: libraryWhen(r.at, now) }))
}

/** Шесть шагов дороги; четвёртый — ваш */
export function libraryRoad(r: LibraryRoadFacts | null): { n: number, text: string, note: string, you: boolean }[] {
  const checked = r ? r.better + r.same + r.worse : 0
  const notes = r
    ? ['', '', `сегодня ${r.today} из ${r.perDay}`, `ждут: ${r.pending}`, `в пути: ${r.waiting}`, checked ? `поднял\u00A0${r.better} · без\u00A0изменений\u00A0${r.same} · хуже\u00A0${r.worse}` : 'пока нет']
    : []
  return ['Агент выбирает страницу', 'Берёт из библиотеки', 'ИИ пишет черновик', 'Вы одобряете', '4 недели на сайте', 'Итог — обратно на полку'].map((text, i) => ({ n: i + 1, text, note: notes[i] ?? '', you: i === 3 }))
}

/** Когда обновилась полка; про «Цифры спроса» и «Золотые эталоны» страница этого не знает */
export function libraryUpdated(s: Pick<LibrarySource, 'panel' | 'drafts' | 'words'>, now = new Date()): Partial<Record<LibraryShelfId, string>> {
  const { panel: p, drafts, words } = s
  const last = (list: (string | null | undefined)[]) => list.filter(x => !!x).sort((a, b) => Date.parse(a!) - Date.parse(b!)).at(-1)
  const at: Partial<Record<LibraryShelfId, string | null>> = {
    phrases: p?.refresh?.at,
    shopping: merchantOf(p)?.at,
    words: last((words ?? []).map(w => w.lastSeen)),
    rules: last((p?.rules ?? []).map(r => r.createdAt)),
    stops: last((p?.stops ?? []).map(r => r.createdAt)),
    examples: last((drafts?.results?.checked ?? []).filter(r => r.verdict === 'better').map(r => r.checkedAt)),
    approved: last((drafts?.recent ?? []).filter(d => d.status === 'approved').map(d => d.decidedAt)),
  }
  return Object.fromEntries(Object.entries(at).filter(([, v]) => v).map(([id, v]) => [id, libraryWhen(v!, now)]))
}

// ---------- что показать ----------

const VISIT: Record<LibraryVisit, { line: string, now: string, next: string }> = {
  banners: { line: 'Дизайнер несёт новые фразы из «Студии баннеров»', now: 'Несу новые фразы на полку', next: 'Потом — назад, в «Студию баннеров»' },
  words: { line: 'Оценщик несёт новые слова из «Умного закупа»', now: 'Несу новые слова в «Как ищут покупатели»', next: 'Потом — назад, в «Умный закуп»' },
  paid: { line: 'Оценщик встречает платную капсулу', now: 'Встречаю платную капсулу: цифры спроса про новинки', next: 'Потом — назад, в «Умный закуп»' },
  describe: { line: 'Описатель забирает новые слова, правила и эталоны', now: 'Беру новые слова, ваши правила и эталоны', next: 'Потом — ждать вас в форме товара' },
}
/** Не вышло — простыми словами */
const FAIL: Record<TeamStepId, string> = {
  pour: 'Почта из Google не пришла',
  clean: 'Чистильщик не разобрал запросы',
  demand: 'Счётчик не пересчитал спрос',
  results: 'Проверяющий не сравнил место в Google',
  drafts: 'Писатель не написал черновик',
}
/** Дело по кнопке, вне обхода */
const BY_HAND: Partial<Record<TeamStepId, string>> = { pour: 'Идёт почта', clean: 'Идёт чистка' }

/** Число из облака: «Разбираю 38 новых запросов» → 38. Отдельно страница его не получает */
const numberIn = (text = '') => Number(text.match(/\d[\d\s]*/)?.[0].replace(/\s/g, '') ?? 0)

/** Что делает робот, от третьего лица — строка у пилюли */
function lineOf(step: TeamStepId, words: LibraryFacts['words'], perDay: number): string {
  switch (step) {
    case 'pour':
      return 'Главный принимает почту из Google'
    case 'clean': {
      const left = numberIn(words.cleaner?.now)
      return left ? `Чистильщик разбирает ${count(left, 'новый запрос', 'новых запроса', 'новых запросов')}` : 'Чистильщик разбирает новые запросы'
    }
    case 'demand':
      return 'Счётчик пересчитывает спрос товаров'
    case 'results': {
      const due = numberIn(words.checker?.now)
      return due ? `Проверяющий сравнивает место у ${count(due, 'текста', 'текстов', 'текстов')}` : 'Проверяющий сравнивает место в Google'
    }
    case 'drafts': {
      const at = numberIn(words.writer?.now)
      return at && perDay ? `Писатель пишет ${at}-й черновик из ${perDay}` : 'Писатель пишет черновик'
    }
  }
}

/** Облака обхода словами библиотеки: на странице с канистрами Главный «пил», здесь — принимает почту */
const spoken = (text: string) => text.replace(/^Пью свежее/, 'Принимаю почту').replace('Search Console и Merchant Center', 'Search Console').replace(/ по цифрам «Спроса»$/, '')
/** Строка под домом на телефоне — без робота рядом: «Проснусь 1 января» → «Писатель проснётся 1 января» */
const named = (text: string, id: LibraryRobotId) => text.replace(/^Проснусь/, `${LIBRARY_ROBOTS[id].name} проснётся`).replace(/^Попробую/, `${LIBRARY_ROBOTS[id].name} попробует`)
/** at === 'work' — только у тех, кто работает прямо сейчас: их слова сцена держит, пока робот не дойдёт до конца */
export function libraryWords(view: TeamView, at: 'all' | 'work' = 'all'): LibraryFacts['words'] {
  const busy = (id: string, mood: TeamMood) => LIBRARY_STEP_IDS.some(step => LIBRARY_STEPS[step].robot === id && WORKS[step] === mood)
  return Object.fromEntries([view.main, ...view.agents].filter(r => at === 'all' || busy(r.id, r.mood)).map(r => [r.id, { now: spoken(r.think), next: r.next }]))
}

export function libraryPage(s: LibrarySource, shown: LibraryShown = LIBRARY_QUIET, now = new Date()): LibraryPage {
  const { panel: p, drafts } = s
  const { job } = shown
  const flow = p?.flow ?? null
  const merchant = merchantOf(p)
  const cleanup = p?.cleanup ?? null
  const month = almaty(now, { month: 'long' })
  const today = drafts?.today ?? flow?.today ?? 0
  const pending = trayOf(s)
  const ill = trouble(s)
  const quiet = quietMode(s)
  const mode: LibraryMode = quiet === 'loading' || quiet === 'council' ? quiet : !job ? quiet : isLibraryVisit(job) ? 'guests' : 'tour'

  // Доска: что на сцене — идёт, что в очереди — ждёт, даже если на сервере уже сделано
  const plan = planOf(s)
  for (const id of shown.later) {
    if (!isLibraryVisit(id))
      plan[id] = 'wait'
  }
  if (job && !isLibraryVisit(job))
    plan[job] = 'run'
  // Нет ключа или денег: обход такой шаг пропускает, но «нечего делать» — неправда, и план не выполнен
  if (ill.noKey && plan.pour === 'skip')
    plan.pour = 'fail'
  if ((ill.broke || ill.noModel) && plan.drafts === 'skip')
    plan.drafts = 'fail'
  for (const id of doneToday(p, now)) {
    if (plan[id] === 'skip')
      plan[id] = 'done'
  }
  // Правила прошли, а оставшиеся запросы разбирает только модель — они так и лежат
  if ((ill.broke || ill.noModel) && plan.clean === 'done' && (cleanup?.left ?? 0) > 0)
    plan.clean = 'fail'

  const words: LibraryFacts['words'] = { ...libraryWords(s.view), ...shown.words }
  if (job && isLibraryVisit(job))
    words[LIBRARY_VISITS[job].robot] = VISIT[job]
  if (mode === 'failed' && ill.step && !ill.broke)
    words[LIBRARY_STEPS[ill.step].robot] = { now: `Не получилось: ${s.view.main.plan.find(x => x.id === ill.step)?.note ?? 'причина в журнале'}`, next: 'Попробую снова в следующий обход' }

  const failure = ill.broke
    ? `Писатель не пишет: ${ill.shared ? 'общий бюджет ИИ кончился' : `деньги на ${month} кончились`}`
    : ill.step ? FAIL[ill.step] : ill.noKey ? 'Почта не приходит: нужен ключ Search Console' : 'Писатель не пишет: нужен ключ модели'
  const at = LIBRARY_STEP_IDS.findLastIndex(id => plan[id] !== 'wait')
  const step = job && !isLibraryVisit(job) ? job : null
  const heads: Record<LibraryMode, Pick<LibraryPage, 'tone' | 'pill' | 'line'>> = {
    loading: { tone: 'wait', pill: 'Открываем библиотеку', line: '' },
    tour: {
      tone: 'run',
      pill: step && shown.byHand ? BY_HAND[step] ?? 'Идёт работа' : `Идёт обход · ${(step ? LIBRARY_STEP_IDS.indexOf(step) : Math.max(at, 0)) + 1} из ${LIBRARY_STEP_IDS.length}`,
      line: step ? lineOf(step, words, flow?.perDay ?? 0) : 'Главный смотрит, у кого есть работа',
    },
    guests: { tone: 'ready', pill: 'Пришли гости', line: job && isLibraryVisit(job) ? VISIT[job].line : '' },
    done: { tone: 'ready', pill: 'План выполнен', line: 'Роботы спят. Следующая почта — завтра утром' },
    waiting: { tone: 'ask', pill: 'Ждут вас', line: `${count(pending, 'черновик ждёт', 'черновика ждут', 'черновиков ждут')} вас` },
    failed: { tone: 'fail', pill: 'Сбой', line: failure },
    council: { tone: 'council', pill: 'Идёт совет', line: 'Главный, Счётчик спроса и Проверяющий на совете' },
    first: { tone: 'run', pill: 'Первый день', line: 'Полки пустые. Начните с кнопки «Налить свежее» — почта из Google принесёт первые карточки' },
  }
  // Закладки — когда одобрен: страница знает это про тексты, которые ещё ждут итога
  const books = (flow?.dots ?? []).flatMap(d => d.step === 'wait' && d.dueDay ? [{ due: d.dueDay <= dayOf(now), date: dayMonth(Date.parse(`${d.dueDay}T00:00:00Z`) - (d.days ?? 0) * DAY) }] : [])
  const top = p?.demand.top ?? []
  const best = drafts?.results?.checked.find(r => r.verdict === 'better')?.result
  const place = (v: number | null | undefined) => v ? `${Math.max(1, Math.round(v))}-е` : null
  // Итог лежит в базе как есть (jsonb): неполный не должен гасить всю страницу
  const [was, is] = [place(best?.before?.position), place(best?.after?.position)]
  const speaker = job ? (isLibraryVisit(job) ? LIBRARY_VISITS[job].robot : LIBRARY_STEPS[job].robot) : mode === 'failed' ? ill.who : null
  const said = speaker ? words[speaker] : undefined

  return {
    mode,
    counts: {
      phrases: p?.refresh?.phrases ?? 0,
      shopping: merchant?.products ?? 0,
      demand: p?.demand.withVolume ?? 0,
      words: s.words?.length ?? 0,
      rules: p?.rules.length ?? 0,
      stops: p?.stops.length ?? 0,
      gold: drafts?.gold ? drafts.gold.product + drafts.gold.category + drafts.gold.brand : 0,
      examples: flow?.verdicts.better ?? 0,
      approved: flow?.approved ?? 0,
      // Всё, чему Дизайнер учится; «Больше не предлагать» — не в счёт
      banners: s.banners ? s.banners.found.length + s.banners.taken.length + s.banners.liked.length : 0,
    },
    phrases: p?.demand.phrases ?? 0,
    mail: { gsc: p?.refresh ? libraryWhen(p.refresh.at, now) : null, merchant: merchant ? libraryWhen(merchant.at, now) : null },
    lamp: { gsc: akFreshLevel(p?.refresh?.at, now), merchant: akFreshLevel(merchant?.at, now) },
    noKey: ill.noKey,
    plan,
    tray: pending,
    failed: ill.lamp,
    away: s.atCouncil ? ['main', 'counter', 'checker'] : [],
    words,
    numbers: top.map(n => n.toLocaleString('ru-RU')),
    dates: books.map(b => b.date),
    due: books.find(b => b.due)?.date ?? '',
    verdict: was && is ? { was: `было ${was} место`, now: `стало ${is}` } : null,
    hour: Number(almaty(now, { hour: 'numeric', hourCycle: 'h23' })),
    minute: Number(almaty(now, { minute: 'numeric' })),
    ...heads[mode],
    now: said && speaker ? { text: mode === 'failed' ? said.now : heads[mode].line, next: named(said.next, speaker) } : null,
    cta: mode === 'waiting' ? { text: 'Открыть «На одобрение»', does: 'drafts' } : mode === 'first' ? { text: 'Налить свежее', does: 'pour' } : null,
    link: mode === 'council' ? { text: 'Смотреть совет →', to: '/admin/council' } : mode === 'failed' && ill.who === 'writer' ? ill.shared ? { text: 'Открыть «Платные сервисы» →', to: '/admin/services' } : ill.noModel ? { text: 'Открыть «Модели ИИ» →', to: '/admin/ai' } : null : null,
    road: { today, perDay: flow?.perDay ?? 0, pending, waiting: flow?.waiting ?? 0, better: flow?.verdicts.better ?? 0, same: (flow?.verdicts.same ?? 0) + (flow?.verdicts['no-data'] ?? 0), worse: flow?.verdicts.worse ?? 0 },
    log: libraryLog(p, now),
    money: { month, spent: cleanup?.spentUsd ?? 0, budget: cleanup?.budgetUsd ?? 0, out: ill.shared },
    denied: merchant?.notEligible ?? 0,
  }
}

/** Три последних дела робота */
export function libraryDeeds(log: readonly LibraryLogEntry[], id: LibraryRobotId): { at: string, text: string }[] {
  return log.filter(l => l.who === id).slice(0, 3)
}
