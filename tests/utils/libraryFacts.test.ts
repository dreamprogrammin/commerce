import type { AgentDraftsState } from '../../utils/aiAgentDrafts'
import type { TeamFacts, TeamStep, TeamStepId } from '../../utils/aiAgentTeam'
import type { AkPanel } from '../../utils/aiKnowledge'
import type { BuyStep } from '../../utils/buyTeam'
import type { LibraryShown, LibrarySource } from '../../utils/libraryFacts'
import { describe, expect, it } from 'vitest'
import { teamSteps, teamView } from '../../utils/aiAgentTeam'
import { buySteps } from '../../utils/buyTeam'
import { LIBRARY_QUIET, libraryDeeds, libraryLive, libraryLog, libraryPage, libraryRoad, libraryUpdated, libraryWhen, libraryWords } from '../../utils/libraryFacts'
import { LIBRARY_DESK, LIBRARY_PHONE, libraryPath } from '../../utils/libraryScene'
import { LibraryStage } from '../../utils/libraryStage'
import { libraryView } from '../../utils/libraryView'
import { emptyShelf } from '../../utils/studio/phrases'

/**
 * «Библиотека Ухтышки» на «Прокачать ИИ» (23.12.2026): ответ страницы и обход —
 * в состояние, строку, доску, числа на полках, журнал и дорогу.
 */

type Ok = Extract<AkPanel, { state: 'ok' }>
const NOW = new Date('2026-12-23T05:05:00Z') // 10:05 по Алматы
const at = (t: string, day = '2026-12-23') => new Date(`${day}T${t}:00+05:00`).toISOString()
/** Приём с чужого баннера */
const TRICK = { phrase: 'Тут был пирожок', who: 'кофейня', trick: 'вещь признаётся сама', why: '' }
/** Пробелы в числах — неразрывные */
const flat = (s: string | null | undefined) => (s ?? '').replace(/[\u00A0\u202F]/g, ' ')

function panel(over: Partial<Ok> = {}): Ok {
  return {
    state: 'ok',
    key: 'ok',
    refresh: { id: 9, at: at('05:12'), windowStart: '2026-09-20', windowEnd: '2026-12-20', phrases: 3640, pages: 512, newPhrases: 38, first: false },
    stale: false,
    lists: { category: [], brand: [], product: [] },
    rules: [1, 2, 3, 4].map(id => ({ id, text: `правило ${id}`, createdAt: at('21:40', `2026-12-1${id}`) })),
    stops: Array.from({ length: 102 }, (_, i) => ({ id: 100 + i, text: `мусор ${i}`, createdAt: at('05:13'), source: 'ai' as const, reason: 'не про нас' })),
    demand: { phrases: 214, withVolume: 151, top: [1900, 1300, 880] },
    cleanup: { total: 3640, left: 0, hiddenAuto: 40, hiddenAi: 62, spentUsd: 3.2, budgetUsd: 10, log: [
      { at: at('05:14'), task: 'draft', status: 'done', summary: 'Черновик «Толокары»', costUsd: 0.02 },
      { at: at('05:13'), task: 'demand', status: 'done', summary: 'Спрос товаров пересчитан', costUsd: 0 },
      { at: at('05:13', '2026-12-22'), task: 'cleanup', status: 'done', summary: 'Чистка запросов', costUsd: 0.01 },
    ] },
    flow: {
      pending: 3,
      approved: 11,
      waiting: 5,
      verdicts: { 'better': 2, 'same': 3, 'worse': 1, 'no-data': 0 },
      nextDay: '2026-12-23',
      today: 2,
      perDay: 5,
      resultsInstalled: true,
      dots: [
        { id: 1, name: 'А', step: 'review', dueDay: null, days: null, passed: null } as any,
        { id: 2, name: 'Б', step: 'wait', dueDay: '2026-12-23', days: 28, passed: 28 } as any,
        { id: 3, name: 'В', step: 'wait', dueDay: '2027-01-12', days: 28, passed: 8 } as any,
      ],
    },
    merchant: { id: 4, at: at('05:12'), windowStart: '2026-09-20', windowEnd: '2026-12-20', products: 190, impressions: 42010, clicks: 512, notEligible: 3 },
    merchantStale: false,
    doneAt: at('05:13'),
    ...over,
  }
}

