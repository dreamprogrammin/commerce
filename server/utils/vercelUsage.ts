import type { SupabaseClient } from '@supabase/supabase-js'
import type { VercelDeploy, VercelUsage } from '~/utils/vercelUsage'
import { Buffer } from 'node:buffer'
import process from 'node:process'
import { billingPeriod, usageSummary } from '~/utils/vercelUsage'
import { VERCEL_LOGIN_PATH, VERCEL_LOGIN_TTL, vercelInstallPage, vercelLoginCookieDomain } from './vercelLoginState'

/**
 * Vercel для админки (21 ноября 2026): проверка ключа, расход за расчётный
 * период (/v1/billing/charges, только на Pro) и последние сборки проекта. Ключ —
 * в Vault (миграция 20261121140000_vercel_key), наружу не уходит. Ответ держим
 * 10 минут: расход у Vercel обновляется не чаще, а дашборд открывают часто.
 *
 * Период (с 18.12.2026) — у команды, /v2/teams/{id}: у Pro он идёт с дня
 * подключения тарифа, и включённые $20 — на него. Команда не ответила —
 * календарный месяц, как раньше.
 *
 * Вход через Vercel (19.12.2026, владелец: «давай добавим авторизацию vercel
 * cli прямо на сайт»). Вместо ключа — приватная интеграция владельца
 * (Integrations Console, права только на чтение: Billing, Deployments,
 * Projects, Teams). Свой вход CLI взять нельзя: это клиент самого Vercel.
 * Новые интеграции выдают ключ доступа только на час (client_credentials по
 * номеру установки icfg_…), поэтому сайт хранит не ключ, а номер установки, и
 * ключ на час держит в памяти. Номер — в app_settings: без секрета интеграции
 * он ничего не открывает, а секрет — только в переменных окружения Vercel
 * (NUXT_VERCEL_CLIENT_ID, NUXT_VERCEL_CLIENT_SECRET,
 * NUXT_VERCEL_INTEGRATION_SLUG).
 *
 * Почему не в ту же запись Vault, что ключ: база у dev и боевого сайта одна, и
 * сборка без этого кода приняла бы номер установки за ключ — карточка Vercel
 * на боевом сайте сломалась бы. Ключ остаётся где был, вход — рядом; там, где
 * вход настроен, он главнее ключа.
 */
const API = 'https://api.vercel.com'
const SITE = 'https://vercel.com'
const PROJECT = 'commerce'
const LOGIN_KEY = 'vercel_login'

/* Заглушка для стражей — только localhost, иначе ключ ушёл бы на чужой сервер */
export function vercelStubOrigin(): string | null {
  const stub = process.env.VERCEL_API_STUB_URL
  if (!stub)
    return null
  if (!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(stub))
    throw createError({ statusCode: 500, message: 'VERCEL_API_STUB_URL — только локальная заглушка' })
  return stub
}
const apiBase = () => vercelStubOrigin() ?? API

export interface VercelKey { token: string, teamId: string, teamName: string }

/** Интеграция для входа через Vercel — из переменных окружения */
export interface VercelOauth { clientId: string, clientSecret: string, slug: string }

/** Сохранённый вход через Vercel: установка интеграции в команду сайта */
export interface VercelLogin { installationId: string, teamId: string, teamName: string, updatedAt: string }

/** Чем ходить в API Vercel: ключом владельца или входом через Vercel */
export type VercelAccess = { via: 'token', token: string, teamId: string } | { via: 'vercel', installationId: string, teamId: string }

const DENIED = {
  token: 'Vercel не принял ключ — проверьте, что он не удалён и у него есть доступ к команде',
  vercel: 'Vercel не пустил по входу — войдите через Vercel заново: интеграцию могли удалить или урезать ей права',
}
const NO_BILLING = {
  token: 'Vercel не дал расход: ключ без доступа к оплате команды',
  vercel: 'Vercel не дал расход: у интеграции нет права Billing — Read',
}

export function vercelNotInstalled(error: { code?: string } | null | undefined): boolean {
  return ['PGRST202', '42883'].includes(error?.code ?? '')
}

