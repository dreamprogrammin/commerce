/**
 * «Дозаказать» на «Товарах поставщиков» (2 декабря 2026): товар поставщика
 * уже есть у нас — в заказ поставщику ложится наш товар, а не второй
 * (reorderFromOffer, server/utils/supplierOffers.ts). Тело:
 * `{ offerId, item, productId, quantity }`: товар поста по номеру, наш товар
 * с тем же артикулом и сколько штук.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const body = await readBody<{ offerId?: unknown, item?: unknown, productId?: unknown, quantity?: unknown }>(event)
  const offerId = body?.offerId
  const productId = body?.productId
  const item = Number(body?.item ?? 0)
  const quantity = Number(body?.quantity)
  if (!isUuid(offerId) || !isUuid(productId))
    throw createError({ statusCode: 400, message: 'Не указан товар' })
  if (!Number.isInteger(item) || item < 0 || item > 99)
    throw createError({ statusCode: 400, message: 'Не указан товар поста' })
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 9999)
    throw createError({ statusCode: 400, message: 'Количество — целое число от 1 до 9999' })
  return reorderFromOffer(db, event.context.adminId, offerId, item, productId, quantity)
})
