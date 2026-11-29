/**
 * Телефон: «Отправить на ноутбук» (28.11.2026). Тело: `{ counts, base }` —
 * товар → штук и сколько по заказам задания было принято, когда начинали
 * счёт. Остаток не меняется: принимает ноутбук.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const taskId = taskIdParam(getRouterParam(event, 'id'))
  const body = await readBody<{ counts?: unknown, base?: unknown }>(event)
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

  const { data, error } = await db.rpc('admin_upload_receiving_count', {
    p_task_id: taskId,
    p_counts: counts,
    p_base: base,
    p_admin_id: event.context.adminId,
  })
  if (error)
    throwReceivingRpcError(error)
  return data as { id: string, status: 'uploaded', revision: number, uploaded_at: string, units: number }
})
