import type { SupabaseClient } from '@supabase/supabase-js'
import type { CouncilConclusion, CouncilLogRow, CouncilMeeting, CouncilMessage, CouncilPage, CouncilRaw, CouncilStatus } from '~/utils/council'
import { COUNCIL_BUDGET_USD, councilIsLive, councilPeriod, councilReports } from '~/utils/council'

/**
 * «Совет» агентов, шаг 1 (18.12.2026): сбор докладов и протокол. Цифры —
 * из таблиц самих агентов за период, без ИИ; текст и факты — utils/council.ts.
 * Таблицы — миграция 20261218120000_ai_council.
 */

const OPEN: CouncilStatus[] = ['gathered', 'running', 'paused']

export function councilNotInstalled(error: { code?: string, message?: string } | null | undefined): boolean {
  return siteHealthNotInstalled(error)
}

function fail(error: { message: string }): never {
  throw createError({ statusCode: 500, message: error.message })
}

function toMeeting(r: any): CouncilMeeting {
  return {
    id: Number(r.id),
    status: r.status,
    periodFrom: r.period_from,
    periodTo: r.period_to,
    gatheredAt: r.gathered_at,
    startedAt: r.started_at,
    finishedAt: r.finished_at,
    summary: r.summary,
    costUsd: Number(r.cost_usd),
    // До миграции шага 2 колонок нет — совет как только что собранный
    round: Number(r.round ?? 0),
    turns: Number(r.turns ?? 0),
    queue: Array.isArray(r.queue) ? r.queue : [],
    concluding: r.concluding === true,
    lastTurnAt: r.last_turn_at ?? null,
    approvedAt: r.approved_at ?? null,
  }
}

function toMessage(r: any): CouncilMessage {
  return {
    id: Number(r.id),
    at: r.at,
    speaker: r.speaker,
    kind: r.kind,
    body: r.body,
    facts: Array.isArray(r.facts) ? r.facts : [],
    addressee: r.addressee ?? null,
    refs: Array.isArray(r.refs) ? r.refs : [],
  }
}

export function toConclusion(r: any): CouncilConclusion {
  return {
    id: Number(r.id),
    meetingId: Number(r.meeting_id),
    createdAt: r.created_at,
    kind: r.kind,
    text: r.text,
    title: r.title ?? null,
    why: r.why,
    refs: Array.isArray(r.refs) ? r.refs : [],
    status: r.status,
    decidedAt: r.decided_at ?? null,
  }
}

/** Миграция плана применена: у совета есть approved_at */
export const councilPlanReady = (row: object | null | undefined): boolean => !!row && 'approved_at' in row

