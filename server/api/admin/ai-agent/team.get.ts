/**
 * Пульс команды агентов на «Прокачать ИИ» (7.12.2026): пишет ли кто-то
 * черновик, сколько написано и ждёт, пора ли спросу и итогам, журнал дня.
 * Только чтение — страница зовёт раз в 5 с, пока открыта.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  return { state: await agentTeamPulse(db) }
})