function drafts(over: Partial<AgentDraftsState> = {}): AgentDraftsState {
  return {
    pending: [1, 2, 3].map(id => ({ id }) as any),
    recent: [{ id: 5, status: 'rejected', decidedAt: at('22:00', '2026-12-20') }, { id: 6, status: 'approved', decidedAt: at('20:12', '2026-12-15') }] as any,
    today: 2,
    perDay: 5,
    queue: 0,
    spentUsd: 3.2,
    budgetUsd: 10,
    globalOut: false,
    key: true,
    demand: { refreshedAt: at('05:13'), products: 190, withVolume: 151 },
    results: { checked: [
      { id: 41, verdict: 'same', checkedAt: at('05:14', '2026-12-20'), result: { before: { position: 7 }, after: { position: 7 } } },
      { id: 40, verdict: 'better', checkedAt: at('05:14', '2026-12-16'), result: { before: { position: 14.4 }, after: { position: 9.2 } } },
    ], waiting: 5, nextDay: '2026-12-30', key: true } as any,
    gold: { product: 3, category: 2, brand: 1 },
    log: [],
    next: null,
    ...over,
  }
}

const idle: TeamFacts['busy'] = { pouring: false, cleaning: false, counting: false, checking: false, writing: false }
function facts(over: Partial<TeamFacts> = {}): TeamFacts {
  return {
    gsc: { key: true, stale: false, at: at('05:12') },
    merchantStale: false,
    cleanup: { total: 3640, left: 0, hidden: 102 },
    demand: { due: false, products: 190, withVolume: 151 },
    results: { due: 0, waiting: 5, nextDay: '2026-12-30', key: true, lastBetter: null },
    writer: { key: true, spentUsd: 3.2, budgetUsd: 10, globalOut: false, today: 2, perDay: 5, pending: 3, queue: 0, next: null, failing: false },
    know: { phrases: 3640, shopping: 190, rules: 4, examples: 2 },
    failed: { cleaner: 0, counter: 0, checker: 0, writer: 0 },
    busy: idle,
    ...over,
  }
}
function round(set: Partial<Record<TeamStepId, [TeamStep['status'], string?]>>): TeamStep[] {
  return teamSteps().map(s => set[s.id] ? { ...s, status: set[s.id]![0], note: set[s.id]![1] ?? null } : s)
}
const SKIPPED = round({ pour: ['skip'], clean: ['skip'], demand: ['skip'], results: ['skip'], drafts: ['skip'] })
function buying(set: Partial<Record<BuyStep['id'], BuyStep['status']>>): BuyStep[] {
  return buySteps().map(s => ({ ...s, status: set[s.id] ?? s.status }))
}

/** Обход кончился, всё спокойно; over — чем этот случай отличается */
function source({ f, steps, ...over }: Partial<LibrarySource> & { f?: Partial<TeamFacts>, steps?: TeamStep[] } = {}): LibrarySource {
  return {
    panel: panel(),
    drafts: drafts(),
    words: [{ kind: 'толокар', phrase: 'толокар купить', source: 'volume', volume: 900, domain: null, lastSeen: at('10:20', '2026-12-22') } as any],
    view: teamView(facts(f), steps ?? SKIPPED, NOW),
    running: false,
    pour: { gsc: false, merchant: false },
    buy: buySteps(),
    atCouncil: false,
    ...over,
  }
}
const page = (s: LibrarySource, shown: Partial<LibraryShown> = {}) => libraryPage(s, { ...LIBRARY_QUIET, ...shown }, NOW)

describe('libraryWhen — по Алматы', () => {
  it('сегодня, вчера и дата', () => {
    expect(libraryWhen(at('05:12'), NOW)).toBe('сегодня, 05:12')
    expect(libraryWhen(at('23:59', '2026-12-22'), NOW)).toBe('вчера, 23:59')
    expect(libraryWhen(at('05:14', '2026-12-21'), NOW)).toBe('21 декабря, 05:14')
  })
  it('день меняется в полночь Алматы, а не Гринвича', () => {
    // 19:30 по Гринвичу — уже 00:30 следующего дня
    expect(libraryWhen('2026-12-22T19:30:00Z', NOW)).toBe('сегодня, 00:30')
    expect(libraryWhen('2026-12-22T18:30:00Z', NOW)).toBe('вчера, 23:30')
  })
})

