import type { SupabaseClient } from '@supabase/supabase-js'
import type { H3Event } from 'h3'
import type { VaultUnlockStatus } from '~/utils/secretVault'
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import { deviceLabel, VAULT_CODE_ATTEMPTS, VAULT_CODE_LENGTH, VAULT_LINK_MS, VAULT_OPEN_MS, vaultCodeDigits } from '~/utils/secretVault'

/**
 * Раздел «Пароли» на сервере (22.12.2026; шифрование — в браузере,
 * utils/secretVault.ts). Сервер только сторожит дверь: раздел открывается
 * на 15 минут — на той вкладке, что просила. Токены хранятся хешами.
 *
 * С 23.12 (миграция 20261223120000) открывают кодом: бот присылает 6 цифр,
 * их вводят на дверце сейфа. Владелец: «генератор кода как аутентификатор,
 * а код генерируется в тг и каждый раз меняется».
 *
 *   код           — в сообщении бота, 5 минут, один раз, 5 попыток; хеш
 *                   посолен сессией — без вкладки, что просила, он бесполезен;
 *   ссылка (t)    — там же, только «Это не я»: гасит код;
 *   сессия (s)    — у вкладки, что просила, в заголовке x-vault-session.
 */
const vaultHash = (s: string) => createHash('sha256').update(s).digest('hex')
const codeHash = (session: string, code: string) => vaultHash(`vault-code:${session}:${code}`)
const token = () => randomBytes(32).toString('base64url')
const newCode = () => String(randomInt(0, 10 ** VAULT_CODE_LENGTH)).padStart(VAULT_CODE_LENGTH, '0')

const vaultNotInstalled = (error: { code?: string } | null | undefined) => ['PGRST202', 'PGRST205', '42P01', '42883'].includes(error?.code ?? '')

function fail(error: { code?: string, message: string } | null) {
  if (!error)
    return
  if (vaultNotInstalled(error))
    throw createError({ statusCode: 409, message: 'Сначала миграция 20261222120000 (CI «Миграции Supabase», APPLY)' })
  throw createError({ statusCode: 500, message: error.message })
}

/** Раздел открыт на этой вкладке: администратор + действующая сессия. Возвращает до какого времени */
export async function requireVault(event: H3Event): Promise<{ db: SupabaseClient, openUntil: string, unlockId: string }> {
  const db = await requireAdmin(event)
  const session = getRequestHeader(event, 'x-vault-session') ?? ''
  if (!/^[\w-]{40,}$/.test(session))
    throw createError({ statusCode: 423, message: 'Раздел закрыт' })
  const { data, error } = await db.from('vault_unlocks').select('id, open_until').eq('session_hash', vaultHash(session)).eq('admin_id', event.context.adminId).eq('status', 'approved').gt('open_until', new Date().toISOString()).maybeSingle()
  fail(error)
  if (!data)
    throw createError({ statusCode: 423, message: 'Раздел закрыт' })
  return { db, openUntil: data.open_until, unlockId: data.id }
}

/** Попросить открыть: новый код владельцу в Telegram. Прежний неиспользованный код гаснет */
export async function requestUnlock(event: H3Event): Promise<{ id: string, session: string, expiresAt: string }> {
  const db = await requireAdmin(event)
  const adminId = event.context.adminId as string
  // Не больше трёх запросов за 10 минут — чтобы кнопкой нельзя было засыпать Telegram
  const { count, error: countError } = await db.from('vault_unlocks').select('id', { count: 'exact', head: true }).eq('admin_id', adminId).gt('created_at', new Date(Date.now() - 10 * 60_000).toISOString())
  fail(countError)
  if ((count ?? 0) >= 3)
    throw createError({ statusCode: 429, message: 'Слишком много запросов — подождите 10 минут' })

  const { error: cancelError } = await db.from('vault_unlocks').update({ status: 'closed', decided_at: new Date().toISOString() }).eq('admin_id', adminId).eq('status', 'pending')
  fail(cancelError)

  const link = token()
  const session = token()
  const code = newCode()
  const expiresAt = new Date(Date.now() + VAULT_LINK_MS).toISOString()
  const device = deviceLabel(getRequestHeader(event, 'user-agent') ?? '')
  const { data, error } = await db.from('vault_unlocks')
    .insert({ admin_id: adminId, token_hash: vaultHash(link), session_hash: vaultHash(session), code_hash: codeHash(session, code), device, expires_at: expiresAt })
    .select('id')
    .single()
  fail(error)

  const { data: who } = await db.auth.admin.getUserById(adminId)
  const denyUrl = `${getRequestURL(event).origin}/confirm/vault?t=${link}`
  const { data: sent, error: sendError } = await db.rpc('vault_code_notify', { p_code: code, p_deny_url: denyUrl, p_who: who?.user?.email ?? 'администратор', p_device: device })
  if (sendError || !sent) {
    await db.from('vault_unlocks').delete().eq('id', data!.id)
    fail(sendError)
    throw createError({ statusCode: 409, message: 'Некому подтвердить: нет принятого владельца с Telegram' })
  }
  return { id: data!.id, session, expiresAt }
}

