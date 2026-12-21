import { looksLikeAdminKey } from '~/utils/claudeCost'

/**
 * Ключ администратора Anthropic для расхода. Сначала проверка у Anthropic —
 * отдаёт ли он отчёт о расходе, — и только принятый ключ уходит в Vault.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const body = await readBody<{ key?: unknown }>(event)
  const key = typeof body?.key === 'string' ? body.key.trim() : ''
  if (!looksLikeAdminKey(key))
    throw createError({ statusCode: 400, message: 'Это не ключ администратора: он начинается с sk-ant-admin. Обычный ключ (sk-ant-api…) расход не показывает' })
  try {
    await claudeCheckKey(key)
  }
  catch (e: any) {
    throw createError({ statusCode: 400, message: e?.message ?? 'Anthropic не принял ключ' })
  }
  const { error } = await db.rpc('anthropic_admin_key_set', { p_key: key, p_admin: event.context.adminId })
  if (claudeKeyNotInstalled(error))
    throw createError({ statusCode: 409, message: 'Сначала миграция 20261221140000 (CI, APPLY)' })
  if (error)
    throw createError({ statusCode: 400, message: error.message })
  forgetClaudeCost()
  return { last4: key.slice(-4) }
})