describe('состояние библиотеки', () => {
  it('ответа нет — загрузка, даже если идёт совет', () => {
    expect(page(source({ panel: null }))).toMatchObject({ mode: 'loading', pill: 'Открываем библиотеку', line: '', cta: null, now: null })
    expect(page(source({ panel: null, atCouncil: true })).mode).toBe('loading')
  })
  it('совет важнее всего остального: и работы, и сбоя', () => {
    const p = page(source({ atCouncil: true, panel: panel({ key: 'no-key' }) }), { job: 'clean' })
    expect(p).toMatchObject({ mode: 'council', pill: 'Идёт совет', line: 'Главный, Счётчик спроса и Проверяющий на совете', link: { to: '/admin/council', text: 'Смотреть совет →' }, away: ['main', 'counter', 'checker'], cta: null })
  })
  it('черновики ждут — «Ждут вас» и кнопка; лоток пуст — «План выполнен» без кнопки', () => {
    expect(page(source())).toMatchObject({ mode: 'waiting', tray: 3, line: '3 черновика ждут вас', cta: { does: 'drafts' } })
    const one = page(source({ drafts: drafts({ pending: [{ id: 1 }] as any }) }))
    expect(flat(one.line)).toBe('1 черновик ждёт вас')
    expect(page(source({ drafts: drafts({ pending: [] }) }))).toMatchObject({ mode: 'done', pill: 'План выполнен', cta: null, link: null })
  })
  it('черновики обхода ещё не прочитаны — лоток по ответу страницы', () => {
    expect(page(source({ drafts: null })).tray).toBe(3)
  })
  it('почты не было ни одной — «Первый день»; пришла хоть одна — уже нет', () => {
    const empty = { refresh: null, merchant: null, cleanup: null, flow: null }
    expect(page(source({ panel: panel(empty), drafts: null }))).toMatchObject({ mode: 'first', cta: { text: 'Налить свежее', does: 'pour' }, tray: 0, log: [], mail: { gsc: null, merchant: null } })
    expect(page(source({ panel: panel({ ...empty, merchant: panel().merchant }), drafts: null })).mode).toBe('done')
    // Миграции Merchant нет — это не почта
    expect(page(source({ panel: panel({ ...empty, merchant: 'not-installed' }), drafts: null })).mode).toBe('first')
  })
  it('обход между шагами — «Идёт обход», а до первого дела — ещё нет', () => {
    const before = source({ running: true, steps: teamSteps() })
    expect(page(before).mode).toBe('waiting')
    const between = page(source({ running: true, steps: round({ pour: ['done'], clean: ['done'] }) }))
    expect(between).toMatchObject({ mode: 'tour', pill: 'Идёт обход · 2 из 5', line: 'Главный смотрит, у кого есть работа' })
  })
})

