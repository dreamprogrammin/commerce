import type { ReceivingTask, ReceivingTaskData } from './receivingTasks'
import type { SupplierOrder } from './supplierOrders'
import { mergeTaskOrders, taskOrders } from './receivingTasks'
import { remaining } from './supplierOrders'

/**
 * Приёмка в Telegram (29 ноября 2026). Владелец: «пишешь артикул — появляется
 * динамический поиск с картинкой и с небольшими данными о товаре; если это он —
 * пишешь фактическое количество и смахиваешь вправо, это значит товар принят…
 * когда приёмка завершена — „загрузить в компьютер“, дальше сверка». Ответы:
 * считать в боте может только владелец (его Telegram привязан к админ-аккаунту),
 * на ноутбуке после сверки — одна кнопка «Оприходовать».
 *
 * Мини-приложение бота — страница pages/tg/receiving.vue. Счёт уходит тем же
 * admin_upload_receiving_count, что и со страницы счёта в браузере
 * (pages/admin/receiving/count/[task].vue); сверка и остаток — на ноутбуке.
 *
 * Здесь — без браузера и сети: строки задания, поиск, черновик, итоги.
 */

/** Строка задания в мини-приложении: товар заказа с фото и тем, что о нём нужно знать у коробки */
export interface TgReceiveLine {
  productId: string
  name: string
  sku: string | null
  barcode: string | null
  /** Путь картинки в бакете товаров — как в products.imageUrl */
  imageUrl: string | null
  /** Цена на сайте со скидкой */
  price: number | null
  /** Остаток на сайте сейчас */
  stock: number | null
  /** Заказано по заказам задания */
  quantity: number
  /** Принято раньше (окном «Принять» или прошлой приёмкой) */
  received: number
  /** Ждём: заказано минус принято раньше */
  waiting: number
}

/** Строки документа задания. Удалённый товар (productId null) принять нельзя — его нет */
export function tgReceiveLines(doc: Pick<ReceivingTaskData, 'order' | 'products'>): TgReceiveLine[] {
  const lines: TgReceiveLine[] = []
  for (const line of doc.order.lines) {
    if (!line.productId)
      continue
    const product = doc.products[line.productId]
    lines.push({
      productId: line.productId,
      name: product?.name ?? line.name,
      sku: product?.sku ?? line.sku,
      barcode: product?.barcode ?? null,
      imageUrl: product?.imageUrl ?? null,
      price: product ? product.price : null,
      stock: product ? product.stock : null,
      quantity: line.quantity,
      received: line.received,
      waiting: remaining(line),
    })
  }
  return lines
}

/** Код без пробелов, дефисов, точек и косых: «ABC-12 3» и «abc123» — одно */
function compactCode(s: string): string {
  return s.toLowerCase().replace(/ё/g, 'е').replace(/[\s\-_./\\]+/g, '')
}

function words(s: string): string[] {
  return s.toLowerCase().replace(/ё/g, 'е').split(/\s+/).filter(Boolean)
}

/**
 * Поиск по мере набора. Ближе к началу — точный артикул, точный штрихкод,
 * начало артикула, артикул или штрихкод с этим куском, затем название, в
 * котором есть все слова запроса. Пустой запрос — строки как есть.
 */
export function searchTgReceiveLines(lines: TgReceiveLine[], query: string): TgReceiveLine[] {
  const code = compactCode(query)
  if (!code)
    return lines
  const queryWords = words(query)
  const ranked: { line: TgReceiveLine, rank: number, index: number }[] = []
  lines.forEach((line, index) => {
    const sku = line.sku ? compactCode(line.sku) : ''
    const barcode = line.barcode ? compactCode(line.barcode) : ''
    const name = line.name.toLowerCase().replace(/ё/g, 'е')
    let rank = -1
    if (sku && sku === code)
      rank = 0
    else if (barcode && barcode === code)
      rank = 1
    else if (sku.startsWith(code))
      rank = 2
    else if (sku.includes(code) || barcode.includes(code))
      rank = 3
    else if (queryWords.every(w => name.includes(w)))
      rank = 4
    if (rank >= 0)
      ranked.push({ line, rank, index })
  })
  return ranked.sort((a, b) => a.rank - b.rank || a.index - b.index).map(r => r.line)
}

