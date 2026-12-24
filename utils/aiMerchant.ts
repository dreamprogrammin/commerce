import { scShiftDay } from './searchConsole'

/*
 * «Прокачать ИИ», канистра Merchant Center (7.12.2026). Владелец: «загрузка из
 * мерчант центра должна быть тоже простой … типа канистры с данными»; на план —
 * «начинай». Показы и клики каждого товара во вкладке Google «Покупки» за 3
 * месяца и его статус; агент ставит в очереди первыми товары с показами, но без
 * кликов: Google их показывает, а покупатель не нажимает — название и описание
 * не цепляют.
 */

/** Окно налива: 91 день по позавчера — Merchant Center отдаёт день с задержкой */
export const MC_WINDOW_DAYS = 91
export const MC_LAG_DAYS = 2
/** Налив старше — страница нальёт сама при открытии, как Search Console */
export const MC_STALE_HOURS = 20
/**
 * «Много показов, мало кликов»: от 100 показов и кликов меньше 1 %. Чтение
 * 7.12.2026: таких 11 из 58 товаров с показами (сайт в целом — 0,6 %).
 */
export const MC_LOW_CTR_IMPRESSIONS = 100
export const MC_LOW_CTR = 0.01

export interface McPerfRow { offerId?: string, impressions?: string | number, clicks?: string | number }
export interface McStatusRow { offerId?: string, aggregatedReportingContextStatus?: string }

export interface McRow { product_id: string, impressions: number, clicks: number, status: string | null }

export interface AkMerchantInfo {
  id: number
  at: string
  windowStart: string
  windowEnd: string
  products: number
  impressions: number
  clicks: number
  notEligible: number
}

/** Окно налива по дню Алматы */
export function mcWindow(today: string): { start: string, end: string } {
  const end = scShiftDay(today, -MC_LAG_DAYS)
  return { start: scShiftDay(end, -(MC_WINDOW_DAYS - 1)), end }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const STATUS = /^[A-Z_]{1,60}$/

/**
 * Строки налива: показы и клики сложены по товару (отчёт делит их по способу
 * показа), статус — из отчёта товаров; товар без показов, но со статусом —
 * тоже строка (виден недопущенный). offer_id у нас — id товара; прочие мимо.
 */
export function mcRows(perf: McPerfRow[], statuses: McStatusRow[]): McRow[] {
  const out = new Map<string, McRow>()
  const row = (id: string) => {
    let r = out.get(id)
    if (!r) {
      r = { product_id: id, impressions: 0, clicks: 0, status: null }
      out.set(id, r)
    }
    return r
  }
  for (const p of perf) {
    const id = p.offerId?.toLowerCase()
    if (!id || !UUID.test(id))
      continue
    const r = row(id)
    r.impressions += Math.max(Number(p.impressions) || 0, 0)
    r.clicks += Math.max(Number(p.clicks) || 0, 0)
  }
  for (const s of statuses) {
    const id = s.offerId?.toLowerCase()
    const st = s.aggregatedReportingContextStatus
    if (!id || !UUID.test(id) || !st || !STATUS.test(st))
      continue
    // Товар в нескольких странах — недопущенный хоть где-то главнее
    const r = row(id)
    if (r.status === null || r.status === 'ELIGIBLE')
      r.status = st
  }
  return [...out.values()].sort((a, b) => b.impressions - a.impressions || a.product_id.localeCompare(b.product_id))
}

/** Много показов в «Покупках», мало кликов */
export function mcLowCtr(m: { impressions: number, clicks: number } | null | undefined): boolean {
  return !!m && m.impressions >= MC_LOW_CTR_IMPRESSIONS && m.clicks / m.impressions < MC_LOW_CTR
}