describe('сбой', () => {
  it('деньги кончились — Писатель и месяц; день, когда проснётся, — в облаке', () => {
    const p = page(source({ panel: panel({ cleanup: { ...panel().cleanup!, spentUsd: 10 } }), f: { writer: { ...facts().writer!, spentUsd: 10 } } }))
    expect(p).toMatchObject({ mode: 'failed', failed: 'writer', line: 'Писатель не пишет: деньги на декабрь кончились' })
    expect(flat(p.words.writer?.now)).toBe('Деньги на декабрь кончились: $10,00 из $10,00')
    expect(p.words.writer?.next).toBe('Проснусь 1 января')
    // Строка под домом на телефоне: робота рядом нет — от третьего лица
    expect(flat(p.now?.text)).toBe('Деньги на декабрь кончились: $10,00 из $10,00')
    expect(p.now?.next).toBe('Писатель проснётся 1 января')
  })
  it('общий бюджет ИИ кончился, а агент почти ничего не потратил — «План выполнен» было бы неправдой', () => {
    const f = { writer: { ...facts().writer!, globalOut: true, spentUsd: 0.3 } }
    const p = page(source({ f, drafts: drafts({ pending: [], globalOut: true, spentUsd: 0.3 }), panel: panel({ cleanup: { ...panel().cleanup!, spentUsd: 0.3 } }) }))
    expect(p).toMatchObject({ mode: 'failed', pill: 'Сбой', failed: 'writer', line: 'Писатель не пишет: общий бюджет ИИ кончился', link: { text: 'Открыть «Платные сервисы» →', to: '/admin/services' }, plan: { drafts: 'fail' }, money: { spent: 0.3, budget: 10, out: true } })
    expect(p.now).toEqual({ text: 'Общий бюджет ИИ кончился — писать не на что', next: 'Писатель проснётся, когда бюджет пополнится' })
    // Неразобранные запросы без модели так и лежат: галочка у Чистильщика была бы неправдой
    const left = { ...panel().cleanup!, spentUsd: 0.3, left: 35 }
    const steps = round({ pour: ['skip'], clean: ['done', 'проверено 0, убрано 0'], demand: ['skip'], results: ['skip'], drafts: ['skip'] })
    const lying = (by: typeof steps, cleanup = left) => source({ f: { ...f, cleanup: { total: 3340, left: 35, hidden: 131 } }, drafts: drafts({ pending: [], globalOut: true }), panel: panel({ cleanup }), steps: by })
    expect(page(lying(steps)).plan).toMatchObject({ clean: 'fail', drafts: 'fail' })
    expect(page(lying(steps)).words.cleaner?.now).toBe('Непроверенных запросов: 35. Общий бюджет ИИ кончился — разобрать нечем')
    expect(page(lying(steps, { ...left, left: 0 })).plan.clean).toBe('done')
    // Чистит другая вкладка: здесь шаг пропущен, утренняя запись в журнале есть, а запросы лежат
    const elsewhere = lying(round({ pour: ['skip'], clean: ['skip'], demand: ['skip'], results: ['skip'], drafts: ['skip'] }), { ...left, log: [{ ...left.log[0]!, task: 'cleanup', status: 'done', at: at('05:13') }] })
    expect(page(elsewhere).plan.clean).toBe('fail')
    // Хватает — ни слова про него
    expect(page(source({ drafts: drafts({ pending: [] }) }))).toMatchObject({ mode: 'done', link: null, money: { out: false } })
    // Нет и ключа модели — сначала ключ
    expect(page(source({ f: { writer: { ...f.writer, key: false } }, drafts: drafts({ key: false, globalOut: true }) }))).toMatchObject({ line: 'Писатель не пишет: нужен ключ модели', link: { to: '/admin/ai' } })
  })
  it('денег или ключа нет — обход шаг пропустил, а на доске это крестик, а не «нечего делать»', () => {
    const broke = panel({ cleanup: { ...panel().cleanup!, spentUsd: 10 } })
    expect(page(source({ panel: broke })).plan).toEqual({ pour: 'done', clean: 'skip', demand: 'done', results: 'skip', drafts: 'fail' })
    expect(page(source({ panel: panel({ key: 'no-key' }) })).plan).toEqual({ pour: 'fail', clean: 'skip', demand: 'done', results: 'skip', drafts: 'done' })
    // Черновик успели написать до того, как деньги кончились, — он готов
    expect(page(source({ panel: broke, steps: round({ pour: ['skip'], clean: ['skip'], demand: ['skip'], results: ['skip'], drafts: ['done', 'готово: 1 черновик'] }) })).plan.drafts).toBe('done')
    // Главный до шага ещё не дошёл — рано
    expect(page(source({ panel: broke, steps: teamSteps() })).plan.drafts).toBe('wait')
    // Роботы идут за настоящими шагами: пропущенный — не сбой
    expect(libraryLive(source({ panel: broke })).fail.drafts).toBe(false)
  })
  it('шаг не вышел — чей он и причина из плана', () => {
    const p = page(source({ steps: round({ pour: ['skip'], clean: ['fail', 'модель не ответила'], demand: ['skip'], results: ['skip'], drafts: ['skip'] }) }))
    expect(p).toMatchObject({ mode: 'failed', failed: 'cleaner', line: 'Чистильщик не разобрал запросы', words: { cleaner: { now: 'Не получилось: модель не ответила', next: 'Попробую снова в следующий обход' } }, now: { text: 'Не получилось: модель не ответила', next: 'Чистильщик попробует снова в следующий обход' } })
  })
  it('нет ключа — почта не приходит, труба закрыта; робот не виноват', () => {
    expect(page(source({ panel: panel({ key: 'no-key' }) }))).toMatchObject({ mode: 'failed', noKey: true, failed: null, line: 'Почта не приходит: нужен ключ Search Console', now: null })
  })
  it('нет ключа модели — Писатель объясняет и зовёт на «Модели ИИ»', () => {
    const f = { writer: { ...facts().writer!, key: false } }
    const p = page(source({ f, drafts: drafts({ key: false }) }))
    expect(p).toMatchObject({ mode: 'failed', failed: 'writer', line: 'Писатель не пишет: нужен ключ модели', link: { text: 'Открыть «Модели ИИ» →', to: '/admin/ai' }, plan: { drafts: 'fail' } })
    expect(p.now).toEqual({ text: 'Нет ключа ИИ — без него не пишу', next: 'Писатель проснётся, когда появится ключ на «Модели ИИ»' })
    // Деньги тоже кончились — причина та же, что в облаке
    expect(page(source({ f, drafts: drafts({ key: false }), panel: panel({ cleanup: { ...panel().cleanup!, spentUsd: 10 } }) })).line).toBe('Писатель не пишет: нужен ключ модели')
    // Без почты писать не по чему: сначала ключ Search Console
    expect(page(source({ f, drafts: drafts({ key: false }), panel: panel({ key: 'no-key' }) }))).toMatchObject({ failed: null, line: 'Почта не приходит: нужен ключ Search Console', link: null })
    // Пока черновики не прочитаны, про ключ неизвестно
    expect(page(source({ drafts: null })).mode).toBe('waiting')
  })
  it('сбой был раньше сегодня, шаг уже прошёл — только лампочка', () => {
    const p = page(source({ f: { failed: { cleaner: 0, counter: 1, checker: 0, writer: 0 } } }))
    expect(p).toMatchObject({ mode: 'waiting', failed: 'counter' })
  })
})

