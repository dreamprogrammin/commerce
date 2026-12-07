import { MC_STALE_HOURS } from '~/utils/aiMerchant'

/**
 * «Прокачать ИИ»: что ИИ знает — запросы покупателей из Search Console по
 * разделам, брендам и товарам, правила и «не использовать», источники; для
 * схемы «Как это работает» — тексты агента в пути и канистра Merchant Center (7.12.2026).
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const [panel, flow, merchant] = await Promise.all([aiKnowledgePanel(db), agentFlow(db), aiMerchantInfo(db)])
  if (panel.state !== 'ok')
    return panel
  const merchantStale = panel.key === 'ok' && merchant !== 'not-installed'
    && (!merchant || Date.now() - new Date(merchant.at).getTime() > MC_STALE_HOURS * 3600_000)
  return { ...panel, flow, merchant, merchantStale }
})
