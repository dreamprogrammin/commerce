import type { SupabaseClient } from '@supabase/supabase-js'
import type { AkAgentLogEntry, AkCleanupResult, AkCleanupState } from '~/utils/aiKnowledgeCleanup'
import { aiRequestUsd } from '~/utils/aiCost'
import {
  AGENT_BUDGET_USD,
  agentFailureText,
  agentMonthStart,
  AK_LETTERS_REASON,
  akJunkReason,
  akPageWords,
  CLEANUP_PER_CALL,
  CLEANUP_PER_PASS,
  CLEANUP_PROMPT,
  CLEANUP_SCHEMA,
  cleanupMessage,
  parseCleanupReply,
} from '~/utils/aiKnowledgeCleanup'
import { isBuyTask } from '~/utils/buyTeam'
import { aiLeased, AK_CLEAN_LEASE } from './aiLease'
import { loadTextAsk } from './supplierQueries'
import { readFailure } from './supplierVision'
import { writerBudget } from './usageMeters'

/**
 * «Прокачать ИИ», агент, шаг 1 (4 декабря 2026): чистка запросов после
 * обновления из Google — миграция 20261204120000. Правила и разбор ответа —
 * utils/aiKnowledgeCleanup.ts.
 *
 * Проход: запросы последнего обновления, которых агент ещё не проверял и
 * которых нет в «Не использовать» → правила → остальное (частые первыми) —
 * пачками модели «Моделей ИИ» (по умолчанию Claude Haiku). Спрятанное — в
 * «Не использовать» с source auto/ai и причиной; каждый проверенный — в
 * ai_knowledge_checks, второй раз его не берём. Перед моделью — остаток
 * бюджета агента ($10 в месяц) и общего бюджета ИИ: не хватает — модель не
 * спрашиваем, правила работают, запись в журнале.
 *
 * 6.12.2026: запрос, у которого слово или код есть в названии его страницы
 * (akPageWords), не прячут ни правило «набор букв», ни модель, и модели он
 * не уходит — на бою модель прятала «5566y», «кейкап антистресс»,
 * «косметика для девочек 10 лет». Это правило, как и прочие: работает без
 * ключа и денег. Остальным модель видит страницу запроса.
 */

type DbError = { code?: string, message: string } | null
const PAGE = 1000
/** Записей журнала на странице: в «Библиотеке» у каждого робота — три последних дела, и у того, кто работает реже, тоже */
const LOG_LIMIT = 40

/** Миграции чистки нет: таблицы или колонки */
export function cleanupNotInstalled(error: { code?: string } | null | undefined): boolean {
  return ['PGRST205', '42P01', '42703', 'PGRST204'].includes(error?.code ?? '')
}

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

interface PhraseRow {
  phrase: string
  impressions: number
  product_id: string | null
  category_id: string | null
  brand_id: string | null
}

/**
 * Запросы последнего обновления — по убыванию показов (сумма по страницам).
 * titles (если просили) — запрос → названия его страниц: товар, его раздел и
 * бренд; раздел; бренд. Главная и прочие страницы названия не дают.
 */
async function latestPhrases(db: SupabaseClient, withTitles = false): Promise<{ refreshId: number | null, phrases: string[], titles: Map<string, string[]> }> {
  const last = await db.from('ai_knowledge_refreshes').select('id').order('id', { ascending: false }).limit(1)
  if (last.error)
    fail(last.error)
  const refreshId = last.data?.[0] ? Number(last.data[0].id) : null
  if (!refreshId)
    return { refreshId: null, phrases: [], titles: new Map() }
  const res = await allRows<PhraseRow>((from, to) => db.from('ai_knowledge_phrases')
    .select('phrase, impressions, product_id, category_id, brand_id')
    .eq('refresh_id', refreshId)
    .order('id')
    .range(from, to))
  if (res.error)
    fail(res.error)
  const shows = new Map<string, number>()
  for (const r of res.rows)
    shows.set(r.phrase, (shows.get(r.phrase) ?? 0) + Number(r.impressions))
  return {
    refreshId,
    phrases: [...shows.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([p]) => p),
    titles: withTitles ? await pageTitles(db, res.rows) : new Map(),
  }
}