describe('что на сцене', () => {
  it('пилюля и доска идут за роботом: он ещё чистит, а на сервере уже считают', () => {
    const s = source({ running: true, steps: round({ pour: ['done'], clean: ['done'], demand: ['done'], results: ['run'] }) })
    const p = page(s, { job: 'clean', later: ['demand', 'results'], words: { cleaner: { now: 'Разбираю 38 новых запросов: мусор — прочь', next: 'Потом — спать до следующего налива' } } })
    expect(p).toMatchObject({ mode: 'tour', tone: 'run', pill: 'Идёт обход · 2 из 5', plan: { pour: 'done', clean: 'run', demand: 'wait', results: 'wait', drafts: 'wait' } })
    expect(flat(p.line)).toBe('Чистильщик разбирает 38 новых запросов')
    expect(p.now?.next).toBe('Потом — спать до следующего налива')
  })
  it('числа на табличках — сразу из базы', () => {
    expect(page(source(), { job: 'pour' }).counts).toEqual({ phrases: 3640, shopping: 190, demand: 151, words: 1, rules: 4, stops: 102, gold: 6, examples: 2, approved: 11, banners: 0 })
  })
  it('«Фразы для баннеров» — всё, чему Дизайнер учится; «Больше не предлагать» не в счёт', () => {
    expect(page(source({ banners: { ...emptyShelf(), found: [TRICK], taken: [TRICK, TRICK], liked: ['Накорми меня!'], rejected: ['Мир игр ждёт'] } })).counts.banners).toBe(4)
  })
  it('сколько запросов, облако не говорит — строка без числа', () => {
    expect(page(source(), { job: 'clean', words: { cleaner: { now: 'Разбираю новые запросы', next: '' } } }).line).toBe('Чистильщик разбирает новые запросы')
    expect(page(source(), { job: 'results', words: { checker: { now: 'Сравниваю место', next: '' } } }).line).toBe('Проверяющий сравнивает место в Google')
  })
  it('какой черновик из скольких пишет Писатель и у скольких текстов смотрит место Проверяющий', () => {
    expect(page(source(), { job: 'drafts', words: { writer: { now: 'Пишу 2-й черновик из 5 за сегодня', next: '' } } }).line).toBe('Писатель пишет 2-й черновик из 5')
    expect(flat(page(source(), { job: 'results', words: { checker: { now: 'Сравниваю место в Google до и после у 3 текстов', next: '' } } }).line)).toBe('Проверяющий сравнивает место у 3 текстов')
  })
  it('нажали кнопку, а не обход, — «Идёт почта», «Идёт чистка»', () => {
    expect(page(source(), { job: 'pour', byHand: true }).pill).toBe('Идёт почта')
    expect(page(source(), { job: 'clean', byHand: true }).pill).toBe('Идёт чистка')
    expect(page(source(), { job: 'drafts', byHand: true }).pill).toBe('Идёт работа')
  })
  it('гость: кто пришёл и что несёт; доска остаётся своей', () => {
    const p = page(source(), { job: 'describe' })
    expect(p).toMatchObject({ mode: 'guests', pill: 'Пришли гости', line: 'Описатель забирает новые слова, правила и эталоны', plan: { clean: 'skip' }, words: { describer: { now: 'Беру новые слова, ваши правила и эталоны' } } })
  })
})

