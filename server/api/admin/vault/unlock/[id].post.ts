/** Код из Telegram с дверцы сейфа: верный — раздел открыт на этой вкладке 15 минут */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id') ?? ''
  if (!/^[0-9a-f-]{36}$/.test(id))
    throw createError({ statusCode: 400, message: 'Неверный запрос' })
  const b = await readBody<{ code?: unknown }>(event)
  return enterCode(event, id, b?.code)
})
