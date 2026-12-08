import type { SupabaseClient } from '@supabase/supabase-js'
import type { H3Event } from 'h3'
import type { AgentDemandRun, AgentDraft, AgentDraftsState, AgentRunResult, AgentTeamPulse, DraftKind, DraftStatus, ProductTopic, QueuePage, QueueRow } from '~/utils/aiAgentDrafts'
import type { AkFlow, AkFlowRow } from '~/utils/aiKnowledgeFlow'
import { randomUUID } from 'node:crypto'
import {
  agentDayStart,
  agentQueue,
  categoryData,
  categoryDemand,
  DRAFT_FAILS_PER_DAY,
  DRAFT_SCHEMA,
  DRAFT_TTL_DAYS,
  DRAFTS_PER_DAY,
  draftSystem,
  pageKey,
  pagePhrasesBlock,
  parseDraftReply,
  productData,
  skippedPages,
} from '~/utils/aiAgentDrafts'
import { resultDue } from '~/utils/aiAgentResults'
import { aiRequestUsd } from '~/utils/aiCost'
import { AGENT_BUDGET_USD, agentFailureText } from '~/utils/aiKnowledgeCleanup'
import { akFlow } from '~/utils/aiKnowledgeFlow'
import { sanitizeBrandHtml } from '../../supabase/functions/generate-brand-seo/validate'
import { agentExamplesBlock, agentResultsState, resultsNotInstalled, runAgentResults } from './aiAgentResults'
import { aiKnowledgeForWriter } from './aiKnowledge'
import { agentSpent, cleanupNotInstalled, logEntry } from './aiKnowledgeCleanup'
import { aiMerchantByProduct } from './aiMerchant'
import { claudeFor } from './contentWriter'
import { runRevalidation } from './runRevalidation'
import { readFailure } from './supplierVision'
import { writerBudget } from './usageMeters'

/**
 * «Прокачать ИИ», агент, шаг 2 (5 декабря 2026): черновики «На одобрение» —
 * миграция 20261205120000. Очередь, задание и разбор — utils/aiAgentDrafts.ts.
 *
 * Черновик пишется по одному на запрос: страница «На одобрение» и дашборд
 * зовут POST /api/admin/ai-agent/run, пока `more`. Не больше 5 в день по
 * Алматы; перед каждым — остаток бюджета агента ($10 в месяц) и общего
 * бюджета ИИ. Модель — «Тексты для сайта» со страницы «Модели ИИ» (Claude
 * Sonnet по умолчанию). Одобрение пишет текст на страницу функцией базы
 * ai_agent_draft_decide и сбрасывает кеш страницы на Vercel.
 */

type DbError = { code?: string, message: string } | null
const PAGE = 1000
const WRITE_TIMEOUT_MS = 90_000

/*
 * Один пишущий за раз. 6.12.2026 на бою дашборд и «На одобрение» писали
 * разом: оба звали модель для одной страницы, второй черновик база отвергала
 * как дубль — 4 оплаченных вызова мимо журнала агента и его бюджета. Аренда —
 * строка ai_settings: занять — UPDATE с условием «прежняя истекла» (атомарно
 * на строке), отпустить — сдвинуть срок в прошлое. Срок — с запасом на
 * вызов модели: упавший процесс не держит агента дольше. Вызов — до двух
 * попыток по WRITE_TIMEOUT_MS (claudeFor: maxRetries 1) и пауза между ними;
 * при сроке в одну попытку (150 с до 6.12) аренда истекала посреди повтора.
 */
const LEASE_KEY = 'ai_agent_draft_lease'
const LEASE_MS = WRITE_TIMEOUT_MS * 2 + 60_000
const LEASE_FREE = '1970-01-01T00:00:00Z'

async function takeLease(db: SupabaseClient): Promise<string | null> {
  const { error: seed } = await db.from('ai_settings').upsert({ key: LEASE_KEY, value: { token: null }, updated_at: LEASE_FREE }, { onConflict: 'key', ignoreDuplicates: true })
  if (seed)
    fail(seed)
  const token = randomUUID()
  const { data, error } = await db.from('ai_settings')
    .update({ value: { token }, updated_at: new Date().toISOString() })
    .eq('key', LEASE_KEY)
    .lt('updated_at', new Date(Date.now() - LEASE_MS).toISOString())
    .select('key')
  if (error)
    fail(error)
  return data?.length ? token : null
}

