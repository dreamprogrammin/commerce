import type { TeamFacts, TeamStep, TeamStepId } from '../../utils/aiAgentTeam'
import { describe, expect, it } from 'vitest'
import { TEAM_STEPS, teamFailures, teamPourOf, teamSteps, teamView, teamWork } from '../../utils/aiAgentTeam'

/**
 * «Прокачать ИИ», команда агентов (7.12.2026): Главный по очереди будит тех, у
 * кого есть работа; у каждого робота — настроение и облако «думаю / дальше»
 * только по живым цифрам.
 */

const now = new Date('2026-12-20T06:00:00Z')
const n = (v: number) => v.toLocaleString('ru-RU')

function facts(over: Partial<TeamFacts> = {}): TeamFacts {
  return {
    gsc: { key: true, stale: false, at: '2026-12-20T03:20:00Z' },
    merchantStale: false,
    cleanup: { total: 3151, left: 0, hidden: 37 },
    demand: { due: false, products: 180, withVolume: 45 },
    results: { due: 0, waiting: 3, nextDay: '2027-01-09', key: true, lastBetter: null },
    writer: { key: true, spentUsd: 1.2, budgetUsd: 10, globalOut: false, today: 2, perDay: 5, pending: 0, queue: 13, next: { kind: 'category', name: 'Машинки', page: '/catalog/mashinki', impressions: 509, position: 24.3, demand: 13200 }, failing: false },
    know: { phrases: 3151, shopping: 58, rules: 3, examples: 1 },
    failed: { cleaner: 0, counter: 0, checker: 0, writer: 0 },
    busy: { pouring: false, cleaning: false, counting: false, checking: false, writing: false },
    ...over,
  }
}
const writer = (over: Partial<NonNullable<TeamFacts['writer']>>) => facts({ writer: { ...facts().writer!, ...over } })
const robot = (f: TeamFacts, id: string, steps: TeamStep[] = teamSteps()) => teamView(f, steps, now).agents.find(a => a.id === id)!
function stepsWith(set: Partial<Record<TeamStepId, [TeamStep['status'], string?]>>): TeamStep[] {
  return teamSteps().map(s => set[s.id] ? { ...s, status: set[s.id]![0], note: set[s.id]![1] ?? null } : s)
}

