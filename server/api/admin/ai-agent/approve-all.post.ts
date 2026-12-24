/**
 * «Одобрить все» (5.12.2026): каждый ждущий черновик — той же функцией базы,
 * что и по одному; правленые после черновика страницы не трогаются.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const body = await readBody<{ ids?: unknown }>(event)
  const ids = Array.isArray(body?.ids) ? body.ids.filter((x): x is number => Number.isInteger(x) && (x as number) > 0).slice(0, 100) : []
  if (!ids.length)
    throw createError({ statusCode: 400, message: 'Нечего одобрять' })
  const outcomes: Record<string, number> = {}
  for (const id of ids) {
    const outcome = await decideAgentDraft(event, db, id, true, event.context.adminId ?? null)
    outcomes[outcome] = (outcomes[outcome] ?? 0) + 1
  }
  return { outcomes }
})
