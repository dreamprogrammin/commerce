/** Убрать ключ администратора Anthropic */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const { error } = await db.rpc('anthropic_admin_key_delete')
  if (error)
    throw createError({ statusCode: claudeKeyNotInstalled(error) ? 409 : 500, message: error.message })
  await setClaudeKeyExpiry(db, null)
  return { ok: true }
})
