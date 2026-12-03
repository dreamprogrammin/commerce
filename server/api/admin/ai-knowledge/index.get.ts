/**
 * «Прокачать ИИ»: что ИИ знает — запросы покупателей из Search Console по
 * разделам, брендам и товарам, правила и «не использовать», источники.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  return aiKnowledgePanel(db)
})
