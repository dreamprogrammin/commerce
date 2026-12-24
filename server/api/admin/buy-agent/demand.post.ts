/**
 * Оценщик и DataForSEO (11.12.2026): идёт проверка — забрать пришедшие
 * ответы; нет — раз в день по Алматы отправить непроверенные фразы новинок
 * (владелец: «сам, не чаще раза в сутки»). $0,09 до 1 000 фраз — с баланса
 * DataForSEO.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  return buyDemand(db, event.context.adminId ?? null)
})
