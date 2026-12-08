import type { SupabaseClient } from '@supabase/supabase-js'
import type { AiPourSkipped } from './aiKnowledge'
import type { AkMerchantInfo, McPerfRow, McStatusRow } from '~/utils/aiMerchant'
import type { ScKeyFile } from '~/utils/searchConsole'
import process from 'node:process'
import { akPourStale } from '~/utils/aiKnowledge'
import { MC_STALE_HOURS, mcRows, mcWindow } from '~/utils/aiMerchant'
import { aiLeased, MC_POUR_LEASE } from './aiLease'
import { googleStubBase, ScAccessError, searchConsoleKey, searchConsoleToken } from './searchConsole'

/**
 * «Прокачать ИИ», канистра Merchant Center (7.12.2026): Merchant API тем же
 * сервисным аккаунтом, что Search Console (ключ в Vault), — только чтение
 * отчётов, scope `content`. Миграция 20261207140000_ai_knowledge_merchant.
 */
const API = 'https://merchantapi.googleapis.com'
const SCOPE = 'https://www.googleapis.com/auth/content'
/** Merchant Center магазина; другой — переменной окружения */
const ACCOUNT = '5757081769'
const TIMEOUT_MS = 15_000
const PAGES = 20

type DbError = { code?: string, message: string } | null

/** Таблиц (PGRST205, 42P01) или функции (PGRST202, 42883) нет */
export function merchantNotInstalled(error: { code?: string } | null | undefined): boolean {
  return ['PGRST205', '42P01', 'PGRST202', '42883'].includes(error?.code ?? '')
}

function account(): string {
  const id = process.env.MERCHANT_ACCOUNT_ID?.trim() || ACCOUNT
  if (!/^\d{1,20}$/.test(id))
    throw createError({ statusCode: 500, message: 'MERCHANT_ACCOUNT_ID — только цифры' })
  return id
}

/** Отчёт MerchantQL целиком (страницами); отказ доступа — ScAccessError с тем, что делать */
async function mcSearch<T>(key: { email: string, privateKey: string }, query: string, field: string): Promise<T[]> {
  const token = await searchConsoleToken(key, SCOPE)
  const stub = googleStubBase()
  const url = `${stub ? `${stub}/merchantapi` : API}/reports/v1/accounts/${account()}/reports:search`
  const out: T[] = []
  let pageToken: string | undefined
  for (let i = 0; i < PAGES; i++) {
    let res: Response
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, pageSize: 1000, ...(pageToken ? { pageToken } : {}) }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    }
    catch {
      throw new Error('Merchant Center не ответил — попробуйте позже')
    }
    const json = await res.json().catch(() => null) as { results?: Record<string, T>[], nextPageToken?: string, error?: { message?: string, details?: { reason?: string }[] } } | null
    if (!res.ok || !json) {
      const message = json?.error?.message ?? ''
      if (res.status === 403 && (/has not been used|is disabled|SERVICE_DISABLED/i.test(message) || json?.error?.details?.some(d => d.reason === 'SERVICE_DISABLED')))
        throw new ScAccessError('В проекте Google Cloud этого ключа выключен Merchant API: console.cloud.google.com → APIs & Services → Library → «Merchant API» → Enable')
      if (res.status === 403 || res.status === 401)
        throw new ScAccessError(`У ${key.email} нет доступа к Merchant Center: Merchant Center → Настройки → Люди и доступ → добавить этот адрес`)
      throw new Error(`Merchant Center ответил ${res.status}${message ? `: ${message.slice(0, 200)}` : ''}`)
    }
    for (const r of json.results ?? []) {
      if (r[field])
        out.push(r[field])
    }
    pageToken = json.nextPageToken
    if (!pageToken)
      break
  }
  return out
}

const almatyToday = (now: Date) => new Date(now.getTime() + 5 * 3600_000).toISOString().slice(0, 10)

