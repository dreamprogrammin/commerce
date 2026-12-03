import type { SupplierOrder } from '../../utils/supplierOrders'
import { describe, expect, it } from 'vitest'
import { invoiceLines, invoiceMoney, invoiceShortage, isActiveTask, lineCost, mergeTaskOrders, reconcileLines, reconcileSummary, splitAcross, taskOrders } from '../../utils/receivingTasks'

/**
 * «Приёмка товаров»: задание на телефон и сверка на ноутбуке (28.11.2026).
 */
function order(over: Partial<SupplierOrder>): SupplierOrder {
  return {
    id: 'o1',
    number: 12,
    supplierId: 's1',
    status: 'ordered',
    note: 'позвонить',
    createdAt: '2026-11-20T05:00:00Z',
    expectedAt: '2026-11-28',
    shippedAt: null,
    closedAt: null,
    lines: [],
    ...over,
  }
}

describe('mergeTaskOrders', () => {
  it('заказы поставщика — одним списком: один товар складывается, удалённые — как есть', () => {
    const merged = mergeTaskOrders([
      order({ id: 'o2', number: 14, status: 'in_transit', lines: [
        { productId: 'a', name: 'Кукла (новая)', sku: 'K-2', quantity: 4, received: 0, costPrice: null, showOnReceipt: true },
        { productId: null, name: 'Удалённый', sku: null, quantity: 2, received: 1, costPrice: null },
      ] }),
      order({ id: 'o1', number: 12, lines: [
        { productId: 'b', name: 'Мяч', sku: null, quantity: 3, received: 0, costPrice: 900 },
        { productId: 'a', name: 'Кукла', sku: 'K-1', quantity: 5, received: 2, costPrice: 1500 },
      ] }),
    ], 'task-1')
    expect(merged.id).toBe('task-1')
    expect(merged.number).toBe(12)
    expect(merged.note).toBeNull()
    expect(merged.status).toBe('in_transit')
    expect(merged.lines).toEqual([
      // Название и артикул — из старшего заказа, цена закупки — первая известная
      { productId: 'a', name: 'Кукла', sku: 'K-1', quantity: 9, received: 2, costPrice: 1500, showOnReceipt: true },
      { productId: 'b', name: 'Мяч', sku: null, quantity: 3, received: 0, costPrice: 900 },
      { productId: null, name: 'Удалённый', sku: null, quantity: 2, received: 1, costPrice: null },
    ])
  })

  it('исходные заказы не меняются', () => {
    const a = order({ id: 'o1', lines: [{ productId: 'a', name: 'Кукла', sku: null, quantity: 1, received: 0, costPrice: null }] })
    const b = order({ id: 'o2', number: 13, lines: [{ productId: 'a', name: 'Кукла', sku: null, quantity: 2, received: 0, costPrice: null }] })
    mergeTaskOrders([a, b], 't')
    expect(a.lines[0]!.quantity).toBe(1)
    expect(b.lines[0]!.quantity).toBe(2)
  })

  it('статус: открыт, пока открыт хоть один; все отменены — отменён; иначе принят', () => {
    expect(mergeTaskOrders([order({ status: 'received' }), order({ id: 'o2', status: 'ordered' })], 't').status).toBe('ordered')
    expect(mergeTaskOrders([order({ status: 'cancelled' }), order({ id: 'o2', status: 'cancelled' })], 't').status).toBe('cancelled')
    expect(mergeTaskOrders([order({ status: 'received' }), order({ id: 'o2', status: 'cancelled' })], 't').status).toBe('received')
  })

  it('без заказов — ошибка, а не пустой документ', () => {
    expect(() => mergeTaskOrders([], 't')).toThrow()
  })
})

describe('taskOrders', () => {
  it('заказы задания по номерам; чужие и пропавшие не берутся', () => {
    const list = [order({ id: 'o3', number: 20 }), order({ id: 'o1', number: 12 }), order({ id: 'x', number: 1 })]
    expect(taskOrders({ orderIds: ['o1', 'o3', 'gone'] }, list).map(o => o.number)).toEqual([12, 20])
  })
})