async function releaseLease(db: SupabaseClient, token: string) {
  const { error } = await db.from('ai_settings').update({ value: { token: null }, updated_at: LEASE_FREE }).eq('key', LEASE_KEY).eq('value->>token', token)
  if (error)
    console.error('[ai-agent] аренда не отпущена:', error.message)
}
const MAX_TOKENS = 8000
/** Как у «Текстов для сайта»: описание по готовым правилам — не задача на долгие раздумья */
const EFFORT = 'low'
const DRAFT_COLUMNS = 'id, created_at, expires_at, page_kind, product_id, category_id, page, status, before, after, queries, impressions, position, warnings, cost_usd, decided_at'

async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null, error: DbError }>): Promise<{ rows: T[], error: DbError }> {
  const rows: T[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1)
    if (error)
      return { rows, error }
    rows.push(...(data ?? []))
    if (!data || data.length < PAGE)
      return { rows, error: null }
  }
}

function fail(error: { message: string }): never {
  throw createError({ statusCode: 500, message: error.message })
}

/** Миграции 20261205120000 нет */
export function draftsNotInstalled(error: { code?: string } | null | undefined): boolean {
  return cleanupNotInstalled(error) || ['PGRST202', '42883'].includes(error?.code ?? '')
}

interface DraftRow {
  id: number
  created_at: string
  expires_at: string
  page_kind: DraftKind
  product_id: string | null
  category_id: string | null
  page: string
  status: DraftStatus
  before: Record<string, string | null>
  after: Record<string, string>
  queries: AgentDraft['queries']
  impressions: number
  position: number | string
  search_volume?: number | null
  warnings: string[]
  cost_usd: number | string
  decided_at: string | null
}

/** Ждущие решения дольше 2 недель — в expired: страница снова может встать в очередь */
async function expireOld(db: SupabaseClient, now: Date) {
  const { error } = await db.from('ai_agent_drafts').update({ status: 'expired' }).eq('status', 'pending').lt('expires_at', now.toISOString())
  if (error && !draftsNotInstalled(error))
    fail(error)
  return error
}

/** Очередь: запросы последнего обновления → страницы на 8–25 месте от 30 показов, без пропущенных */
// ---------- спрос у товаров (шаг 4, 6.12.2026) ----------

interface DemandState {
  /** Миграция 20261206120000 есть */
  installed: boolean
  /** Товар → поисков в месяц */
  byProduct: Map<string, number | null>
  /** Товар → его тема «Спроса»: спрос раздела — по теме большинства (7.12.2026) */
  topics: Map<string, ProductTopic>
  refreshedAt: string | null
  withVolume: number
  /** Пересчитан этим вызовом */
  recounted: boolean
}

/**
 * Спрос товаров — из кеша product_search_volume; пересчёт раз в день по
 * Алматы (бесплатно: считает база по уже собранным цифрам «Спроса»), с
 * записью в журнал агента. Миграции нет — пусто, очередь как в шаге 2.
 */
async function demandState(db: SupabaseClient, now: Date, adminId: string | null, recount = true): Promise<DemandState> {
  const empty: DemandState = { installed: false, byProduct: new Map(), topics: new Map(), refreshedAt: null, withVolume: 0, recounted: false }
  const read = () => allRows<{ product_id: string, search_volume: number | null, topic_id: string | null, refreshed_at: string }>((from, to) => db.from('product_search_volume').select('product_id, search_volume, topic_id, refreshed_at').order('product_id').range(from, to))
  let res = await read()
  if (draftsNotInstalled(res.error))
    return empty
  if (res.error)
    fail(res.error)
  const last = res.rows.reduce<string | null>((m, r) => (!m || r.refreshed_at > m ? r.refreshed_at : m), null)
  const due = demandDue(last, now)
  if (due && recount) {
    const { data, error } = await db.rpc('product_search_volume_refresh')
    if (error)
      fail(error)
    const r = data as { products: number, matched: number, with_volume: number }
    // Два открытия разом пересчитают дважды — в журнал одну строку за день
    const { data: logged } = await db.from('ai_agent_log').select('id').eq('task', 'demand').gte('at', agentDayStart(now)).limit(1)
    if (!logged?.length)
      await logEntry(db, { task: 'demand', status: 'done', summary: `Спрос товаров пересчитан: у ${r.matched} из ${r.products} есть тема «Спроса», с числом поисков — ${r.with_volume}`, adminId })
    res = await read()
    if (res.error)
      fail(res.error)
  }
  return {
    installed: true,
    byProduct: new Map(res.rows.map(r => [r.product_id, r.search_volume === null ? null : Number(r.search_volume)])),
    topics: new Map(res.rows.filter(r => r.topic_id).map(r => [r.product_id, { topic: r.topic_id!, volume: r.search_volume === null ? null : Number(r.search_volume) }])),
    refreshedAt: res.rows.reduce<string | null>((m, r) => (!m || r.refreshed_at > m ? r.refreshed_at : m), null),
    withVolume: res.rows.filter(r => r.search_volume !== null).length,
    recounted: due && recount,
  }
}

