/** Завести мастер-пароль: соль и проверочный шифр. Сам пароль сюда не приходит. Второй раз — нельзя */
export default defineEventHandler(async (event) => {
  const { db } = await requireVault(event)
  const b = await readBody<{ salt?: unknown, iterations?: unknown, verifierIv?: unknown, verifier?: unknown }>(event)
  const b64 = (v: unknown, min: number, max: number) => typeof v === 'string' && v.length >= min && v.length <= max && /^[A-Z0-9+/]+={0,2}$/i.test(v)
  if (!b64(b?.salt, 16, 100) || !b64(b?.verifierIv, 12, 40) || !b64(b?.verifier, 16, 400) || !Number.isInteger(b?.iterations) || (b!.iterations as number) < 100_000 || (b!.iterations as number) > 10_000_000)
    throw createError({ statusCode: 400, message: 'Неверные данные хранилища' })
  const { error } = await db.from('vault_meta').insert({ id: 1, salt: b!.salt, iterations: b!.iterations, verifier_iv: b!.verifierIv, verifier: b!.verifier, created_by: event.context.adminId })
  if (error?.code === '23505')
    throw createError({ statusCode: 409, message: 'Мастер-пароль уже задан' })
  if (error)
    throw createError({ statusCode: 500, message: error.message })
  return { ok: true }
})
