import { PRODUCT_INTERNAL_COLUMNS } from '~/utils/productColumns'

/**
 * Служебные поля товара для формы правки в админке (28.12.2026): закупка,
 * поставщик, минимальный остаток, сколько дозаказать. Браузер их у базы не
 * запрашивает (`utils/productColumns.ts`), остальное форма читает сама.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const productId = getRouterParam(event, 'id')
  if (!isUuid(productId))
    throw createError({ statusCode: 400, message: 'Неверный id товара' })

  const { data, error } = await db.from('products')
    .select(PRODUCT_INTERNAL_COLUMNS.join(', '))
    .eq('id', productId)
    .maybeSingle()
  if (error)
    throw createError({ statusCode: 500, message: error.message })
  if (!data)
    throw createError({ statusCode: 404, message: 'Товар не найден — возможно, его удалили' })
  return data
})
