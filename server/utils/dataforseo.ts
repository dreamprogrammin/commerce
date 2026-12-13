import { Buffer } from 'node:buffer'
import process from 'node:process'
import { pgrstTableNotFound } from './pgrstErrors'

/**
 * DataForSEO для страницы «Спрос на рынке» (1 ноября 2026): проверка ключа и
 * баланс — бесплатный `/v3/appendix/user_data`. Сами объёмы поиска
 * запрашивает база (`market_demand_request` через pg_net), сервер их не
 * трогает.
 */
const API = 'https://api.dataforseo.com'

/*
 * Заглушка для проверки страницы без настоящего ключа. Только localhost —
 * иначе переменная окружения увела бы ключ на чужой сервер.
 */
function apiBase(): string {
  const stub = process.env.DATAFORSEO_STUB_URL
  if (!stub)
    return API
  if (!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(stub))
    throw createError({ statusCode: 500, message: 'DATAFORSEO_STUB_URL — только локальная заглушка' })
  return stub
}

export interface DataforseoAccount {
  /** Остаток на счёте, $; null — DataForSEO его не сообщил */
  balance: number | null
  /** Сумма всех пополнений, $ — полная «батарейка» (6.11.2026) */
  total: number | null
  /** Дневной лимит трат и потрачено сегодня, $ */
  dayLimit: number | null
  daySpent: number | null
}

/** Проверить логин и пароль API у DataForSEO; отказ — понятной ошибкой. */
export async function dataforseoAccount(login: string, password: string): Promise<DataforseoAccount> {
  let res: Response
  try {
    res = await fetch(`${apiBase()}/v3/appendix/user_data`, {
      headers: { Authorization: `Basic ${Buffer.from(`${login}:${password}`).toString('base64')}` },
      signal: AbortSignal.timeout(8000),
    })
  }
  catch {
    throw createError({ statusCode: 502, message: 'DataForSEO не ответил — попробуйте позже' })
  }
  const body = await res.json().catch(() => null) as {
    status_code?: number
    status_message?: string
    tasks?: Array<{ result?: Array<{ money?: { balance?: unknown, total?: unknown, limits?: { day?: { total?: unknown } }, statistics?: { day?: { total?: unknown } } } }> }>
  } | null
  if (res.status === 401 || body?.status_code === 40100)
    throw createError({ statusCode: 400, message: 'DataForSEO не принял логин и пароль API' })
  if (!res.ok || body?.status_code !== 20000)
    throw createError({ statusCode: 502, message: `DataForSEO ответил ошибкой: ${body?.status_message ?? res.status}` })
  const money = body.tasks?.[0]?.result?.[0]?.money
  const num = (v: unknown) => typeof v === 'number' ? v : null
  return { balance: num(money?.balance), total: num(money?.total), dayLimit: num(money?.limits?.day?.total), daySpent: num(money?.statistics?.day?.total) }
}

export interface DataforseoCreds { login: string, password: string }

/**
 * POST к DataForSEO от имени ключа магазина (13.12.2026: выдача Google,
 * server/utils/serpCheck.ts). Отказы — понятным текстом; ответ — тело как есть.
 */
export async function dataforseoPost<T>(path: string, body: unknown, creds: DataforseoCreds, timeoutMs = 30_000): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${apiBase()}${path}`, {
      method: 'POST',
      headers: { 'Authorization': `Basic ${Buffer.from(`${creds.login}:${creds.password}`).toString('base64')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    })
  }
  catch {
    throw createError({ statusCode: 502, message: 'DataForSEO не ответил — попробуйте позже' })
  }
  const json = await res.json().catch(() => null) as { status_code?: number, status_message?: string } | null
  const refused = dataforseoRefusal(json?.status_code, json?.status_message, res.status)
  if (refused)
    throw refused
  return json as T
}

/**
 * Отказ DataForSEO по коду — понятным текстом; успех (20000) — null. Коды
 * приходят и в ответе целиком, и в задаче при HTTP 200 (docs: appendix/errors):
 * 40100 — не тот ключ, 40200 и 40210 — нет денег на счёте.
 */
export function dataforseoRefusal(code: number | undefined, message: string | undefined, http = 200) {
  if (http === 401 || code === 40100)
    return createError({ statusCode: 400, message: 'DataForSEO не принял логин и пароль API' })
  if (http === 402 || code === 40200 || code === 40210)
    return createError({ statusCode: 402, message: 'На счёте DataForSEO не хватает денег — пополните баланс' })
  if (http >= 400 || code !== 20000)
    return createError({ statusCode: 502, message: `DataForSEO ответил ошибкой: ${message ?? http}` })
  return null
}

/*
 * Миграция спроса ещё не применена: таблицы или функции нет. PostgREST
 * отвечает PGRST202 (функция); таблицы нет — на чтение 42P01 от Postgres, на
 * запись пустая ошибка PostgREST 12 (pgrstErrors.ts), PGRST205 — у PostgREST 13.
 * Страница тогда говорит это прямо, а не падает.
 */
export function demandNotInstalled(error: { code?: string, message?: string } | null | undefined): boolean {
  return ['PGRST202', 'PGRST205', '42P01', '42883'].includes(error?.code ?? '') || pgrstTableNotFound(error)
}
