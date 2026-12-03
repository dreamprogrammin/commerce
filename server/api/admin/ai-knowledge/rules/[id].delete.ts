/** Убрать правило или вернуть запрос из «Не использовать» */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const id = Number(getRouterParam(event, 'id'))
  if (!Number.isInteger(id) || id <= 0)
    throw createError({ statusCode: 400, message: 'Нет такого правила' })
  const { data, error } = await db.from('ai_knowledge_rules').delete().eq('id', id).select('id')
  if (error)
    aiKnowledgeWriteFailure(error)
  if (!data?.length)
    throw createError({ statusCode: 404, message: 'Уже убрано — обновите страницу' })
  return { ok: true }
})
