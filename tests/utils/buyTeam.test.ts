import type { BuyFacts } from '../../utils/buyTeam'
import { describe, expect, it } from 'vitest'
import { BUY_STEPS, buyFailures, buyMoneyOut, buySteps, buyView, buyWork, describeCandidates, isBuyTask, isSince } from '../../utils/buyTeam'
import { markedQueries } from '../../utils/offerQueries'

/**
 * Роботы «Умного закупа» (11.12.2026): Читатель, Оценщик, Описатель. Здесь —
 * решения обхода по живым цифрам и очередь Описателя: новинки с высоким
 * спросом (лучшая фраза от 100 поисков в месяц), от частых к редким.
 */

function facts(over: Partial<BuyFacts> = {}): BuyFacts {
  return {
    channels: { total: 2, due: 1, failing: 0, failNote: null, lastAt: '2026-12-11T06:59:56Z' },
    assess: { queries: 0, guess: 0 },
    demand: { key: true, unchecked: 0, pending: false, today: false, lastAt: null },
    serp: { key: true, due: 0, today: 0, perDay: 10, failing: false },
    describe: { candidates: 0, today: 0, perDay: 5, failing: false, pending: 0 },
    key: { read: true, write: true },
    money: { spentUsd: 0, budgetUsd: 10, globalOut: false },
    busy: { collecting: false, assessing: false, checking: false, describing: false },
    failed: { reader: 0, assessor: 0, describer: 0 },
    ...over,
  }
}

describe('задачи закупа в журнале агента', () => {
  it('отличаются приставкой buy_ — их расход в своём бюджете', () => {
    expect(isBuyTask('buy_collect')).toBe(true)
    expect(isBuyTask('buy_describe')).toBe(true)
    expect(isBuyTask('draft')).toBe(false)
    expect(isBuyTask('cleanup')).toBe(false)
  })

  it('сбои дня — по роботам; чужие задачи и удачи не считаются', () => {
    const log = [
      { task: 'buy_collect', status: 'failed' },
      { task: 'buy_assess', status: 'failed' },
      { task: 'buy_demand', status: 'failed' },
      { task: 'buy_serp', status: 'failed' },
      { task: 'buy_describe', status: 'done' },
      { task: 'draft', status: 'failed' },
    ]
    expect(buyFailures(log)).toEqual({ reader: 1, assessor: 3, describer: 0 })
  })

  it('порядок обхода: сбор → запросы → спрос → выдача Google → тексты', () => {
    expect(BUY_STEPS.map(s => s.id)).toEqual(['collect', 'assess', 'demand', 'serp', 'describe'])
    expect(BUY_STEPS.find(s => s.id === 'serp')).toEqual({ id: 'serp', robot: 'assessor', title: 'Посмотреть выдачу Google' })
  })
})

