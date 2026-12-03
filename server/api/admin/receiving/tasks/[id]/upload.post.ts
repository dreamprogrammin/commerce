/**
 * Телефон: «Отправить на ноутбук» (28.11.2026). Тело: `{ counts, base }` —
 * товар → штук и сколько по заказам задания было принято, когда начинали
 * счёт. Остаток не меняется: принимает ноутбук.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const taskId = taskIdParam(getRouterParam(event, 'id'))
  const { counts, base } = parseCountBody(await readBody<{ counts?: unknown, base?: unknown }>(event))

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
