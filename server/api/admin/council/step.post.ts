/** Следующая реплика совета — её просит открытая страница (18.12.2026) */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const { id } = await readBody<{ id?: unknown }>(event) ?? {}
  if (!Number.isSafeInteger(id) || (id as number) < 1)
    throw createError({ statusCode: 400, message: 'Нужен номер совета' })
  return stepCouncil(db, id as number)
})
