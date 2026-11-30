/**
 * Приёмка товаров: задание на телефон и сверка на ноутбуке (28 ноября 2026).
 * Владелец 28.11: «я выбираю поставщика — можно его выделить или поставить
 * галочку, и сверху будут меню типа „выгрузить на телефон“, и на телефон
 * передаются данные товаров о поставке; второй пункт — „загрузить из
 * телефона“: туда загружаются товары, которые были приняты по факту, и далее
 * мы сверяем со списком». Решения в окне вопросов: остаток прибавляет только
 * ноутбук («Принять»), телефон считает и отправляет; каждый поставщик —
 * отдельный документ.
 *
 * Задание — receiving_tasks (миграция 20261128120000): sent — на телефоне,
 * uploaded — посчитано и отправлено на ноутбук, done — принято, cancelled —
 * отозвано с ноутбука.
 */
import type { ReceiveOrderData } from './receiveScan'
import type { DeliveriesData, OrderMoney, ReceiveResult, Shortage, ShortageItem, SupplierOrder, SupplierOrderLine, SupplierOrderStatus } from './supplierOrders'
import { isOpenOrder, orderMoney, remaining, salePriceOf, shortageOf } from './supplierOrders'

export type ReceivingTaskStatus = 'sent' | 'uploaded' | 'done' | 'cancelled'

export interface ReceivingTask {
  id: string
  supplierId: string
  /** Заказы задания */
  orderIds: string[]
  /** День «Приёмки товаров», с которого выгрузили, ГГГГ-ММ-ДД */
  day: string
  status: ReceivingTaskStatus
  /** Счёт телефона: товар → штук (только больше нуля); null — ещё не присылали */
  counts: Record<string, number> | null
  /** Сколько штук по заказам задания было принято, когда телефон начинал счёт */
  base: number | null
  /** Номер присланного счёта: «Принять» отправляет тот, что видели на ноутбуке */
  revision: number
  sentAt: string
  uploadedAt: string | null
}

/** Ответ `/api/admin/receiving` */
export interface ReceivingData extends DeliveriesData {
  /** false — миграции 20261128120000 нет: выгрузки на телефон ещё нет */
  tasksReady: boolean
  /** Задания на телефоне и посчитанные (sent, uploaded), свежие первыми */
  tasks: ReceivingTask[]
}

/** Ответ `/api/admin/receiving/tasks/[id]` — документ для телефона */
export interface ReceivingTaskData extends ReceiveOrderData {
  task: ReceivingTask
  /** Номера заказов задания, по возрастанию */
  numbers: number[]
}

/** Ответ «Принять» сверки (`/api/admin/receiving/tasks/[id]/receive`) */
export interface ReceivingTaskResult {
  id: string
  units: number
  notified: number
  received: ReceiveResult['received']
  shown: NonNullable<ReceiveResult['shown']>
  /** Заказы, по которым приняли: закрыт или ждём остальное */
  orders: { id: string, number: number, status: ReceiveResult['status'], units: number }[]
  /** Номера заказов, которым ничего не пришло: остались открытыми */
  untouched: number[]
}

export function isActiveTask(task: Pick<ReceivingTask, 'status'>): boolean {
  return task.status === 'sent' || task.status === 'uploaded'
}

/** Заказы задания из списка поставок, по номерам */
export function taskOrders(task: Pick<ReceivingTask, 'orderIds'>, orders: SupplierOrder[]): SupplierOrder[] {
  const ids = new Set(task.orderIds)
  return orders.filter(o => ids.has(o.id)).sort((a, b) => a.number - b.number)
}

/**
 * Заказы задания — одним документом. Строки одного товара складываются
 * (заказано и уже пришло), название и артикул — из старшего заказа: телефону
 * всё равно, из какого заказа коробка, по заказам раскладывает «Принять»
 * (admin_receive_receiving_task). Удалённые товары — отдельными строками.
 */
