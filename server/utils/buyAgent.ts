import type { SupabaseClient } from '@supabase/supabase-js'
import type { BuyCandidate, BuyFacts, BuyText } from '~/utils/buyTeam'
import { agentDayStart } from '~/utils/aiAgentDrafts'
import { aiRequestUsd } from '~/utils/aiCost'
import { savedOfferTexts } from '~/utils/aiWriter'
import { BUY_BUDGET_USD, BUY_TASKS, buyFailures, COLLECT_EVERY_MS, DESCRIBE_FAILS_PER_DAY, DESCRIBE_PER_DAY, describeCandidates, isSince } from '~/utils/buyTeam'
import { GUESS_DUE_FILTER } from '~/utils/offerGuess'
import { QUERIES_DUE_FILTER } from '~/utils/offerQueries'
import { stockMatchesFor } from '~/utils/offerStock'
import { SERP_FAILS_PER_DAY, SERP_PER_DAY, serpDue } from '~/utils/serpCheck'
import { agentSpent, logEntry } from './aiKnowledgeCleanup'
import { aiLeased, aiLeaseHeld, aiLeaseRows, BUY_ASSESS_LEASE, BUY_COLLECT_LEASE, BUY_DESCRIBE_LEASE, BUY_LEASE_KEYS, BUY_SERP_LEASE } from './aiLease'
import { aiTaskModel } from './aiProviders'
import { writeOfferProduct } from './contentWriter'
import { serpCheckedAt, serpCheckPhrase } from './serpCheck'
import { fillOfferGuesses } from './supplierGuess'
import { collectSupplierOffers, loadStockContext } from './supplierOffers'
import { fillOfferQueries } from './supplierQueries'
import { offerItemsReader, visionModel } from './supplierVision'
import { recordTelegramFlood, writerBudget } from './usageMeters'

/*
 * Роботы «Умного закупа» (11.12.2026): Читатель собирает и читает посты
 * каналов, Оценщик подбирает новинкам запросы и раз в день спрашивает
 * DataForSEO, Описатель пишет тексты новинкам с высоким спросом. Их будит
 * Главный — обход в макете админки, как у «Прокачать ИИ». Логика решений —
 * utils/buyTeam.ts; здесь — база, аренды и журнал.
 *
 * Деньги модели — в журнал агента (ai_agent_log, задачи buy_*) и в свой
 * бюджет $10 в месяц; общий бюджет ИИ («батарейки») останавливает и их.
 * Кнопки страниц («Собрать новые», «Прочитать», «Узнать спрос») бюджетом
 * закупа не ограничены — как и до роботов.
 */

/** Товары поставщиков живут 30 дней — как OFFER_DAYS в supplierOffers.ts */
const OFFER_DAYS = 30
/** Сколько кандидатов Описателя сверять с текстами и нашим складом за раз */
const DESCRIBE_LOOK = 60

function fail(error: { message: string }): never {
  throw createError({ statusCode: 500, message: error.message })
}

const notInstalled = (e: { code?: string } | null) => ['42P01', '42703', 'PGRST202', 'PGRST205', '42883'].includes(e?.code ?? '')
const sinceIso = (now: Date) => new Date(now.getTime() - OFFER_DAYS * 86_400_000).toISOString()

type Spent = { model: string, input: number, output: number } | undefined

/** Цена прохода по токенам, $; модель без цены — 0 (журнал покажет токены) */
function spentUsd(...spent: Spent[]): { cost: number, input: number, output: number, model: string | null } {
  let cost = 0
  let input = 0
  let output = 0
  let model: string | null = null
  for (const s of spent) {
    if (!s)
      continue
    model ??= s.model
    input += s.input
    output += s.output
    cost += aiRequestUsd(s.model, { input: s.input, output: s.output, cacheWrite: 0, cacheRead: 0 }) ?? 0
  }
  return { cost, input, output, model }
}

