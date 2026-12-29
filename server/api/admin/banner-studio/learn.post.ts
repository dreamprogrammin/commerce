/** Снимок чужого баннера: робот разбирает, чем он хорош, и кладёт приём на полку. */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const photo = formProductPhoto((await readBody<{ photo?: unknown }>(event))?.photo)
  if (!photo)
    throw createError({ statusCode: 400, message: 'Нужна картинка баннера' })
  return learnFromPicture(db, event.context.adminId ?? null, photo)
})
