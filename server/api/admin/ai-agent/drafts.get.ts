/** «На одобрение» (5.12.2026): черновики агента, счётчики дня, расход, журнал за сегодня */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  return { state: await agentDraftsState(db) }
})