describe('есть ли работа у робота', () => {
  it('читатель — только когда каналу пора и есть ключ и деньги', () => {
    expect(buyWork(facts(), 'collect').has).toBe(true)
    expect(buyWork(facts({ channels: { total: 2, due: 0, failing: 0, failNote: null, lastAt: null } }), 'collect')).toEqual({ has: false, why: 'все каналы собраны за 6 ч' })
    expect(buyWork(facts({ channels: { total: 0, due: 0, failing: 0, failNote: null, lastAt: null } }), 'collect').has).toBe(false)
    // Канал не собрался — не дёргать его при каждом открытии админки: повтор через 6 ч, причина — в облаке
    const broken = facts({ channels: { total: 2, due: 0, failing: 1, failNote: 'Посты канала больше не видны без аккаунта', lastAt: null } })
    expect(buyWork(broken, 'collect')).toEqual({ has: false, why: '1 канал не собрался — повтор через 6 ч' })
    expect(buyView(broken, buySteps()).agents[0]).toMatchObject({ mood: 'wait', think: '1 канал не собрался: Посты канала больше не видны без аккаунта', next: 'Попробую снова через 6 ч после сбоя' })
    expect(buyWork(facts({ key: { read: false, write: true } }), 'collect').why).toBe('нет ключа модели чтения')
    expect(buyWork(facts({ busy: { collecting: true, assessing: false, checking: false, describing: false } }), 'collect').why).toBe('собирает другая вкладка')
  })

  it('бюджет закупа или общий бюджет кончился — модель не зовут', () => {
    const out = facts({ money: { spentUsd: 10, budgetUsd: 10, globalOut: false }, assess: { queries: 5, guess: 0 }, describe: { candidates: 3, today: 0, perDay: 5, failing: false, pending: 0 } })
    expect(buyMoneyOut(out.money)).toBe(true)
    for (const id of ['collect', 'assess', 'describe'] as const)
      expect(buyWork(out, id)).toEqual({ has: false, why: 'бюджет закупа на месяц кончился' })
    expect(buyMoneyOut({ spentUsd: 1, budgetUsd: 10, globalOut: true })).toBe(true)
  })

  it('чей бюджет кончился — своими словами: закупа — до первого числа, общий — пока не пополнят (23.12.2026)', () => {
    const work = { channels: { ...facts().channels!, due: 2 }, assess: { queries: 5, guess: 0 }, describe: { candidates: 3, today: 0, perDay: 5, failing: false, pending: 0 } }
    const own = facts({ ...work, money: { spentUsd: 10, budgetUsd: 10, globalOut: false } })
    const shared = facts({ ...work, money: { spentUsd: 1, budgetUsd: 10, globalOut: true } })
    for (const id of ['collect', 'assess', 'describe'] as const)
      expect(buyWork(shared, id)).toEqual({ has: false, why: 'общий бюджет ИИ кончился' })
    for (const r of buyView(own, buySteps()).agents)
      expect(r).toMatchObject({ mood: 'sleep', think: 'Бюджет закупа на месяц кончился', next: 'Проснусь первого числа' })
    for (const r of buyView(shared, buySteps()).agents)
      expect(r).toMatchObject({ mood: 'sleep', think: 'Общий бюджет ИИ кончился', next: 'Проснусь, когда бюджет пополнится', link: { to: '/admin/services' } })
  })

  it('оценщик и DataForSEO: раз в день и только когда есть непроверенные фразы', () => {
    expect(buyWork(facts({ demand: { key: true, unchecked: 120, pending: false, today: false, lastAt: null } }), 'demand').has).toBe(true)
    expect(buyWork(facts({ demand: { key: true, unchecked: 120, pending: false, today: true, lastAt: null } }), 'demand'))
      .toEqual({ has: false, why: `сегодня уже проверяли; ${(120).toLocaleString('ru-RU')} фраз ждут завтра` })
    expect(buyWork(facts({ demand: { key: true, unchecked: 0, pending: false, today: false, lastAt: null } }), 'demand').has).toBe(false)
    expect(buyWork(facts({ demand: { key: false, unchecked: 50, pending: false, today: false, lastAt: null } }), 'demand').why).toBe('нет ключа DataForSEO')
    // Проверка идёт — забрать ответы можно и без ключа, и сегодня
    expect(buyWork(facts({ demand: { key: false, unchecked: 0, pending: true, today: true, lastAt: null } }), 'demand').has).toBe(true)
  })

  it('оценщик и выдача Google: до 10 фраз в день, только ходовые без свежей выдачи', () => {
    const serp = (over: Partial<NonNullable<BuyFacts['serp']>> = {}, rest: Partial<BuyFacts> = {}) =>
      facts({ serp: { key: true, due: 3, today: 0, perDay: 10, failing: false, ...over }, ...rest })
    expect(buyWork(serp(), 'serp')).toEqual({ has: true, why: '3 ходовые фразы ждут выдачи Google' })
    expect(buyWork(facts({ serp: null }), 'serp')).toEqual({ has: false, why: 'выдачи Google ещё нет в базе' })
    expect(buyWork(serp({ due: 0 }), 'serp').why).toBe('ходовых фраз без свежей выдачи нет')
    expect(buyWork(serp({ key: false }), 'serp').why).toBe('нет ключа DataForSEO')
    expect(buyWork(serp({ today: 10 }), 'serp').why).toBe('на сегодня всё: 10 из 10')
    expect(buyWork(serp({ failing: true }), 'serp').why).toBe('DataForSEO сегодня сбоил — завтра')
    expect(buyWork(serp({}, { busy: { collecting: false, assessing: false, checking: true, describing: false } }), 'serp').why).toBe('смотрит другая вкладка')
    // Бюджет модели кончился — выдача всё равно смотрится: платится с баланса DataForSEO
    expect(buyWork(serp({}, { money: { spentUsd: 10, budgetUsd: 10, globalOut: true } }), 'serp').has).toBe(true)
  })

  it('облако Оценщика: ждёт выдачи, смотрит, на сегодня всё; Главный будит его на выдачу', () => {
    const quiet = { channels: { total: 2, due: 0, failing: 0, failNote: null, lastAt: null } }
    const ready = facts({ ...quiet, serp: { key: true, due: 3, today: 0, perDay: 10, failing: false } })
    expect(buyView(ready, buySteps()).agents[1]).toMatchObject({ mood: 'ready', think: '3 ходовые фразы ждут выдачи Google', next: 'Посмотрю — до 10 фраз в день, $0,002 за фразу' })
    expect(buyView(ready, buySteps()).main.next).toBe('Сначала — Оценщик: 3 ходовые фразы ждут выдачи Google')
    const running = buySteps().map(s => s.id === 'serp' ? { ...s, status: 'run' as const, note: '«робот собака» — из 10 магазинов 7' } : s)
    expect(buyView(ready, running).agents[1]).toMatchObject({ mood: 'weigh', label: 'смотрит Google', think: 'Смотрю выдачу Google: «робот собака» — из 10 магазинов 7', next: 'Потом — Описателю: тексты по живой выдаче' })
    expect(buyView(ready, running).main.label).toBe('будит Оценщика')
    const done = facts({ ...quiet, serp: { key: true, due: 3, today: 10, perDay: 10, failing: false } })
    expect(buyView(done, buySteps()).agents[1]).toMatchObject({ mood: 'sleep', think: 'Выдачу Google сегодня смотрел: 10 из 10', next: 'Завтра — ещё до 10 фраз' })
  })

  it('описатель — до дневного предела и не после сбоев дня', () => {
    expect(buyWork(facts({ describe: { candidates: 2, today: 4, perDay: 5, failing: false, pending: 0 } }), 'describe').has).toBe(true)
    expect(buyWork(facts({ describe: { candidates: 2, today: 5, perDay: 5, failing: false, pending: 0 } }), 'describe').why).toBe('на сегодня всё: 5 из 5')
    expect(buyWork(facts({ describe: { candidates: 2, today: 0, perDay: 5, failing: true, pending: 0 } }), 'describe').has).toBe(false)
    expect(buyWork(facts({ describe: { candidates: 2, today: 0, perDay: 5, failing: false, pending: 0 }, key: { read: true, write: false } }), 'describe').why).toBe('нет ключа Anthropic')
    expect(buyWork(facts(), 'describe').has).toBe(false)
  })
})