/** Названия страниц запросов: сначала страница, где у запроса больше показов */
async function pageTitles(db: SupabaseClient, rows: PhraseRow[]): Promise<Map<string, string[]>> {
  const names = new Map<string, string>()
  const load = async (table: 'products' | 'categories' | 'brands', ids: (string | null)[]) => {
    const list = [...new Set(ids.filter((x): x is string => Boolean(x)))]
    // По 100 id — адрес запроса к базе не раздувается
    for (let i = 0; i < list.length; i += 100) {
      const { data, error } = await db.from(table).select('id, name').in('id', list.slice(i, i + 100))
      if (error)
        fail(error)
      for (const r of (data ?? []) as { id: string, name: string }[])
        names.set(`${table}:${r.id}`, r.name)
    }
  }
  await Promise.all([load('products', rows.map(r => r.product_id)), load('categories', rows.map(r => r.category_id)), load('brands', rows.map(r => r.brand_id))])
  const out = new Map<string, string[]>()
  for (const r of [...rows].sort((a, b) => Number(b.impressions) - Number(a.impressions))) {
    const list = out.get(r.phrase) ?? []
    for (const key of [r.product_id && `products:${r.product_id}`, r.category_id && `categories:${r.category_id}`, r.brand_id && `brands:${r.brand_id}`]) {
      const name = key ? names.get(key) : undefined
      if (name && !list.includes(name))
        list.push(name)
    }
    if (list.length)
      out.set(r.phrase, list)
  }
  return out
}

/** Проверенные агентом и спрятанные (любым способом) запросы */
async function known(db: SupabaseClient): Promise<{ checked: Set<string>, stops: Map<string, 'owner' | 'auto' | 'ai'>, error: DbError }> {
  const [checks, stops] = await Promise.all([
    allRows<{ phrase: string }>((from, to) => db.from('ai_knowledge_checks').select('phrase').order('phrase').range(from, to)),
    allRows<{ text: string, source: 'owner' | 'auto' | 'ai' }>((from, to) => db.from('ai_knowledge_rules').select('text, source').eq('kind', 'stop').order('id').range(from, to)),
  ])
  return {
    checked: new Set(checks.rows.map(r => r.phrase)),
    stops: new Map(stops.rows.map(r => [r.text, r.source])),
    error: checks.error ?? stops.error,
  }
}

/**
 * Расход агента с начала месяца по Алматы, $. С 11.12.2026 у роботов «Умного
 * закупа» свой бюджет (владелец: «отдельный закупу, $10»): их задачи (buy_*)
 * считаются только в 'buy', остальные — только в 'knowledge'
 */
export async function agentSpent(db: SupabaseClient, now: Date, team: 'knowledge' | 'buy' = 'knowledge'): Promise<number> {
  const res = await allRows<{ task: string, cost_usd: number | string }>((from, to) => db.from('ai_agent_log').select('task, cost_usd').gte('at', agentMonthStart(now)).order('id').range(from, to))
  if (res.error)
    fail(res.error)
  return res.rows.filter(r => isBuyTask(r.task) === (team === 'buy')).reduce((s, r) => s + Number(r.cost_usd), 0)
}

export async function logEntry(db: SupabaseClient, entry: {
  task?: string
  status: 'done' | 'skipped' | 'failed'
  summary: string
  details?: object
  model?: string | null
  input?: number
  output?: number
  cost?: number
  adminId?: string | null
}) {
  const { error } = await db.from('ai_agent_log').insert({
    task: entry.task ?? 'cleanup',
    status: entry.status,
    summary: entry.summary.slice(0, 500),
    details: entry.details ?? null,
    model: entry.model ?? null,
    input_tokens: entry.input ?? 0,
    output_tokens: entry.output ?? 0,
    cost_usd: Math.round((entry.cost ?? 0) * 10_000) / 10_000,
    admin_id: entry.adminId ?? null,
  })
  if (error)
    console.error('[ai-agent] журнал не записался:', error.message)
}

