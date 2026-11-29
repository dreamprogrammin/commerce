import type { ReceivingTaskResult } from '~/utils/receivingTasks'

/**
 * Ноутбук: «Принять» итог сверки (28.11.2026). Тело: `{ items, revision,
 * close? }` — товар и сколько принять, номер счёта телефона, который видели,
 * и «остального не будет». Штуки раскладывает по заказам задания база
 * (admin_receive_receiving_task), каждый заказ принимается, как окном
 * «Принять»: остаток, «Товар снова в наличии», показ новых товаров.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const taskId = taskIdParam(getRouterParam(event, 'id'))
  const body = await readBody<{ items?: unknown, revision?: unknown, close?: unknown }>(event)
  const items = parseOrderItems(body?.items, 0)
  const revision = body?.revision
  if (!Number.isInteger(revision) || (revision as number) < 1)
    throw createError({ statusCode: 400, message: 'Не передан номер счёта телефона' })

  const { data, error } = await db.rpc('admin_receive_receiving_task', {
    p_task_id: taskId,
    p_items: items,
    p_revision: revision,
    p_admin_id: event.context.adminId,
    p_close: body?.close === true,
  })
  if (error)
    throwReceivingRpcError(error)
  return data as ReceivingTaskResult
})
