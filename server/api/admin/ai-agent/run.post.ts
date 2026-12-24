/**
 * Агент «Прокачать ИИ», шаг 2 (5.12.2026): написать один черновик. Страница
 * «На одобрение» и дашборд зовут, пока `more` (не больше 5 в день).
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  return runAgentDraft(db, event.context.adminId ?? null)
})
