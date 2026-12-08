/**
 * «На одобрение» (5.12.2026): черновики агента, счётчики дня, расход, журнал за
 * сегодня. ?quiet=1 (7.12.2026) — только посмотреть, без проверки итогов и
 * пересчёта спроса: так читает «Прокачать ИИ», где эти шаги будит Главный робот.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const quiet = getQuery(event).quiet === '1'
  return { state: await agentDraftsState(db, new Date(), { quiet }) }
})