describe('очередь Описателя', () => {
  const volumes = { 'кукла барби': 1300, 'кукла барби ветеринар': 40, 'машинка трансформер': 210, 'тесто для лепки': 90, 'набор доктора': null }

  it('только высокий спрос (от 100), по убыванию; у поста — каждый товар отдельно', () => {
    const rows = [
      { id: 'a', search_queries: [markedQueries(['тесто для лепки']), markedQueries(['машинка трансформер'])] },
      { id: 'b', search_queries: [markedQueries(['кукла барби ветеринар', 'кукла барби'])] },
      { id: 'c', search_queries: [markedQueries(['набор доктора'])] },
      { id: 'd', search_queries: null },
    ]
    expect(describeCandidates(rows, volumes)).toEqual([
      { offerId: 'b', item: 0, phrase: 'кукла барби', volume: 1300 },
      { offerId: 'a', item: 1, phrase: 'машинка трансформер', volume: 210 },
    ])
  })

  it('уже написанные, наши и сбойные сегодня — мимо', () => {
    const rows = [{ id: 'b', search_queries: [markedQueries(['кукла барби'])] }, { id: 'a', search_queries: [[], markedQueries(['машинка трансформер'])] }]
    expect(describeCandidates(rows, volumes, new Set(['b:0'])).map(c => `${c.offerId}:${c.item}`)).toEqual(['a:1'])
  })

  it('фраза ещё не проверена DataForSEO — не кандидат', () => {
    expect(describeCandidates([{ id: 'x', search_queries: [markedQueries(['новая фраза'])] }], volumes)).toEqual([])
  })
})

describe('isSince — «сегодня по Алматы» числами, а не строкой', () => {
  // Начало 12.12 по Алматы — 19:00 UTC 11.12; база отдаёт время в UTC
  const dayStart = '2026-12-12T00:00:00+05:00'

  it('запуск в 00:01 по Алматы — сегодня, хотя в UTC это ещё 11-е', () => {
    expect(isSince('2026-12-11T19:01:00.123456+00:00', dayStart)).toBe(true)
  })

  it('минута до полуночи по Алматы — вчера; нет запуска — не сегодня', () => {
    expect(isSince('2026-12-11T18:59:00+00:00', dayStart)).toBe(false)
    expect(isSince(null, dayStart)).toBe(false)
  })
})
