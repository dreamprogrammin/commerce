/**
 * «Прокачать ИИ»: что ИИ знает — запросы покупателей из Search Console по
 * разделам, брендам и товарам, правила и «не использовать», источники; для
 * схемы «Как это работает» — тексты агента в пути (7.12.2026).
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const [panel, flow] = await Promise.all([aiKnowledgePanel(db), agentFlow(db)])
  return panel.state === 'ok' ? { ...panel, flow } : panel
})
