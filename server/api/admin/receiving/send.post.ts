import { parseDay } from '~/utils/receivingDay'

/**
 * «Выгрузить на телефон» (28.11.2026). Тело: `{ orderIds, day }` — заказы
 * выбранных поставщиков этого дня и сам день, ГГГГ-ММ-ДД. По заданию на
 * поставщика; у поставщика задание уже на телефоне — его состав заменяется.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const body = await readBody<{ orderIds?: unknown, day?: unknown }>(event)
  const orderIds = body?.orderIds
  if (!Array.isArray(orderIds) || !orderIds.length || orderIds.length > 200 || !orderIds.every(isUuid))
    throw createError({ statusCode: 400, message: 'Не выбраны поставщики' })
  const day = parseDay(body?.day)
  if (!day)
    throw createError({ statusCode: 400, message: 'День приёмки — ГГГГ-ММ-ДД' })

  const { data, error } = await db.rpc('admin_send_receiving_tasks', {
    p_order_ids: orderIds,
    p_day: day,
    p_admin_id: event.context.adminId,
  })
  if (error)
    throwReceivingRpcError(error)
  return data as { id: string, supplier_id: string, order_ids: string[], status: 'sent', sent_at: string }[]
})