/** Спрос пересчитывается раз в день по Алматы: ещё не было или последний — до начала дня */
function demandDue(last: string | null, now: Date): boolean {
  return !last || new Date(last).getTime() < new Date(agentDayStart(now)).getTime()
}

async function buildQueue(db: SupabaseClient, now: Date, demand: DemandState): Promise<QueuePage[]> {
  const knowledge = await aiKnowledgeForWriter(db)
  if (!knowledge.refreshId)
    return []
  const [phrases, drafts, stock] = await Promise.all([
    allRows<QueueRow>((from, to) => db.from('ai_knowledge_phrases')
      .select('phrase, page, page_kind, product_id, category_id, impressions, position')
      .eq('refresh_id', knowledge.refreshId!)
      .in('page_kind', ['product', 'category'])
      .order('id')
      .range(from, to)),
    draftHistory(db),
    allRows<{ id: string, is_active: boolean, stock_quantity: number | null, category_id: string | null }>((from, to) => db.from('products').select('id, is_active, stock_quantity, category_id').order('id').range(from, to)),
  ])
  for (const r of [phrases, drafts, stock]) {
    if (r.error)
      fail(r.error)
  }
  const skip = skippedPages(drafts.rows, now)
  // Товары не в наличии и скрытые — не переписываем: покупатель их всё равно не купит
  for (const p of stock.rows) {
    if (!p.is_active || !(Number(p.stock_quantity) > 0))
      skip.add(pageKey('product', p.id))
  }
  // Спрос страницы: у товара — его темы, у раздела — темы большинства товаров в наличии в нём и в подразделах
  const pageDemand = new Map<string, number | null>()
  if (demand.installed) {
    for (const [id, v] of demand.byProduct)
      pageDemand.set(pageKey('product', id), v)
    const { data: cats, error } = await db.from('categories').select('id, parent_id')
    if (error)
      fail(error)
    const inStock = stock.rows.filter(p => p.is_active && Number(p.stock_quantity) > 0)
    for (const [id, v] of categoryDemand(cats ?? [], inStock, demand.topics))
      pageDemand.set(pageKey('category', id), v)
  }
  // Merchant Center (7.12.2026): показы и клики товаров в «Покупках» — «показывают, но не нажимают» первыми
  const shopping = new Map<string, { impressions: number, clicks: number }>()
  for (const [id, m] of await aiMerchantByProduct(db))
    shopping.set(pageKey('product', id), m)
  return agentQueue(phrases.rows, skip, knowledge.stops, pageDemand, shopping)
}

interface DraftHistoryRow { page_kind: DraftKind, product_id: string | null, category_id: string | null, status: DraftStatus, decided_at: string | null, result_verdict?: string | null, result_at?: string | null }

/** Все черновики для очереди; с итогом проверки (шаг 3), если миграция 20261207120000 есть */
async function draftHistory(db: SupabaseClient) {
  const read = (columns: string) => allRows<DraftHistoryRow>((from, to) => db.from('ai_agent_drafts').select(columns).order('id').range(from, to) as unknown as PromiseLike<{ data: DraftHistoryRow[] | null, error: DbError }>)
  const base = 'page_kind, product_id, category_id, status, decided_at'
  const full = await read(`${base}, result_verdict, result_at`)
  return resultsNotInstalled(full.error) ? read(base) : full
}

/** Расход агента и общий бюджет ИИ: можно ли звать модель */
async function moneyLeft(db: SupabaseClient, now: Date): Promise<{ ok: boolean, spentUsd: number }> {
  const [spentUsd, global] = await Promise.all([agentSpent(db, now), writerBudget(db, '', now)])
  const globalOut = global?.budgetUsd != null && global.spentUsd != null && global.spentUsd >= global.budgetUsd
  return { ok: spentUsd < AGENT_BUDGET_USD && !globalOut, spentUsd }
}

async function todayCount(db: SupabaseClient, now: Date): Promise<number> {
  const { count, error } = await db.from('ai_agent_drafts').select('id', { count: 'exact', head: true }).gte('created_at', agentDayStart(now))
  if (error)
    fail(error)
  return count ?? 0
}

/**
 * Сбои модели сегодня: страницы (details.key) и сколько всего. 6.12.2026: страница
 * со сбоем оставалась первой в очереди — каждое открытие админки платило за неё
 * заново (два вызова: SDK повторяет), остальные страницы стояли.
 */
