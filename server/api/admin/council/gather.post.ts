/** «Собрать совет» (18.12.2026): агенты готовят доклады за период, без ИИ */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  return gatherCouncil(db, event.context.adminId ?? null)
})
