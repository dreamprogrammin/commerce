/**
 * Мини-приложение бота: «Приёмка завершена — загрузить в компьютер». Тот же
 * счёт, что «На ноутбук» со страницы в браузере: остаток не меняется, на
 * ноутбуке — «Загрузить с телефона», сверка и «Оприходовать».
 */
export default defineEventHandler(async (event) => {
  const { db, adminId } = await requireTelegramAdmin(event)
  const taskId = taskIdParam(getRouterParam(event, 'id'))
  const { counts, base } = parseCountBody(await readBody<{ counts?: unknown, base?: unknown }>(event))
  const { data, error } = await db.rpc('admin_upload_receiving_count', {
    p_task_id: taskId,
    p_counts: counts,
    p_base: base,
    p_admin_id: adminId,
  })
  if (error)
    throwReceivingRpcError(error)
  return data as { id: string, status: 'uploaded', revision: number, uploaded_at: string, units: number }
})