/** Бюджет закупа и общий бюджет ИИ */
async function buyMoney(db: SupabaseClient, now: Date): Promise<BuyFacts['money']> {
  const [spentUsd, global] = await Promise.all([agentSpent(db, now, 'buy'), writerBudget(db, '', now)])
  const globalOut = global?.budgetUsd != null && global.spentUsd != null && global.spentUsd >= global.budgetUsd
  return { spentUsd, budgetUsd: BUY_BUDGET_USD, globalOut }
}
const moneyOut = (m: BuyFacts['money']) => m.spentUsd >= m.budgetUsd || m.globalOut

/** Остались ли деньги закупа — для текста на группу вариантов из формы (14.12.2026) */
export async function buyMoneyLeft(db: SupabaseClient, now = new Date()): Promise<boolean> {
  return !moneyOut(await buyMoney(db, now))
}

/** Записи закупа в журнале агента за сегодня (Алматы) */
async function todayLog(db: SupabaseClient, now: Date) {
  const { data, error } = await db.from('ai_agent_log').select('task, status, details').like('task', 'buy_%').gte('at', agentDayStart(now))
  if (error)
    fail(error)
  return (data ?? []) as { task: string, status: string, details: { offer_id?: unknown, item?: unknown } | null }[]
}

/** `id:номер` товаров, на которых Описатель сегодня сбоил: второй раз за день за них не платим */
function failedItems(log: Awaited<ReturnType<typeof todayLog>>): Set<string> {
  return new Set(log
    .filter(l => l.task === BUY_TASKS.describe && l.status === 'failed' && typeof l.details?.offer_id === 'string')
    .map(l => `${l.details!.offer_id}:${Number(l.details!.item ?? 0)}`))
}

const isDue = (collectedAt: string | null, now: Date) => !collectedAt || Date.parse(collectedAt) < now.getTime() - COLLECT_EVERY_MS

/**
 * Каналы, чей сбор сбоил за последние 6 ч, — с причиной последнего сбоя.
 * Повтор — не раньше, чем через 6 ч, как после удачного сбора: иначе канал,
 * который не читается (закрытый без аккаунта, Telegram не отвечает),
 * дёргался бы при каждом открытии админки — с записью в журнал и риском
 * ограничения от Telegram
 */
async function failedChannels(db: SupabaseClient, now: Date): Promise<Map<string, string | null>> {
  const { data, error } = await db.from('ai_agent_log').select('details').eq('task', BUY_TASKS.collect).eq('status', 'failed').gte('at', new Date(now.getTime() - COLLECT_EVERY_MS).toISOString()).order('id', { ascending: false })
  if (error)
    fail(error)
  const out = new Map<string, string | null>()
  for (const { details: d } of (data ?? []) as { details: { channel_id?: unknown, error?: unknown } | null }[]) {
    if (typeof d?.channel_id === 'string' && !out.has(d.channel_id))
      out.set(d.channel_id, typeof d.error === 'string' ? d.error : null)
  }
  return out
}

/**
 * Очередь Описателя: товары новых постов с высоким спросом — без текста, не
 * лежащие у нас (артикул совпал с нашим товаром — это «Дозаказать», а не новинка)
 * и без сбоя сегодня. volumes — ответы DataForSEO (supplier_offer_demand)
 */
async function describeQueue(db: SupabaseClient, now: Date, volumes: Record<string, number | null>, failed: Set<string>): Promise<BuyCandidate[]> {
  const { data, error } = await db.from('supplier_offers')
    .select('id, search_queries')
    .eq('status', 'new')
    .gte('posted_at', sinceIso(now))
    .not('search_queries', 'is', null)
  if (error)
    fail(error)
  const top = describeCandidates(data ?? [], volumes, failed)
  if (!top.length)
    return []
  const look = top.slice(0, DESCRIBE_LOOK)
  const [rows, stock, items] = await Promise.all([
    db.from('supplier_offers').select('id, read_items, written_texts').in('id', [...new Set(look.map(c => c.offerId))]),
    loadStockContext(db),
    offerItemsReader(),
  ])
  if (rows.error)
    fail(rows.error)
  const byId = new Map(((rows.data ?? []) as { id: string, read_items: unknown, written_texts: unknown }[]).map(r => [r.id, r]))
  return look.filter((c) => {
    const row = byId.get(c.offerId)
    if (!row || savedOfferTexts(row.written_texts)[String(c.item)])
      return false
    const it = items(row.read_items)?.[c.item]
    if (!it?.name)
      return false
    return !stock || !stockMatchesFor(it.article, stock, null).length
  })
}