describe('сверка', () => {
  const merged = mergeTaskOrders([order({ lines: [
    { productId: 'a', name: 'Кукла', sku: 'K-1', quantity: 5, received: 2, costPrice: null },
    { productId: 'b', name: 'Мяч', sku: null, quantity: 3, received: 0, costPrice: null },
    { productId: 'c', name: 'Пазл', sku: null, quantity: 2, received: 0, costPrice: null },
    { productId: null, name: 'Удалённый', sku: null, quantity: 2, received: 0, costPrice: null },
  ] })], 't')

  it('строки: ждали — что ещё не пришло, телефон — его счёт', () => {
    expect(reconcileLines(merged, { a: 3, b: 5 })).toEqual([
      { productId: 'a', name: 'Кукла', sku: 'K-1', waiting: 3, counted: 3 },
      { productId: 'b', name: 'Мяч', sku: null, waiting: 3, counted: 5 },
      { productId: 'c', name: 'Пазл', sku: null, waiting: 2, counted: 0 },
    ])
    expect(reconcileLines(merged, null).map(l => l.counted)).toEqual([0, 0, 0])
  })

  it('итог: совпало, недостача, лишнее и сколько примем', () => {
    const lines = reconcileLines(merged, { a: 3, b: 5 })
    expect(reconcileSummary(lines, { a: 3, b: 5 })).toEqual({ match: 1, short: 1, extra: 1, units: 8 })
    expect(reconcileSummary(lines, { a: 3, b: 3, c: 2 })).toEqual({ match: 3, short: 0, extra: 0, units: 8 })
  })
})

