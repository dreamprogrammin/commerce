import type { SupabaseClient } from '@supabase/supabase-js'
import type { AnthropicCostRow, ClaudeCost, ClaudeCostPanel } from '~/utils/claudeCost'
import process from 'node:process'
import { costByDay, costByModel, hourFloorUtc, monthStartUtc } from '~/utils/claudeCost'
import { visionCost } from '~/utils/supplierOfferList'

/**
 * Карточка «Claude» в «Платных сервисах» (21.12.2026): расход по данным самого
 * Anthropic — Admin API, /v1/organizations/analytics/cost. Ключ администратора
 * — в Vault (миграция 20261221140000), наружу не уходит. Ответ держим 10 минут:
 * данные у Anthropic доходят за часы, а страницу открывают часто.
 */
const API = 'https://api.anthropic.com'
const HEADERS = { 'anthropic-version': '2026-10-21', 'anthropic-beta': 'analytics-usage-cost-2026-08-24' }
const TTL = 10 * 60_000

/* Заглушка для стражей — только localhost, иначе ключ ушёл бы на чужой сервер */
function stubOrigin(): string | null {
  const stub = process.env.ANTHROPIC_ADMIN_STUB_URL
  if (!stub)
    return null
  if (!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(stub))
    throw createError({ statusCode: 500, message: 'ANTHROPIC_ADMIN_STUB_URL — только локальная заглушка' })
  return stub
}

export function claudeKeyNotInstalled(error: { code?: string } | null | undefined): boolean {
  return ['PGRST202', '42883'].includes(error?.code ?? '')
}

interface CostPage { data?: AnthropicCostRow[], has_more?: boolean, next_page?: string | null, data_refreshed_at?: string | null }

/** Все строки отчёта (не больше 5 страниц) и где кончаются данные */
async function costRows(key: string, params: Record<string, string>): Promise<{ rows: AnthropicCostRow[], refreshed: string | null }> {
  const rows: AnthropicCostRow[] = []
  let refreshed: string | null = null
  let page: string | null = null
  for (let i = 0; i < 5; i++) {
    const q = new URLSearchParams(params)
    if (page)
      q.set('page', page)
    let res: Response
    try {
      res = await fetch(`${stubOrigin() ?? API}/v1/organizations/analytics/cost?${q}`, { headers: { ...HEADERS, 'x-api-key': key }, signal: AbortSignal.timeout(15_000) })
    }
    catch {
      throw new Error('Anthropic не ответил')
    }
    if (res.status === 401)
      throw new Error('Anthropic не принял ключ — проверьте, что это ключ администратора (sk-ant-admin…) и он не удалён')
    if (res.status === 403 || res.status === 404)
      throw new Error('Anthropic не дал отчёт о расходе по этому ключу — нужен ключ администратора организации из Settings → Admin keys')
    if (!res.ok)
      throw new Error(`Anthropic ответил ${res.status}`)
    const body = await res.json() as CostPage
    rows.push(...(body.data ?? []))
    refreshed = body.data_refreshed_at ?? refreshed
    if (!body.has_more || !body.next_page)
      break
    page = body.next_page
  }
  return { rows, refreshed }
}

/** Ключ годится: Anthropic отдаёт по нему отчёт о расходе за последние сутки */
export async function claudeCheckKey(key: string, now = new Date()): Promise<void> {
  const end = hourFloorUtc(now)
  await costRows(key, { starting_at: new Date(end.getTime() - 86_400_000).toISOString(), ending_at: end.toISOString(), limit: '1' })
}

