import type { CouncilRaw } from '~/utils/council'
import { describe, expect, it } from 'vitest'
import { afterHostTalk, COUNCIL_MAX_ROUNDS, COUNCIL_MAX_TURNS, COUNCIL_MEETING_CAP_USD, COUNCIL_SEAT_SET, COUNCIL_TITLE_MAX, councilFactIndex, councilHistoryText, councilIsLive, councilPeriod, councilReports, councilReportsText, councilSceneDwell, councilScenePlan, councilSiteUrl, councilSummary, councilTitle, councilVerdict, nextCouncilTurn, realRefs } from '~/utils/council'

const now = new Date('2026-12-18T05:00:00Z')

function raw(over: Partial<CouncilRaw> = {}): CouncilRaw {
  return {
    log: [],
    main: { refreshes: 0, phrases: 0, newPhrases: 0, top: [] },
    counter: null,
    checker: { results: {}, pending: 0, created: 0 },
    reader: { offers: 0, read: 0, errors: 0, channels: 0, waiting: 0 },
    assessor: { checks: 0, phrases: [] },
    describer: { products: 0, words: 0 },
    seller: { orders: 0, revenue: 0, cancelled: 0, carts: 0, cartsSum: 0, cartTop: [], wishTop: [], unanswered: 0 },
    ...over,
  }
}

describe('councilPeriod — за какой отрезок доклады', () => {
  it('совета ещё не было — последние сутки', () => {
    expect(councilPeriod(null, now)).toEqual({ from: '2026-12-17T05:00:00.000Z', to: '2026-12-18T05:00:00.000Z' })
  })
  it('с конца прошлого состоявшегося совета', () => {
    expect(councilPeriod('2026-12-16T05:30:00Z', now).from).toBe('2026-12-16T05:30:00.000Z')
  })
  it('после долгого перерыва — не больше недели', () => {
    expect(councilPeriod('2026-11-01T00:00:00Z', now).from).toBe('2026-12-11T05:00:00.000Z')
  })
})

describe('councilReports — доклады из цифр', () => {
  it('семь докладчиков по порядку; тихий период — честное «нет»', () => {
    const r = councilReports(raw())
    expect(r.map(x => x.speaker)).toEqual(['main', 'counter', 'checker', 'reader', 'assessor', 'describer', 'seller'])
    expect(r.every(x => x.facts.length === 0)).toBe(true)
    expect(r.find(x => x.speaker === 'counter')!.body).toBe('Цифр спроса пока нет.')
    expect(r.find(x => x.speaker === 'seller')!.body).toBe('Заказов, брошенных корзин, избранного и вопросов за период нет.')
  })

  it('журнал: удачные и сбои с последней причиной', () => {
    const r = councilReports(raw({
      log: [
        { task: 'buy_serp', status: 'failed', summary: 'Старый сбой', at: '2026-12-17T06:00:00Z' },
        { task: 'buy_serp', status: 'failed', summary: 'На счёте DataForSEO не хватает денег', at: '2026-12-18T04:00:00Z' },
        { task: 'buy_assess', status: 'done', summary: 'ок', at: '2026-12-17T07:00:00Z' },
        { task: 'buy_describe', status: 'done', summary: 'ок', at: '2026-12-17T07:00:00Z' },
      ],
    }))
    const a = r.find(x => x.speaker === 'assessor')!
    expect(a.facts).toEqual([{ label: 'Оценок спроса', value: '1' }, { label: 'Сбои', value: '2', hint: 'На счёте DataForSEO не хватает денег' }])
    expect(r.find(x => x.speaker === 'describer')!.facts[0]).toEqual({ label: 'Написал текстов', value: '1' })
  })

  it('продавец: заказы, корзины и что в них — без имён покупателей', () => {
    const s = councilReports(raw({ seller: { orders: 3, revenue: 45900, cancelled: 1, carts: 5, cartsSum: 120500, cartTop: [{ name: 'Робот-собака', qty: 6 }], wishTop: [{ name: 'Мишка', people: 2 }], unanswered: 2 } })).find(x => x.speaker === 'seller')!
    expect(s.facts).toEqual([
      { label: 'Заказов', value: '3', hint: 'на 45 900 ₸' },
      { label: 'Отменено', value: '1' },
      { label: 'Брошенных корзин', value: '5', hint: 'на 120 500 ₸' },
      { label: 'Чаще всего лежит в корзинах', value: 'Робот-собака — 6 шт.' },
      { label: 'Чаще всего добавляли в избранное', value: 'Мишка — 2 человека' },
      { label: 'Вопросы покупателей без ответа', value: '2' },
    ])
    expect(s.body.startsWith('Заказов: 3; Отменено: 1;')).toBe(true)
  })

  it('счётчик спроса: растёт, падает, сезон, нет в наличии', () => {
    const c = councilReports(raw({ counter: { growing: [{ name: 'роботы', volume: 2900, trend: 35 }], falling: [{ name: 'куклы', volume: 1000, trend: -22 }], seasonSoon: ['санки'], missing: [{ name: 'железная дорога', volume: 2900 }] } })).find(x => x.speaker === 'counter')!
    expect(c.facts.map(f => `${f.label}: ${f.value}`)).toEqual([
      'Растёт: «роботы» +35% (2 900 в мес.)',
      'Падает: «куклы» -22% (1 000 в мес.)',
      'Скоро сезон: «санки»',
      'Ищут, а у нас нет в наличии: «железная дорога» (2 900 в мес.)',
    ])
  })
})

