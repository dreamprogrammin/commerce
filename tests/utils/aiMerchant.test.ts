import type { QueueRow } from '../../utils/aiAgentDrafts'
import { describe, expect, it } from 'vitest'
import { agentQueue } from '../../utils/aiAgentDrafts'
import { mcLowCtr, mcRows, mcWindow } from '../../utils/aiMerchant'

/** «Прокачать ИИ», канистра Merchant Center (7.12.2026) */

const A = '016998bc-19c5-45a1-b5f2-d18adecc8128'
const B = '2a7c1d55-0000-4000-8000-00000000000b'
const C = '3b8d2e66-0000-4000-8000-00000000000c'

describe('mcWindow', () => {
  it('91 день по позавчера', () => {
    expect(mcWindow('2026-12-07')).toEqual({ start: '2026-09-06', end: '2026-12-05' })
  })
})

describe('mcRows', () => {
  it('показы и клики сложены по товару, статус из отчёта товаров, чужие id мимо', () => {
    const rows = mcRows(
      [
        { offerId: A, impressions: '76', clicks: '1' },
        { offerId: A.toUpperCase(), impressions: '24', clicks: '0' },
        { offerId: B, impressions: '5', clicks: '0' },
        { offerId: 'sku-123', impressions: '999', clicks: '9' },
      ],
      [
        { offerId: A, aggregatedReportingContextStatus: 'ELIGIBLE' },
        { offerId: C, aggregatedReportingContextStatus: 'NOT_ELIGIBLE_OR_DISAPPROVED' },
        { offerId: B, aggregatedReportingContextStatus: 'bad status' },
      ],
    )
    expect(rows).toEqual([
      { product_id: A, impressions: 100, clicks: 1, status: 'ELIGIBLE' },
      { product_id: B, impressions: 5, clicks: 0, status: null },
      { product_id: C, impressions: 0, clicks: 0, status: 'NOT_ELIGIBLE_OR_DISAPPROVED' },
    ])
  })
  it('товар в двух странах — недопущенный главнее', () => {
    expect(mcRows([], [
      { offerId: A, aggregatedReportingContextStatus: 'ELIGIBLE' },
      { offerId: A, aggregatedReportingContextStatus: 'NOT_ELIGIBLE_OR_DISAPPROVED' },
      { offerId: A, aggregatedReportingContextStatus: 'ELIGIBLE' },
    ])[0]?.status).toBe('NOT_ELIGIBLE_OR_DISAPPROVED')
  })
})

describe('mcLowCtr', () => {
  it('от 100 показов и кликов меньше 1 %', () => {
    expect(mcLowCtr({ impressions: 828, clicks: 3 })).toBe(true)
    expect(mcLowCtr({ impressions: 186, clicks: 4 })).toBe(false)
    expect(mcLowCtr({ impressions: 98, clicks: 0 })).toBe(false)
    expect(mcLowCtr(null)).toBe(false)
  })
})

describe('очередь агента', () => {
  const r = (product_id: string, page: string, impressions: number): QueueRow => ({ phrase: `${page} купить`, page, page_kind: 'product', product_id, category_id: null, impressions, position: 12 })
  const rows = [r(A, '/catalog/products/a', 300), r(B, '/catalog/products/b', 60), r(C, '/catalog/products/c', 90)]
  it('показывают в «Покупках», но не нажимают — первыми, даже при меньшем спросе', () => {
    const demand = new Map([[`product:${A}`, 5000], [`product:${B}`, 100], [`product:${C}`, 3000]])
    const shopping = new Map([[`product:${B}`, { impressions: 400, clicks: 1 }], [`product:${A}`, { impressions: 400, clicks: 20 }]])
    const q = agentQueue(rows, new Set(), new Set(), demand, shopping)
    expect(q.map(p => p.id)).toEqual([B, A, C])
    expect(q[0]?.shopping).toEqual({ impressions: 400, clicks: 1 })
  })
  it('без данных «Покупок» — порядок прежний', () => {
    const demand = new Map([[`product:${A}`, 5000], [`product:${B}`, 100], [`product:${C}`, 3000]])
    expect(agentQueue(rows, new Set(), new Set(), demand).map(p => p.id)).toEqual([A, C, B])
  })
})
