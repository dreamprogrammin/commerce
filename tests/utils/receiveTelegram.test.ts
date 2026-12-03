import type { ReceiveProductInfo } from '../../utils/receiveScan'
import type { TgReceiveLine } from '../../utils/receiveTelegram'
import type { ReceivingTask } from '../../utils/receivingTasks'
import type { SupplierOrder } from '../../utils/supplierOrders'
import { describe, expect, it } from 'vitest'
import { readTgReceiveDraft, searchTgReceiveLines, tgLineState, tgReceiveDraftKey, tgReceiveLines, tgReceiveSummary, tgTaskSummaries } from '../../utils/receiveTelegram'

/**
 * Приёмка в Telegram: строки задания, поиск по мере набора, черновик и итоги (29.11.2026).
 */
function order(over: Partial<SupplierOrder>): SupplierOrder {
  return {
    id: 'o1',
    number: 12,
    supplierId: 's1',
    status: 'ordered',
    note: null,
    createdAt: '2026-11-20T05:00:00Z',
    expectedAt: '2026-11-29',
    shippedAt: null,
    closedAt: null,
    lines: [],
    ...over,
  }
}

function product(over: Partial<ReceiveProductInfo>): ReceiveProductInfo {
  return { name: 'Товар', slug: null, imageUrl: null, price: 1000, stock: 0, alerts: 0, active: true, barcode: null, sku: null, ...over }
}

function line(over: Partial<TgReceiveLine>): TgReceiveLine {
  return { productId: 'p', name: 'Товар', sku: null, barcode: null, imageUrl: null, price: null, stock: null, quantity: 1, received: 0, waiting: 1, ...over }
}

describe('tgReceiveLines', () => {
  it('строки — с фото, ценой и остатком товара; ждём = заказано − принято раньше; удалённый товар пропущен', () => {
    const lines = tgReceiveLines({
      order: order({ lines: [
        { productId: 'a', name: 'Кукла (в заказе)', sku: 'K-1', quantity: 5, received: 2, costPrice: 1500 },
        { productId: null, name: 'Удалённый', sku: null, quantity: 2, received: 0, costPrice: null },
        { productId: 'b', name: 'Мяч', sku: null, quantity: 3, received: 4, costPrice: null },
      ] }),
      products: {
        a: product({ name: 'Кукла Алиса', sku: 'K-1', barcode: '4006381333931', imageUrl: 'a/1.webp', price: 4990, stock: 1 }),
      },
    })
    expect(lines).toEqual([
      { productId: 'a', name: 'Кукла Алиса', sku: 'K-1', barcode: '4006381333931', imageUrl: 'a/1.webp', price: 4990, stock: 1, quantity: 5, received: 2, waiting: 3 },
      { productId: 'b', name: 'Мяч', sku: null, barcode: null, imageUrl: null, price: null, stock: null, quantity: 3, received: 4, waiting: 0 },
    ])
  })
})

describe('searchTgReceiveLines', () => {
  const lines = [
    line({ productId: 'n', name: 'Набор ABC-120 для ванной' }),
    line({ productId: 's', name: 'Машинка', sku: 'XABC-12' }),
    line({ productId: 'p', name: 'Пазл', sku: 'ABC-123' }),
    line({ productId: 'e', name: 'Кукла', sku: 'ABC-12' }),
    line({ productId: 'b', name: 'Ёлка светящаяся', barcode: '4600000000017' }),
  ]
  const ids = (q: string) => searchTgReceiveLines(lines, q).map(l => l.productId)

  it('точный артикул первым, затем начало артикула, кусок артикула, название — без учёта регистра, пробелов и дефисов', () => {
    expect(ids('abc 12')).toEqual(['e', 'p', 's', 'n'])
    expect(ids('ABC-123')).toEqual(['p'])
  })
  it('штрихкод — целиком и куском; «ё» и «е» — одно', () => {
    expect(ids('4600000000017')).toEqual(['b'])
    expect(ids('0000017')).toEqual(['b'])
    expect(ids('елка')).toEqual(['b'])
  })
  it('название — все слова запроса в любом порядке; пустой запрос — строки как есть; нет совпадений — пусто', () => {
    expect(ids('ванной набор')).toEqual(['n'])
    expect(ids('  ')).toEqual(['n', 's', 'p', 'e', 'b'])
    expect(ids('трактор')).toEqual([])
  })
})