describe('совет, шаг 2: чья реплика', () => {
  const base = { round: 0, turns: 0, queue: [], concluding: false, costUsd: 0 }
  it('начинает Главный', () => {
    expect(nextCouncilTurn(base)).toEqual({ kind: 'open' })
  })
  it('вопросы — по очереди агентам', () => {
    expect(nextCouncilTurn({ ...base, round: 1, turns: 1, queue: [{ to: 'seller', question: 'Что в корзинах?' }] })).toEqual({ kind: 'answer', to: 'seller', question: 'Что в корзинах?' })
  })
  it('ответы кончились — Главный между кругами, после третьего — итог', () => {
    expect(nextCouncilTurn({ ...base, round: 1, turns: 4 })).toEqual({ kind: 'review' })
    expect(nextCouncilTurn({ ...base, round: 3, turns: 10 })).toEqual({ kind: 'conclude', forced: false })
  })
  it('лимиты: последняя из 15 реплик и потолок денег — вынужденный итог', () => {
    expect(nextCouncilTurn({ ...base, round: 2, turns: COUNCIL_MAX_TURNS - 1, queue: [{ to: 'main', question: 'x' }] })).toEqual({ kind: 'conclude', forced: true })
    expect(nextCouncilTurn({ ...base, round: 1, turns: 3, costUsd: COUNCIL_MEETING_CAP_USD })).toEqual({ kind: 'conclude', forced: true })
    expect(nextCouncilTurn({ ...base, round: 1, turns: 3, concluding: true })).toEqual({ kind: 'conclude', forced: false })
  })
})

describe('совет, шаг 2: вопросы Главного', () => {
  const s = { round: 0, turns: 0, queue: [], concluding: false, costUsd: 0 }
  it('чужие адресаты и дубли отбрасываются, не больше трёх', () => {
    const r = afterHostTalk(s, [
      { to: 'host', question: 'сам себе' },
      { to: 'nobody', question: 'кто?' },
      { to: 'seller', question: 'Что в корзинах?' },
      { to: 'seller', question: 'Что в корзинах?' },
      { to: 'main', question: 'a' },
      { to: 'counter', question: 'b' },
      { to: 'reader', question: 'c' },
    ])
    expect(r.round).toBe(1)
    expect(r.queue.map(q => q.to)).toEqual(['seller', 'counter', 'reader'])
    expect(r.concluding).toBe(false)
  })
  it('спрашивать нечего или круги кончились — к итогу', () => {
    expect(afterHostTalk(s, [])).toEqual({ round: 0, queue: [], concluding: true })
    expect(afterHostTalk({ ...s, round: COUNCIL_MAX_ROUNDS, turns: 8 }, [{ to: 'counter', question: 'a' }]).concluding).toBe(true)
  })
  it('вопросов не больше, чем осталось реплик до итога', () => {
    const r = afterHostTalk({ ...s, round: 2, turns: COUNCIL_MAX_TURNS - 4 }, [{ to: 'seller', question: 'a' }, { to: 'counter', question: 'b' }, { to: 'reader', question: 'c' }])
    expect(r.queue).toHaveLength(2)
  })
})