/** Сколько за месяц насчитал сам сайт по журналу ai_usage_daily — только модели Claude */
async function siteSpend(db: SupabaseClient, from: Date): Promise<number | null> {
  const day = from.toISOString().slice(0, 10)
  const { data, error } = await db.from('ai_usage_daily').select('model, input_tokens, output_tokens, posts').gte('day', day).like('model', 'anthropic/%')
  if (error)
    return null
  const byModel = new Map<string, { model: string, posts: number, inputTokens: number, outputTokens: number }>()
  for (const r of data ?? []) {
    const m = byModel.get(r.model) ?? { model: r.model, posts: 0, inputTokens: 0, outputTokens: 0 }
    m.posts += r.posts
    m.inputTokens += Number(r.input_tokens)
    m.outputTokens += Number(r.output_tokens)
    byModel.set(r.model, m)
  }
  return visionCost([...byModel.values()])
}

async function readCost(db: SupabaseClient, key: string, now: Date): Promise<ClaudeCost> {
  const start = monthStartUtc(now)
  const end = hourFloorUtc(now)
  const site = siteSpend(db, start)
  if (end <= start)
    return { periodStart: start.toISOString(), dataUntil: null, totalUsd: 0, models: [], days: [], siteUsd: await site }
  const range = { starting_at: start.toISOString(), ending_at: end.toISOString() }
  const [byModel, byDay] = await Promise.all([
    costRows(key, { ...range, 'group_by[]': 'model', 'limit': '100' }),
    costRows(key, { ...range, time_bucket_width: '1d', order_by: 'time', order: 'asc', limit: '31' }),
  ])
  const models = costByModel(byModel.rows)
  return {
    periodStart: start.toISOString(),
    dataUntil: byModel.refreshed ?? byDay.refreshed,
    totalUsd: models.reduce((s, m) => s + m.usd, 0),
    models,
    days: costByDay(byDay.rows),
    siteUsd: await site,
  }
}

const EXPIRES = 'anthropic_admin_key_expires'
const REMINDED = 'anthropic_admin_key_reminded'

/**
 * Срок ключа (миграция 20261221160000 напоминает о нём в Telegram за неделю).
 * Новая дата — новое напоминание: отметку «уже напомнили» сбрасываем.
 */
export async function setClaudeKeyExpiry(db: SupabaseClient, date: string | null): Promise<void> {
  const { error } = date
    ? await db.from('app_settings').upsert({ key: EXPIRES, value: date, updated_at: new Date().toISOString() })
    : await db.from('app_settings').delete().eq('key', EXPIRES)
  if (error)
    throw createError({ statusCode: 500, message: error.message })
  await db.from('app_settings').delete().eq('key', REMINDED)
  forgetClaudeCost()
}

let cache: { at: number, panel: ClaudeCostPanel } | null = null

export function forgetClaudeCost() {
  cache = null
}

export async function claudeCostPanel(db: SupabaseClient, now = new Date()): Promise<ClaudeCostPanel> {
  if (cache && now.getTime() - cache.at < TTL)
    return cache.panel
  const { data: status, error: statusError } = await db.rpc('anthropic_admin_key_status')
  if (claudeKeyNotInstalled(statusError))
    return { installed: false, key: null, cost: null, error: null }
  if (statusError)
    throw createError({ statusCode: 500, message: statusError.message })
  const row = (status as { last4: string, updated_at: string }[] | null)?.[0]
  if (!row)
    return { installed: true, key: null, cost: null, error: null }
  const { data: exp } = await db.from('app_settings').select('value').eq('key', EXPIRES).maybeSingle()
  const keyInfo = { last4: row.last4, updatedAt: row.updated_at, expiresOn: exp?.value ?? null }
  const { data: key, error } = await db.rpc('anthropic_admin_key_get')
  if (error || typeof key !== 'string')
    return { installed: true, key: keyInfo, cost: null, error: 'Ключ не прочитался из хранилища' }
  let panel: ClaudeCostPanel
  try {
    panel = { installed: true, key: keyInfo, cost: await readCost(db, key, now), error: null }
  }
  catch (e: any) {
    // Сбой не кешируем: следующий заход спросит снова
    return { installed: true, key: keyInfo, cost: null, error: e?.message ?? 'Anthropic не ответил' }
  }
  cache = { at: now.getTime(), panel }
  return panel
}