/**
 * Черновик счёта в Telegram: товар → штук. Строка есть в counts — она
 * «принята» смахиванием, в том числе с нулём («не пришло»). base — сколько
 * по заказам задания было принято, когда начали считать: стало больше —
 * принимали где-то ещё, и счёт устарел (как у страницы счёта в браузере).
 */
export interface TgReceiveDraft {
  counts: Record<string, number>
  base: number
  savedAt: string
}

export const tgReceiveDraftKey = (taskId: string) => `tg-receive:${taskId}`

/** Сохранённый черновик — только по строкам задания и только целые 0–9999; иначе null */
export function readTgReceiveDraft(raw: string | null, productIds: string[]): TgReceiveDraft | null {
  if (!raw)
    return null
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  }
  catch {
    return null
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
    return null
  const { counts, base, savedAt } = parsed as { counts?: unknown, base?: unknown, savedAt?: unknown }
  if (!counts || typeof counts !== 'object' || Array.isArray(counts))
    return null
  if (typeof base !== 'number' || !Number.isInteger(base) || base < 0)
    return null
  if (typeof savedAt !== 'string' || Number.isNaN(Date.parse(savedAt)))
    return null
  const ids = new Set(productIds)
  const clean: Record<string, number> = {}
  for (const [id, n] of Object.entries(counts as Record<string, unknown>)) {
    if (ids.has(id) && typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 9999)
      clean[id] = n
  }
  return Object.keys(clean).length ? { counts: clean, base, savedAt } : null
}

export type TgLineState = 'pending' | 'match' | 'short' | 'extra'

/** Строка против счёта: не принята, сходится, не хватает или лишнее — и на сколько */
export function tgLineState(line: Pick<TgReceiveLine, 'productId' | 'waiting'>, counts: Record<string, number>): { state: TgLineState, diff: number } {
  const counted = counts[line.productId]
  if (counted === undefined)
    return { state: 'pending', diff: 0 }
  if (counted === line.waiting)
    return { state: 'match', diff: 0 }
  return counted < line.waiting ? { state: 'short', diff: line.waiting - counted } : { state: 'extra', diff: counted - line.waiting }
}

export interface TgReceiveSummary {
  /** Строк, которые считают: ждём по ним или их всё же посчитали */
  lines: number
  accepted: number
  pending: number
  /** Штук в принятых строках */
  units: number
  /** Ждём всего, штук */
  waiting: number
  match: number
  short: number
  extra: number
}

export function tgReceiveSummary(lines: TgReceiveLine[], counts: Record<string, number>): TgReceiveSummary {
  const summary: TgReceiveSummary = { lines: 0, accepted: 0, pending: 0, units: 0, waiting: 0, match: 0, short: 0, extra: 0 }
  for (const line of lines) {
    summary.waiting += line.waiting
    const { state } = tgLineState(line, counts)
    // Принято раньше целиком и не считали — ждать нечего, это не «осталось»
    if (state === 'pending' && line.waiting === 0)
      continue
    summary.lines++
    if (state === 'pending') {
      summary.pending++
      continue
    }
    summary.accepted++
    summary.units += counts[line.productId]!
    summary[state]++
  }
  return summary
}

/** Задание в списке мини-приложения */
export interface TgTaskSummary {
  id: string
  status: ReceivingTask['status']
  supplier: string
  numbers: number[]
  /** Позиций, по которым ещё ждём */
  positions: number
  /** Ждём всего, штук */
  waiting: number
  sentAt: string
  uploadedAt: string | null
}

/** Активные задания для списка: по поставщику, заказы с номерами, сколько ждём. Задание без заказов пропускается */
export function tgTaskSummaries(tasks: ReceivingTask[], orders: SupplierOrder[], supplierName: (id: string) => string): TgTaskSummary[] {
  const out: TgTaskSummary[] = []
  for (const task of tasks) {
    const own = taskOrders(task, orders)
    if (!own.length)
      continue
    const merged = mergeTaskOrders(own, task.id)
    const open = merged.lines.filter(l => l.productId && remaining(l) > 0)
    out.push({
      id: task.id,
      status: task.status,
      supplier: supplierName(task.supplierId),
      numbers: own.map(o => o.number),
      positions: open.length,
      waiting: open.reduce((sum, l) => sum + remaining(l), 0),
      sentAt: task.sentAt,
      uploadedAt: task.uploadedAt,
    })
  }
  return out.sort((a, b) => (a.status === b.status ? a.supplier.localeCompare(b.supplier, 'ru') : a.status === 'sent' ? -1 : 1))
}