/** Для страницы: сколько проверено, спрятано, расход и журнал. null — миграции нет */
export async function aiKnowledgeCleanupState(db: SupabaseClient, now = new Date()): Promise<AkCleanupState | null> {
  const k = await known(db)
  if (cleanupNotInstalled(k.error))
    return null
  if (k.error)
    fail(k.error)
  const [{ phrases }, spentUsd, log] = await Promise.all([
    latestPhrases(db),
    agentSpent(db, now),
    db.from('ai_agent_log').select('at, task, status, summary, cost_usd').not('task', 'like', 'buy_%').not('task', 'like', 'banner_%').order('id', { ascending: false }).limit(LOG_LIMIT),
  ])
  if (log.error)
    fail(log.error)
  let hiddenAuto = 0
  let hiddenAi = 0
  for (const source of k.stops.values()) {
    if (source === 'auto')
      hiddenAuto++
    else if (source === 'ai')
      hiddenAi++
  }
  return {
    total: phrases.length,
    left: phrases.filter(p => !k.checked.has(p) && !k.stops.has(p)).length,
    hiddenAuto,
    hiddenAi,
    spentUsd,
    budgetUsd: AGENT_BUDGET_USD,
    log: ((log.data ?? []) as { at: string, task: string, status: AkAgentLogEntry['status'], summary: string, cost_usd: number | string }[])
      .map(r => ({ at: r.at, task: r.task, status: r.status, summary: r.summary, costUsd: Number(r.cost_usd) })),
  }
}

function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10
  const m100 = n % 100
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many
}

const EMPTY: AkCleanupResult = { checked: 0, hiddenAuto: 0, hiddenAi: 0, left: 0, more: false, off: null, error: null, costUsd: 0 }

/**
 * Один проход чистки: до CLEANUP_PER_PASS запросов. Модель не ответила —
 * её пачка остаётся непроверенной до следующего прохода; правила работают
 * и без модели. Один проход за раз — под арендой (8.12.2026): вторая вкладка
 * или перезагрузка посреди чистки звали модель на те же запросы ещё раз.
 * Что уже проверено, читается под арендой — иначе проход взял бы запросы,
 * которые только что проверил другой.
 */
export async function cleanupAiKnowledge(db: SupabaseClient, adminId: string | null, now = new Date()): Promise<AkCleanupResult> {
  const r = await aiLeased(db, AK_CLEAN_LEASE, () => cleanupPass(db, adminId, now))
  return r === 'busy' ? { ...EMPTY, off: 'busy' } : r
}

