/**
 * Одобрить или отклонить черновик агента: `{ approve: boolean, gold?: true }`.
 * gold (16.12.2026) — «В эталоны»: одобрить и положить текст в эталоны, им
 * подражают Писатель и Описатель. До миграции эталонов — 409, черновик не тронут.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const id = Number(getRouterParam(event, 'id'))
  const body = await readBody<{ approve?: unknown, gold?: unknown }>(event)
  if (!Number.isInteger(id) || id <= 0 || typeof body?.approve !== 'boolean')
    throw createError({ statusCode: 400, message: 'Нет такого черновика' })
  const gold = body.gold === true
  if (gold && !body.approve)
    throw createError({ statusCode: 400, message: 'В эталоны — только одобренный текст' })
  if (gold)
    await requireGold(db)
  const adminId = event.context.adminId ?? null
  const outcome = await decideAgentDraft(event, db, id, body.approve, adminId)
  if (!gold || outcome !== 'approved')
    return { outcome }
  return { outcome, gold: await saveDraftGold(db, id, adminId) }
})