async function failedToday(db: SupabaseClient, now: Date): Promise<{ pages: Set<string>, count: number }> {
  const { data, error } = await db.from('ai_agent_log').select('details').eq('task', 'draft').eq('status', 'failed').gte('at', agentDayStart(now))
  if (error)
    fail(error)
  const keys = ((data ?? []) as { details: { key?: unknown } | null }[]).map(r => r.details?.key).filter((k): k is string => typeof k === 'string')
  return { pages: new Set(keys), count: keys.length }
}

/** Пропуск пишем в журнал раз в день: страница зовёт агента при каждом открытии */
async function logSkipOnce(db: SupabaseClient, now: Date, summary: string, adminId: string | null) {
  const { data } = await db.from('ai_agent_log').select('id').eq('task', 'draft').eq('summary', summary).gte('at', agentDayStart(now)).limit(1)
  if (!data?.length)
    await logEntry(db, { task: 'draft', status: 'skipped', summary, adminId })
}

// ---------- данные страницы ----------

interface PageText {
  name: string
  data: string
  /** Колонки, которые пишет черновик, с текущими значениями */
  before: Record<string, string | null>
}

/** Поле SEO-описания (заголовка), которое сайт реально показывает: ручное, если заполнено */
const shownColumn = (manual: string | null, manualColumn: string, column: string) => (manual?.trim() ? manualColumn : column)

async function productPage(db: SupabaseClient, id: string): Promise<PageText | null> {
  const { data: p, error } = await db.from('products')
    .select('name, sku, price, min_age_years, max_age_years, color_name, description, seo_description, meta_description, brands(name), categories(name)')
    .eq('id', id)
    .maybeSingle()
  if (error)
    fail(error)
  if (!p)
    return null
  const row = p as unknown as { name: string, sku: string | null, price: number | null, min_age_years: number | null, max_age_years: number | null, color_name: string | null, description: string | null, seo_description: string | null, meta_description: string | null, brands: { name: string } | null, categories: { name: string } | null }
  const age = row.min_age_years != null ? (row.max_age_years != null && row.max_age_years !== row.min_age_years ? `${row.min_age_years}–${row.max_age_years} лет` : `от ${row.min_age_years} лет`) : null
  const seoColumn = shownColumn(row.meta_description, 'meta_description', 'seo_description')
  return {
    name: row.name,
    data: productData({ name: row.name, brand: row.brands?.name ?? null, category: row.categories?.name ?? null, sku: row.sku, price: row.price === null ? null : Number(row.price), age, color: row.color_name, description: row.description }),
    before: { description: row.description, [seoColumn]: seoColumn === 'meta_description' ? row.meta_description : row.seo_description },
  }
}

async function categoryPage(db: SupabaseClient, id: string): Promise<PageText | null> {
  const { data: all, error } = await db.from('categories').select('id, name, parent_id, seo_text, seo_title, meta_title')
  if (error)
    fail(error)
  const cats = (all ?? []) as { id: string, name: string, parent_id: string | null, seo_text: string | null, seo_title: string | null, meta_title: string | null }[]
  const c = cats.find(x => x.id === id)
  if (!c)
    return null
  // Раздел со всеми подразделами — товары в нём
  const ids = new Set([id])
  for (let grew = true; grew;) {
    grew = false
    for (const x of cats) {
      if (x.parent_id && ids.has(x.parent_id) && !ids.has(x.id)) {
        ids.add(x.id)
        grew = true
      }
    }
  }
  const { data: products, error: pError } = await db.from('products')
    .select('name, brands(name)')
    .in('category_id', [...ids])
    .eq('is_active', true)
    .gt('stock_quantity', 0)
    .order('sales_count', { ascending: false })
    .limit(60)
  if (pError)
    fail(pError)
  const titleColumn = shownColumn(c.meta_title, 'meta_title', 'seo_title')
  return {
    name: c.name,
    data: categoryData({
      name: c.name,
      parent: cats.find(x => x.id === c.parent_id)?.name ?? null,
      children: cats.filter(x => x.parent_id === id).map(x => x.name),
      products: ((products ?? []) as unknown as { name: string, brands: { name: string } | null }[]).map(p => ({ name: p.name, brand: p.brands?.name ?? null })),
      seoText: c.seo_text,
    }),
    before: { seo_text: c.seo_text, [titleColumn]: titleColumn === 'meta_title' ? c.meta_title : c.seo_title },
  }
}

// ---------- один черновик ----------

/**
 * Написать один черновик: первая страница очереди. Не пишет, если миграции
 * нет, сегодня уже 5, кончились деньги агента, нет ключа или очередь пуста.
 */