describe('teamWork — у кого есть работа', () => {
  it('налив: старое — пить, что именно; свежее — когда налито; без ключа — почему', () => {
    expect(teamWork(facts({ gsc: { key: true, stale: true, at: null } }), 'pour')).toEqual({ has: true, why: 'Search Console' })
    expect(teamWork(facts({ gsc: { key: true, stale: true, at: null }, merchantStale: true }), 'pour')).toEqual({ has: true, why: 'Search Console и Merchant Center' })
    expect(teamWork(facts({ merchantStale: true }), 'pour')).toEqual({ has: true, why: 'Merchant Center' })
    const fresh = teamWork(facts(), 'pour')
    expect(fresh.has).toBe(false)
    expect(fresh.why).toMatch(/^свежее — налито 20 декабря.*08:20$/)
    expect(teamWork(facts({ gsc: { key: false, stale: false, at: null } }), 'pour')).toEqual({ has: false, why: 'нет ключа Search Console' })
  })
  it('чистка — когда есть непроверенные', () => {
    expect(teamWork(facts({ cleanup: { total: 3151, left: 120, hidden: 37 } }), 'clean')).toEqual({ has: true, why: '120 новых запросов' })
    expect(teamWork(facts({ cleanup: { total: 3151, left: 1, hidden: 37 } }), 'clean').why).toBe('1 новый запрос')
    expect(teamWork(facts(), 'clean')).toEqual({ has: false, why: 'нечего — все запросы проверены' })
    expect(teamWork(facts({ cleanup: null }), 'clean')).toEqual({ has: false, why: 'нужна миграция' })
  })
  it('чистка по лёгкой сводке (8.12.2026): сколько, неизвестно, но налив был позже чистки — работа есть', () => {
    expect(teamWork(facts({ cleanup: { total: 3151, left: null, hidden: 37 } }), 'clean')).toEqual({ has: true, why: 'новые запросы после налива' })
    const c = robot(facts({ cleanup: { total: 3151, left: null, hidden: 37 } }), 'cleaner')
    expect(c).toMatchObject({ mood: 'ready', label: 'ждёт очереди', think: 'После налива есть непроверенные запросы', next: 'Почищу, когда Главный разбудит' })
    const noKey = robot(facts({ cleanup: { total: 3151, left: null, hidden: 37 }, writer: { ...facts().writer!, key: false } }), 'cleaner')
    expect(noKey).toMatchObject({ mood: 'sleep', think: 'После налива есть непроверенные запросы — без ключа ИИ их не разобрать' })
  })
  it('черновики по лёгкой сводке: длина очереди неизвестна — не повод не писать, пустую назовёт сервер', () => {
    const f = writer({ queue: null, next: null })
    expect(teamWork(f, 'drafts')).toEqual({ has: true, why: 'сегодня ещё 3 из 5' })
    expect(robot(f, 'writer')).toMatchObject({ mood: 'ready', label: 'готов писать', think: 'Возьму следующую страницу из очереди' })
    expect(teamWork(writer({ queue: 0, next: null }), 'drafts')).toEqual({ has: false, why: 'очередь пуста' })
  })
  it('спрос — раз в день', () => {
    expect(teamWork(facts({ demand: { due: true, products: 180, withVolume: 45 } }), 'demand')).toEqual({ has: true, why: 'сегодня ещё не считал' })
    expect(teamWork(facts(), 'demand')).toEqual({ has: false, why: 'сегодня уже посчитан' })
    expect(teamWork(facts({ demand: null }), 'demand')).toEqual({ has: false, why: 'нужна миграция' })
  })
  it('итоги — когда у текстов прошло 4 недели и есть ключ Search Console', () => {
    const r = facts().results!
    expect(teamWork(facts({ results: { ...r, due: 2 } }), 'results')).toEqual({ has: true, why: 'у 2 текстов прошло 4 недели' })
    expect(teamWork(facts({ results: { ...r, due: 1 } }), 'results').why).toBe('у 1 текста прошло 4 недели')
    expect(teamWork(facts(), 'results')).toEqual({ has: false, why: 'ближайший итог 9 января' })
    expect(teamWork(facts({ results: { ...r, waiting: 0, nextDay: null } }), 'results')).toEqual({ has: false, why: 'проверять нечего' })
    expect(teamWork(facts({ results: { ...r, due: 2, key: false } }), 'results')).toEqual({ has: false, why: 'нет ключа Search Console' })
    expect(teamWork(facts({ results: null }), 'results')).toEqual({ has: false, why: 'нужна миграция' })
  })
  it('черновики: ключ → деньги → сбои → лимит дня → очередь', () => {
    expect(teamWork(facts(), 'drafts')).toEqual({ has: true, why: 'сегодня ещё 3 из 5' })
    expect(teamWork(writer({ key: false, today: 5 }), 'drafts')).toEqual({ has: false, why: 'нет ключа ИИ' })
    expect(teamWork(writer({ spentUsd: 10, today: 5 }), 'drafts')).toEqual({ has: false, why: 'бюджет на месяц кончился' })
    // Общий бюджет ИИ (23.12.2026): свой расход мал, а писать не на что
    expect(teamWork(writer({ globalOut: true, spentUsd: 0.3 }), 'drafts')).toEqual({ has: false, why: 'общий бюджет ИИ кончился' })
    expect(teamWork(writer({ failing: true, today: 5 }), 'drafts')).toEqual({ has: false, why: 'модель сегодня сбоила' })
    expect(teamWork(writer({ today: 5, queue: 0 }), 'drafts')).toEqual({ has: false, why: 'на сегодня всё: 5 из 5' })
    expect(teamWork(writer({ queue: 0 }), 'drafts')).toEqual({ has: false, why: 'очередь пуста' })
    expect(teamWork(facts({ writer: null }), 'drafts')).toEqual({ has: false, why: 'нужна миграция' })
  })
})