describe('доска, когда страницу открыли второй раз за день', () => {
  const logged = (...log: [task: string, at: string, status?: 'done' | 'failed' | 'skipped'][]) => ({
    ...panel().cleanup!,
    log: log.map(([task, when, status = 'done']) => ({ at: when, task, status, summary: '', costUsd: 0 })),
  })
  it('сегодня сделано — галочка, хотя обход шаг пропустил', () => {
    const p = panel({ cleanup: logged(['draft', at('05:14')], ['result', at('05:14')], ['demand', at('05:13')], ['cleanup', at('05:13')]) })
    expect(page(source({ panel: p })).plan).toEqual({ pour: 'done', clean: 'done', demand: 'done', results: 'done', drafts: 'done' })
  })
  it('сделано вчера, не вышло или пропущено — прочерк', () => {
    const p = panel({
      refresh: { ...panel().refresh!, at: at('22:40', '2026-12-22') },
      cleanup: logged(['cleanup', at('05:13', '2026-12-22')], ['demand', at('05:13'), 'failed'], ['result', at('05:14'), 'skipped']),
    })
    expect(page(source({ panel: p })).plan).toEqual({ pour: 'skip', clean: 'skip', demand: 'skip', results: 'skip', drafts: 'skip' })
  })
  it('сегодня — по Алматы, а не по Гринвичу', () => {
    // 19:30 по Гринвичу 22-го — в Алматы уже 23-е
    expect(page(source({ panel: panel({ cleanup: logged(['cleanup', '2026-12-22T19:30:00Z']) }) })).plan.clean).toBe('done')
    expect(page(source({ panel: panel({ cleanup: logged(['cleanup', '2026-12-22T18:30:00Z']) }) })).plan.clean).toBe('skip')
  })
  it('шаг ещё не начинался или идёт — утренняя запись его не закрывает', () => {
    const p = panel({ cleanup: logged(['cleanup', at('05:13')], ['draft', at('05:14')]) })
    expect(page(source({ panel: p, running: true, steps: round({ pour: ['skip'], clean: ['run'] }) })).plan).toMatchObject({ pour: 'done', clean: 'run', drafts: 'wait' })
  })
})

describe('libraryLive — кто работает на самом деле', () => {
  it('по шагу обхода', () => {
    const live = libraryLive(source({ running: true, steps: round({ pour: ['done'], clean: ['run', '38 новых запросов'] }) }))
    expect(live.busy).toMatchObject({ pour: false, clean: true, demand: false, results: false, drafts: false, words: false, paid: false, describe: false })
    expect(live).toMatchObject({ round: true, rest: { mode: 'tour', failed: null, away: [] } })
  })
  it('по лицу робота: чистит другая вкладка, обхода здесь нет', () => {
    const live = libraryLive(source({ f: { busy: { ...idle, cleaning: true } } }))
    expect(live).toMatchObject({ round: false, busy: { clean: true, drafts: false } })
    expect(libraryLive(source({ f: { busy: { ...idle, writing: true } } })).busy.drafts).toBe(true)
  })
  it('гости — по шагам «Умного закупа»; пропущенный шаг никого не зовёт', () => {
    expect(libraryLive(source({ buy: buying({ serp: 'done' }) })).busy).toMatchObject({ words: true, paid: false, describe: true })
    expect(libraryLive(source({ buy: buying({ demand: 'done', serp: 'run' }) })).busy).toMatchObject({ words: false, paid: true, describe: false })
    expect(libraryLive(source({ buy: buying({ serp: 'skip', demand: 'run' }) })).busy).toMatchObject({ words: false, paid: false, describe: false })
  })
  it('неразобранные фразы в «Студии» зовут Дизайнера', () => {
    const shelf = { ...emptyShelf(), taken: [TRICK], liked: ['Накорми меня!'] }
    expect(libraryLive(source()).busy.banners).toBe(false)
    expect(libraryLive(source({ banners: shelf })).busy.banners).toBe(false)
    expect(libraryLive(source({ banners: { ...shelf, found: [TRICK] } })).busy.banners).toBe(true)
    expect(page(source({ banners: shelf }), { job: 'banners' })).toMatchObject({ mode: 'guests', line: 'Дизайнер несёт новые фразы из «Студии баннеров»', words: { designer: { now: 'Несу новые фразы на полку' } } })
  })
  it('по чему видно, что вышло', () => {
    expect(libraryLive(source()).marks).toEqual({ gsc: at('05:12'), merchant: at('05:12'), stops: 102, examples: 2, tray: 3 })
  })
  it('на совете троих нет дома', () => {
    expect(libraryLive(source({ atCouncil: true })).rest).toEqual({ mode: 'council', failed: null, away: ['main', 'counter', 'checker'] })
  })
  it('сломался шаг — робот названный; нет ключа — никто', () => {
    expect(libraryLive(source({ steps: round({ demand: ['fail', 'нет связи'] }) }))).toMatchObject({ fail: { demand: true, clean: false }, rest: { mode: 'failed', failed: 'counter' } })
    expect(libraryLive(source({ panel: panel({ key: 'no-key' }) })).rest).toMatchObject({ mode: 'failed', failed: null })
  })
})