/** Что с запросом — спрашивает вкладка, что просила (по своей сессии) */
export async function unlockStatus(event: H3Event, id: string): Promise<{ status: VaultUnlockStatus, openUntil: string | null }> {
  const db = await requireAdmin(event)
  const session = getRequestHeader(event, 'x-vault-session') ?? ''
  const { data, error } = await db.from('vault_unlocks').select('status, expires_at, open_until, attempts').eq('id', id).eq('session_hash', vaultHash(session)).eq('admin_id', event.context.adminId).maybeSingle()
  fail(error)
  if (!data)
    throw createError({ statusCode: 404, message: 'Запрос не найден' })
  const now = Date.now()
  if (data.status === 'pending' && data.attempts >= VAULT_CODE_ATTEMPTS)
    return { status: 'burned', openUntil: null }
  if (data.status === 'pending' && Date.parse(data.expires_at) <= now)
    return { status: 'expired', openUntil: null }
  if (data.status === 'approved' && (!data.open_until || Date.parse(data.open_until) <= now))
    return { status: 'closed', openUntil: null }
  return { status: data.status as VaultUnlockStatus, openUntil: data.open_until }
}

/**
 * Код с дверцы сейфа. Попытка сначала списывается (условным обновлением —
 * параллельные запросы не проверят больше пяти кодов), потом сверяется.
 */
export async function enterCode(event: H3Event, id: string, input: unknown): Promise<{ status: 'approved', openUntil: string }> {
  const db = await requireAdmin(event)
  const session = getRequestHeader(event, 'x-vault-session') ?? ''
  const code = typeof input === 'string' ? vaultCodeDigits(input) : ''
  if (code.length !== VAULT_CODE_LENGTH)
    throw createError({ statusCode: 400, message: 'Код — 6 цифр' })
  const { data, error } = await db.from('vault_unlocks').select('status, expires_at, attempts, code_hash').eq('id', id).eq('session_hash', vaultHash(session)).eq('admin_id', event.context.adminId).maybeSingle()
  fail(error)
  if (!data)
    throw createError({ statusCode: 404, message: 'Запрос не найден' })
  if (data.status === 'denied')
    throw createError({ statusCode: 410, message: 'Открытие отклонено в Telegram' })
  if (data.status !== 'pending' || !data.code_hash || Date.parse(data.expires_at) <= Date.now())
    throw createError({ statusCode: 410, message: 'Код устарел — попросите новый' })
  if (data.attempts >= VAULT_CODE_ATTEMPTS)
    throw createError({ statusCode: 410, message: 'Код сгорел: 5 неверных попыток — попросите новый' })

  const { data: took, error: takeError } = await db.from('vault_unlocks').update({ attempts: data.attempts + 1 }).eq('id', id).eq('status', 'pending').eq('attempts', data.attempts).select('id')
  fail(takeError)
  if (!took?.length)
    throw createError({ statusCode: 409, message: 'Попробуйте ещё раз' })

  const expected = new TextEncoder().encode(data.code_hash)
  const got = new TextEncoder().encode(codeHash(session, code))
  if (expected.length !== got.length || !timingSafeEqual(expected, got)) {
    const left = VAULT_CODE_ATTEMPTS - data.attempts - 1
    throw createError({
      statusCode: left > 0 ? 400 : 410,
      message: left > 0 ? `Неверный код. Осталось попыток: ${left}` : 'Код сгорел: 5 неверных попыток — попросите новый',
      data: { left },
    })
  }

  const now = new Date()
  const openUntil = new Date(now.getTime() + VAULT_OPEN_MS).toISOString()
  const { data: opened, error: openError } = await db.from('vault_unlocks')
    .update({ status: 'approved', decided_at: now.toISOString(), open_until: openUntil })
    .eq('id', id)
    .eq('status', 'pending')
    .select('id')
  fail(openError)
  if (!opened?.length)
    throw createError({ statusCode: 410, message: 'Код устарел — попросите новый' })
  return { status: 'approved', openUntil }
}

/** Запрос по ссылке «Это не я» из Telegram — без входа: ссылка и есть доказательство */
async function byLink(db: SupabaseClient, link: unknown) {
  if (typeof link !== 'string' || !/^[\w-]{40,}$/.test(link))
    throw createError({ statusCode: 410, message: 'Ссылка устарела или уже использована' })
  const { data, error } = await db.from('vault_unlocks').select('id, device, created_at, status, expires_at').eq('token_hash', vaultHash(link)).maybeSingle()
  fail(error)
  if (!data || data.status !== 'pending' || Date.parse(data.expires_at) <= Date.now())
    throw createError({ statusCode: 410, message: 'Ссылка устарела или уже использована' })
  return data
}

export async function linkInfo(link: unknown): Promise<{ device: string, createdAt: string }> {
  const r = await byLink(serviceSupabase(), link)
  return { device: r.device, createdAt: r.created_at }
}

/** «Это не я»: код гаснет. Открыть ссылкой нельзя — только кодом на сайте */
export async function denyLink(link: unknown): Promise<{ status: 'denied' }> {
  const db = serviceSupabase()
  const r = await byLink(db, link)
  const { data, error } = await db.from('vault_unlocks')
    .update({ status: 'denied', decided_at: new Date().toISOString() })
    .eq('id', r.id)
    .eq('status', 'pending')
    .select('id')
  fail(error)
  if (!data?.length)
    throw createError({ statusCode: 410, message: 'Ссылка устарела или уже использована' })
  return { status: 'denied' }
}

/** Закрыть раздел на этой вкладке */
export async function lockVault(event: H3Event): Promise<void> {
  const { db, unlockId } = await requireVault(event)
  const { error } = await db.from('vault_unlocks').update({ status: 'closed', open_until: new Date().toISOString() }).eq('id', unlockId)
  fail(error)
}