/** Ответы DataForSEO по фразам новинок; миграции точного спроса нет — null */
async function offerDemand(db: SupabaseClient) {
  const { data, error } = await db.rpc('supplier_offer_demand')
  if (error) {
    if (notInstalled(error))
      return null
    fail(error)
  }
  return data as { volumes?: Record<string, number | null>, guess_volumes?: Record<string, number | null>, unchecked: number, pending: boolean }
}

/**
 * Очередь выдачи Google: запросы разбора ИИ (вид товара) постов за 30 дней,
 * которые ищут от 100 раз в месяц и выдачу которых за 30 дней не смотрели;
 * сначала ходовые (utils/serpCheck.ts). Миграции выдачи нет — null.
 */
async function serpQueue(db: SupabaseClient, now: Date, guessVolumes: Record<string, number | null>) {
  const checked = await serpCheckedAt(db, now)
  return checked && serpDue(Object.keys(guessVolumes), guessVolumes, checked, now)
}

async function dueCount(db: SupabaseClient, now: Date, filter: string): Promise<number | null> {
  const { count, error } = await db.from('supplier_offers')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'new')
    .gte('posted_at', sinceIso(now))
    .not('read_items->0', 'is', null)
    .or(filter)
  if (error) {
    if (notInstalled(error))
      return null
    fail(error)
  }
  return count ?? 0
}

/**
 * Сводка для обхода: у кого из троих есть работа. Читается при открытии
 * админки и после каждого шага, не в пульсе: очередь Описателя — сверка
 * новинок с ответами DataForSEO и нашим складом.
 */
