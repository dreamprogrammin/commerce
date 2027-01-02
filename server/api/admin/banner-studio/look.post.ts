import { toLookPictures } from '~/utils/studio/ideas'

/** Робот смотрит на готовые баннеры: чисто ли вырезано, видно ли игрушки, не закрыла ли наклейка главное и какие лучше. */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const pictures = toLookPictures(await readBody(event))
  if (!pictures)
    throw createError({ statusCode: 400, message: 'Нужны готовые баннеры, не больше пяти: картинка, идея и игрушки' })
  return lookAtBanners(db, pictures)
})
