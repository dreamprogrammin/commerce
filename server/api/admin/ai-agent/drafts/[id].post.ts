/** Одобрить или отклонить черновик агента: `{ approve: boolean }` */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const id = Number(getRouterParam(event, 'id'))
  const body = await readBody<{ approve?: unknown }>(event)
  if (!Number.isInteger(id) || id <= 0 || typeof body?.approve !== 'boolean')
    throw createError({ statusCode: 400, message: 'Нет такого черновика' })
  return { outcome: await decideAgentDraft(event, db, id, body.approve, event.context.adminId ?? null) }
})
