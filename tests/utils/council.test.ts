import type { CouncilRaw } from '~/utils/council'
import { describe, expect, it } from 'vitest'
import { councilPeriod, councilReports } from '~/utils/council'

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
    seller: { orders: 0, revenue: 0, cancelled: 0, carts: 0, cartsSum: 0, cartTop: [], unanswered: 0 },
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
    expect(r.find(x => x.speaker === 'seller')!.body).toBe('Заказов, брошенных корзин и вопросов за период нет.')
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
    const s = councilReports(raw({ seller: { orders: 3, revenue: 45900, cancelled: 1, carts: 5, cartsSum: 120500, cartTop: [{ name: 'Робот-собака', qty: 6 }], unanswered: 2 } })).find(x => x.speaker === 'seller')!
    expect(s.facts).toEqual([
      { label: 'Заказов', value: '3', hint: 'на 45 900 ₸' },
      { label: 'Отменено', value: '1' },
      { label: 'Брошенных корзин', value: '5', hint: 'на 120 500 ₸' },
      { label: 'Чаще всего лежит в корзинах', value: 'Робот-собака — 6 шт.' },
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
