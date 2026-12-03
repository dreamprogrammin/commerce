/**
 * Данные запуска мини-приложения Telegram (initData) — проверка подписи
 * (29.11.2026, приёмка в Telegram). Без Deno и без сети: модуль гоняют и юнит-
 * тесты сайта (tests/server/telegramInitData.test.ts).
 *
 * По core.telegram.org/bots/webapps, «Validating data received via the Mini App»:
 *   secret_key = HMAC_SHA256(key = "WebAppData", data = <токен бота>)
 *   hash = hex(HMAC_SHA256(key = secret_key, data = data_check_string))
 * data_check_string — все полученные поля, кроме hash, `key=<value>` по
 * алфавиту через перевод строки. Сверено с опубликованным примером библиотеки
 * telegram-apps (токен 5768337691:…, hash c501b71e…) — совпало.
 *
 * С Bot API 8.0 в данных есть ещё поле signature (подпись Ed25519 для проверки
 * без токена). Входит ли оно в строку для HMAC, страница прямо не говорит:
 * «all received fields» — входит, раздел для третьих сторон — исключает.
 * Принимаются оба варианта: подделать HMAC без токена нельзя ни в одном.
 */

const encoder = new TextEncoder()

async function hmac(key: BufferSource, data: string): Promise<ArrayBuffer> {
  const cryptoKey = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(data))
}

function hex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), b => b.toString(16).padStart(2, '0')).join('')
}

/** Сравнение за одинаковое время — длину подписи угадать можно, содержимое нет */
function sameText(a: string, b: string): boolean {
  if (a.length !== b.length)
    return false
  let diff = 0
  for (let i = 0; i < a.length; i++)
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

function checkString(fields: [string, string][]): string {
  return [...fields].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([k, v]) => `${k}=${v}`).join('\n')
}

/** Подпись данных запуска ключом бота — так подписывает Telegram (и заглушка в стражах) */
export async function signInitData(fields: [string, string][], botToken: string): Promise<string> {
  const secret = await hmac(encoder.encode('WebAppData'), botToken)
  return hex(await hmac(secret, checkString(fields)))
}

export type InitDataCheck =
  | { ok: true, userId: number, authDate: number }
  | { ok: false, reason: 'format' | 'signature' | 'expired' | 'user' }

/** Сутки: приёмку открывают из сообщения бота и считают час-другой; старше — открыть заново */
export const INIT_DATA_MAX_AGE_SEC = 24 * 60 * 60

/**
 * Проверка данных запуска. nowSec — текущее время в секундах (Date.now() / 1000).
 * Ответ — только id человека в Telegram: дальше сайт сам решает, пускать ли его.
 */
export async function checkInitData(initData: string, botToken: string, nowSec: number, maxAgeSec = INIT_DATA_MAX_AGE_SEC): Promise<InitDataCheck> {
  if (!initData || initData.length > 4096 || !botToken)
    return { ok: false, reason: 'format' }
  const params = new URLSearchParams(initData)
  const hash = params.get('hash') ?? ''
  if (!/^[0-9a-f]{64}$/.test(hash))
    return { ok: false, reason: 'format' }
  const fields = [...params.entries()].filter(([k]) => k !== 'hash')
  const variants = [fields, fields.filter(([k]) => k !== 'signature')]
  let signed = false
  for (const variant of variants) {
    if (sameText(await signInitData(variant, botToken), hash)) {
      signed = true
      break
    }
  }
  if (!signed)
    return { ok: false, reason: 'signature' }
  const authDate = Number(params.get('auth_date'))
  if (!Number.isInteger(authDate) || authDate > nowSec + 60 || nowSec - authDate > maxAgeSec)
    return { ok: false, reason: 'expired' }
  let user: unknown
  try {
    user = JSON.parse(params.get('user') ?? 'null')
  }
  catch {
    return { ok: false, reason: 'user' }
  }
  const id = (user as { id?: unknown } | null)?.id
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0)
    return { ok: false, reason: 'user' }
  return { ok: true, userId: id, authDate }
}
