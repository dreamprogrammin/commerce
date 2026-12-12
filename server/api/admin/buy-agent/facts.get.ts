/**
 * Роботы «Умного закупа» (11.12.2026): у кого из троих есть работа —
 * каналы, новинки без запросов, фразы для DataForSEO, очередь Описателя,
 * бюджет закупа (server/utils/buyAgent.ts). Только чтение; админка зовёт при
 * открытии и после каждого шага обхода.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  return { state: await buyFacts(db) }
})
