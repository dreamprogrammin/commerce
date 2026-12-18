/** «Сделано» / «Не то» на вывод совета */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const id = Number(getRouterParam(event, 'id'))
  const { status } = await readBody<{ status?: unknown }>(event) ?? {}
  if (!Number.isSafeInteger(id) || id < 1)
    throw createError({ statusCode: 400, message: 'Нужен номер вывода' })
  if (status !== 'done' && status !== 'rejected')
    throw createError({ statusCode: 400, message: 'Ответ — «Сделано» или «Не то»' })
  await decideConclusion(db, id, status, event.context.adminId ?? null)
  return { ok: true }
})
