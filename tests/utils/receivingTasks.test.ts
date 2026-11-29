import type { SupplierOrder } from '../../utils/supplierOrders'
import { describe, expect, it } from 'vitest'
import { isActiveTask, mergeTaskOrders, reconcileLines, reconcileSummary, taskOrders } from '../../utils/receivingTasks'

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

describe('isActiveTask', () => {
  it('на телефоне и посчитанное — активны; принятое и отозванное — нет', () => {
    expect(['sent', 'uploaded', 'done', 'cancelled'].map(status => isActiveTask({ status: status as 'sent' }))).toEqual([true, true, false, false])
  })
})
