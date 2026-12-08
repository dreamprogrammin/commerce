/**
 * Лёгкая сводка для обхода Главного со всей админки (8.12.2026): что пора
 * сделать — без запросов покупателей и очереди Писателя (server/utils/aiAgentFacts.ts).
 * Только чтение; админка зовёт при открытии и после каждого шага обхода.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  return { state: await agentLightFacts(db) }
})