describe('таблица сверки «как в накладной»', () => {
  // Мяч — в двух заказах по разной цене закупа; кукла — частично пришла раньше; пазл — без цены закупа
  const orders = [
    order({ id: 'o2', number: 14, lines: [
      { productId: 'b', name: 'Мяч', sku: 'M-1', quantity: 2, received: 0, costPrice: 750 },
    ] }),
    order({ id: 'o1', number: 12, lines: [
      { productId: 'a', name: 'Кукла', sku: 'K-1', quantity: 5, received: 2, costPrice: 1500 },
      { productId: 'b', name: 'Мяч', sku: 'M-1', quantity: 3, received: 0, costPrice: 700 },
      { productId: 'c', name: 'Пазл', sku: null, quantity: 2, received: 0, costPrice: null },
      { productId: null, name: 'Удалённый', sku: null, quantity: 1, received: 0, costPrice: 100 },
    ] }),
  ]
  const lines = invoiceLines(orders, mergeTaskOrders(orders, 't'), { a: 3, b: 4 })

  it('строки: заказано всего, пришло раньше, цена закупа и заказы, куда лягут штуки', () => {
    expect(lines).toEqual([
      { productId: 'a', name: 'Кукла', sku: 'K-1', waiting: 3, counted: 3, ordered: 5, receivedBefore: 2, costPrice: 1500, costPrices: [], parts: [
        { number: 12, rest: 3, costPrice: 1500 },
      ] },
      // Разные цены одного товара — видны; заказы — по номерам, старый первым
      { productId: 'b', name: 'Мяч', sku: 'M-1', waiting: 5, counted: 4, ordered: 5, receivedBefore: 0, costPrice: 700, costPrices: [700, 750], parts: [
        { number: 12, rest: 3, costPrice: 700 },
        { number: 14, rest: 2, costPrice: 750 },
      ] },
      { productId: 'c', name: 'Пазл', sku: null, waiting: 2, counted: 0, ordered: 2, receivedBefore: 0, costPrice: null, costPrices: [], parts: [
        { number: 12, rest: 2, costPrice: null },
      ] },
    ])
  })

  it('одна и та же цена в двух заказах — не «разные»', () => {
    const same = [
      order({ id: 'o1', number: 12, lines: [{ productId: 'b', name: 'Мяч', sku: null, quantity: 3, received: 0, costPrice: 700 }] }),
      order({ id: 'o2', number: 14, lines: [{ productId: 'b', name: 'Мяч', sku: null, quantity: 2, received: 0, costPrice: 700 }] }),
    ]
    expect(invoiceLines(same, mergeTaskOrders(same, 't'), null)[0]!.costPrices).toEqual([])
  })

  it('раскладка — как у «Оприходовать» в базе: старые первыми до заказанного, лишнее — последнему', () => {
    const parts = [{ rest: 3 }, { rest: 2 }]
    expect(splitAcross(parts, 4)).toEqual([3, 1])
    expect(splitAcross(parts, 2)).toEqual([2, 0])
    expect(splitAcross(parts, 7)).toEqual([3, 4])
    expect(splitAcross(parts, 0)).toEqual([0, 0])
    expect(splitAcross([{ rest: 0 }, { rest: 2 }], 1)).toEqual([0, 1])
    expect(splitAcross([{ rest: 3 }], 5)).toEqual([5])
  })

  it('сумма закупа строки — по ценам тех заказов, куда лягут штуки', () => {
    const [doll, ball, puzzle] = lines
    expect(lineCost(doll!, 3)).toBe(4500)
    // 3 — в №12 по 700, 1 — в №14 по 750; одной ценой вышло бы 2800
    expect(lineCost(ball!, 4)).toBe(2850)
    // Лишнее — в последний заказ, по его цене
    expect(lineCost(ball!, 7)).toBe(3 * 700 + 4 * 750)
    expect(lineCost(ball!, 0)).toBe(0)
    // Цены закупа нет ни в одном заказе — суммы нет
    expect(lineCost(puzzle!, 1)).toBeNull()
  })

  it('итого: по заказу — что ждём, принято — что примем; по закупке и в продаже', () => {
    const products = new Map([['a', { price: 3000 }], ['b', { price: 1500 }], ['c', { price: 0 }]])
    const money = invoiceMoney(lines, { a: 3, b: 4, c: 1 }, products)
    // Ждём: кукла 3 × 1500, мяч 3 × 700 + 2 × 750; пазл без цены закупа в сумму не входит
    expect(money.ordered).toMatchObject({ units: 10, cost: 8100, withoutCost: 1 })
    // Примем: кукла 3, мяч 4 (3 × 700 + 1 × 750), пазл 1; в продаже пазла нет — цены на сайте 0
    expect(money.accepted).toMatchObject({ units: 8, cost: 7350, sale: 15000, withoutCost: 1, withoutSale: 1 })
    // Ничего не примем — пусто, а не NaN
    expect(invoiceMoney(lines, {}, products).accepted).toMatchObject({ units: 0, cost: 0, sale: 0, withoutCost: 0 })
  })

  it('недовоз по сверке — по заказам, куда не лягут штуки, и по их ценам (30.11.2026)', () => {
    // Мяч 4 из 5: 3 — в №12, 1 — в №14, не хватит 1 по 750; пазл 1 из 2 — без цены
    expect(invoiceShortage(lines, { a: 3, b: 4, c: 1 })).toEqual({
      items: [
        { name: 'Мяч', sku: 'M-1', missing: 1, unitPrice: 750, cost: 750 },
        { name: 'Пазл', sku: null, missing: 1, unitPrice: null, cost: null },
      ],
      units: 2,
      cost: 750,
      withoutCost: 1,
      numbers: [12, 14],
    })
    // Мяч 1 из 5: не хватит 2 по 700 и 2 по 750 — цены разные, за штуку не пишем
    expect(invoiceShortage(lines, { a: 1, b: 1, c: 2 })).toEqual({
      items: [
        { name: 'Кукла', sku: 'K-1', missing: 2, unitPrice: 1500, cost: 3000 },
        { name: 'Мяч', sku: 'M-1', missing: 4, unitPrice: null, cost: 2900 },
      ],
      units: 6,
      cost: 5900,
      withoutCost: 0,
      numbers: [12, 14],
    })
    // Всё пришло, а лишнее — не недостача
    expect(invoiceShortage(lines, { a: 3, b: 7, c: 2 }).units).toBe(0)
  })
})

describe('isActiveTask', () => {
  it('на телефоне и посчитанное — активны; принятое и отозванное — нет', () => {
    expect(['sent', 'uploaded', 'done', 'cancelled'].map(status => isActiveTask({ status: status as 'sent' }))).toEqual([true, true, false, false])
  })
})