/** «Налить» Merchant Center: показы и клики «Покупок» за 3 месяца и статусы товаров — одной транзакцией */
export async function refreshAiMerchant(db: SupabaseClient, adminId: string, now = new Date(), opts: { auto?: boolean } = {}): Promise<AiMerchantPour | AiPourSkipped> {
  const key = await searchConsoleKey(db)
  if (key === 'not-installed' || !key)
    throw createError({ statusCode: 409, message: 'Сначала ключ Search Console — карточка «Сайт в Google» на «Умном закупе»: Merchant Center читается тем же ключом' })
  // Один налив за раз; сама страница при открытии (auto) — только если всё ещё старое (8.12.2026)
  const r = await aiLeased(db, MC_POUR_LEASE, async () => {
    if (opts.auto) {
      const last = await aiMerchantInfo(db)
      if (last !== 'not-installed' && !akPourStale(last?.at, now, MC_STALE_HOURS))
        return { off: 'fresh' } as const
    }
    return pourMerchant(db, adminId, key, now)
  })
  return r === 'busy' ? { off: 'busy' } : r
}

export interface AiMerchantPour { products: number, impressions: number, clicks: number, notEligible: number, skipped: number }

async function pourMerchant(db: SupabaseClient, adminId: string, key: ScKeyFile, now: Date): Promise<AiMerchantPour> {
  const w = mcWindow(almatyToday(now))
  const [perf, statuses] = await Promise.all([
    mcSearch<McPerfRow>(key, `SELECT offer_id, impressions, clicks FROM product_performance_view WHERE date BETWEEN '${w.start}' AND '${w.end}'`, 'productPerformanceView'),
    mcSearch<McStatusRow>(key, 'SELECT id, offer_id, aggregated_reporting_context_status FROM product_view', 'productView'),
  ])
  const rows = mcRows(perf, statuses)
  if (!rows.length)
    throw createError({ statusCode: 502, message: 'Merchant Center не вернул ни одного товара — канистра оставлена прежней' })
  const { data, error } = await db.rpc('ai_merchant_save', { p_user: adminId, p_window_start: w.start, p_window_end: w.end, p_rows: rows })
  if (merchantNotInstalled(error))
    throw createError({ statusCode: 409, message: 'Сначала миграция 20261207140000 (CI «Миграции Supabase», APPLY)' })
  if (error)
    throw createError({ statusCode: 500, message: error.message })
  const r = data as { products: number, impressions: number, clicks: number, not_eligible: number, skipped: number }
  return { products: r.products, impressions: r.impressions, clicks: r.clicks, notEligible: r.not_eligible, skipped: r.skipped }
}

/** Последний налив; null — не наливали; 'not-installed' — миграции нет */
export async function aiMerchantInfo(db: SupabaseClient): Promise<AkMerchantInfo | null | 'not-installed'> {
  const { data, error } = await db.from('ai_merchant_refreshes')
    .select('id, at, window_start, window_end, products, impressions, clicks, not_eligible')
    .order('id', { ascending: false })
    .limit(1)
  if (merchantNotInstalled(error))
    return 'not-installed'
  if (error)
    throw createError({ statusCode: 500, message: (error as DbError)!.message })
  const r = data?.[0]
  return r
    ? { id: Number(r.id), at: r.at, windowStart: r.window_start, windowEnd: r.window_end, products: r.products, impressions: r.impressions, clicks: r.clicks, notEligible: r.not_eligible }
    : null
}

/** Показы и клики «Покупок» по товару — последний налив; миграции нет или не наливали — пусто */
export async function aiMerchantByProduct(db: SupabaseClient): Promise<Map<string, { impressions: number, clicks: number }>> {
  const out = new Map<string, { impressions: number, clicks: number }>()
  const info = await aiMerchantInfo(db)
  if (!info || info === 'not-installed')
    return out
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('ai_merchant_products').select('product_id, impressions, clicks').eq('refresh_id', info.id).order('product_id').range(from, from + 999)
    if (error)
      throw createError({ statusCode: 500, message: error.message })
    for (const r of data ?? [])
      out.set(r.product_id, { impressions: r.impressions, clicks: r.clicks })
    if (!data || data.length < 1000)
      return out
  }
}
