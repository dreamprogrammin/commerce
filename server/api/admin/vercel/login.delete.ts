/**
 * Отключить вход через Vercel (19.12.2026). Интеграция в самом Vercel остаётся
 * установленной — удаляет её владелец в Vercel → Integrations. Ключ, если он
 * сохранён, не трогаем: дальше сайт ходит по нему.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  await vercelLoginDelete(db)
  forgetVercelUsage()
  return { ok: true }
})
