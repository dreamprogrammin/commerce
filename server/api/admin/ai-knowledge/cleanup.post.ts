/**
 * Агент «Прокачать ИИ», шаг 1 (4.12.2026): один проход чистки запросов
 * последнего обновления. Страница зовёт после «Обновить» и пока `more`.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  return cleanupAiKnowledge(db, event.context.adminId ?? null)
})
