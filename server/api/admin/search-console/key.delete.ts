/** Убрать ключ Search Console */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const { error } = await db.rpc('search_console_key_delete')
  if (error)
    throw createError({ statusCode: searchConsoleNotInstalled(error) ? 409 : 500, message: error.message })
  forgetSearchConsole()
  return { ok: true }
})
