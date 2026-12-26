/**
 * Что Описатель уже знает о товаре поставщика — карточка в форме «На сайт»
 * до нажатия «Сгенерировать» (24.12.2026). Только чтение, модель не зовёт.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const { id, item: raw } = getQuery(event)
  const item = Number(raw ?? 0)
  if (typeof id !== 'string' || !isUuid(id) || !Number.isInteger(item) || item < 0)
    throw createError({ statusCode: 400, message: 'Нужны товар поставщика и номер товара в посте' })
  return writerBrief(db, id, item)
})
