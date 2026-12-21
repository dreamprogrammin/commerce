/** Удалить запись */
export default defineEventHandler(async (event) => {
  const { db } = await requireVault(event)
  const id = getRouterParam(event, 'id') ?? ''
  if (!/^[0-9a-f-]{36}$/.test(id))
    throw createError({ statusCode: 400, message: 'Неверная запись' })
  const { error } = await db.from('vault_items').delete().eq('id', id)
  if (error)
    throw createError({ statusCode: 500, message: error.message })
  return { ok: true }
})
