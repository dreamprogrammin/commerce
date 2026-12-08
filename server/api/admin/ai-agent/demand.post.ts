/**
 * Агент, шаг 4 по слову Главного робота (7.12.2026): пересчитать спрос
 * товаров, если сегодня по Алматы ещё не считали. Бесплатно — считает база по
 * уже собранным цифрам «Спроса».
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  return runAgentDemand(db, event.context.adminId ?? null)
})
