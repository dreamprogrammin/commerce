import { Buffer } from 'node:buffer'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

/**
 * Вход через Vercel в админке (19 декабря 2026): что сайт помнит между
 * кнопкой «Войти через Vercel» и возвратом от Vercel.
 *
 * Возврат приходит переходом браузера, без заголовка Authorization, а куку
 * сессии сервер намеренно не видит (utils/adminFetch.ts). Поэтому кто начал
 * вход, сервер узнаёт по своей же куке: её ставит POST /api/admin/vercel/login
 * после requireAdmin. Кука подписана секретом интеграции, живёт 15 минут и
 * несёт случайный state — тот же, что уходит в Vercel и возвращается в адресе.
 * Подделать её нельзя без секрета, прочитать чужую — без доступа к браузеру
 * администратора (httpOnly).
 *
 * 20.12.2026, когда владелец создал интеграцию: у приватной интеграции адрес
 * установки из документации (/integrations/<slug>/new) отдаёт 404 даже
 * владельцу. Ставят её со страницы интеграции в команде, кнопкой «Connect
 * Account». Вернёт ли Vercel оттуда state, не описано. Поэтому пришедший state
 * обязан совпасть, а без него решает кука. Код установки приватной интеграции
 * выдают только команде владельца, так что подсунуть чужой код некому.
 *
 * Здесь только чистые функции — без Nitro, их проверяют юнит-тесты.
 */

export const VERCEL_LOGIN_COOKIE = 'uhti_vercel_login'
/** Кука уходит только на маршруты входа, в том числе на возврат */
export const VERCEL_LOGIN_PATH = '/api/admin/vercel'
export const VERCEL_LOGIN_TTL = 15 * 60_000

export interface VercelLoginTicket {
  /** Случайная строка: уходит в Vercel и возвращается в адресе */
  state: string
  /** Кто начал вход — id администратора */
  admin: string
  /** Откуда начали (origin) — туда и вернуть */
  back: string
  /** До какого момента действует, мс */
  expires: number
}

function mac(payload: string, secret: string): string {
  return createHmac('sha256', secret).update(payload).digest('base64url')
}

function same(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a)
  const y = new TextEncoder().encode(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

/** Новый вход: state для адреса Vercel и подписанная кука */
export function vercelLoginTicket(admin: string, back: string, secret: string, now = Date.now()): { state: string, cookie: string } {
  const ticket: VercelLoginTicket = { state: randomBytes(24).toString('base64url'), admin, back, expires: now + VERCEL_LOGIN_TTL }
  const payload = Buffer.from(JSON.stringify(ticket)).toString('base64url')
  return { state: ticket.state, cookie: `${payload}.${mac(payload, secret)}` }
}

/** Кука цела, подписана этим секретом и не просрочена — иначе null */
export function openVercelLoginTicket(cookie: string | undefined, secret: string, now = Date.now()): VercelLoginTicket | null {
  if (!cookie || !secret)
    return null
  const parts = cookie.split('.')
  if (parts.length !== 2 || !parts[0] || !parts[1] || !same(mac(parts[0], secret), parts[1]))
    return null
  let t: Partial<VercelLoginTicket>
  try {
    t = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'))
  }
  catch {
    return null
  }
  if (typeof t?.state !== 'string' || !t.state || typeof t.admin !== 'string' || typeof t.back !== 'string' || typeof t.expires !== 'number')
    return null
  return t.expires > now ? t as VercelLoginTicket : null
}

/**
 * state из адреса: не пришёл — решает кука (установка из дашборда Vercel может
 * вернуться без него); пришёл — обязан совпасть с тем, что в куке. Сравнение —
 * без утечки по времени.
 */
export function vercelStateOk(ticketState: string, fromUrl: unknown): boolean {
  if (fromUrl === undefined || fromUrl === '')
    return true
  return typeof fromUrl === 'string' && same(ticketState, fromUrl)
}

/**
 * Где владелец ставит интеграцию: её страница в его команде. Команду Vercel
 * подставит сам (/d?to=/[team]/…), state едет в адресе — вдруг Vercel его вернёт.
 */
export function vercelInstallPage(base: string, slug: string, state: string): string {
  return `${base}/d?to=${encodeURIComponent(`/[team]/~/integrations/${slug}?state=${state}`)}`
}

/**
 * Куда Vercel просит вернуть человека после установки (`next`: так он
 * закрывает окно установки). Только сам Vercel по https — или заглушка стража;
 * иначе null, и человек вернётся в админку.
 */
export function vercelNextUrl(next: unknown, stubOrigin: string | null): string | null {
  if (typeof next !== 'string' || !next)
    return null
  let u: URL
  try {
    u = new URL(next)
  }
  catch {
    return null
  }
  if (stubOrigin && u.origin === stubOrigin)
    return u.href
  return u.protocol === 'https:' && (u.hostname === 'vercel.com' || u.hostname.endsWith('.vercel.com')) ? u.href : null
}

/**
 * Кука — на сайт с поддоменами: вход можно начать на uhti.kz, а Redirect URL
 * интеграции смотрит на dev.uhti.kz (у них одна база). На других адресах
 * (localhost, *.vercel.app) — только свой хост.
 */
export function vercelLoginCookieDomain(host: string, siteHost: string): string | undefined {
  const h = host.toLowerCase().replace(/:\d+$/, '')
  const s = siteHost.toLowerCase()
  return s && (h === s || h.endsWith(`.${s}`)) ? s : undefined
}
