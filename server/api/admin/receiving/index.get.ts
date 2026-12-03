/**
 * «Приёмка товаров» (28.11.2026): поставки, как в «Поставках», и задания на
 * телефоне — `server/utils/receivingTasks.ts`.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  return loadReceivingData(db)
})