async function cleanupPass(db: SupabaseClient, adminId: string | null, now: Date): Promise<AkCleanupResult> {
  const empty: AkCleanupResult = { ...EMPTY }
  const k = await known(db)
  if (cleanupNotInstalled(k.error))
    return { ...empty, off: 'migration' }
  if (k.error)
    fail(k.error)
  const { phrases, titles } = await latestPhrases(db, true)
  const fresh = phrases.filter(p => !k.checked.has(p) && !k.stops.has(p))
  if (!fresh.length)
    return empty

  // Правила — по всем новым сразу: это бесплатно. Слово из названия своей страницы — запрос про
  // свой товар: «набор букв» ему не приговор («hzjj» — код модели), модели он не уходит
  const hidden: { phrase: string, source: 'auto' | 'ai', reason: string }[] = []
  const kept: { phrase: string, words: string[] }[] = []
  const toModel: string[] = []
  for (const p of fresh) {
    const reason = akJunkReason(p)
    const words = reason && reason !== AK_LETTERS_REASON ? [] : akPageWords(p, titles.get(p) ?? [])
    if (reason && !words.length)
      hidden.push({ phrase: p, source: 'auto', reason })
    else if (words.length)
      kept.push({ phrase: p, words })
    else
      toModel.push(p)
  }
  const ok: string[] = []

  // Модель — частые первыми, не больше прохода; денег нет — пропускаем
  const batch = toModel.slice(0, CLEANUP_PER_PASS)
  let off: AkCleanupResult['off'] = null
  let purse = 'бюджет агента на месяц'
  let failure: string | null = null
  const spent = { input: 0, output: 0, cost: 0 }
  let model: string | null = null
  if (batch.length) {
    const [agent, global] = await Promise.all([agentSpent(db, now), writerBudget(db, '', now)])
    const globalOut = global?.budgetUsd != null && global.spentUsd != null && global.spentUsd >= global.budgetUsd
    if (agent >= AGENT_BUDGET_USD || globalOut) {
      off = 'budget'
      if (globalOut)
        purse = 'общий бюджет ИИ'
    }
    else {
      const loaded = await loadTextAsk(db, { system: CLEANUP_PROMPT, schema: CLEANUP_SCHEMA as unknown as Record<string, unknown>, name: 'search_cleanup', what: 'проверять запросы' })
      if (!loaded) {
        off = 'key'
      }
      else {
        model = loaded.model
        for (let i = 0; i < batch.length && !failure; i += CLEANUP_PER_CALL) {
          const list = batch.slice(i, i + CLEANUP_PER_CALL)
          try {
            const reply = await loaded.ask(cleanupMessage(list.map(p => ({ phrase: p, pages: titles.get(p) }))))
            spent.input += reply.input
            spent.output += reply.output
            const flags = parseCleanupReply(reply.raw, list.length)
            list.forEach((p, n) => {
              const f = flags.get(n)
              if (f)
                hidden.push({ phrase: p, source: 'ai', reason: f.reason })
              else
                ok.push(p)
            })
          }
          catch (e) {
            failure = agentFailureText((await readFailure(e)).text, 'непроверенные агент возьмёт при следующем открытии страницы')
          }
        }
        spent.cost = aiRequestUsd(loaded.model, { input: spent.input, output: spent.output, cacheRead: 0, cacheWrite: 0 }) ?? 0
      }
    }
  }

  // Записать: спрятанное — в «Не использовать», всё проверенное — в checks
  if (hidden.length) {
    const { error } = await db.from('ai_knowledge_rules').upsert(
      hidden.map(h => ({ kind: 'stop', text: h.phrase, source: h.source, reason: h.reason.slice(0, 200), created_by: adminId })),
      { onConflict: 'kind,text', ignoreDuplicates: true },
    )
    if (error)
      fail(error)
  }
  const checks = [
    ...hidden.map(h => ({ phrase: h.phrase, verdict: 'stop', checked_by: h.source, reason: h.reason.slice(0, 200) })),
    ...ok.map(p => ({ phrase: p, verdict: 'ok', checked_by: 'ai', reason: null })),
    ...kept.map(x => ({ phrase: x.phrase, verdict: 'ok', checked_by: 'auto', reason: `в названии страницы: ${x.words.join(', ')}`.slice(0, 200) })),
  ]
  for (let i = 0; i < checks.length; i += PAGE) {
    const { error } = await db.from('ai_knowledge_checks').upsert(checks.slice(i, i + PAGE), { onConflict: 'phrase', ignoreDuplicates: true })
    if (error)
      fail(error)
  }

  if (spent.input || spent.output) {
    const { error } = await db.rpc('ai_usage_add', { p_model: model, p_input: spent.input, p_output: spent.output, p_posts: 0 })
    if (error && !['PGRST202', '42883'].includes(error.code ?? ''))
      console.error('[ai-agent] расход не записался:', error.message)
  }

  const hiddenAuto = hidden.filter(h => h.source === 'auto').length
  const hiddenAi = hidden.length - hiddenAuto
  const checked = hidden.length + ok.length + kept.length
  const left = fresh.length - checked
  const parts = [`проверено ${checked} ${plural(checked, 'запрос', 'запроса', 'запросов')}`]
  if (hiddenAuto)
    parts.push(`правилами убрано ${hiddenAuto}`)
  if (hiddenAi)
    parts.push(`ИИ убрал ${hiddenAi}`)
  if (kept.length)
    parts.push(`оставлено по названию страницы ${kept.length}`)
  if (off === 'budget')
    parts.push(`ИИ не спрашивали — кончился ${purse}`)
  if (off === 'key')
    parts.push('ИИ не спрашивали — нет ключа модели')
  if (failure)
    parts.push(`ИИ не ответил: ${failure}`)
  // Пустой проход без модели (нет ключа, денег) не пишем: страница зовёт чистку
  // при каждом открытии, журнал забился бы одинаковыми строками
  if (checked || failure) {
    await logEntry(db, {
      status: failure ? 'failed' : 'done',
      summary: `Чистка запросов: ${parts.join(', ')}`,
      details: {
        hidden: hidden.slice(0, 200).map(h => ({ phrase: h.phrase, by: h.source, reason: h.reason })),
        kept: kept.slice(0, 200).map(x => ({ phrase: x.phrase, words: x.words })),
      },
      model,
      input: spent.input,
      output: spent.output,
      cost: spent.cost,
      adminId,
    })
  }
  return { checked, hiddenAuto, hiddenAi, left, more: !failure && !off && ok.length + hiddenAi > 0 && left > 0, off, error: failure, costUsd: spent.cost }
}
