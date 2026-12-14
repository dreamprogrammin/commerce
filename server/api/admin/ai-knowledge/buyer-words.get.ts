/**
 * «Как ищут покупатели» на «Прокачать ИИ» (14.12.2026): что база знаний
 * накопила по видам товара — запросы с числами, Search Console, выдача Google,
 * синонимы Оценщика. Миграции нет — state 'not-installed'.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const kinds = await buyerWordsOverview(db)
  return kinds ? { state: 'ok' as const, kinds } : { state: 'not-installed' as const }
})
