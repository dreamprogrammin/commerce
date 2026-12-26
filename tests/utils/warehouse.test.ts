import type { BuyFacts } from '../../utils/buyTeam'
import type { WarehouseGood } from '../../utils/warehouse'
import { describe, expect, it } from 'vitest'
import { buySteps, buyView } from '../../utils/buyTeam'
import { priceLines, stockLeftDays, wantedHint, warehouseOrders, warehouseSpeaker, warehouseStatus } from '../../utils/warehouse'

/** «Склад Ухтышки» на «Умном закупе» (24.12.2026): пилюля, цены, заказы. */
const good = (over: Partial<WarehouseGood> = {}): WarehouseGood => ({ id: 'g1', name: 'Машинка', sku: 'A-1', imageUrl: null, price: 4000, costPrice: 2300, stock: 2, minStock: 3, restockQty: 12, supplierId: 's1', sold30: 0, carts: 0, wishes: 0, offers: [], ...over })
const offer = (supplierId: string, price: number) => ({ supplierId, supplier: supplierId.toUpperCase(), price, note: null, postedAt: '2026-12-17T00:00:00Z', postUrl: 'https://t.me/x/1' })

const facts: BuyFacts = {
  channels: { total: 1, due: 0, failing: 0, failNote: null, lastAt: null },
  assess: { queries: 0, guess: 0 },
  demand: null,
  serp: null,
  describe: { today: 0, words: 0, pending: 0 },
  key: { read: true, write: true },
  money: { spentUsd: 0, budgetUsd: 10, globalOut: false },
  busy: { collecting: false, assessing: false, checking: false },
  failed: { reader: 0, assessor: 0, describer: 0 },
}

describe('сколько осталось', () => {
  it('дни — только если товар продаётся', () => {
    expect(stockLeftDays({ stock: 2, sold30: 0 })).toBe('осталось 2')
    expect(stockLeftDays({ stock: 2, sold30: 10 })).toBe('осталось 2, на 6 дней')
    expect(stockLeftDays({ stock: 1, sold30: 90 })).toBe('осталось 1, на 1 день')
    expect(stockLeftDays({ stock: 0, sold30: 5 })).toBe('закончился')
  })
})

describe('что хотят покупатели (24.12.2026)', () => {
  it('никто не добавлял — подсказки нет', () => {
    expect(wantedHint([good()])).toBeNull()
  })
  it('самый желанный первым, остальные — числом', () => {
    const goods = [good({ id: 'a', name: 'Кукла', carts: 1 }), good({ id: 'b', name: 'Мишка', carts: 3, wishes: 5 }), good({ id: 'c' })]
    expect(wantedHint(goods)).toEqual({ think: 'Кончается то, что хотят покупатели', next: '«Мишка»: в корзинах 3, в избранном 5, и ещё 1 такой товар' })
  })
  it('закончился — так и сказано', () => {
    expect(wantedHint([good({ stock: 0, wishes: 1 })])).toEqual({ think: 'Закончилось то, что хотят покупатели', next: '«Машинка»: в избранном 1' })
  })
})

describe('цены поставщиков', () => {
  it('одна цена — сравнивать не с чем', () => {
    expect(priceLines(good(), 'S1')).toEqual([{ supplier: 'S1', price: 2300, own: true, note: null, postedAt: null, postUrl: null, best: false, over: 0 }])
  })
  it('дешёвые выше, у дорогих — на сколько дороже', () => {
    const lines = priceLines(good({ offers: [offer('s2', 2100), offer('s3', 2450)] }), 'S1')
    expect(lines.map(l => [l.supplier, l.best, l.over])).toEqual([['S2', true, 0], ['S1', false, 200], ['S3', false, 350]])
  })
  it('та же цена у своего поставщика не повторяется, новая — видна', () => {
    expect(priceLines(good({ offers: [offer('s1', 2300)] }), 'S1')).toHaveLength(1)
    expect(priceLines(good({ offers: [offer('s1', 2500)] }), 'S1').map(l => l.price)).toEqual([2300, 2500])
  })
  it('цены равны — «дешевле всех» нет ни у кого', () => {
    expect(priceLines(good({ offers: [offer('s2', 2300)] }), 'S1').some(l => l.best)).toBe(false)
  })
})

describe('заказы по поставщикам', () => {
  const data = {
    suppliers: [{ id: 's1', name: 'Первый', phone: '+7 701 111 22 33' }, { id: 's2', name: 'Второй', phone: null }],
    goods: [good(), good({ id: 'g2', sku: 'A-2', costPrice: null, restockQty: 5 }), good({ id: 'g3', supplierId: 's2' }), good({ id: 'g4', supplierId: null })],
  }
  const at = new Date('2026-12-24T06:00:00Z')

  it('каждому свой, без поставщика — никому', () => {
    const orders = warehouseOrders(data, {}, at)
    expect(orders.map(o => [o.supplier.name, o.totals.units, o.totals.cost, o.totals.withoutCost])).toEqual([['Первый', 17, 27600, 1], ['Второй', 12, 27600, 0]])
    expect(orders[0]!.whatsapp).toContain('https://wa.me/77011112233?text=')
    expect(orders[1]!.whatsapp).toBeNull()
  })
  it('правки из «К закупке» действуют, ноль — не берём, ручные добавления — отдельно', () => {
    const orders = warehouseOrders(data, { s1: { g1: 3, g2: 0, other: 4 }, s2: { g3: 0 } }, at)
    expect(orders).toHaveLength(1)
    expect(orders[0]!.rows.map(r => [r.item.id, r.quantity])).toEqual([['g1', 3]])
    expect(orders[0]!.extra).toBe(1)
  })
})

describe('пилюля над складом', () => {
  const status = (o: Partial<Parameters<typeof warehouseStatus>[0]> = {}) => warehouseStatus({ view: buyView(facts, buySteps()), running: false, facts, low: 0, ordering: false, ...o })

  it('спокойно, пора заказать, заказ собран', () => {
    expect(status().mode).toBe('calm')
    expect(status({ low: 21 }).line).toBe('21 товар кончается')
    expect(status({ low: 2, ordering: true }).mode).toBe('order')
  })
  it('общий бюджет ИИ кончился — роботы стоят, со ссылкой', () => {
    const s = status({ low: 3, facts: { ...facts, money: { ...facts.money, globalOut: true } } })
    expect([s.mode, s.link?.to]).toEqual(['broke', '/admin/services'])
  })
  it('идёт шаг — его номер, и говорит тот, кого разбудили', () => {
    const steps = buySteps()
    steps[0]!.status = 'done'
    steps[1]!.status = 'run'
    const view = buyView(facts, steps)
    expect(status({ view, running: true, low: 3 }).pill).toBe('Идёт обход · 2 из 4')
    expect(warehouseSpeaker(view)).toBe('assessor')
    expect(warehouseSpeaker(buyView(facts, buySteps()))).toBe('main')
  })
})
