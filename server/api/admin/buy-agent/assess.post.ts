/**
 * Оценщик (11.12.2026): запросы покупателя и разбор ИИ для новых
 * прочитанных товаров — по проходу каждого (до 40 постов). `more` — есть
 * ещё. Расход — в бюджет закупа.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  return buyAssess(db, event.context.adminId ?? null)
})