describe('readTgReceiveDraft', () => {
  const saved = (over: object) => JSON.stringify({ counts: { a: 3, b: 0 }, base: 2, savedAt: '2026-11-29T10:00:00Z', ...over })

  it('счёт со строками «не пришло» (0) и с чего начинали', () => {
    expect(readTgReceiveDraft(saved({}), ['a', 'b'])).toEqual({ counts: { a: 3, b: 0 }, base: 2, savedAt: '2026-11-29T10:00:00Z' })
    expect(tgReceiveDraftKey('t1')).toBe('tg-receive:t1')
  })
  it('чужие товары и негодные числа отбрасываются; ничего не осталось или битый черновик — null', () => {
    expect(readTgReceiveDraft(saved({ counts: { a: 3, x: 5, b: -1, c: 1.5 } }), ['a', 'b', 'c'])).toEqual({ counts: { a: 3 }, base: 2, savedAt: '2026-11-29T10:00:00Z' })
    expect(readTgReceiveDraft(saved({ counts: { x: 1 } }), ['a'])).toBeNull()
    expect(readTgReceiveDraft(saved({ base: -1 }), ['a'])).toBeNull()
    expect(readTgReceiveDraft(saved({ savedAt: 'вчера' }), ['a'])).toBeNull()
    expect(readTgReceiveDraft('{', ['a'])).toBeNull()
    expect(readTgReceiveDraft(null, ['a'])).toBeNull()
  })
})

describe('tgLineState и tgReceiveSummary', () => {
  const lines = [
    line({ productId: 'a', waiting: 3 }),
    line({ productId: 'b', waiting: 5 }),
    line({ productId: 'c', waiting: 1 }),
    line({ productId: 'd', waiting: 2 }),
  ]
  const counts = { a: 3, b: 4, c: 2 }

  it('строка: не принята, сходится, не хватает, лишнее — и на сколько', () => {
    expect(lines.map(l => tgLineState(l, counts))).toEqual([
      { state: 'match', diff: 0 },
      { state: 'short', diff: 1 },
      { state: 'extra', diff: 1 },
      { state: 'pending', diff: 0 },
    ])
    expect(tgLineState(line({ productId: 'x', waiting: 2 }), { x: 0 })).toEqual({ state: 'short', diff: 2 })
  })
  it('итоги: принято строк и штук, сколько ждали, по видам расхождений', () => {
    expect(tgReceiveSummary(lines, counts)).toEqual({ lines: 4, accepted: 3, pending: 1, units: 9, waiting: 11, match: 1, short: 1, extra: 1 })
  })
  it('строка, принятая раньше целиком (ждём 0), — не «осталось»; посчитали всё же — лишнее', () => {
    const done = line({ productId: 'e', waiting: 0 })
    expect(tgReceiveSummary([...lines, done], counts)).toEqual({ lines: 4, accepted: 3, pending: 1, units: 9, waiting: 11, match: 1, short: 1, extra: 1 })
    expect(tgReceiveSummary([...lines, done], { ...counts, d: 2, e: 1 })).toEqual({ lines: 5, accepted: 5, pending: 0, units: 12, waiting: 11, match: 2, short: 1, extra: 2 })
  })
})

describe('tgTaskSummaries', () => {
  const task = (over: Partial<ReceivingTask>): ReceivingTask => ({
    id: 't1',
    supplierId: 's1',
    orderIds: ['o1'],
    day: '2026-11-29',
    status: 'sent',
    counts: null,
    base: null,
    revision: 0,
    sentAt: '2026-11-29T05:00:00Z',
    uploadedAt: null,
    ...over,
  })
  const orders = [
    order({ id: 'o1', number: 12, lines: [
      { productId: 'a', name: 'Кукла', sku: null, quantity: 5, received: 2, costPrice: null },
      { productId: 'b', name: 'Мяч', sku: null, quantity: 1, received: 1, costPrice: null },
    ] }),
    order({ id: 'o2', number: 9, supplierId: 's2', lines: [{ productId: 'c', name: 'Юла', sku: null, quantity: 2, received: 0, costPrice: null }] }),
  ]
  const names: Record<string, string> = { s1: 'Ромашка', s2: 'Аист' }

  it('по заданию — поставщик, номера, сколько позиций и штук ждём; посчитанные — после; без заказов — пропуск', () => {
    const list = tgTaskSummaries([
      task({ id: 't1', status: 'uploaded', uploadedAt: '2026-11-29T06:00:00Z' }),
      task({ id: 't2', supplierId: 's2', orderIds: ['o2'] }),
      task({ id: 't3', orderIds: ['gone'] }),
    ], orders, id => names[id] ?? '')
    expect(list).toEqual([
      { id: 't2', status: 'sent', supplier: 'Аист', numbers: [9], positions: 1, waiting: 2, sentAt: '2026-11-29T05:00:00Z', uploadedAt: null },
      { id: 't1', status: 'uploaded', supplier: 'Ромашка', numbers: [12], positions: 1, waiting: 3, sentAt: '2026-11-29T05:00:00Z', uploadedAt: '2026-11-29T06:00:00Z' },
    ])
  })
})
