import { akPourStale } from '~/utils/aiKnowledge'
import { MC_STALE_HOURS } from '~/utils/aiMerchant'

/**
 * «Прокачать ИИ»: что ИИ знает — запросы покупателей из Search Console по
 * разделам, брендам и товарам, правила и «не использовать», источники; для
 * схемы «Как это работает» — тексты агента в пути и канистра Merchant Center (7.12.2026).
 * doneAt — когда налив или чистка последний раз кончились: пульс команды
 * сверяет с ним, не отстала ли страница от другой вкладки (8.12.2026).
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const now = new Date()
  const [panel, flow, merchant, leases] = await Promise.all([aiKnowledgePanel(db, now), agentFlow(db), aiMerchantInfo(db), aiLeaseRows(db, AK_WORK_KEYS)])
  if (panel.state !== 'ok')
    return panel
  const merchantStale = panel.key === 'ok' && merchant !== 'not-installed' && akPourStale(merchant?.at, now, MC_STALE_HOURS)
  return { ...panel, flow, merchant, merchantStale, doneAt: akWork(leases, now).doneAt }
})
