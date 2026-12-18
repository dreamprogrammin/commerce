/** Открытые выводы совета — «Умный закуп» → «Что сделать сейчас» */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  return openConclusions(db)
})