export async function buyFacts(db: SupabaseClient, now = new Date()): Promise<BuyFacts> {
  const [channels, queries, guess, demand, lastRun, demandKey, aiKeys, readModel, writeModel, money, leases, log, broken] = await Promise.all([
    db.from('supplier_channels').select('id, collected_at'),
    dueCount(db, now, QUERIES_DUE_FILTER),
    dueCount(db, now, GUESS_DUE_FILTER),
    offerDemand(db),
    db.from('market_demand_runs').select('requested_at').eq('kind', 'offers').order('requested_at', { ascending: false }).limit(1),
    db.rpc('market_demand_credentials_status'),
    db.rpc('ai_keys_status'),
    visionModel(db),
    aiTaskModel(db, 'content_writer_model'),
    buyMoney(db, now),
    aiLeaseRows(db, BUY_LEASE_KEYS),
    todayLog(db, now),
    failedChannels(db, now),
  ])
  if (channels.error && !notInstalled(channels.error))
    fail(channels.error)
  const keyed = new Set(aiKeys.error ? [] : ((aiKeys.data ?? []) as { provider: string }[]).map(k => k.provider))
  const providerOf = (spec: string) => spec.slice(0, spec.indexOf('/'))
  const held = (key: string) => {
    const lease = [BUY_COLLECT_LEASE, BUY_ASSESS_LEASE, BUY_SERP_LEASE, BUY_DESCRIBE_LEASE].find(l => l.key === key)!
    return aiLeaseHeld(leases.find(r => r.key === key), lease, now)
  }
  const chRows = channels.error ? null : (channels.data ?? []) as { id: string, collected_at: string | null }[]
  const failing = chRows?.filter(c => isDue(c.collected_at, now) && broken.has(c.id)) ?? []
  const last = chRows?.map(c => c.collected_at).filter((v): v is string => !!v).sort().at(-1) ?? null
  const runAt = lastRun.error ? null : (lastRun.data?.[0] as { requested_at: string } | undefined)?.requested_at ?? null
  const failed = failedItems(log)
  const describedToday = log.filter(l => l.task === BUY_TASKS.describe && l.status === 'done').length
  const describeFails = log.filter(l => l.task === BUY_TASKS.describe && l.status === 'failed').length
  const [queue, texts, serpDueList] = await Promise.all([
    demand ? describeQueue(db, now, demand.volumes ?? {}, failed) : null,
    buyTexts(db, now),
    demand ? serpQueue(db, now, demand.guess_volumes ?? {}) : null,
  ])
  const demandKeyed = !demandKey.error && ((demandKey.data ?? []) as unknown[]).length > 0
  return {
    channels: chRows
      ? {
          total: chRows.length,
          due: chRows.filter(c => isDue(c.collected_at, now) && !broken.has(c.id)).length,
          failing: failing.length,
          failNote: failing.map(c => broken.get(c.id)).find(Boolean) ?? null,
          lastAt: last,
        }
      : null,
    assess: queries == null ? null : { queries, guess },
    demand: demand
      ? {
          key: demandKeyed,
          unchecked: demand.unchecked,
          pending: demand.pending,
          today: isSince(runAt, agentDayStart(now)),
          lastAt: runAt,
        }
      : null,
    serp: serpDueList
      ? {
          key: demandKeyed,
          due: serpDueList.length,
          today: log.filter(l => l.task === BUY_TASKS.serp && l.status === 'done').length,
          perDay: SERP_PER_DAY,
          failing: log.filter(l => l.task === BUY_TASKS.serp && l.status === 'failed').length >= SERP_FAILS_PER_DAY,
        }
      : null,
    describe: queue
      ? { candidates: queue.length, today: describedToday, perDay: DESCRIBE_PER_DAY, failing: describeFails >= DESCRIBE_FAILS_PER_DAY, pending: texts.filter(x => x.status === 'new').length }
      : null,
    key: { read: keyed.has(providerOf(readModel)), write: providerOf(writeModel) === 'anthropic' && keyed.has('anthropic') },
    money,
    busy: { collecting: held(BUY_COLLECT_LEASE.key), assessing: held(BUY_ASSESS_LEASE.key), checking: held(BUY_SERP_LEASE.key), describing: held(BUY_DESCRIBE_LEASE.key) },
    failed: buyFailures(log),
  }
}

function message(e: unknown): string {
  const err = e as { data?: { message?: string }, statusMessage?: string, message?: string } | null
  return err?.data?.message || err?.statusMessage || err?.message || 'не вышло'
}

export type BuyOff = 'busy' | 'money' | 'none' | 'today' | 'limit' | 'failing'

export interface BuyCollectRun { off?: BuyOff, channel?: string, added?: number, read?: number, failed?: number, noKey?: boolean, more?: boolean, error?: string }

