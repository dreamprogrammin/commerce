/** Вход через Vercel сохранён? Карточка спрашивает, пока администратор в Vercel (19.12.2026) */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const login = await vercelLogin(db)
  setHeader(event, 'cache-control', 'no-store')
  return { connected: !!login, teamName: login?.teamName ?? null, updatedAt: login?.updatedAt ?? null }
})
