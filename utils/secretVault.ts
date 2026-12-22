/**
 * Раздел «Пароли» (22.12.2026). Владелец: «в саму админку не нужно, а вот
 * именно в этот раздел сделать нужно — там будут хранилище паролей аккаунтов
 * и т. д. секреты»; «да, делай с мастер-паролем».
 *
 * Шифрование — только в браузере (WebCrypto): ключ AES-GCM 256 выводится из
 * мастер-пароля через PBKDF2-SHA256 с солью; запись целиком (название,
 * ссылка, логин, пароль, заметка) — один шифр со своим iv. Сервер и база
 * видят только шифр. Проверка мастер-пароля — расшифровкой известной строки
 * (verifier). Ключ живёт в памяти вкладки и никуда не пишется.
 */

/** PBKDF2: столько повторов советует OWASP для SHA-256 (2023) */
export const VAULT_ITERATIONS = 600_000
/** Раздел открыт после подтверждения в Telegram */
export const VAULT_OPEN_MS = 15 * 60_000
/** Код из Telegram (и ссылка «Это не я» рядом с ним) действует */
export const VAULT_LINK_MS = 5 * 60_000
/** Неверных попыток на один код — дальше он сгорает */
export const VAULT_CODE_ATTEMPTS = 5
export const VAULT_CODE_LENGTH = 6
export const VAULT_MIN_PASSWORD = 12
const VERIFIER = 'uhti-vault-v1'

export interface VaultMeta {
  salt: string
  iterations: number
  verifierIv: string
  verifier: string
}

export interface VaultCipher {
  iv: string
  ciphertext: string
}

/** Запись так, как её видит владелец — после расшифровки */
export interface VaultEntry {
  name: string
  url: string
  login: string
  password: string
  note: string
}

export interface VaultItemRow extends VaultCipher {
  id: string
  updatedAt: string
}

/** Состояние раздела для страницы: открыт ли и заведён ли мастер-пароль */
export interface VaultPage {
  meta: VaultMeta | null
  items: VaultItemRow[]
  openUntil: string
}

/** burned — код сгорел после 5 неверных попыток */
export type VaultUnlockStatus = 'pending' | 'approved' | 'denied' | 'expired' | 'closed' | 'burned'

/** Только цифры, не больше шести: «482 913», «482-913» и вставка из Telegram — одно и то же */
export function vaultCodeDigits(input: string): string {
  return (input || '').replace(/\D/g, '').slice(0, VAULT_CODE_LENGTH)
}

// ── base64 без Buffer: код идёт и в браузер ──────────────────────────────────

export function toB64(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes)
    s += String.fromCharCode(b)
  return btoa(s)
}

export function fromB64(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64)
  const out = new Uint8Array(new ArrayBuffer(s.length))
  for (let i = 0; i < s.length; i++)
    out[i] = s.charCodeAt(i)
  return out
}

function randomBytes(n: number): Uint8Array<ArrayBuffer> {
  return globalThis.crypto.getRandomValues(new Uint8Array(new ArrayBuffer(n)))
}

// ── ключ и шифр ──────────────────────────────────────────────────────────────

export async function vaultKey(password: string, salt: string, iterations: number): Promise<CryptoKey> {
  const subtle = globalThis.crypto.subtle
  const base = await subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey'])
  return subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: fromB64(salt), iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

export async function sealText(key: CryptoKey, text: string): Promise<VaultCipher> {
  const iv = randomBytes(12)
  const ct = await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text))
  return { iv: toB64(iv), ciphertext: toB64(new Uint8Array(ct)) }
}

/** null — не тот ключ или шифр испорчен (AES-GCM это проверяет сам) */
export async function openText(key: CryptoKey, c: VaultCipher): Promise<string | null> {
  try {
    const plain = await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(c.iv) }, key, fromB64(c.ciphertext))
    return new TextDecoder().decode(plain)
  }
  catch {
    return null
  }
}

/** Завести хранилище: соль, проверочный шифр и ключ */
export async function createVault(password: string, iterations = VAULT_ITERATIONS): Promise<{ meta: VaultMeta, key: CryptoKey }> {
  const salt = toB64(randomBytes(16))
  const key = await vaultKey(password, salt, iterations)
  const v = await sealText(key, VERIFIER)
  return { meta: { salt, iterations, verifierIv: v.iv, verifier: v.ciphertext }, key }
}

/** Ключ по мастер-паролю; null — пароль не тот */
export async function unlockVault(password: string, meta: VaultMeta): Promise<CryptoKey | null> {
  const key = await vaultKey(password, meta.salt, meta.iterations)
  return (await openText(key, { iv: meta.verifierIv, ciphertext: meta.verifier })) === VERIFIER ? key : null
}

export function cleanEntry(e: Partial<VaultEntry>): VaultEntry {
  const s = (v: unknown, max: number) => (typeof v === 'string' ? v : '').slice(0, max)
  return { name: s(e.name, 200).trim(), url: s(e.url, 500).trim(), login: s(e.login, 300), password: s(e.password, 1000), note: s(e.note, 20000) }
}

export async function sealEntry(key: CryptoKey, e: VaultEntry): Promise<VaultCipher> {
  return sealText(key, JSON.stringify(cleanEntry(e)))
}

export async function openEntry(key: CryptoKey, c: VaultCipher): Promise<VaultEntry | null> {
  const text = await openText(key, c)
  if (text === null)
    return null
  try {
    return cleanEntry(JSON.parse(text))
  }
  catch {
    return null
  }
}

/** Что не так с новым мастер-паролем; null — годится */
export function masterPasswordProblem(password: string, repeat: string): string | null {
  if (password.length < VAULT_MIN_PASSWORD)
    return `Не короче ${VAULT_MIN_PASSWORD} символов`
  if (password !== repeat)
    return 'Пароли не совпадают'
  return null
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*-_=+'

/** Случайный пароль без похожих символов (0/O, 1/l/I) */
export function generatePassword(length = 20): string {
  const out: string[] = []
  // Отбрасываем байты выше кратного длине алфавита — без перекоса
  const limit = 256 - (256 % ALPHABET.length)
  while (out.length < length) {
    for (const b of randomBytes(length * 2)) {
      if (b < limit && out.length < length)
        out.push(ALPHABET[b % ALPHABET.length]!)
    }
  }
  return out.join('')
}

/** «Chrome, Windows» — для сообщения в Telegram; ничего лишнего из заголовка */
export function deviceLabel(userAgent: string): string {
  const ua = userAgent || ''
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /YaBrowser\//.test(ua)
      ? 'Яндекс Браузер'
      : /OPR\//.test(ua)
        ? 'Opera'
        : /Firefox\//.test(ua)
          ? 'Firefox'
          : /Chrome\//.test(ua)
            ? 'Chrome'
            : /Safari\//.test(ua)
              ? 'Safari'
              : 'браузер'
  const os = /iPhone|iPad/.test(ua)
    ? 'iPhone/iPad'
    : /Android/.test(ua)
      ? 'Android'
      : /Windows/.test(ua)
        ? 'Windows'
        : /Mac OS X/.test(ua)
          ? 'Mac'
          : /Linux/.test(ua)
            ? 'Linux'
            : 'неизвестная система'
  return `${browser}, ${os}`
}