describe('совет, шаг 2: итог только на фактах', () => {
  const index = councilFactIndex([
    { speaker: 'seller', facts: [{ label: 'Брошенных корзин', value: '3' }] },
    { speaker: 'counter', facts: [{ label: 'Растёт спрос', value: 'куклы' }] },
  ])
  it('вывод без настоящего факта отброшен', () => {
    const v = councilVerdict({
      conclusions: [
        { title: 'Докупить кукол', text: 'Докупить кукол', refs: [{ speaker: 'counter', label: 'Растёт спрос' }, { speaker: 'counter', label: 'Выдумка' }] },
        { text: 'Снизить цены', refs: [{ speaker: 'main', label: 'Брошенных корзин' }] },
        { text: 'Без ссылок', refs: [] },
      ],
      postponed: [{ topic: 'Сезон', why: 'нет данных о сезоне' }],
      owner: [{ topic: 'Цены', question: 'Снижать?' }],
    }, index)
    expect(v.actions).toEqual([{ text: 'Докупить кукол', title: 'Докупить кукол', refs: [{ speaker: 'counter', label: 'Растёт спрос' }] }])
    expect(v.dropped).toBe(2)
    expect(v.postponed).toEqual([{ text: 'Сезон', why: 'нет данных о сезоне' }])
    expect(v.owner).toEqual([{ text: 'Цены', why: 'Снижать?' }])
    expect(councilSummary(v, false)).toBe('Выводов: 1, перенесено тем: 1, вам решить: 1.')
  })
  it('заголовок стикера — по целым словам и не длиннее места', () => {
    expect(councilTitle(' Завести  роботов. ')).toBe('Завести роботов')
    expect(councilTitle('Напомнить покупателям о корзинах')).toBe('Напомнить покупателям')
    expect(councilTitle('Переписать описание для раздела')).toBe('Переписать описание')
    expect(councilTitle('Перепроверитьвсёвсёвсёвсёвсё')).toBeNull()
    expect(councilTitle(undefined)).toBeNull()
    for (const t of ['Ответить на вопрос о батарейках', 'Докупить куклы, мячи и пазлы'])
      expect(councilTitle(t)!.length).toBeLessThanOrEqual(COUNCIL_TITLE_MAX)
  })
  it('ни одного вывода на фактах — совет перенесён с причиной', () => {
    const v = councilVerdict({ conclusions: [{ text: 'x', refs: [] }], postponed: [{ topic: 'Сезон', why: 'нет данных о сезоне' }] }, index)
    expect(councilSummary(v, false)).toBe('Перенесено: нет данных о сезоне')
    expect(councilSummary(councilVerdict({}, index), true)).toBe('Перенесено: ни один вывод не опирается на факты докладов')
  })
  it('реплика агента ссылается только на свой доклад', () => {
    expect(realRefs([{ label: 'Брошенных корзин' }, { label: 'Растёт спрос' }], index, 'seller')).toEqual([{ speaker: 'seller', label: 'Брошенных корзин' }])
  })
})

describe('совет, шаг 2: тексты для модели', () => {
  const reports = [
    { speaker: 'seller' as const, body: '', facts: [{ label: 'Брошенных корзин', value: '3', hint: 'на 9 000 ₸' }] },
    { speaker: 'main' as const, body: 'Новых данных нет.', facts: [] },
  ]
  it('агенту — только его доклад', () => {
    expect(councilReportsText(reports, 'seller')).toBe('[seller] Продавец\n- Брошенных корзин: 3 (на 9 000 ₸)')
    expect(councilReportsText(reports)).toContain('[main] Главный: Новых данных нет.')
  })
  it('отклонённое владельцем — «не повторять», перенесённое — «второй раз владельцу»', () => {
    const t = councilHistoryText({ decided: [{ text: 'Снизить цены', status: 'rejected' }, { text: 'Докупить', status: 'done' }], postponed: ['Сезон'] })
    expect(t).toContain('не повторять:\n- Снизить цены')
    expect(t).toContain('Владелец сделал:\n- Докупить')
    expect(t).toContain('второй раз — владельцу):\n- Сезон')
    expect(councilHistoryText({ decided: [], postponed: [] })).toBe('Прошлых решений владельца ещё нет.')
  })
})

