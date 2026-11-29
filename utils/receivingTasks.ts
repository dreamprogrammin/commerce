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
import type { DeliveriesData, ReceiveResult, SupplierOrder, SupplierOrderLine, SupplierOrderStatus } from './supplierOrders'
import { isOpenOrder, remaining } from './supplierOrders'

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
