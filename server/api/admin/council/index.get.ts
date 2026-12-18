/** «Совет» (18.12.2026): последние советы и протокол выбранного (?id=) */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const raw = getQuery(event).id
  const id = raw == null || raw === '' ? null : Number(raw)
  if (id != null && !(Number.isInteger(id) && id > 0))
    throw createError({ statusCode: 400, message: 'Неверный совет' })
  return councilPage(db, id)
})
