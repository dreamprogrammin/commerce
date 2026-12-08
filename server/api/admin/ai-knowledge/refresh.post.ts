/**
 * «Обновить» в «Прокачать ИИ»: запросы по страницам из Search Console за
 * 3 месяца — в хранилище знаний. Google не пускает — его причина как есть
 * (400), не ответил — 502.
 *
 * Один налив за раз (8.12.2026): уже идёт — { off: 'busy' }. auto — сама
 * страница при открытии: наливает, только если всё ещё старое, иначе
 * { off: 'fresh' } (пока страница была открыта, налила другая вкладка).
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const body = await readBody<{ auto?: unknown } | null>(event).catch(() => null)
  try {
    return await refreshAiKnowledge(db, event.context.adminId, undefined, { auto: body?.auto === true })
  }
  catch (e: any) {
    if (e?.statusCode)
      throw e
    throw createError({ statusCode: e instanceof ScAccessError ? 400 : 502, message: e?.message ?? 'Search Console не ответил' })
  }
})