export function mergeTaskOrders(orders: SupplierOrder[], id: string): SupplierOrder {
  const sorted = [...orders].sort((a, b) => a.number - b.number)
  const first = sorted[0]
  if (!first)
    throw new Error('в задании нет заказов')
  const byProduct = new Map<string, SupplierOrderLine>()
  const lines: SupplierOrderLine[] = []
  for (const order of sorted) {
    for (const line of order.lines) {
      const same = line.productId ? byProduct.get(line.productId) : undefined
      if (same) {
        same.quantity += line.quantity
        same.received += line.received
        same.costPrice ??= line.costPrice
        same.showOnReceipt = Boolean(same.showOnReceipt || line.showOnReceipt)
        continue
      }
      const copy = { ...line }
      if (line.productId)
        byProduct.set(line.productId, copy)
      lines.push(copy)
    }
  }
  lines.sort((a, b) => a.name.localeCompare(b.name, 'ru'))
  const open = sorted.filter(isOpenOrder)
  const status: SupplierOrderStatus = open.length
    ? (open.some(o => o.status === 'in_transit') ? 'in_transit' : 'ordered')
    : (sorted.every(o => o.status === 'cancelled') ? 'cancelled' : 'received')
  return { ...first, id, status, note: null, lines }
}

/** Строка сверки на ноутбуке */
export interface ReconcileLine {
  productId: string
  name: string
  sku: string | null
  /** Ждали — заказано минус уже пришедшее */
  waiting: number
  /** Посчитал телефон */
  counted: number
}

export function reconcileLines(merged: Pick<SupplierOrder, 'lines'>, counts: Record<string, number> | null): ReconcileLine[] {
  return merged.lines
    .filter((l): l is SupplierOrderLine & { productId: string } => Boolean(l.productId))
    .map(l => ({ productId: l.productId, name: l.name, sku: l.sku, waiting: remaining(l), counted: counts?.[l.productId] ?? 0 }))
}

/*
 * Сверка — таблицей «как в накладной» (30.11.2026). Владелец: «после загрузки
 * товара у меня должна открываться таблица товаров, как в накладных:
 * наименование товара, артикул, штрихкод, цена, цена закупа, количество,
 * рядом принято сколько, итого цена — это всё нужно для сверки».
 */

/** Товар строки в одном заказе задания */
export interface InvoicePart {
  number: number
  /** Сколько ещё ждём по этому заказу */
  rest: number
  /** Цена закупа — снимок в этом заказе */
  costPrice: number | null
}

/** Строка таблицы сверки */
export interface InvoiceLine extends ReconcileLine {
  /** Заказано всего по заказам задания и пришло раньше — «из N» у частично принятых */
  ordered: number
  receivedBefore: number
  /** Цена закупа из самого раннего заказа, где она есть; нет ни в одном — null */
  costPrice: number | null
  /** Разные цены закупа товара в заказах задания, по номерам заказов; одна — пусто */
  costPrices: number[]
  /** Заказы задания с этим товаром, старый первым — по ним «Оприходовать» раскладывает штуки */
  parts: InvoicePart[]
}

export function invoiceLines(orders: SupplierOrder[], merged: Pick<SupplierOrder, 'lines'>, counts: Record<string, number> | null): InvoiceLine[] {
  const parts = new Map<string, InvoicePart[]>()
  for (const order of [...orders].sort((a, b) => a.number - b.number)) {
    for (const line of order.lines) {
      if (!line.productId)
        continue
      const list = parts.get(line.productId) ?? []
      list.push({ number: order.number, rest: remaining(line), costPrice: line.costPrice })
      parts.set(line.productId, list)
    }
  }
  const source = new Map(merged.lines.filter(l => l.productId).map(l => [l.productId!, l]))
  return reconcileLines(merged, counts).map((line) => {
    const from = source.get(line.productId)!
    const own = parts.get(line.productId) ?? []
    const prices = [...new Set(own.map(p => p.costPrice).filter((p): p is number => p != null))]
    return { ...line, ordered: from.quantity, receivedBefore: from.received, costPrice: from.costPrice, costPrices: prices.length > 1 ? prices : [], parts: own }
  })
}