/** День по Алматы, YYYY-MM-DD */
const almatyDay = (d: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Almaty' }).format(d)

/** Сырые цифры агентов за период */
export async function councilRaw(db: SupabaseClient, from: string, to: string): Promise<CouncilRaw> {
  const [log, refreshes, demand, results, pending, created, offers, offersRead, waiting, checks, products, words, orders, serverCarts, guestCarts, unanswered, wishes] = await Promise.all([
    db.from('ai_agent_log').select('task, status, summary, at').gte('at', from).lt('at', to).order('id').limit(2000),
    db.from('ai_knowledge_refreshes').select('id, phrases, new_phrases').gte('created_at', from).lt('created_at', to).order('id'),
    db.rpc('market_demand_summary'),
    db.from('ai_agent_drafts').select('result_verdict').gte('result_at', from).lt('result_at', to).limit(1000),
    db.from('ai_agent_drafts').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    db.from('ai_agent_drafts').select('id', { count: 'exact', head: true }).gte('created_at', from).lt('created_at', to),
    db.from('supplier_offers').select('channel_id, read_error').gte('created_at', from).lt('created_at', to).limit(5000),
    db.from('supplier_offers').select('id', { count: 'exact', head: true }).gte('read_at', from).lt('read_at', to).is('read_error', null),
    db.from('supplier_offers').select('id', { count: 'exact', head: true }).eq('status', 'new'),
    db.from('market_phrase_checks').select('phrase').gte('checked_at', from).lt('checked_at', to).order('checked_at', { ascending: false }).limit(200),
    db.from('products').select('id', { count: 'exact', head: true }).gte('created_at', from).lt('created_at', to),
    db.from('ai_buyer_words').select('phrase', { count: 'exact', head: true }).gte('first_seen', from).lt('first_seen', to),
    db.from('orders').select('status, final_amount').gte('created_at', from).lt('created_at', to).limit(5000),
    db.from('server_carts').select('items, total_amount').gte('updated_at', from).lt('updated_at', to).limit(5000),
    db.from('guest_carts').select('items, total_amount').gte('updated_at', from).lt('updated_at', to).limit(5000),
    db.from('product_questions').select('id', { count: 'exact', head: true }).is('answer_text', null).eq('is_auto_generated', false),
    loadWishlist(db, { from, to }),
  ])
  for (const r of [log, refreshes, results, pending, created, offers, offersRead, waiting, products, orders, serverCarts, guestCarts, unanswered]) {
    if (r.error)
      fail(r.error)
  }

  // Главный: запросы последнего налива за период, по показам
  const refreshRows = (refreshes.data ?? []) as { id: number, phrases: number, new_phrases: number }[]
  const lastRefresh = refreshRows.at(-1)
  let top: CouncilRaw['main']['top'] = []
  if (lastRefresh) {
    const t = await db.from('ai_knowledge_phrases').select('phrase, impressions, clicks, position').eq('refresh_id', lastRefresh.id).order('impressions', { ascending: false }).limit(5)
    if (t.error)
      fail(t.error)
    top = (t.data ?? []).map(r => ({ phrase: r.phrase, impressions: Number(r.impressions), clicks: Number(r.clicks), position: r.position == null ? null : Number(r.position) }))
  }

  // Счётчик спроса: сводка тем; нет функции — цифр спроса нет
  let counter: CouncilRaw['counter'] = null
  if (!demand.error) {
    const topics = ((demand.data ?? []) as any[]).filter(t => t.is_active && Number(t.volume_avg3) >= 50)
    const by = (f: (t: any) => boolean, sort: (a: any, b: any) => number) => topics.filter(f).sort(sort).slice(0, 3)
    counter = {
      growing: by(t => t.trend_pct != null && t.trend_pct >= 20, (a, b) => b.trend_pct - a.trend_pct).map(t => ({ name: t.name, volume: Number(t.volume_last), trend: Number(t.trend_pct) })),
      falling: by(t => t.trend_pct != null && t.trend_pct <= -20, (a, b) => a.trend_pct - b.trend_pct).map(t => ({ name: t.name, volume: Number(t.volume_last), trend: Number(t.trend_pct) })),
      seasonSoon: topics.filter(t => t.season_soon).slice(0, 5).map(t => t.name),
      missing: by(t => Number(t.our_in_stock) === 0 && Number(t.volume_last) >= 500, (a, b) => b.volume_last - a.volume_last).map(t => ({ name: t.name, volume: Number(t.volume_last) })),
    }
  }
  else if (!councilNotInstalled(demand.error)) {
    fail(demand.error)
  }

  const verdicts: CouncilRaw['checker']['results'] = {}
  for (const r of (results.data ?? []) as { result_verdict: string | null }[]) {
    const v = r.result_verdict as keyof typeof verdicts | null
    if (v)
      verdicts[v] = (verdicts[v] ?? 0) + 1
  }

  const offerRows = (offers.data ?? []) as { channel_id: string, read_error: string | null }[]

  // Выдача Google: в таблице только последняя проверка фразы — повтор за период один раз
  let checkRows: { phrase: string }[] = []
  if (!checks.error)
    checkRows = (checks.data ?? []) as { phrase: string }[]
  else if (!councilNotInstalled(checks.error))
    fail(checks.error)

  let wordsCount = 0
  if (!words.error)
    wordsCount = words.count ?? 0
  else if (!councilNotInstalled(words.error))
    fail(words.error)

  // Продавец: без имён и телефонов — только числа и названия товаров
  const orderRows = (orders.data ?? []) as { status: string, final_amount: number | string | null }[]
  const live = orderRows.filter(o => o.status !== 'cancelled')
  const carts = [...(serverCarts.data ?? []), ...(guestCarts.data ?? [])] as { items: { product_id?: string, quantity?: number }[] | null, total_amount: number | string | null }[]
  const filled = carts.filter(c => Array.isArray(c.items) && c.items.length)
  const qty = new Map<string, number>()
  for (const c of filled) {
    for (const it of c.items!) {
      if (it.product_id)
        qty.set(it.product_id, (qty.get(it.product_id) ?? 0) + Math.max(1, Number(it.quantity) || 1))
    }
  }
  const topIds = [...qty.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3)
  const topWishes = [...wishCounts(wishes.rows).entries()].sort((a, b) => b[1] - a[1]).slice(0, 3)
  let cartTop: CouncilRaw['seller']['cartTop'] = []
  let wishTop: CouncilRaw['seller']['wishTop'] = []
  if (topIds.length || topWishes.length) {
    const names = await db.from('products').select('id, name').in('id', [...topIds, ...topWishes].map(([id]) => id))
    if (names.error)
      fail(names.error)
    const name = new Map((names.data ?? []).map(p => [p.id as string, String(p.name).split(' — ')[0]!]))
    cartTop = topIds.filter(([id]) => name.has(id)).map(([id, q]) => ({ name: name.get(id)!, qty: q }))
    wishTop = topWishes.filter(([id]) => name.has(id)).map(([id, people]) => ({ name: name.get(id)!, people }))
  }

  return {
    log: (log.data ?? []) as CouncilLogRow[],
    main: {
      refreshes: refreshRows.length,
      phrases: lastRefresh ? Number(lastRefresh.phrases) : 0,
      newPhrases: refreshRows.reduce((s, r) => s + Number(r.new_phrases), 0),
      top,
    },
    counter,
    checker: { results: verdicts, pending: pending.count ?? 0, created: created.count ?? 0 },
    reader: {
      offers: offerRows.length,
      read: offersRead.count ?? 0,
      errors: offerRows.filter(o => o.read_error).length,
      channels: new Set(offerRows.map(o => o.channel_id)).size,
      waiting: waiting.count ?? 0,
    },
    assessor: { checks: checkRows.length, phrases: checkRows.map(r => r.phrase) },
    describer: { products: products.count ?? 0, words: wordsCount },
    seller: {
      orders: live.length,
      revenue: live.reduce((s, o) => s + Number(o.final_amount ?? 0), 0),
      cancelled: orderRows.length - live.length,
      carts: filled.length,
      cartsSum: filled.reduce((s, c) => s + Number(c.total_amount ?? 0), 0),
      cartTop,
      wishTop,
      unanswered: unanswered.count ?? 0,
    },
  }
}

/**
 * «Собрать совет»: доклады за период с конца прошлого состоявшегося совета.
 * Открытый совет сегодняшнего дня — возвращается он же; вчерашний и раньше,
 * так и не начатый, — «не состоялся» (владелец не пришёл), его период уйдёт
 * в новый совет; начатый, но не доведённый до итога, — «перенесён».
 */
export async function gatherCouncil(db: SupabaseClient, adminId: string | null, now = new Date()): Promise<{ id: number, created: boolean }> {
  const open = await db.from('ai_council_meetings').select('*').in('status', OPEN).maybeSingle()
  if (councilNotInstalled(open.error))
    throw createError({ statusCode: 409, message: 'Сначала миграция 20261218120000_ai_council (CI «Миграции Supabase», APPLY)' })
  if (open.error)
    fail(open.error)
  if (open.data) {
    if (almatyDay(new Date(open.data.gathered_at)) === almatyDay(now))
      return { id: Number(open.data.id), created: false }
    // Вчерашний начатый, но не доведённый до итога (ушли со страницы) — «перенесён»: иначе новый не собрать
    const patch = open.data.status === 'gathered'
      ? { status: 'cancelled', summary: 'Не состоялся: вас не было до конца дня. Его доклады войдут в следующий совет.' }
      : { status: 'postponed', summary: 'Перенесено: обсуждение не дошло до итога в свой день. Его доклады войдут в следующий совет.' }
    const closed = await db.from('ai_council_meetings').update({ ...patch, finished_at: now.toISOString() }).eq('id', open.data.id).eq('status', open.data.status)
    if (closed.error)
      fail(closed.error)
  }

  const last = await db.from('ai_council_meetings').select('period_to').eq('status', 'done').order('period_to', { ascending: false }).limit(1).maybeSingle()
  if (last.error)
    fail(last.error)
  const period = councilPeriod(last.data?.period_to ?? null, now)
  const reports = councilReports(await councilRaw(db, period.from, period.to))

  const ins = await db.from('ai_council_meetings').insert({ status: 'gathered', period_from: period.from, period_to: period.to, gathered_by: adminId }).select('id').single()
  if (ins.error) {
    // Второй сбор в ту же секунду: открытый уже создан — отдаём его
    if (ins.error.code === '23505') {
      const again = await db.from('ai_council_meetings').select('id').in('status', OPEN).single()
      if (again.error)
        fail(again.error)
      return { id: Number(again.data.id), created: false }
    }
    fail(ins.error)
  }
  const id = Number(ins.data.id)
  const msgs = await db.from('ai_council_messages').insert(reports.map(r => ({ meeting_id: id, speaker: r.speaker, kind: 'report', body: r.body, facts: r.facts })))
  if (msgs.error) {
    await db.from('ai_council_meetings').delete().eq('id', id)
    fail(msgs.error)
  }
  return { id, created: true }
}

/** Начало месяца по Алматы — бюджет совета */
function monthStart(now: Date): string {
  return `${almatyDay(now).slice(0, 7)}-01T00:00:00+05:00`
}

/** Потрачено советами за месяц */
export async function councilSpent(db: SupabaseClient, now = new Date()): Promise<number> {
  const r = await db.from('ai_council_meetings').select('cost_usd').gte('gathered_at', monthStart(now))
  if (r.error)
    fail(r.error)
  return (r.data ?? []).reduce((sum, m) => sum + Number(m.cost_usd), 0)
}

/** Шаг 2 применён: таблица выводов есть. HEAD к несуществующей таблице отвечает 204 — только GET */
async function talkInstalled(db: SupabaseClient): Promise<boolean> {
  const r = await db.from('ai_council_conclusions').select('id').limit(1)
  if (councilNotInstalled(r.error))
    return false
  if (r.error)
    fail(r.error)
  return true
}

/** Страница «Совет»: последние советы и выбранный (по умолчанию — открытый или последний) */
export async function councilPage(db: SupabaseClient, id: number | null, now = new Date()): Promise<CouncilPage> {
  const [list, talk, schedule] = await Promise.all([
    db.from('ai_council_meetings').select('*').order('gathered_at', { ascending: false }).limit(30),
    talkInstalled(db).catch(() => false),
    councilSchedule(db),
  ])
  const budget = { spentUsd: 0, budgetUsd: COUNCIL_BUDGET_USD }
  if (councilNotInstalled(list.error))
    return { installed: false, talk: false, plan: false, meetings: [], current: null, budget, schedule }
  if (list.error)
    fail(list.error)
  const meetings = (list.data ?? []).map(toMeeting)
  const plan = councilPlanReady(list.data?.[0])
  budget.spentUsd = meetings.filter(m => m.gatheredAt >= new Date(monthStart(now)).toISOString()).reduce((s, m) => s + m.costUsd, 0)
  const pick = id != null ? meetings.find(m => m.id === id) : meetings.find(m => OPEN.includes(m.status)) ?? meetings[0]
  if (!pick) {
    if (id != null)
      throw createError({ statusCode: 404, message: 'Совет не найден' })
    return { installed: true, talk, plan, meetings, current: null, budget, schedule }
  }
  const [msgs, concl] = await Promise.all([
    db.from('ai_council_messages').select('*').eq('meeting_id', pick.id).order('id'),
    talk ? db.from('ai_council_conclusions').select('*').eq('meeting_id', pick.id).order('id') : Promise.resolve({ data: [], error: null }),
  ])
  if (msgs.error)
    fail(msgs.error)
  if (concl.error)
    fail(concl.error)
  return { installed: true, talk, plan, meetings, current: { meeting: pick, messages: (msgs.data ?? []).map(toMessage), conclusions: (concl.data ?? []).map(toConclusion) }, budget, schedule }
}

/**
 * Идёт ли совет сейчас (шаг 4, 21.12.2026) — для пульса команды агентов:
 * участники уходят со своих мест с табличкой «На совете». Без миграции или
 * при ошибке — null: табличек нет, остальной пульс не страдает.
 */
export async function councilLive(db: SupabaseClient, now = new Date()): Promise<{ id: number } | null> {
  const { data, error } = await db
    .from('ai_council_meetings')
    .select('id, status, started_at, last_turn_at, lock_until')
    .eq('status', 'running')
    .order('id', { ascending: false })
    .limit(1)
  const m = (data as { id: number, status: string, started_at: string | null, last_turn_at: string | null, lock_until: string | null }[] | null)?.[0]
  if (error || !m)
    return null
  return councilIsLive({ status: m.status, startedAt: m.started_at, lastTurnAt: m.last_turn_at, lockUntil: m.lock_until }, now) ? { id: m.id } : null
}

// ---------- Сбор по расписанию (шаг 5, 21.12.2026) ----------

const SITE_KEY = 'council_site_url'

/** Есть ли расписание (миграция 20261221120000) и куда оно стучится */
export async function councilSchedule(db: SupabaseClient): Promise<CouncilPage['schedule']> {
  // Функции нет — PostgREST отвечает ошибкой; пустой секрет — просто false
  const probe = await db.rpc('council_cron_secret_ok', { p_secret: '' })
  if (probe.error)
    return { installed: false, siteUrl: null }
  const { data } = await db.from('app_settings').select('value').eq('key', SITE_KEY).maybeSingle()
  return { installed: true, siteUrl: (data as { value: string } | null)?.value ?? null }
}

/** Адрес сайта для расписания; null — выключить */
export async function setCouncilSiteUrl(db: SupabaseClient, url: string | null): Promise<void> {
  const r = url
    ? await db.from('app_settings').upsert({ key: SITE_KEY, value: url, updated_at: new Date().toISOString() })
    : await db.from('app_settings').delete().eq('key', SITE_KEY)
  if (r.error)
    fail(r.error)
}

/** Вызов от расписания базы: тот же секрет из Vault, что у эдж-функций */
export async function councilCronAllowed(db: SupabaseClient, secret: string | null | undefined): Promise<boolean> {
  if (!secret)
    return false
  const { data, error } = await db.rpc('council_cron_secret_ok', { p_secret: secret })
  return !error && data === true
}
