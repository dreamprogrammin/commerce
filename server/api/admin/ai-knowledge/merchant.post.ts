/**
 * «Налить» канистру Merchant Center на «Прокачать ИИ» (7.12.2026): показы и
 * клики товаров во вкладке «Покупки» за 3 месяца и их статусы. Google не
 * пускает — его причина как есть (400), не ответил — 502.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  try {
    return await refreshAiMerchant(db, event.context.adminId)
  }
  catch (e: any) {
    if (e?.statusCode)
      throw e
    throw createError({ statusCode: e instanceof ScAccessError ? 400 : 502, message: e?.message ?? 'Merchant Center не ответил' })
  }
})
