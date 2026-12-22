/** План совета: reject — какие дела не делаем, approve — «Одобрить»; сделанные не трогаем */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const { id, reject, approve } = await readBody<{ id?: unknown, reject?: unknown, approve?: unknown }>(event) ?? {}
  const isId = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0
  if (!isId(id) || typeof approve !== 'boolean' || !Array.isArray(reject) || reject.length > 100 || !reject.every(isId))
    throw createError({ statusCode: 400, message: 'Нужны совет, снятые пункты и ответ' })
  await planCouncil(db, id, reject, approve, event.context.adminId ?? null)
  return { ok: true }
})
