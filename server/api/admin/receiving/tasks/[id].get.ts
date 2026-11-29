/**
 * Документ задания для телефона (28.11.2026): заказы поставщика одним
 * списком — строки, фото, остаток, штрихкоды и артикулы.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  return loadTaskDocument(db, taskIdParam(getRouterParam(event, 'id')))
})
