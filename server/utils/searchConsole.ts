import type { SupabaseClient } from '@supabase/supabase-js'
import type { ScApiRow, ScDays, ScKeyFile, ScMetrics, ScPeriod } from '~/utils/searchConsole'
import { Buffer } from 'node:buffer'
import crypto from 'node:crypto'
import process from 'node:process'
import { scMergePages, scPeriod, scShiftDay, scTotals } from '~/utils/searchConsole'

/**
 * Search Console для админки (2 декабря 2026): ключ сервисного аккаунта —
 * в Vault (миграция 20261202120000_search_console_key), наружу не уходит.
 * JWT подписывается `node:crypto`, как в ga4.ts, — библиотек Google не нужно.
 * Только чтение: scope `webmasters.readonly`.
 *
 * Данные Google обновляет раз в сутки с задержкой в 2–3 дня, поэтому ответ
 * держим 6 часов; остатки и названия страниц карточка берёт из базы при
 * каждом открытии.
 */
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const API = 'https://www.googleapis.com/webmasters/v3'
const SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly'
/** Ресурсы сайта в Search Console — в порядке предпочтения: доменный видит и http, и www */
const SITES = ['sc-domain:uhti.kz', 'https://uhti.kz/', 'https://www.uhti.kz/']
const TIMEOUT_MS = 10_000
const TTL = 6 * 3600_000

/* Заглушка для стражей — только localhost, иначе ключ ушёл бы на чужой сервер */
function stubBase(): string | null {
  const stub = process.env.SEARCH_CONSOLE_STUB_URL
  if (!stub)
    return null
  if (!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(stub))
    throw createError({ statusCode: 500, message: 'SEARCH_CONSOLE_STUB_URL — только локальная заглушка' })
  return stub
}
function tokenUrl() {
  const stub = stubBase()
  return stub ? `${stub}/token` : TOKEN_URL
}
/** Заглушка Google для стражей — общая: токен, Search Console, Merchant API */
export function googleStubBase(): string | null {
  return stubBase()
}
function apiBase() {
  const stub = stubBase()
  return stub ? `${stub}/webmasters/v3` : API
}

/** Миграция ключа не применена — функции нет */
export function searchConsoleNotInstalled(error: { code?: string } | null | undefined): boolean {
  return ['PGRST202', '42883'].includes(error?.code ?? '')
}

export async function searchConsoleKey(db: SupabaseClient): Promise<ScKeyFile | null | 'not-installed'> {
  const { data, error } = await db.rpc('search_console_key_get')
  if (searchConsoleNotInstalled(error))
    return 'not-installed'
  if (error)
    throw createError({ statusCode: 500, message: error.message })
  const k = data as { client_email?: string, private_key?: string } | null
  return k?.client_email && k.private_key ? { email: k.client_email, privateKey: k.private_key } : null
}

/**
 * Google не пускает — это чинит владелец (доступ к сайту, API в проекте,
 * новый ключ), а не повтор: карточка показывает причину и что сделать.
 */
export class ScAccessError extends Error {}

