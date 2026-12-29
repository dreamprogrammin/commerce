/** Обход магазинов по кнопке: робот приносит удачные фразы, берёт их владелец. */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const raw = (await readBody<{ page?: unknown }>(event))?.page
  const page = typeof raw === 'string' ? raw.trim() : ''
  const address = /^https?:\/\//.test(page) ? page : `https://${page}`
  const url = page && URL.canParse(address) ? new URL(address) : null
  if (page && !url?.hostname.includes('.'))
    throw createError({ statusCode: 400, message: 'Это не похоже на адрес страницы' })
  if (url && /(?:^|\.)kaspi\.kz$/.test(url.hostname))
    throw createError({ statusCode: 400, message: 'На Kaspi робот не ходит — пришлите снимок баннера' })
  return tourOfShops(db, event.context.adminId ?? null, url)
})
