/**
 * Мини-приложение бота: документ задания — заказы поставщика одним списком,
 * фото, артикулы и штрихкоды (тот же, что у страницы счёта в браузере).
 */
export default defineEventHandler(async (event) => {
  const { db } = await requireTelegramAdmin(event)
  return loadTaskDocument(db, taskIdParam(getRouterParam(event, 'id')))
})