describe('teamView — роботы', () => {
  it('писатель: пишет → нет ключа → нет денег → сбои → лимит (ждёт вас, если есть на одобрении) → пустая очередь → готов', () => {
    expect(robot(writer({ key: false }), 'writer')).toMatchObject({ mood: 'sleep', label: 'спит', think: 'Нет ключа ИИ — без него не пишу', next: 'Проснусь, когда появится ключ на «Модели ИИ»', link: { to: '/admin/ai' } })
    // Пишет и тогда, когда ключа уже нет: аренда на сервере — правда о том, что идёт сейчас
    expect(robot({ ...writer({ key: false }), busy: { ...facts().busy, writing: true } }, 'writer')).toMatchObject({ mood: 'type', label: 'пишет', think: 'Пишу 3-й черновик из 5 за сегодня', next: 'Готовый — к вам на одобрение' })
    expect(robot(writer({ spentUsd: 10 }), 'writer')).toMatchObject({ mood: 'sleep', think: 'Деньги на декабрь кончились: $10,00 из $10,00', next: 'Проснусь 1 января' })
    expect(robot(writer({ globalOut: true, spentUsd: 0.3 }), 'writer')).toMatchObject({ mood: 'sleep', label: 'спит', think: 'Общий бюджет ИИ кончился — писать не на что', next: 'Проснусь, когда бюджет пополнится', link: { to: '/admin/services', text: 'Открыть «Платные сервисы»' } })
    expect(robot({ ...writer({ failing: true }), failed: { cleaner: 0, counter: 0, checker: 0, writer: 3 } }, 'writer')).toMatchObject({ mood: 'sleep', failed: true, think: 'Модель сегодня сбоила — больше не пробую', next: 'Продолжу завтра' })
    expect(robot(writer({ today: 5, pending: 4 }), 'writer')).toMatchObject({ mood: 'wait', label: 'ждёт вас', think: 'Жду вас: 4 черновика на одобрении', next: 'Завтра — следующие 5', link: { to: '/admin/ai-drafts' } })
    expect(robot(writer({ today: 5 }), 'writer')).toMatchObject({ mood: 'sleep', think: 'На сегодня всё: 5 из 5', next: 'Завтра — следующие 5' })
    expect(robot(writer({ queue: 0, next: null }), 'writer')).toMatchObject({ mood: 'sleep', think: 'Очередь пуста: нет страниц на 8–25 месте от 30 показов' })
    expect(robot(writer({ queue: 0, next: null, pending: 1 }), 'writer')).toMatchObject({ mood: 'wait', think: 'Жду вас: 1 черновик на одобрении' })
    expect(robot(facts(), 'writer')).toMatchObject({ mood: 'ready', label: 'готов писать', failed: false, think: 'Следующая — «Машинки»: 509 показов, 24-е место', next: 'Сегодня ещё 3 из 5' })
    expect(robot(facts(), 'writer').link).toBeUndefined()
    expect(robot(writer({ pending: 2 }), 'writer')).toMatchObject({ mood: 'ready', next: 'Сегодня ещё 3 из 5; ждут вас: 2', link: { to: '/admin/ai-drafts' } })
  })
  it('чистильщик: метёт → ждёт очереди → спит; лампа — сбой сегодня', () => {
    const left = facts({ cleanup: { total: 3151, left: 120, hidden: 37 } })
    expect(robot({ ...left, busy: { ...left.busy, cleaning: true } }, 'cleaner')).toMatchObject({ mood: 'clean', label: 'метёт', think: 'Разбираю 120 новых запросов: мусор и чужие магазины — в «Не использовать»' })
    expect(robot(left, 'cleaner')).toMatchObject({ mood: 'ready', label: 'ждёт очереди', think: 'Непроверенных запросов: 120', next: 'Почищу, когда Главный разбудит' })
    // Правила уже прошли — остальное разбирает модель: без ключа не обещать «почищу»
    expect(robot({ ...left, writer: writer({ key: false }).writer }, 'cleaner')).toMatchObject({ mood: 'sleep', label: 'спит', think: 'Непроверенных запросов: 120 — без ключа ИИ их не разобрать', next: 'Проснусь, когда появится ключ на «Модели ИИ»', link: { to: '/admin/ai' } })
    // Денег нет — то же самое: чьих, говорит прямо
    expect(robot({ ...left, writer: writer({ globalOut: true }).writer }, 'cleaner')).toMatchObject({ mood: 'sleep', label: 'спит', think: 'Непроверенных запросов: 120. Общий бюджет ИИ кончился — разобрать нечем', next: 'Проснусь, когда бюджет пополнится', link: { to: '/admin/services' } })
    expect(robot({ ...left, writer: writer({ spentUsd: 10 }).writer }, 'cleaner')).toMatchObject({ mood: 'sleep', label: 'спит', think: 'Непроверенных запросов: 120. Деньги на декабрь кончились — разобрать нечем', next: 'Проснусь 1 января' })
    expect(robot(facts(), 'cleaner')).toMatchObject({ mood: 'sleep', label: 'спит', failed: false, think: `Проверены все запросы: ${n(3151)}, в «Не использовать» убрал 37`, next: 'Проснусь, когда Главный нальёт новые запросы' })
    expect(robot(facts({ failed: { cleaner: 1, counter: 0, checker: 0, writer: 0 } }), 'cleaner').failed).toBe(true)
  })
  it('счётчик спроса: считает → ждёт очереди → спит; без цифр — что вместо них', () => {
    const due = facts({ demand: { due: true, products: 180, withVolume: 45 } })
    expect(robot({ ...due, busy: { ...due.busy, counting: true } }, 'counter')).toMatchObject({ mood: 'count', label: 'считает' })
    expect(robot(due, 'counter')).toMatchObject({ mood: 'ready', label: 'ждёт очереди', think: 'Сегодня спрос ещё не пересчитан' })
    expect(robot(facts(), 'counter')).toMatchObject({ mood: 'sleep', think: 'У 45 из 180 товаров есть цифра спроса', next: 'Пересчитаю завтра' })
    expect(robot(facts({ demand: { due: false, products: 180, withVolume: 0 } }), 'counter').think).toBe('Цифр спроса нет — Писатель смотрит на показы в Google')
  })
  it('проверяющий: проверяет → ждёт очереди → радуется неделю после «поднял» → спит', () => {
    const r = facts().results!
    const due = facts({ results: { ...r, due: 2 } })
    expect(robot({ ...due, busy: { ...due.busy, checking: true } }, 'checker')).toMatchObject({ mood: 'check', label: 'проверяет', think: 'Сравниваю место в Google до и после у 2 текстов' })
    expect(robot(due, 'checker')).toMatchObject({ mood: 'ready', think: 'У 2 текстов прошло 4 недели', next: 'Проверю, когда Главный разбудит' })
    expect(robot(facts({ results: { ...r, lastBetter: { name: 'Толокары', at: '2026-12-18T05:00:00Z' } } }), 'checker')).toMatchObject({ mood: 'happy', label: 'радуется', think: 'Ура! Страница «Толокары» поднялась в Google — текст в образцы', next: 'Следующий итог — 9 января' })
    expect(robot(facts({ results: { ...r, lastBetter: { name: 'Толокары', at: '2026-12-10T05:00:00Z' } } }), 'checker')).toMatchObject({ mood: 'sleep', think: 'На сайте 3 текста — жду 4 недели', next: 'Следующий итог — 9 января' })
    expect(robot(facts({ results: { ...r, due: 2, key: false } }), 'checker')).toMatchObject({ mood: 'sleep', think: 'Нет ключа Search Console — проверять нечем' })
    expect(robot(facts({ results: { ...r, waiting: 0, nextDay: null } }), 'checker')).toMatchObject({ think: 'Проверять нечего — жду одобренных текстов', next: 'Проверю через 4 недели после одобрения' })
  })
  it('главный: смотрит план → пьёт → будит того, чей шаг идёт, и смотрит на него → план выполнен', () => {
    const f = facts({ cleanup: { total: 3151, left: 120, hidden: 37 } })
    const before = teamView(f, teamSteps(), now).main
    expect(before).toMatchObject({ mood: 'ready', label: 'смотрит план', target: null, think: 'Смотрю, у кого есть работа', next: 'Сначала — Чистильщик: 120 новых запросов' })
    expect(before.plan.map(p => `${p.id}:${p.status}`)).toEqual(TEAM_STEPS.map(s => `${s.id}:wait`))
    expect(before.money).toBe('Расход агента за декабрь: $1,20 из $10,00')

    const pouring = teamView({ ...f, busy: { ...f.busy, pouring: true } }, stepsWith({ pour: ['run', 'Search Console'] }), now).main
    expect(pouring).toMatchObject({ mood: 'drink', label: 'пьёт данные', target: null, think: 'Пью свежее: Search Console', next: 'Потом — Чистильщик: 120 новых запросов' })

    const waking = teamView(f, stepsWith({ pour: ['skip', 'свежее'], clean: ['run', '120 новых запросов'] }), now).main
    expect(waking).toMatchObject({ mood: 'wake', label: 'будит Чистильщика', target: 'cleaner', think: 'Бужу Чистильщика: 120 новых запросов', next: 'Потом — Писатель: сегодня ещё 3 из 5' })

    const done = teamView(facts(), stepsWith({ pour: ['skip'], clean: ['done'], demand: ['skip'], results: ['skip'], drafts: ['done', 'написано 3'] }), now).main
    expect(done).toMatchObject({ mood: 'ready', label: 'план выполнен', target: null, failed: false, think: `Я знаю ${n(3151)} запрос из Google, 58 товаров из «Покупок», 3 ваших правила, 1 образец.`, next: 'Завтра обойду всех снова — когда откроете админку' })
    expect(done.plan.find(p => p.id === 'drafts')).toMatchObject({ status: 'done', note: 'написано 3', title: 'Написать черновики' })

    const failed = teamView(facts(), stepsWith({ pour: ['fail', 'Search Console не ответил'], clean: ['skip'], demand: ['skip'], results: ['skip'], drafts: ['skip'] }), now).main
    expect(failed.failed).toBe(true)
  })
  it('роботы — в порядке обхода: Чистильщик, Счётчик спроса, Проверяющий, Писатель', () => {
    expect(teamView(facts(), teamSteps(), now).agents.map(a => `${a.id}:${a.name}`)).toEqual(['cleaner:Чистильщик', 'counter:Счётчик спроса', 'checker:Проверяющий', 'writer:Писатель'])
  })
})