export async function runAgentDraft(db: SupabaseClient, adminId: string | null, now = new Date()): Promise<AgentRunResult> {
  if (draftsNotInstalled(await expireOld(db, now)))
    return { made: 0, draftId: null, more: false, off: 'migration', error: null }
  // Пишет уже другой проход — не звать модель второй раз для той же страницы
  const lease = await takeLease(db)
  if (!lease)
    return { made: 0, draftId: null, more: false, off: 'busy', error: null }
  try {
    return await writeOne(db, adminId, now)
  }
  finally {
    await releaseLease(db, lease)
  }
}

async function writeOne(db: SupabaseClient, adminId: string | null, now: Date): Promise<AgentRunResult> {
  const result = (off: AgentRunResult['off'], error: string | null = null): AgentRunResult => ({ made: 0, draftId: null, more: false, off, error })
  const today = await todayCount(db, now)
  if (today >= DRAFTS_PER_DAY)
    return result('limit')
  const fails = await failedToday(db, now)
  if (fails.count >= DRAFT_FAILS_PER_DAY) {
    await logSkipOnce(db, now, `Черновики: не писал — сегодня уже ${fails.count} ${fails.count < 5 ? 'сбоя' : 'сбоев'}, агент продолжит завтра`, adminId)
    return result('failing')
  }
  const demand = await demandState(db, now, adminId)
  // Страницы со сбоем сегодня — мимо до завтра: не запирают очередь
  const queue = (await buildQueue(db, now, demand)).filter(p => !fails.pages.has(pageKey(p.kind, p.id)))
  const target = queue[0]
  if (!target)
    return result(fails.count ? 'failing' : 'empty')
  const money = await moneyLeft(db, now)
  if (!money.ok) {
    await logSkipOnce(db, now, 'Черновики: не писал — кончился бюджет агента на месяц', adminId)
    return result('budget')
  }
  let claude
  try {
    claude = await claudeFor(db, WRITE_TIMEOUT_MS)
  }
  catch (e) {
    const status = (e as { statusCode?: number }).statusCode
    if (status === 409)
      return result('key', (e as Error).message)
    throw e
  }

  const page = target.kind === 'product' ? await productPage(db, target.id) : await categoryPage(db, target.id)
  if (!page)
    return result('empty')
  const knowledge = await aiKnowledgeForWriter(db)
  // Шаг 3: сработавшие тексты того же вида страниц — образцами
  const examples = await agentExamplesBlock(db, target.kind, now)
  const usage = { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 }
  let fields: Record<string, string>
  let warnings: string[]
  try {
    const reply = await claude.client.messages.create({
      model: claude.model,
      max_tokens: MAX_TOKENS,
      system: [{ type: 'text', text: draftSystem(target.kind, knowledge.rules, examples), cache_control: { type: 'ephemeral' } }],
      output_config: { format: { type: 'json_schema', schema: DRAFT_SCHEMA[target.kind] }, ...(claude.effort ? { effort: EFFORT } : {}) },
      messages: [{ role: 'user', content: `${page.data}\n\n${pagePhrasesBlock(target.phrases)}` }],
    })
    usage.input = reply.usage.input_tokens
    usage.output = reply.usage.output_tokens
    usage.cacheWrite = reply.usage.cache_creation_input_tokens ?? 0
    usage.cacheRead = reply.usage.cache_read_input_tokens ?? 0
    if (reply.stop_reason === 'refusal')
      throw new Error('Модель отказалась писать текст')
    if (reply.stop_reason === 'max_tokens')
      throw new Error(`Ответ не поместился в ${MAX_TOKENS} токенов`)
    const text = reply.content.find(b => b.type === 'text')?.text
    if (!text)
      throw new Error('Пустой ответ модели')
    const parsed = parseDraftReply(target.kind, text, sanitizeBrandHtml)
    fields = parsed.fields
    warnings = parsed.warnings
  }
  catch (e) {
    const cost = aiRequestUsd(claude.spec, usage) ?? 0
    await recordUsage(db, claude.spec, usage)
    const reason = e instanceof Error && /^(?:Модель|Ответ|Пустой)/.test(e.message) ? e.message : (await readFailure(e)).text
    const text = agentFailureText(reason, 'страницу агент возьмёт завтра')
    await logEntry(db, { task: 'draft', status: 'failed', summary: `Черновик «${page.name}»: ${text}`.slice(0, 500), details: { page: target.page, key: pageKey(target.kind, target.id) }, model: claude.spec, input: usage.input + usage.cacheWrite + usage.cacheRead, output: usage.output, cost, adminId })
    return { ...result(null, text), more: false }
  }
  const cost = aiRequestUsd(claude.spec, usage) ?? 0
  await recordUsage(db, claude.spec, usage)

  // SEO-описание (заголовок) — в то поле, которое сайт показывает
  const after: Record<string, string> = {}
  for (const [k, v] of Object.entries(fields)) {
    const column = k === 'seo_description' && 'meta_description' in page.before ? 'meta_description' : k === 'seo_title' && 'meta_title' in page.before ? 'meta_title' : k
    after[column] = v
  }
  const before = Object.fromEntries(Object.keys(after).map(k => [k, page.before[k] ?? null]))
  const { data, error } = await db.from('ai_agent_drafts').insert({
    page_kind: target.kind,
    product_id: target.kind === 'product' ? target.id : null,
    category_id: target.kind === 'category' ? target.id : null,
    page: target.page,
    before,
    after,
    queries: target.phrases,
    // Колонка — с миграции 20261206120000
    ...(demand.installed ? { search_volume: target.demand } : {}),
    impressions: target.impressions,
    position: target.position,
    warnings,
    model: claude.spec,
    input_tokens: usage.input + usage.cacheWrite + usage.cacheRead,
    output_tokens: usage.output,
    cost_usd: Math.round(cost * 10_000) / 10_000,
    expires_at: new Date(now.getTime() + DRAFT_TTL_DAYS * 86_400_000).toISOString(),
  }).select('id').single()
  // Черновик не лёг (аренда истекла посреди долгого вызова и страницу взял другой, или база отказала),
  // а модель оплачена — в журнал с ценой, иначе бюджет агента её не увидит
  if (error) {
    await logEntry(db, { task: 'draft', status: 'failed', summary: `Черновик «${page.name}» не сохранён: ${error.code === '23505' ? 'эту страницу уже написал другой проход' : error.message}`.slice(0, 500), details: { page: target.page, ...(error.code === '23505' ? {} : { key: pageKey(target.kind, target.id) }) }, model: claude.spec, input: usage.input + usage.cacheWrite + usage.cacheRead, output: usage.output, cost, adminId })
    if (error.code === '23505')
      return { made: 0, draftId: null, more: true, off: null, error: null }
    fail(error)
  }
  await logEntry(db, {
    task: 'draft',
    status: 'done',
    summary: `Черновик «${page.name}» — ${target.kind === 'product' ? 'товар' : 'раздел'}, ${Math.round(target.position)}-е место, ${target.impressions} показов`.slice(0, 500),
    details: { draft: data.id, page: target.page },
    model: claude.spec,
    input: usage.input + usage.cacheWrite + usage.cacheRead,
    output: usage.output,
    cost,
    adminId,
  })
  return { made: 1, draftId: Number(data.id), more: today + 1 < DRAFTS_PER_DAY && queue.length > 1, off: null, error: null }
}

