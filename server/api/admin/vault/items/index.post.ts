/** Сохранить запись — шифр из браузера; новая без id */
export default defineEventHandler(async (event) => {
  const { db } = await requireVault(event)
  const b = await readBody<{ id?: unknown, iv?: unknown, ciphertext?: unknown }>(event)
  const b64 = (v: unknown, min: number, max: number) => typeof v === 'string' && v.length >= min && v.length <= max && /^[A-Z0-9+/]+={0,2}$/i.test(v)
  if (!b64(b?.iv, 12, 40) || !b64(b?.ciphertext, 16, 200_000))
    throw createError({ statusCode: 400, message: 'Неверная запись' })
  const { count } = await db.from('vault_meta').select('id', { count: 'exact', head: true })
  if (!count)
    throw createError({ statusCode: 409, message: 'Сначала задайте мастер-пароль' })
  const row = { iv: b!.iv as string, ciphertext: b!.ciphertext as string, updated_at: new Date().toISOString(), updated_by: event.context.adminId }
  if (b?.id !== undefined) {
    if (typeof b.id !== 'string' || !/^[0-9a-f-]{36}$/.test(b.id))
      throw createError({ statusCode: 400, message: 'Неверная запись' })
    const { data, error } = await db.from('vault_items').update(row).eq('id', b.id).select('id, updated_at')
    if (error)
      throw createError({ statusCode: 500, message: error.message })
    if (!data?.length)
      throw createError({ statusCode: 404, message: 'Запись не найдена' })
    return { id: data[0]!.id, updatedAt: data[0]!.updated_at }
  }
  const { data, error } = await db.from('vault_items').insert(row).select('id, updated_at').single()
  if (error)
    throw createError({ statusCode: 500, message: error.message })
  return { id: data.id, updatedAt: data.updated_at }
})
