import type { SupabaseClient } from '@supabase/supabase-js'
import type { H3Event } from 'h3'
import type { VaultUnlockStatus } from '~/utils/secretVault'
import { createHash, randomBytes } from 'node:crypto'
import { deviceLabel, VAULT_LINK_MS, VAULT_OPEN_MS } from '~/utils/secretVault'

/**
 * Раздел «Пароли» на сервере (22.12.2026; шифрование — в браузере,
 * utils/secretVault.ts). Сервер только сторожит дверь: раздел открывается
 * после «Да, это я» в Telegram (миграция 20261222120000) и на 15 минут — на
 * том устройстве, что просило. Токены хранятся хешами.
 *
 *   ссылка (t)    — в сообщении бота, одноразовая, 5 минут;
 *   сессия (s)    — у вкладки, что просила, в заголовке x-vault-session.
 */
const vaultHash = (s: string) => createHash('sha256').update(s).digest('hex')
const token = () => randomBytes(32).toString('base64url')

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

/** Попросить открыть: запись запроса и сообщение владельцу в Telegram */
export async function requestUnlock(event: H3Event): Promise<{ id: string, session: string, expiresAt: string }> {
  const db = await requireAdmin(event)
  const adminId = event.context.adminId as string
  // Не больше трёх запросов за 10 минут — чтобы кнопкой нельзя было засыпать Telegram
  const { count, error: countError } = await db.from('vault_unlocks').select('id', { count: 'exact', head: true }).eq('admin_id', adminId).gt('created_at', new Date(Date.now() - 10 * 60_000).toISOString())
  fail(countError)
  if ((count ?? 0) >= 3)
    throw createError({ statusCode: 429, message: 'Слишком много запросов — подождите 10 минут' })

  const link = token()
  const session = token()
  const expiresAt = new Date(Date.now() + VAULT_LINK_MS).toISOString()
  const device = deviceLabel(getRequestHeader(event, 'user-agent') ?? '')
  const { data, error } = await db.from('vault_unlocks')
    .insert({ admin_id: adminId, token_hash: vaultHash(link), session_hash: vaultHash(session), device, expires_at: expiresAt })
    .select('id')
    .single()
  fail(error)

  const { data: who } = await db.auth.admin.getUserById(adminId)
  const url = `${getRequestURL(event).origin}/confirm/vault?t=${link}`
  const { data: sent, error: sendError } = await db.rpc('vault_unlock_notify', { p_url: url, p_who: who?.user?.email ?? 'администратор', p_device: device })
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
  const { data, error } = await db.from('vault_unlocks').select('status, expires_at, open_until').eq('id', id).eq('session_hash', vaultHash(session)).eq('admin_id', event.context.adminId).maybeSingle()
  fail(error)
  if (!data)
    throw createError({ statusCode: 404, message: 'Запрос не найден' })
  const now = Date.now()
  if (data.status === 'pending' && Date.parse(data.expires_at) <= now)
    return { status: 'expired', openUntil: null }
  if (data.status === 'approved' && (!data.open_until || Date.parse(data.open_until) <= now))
    return { status: 'closed', openUntil: null }
  return { status: data.status as VaultUnlockStatus, openUntil: data.open_until }
}

/** Запрос по ссылке из Telegram — без входа: ссылка и есть доказательство */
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

export async function decideLink(link: unknown, approve: boolean): Promise<{ status: 'approved' | 'denied' }> {
  const db = serviceSupabase()
  const r = await byLink(db, link)
  const now = new Date()
  // Только из pending: две вкладки с одной ссылкой не откроют дважды
  const { data, error } = await db.from('vault_unlocks')
    .update(approve
      ? { status: 'approved', decided_at: now.toISOString(), open_until: new Date(now.getTime() + VAULT_OPEN_MS).toISOString() }
      : { status: 'denied', decided_at: now.toISOString() })
    .eq('id', r.id)
    .eq('status', 'pending')
    .select('id')
  fail(error)
  if (!data?.length)
    throw createError({ statusCode: 410, message: 'Ссылка устарела или уже использована' })
  return { status: approve ? 'approved' : 'denied' }
}

/** Закрыть раздел на этой вкладке */
export async function lockVault(event: H3Event): Promise<void> {
  const { db, unlockId } = await requireVault(event)
  const { error } = await db.from('vault_unlocks').update({ status: 'closed', open_until: new Date().toISOString() }).eq('id', unlockId)
  fail(error)
}