async function recordUsage(db: SupabaseClient, spec: string, u: { input: number, output: number, cacheWrite: number, cacheRead: number }) {
  const input = u.input + u.cacheWrite + u.cacheRead
  if (!input && !u.output)
    return
  const { error } = await db.rpc('ai_usage_add', { p_model: spec, p_input: input, p_output: u.output, p_posts: 0 })
  if (error && !['PGRST202', '42883'].includes(error.code ?? ''))
    console.error('[ai-agent] расход не записался:', error.message)
}

// ---------- для страницы ----------

async function names(db: SupabaseClient, rows: DraftRow[]): Promise<Map<string, string>> {
  const productIds = [...new Set(rows.map(r => r.product_id).filter(Boolean))] as string[]
  const categoryIds = [...new Set(rows.map(r => r.category_id).filter(Boolean))] as string[]
  const out = new Map<string, string>()
  for (let i = 0; i < productIds.length; i += 100) {
    const { data } = await db.from('products').select('id, name').in('id', productIds.slice(i, i + 100))
    for (const p of data ?? [])
      out.set(p.id, p.name)
  }
  if (categoryIds.length) {
    const { data } = await db.from('categories').select('id, name').in('id', categoryIds)
    for (const c of data ?? [])
      out.set(c.id, c.name)
  }
  return out
}

function toDraft(r: DraftRow, name: Map<string, string>): AgentDraft {
  const targetId = (r.page_kind === 'product' ? r.product_id : r.category_id)!
  return {
    id: Number(r.id),
    createdAt: r.created_at,
    expiresAt: r.expires_at,
    kind: r.page_kind,
    targetId,
    name: name.get(targetId) ?? r.page,
    page: r.page,
    status: r.status,
    before: r.before,
    after: r.after,
    queries: r.queries ?? [],
    impressions: Number(r.impressions),
    position: Number(r.position),
    searchVolume: r.search_volume == null ? null : Number(r.search_volume),
    warnings: r.warnings ?? [],
    costUsd: Number(r.cost_usd),
    decidedAt: r.decided_at,
  }
}

