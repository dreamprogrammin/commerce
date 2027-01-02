import { isPicture } from '~/utils/studio/ideas'

const isNames = (v: unknown): v is string[] => Array.isArray(v) && v.length > 0 && v.length <= 4 && v.every(name => typeof name === 'string')

/** Робот смотрит на готовые баннеры: чисто ли вырезано, видно ли игрушки и не закрыла ли наклейка главное. */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const { pictures } = await readBody<{ pictures?: { data?: unknown, toys?: unknown }[] }>(event) ?? {}
  if (!Array.isArray(pictures) || !pictures.length || pictures.length > 4)
    throw createError({ statusCode: 400, message: 'Нужны картинки баннеров, не больше четырёх' })
  return lookAtBanners(db, pictures.map(({ data, toys }) => {
    if (!isPicture(data) || !isNames(toys))
      throw createError({ statusCode: 400, message: 'К каждой картинке нужны названия игрушек' })
    return { data, toys: toys.map(name => name.slice(0, 80)) }
  }))
})