describe('журнал и дорога', () => {
  it('сколько товаров Merchant Center не допустил — для карточки трубы', () => {
    expect(page(source()).denied).toBe(3)
    expect(page(source({ panel: panel({ merchant: 'not-installed' }) })).denied).toBe(0)
  })
  it('все товары допущены к показу — про это молчим', () => {
    const log = libraryLog(panel({ merchant: { ...panel().merchant as any, notEligible: 0 } }), NOW)
    expect(flat(log.find(l => l.text.startsWith('Почта Merchant'))!.text)).toBe('Почта Merchant Center: 190 товаров, 42 010 показов в «Покупках»')
  })
  it('записи агента вместе с двумя почтами, свежие первыми', () => {
    const log = libraryLog(panel({ refresh: { ...panel().refresh!, at: at('05:10') }, merchant: { ...panel().merchant as any, at: at('05:11') } }), NOW)
    expect(log.map(l => [l.who, l.at])).toEqual([['writer', 'сегодня, 05:14'], ['counter', 'сегодня, 05:13'], ['main', 'сегодня, 05:11'], ['main', 'сегодня, 05:10'], ['cleaner', 'вчера, 05:13']])
    expect(flat(log[2]!.text)).toBe('Почта Merchant Center: 190 товаров, 42 010 показов в «Покупках», не допущено к показу — 3')
    expect(flat(log[3]!.text)).toBe('Почта из Google: 3 640 запросов по 512 страницам, новых — 38')
  })
  it('задача, которой библиотека не знает, — у Главного; знаний нет — пусто', () => {
    const cleanup = { ...panel().cleanup!, log: [{ at: at('05:00'), task: 'council', status: 'done' as const, summary: 'Совет', costUsd: 0 }] }
    expect(libraryLog(panel({ cleanup, refresh: null, merchant: null }), NOW)).toMatchObject([{ who: 'main', text: 'Совет' }])
    expect(libraryLog(null, NOW)).toEqual([])
  })
  it('в карточке робота — три последних его дела', () => {
    const log = Array.from({ length: 9 }, (_, i) => ({ at: `${i}`, who: i % 2 ? 'writer' as const : 'cleaner' as const, text: `${i}`, cost: 0 }))
    expect(libraryDeeds(log, 'writer').map(d => d.text)).toEqual(['1', '3', '5'])
    expect(libraryDeeds(log, 'assessor')).toEqual([])
  })
  it('дорога: четвёртый шаг — ваш, «мало показов» — к «без изменений»', () => {
    const p = page(source({ panel: panel({ flow: { ...panel().flow!, verdicts: { 'better': 2, 'same': 3, 'worse': 1, 'no-data': 4 } } }) }))
    expect(p.road).toEqual({ today: 2, perDay: 5, pending: 3, waiting: 5, better: 2, same: 7, worse: 1 })
    const road = libraryRoad(p.road)
    expect(road.map(r => flat(r.note))).toEqual(['', '', 'сегодня 2 из 5', 'ждут: 3', 'в пути: 5', 'поднял 2 · без изменений 7 · хуже 1'])
    expect(road.filter(r => r.you).map(r => r.n)).toEqual([4])
    expect(libraryRoad(null).every(r => !r.note)).toBe(true)
    expect(libraryRoad({ ...p.road, better: 0, same: 0, worse: 0 })[5]!.note).toBe('пока нет')
  })
})

describe('книги, папки и «было — стало»', () => {
  it('на закладке — день одобрения: срок минус 28 дней; пора проверять — у кого срок настал', () => {
    const p = page(source())
    expect(p.dates).toEqual(['25 ноя', '15 дек'])
    expect(p.due).toBe('25 ноя')
  })
  it('на корешках — самые большие числа спроса; сервер их не прислал — пусто', () => {
    expect(page(source()).numbers.map(flat)).toEqual(['1 900', '1 300', '880'])
    expect(page(source({ panel: panel({ demand: { phrases: 5, withVolume: 2 } }) })).numbers).toEqual([])
  })
  it('последний, кто поднял страницу; никого — ничего', () => {
    expect(page(source()).verdict).toEqual({ was: 'было 14-е место', now: 'стало 9-е' })
    // Неполный итог (jsonb в базе) страницу не гасит
    const checked = drafts().results!.checked.map(r => ({ ...r, result: {} as never }))
    expect(page(source({ drafts: drafts({ results: { ...drafts().results!, checked } }) })).verdict).toBeNull()
    expect(page(source({ drafts: drafts({ results: null }) })).verdict).toBeNull()
  })
  it('лампа свежести: почта сегодня — горит, почты нет — погасла', () => {
    const p = page(source({ panel: panel({ merchant: null }) }))
    expect(p.lamp.gsc).toBeGreaterThan(0.95)
    expect(p.lamp.merchant).toBe(0)
  })
  it('время — Алматы', () => {
    expect(page(source())).toMatchObject({ hour: 10, minute: 5 })
    expect(libraryPage(source(), LIBRARY_QUIET, new Date('2026-12-22T19:07:00Z'))).toMatchObject({ hour: 0, minute: 7 })
  })
})