/** «На одобрение»: ждущие, решённые за 2 недели, счётчики. null — миграции нет */
/**
 * quiet (7.12.2026) — только посмотреть: без проверки итогов и пересчёта спроса.
 * Так читает «Прокачать ИИ»: там эти шаги по очереди будит Главный робот, и
 * чтение страницы не должно сделать их раньше него.
 */
export async function agentDraftsState(db: SupabaseClient, now = new Date(), opts: { quiet?: boolean } = {}): Promise<AgentDraftsState | null> {
  if (draftsNotInstalled(await expireOld(db, now)))
    return null
  const since = new Date(now.getTime() - DRAFT_TTL_DAYS * 86_400_000).toISOString()
  // Шаг 3: одобренные, чьё окно «после» уже есть в Search Console, — проверить (без модели, бесплатно)
  if (!opts.quiet)
    await runAgentResults(db, null, now)
  const demand = await demandState(db, now, null, !opts.quiet)
  const columns = demand.installed ? `${DRAFT_COLUMNS}, search_volume` : DRAFT_COLUMNS
  const [pending, recent, today, queue, money, key, log, results, fails] = await Promise.all([
    db.from('ai_agent_drafts').select(columns).eq('status', 'pending').order('id', { ascending: false }),
    db.from('ai_agent_drafts').select(columns).neq('status', 'pending').gte('created_at', since).order('id', { ascending: false }).limit(50),
    todayCount(db, now),
    buildQueue(db, now, demand),
    moneyLeft(db, now),
    anthropicKey(db),
    db.from('ai_agent_log').select('at, task, status, summary, cost_usd').gte('at', agentDayStart(now)).order('id', { ascending: false }).limit(20),
    agentResultsState(db),
    failedToday(db, now),
  ])
  for (const r of [pending, recent, log]) {
    if (r.error)
      fail(r.error)
  }
  const rows = [...(pending.data ?? []), ...(recent.data ?? [])] as unknown as DraftRow[]
  // Голова очереди — как её возьмёт writeOne: без страниц со сбоем сегодня
  const head = queue.find(p => !fails.pages.has(pageKey(p.kind, p.id))) ?? null
  const name = await names(db, head ? [...rows, { page_kind: head.kind, product_id: head.kind === 'product' ? head.id : null, category_id: head.kind === 'category' ? head.id : null } as DraftRow] : rows)
  return {
    pending: ((pending.data ?? []) as unknown as DraftRow[]).map(r => toDraft(r, name)),
    recent: ((recent.data ?? []) as unknown as DraftRow[]).map(r => toDraft(r, name)),
    today,
    perDay: DRAFTS_PER_DAY,
    queue: queue.length,
    spentUsd: money.spentUsd,
    budgetUsd: AGENT_BUDGET_USD,
    key,
    demand: demand.installed ? { refreshedAt: demand.refreshedAt, products: demand.byProduct.size, withVolume: demand.withVolume } : null,
    results,
    log: ((log.data ?? []) as { at: string, task: string, status: 'done' | 'skipped' | 'failed', summary: string, cost_usd: number | string }[])
      .map(l => ({ at: l.at, task: l.task, status: l.status, summary: l.summary, costUsd: Number(l.cost_usd) })),
    next: head ? { kind: head.kind, name: name.get(head.id) ?? head.page, page: head.page, impressions: head.impressions, position: head.position, demand: head.demand } : null,
  }
}

// ---------- команда агентов на «Прокачать ИИ» (7.12.2026) ----------

/** Шаг 4 по слову Главного: пересчитать спрос, если сегодня ещё не считали */
export async function runAgentDemand(db: SupabaseClient, adminId: string | null, now = new Date()): Promise<AgentDemandRun> {
  const d = await demandState(db, now, adminId)
  return { installed: d.installed, recounted: d.recounted, products: d.byProduct.size, withVolume: d.withVolume }
}

/**
 * Пульс команды — то, что меняется из других вкладок: пишет ли кто-то
 * черновик (аренда), сколько написано и ждёт, пора ли спросу и итогам, журнал
 * дня. Только чтение, несколько коротких запросов: страница зовёт раз в 5 с.
 */
