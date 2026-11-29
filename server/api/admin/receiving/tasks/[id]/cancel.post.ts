/** «Отозвать с телефона» (28.11.2026): задание снимается, счёт не принимается. */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const { data, error } = await db.rpc('admin_cancel_receiving_task', {
    p_task_id: taskIdParam(getRouterParam(event, 'id')),
    p_admin_id: event.context.adminId,
  })
  if (error)
    throwReceivingRpcError(error)
  return data as { id: string, status: 'cancelled' }
})
