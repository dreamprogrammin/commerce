import type { SupabaseClient } from '@supabase/supabase-js'
import type { ReceivingData, ReceivingTask, ReceivingTaskData, ReceivingTaskStatus } from '~/utils/receivingTasks'
import { mergeTaskOrders } from '~/utils/receivingTasks'

/**
 * Приёмка товаров: задания на телефон (28 ноября 2026) — utils/receivingTasks.ts.
 *
 * До миграции 20261128120000 таблицы нет (превью `dev` смотрит в боевую
 * базу): тогда `tasksReady: false`, страницы говорят, что выгрузка на телефон
 * заработает после миграции, а функции отвечают 409 с тем же текстом.
 *
 * Только с клиентом сервиса после `requireAdmin`.
 */

const TASK_COLUMNS = 'id, supplier_id, order_ids, day, status, counts, base, revision, sent_at, uploaded_at'
const NO_TABLE = new Set(['PGRST205', '42P01'])
export const NO_TASKS_MESSAGE = 'Выгрузка на телефон заработает после миграции базы 20261128120000'

interface TaskRow {
  id: string
  supplier_id: string
  order_ids: string[]
  day: string
  status: ReceivingTaskStatus
  counts: Record<string, number> | null
  base: number | null
  revision: number
  sent_at: string
  uploaded_at: string | null
}

function toTask(r: TaskRow): ReceivingTask {
  return {
    id: r.id,
    supplierId: r.supplier_id,
    orderIds: r.order_ids,
    day: r.day,
    status: r.status,
    counts: r.counts,
    base: r.base,
    revision: r.revision,
    sentAt: r.sent_at,
    uploadedAt: r.uploaded_at,
  }
}

/** Задания на телефоне и посчитанные; ready false — миграции 20261128120000 нет */
export async function loadActiveTasks(db: SupabaseClient): Promise<{ ready: boolean, tasks: ReceivingTask[] }> {
  const { data, error } = await db.from('receiving_tasks')
    .select(TASK_COLUMNS)
    .in('status', ['sent', 'uploaded'])
    .order('sent_at', { ascending: false })
    .limit(200)
  if (error) {
    if (NO_TABLE.has(error.code)) {
      console.warn('[receiving] заданий нет — миграция 20261128120000 не применена?', error.code)
      return { ready: false, tasks: [] }
    }
    throw createError({ statusCode: 500, message: error.message })
  }
  return { ready: true, tasks: (data as TaskRow[] ?? []).map(toTask) }
}

/** «Приёмка товаров»: поставки (как в «Поставках») и задания на телефоне */
export async function loadReceivingData(db: SupabaseClient, now = new Date()): Promise<ReceivingData> {
  const [deliveries, tasks] = await Promise.all([loadDeliveries(db, now), loadActiveTasks(db)])
  return { ...deliveries, tasksReady: tasks.ready, tasks: tasks.tasks }
}

/**
 * Документ для телефона: заказы задания одним списком, фото, штрихкоды и
 * артикулы. Задание отозвано или принято — документ всё равно отдаётся, чтобы
 * экран сказал, что с ним стало, а не «не найдено».
 */
export async function loadTaskDocument(db: SupabaseClient, taskId: string): Promise<ReceivingTaskData> {
  const { data: row, error } = await db.from('receiving_tasks').select(TASK_COLUMNS).eq('id', taskId).maybeSingle()
  if (error) {
    if (NO_TABLE.has(error.code))
      throw createError({ statusCode: 409, message: NO_TASKS_MESSAGE })
    throw createError({ statusCode: 500, message: error.message })
  }
  if (!row)
    throw createError({ statusCode: 404, message: 'Задание на приёмку не найдено' })
  const task = toTask(row as TaskRow)
  const data = await loadDeliveries(db)
  const orders = data.orders.filter(o => task.orderIds.includes(o.id))
  if (!orders.length)
    throw createError({ statusCode: 404, message: 'Заказов этого задания уже нет в поставках — они закрыты давно' })
  const doc = await receiveDocument(db, data, mergeTaskOrders(orders, task.id))
  return { ...doc, task, numbers: orders.map(o => o.number).sort((a, b) => a - b) }
}

/**
 * Тело «счёт телефона»: `{ counts, base }` — товар → штук (0–9999) и сколько
 * по заказам задания было принято, когда начинали счёт. Общее для страницы
 * счёта в браузере и мини-приложения Telegram.
 */
export function parseCountBody(body: { counts?: unknown, base?: unknown } | null | undefined): { counts: Record<string, number>, base: number } {
  const counts = body?.counts
  if (!counts || typeof counts !== 'object' || Array.isArray(counts) || Object.keys(counts).length > 300)
    throw createError({ statusCode: 400, message: 'Не передан счёт' })
  for (const [productId, n] of Object.entries(counts)) {
    if (!isUuid(productId) || !Number.isInteger(n) || (n as number) < 0 || (n as number) > 9999)
      throw createError({ statusCode: 400, message: 'Посчитать можно от 0 до 9999 штук' })
  }
  const base = body?.base
  if (!Number.isInteger(base) || (base as number) < 0)
    throw createError({ statusCode: 400, message: 'Не передано, с чего начинали счёт' })
  return { counts: counts as Record<string, number>, base: base as number }
}

export function taskIdParam(id: string | undefined): string {
  if (!isUuid(id))
    throw createError({ statusCode: 400, message: 'Неверный id задания' })
  return id
}

/**
 * Отказ функций приёмки. Функции нет (PGRST202) — миграция не применена: 409
 * с понятным текстом. «Счёт устарел» и «телефон прислал новый счёт» — 409 с
 * причиной в `data.reason` (stale, recount): страница по ней знает, что делать.
 */
export function throwReceivingRpcError(error: { code?: string, message: string, hint?: string | null }): never {
  if (error.code === 'PGRST202')
    throw createError({ statusCode: 409, message: NO_TASKS_MESSAGE })
  if (error.code === 'P0001' && (error.hint === 'stale' || error.hint === 'recount'))
    throw createError({ statusCode: 409, message: error.message, data: { reason: error.hint } })
  if (error.code === '23505')
    throw createError({ statusCode: 409, message: 'Этого поставщика только что выгрузили на телефон — обновите страницу' })
  throwRpcError(error)
}
