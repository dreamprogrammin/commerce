/** Что с запросом на открытие — вкладка спрашивает, пока владелец не ответит в Telegram */
export default defineEventHandler((event) => {
  const id = getRouterParam(event, 'id') ?? ''
  if (!/^[0-9a-f-]{36}$/.test(id))
    throw createError({ statusCode: 400, message: 'Неверный запрос' })
  return unlockStatus(event, id)
})