/** Читатель: самый давний канал, которому пора, — одна порция (до 30 постов) и их чтение */
export async function buyCollect(db: SupabaseClient, adminId: string | null, now = new Date()): Promise<BuyCollectRun> {
  if (moneyOut(await buyMoney(db, now)))
    return { off: 'money' }
  const r = await aiLeased(db, BUY_COLLECT_LEASE, async (): Promise<BuyCollectRun> => {
    const [{ data, error }, broken] = await Promise.all([db.from('supplier_channels').select('id, title, collected_at'), failedChannels(db, now)])
    if (error)
      fail(error)
    const due = ((data ?? []) as { id: string, title: string, collected_at: string | null }[])
      .filter(c => isDue(c.collected_at, now) && !broken.has(c.id))
      .sort((a, b) => (a.collected_at ?? '').localeCompare(b.collected_at ?? ''))
    const ch = due[0]
    if (!ch)
      return { off: 'none' }
    try {
      const res = await collectSupplierOffers(db, ch.id)
      const s = spentUsd(res.read.spent)
      const noKey = res.read.off === 'key'
      await logEntry(db, {
        task: BUY_TASKS.collect,
        status: 'done',
        summary: `«${ch.title}»: новых постов ${res.added}, прочитано ${res.read.done}${res.read.failed ? `, не прочлось ${res.read.failed}` : ''}${noKey ? ' — нет ключа модели' : ''}`,
        details: { channel_id: ch.id, added: res.added, read: res.read.done, failed: res.read.failed, more: res.more },
        model: s.model,
        input: s.input,
        output: s.output,
        cost: s.cost,
        adminId,
      })
      return { channel: ch.title, added: res.added, read: res.read.done, failed: res.read.failed, noKey, more: res.more || due.length > 1 }
    }
    catch (e) {
      // Telegram попросил подождать — время для «батарейки» сбора, как у кнопки
      const flood = (e as { data?: { telegram?: unknown, seconds?: unknown } }).data
      if (typeof flood?.telegram === 'string' && /FLOOD/.test(flood.telegram) && typeof flood.seconds === 'number')
        await recordTelegramFlood(db, flood.seconds, ch.title)
      await logEntry(db, { task: BUY_TASKS.collect, status: 'failed', summary: `«${ch.title}»: ${message(e)}`, details: { channel_id: ch.id, error: message(e) }, adminId })
      // Сбой робота — ответом, а не 500: он в журнале и в плане; канал ждёт 6 ч (failedChannels)
      return { channel: ch.title, error: message(e) }
    }
  })
  return r === 'busy' ? { off: 'busy' } : r
}

export interface BuyAssessRun { off?: BuyOff | 'key', queries?: number, guess?: number, more?: boolean, error?: string | null }

/** Оценщик: запросы покупателя и разбор ИИ для новых прочитанных товаров — по проходу каждого */
export async function buyAssess(db: SupabaseClient, adminId: string | null, now = new Date()): Promise<BuyAssessRun> {
  if (moneyOut(await buyMoney(db, now)))
    return { off: 'money' }
  const r = await aiLeased(db, BUY_ASSESS_LEASE, async (): Promise<BuyAssessRun> => {
    const q = await fillOfferQueries(db)
    const g = await fillOfferGuesses(db)
    if (q.off === 'key' || g.off === 'key') {
      await logEntry(db, { task: BUY_TASKS.assess, status: 'skipped', summary: 'Нет ключа модели — запросы не подобраны', adminId })
      return { off: 'key' }
    }
    if (!q.done && !g.done && !q.error && !g.error)
      return { off: 'none' }
    const s = spentUsd(q.spent, g.spent)
    const error = q.error ?? g.error
    await logEntry(db, {
      task: BUY_TASKS.assess,
      status: error && !q.done && !g.done ? 'failed' : 'done',
      summary: `Запросы — ${q.done}, разбор — ${g.done}${error ? `; ${error}` : ''}`,
      details: { queries: q.done, guess: g.done, left: Math.max(q.left, g.left) },
      model: s.model,
      input: s.input,
      output: s.output,
      cost: s.cost,
      adminId,
    })
    return { queries: q.done, guess: g.done, more: q.more || g.more, error }
  })
  return r === 'busy' ? { off: 'busy' } : r
}

export interface BuyDemandRun { off?: BuyOff, phrases?: number, collected?: number, pending?: number, error?: string }

/**
 * Оценщик и DataForSEO: идёт проверка — забрать пришедшие ответы; нет — раз
 * в день отправить непроверенные фразы (владелец, 11.12.2026). Деньги —
 * с баланса DataForSEO ($0,09 до 1 000 фраз), не из бюджета модели. «Уже
 * идёт», «не больше 5 в сутки» и «нет ключа» сторожит сама база.
 */