/**
 * Как «Оприходовать» раскладывает штуки товара по заказам задания —
 * повторяет admin_receive_receiving_task (миграция 20261128120000): старые
 * первыми, каждому — до заказанного, лишнее — последнему. От раскладки
 * зависит цена: у одного товара в разных заказах она бывает разной.
 */
export function splitAcross(parts: Pick<InvoicePart, 'rest'>[], quantity: number): number[] {
  let left = Math.max(quantity, 0)
  return parts.map((part, i) => {
    const take = i === parts.length - 1 ? left : Math.min(left, part.rest)
    left -= take
    return take
  })
}

/** Сумма закупа строки, если принять quantity; цены закупа нет ни в одном заказе — null */
export function lineCost(line: Pick<InvoiceLine, 'parts'>, quantity: number): number | null {
  if (!line.parts.some(p => p.costPrice != null))
    return null
  const takes = splitAcross(line.parts, quantity)
  return line.parts.reduce((sum, p, i) => sum + (p.costPrice ?? 0) * takes[i]!, 0)
}

/**
 * Итого таблицы: по заказу — что ещё ждём, принято — что сейчас оприходуем.
 * Деньги — orderMoney, как у окна «Принять», по кускам раскладки: у каждого
 * куска цена его заказа. Без цены закупа в сумму не входит.
 */
export function invoiceMoney(
  lines: InvoiceLine[],
  quantities: Record<string, number>,
  products: Map<string, { price: number }>,
): { ordered: OrderMoney, accepted: OrderMoney } {
  const pieces = (quantityOf: (l: InvoiceLine) => number) => lines.flatMap((l) => {
    const salePrice = salePriceOf(l, products)
    const takes = splitAcross(l.parts, quantityOf(l))
    return l.parts.map((p, i) => ({ quantity: takes[i]!, costPrice: p.costPrice, salePrice }))
  })
  return {
    ordered: orderMoney(pieces(l => l.waiting)),
    accepted: orderMoney(pieces(l => quantities[l.productId] ?? 0)),
  }
}

/**
 * Недовоз по сверке (30.11.2026): чего не хватит, если оприходовать
 * quantities, — по заказам, куда штуки не лягут (раскладка splitAcross), и по
 * их ценам. Для суммы недостачи и сообщения поставщику.
 */
export function invoiceShortage(lines: InvoiceLine[], quantities: Record<string, number>): Shortage {
  const numbers: number[] = []
  const items = lines.flatMap((line): ShortageItem[] => {
    const takes = splitAcross(line.parts, quantities[line.productId] ?? 0)
    const short = line.parts
      .map((p, i) => ({ number: p.number, missing: Math.max(p.rest - takes[i]!, 0), costPrice: p.costPrice }))
      .filter(p => p.missing > 0)
    if (!short.length)
      return []
    numbers.push(...short.map(p => p.number))
    const prices = [...new Set(short.map(p => p.costPrice))]
    return [{
      name: line.name,
      sku: line.sku,
      missing: short.reduce((n, p) => n + p.missing, 0),
      unitPrice: prices.length === 1 ? prices[0]! : null,
      cost: short.every(p => p.costPrice != null) ? short.reduce((n, p) => n + p.missing * p.costPrice!, 0) : null,
    }]
  })
  return shortageOf(items, numbers)
}

/** Итог сверки: сколько строк совпало, где недостача и где лишнее */
export function reconcileSummary(lines: ReconcileLine[], quantities: Record<string, number>): { match: number, short: number, extra: number, units: number } {
  let match = 0
  let short = 0
  let extra = 0
  let units = 0
  for (const line of lines) {
    const got = quantities[line.productId] ?? 0
    units += got
    if (got === line.waiting)
      match++
    else if (got < line.waiting)
      short++
    else
      extra++
  }
  return { match, short, extra, units }
}