async function call(token: string, path: string): Promise<Response> {
  try {
    return await fetch(`${apiBase()}${path}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) })
  }
  catch {
    throw new Error('Vercel не ответил')
  }
}

async function json<T>(token: string, path: string, denied: string): Promise<T> {
  const res = await call(token, path)
  if (res.status === 401 || res.status === 403)
    throw new Error(denied)
  if (!res.ok)
    throw new Error(`Vercel ответил ${res.status}`)
  return res.json() as Promise<T>
}

/** Ключ годится: видит команду с проектом commerce. Возвращает команду */
export async function vercelCheckKey(token: string): Promise<{ teamId: string, teamName: string }> {
  const { teams } = await json<{ teams: { id: string, name: string, slug: string }[] }>(token, '/v2/teams?limit=20', DENIED.token)
  for (const t of teams ?? []) {
    const res = await call(token, `/v9/projects/${PROJECT}?teamId=${encodeURIComponent(t.id)}`)
    if (res.ok)
      return { teamId: t.id, teamName: t.name || t.slug }
  }
  throw new Error('Ключ не видит проект commerce — при создании выберите команду, где лежит сайт')
}

export async function vercelKey(db: SupabaseClient): Promise<VercelKey | null | 'not-installed'> {
  const { data, error } = await db.rpc('vercel_key_get')
  if (vercelNotInstalled(error))
    return 'not-installed'
  if (error)
    throw createError({ statusCode: 500, message: error.message })
  const k = data as Partial<VercelKey> | null
  return k?.token && k.teamId ? { token: k.token, teamId: k.teamId, teamName: k.teamName ?? '' } : null
}

// ── Вход через Vercel ─────────────────────────────────────────────────────────

/** Интеграция настроена на этом сервере — иначе null, и кнопки входа нет */
export function vercelOauth(): VercelOauth | null {
  const c = useRuntimeConfig()
  const clientId = String(c.vercelClientId ?? '').trim()
  const clientSecret = String(c.vercelClientSecret ?? '').trim()
  const slug = String(c.vercelIntegrationSlug ?? '').trim()
  return clientId && clientSecret && /^[a-z0-9][a-z0-9-]{0,63}$/.test(slug) ? { clientId, clientSecret, slug } : null
}

/**
 * Страница Vercel, где владелец ставит интеграцию в свою команду. Не
 * /integrations/<slug>/new: у приватной интеграции он отдаёт 404 даже владельцу
 * (проверено 20.12.2026). Работает страница интеграции в команде — с кнопкой
 * «Connect Account».
 */
export function vercelInstallUrl(o: VercelOauth, state: string): string {
  return vercelInstallPage(vercelStubOrigin() ?? SITE, o.slug, state)
}

/** Кука входа: httpOnly, только на маршруты входа, на сайт с поддоменами */
export function vercelLoginCookieOptions(here: URL) {
  let siteHost = ''
  try {
    siteHost = new URL(String(useRuntimeConfig().public.siteUrl ?? '')).hostname
  }
  catch {}
  return {
    httpOnly: true,
    secure: here.protocol === 'https:',
    sameSite: 'lax' as const,
    path: VERCEL_LOGIN_PATH,
    maxAge: VERCEL_LOGIN_TTL / 1000,
    domain: vercelLoginCookieDomain(here.host, siteHost),
  }
}

export type VercelLoginErrorCode = 'exchange' | 'personal' | 'project' | 'token'

/** Сбой входа; code — для адреса возврата в админку */
export class VercelLoginError extends Error {
  code: VercelLoginErrorCode
  constructor(code: VercelLoginErrorCode, message: string) {
    super(message)
    this.code = code
  }
}

async function oauthToken(o: VercelOauth, fields: Record<string, string>, basic: boolean): Promise<{ status: number, body: any }> {
  const form = new URLSearchParams(fields)
  const headers: Record<string, string> = { 'content-type': 'application/x-www-form-urlencoded' }
  // У Vercel — либо Basic, либо поля в теле; оба сразу — 400
  if (basic) {
    headers.authorization = `Basic ${Buffer.from(`${o.clientId}:${o.clientSecret}`).toString('base64')}`
  }
  else {
    form.set('client_id', o.clientId)
    form.set('client_secret', o.clientSecret)
  }
  let res: Response
  try {
    res = await fetch(`${apiBase()}/v2/oauth/access_token`, { method: 'POST', headers, body: form, signal: AbortSignal.timeout(10_000) })
  }
  catch {
    throw new VercelLoginError('token', 'Vercel не ответил')
  }
  return { status: res.status, body: await res.json().catch(() => null) }
}

/** Код из возврата — номер установки и команда (null — поставили на личный аккаунт) */
export async function vercelExchange(o: VercelOauth, code: string, redirectUri: string): Promise<{ installationId: string, teamId: string | null }> {
  const { status, body } = await oauthToken(o, { code, redirect_uri: redirectUri }, false)
  if (status !== 200 || typeof body?.installation_id !== 'string' || !/^icfg_[A-Za-z0-9]{8,64}$/.test(body.installation_id))
    throw new VercelLoginError('exchange', `Vercel не выдал доступ (${status}${body?.error ? `, ${body.error}` : ''})`)
  const teamId = typeof body.team_id === 'string' && /^team_[A-Za-z0-9]{8,64}$/.test(body.team_id) ? body.team_id : null
  return { installationId: body.installation_id, teamId }
}

const tokens = new Map<string, { token: string, until: number }>()
const minting = new Map<string, Promise<string>>()

/**
 * Ключ доступа на час по установке. Держим до истечения (минус 5 минут), и
 * одновременные запросы ждут один и тот же выпуск — так советует Vercel.
 */
export async function vercelInstallationToken(installationId: string): Promise<string> {
  const o = vercelOauth()
  if (!o)
    throw new VercelLoginError('token', 'Вход через Vercel сохранён, но на этом сервере он не настроен: нужны NUXT_VERCEL_CLIENT_ID, NUXT_VERCEL_CLIENT_SECRET и NUXT_VERCEL_INTEGRATION_SLUG')
  const hit = tokens.get(installationId)
  if (hit && hit.until - Date.now() > 5 * 60_000)
    return hit.token
  const running = minting.get(installationId)
  if (running)
    return running
  const mint = (async () => {
    const { status, body } = await oauthToken(o, { grant_type: 'client_credentials', installation_id: installationId }, true)
    if (status === 200 && typeof body?.access_token === 'string' && body.access_token) {
      const ttl = Number(body.expires_in) > 0 ? Number(body.expires_in) * 1000 : 3_600_000
      tokens.set(installationId, { token: body.access_token, until: Date.now() + ttl })
      return body.access_token as string
    }
    if (status === 401 || body?.error === 'invalid_client')
      throw new VercelLoginError('token', 'Vercel не принял данные интеграции — проверьте NUXT_VERCEL_CLIENT_ID и NUXT_VERCEL_CLIENT_SECRET')
    if (status === 403 || status === 404 || body?.error === 'invalid_grant')
      throw new VercelLoginError('token', 'Интеграция Vercel больше не установлена — войдите через Vercel заново')
    throw new VercelLoginError('token', `Vercel ответил ${status}${body?.error ? ` (${body.error})` : ''} на вход`)
  })()
  minting.set(installationId, mint)
  try {
    return await mint
  }
  finally {
    minting.delete(installationId)
  }
}

/** Возврат от Vercel: код → установка → проверка, что видна команда сайта с проектом commerce */
export async function vercelConnect(code: string, redirectUri: string): Promise<Omit<VercelLogin, 'updatedAt'>> {
  const o = vercelOauth()
  if (!o)
    throw new VercelLoginError('exchange', 'Вход через Vercel не настроен')
  const ex = await vercelExchange(o, code, redirectUri)
  if (!ex.teamId)
    throw new VercelLoginError('personal', 'Интеграцию поставили на личный аккаунт, а не на команду сайта')
  tokens.delete(ex.installationId)
  const token = await vercelInstallationToken(ex.installationId)
  const team = `teamId=${encodeURIComponent(ex.teamId)}`
  if (!(await call(token, `/v9/projects/${PROJECT}?${team}`)).ok)
    throw new VercelLoginError('project', 'В выбранной команде Vercel не видно проекта commerce')
  const info: any = await call(token, `/v2/teams/${encodeURIComponent(ex.teamId)}`).then(r => r.ok ? r.json() : null).catch(() => null)
  return { installationId: ex.installationId, teamId: ex.teamId, teamName: String(info?.name || info?.slug || '').slice(0, 100) }
}

/** Сохранённый вход через Vercel; null — не входили */
export async function vercelLogin(db: SupabaseClient): Promise<VercelLogin | null> {
  const { data, error } = await db.from('app_settings').select('value, updated_at').eq('key', LOGIN_KEY).maybeSingle()
  if (error)
    throw createError({ statusCode: 500, message: error.message })
  if (!data)
    return null
  try {
    const v = JSON.parse(data.value)
    return typeof v?.installationId === 'string' && typeof v.teamId === 'string'
      ? { installationId: v.installationId, teamId: v.teamId, teamName: typeof v.teamName === 'string' ? v.teamName : '', updatedAt: data.updated_at }
      : null
  }
  catch {
    return null
  }
}

export async function vercelLoginSave(db: SupabaseClient, login: Omit<VercelLogin, 'updatedAt'>, admin: string): Promise<void> {
  const value = JSON.stringify({ installationId: login.installationId, teamId: login.teamId, teamName: login.teamName, admin })
  const { error } = await db.from('app_settings').upsert({ key: LOGIN_KEY, value, updated_at: new Date().toISOString() })
  if (error)
    throw createError({ statusCode: 500, message: error.message })
}

export async function vercelLoginDelete(db: SupabaseClient): Promise<void> {
  const { error } = await db.from('app_settings').delete().eq('key', LOGIN_KEY)
  if (error)
    throw createError({ statusCode: 500, message: error.message })
}

// ── Расход и сборки ───────────────────────────────────────────────────────────

let cache: { at: number, who: string, usage: VercelUsage } | null = null
const TTL = 10 * 60_000

/** Ключи установок не трогаем: они по номеру установки, у нового входа он другой */
export function forgetVercelUsage() {
  cache = null
}

export async function vercelUsage(access: VercelAccess, now = new Date()): Promise<VercelUsage> {
  const who = `${access.via}:${access.teamId}`
  if (cache && cache.who === who && now.getTime() - cache.at < TTL)
    return cache.usage
  const token = access.via === 'vercel' ? await vercelInstallationToken(access.installationId) : access.token
  const team = `teamId=${encodeURIComponent(access.teamId)}`
  const [teamInfo, deploys] = await Promise.all([
    call(token, `/v2/teams/${encodeURIComponent(access.teamId)}`).then(r => r.ok ? r.json() : null).catch(() => null),
    json<{ deployments: any[] }>(token, `/v6/deployments?app=${PROJECT}&limit=20&${team}`, DENIED[access.via]),
  ])
  const period = billingPeriod(teamInfo, now)
  const charges = await call(token, `/v1/billing/charges?from=${encodeURIComponent(period.start.toISOString())}&to=${encodeURIComponent(now.toISOString())}&${team}`)
  if (charges.status === 401 || charges.status === 403)
    throw new Error(NO_BILLING[access.via])
  if (!charges.ok && charges.status !== 404)
    throw new Error(`Vercel ответил ${charges.status} на расход`)
  // 404 «Costs not found» — за период расхода ещё нет
  const summary = usageSummary(charges.ok ? await charges.text() : null, period, now)
  const list: VercelDeploy[] = (deploys.deployments ?? []).map(d => ({
    target: d.target === 'production' ? 'production' as const : 'preview' as const,
    state: String(d.state ?? d.readyState ?? ''),
    createdAt: new Date(Number(d.createdAt ?? d.created)).toISOString(),
    branch: d.meta?.githubCommitRef ?? null,
    message: typeof d.meta?.githubCommitMessage === 'string' ? d.meta.githubCommitMessage.split('\n')[0].slice(0, 120) : null,
  }))
  // Последняя боевая и последние превью
  const prod = list.find(d => d.target === 'production')
  const deploysOut = [...(prod ? [prod] : []), ...list.filter(d => d.target === 'preview').slice(0, 3)]
  const usage: VercelUsage = { ...summary, deploys: deploysOut }
  cache = { at: now.getTime(), who, usage }
  return usage
}
