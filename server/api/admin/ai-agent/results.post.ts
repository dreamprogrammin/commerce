/**
 * Агент, шаг 3 по слову Главного робота (7.12.2026): проверить одобренные
 * тексты, у которых прошло 4 недели, — поднялась ли страница в Google.
 * Без модели; Search Console тем же ключом.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  return runAgentResults(db, event.context.adminId ?? null)
})
