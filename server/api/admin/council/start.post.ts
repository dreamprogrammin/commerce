/** «Начать совет» (18.12.2026): без владельца совет не начинается */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const { id } = await readBody<{ id?: unknown }>(event) ?? {}
  if (!Number.isSafeInteger(id) || (id as number) < 1)
    throw createError({ statusCode: 400, message: 'Нужен номер совета' })
  await startCouncil(db, id as number)
  return { ok: true }
})