export async function buyDemand(db: SupabaseClient, adminId: string | null, now = new Date()): Promise<BuyDemandRun> {
  const pending = await db.from('market_demand_runs').select('id', { count: 'exact', head: true }).eq('status', 'pending')
  if (pending.error)
    fail(pending.error)
  if (pending.count) {
    const { data, error } = await db.rpc('market_demand_collect')
    if (error)
      fail(error)
    const left = await db.from('market_demand_runs').select('id', { count: 'exact', head: true }).eq('status', 'pending')
    return { collected: Number(data ?? 0), pending: left.count ?? 0 }
  }
  const today = await db.from('market_demand_runs').select('id').eq('kind', 'offers').gte('requested_at', agentDayStart(now)).limit(1)
  if (today.error)
    fail(today.error)
  if (today.data?.length)
    return { off: 'today' }
  const { data, error } = await db.rpc('market_demand_request_offers', { p_admin: adminId })
  if (error) {
    // Отказ базы («проверять нечего», «нет ключа», «уже идёт») — не сбой робота
    const refused = error.code === 'P0001'
    await logEntry(db, { task: BUY_TASKS.demand, status: refused ? 'skipped' : 'failed', summary: error.message, adminId })
    if (refused)
      return { off: 'none', error: error.message }
    fail(error)
  }
  const run = data as { run: number, phrases: number }
  await logEntry(db, { task: BUY_TASKS.demand, status: 'done', summary: `Отправил в Google ${run.phrases} фраз`, details: { run: run.run, phrases: run.phrases }, adminId })
  return { phrases: run.phrases, pending: 1 }
}

export interface BuySerpRun { off?: BuyOff, phrase?: string, volume?: number, total?: number, shops?: number, more?: boolean, error?: string }

/**
 * Оценщик смотрит выдачу Google (13.12.2026): самая ходовая фраза разбора ИИ
 * без свежей выдачи — одна за вызов (живой запрос DataForSEO, 3–10 с), до 10
 * в день. Деньги — с баланса DataForSEO ($0,002 за выдачу), не из бюджета
 * модели: цена — в журнале, в details.
 */
export async function buySerp(db: SupabaseClient, adminId: string | null, now = new Date()): Promise<BuySerpRun> {
  const log = await todayLog(db, now)
  const done = log.filter(l => l.task === BUY_TASKS.serp && l.status === 'done').length
  if (done >= SERP_PER_DAY)
    return { off: 'limit' }
  if (log.filter(l => l.task === BUY_TASKS.serp && l.status === 'failed').length >= SERP_FAILS_PER_DAY)
    return { off: 'failing' }
  const r = await aiLeased(db, BUY_SERP_LEASE, async (): Promise<BuySerpRun> => {
    const demand = await offerDemand(db)
    const queue = demand ? await serpQueue(db, now, demand.guess_volumes ?? {}) : null
    const c = queue?.[0]
    if (!c)
      return { off: 'none' }
    try {
      const check = await serpCheckPhrase(db, c.phrase, adminId, now)
      await logEntry(db, {
        task: BUY_TASKS.serp,
        status: 'done',
        summary: `«${c.phrase}»: в Google из ${check.total} — магазинов ${check.shops}`,
        details: { phrase: c.phrase, volume: c.volume, total: check.total, shops: check.shops, dataforseo_usd: check.cost },
        adminId,
      })
      return { phrase: c.phrase, volume: c.volume, total: check.total, shops: check.shops, more: queue.length > 1 && done + 1 < SERP_PER_DAY }
    }
    catch (e) {
      await logEntry(db, { task: BUY_TASKS.serp, status: 'failed', summary: message(e), details: { phrase: c.phrase }, adminId })
      return { error: message(e) }
    }
  })
  return r === 'busy' ? { off: 'busy' } : r
}

export interface BuyDescribeRun { off?: BuyOff, name?: string, offerId?: string, item?: number, volume?: number, more?: boolean, error?: string }