describe('councilScenePlan — порядок реплик за столом', () => {
  const m = (id: number, speaker: any, kind: any, addressee: any = null) => ({ id, speaker, kind, body: `${speaker}-${kind}-${id}`, addressee })
  const ids = (items: { id: number }[]) => items.map(i => i.id)

  it('доклады не идут, вопрос — перед ответом того, кого спросили', () => {
    const msgs = [
      m(1, 'main', 'report'),
      m(2, 'host', 'note'),
      m(3, 'host', 'question', 'counter'),
      m(4, 'host', 'question', 'seller'),
      m(5, 'counter', 'answer'),
      m(6, 'seller', 'answer'),
    ]
    expect(ids(councilScenePlan(msgs, 'host'))).toEqual([2, 3, 5, 4, 6])
  })

  it('неотвеченный вопрос — последним и только тому, кто пишет', () => {
    const msgs = [m(2, 'host', 'note'), m(3, 'host', 'question', 'counter'), m(4, 'host', 'question', 'seller'), m(5, 'counter', 'answer')]
    expect(ids(councilScenePlan(msgs, 'seller'))).toEqual([2, 3, 5, 4])
    // Очередь Главного — висящих вопросов не показываем
    expect(ids(councilScenePlan(msgs, 'host'))).toEqual([2, 3, 5])
  })

  it('вопрос, на который уже не ответят, из стенограммы не пропадает', () => {
    const asked = [m(2, 'host', 'note'), m(3, 'host', 'question', 'counter'), m(4, 'host', 'question', 'seller'), m(5, 'counter', 'answer')]
    // Итог по лимиту: сначала неотвеченный вопрос, потом итог
    expect(ids(councilScenePlan([...asked, m(6, 'host', 'conclusion')], null))).toEqual([2, 3, 5, 4, 6])
    // Кончился бюджет: итога нет, вопрос — последним
    expect(ids(councilScenePlan(asked, null))).toEqual([2, 3, 5, 4])
  })

  it('второй вопрос тому же агенту в следующем круге — к своему ответу', () => {
    const msgs = [
      m(2, 'host', 'note'),
      m(3, 'host', 'question', 'counter'),
      m(4, 'counter', 'answer'),
      m(5, 'host', 'note'),
      m(6, 'host', 'question', 'counter'),
      m(7, 'counter', 'answer'),
      m(8, 'host', 'conclusion'),
    ]
    expect(ids(councilScenePlan(msgs, null))).toEqual([2, 3, 4, 5, 6, 7, 8])
  })

  it('порядок по id, даже если пришли вразнобой', () => {
    expect(ids(councilScenePlan([m(5, 'counter', 'answer'), m(3, 'host', 'question', 'counter'), m(2, 'host', 'note')], null))).toEqual([2, 3, 5])
  })

  it('облачко держится 2.5–9 с', () => {
    expect(councilSceneDwell('')).toBe(2500)
    expect(councilSceneDwell('x'.repeat(100))).toBe(6000)
    expect(councilSceneDwell('x'.repeat(4000))).toBe(9000)
  })
})

describe('councilIsLive — роботы на совете', () => {
  const now = new Date('2026-12-21T06:00:00Z')
  const m = (over: Partial<{ status: string, startedAt: string | null, lastTurnAt: string | null, lockUntil: string | null }> = {}) => ({ status: 'running', startedAt: '2026-12-21T05:50:00Z', lastTurnAt: null, lockUntil: null, ...over })

  it('только начат — идёт', () => {
    expect(councilIsLive(m({ startedAt: '2026-12-21T05:57:00Z' }), now)).toBe(true)
  })
  it('свежая реплика — идёт; брошен дольше 5 минут — роботы вернулись', () => {
    expect(councilIsLive(m({ lastTurnAt: '2026-12-21T05:55:30Z' }), now)).toBe(true)
    expect(councilIsLive(m({ lastTurnAt: '2026-12-21T05:54:00Z' }), now)).toBe(false)
  })
  it('реплика пишется прямо сейчас (замок) — идёт, даже если прошлая давно', () => {
    expect(councilIsLive(m({ lastTurnAt: '2026-12-21T05:00:00Z', lockUntil: '2026-12-21T06:01:00Z' }), now)).toBe(true)
  })
  it('не начат, закончен или перенесён — не идёт', () => {
    for (const status of ['gathered', 'done', 'postponed', 'cancelled'])
      expect(councilIsLive(m({ status, startedAt: '2026-12-21T05:59:00Z' }), now)).toBe(false)
  })
  it('на совете — семеро, Чистильщик и Писатель остаются', () => {
    expect([...COUNCIL_SEAT_SET].sort()).toEqual(['assessor', 'checker', 'counter', 'describer', 'main', 'reader', 'seller'])
  })
})

describe('councilSiteUrl — адрес сайта для расписания', () => {
  it('имя сайта, с путём или без https — к https://имя', () => {
    expect(councilSiteUrl('dev.uhti.kz')).toEqual({ ok: true, url: 'https://dev.uhti.kz' })
    expect(councilSiteUrl(' https://Dev.Uhti.kz/admin/council?x=1 ')).toEqual({ ok: true, url: 'https://dev.uhti.kz' })
    expect(councilSiteUrl('https://uhti.kz/')).toEqual({ ok: true, url: 'https://uhti.kz' })
  })
  it('пусто — выключить', () => {
    expect(councilSiteUrl('   ')).toEqual({ ok: true, url: null })
  })
  it('http, не адрес, без точки, с логином — ошибка', () => {
    expect(councilSiteUrl('http://dev.uhti.kz')).toEqual({ ok: false, error: 'Нужен адрес с https://' })
    expect(councilSiteUrl('javascript:alert(1)').ok).toBe(false)
    expect(councilSiteUrl('localhost').ok).toBe(false)
    expect(councilSiteUrl('https://a:b@uhti.kz').ok).toBe(false)
    expect(councilSiteUrl('uhti kz').ok).toBe(false)
  })
})