describe('teamFailures', () => {
  it('сбои сегодня по задачам журнала — кому зажечь красную лампу', () => {
    expect(teamFailures([
      { task: 'cleanup', status: 'failed' },
      { task: 'draft', status: 'failed' },
      { task: 'draft', status: 'failed' },
      { task: 'draft', status: 'done' },
      { task: 'result', status: 'skipped' },
      { task: 'demand', status: 'failed' },
    ])).toEqual({ cleaner: 1, counter: 1, checker: 0, writer: 2 })
  })
})

describe('налив двух источников — общий итог шага (8.12.2026)', () => {
  it('сбой важнее всего: причина — в уведомлении', () => {
    expect(teamPourOf(['done', 'fail'])).toBe('fail')
    expect(teamPourOf(['busy', 'fail'])).toBe('fail')
  })

  it('налил хоть один — налито', () => {
    expect(teamPourOf(['done', 'busy'])).toBe('done')
    expect(teamPourOf(['fresh', 'done'])).toBe('done')
    expect(teamPourOf([null, 'done'])).toBe('done')
  })

  it('хоть один ещё наливается другой вкладкой — «налив уже идёт»', () => {
    expect(teamPourOf(['busy', 'busy'])).toBe('busy')
    expect(teamPourOf(['fresh', 'busy'])).toBe('busy')
    expect(teamPourOf(['busy', null])).toBe('busy')
  })

  it('оба уже налиты другой вкладкой — свежее', () => {
    expect(teamPourOf(['fresh', 'fresh'])).toBe('fresh')
    expect(teamPourOf(['fresh', null])).toBe('fresh')
  })
})