function b64url(input: string | Buffer) {
  return Buffer.from(input).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

const tokens = new Map<string, { value: string, expires: number }>()

/**
 * Токен доступа на час; Google не принял ключ — ScAccessError. scope — для
 * Merchant Center тот же ключ с другим доступом (7.12.2026), токены раздельно.
 */
export async function searchConsoleToken(key: ScKeyFile, scope = SCOPE): Promise<string> {
  const cacheKey = `${key.email} ${scope}`
  const cached = tokens.get(cacheKey)
  if (cached && cached.expires > Date.now() + 60_000)
    return cached.value
  const now = Math.floor(Date.now() / 1000)
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claims = b64url(JSON.stringify({ iss: key.email, scope, aud: TOKEN_URL, iat: now, exp: now + 3600 }))
  let signature: string
  try {
    signature = b64url(crypto.createSign('RSA-SHA256').update(`${head}.${claims}`).sign(key.privateKey))
  }
  catch {
    throw new ScAccessError('Закрытый ключ в файле повреждён — скачайте ключ заново')
  }
  let res: Response
  try {
    res = await fetch(tokenUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claims}.${signature}` }).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  }
  catch {
    throw new Error('Google не ответил — попробуйте позже')
  }
  const body = await res.json().catch(() => null) as { access_token?: string, expires_in?: number, error?: string, error_description?: string } | null
  if (!res.ok || !body?.access_token) {
    // invalid_grant — ключ удалён или отозван, неверная подпись; unauthorized_client — аккаунт выключен
    if (res.status === 400 || res.status === 401)
      throw new ScAccessError(`Google не принял ключ (${body?.error_description || body?.error || res.status}): он удалён или отозван — скачайте новый`)
    throw new Error(`Google ответил ${res.status} на вход по ключу`)
  }
  tokens.set(cacheKey, { value: body.access_token, expires: Date.now() + (body.expires_in ?? 3600) * 1000 })
  return body.access_token
}

/** Запрос к API Search Console; отказы доступа — ScAccessError с тем, что делать */
async function google<T>(key: ScKeyFile, path: string, body?: unknown): Promise<T> {
  const token = await searchConsoleToken(key)
  let res: Response
  try {
    res = await fetch(`${apiBase()}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  }
  catch {
    throw new Error('Search Console не ответил — попробуйте позже')
  }
  const json = await res.json().catch(() => null) as (T & { error?: { message?: string, status?: string, details?: { reason?: string }[] } }) | null
  if (res.ok && json)
    return json
  const message = json?.error?.message ?? ''
  if (res.status === 401)
    tokens.delete(`${key.email} ${SCOPE}`)
  if (res.status === 403 && (/has not been used|is disabled|SERVICE_DISABLED|accessNotConfigured/i.test(message) || json?.error?.details?.some(d => d.reason === 'SERVICE_DISABLED')))
    throw new ScAccessError('В проекте Google Cloud этого ключа выключен Search Console API: console.cloud.google.com → APIs & Services → Library → «Google Search Console API» → Enable')
  if (res.status === 403)
    throw new ScAccessError(`У ${key.email} нет доступа к uhti.kz в Search Console`)
  throw new Error(`Search Console ответил ${res.status}${message ? `: ${message.slice(0, 200)}` : ''}`)
}

/** Ресурс uhti.kz, который видит аккаунт; не видит ни одного — ScAccessError */
export async function searchConsoleSite(key: ScKeyFile): Promise<string> {
  const { siteEntry } = await google<{ siteEntry?: { siteUrl: string, permissionLevel: string }[] }>(key, '/sites')
  const seen = new Set((siteEntry ?? []).filter(s => s.permissionLevel !== 'siteUnverifiedUser').map(s => s.siteUrl))
  const site = SITES.find(s => seen.has(s))
  if (!site)
    throw new ScAccessError(`У ${key.email} нет доступа к uhti.kz в Search Console`)
  return site
}

async function query(key: ScKeyFile, site: string, body: Record<string, unknown>): Promise<ScApiRow[]> {
  const res = await google<{ rows?: ScApiRow[] }>(key, `/sites/${encodeURIComponent(site)}/searchAnalytics/query`, { type: 'web', ...body })
  return res.rows ?? []
}

/** Строк за один запрос — столько Google отдаёт максимум */
const ROWS_PER_QUERY = 25_000

/**
 * Запросы по страницам за окно (измерения query и page) — для хранилища
 * знаний ИИ (server/utils/aiKnowledge.ts). Строк больше 25 000 — страницами.
 */
export async function searchConsoleQueryPages(key: ScKeyFile, site: string, start: string, end: string): Promise<ScApiRow[]> {
  const out: ScApiRow[] = []
  for (let startRow = 0; startRow < ROWS_PER_QUERY * 4; startRow += ROWS_PER_QUERY) {
    const rows = await query(key, site, { startDate: start, endDate: end, dimensions: ['query', 'page'], rowLimit: ROWS_PER_QUERY, startRow })
    out.push(...rows)
    if (rows.length < ROWS_PER_QUERY)
      break
  }
  return out
}

/**
 * По дням у одной страницы (измерения date и page) — проверка результата
 * агента (server/utils/aiAgentResults.ts). Фильтр «содержит адрес» ловит и
 * соседние адреса с тем же началом — точное совпадение отбирает вызывающий.
 */
export async function searchConsolePageDays(key: ScKeyFile, site: string, start: string, end: string, path: string): Promise<ScApiRow[]> {
  return query(key, site, {
    startDate: start,
    endDate: end,
    dimensions: ['date', 'page'],
    dimensionFilterGroups: [{ filters: [{ dimension: 'page', operator: 'contains', expression: path }] }],
    rowLimit: ROWS_PER_QUERY,
  })
}

/** Весь сайт по дням — поправка на сезон при проверке результата */
export async function searchConsoleSiteDays(key: ScKeyFile, site: string, start: string, end: string): Promise<ScApiRow[]> {
  return query(key, site, { startDate: start, endDate: end, dimensions: ['date'], rowLimit: 1000 })
}

export interface SearchConsoleData {
  site: string
  period: ScPeriod
  totals: ScMetrics
  prev: ScMetrics
  /** По страницам за окно — по пути */
  pages: Map<string, ScMetrics>
}

const cache = new Map<string, { at: number, data: SearchConsoleData | null }>()

export function forgetSearchConsole() {
  cache.clear()
  tokens.clear()
}

/**
 * Два запроса: по дням за два окна (итог сайта и прошлое окно для сравнения;
 * по дню без страниц Google считает весь сайт, как в своём отчёте) и по
 * страницам за окно. Данных нет вовсе — null.
 */
export async function searchConsoleData(key: ScKeyFile, days: ScDays, today = new Date()): Promise<SearchConsoleData | null> {
  const id = `${key.email}|${days}`
  const hit = cache.get(id)
  if (hit && today.getTime() - hit.at < TTL)
    return hit.data
  const site = await searchConsoleSite(key)
  const to = today.toISOString().slice(0, 10)
  // Два окна и запас на задержку Google
  const byDate = await query(key, site, { startDate: scShiftDay(to, -(days * 2 + 7)), endDate: to, dimensions: ['date'], rowLimit: 500 })
  const period = scPeriod(byDate.map(r => r.keys?.[0] ?? ''), days)
  let data: SearchConsoleData | null = null
  if (period) {
    const byPage = await query(key, site, { startDate: period.start, endDate: period.end, dimensions: ['page'], rowLimit: 5000 })
    data = {
      site,
      period,
      totals: scTotals(byDate, period.start, period.end),
      prev: scTotals(byDate, period.prevStart, period.prevEnd),
      pages: scMergePages(byPage),
    }
  }
  cache.set(id, { at: today.getTime(), data })
  return data
}
