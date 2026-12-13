/**
 * Оценщик смотрит выдачу Google (13.12.2026): самая ходовая фраза разбора ИИ
 * без свежей выдачи — одна за вызов, до 10 в день. $0,002 за выдачу — с
 * баланса DataForSEO (server/utils/buyAgent.ts, buySerp).
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  return buySerp(db, event.context.adminId ?? null)
})
