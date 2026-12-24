/**
 * «Налить свежее» у трубы Merchant Center на «Прокачать ИИ» (7.12.2026): показы и
 * клики товаров во вкладке «Покупки» за 3 месяца и их статусы. Google не
 * пускает — его причина как есть (400), не ответил — 502.
 *
 * Один налив за раз (8.12.2026): уже идёт — { off: 'busy' }; auto — сама
 * страница при открытии, налито уже кем-то — { off: 'fresh' }.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const body = await readBody<{ auto?: unknown } | null>(event).catch(() => null)
  try {
    return await refreshAiMerchant(db, event.context.adminId, undefined, { auto: body?.auto === true })
  }
  catch (e: any) {
    if (e?.statusCode)
      throw e
    throw createError({ statusCode: e instanceof ScAccessError ? 400 : 502, message: e?.message ?? 'Merchant Center не ответил' })
  }
})
