/**
 * Читатель (11.12.2026): самый давний канал, которому пора (прошлому сбору
 * больше 6 ч), — одна порция постов и их чтение ИИ. `more` — есть ещё:
 * обход зовёт снова. Расход — в бюджет закупа.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  return buyCollect(db, event.context.adminId ?? null)
})
