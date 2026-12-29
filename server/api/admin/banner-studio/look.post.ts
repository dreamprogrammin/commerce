import { isPicture } from '~/utils/studio/ideas'

/** Робот смотрит на готовые баннеры: чисто ли вырезано и не закрыла ли наклейка главное. */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const { pictures } = await readBody<{ pictures?: unknown }>(event) ?? {}
  if (!Array.isArray(pictures) || !pictures.length || pictures.length > 4 || !pictures.every(isPicture))
    throw createError({ statusCode: 400, message: 'Нужны картинки баннеров, не больше четырёх' })
  return lookAtBanners(db, pictures)
})
