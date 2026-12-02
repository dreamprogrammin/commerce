import { scParseKeyFile } from '~/utils/searchConsole'

/**
 * Ключ Search Console — JSON-файл сервисного аккаунта Google. Сначала вход
 * по ключу у Google, и только принятый ключ уходит в Vault. Доступ к сайту
 * проверяется после: его владелец даёт в самой Search Console, и ключ без
 * доступа сохраняется — карточка скажет, какой адрес добавить.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const body = await readBody<{ file?: unknown }>(event)
  const text = typeof body?.file === 'string' ? body.file : ''
  if (!text.trim() || text.length > 20_000)
    throw createError({ statusCode: 400, message: 'Выберите JSON-файл ключа из Google Cloud' })
  const key = scParseKeyFile(text)
  if ('error' in key)
    throw createError({ statusCode: 400, message: key.error })

  forgetSearchConsole()
  try {
    await searchConsoleToken(key)
  }
  catch (e: any) {
    throw createError({ statusCode: e instanceof ScAccessError ? 400 : 502, message: e?.message ?? 'Google не принял ключ' })
  }
  const { error } = await db.rpc('search_console_key_set', { p_email: key.email, p_private_key: key.privateKey, p_admin: event.context.adminId })
  if (searchConsoleNotInstalled(error))
    throw createError({ statusCode: 409, message: 'Сначала миграция 20261202120000 (CI «Миграции Supabase», APPLY)' })
  if (error)
    throw createError({ statusCode: 400, message: error.message })

  let message: string | null = null
  try {
    await searchConsoleSite(key)
  }
  catch (e: any) {
    message = e?.message ?? 'Search Console не ответил'
  }
  return { email: key.email, access: !message, message }
})
