/** Расход Claude по данным Anthropic — карточка «Claude» в «Платных сервисах» */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  return claudeCostPanel(db)
})