export async function agentTeamPulse(db: SupabaseClient, now = new Date()): Promise<AgentTeamPulse | null> {
  const dayStart = agentDayStart(now)
  const [lease, today, pending, demand, results, log] = await Promise.all([
    db.from('ai_settings').select('value, updated_at').eq('key', LEASE_KEY).maybeSingle(),
    db.from('ai_agent_drafts').select('id', { count: 'exact', head: true }).gte('created_at', dayStart),
    db.from('ai_agent_drafts').select('id', { count: 'exact', head: true }).eq('status', 'pending').gt('expires_at', now.toISOString()),
    db.from('product_search_volume').select('refreshed_at').order('refreshed_at', { ascending: false }).limit(1),
    db.from('ai_agent_drafts').select('decided_at').eq('status', 'approved').is('result_at', null).order('decided_at').limit(200),
    db.from('ai_agent_log').select('at, task, status, summary').gte('at', dayStart).order('id', { ascending: false }).limit(30),
  ])
  if (draftsNotInstalled(today.error))
    return null
  for (const r of [lease, today, pending, log]) {
    if (r.error)
      fail(r.error)
  }
  if (demand.error && !draftsNotInstalled(demand.error))
    fail(demand.error)
  if (results.error && !resultsNotInstalled(results.error))
    fail(results.error)
  const held = lease.data as { value: { token?: string | null } | null, updated_at: string } | null
  return {
    at: now.toISOString(),
    writing: !!held?.value?.token && Date.parse(held.updated_at) > now.getTime() - LEASE_MS,
    today: today.count ?? 0,
    pending: pending.count ?? 0,
    demandDue: demand.error ? null : demandDue((demand.data as { refreshed_at: string }[] | null)?.[0]?.refreshed_at ?? null, now),
    resultsDue: results.error ? null : ((results.data ?? []) as { decided_at: string | null }[]).filter(r => r.decided_at && resultDue(r.decided_at, now)).length,
    log: (log.data ?? []) as AgentTeamPulse['log'],
  }
}

/**
 * Схема «Как это работает» на «Прокачать ИИ» (7.12.2026): где сейчас тексты
 * агента. Без проверки итогов и очереди — только чтение: страница знаний
 * открывается часто, а пересчёт очереди тяжёлый. null — черновиков ещё нет (миграция).
 */
export async function agentFlow(db: SupabaseClient, now = new Date()): Promise<AkFlow | null> {
  const read = (columns: string) => db.from('ai_agent_drafts').select(columns).in('status', ['pending', 'approved']).order('id')
  let res = await read('id, page_kind, product_id, category_id, page, status, decided_at, result_verdict')
  let resultsInstalled = true
  if (resultsNotInstalled(res.error)) {
    resultsInstalled = false
    res = await read('id, page_kind, product_id, category_id, page, status, decided_at')
  }
  if (draftsNotInstalled(res.error))
    return null
  if (res.error)
    fail(res.error)
  const rows = (res.data ?? []) as unknown as (DraftRow & { result_verdict?: AkFlowRow['result_verdict'] })[]
  // Имена нужны только точкам в пути: итог уже есть — имя не читаем
  const name = await names(db, rows.filter(r => r.status === 'pending' || !r.result_verdict))
  return akFlow(rows.map(r => ({
    id: Number(r.id),
    status: r.status as AkFlowRow['status'],
    name: name.get((r.page_kind === 'product' ? r.product_id : r.category_id) ?? '') ?? r.page,
    decided_at: r.decided_at,
    result_verdict: r.result_verdict ?? null,
  })), { today: await todayCount(db, now), perDay: DRAFTS_PER_DAY, resultsInstalled }, now)
}

/** Есть ли ключ Anthropic: агент пишет только Claude */
async function anthropicKey(db: SupabaseClient): Promise<boolean> {
  const { data, error } = await db.rpc('ai_key_get', { p_provider: 'anthropic' })
  return !error && typeof data === 'string' && data.length > 0
}

export type DecideOutcome = 'approved' | 'rejected' | 'outdated' | 'expired' | 'not-pending' | 'not-found'

/** Одобрить или отклонить; одобренное — сброс кеша страницы на Vercel */
export async function decideAgentDraft(event: H3Event, db: SupabaseClient, id: number, approve: boolean, adminId: string | null): Promise<DecideOutcome> {
  const { data, error } = await db.rpc('ai_agent_draft_decide', { p_id: id, p_approve: approve, p_admin: adminId })
  if (error) {
    if (draftsNotInstalled(error))
      throw createError({ statusCode: 409, message: 'Сначала миграция 20261205120000_ai_agent_drafts' })
    fail(error)
  }
  const outcome = data as DecideOutcome
  if (outcome === 'approved') {
    const { data: d } = await db.from('ai_agent_drafts').select('product_id, category_id').eq('id', id).single()
    try {
      await runRevalidation(event, db, d?.product_id ? { productIds: [d.product_id] } : { categoryIds: [d!.category_id!] })
    }
    catch (e) {
      console.error('[ai-agent] кеш страницы не сброшен:', (e as Error).message)
    }
  }
  return outcome
}
