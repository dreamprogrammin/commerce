import type { SupabaseClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'

/*
 * Аренда работы агента «Прокачать ИИ» — строка ai_settings. Занять — UPDATE
 * с условием «прежняя истекла» (атомарно на строке), отпустить — сдвинуть
 * срок в прошлое. Срок — дольше самой долгой работы: упавший процесс держит
 * аренду не дольше срока.
 *
 * Первой (6.12.2026) была аренда черновика: дашборд и «На одобрение» писали
 * разом. 8.12.2026 добавились налив и чистка. Две открытые вкладки «Прокачать
 * ИИ» или перезагрузка посреди налива наливали Search Console и Merchant
 * Center дважды и дважды звали модель чистить одни и те же запросы — деньги.
 */

export interface AiLease {
  /** Строка ai_settings; имя кончается на _lease — стражи убирают такие строки за собой */
  key: string
  ms: number
}

/**
 * Налив и чистка — дольше любого прохода: Search Console — до 5 запросов по
 * 10 с, Merchant — до 20 страниц по 15 с, чистка — до 3 вызовов модели по
 * 45 с с повтором.
 */
const WORK_MS = 6 * 60_000

export const AK_POUR_LEASE: AiLease = { key: 'ai_knowledge_pour_lease', ms: WORK_MS }
export const MC_POUR_LEASE: AiLease = { key: 'ai_merchant_pour_lease', ms: WORK_MS }
export const AK_CLEAN_LEASE: AiLease = { key: 'ai_knowledge_clean_lease', ms: WORK_MS }
const WORK_LEASES = [AK_POUR_LEASE, MC_POUR_LEASE, AK_CLEAN_LEASE]

/*
 * Роботы «Умного закупа» (11.12.2026): сбор канала — чтение до 2 мин и
 * Telegram; разбор — два прохода модели по 45 с; текст — Sonnet с фото.
 * Две вкладки админки не собирают и не пишут одно и то же дважды.
 */
export const BUY_COLLECT_LEASE: AiLease = { key: 'buy_collect_lease', ms: WORK_MS }
export const BUY_ASSESS_LEASE: AiLease = { key: 'buy_assess_lease', ms: WORK_MS }
export const BUY_DESCRIBE_LEASE: AiLease = { key: 'buy_describe_lease', ms: WORK_MS }
/** Оценщик смотрит выдачу Google (13.12.2026): две вкладки не платят за одну фразу дважды */
export const BUY_SERP_LEASE: AiLease = { key: 'buy_serp_lease', ms: WORK_MS }
export const BUY_LEASE_KEYS = [BUY_COLLECT_LEASE, BUY_ASSESS_LEASE, BUY_SERP_LEASE, BUY_DESCRIBE_LEASE].map(l => l.key)

const FREE = '1970-01-01T00:00:00Z'

/** Строка аренды; at — когда работу последний раз отпустили, у занятой его нет */
export interface AiLeaseRow {
  key: string
  value: { token?: string | null, at?: string } | null
  updated_at: string
}

function fail(error: { message: string }): never {
  throw createError({ statusCode: 500, message: error.message })
}

/** Занять; null — занята: работа идёт в другой вкладке или начата до перезагрузки */
export async function aiLeaseTake(db: SupabaseClient, lease: AiLease): Promise<string | null> {
  const { error: seed } = await db.from('ai_settings').upsert({ key: lease.key, value: { token: null }, updated_at: FREE }, { onConflict: 'key', ignoreDuplicates: true })
  if (seed)
    fail(seed)
  const token = randomUUID()
  const { data, error } = await db.from('ai_settings')
    .update({ value: { token }, updated_at: new Date().toISOString() })
    .eq('key', lease.key)
    .lt('updated_at', new Date(Date.now() - lease.ms).toISOString())
    .select('key')
  if (error)
    fail(error)
  return data?.length ? token : null
}

/** Отпустить. Время в строке — знак для других вкладок: знания обновились, пора перечитать */
export async function aiLeaseRelease(db: SupabaseClient, lease: AiLease, token: string) {
  const { error } = await db.from('ai_settings')
    .update({ value: { token: null, at: new Date().toISOString() }, updated_at: FREE })
    .eq('key', lease.key)
    .eq('value->>token', token)
  if (error)
    console.error(`[ai-agent] аренда ${lease.key} не отпущена:`, error.message)
}

/** Сделать работу под арендой; занята — busy, работа не начата */
export async function aiLeased<T>(db: SupabaseClient, lease: AiLease, work: () => Promise<T>): Promise<T | 'busy'> {
  const token = await aiLeaseTake(db, lease)
  if (!token)
    return 'busy'
  try {
    return await work()
  }
  finally {
    await aiLeaseRelease(db, lease, token)
  }
}

/** Занята ли сейчас */
export function aiLeaseHeld(row: AiLeaseRow | null | undefined, lease: AiLease, now: Date): boolean {
  return !!row?.value?.token && Date.parse(row.updated_at) > now.getTime() - lease.ms
}

/** Строки аренд; ключи — какие нужны. Нет строк — ни одну ещё не занимали */
export async function aiLeaseRows(db: SupabaseClient, keys: readonly string[]): Promise<AiLeaseRow[]> {
  const { data, error } = await db.from('ai_settings').select('key, value, updated_at').in('key', [...keys])
  if (error)
    fail(error)
  return (data ?? []) as AiLeaseRow[]
}

export const AK_WORK_KEYS = WORK_LEASES.map(l => l.key)

/**
 * Налив и чистка по арендам: идут ли сейчас (из любой вкладки) и когда
 * последний раз кончились. По doneAt страница видит, что её знания отстали.
 */
export function akWork(rows: readonly AiLeaseRow[], now: Date): { pouring: boolean, cleaning: boolean, doneAt: string | null } {
  const row = (lease: AiLease) => rows.find(r => r.key === lease.key)
  const done = rows.filter(r => AK_WORK_KEYS.includes(r.key)).map(r => r.value?.at).filter((at): at is string => typeof at === 'string').sort()
  return {
    pouring: aiLeaseHeld(row(AK_POUR_LEASE), AK_POUR_LEASE, now) || aiLeaseHeld(row(MC_POUR_LEASE), MC_POUR_LEASE, now),
    cleaning: aiLeaseHeld(row(AK_CLEAN_LEASE), AK_CLEAN_LEASE, now),
    doneAt: done.at(-1) ?? null,
  }
}