/** Описатель: текст для сайта самой ходовой новинке без текста — черновиком, на сайт только через «На сайт» */
export async function buyDescribe(db: SupabaseClient, adminId: string | null, now = new Date()): Promise<BuyDescribeRun> {
  if (moneyOut(await buyMoney(db, now)))
    return { off: 'money' }
  const log = await todayLog(db, now)
  const done = log.filter(l => l.task === BUY_TASKS.describe && l.status === 'done').length
  if (done >= DESCRIBE_PER_DAY)
    return { off: 'limit' }
  if (log.filter(l => l.task === BUY_TASKS.describe && l.status === 'failed').length >= DESCRIBE_FAILS_PER_DAY)
    return { off: 'failing' }
  const r = await aiLeased(db, BUY_DESCRIBE_LEASE, async (): Promise<BuyDescribeRun> => {
    const demand = await offerDemand(db)
    const queue = demand ? await describeQueue(db, now, demand.volumes ?? {}, failedItems(log)) : []
    const c = queue[0]
    if (!c)
      return { off: 'none' }
    try {
      const w = await writeOfferProduct(db, c.offerId, c.item)
      const u = w.usage ?? { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 }
      const cost = aiRequestUsd(w.model, u) ?? 0
      await logEntry(db, {
        task: BUY_TASKS.describe,
        status: 'done',
        summary: `«${w.name}» — ${c.volume} поисков в месяц по «${c.phrase}»`,
        details: { offer_id: c.offerId, item: c.item, name: w.name, phrase: c.phrase, volume: c.volume },
        model: w.model,
        input: u.input + u.cacheWrite + u.cacheRead,
        output: u.output,
        cost,
        adminId,
      })
      return { name: w.name, offerId: c.offerId, item: c.item, volume: c.volume, more: queue.length > 1 && done + 1 < DESCRIBE_PER_DAY }
    }
    catch (e) {
      await logEntry(db, { task: BUY_TASKS.describe, status: 'failed', summary: message(e), details: { offer_id: c.offerId, item: c.item }, adminId })
      return { error: message(e) }
    }
  })
  return r === 'busy' ? { off: 'busy' } : r
}

/**
 * Тексты Описателя за 30 дней — для «На одобрение»: что написано, по какой
 * фразе и сколько её ищут; status — что с постом (new — ждёт владельца).
 * Текст живёт у товара поставщика (written_texts): «На сайт» берёт его, не
 * прося модель снова.
 */
export async function buyTexts(db: SupabaseClient, now = new Date()): Promise<BuyText[]> {
  const { data, error } = await db.from('ai_agent_log').select('details').eq('task', BUY_TASKS.describe).eq('status', 'done').gte('at', sinceIso(now)).order('id', { ascending: false }).limit(300)
  if (error)
    fail(error)
  const seen = new Set<string>()
  const wanted: { offerId: string, item: number, phrase: string | null, volume: number | null }[] = []
  for (const { details: d } of (data ?? []) as { details: { offer_id?: unknown, item?: unknown, phrase?: unknown, volume?: unknown } | null }[]) {
    if (typeof d?.offer_id !== 'string')
      continue
    const item = Number(d.item ?? 0)
    if (seen.has(`${d.offer_id}:${item}`))
      continue
    seen.add(`${d.offer_id}:${item}`)
    wanted.push({ offerId: d.offer_id, item, phrase: typeof d.phrase === 'string' ? d.phrase : null, volume: typeof d.volume === 'number' ? d.volume : null })
  }
  if (!wanted.length)
    return []
  const rows = await db.from('supplier_offers').select('id, status, photo_url, post_url, written_texts').in('id', [...new Set(wanted.map(w => w.offerId))])
  if (rows.error)
    fail(rows.error)
  const byId = new Map(((rows.data ?? []) as { id: string, status: BuyText['status'], photo_url: string | null, post_url: string, written_texts: unknown }[]).map(r => [r.id, r]))
  return wanted.flatMap((w) => {
    const row = byId.get(w.offerId)
    const text = row && savedOfferTexts(row.written_texts)[String(w.item)]
    if (!row || !text)
      return []
    const plain = text.description.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
    return [{
      offerId: w.offerId,
      item: w.item,
      name: text.name,
      excerpt: plain.length > 240 ? `${plain.slice(0, 239).trimEnd()}…` : plain,
      phrase: w.phrase,
      volume: w.volume,
      writtenAt: text.writtenAt,
      photoUrl: row.photo_url,
      postUrl: row.post_url,
      status: row.status,
    }]
  })
}