describe('десятая полка', () => {
  it('этажом ниже зала: Дизайнер идёт к ней без лифта', () => {
    for (const layout of [LIBRARY_DESK, LIBRARY_PHONE]) {
      expect(new LibraryStage(layout, () => {}).bots.designer).toMatchObject({ floor: 0, y: layout.floor[0]!.y, shown: false })
      expect(libraryPath(layout, 'designer', 'banners').d.match(/H/g)).toHaveLength(1)
      expect(libraryPath(layout, 'assessor', 'words').d.match(/H/g)).toHaveLength(2)
    }
  })
})

describe('подписи труб', () => {
  const tag = (layout: typeof LIBRARY_DESK | typeof LIBRARY_PHONE, s: LibrarySource, id = 'gsc') =>
    libraryView(layout, new LibraryStage(layout, () => {}), page(s), { shelf: null, robot: null }).tags.find(t => t.id === id)!.text
  it('старая почта: на телефоне месяц — тремя буквами, целиком не помещается', () => {
    const old = source({ panel: panel({ refresh: { ...panel().refresh!, at: at('05:12', '2026-11-28') } }) })
    expect(tag(LIBRARY_DESK, old)).toEqual(['28 ноября, 05:12'])
    expect(tag(LIBRARY_PHONE, old)).toEqual(['28 ноя, 05:12'])
    expect(tag(LIBRARY_PHONE, source())).toEqual(['сегодня, 05:12'])
  })
  it('фразы спроса — тысячи с пробелом, как на табличках', () => {
    const many = source({ panel: panel({ demand: { phrases: 4795, withVolume: 1661, top: [33100] } }) })
    expect(tag(LIBRARY_DESK, many, 'dfs').map(flat)).toEqual(['1 661 из 4 795 фраз с цифрой'])
    expect(tag(LIBRARY_PHONE, many, 'dfs').map(flat)).toEqual(['1 661 из 4 795', 'с цифрой'])
    // Пятизначные на телефоне вылезали из таблички на 4–11 px
    const more = source({ panel: panel({ demand: { phrases: 24795, withVolume: 12661, top: [33100] } }) })
    expect(tag(LIBRARY_DESK, more, 'dfs').map(flat)).toEqual(['12 661 из 24 795 фраз с цифрой'])
    expect(tag(LIBRARY_PHONE, more, 'dfs').map(flat)).toEqual(['12 661 из', '24 795 фраз'])
  })
})

describe('когда обновилась полка', () => {
  it('у семи полок — своё время, у «Цифр спроса» и «Золотых эталонов» его нет', () => {
    expect(libraryUpdated(source(), NOW)).toEqual({
      phrases: 'сегодня, 05:12',
      shopping: 'сегодня, 05:12',
      words: 'вчера, 10:20',
      rules: '14 декабря, 21:40',
      stops: 'сегодня, 05:13',
      examples: '16 декабря, 05:14',
      approved: '15 декабря, 20:12',
    })
  })
  it('ничего ещё нет — пусто', () => {
    expect(libraryUpdated({ panel: null, drafts: null, words: null }, NOW)).toEqual({})
  })
})

describe('слова в облаке', () => {
  it('здесь не «пьют», а принимают почту', () => {
    const f = { gsc: { key: true, stale: true, at: null }, merchantStale: true, busy: { ...idle, pouring: true } }
    const s = source({ f, running: true, steps: round({ pour: ['run', 'Search Console и Merchant Center'] }) })
    expect(libraryWords(s.view).main?.now).toBe('Принимаю почту: Search Console')
  })
  it('«work» — только те, кто работает прямо сейчас', () => {
    const s = source({ f: { busy: { ...idle, cleaning: true }, cleanup: { total: 3640, left: 38, hidden: 102 } } })
    expect(Object.keys(libraryWords(s.view, 'work'))).toEqual(['cleaner'])
    expect(Object.keys(libraryWords(s.view))).toEqual(['main', 'cleaner', 'counter', 'checker', 'writer'])
  })
})
