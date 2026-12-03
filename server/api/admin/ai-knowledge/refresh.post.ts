/**
 * «Обновить» в «Прокачать ИИ»: запросы по страницам из Search Console за
 * 3 месяца — в хранилище знаний. Google не пускает — его причина как есть
 * (400), не ответил — 502.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  try {
    return await refreshAiKnowledge(db, event.context.adminId)
  }
  catch (e: any) {
    if (e?.statusCode)
      throw e
    throw createError({ statusCode: e instanceof ScAccessError ? 400 : 502, message: e?.message ?? 'Search Console не ответил' })
  }
})
