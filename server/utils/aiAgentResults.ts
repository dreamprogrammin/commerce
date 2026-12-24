import type { SupabaseClient } from '@supabase/supabase-js'
import type { DraftKind, QueuePhrase } from '~/utils/aiAgentDrafts'
import type { AgentResult, AgentResultData, AgentResultsState, DayRow, ResultExample, ResultVerdict } from '~/utils/aiAgentResults'
import { agentDayStart } from '~/utils/aiAgentDrafts'
import { pickExamples, RESULT_EXAMPLE_DAYS, resultDue, resultDueDay, resultExamplesBlock, RESULTS_PER_RUN, resultVerdict, resultWindows, VERDICT_LABEL, windowSum } from '~/utils/aiAgentResults'
import { plural } from '~/utils/restockOrder'
import { scPath } from '~/utils/searchConsole'
import { logEntry } from './aiKnowledgeCleanup'
import { ScAccessError, searchConsoleKey, searchConsolePageDays, searchConsoleSite, searchConsoleSiteDays } from './searchConsole'

/*
 * Агент «Прокачать ИИ», шаг 3 (7.12.2026): проверка результата одобренных
 * текстов по Search Console и образцы для задания модели. Модель не зовётся —
 * проверка бесплатная. Миграции 20261207120000 нет — шага нет, остальное
 * работает как раньше.
 */

type DbError = { code?: string, message: string } | null

/** Колонок результата нет — миграция 20261207120000 не применена */
export function resultsNotInstalled(error: DbError | undefined): boolean {
  return error?.code === '42703' || /column \S*result\S* does not exist/.test(error?.message ?? '')
}

interface ResultRow {
  id: number | string
  page_kind: DraftKind
  product_id: string | null
  category_id: string | null
  page: string
  after: Record<string, string>
  queries: QueuePhrase[] | null
  decided_at: string
  result: AgentResultData | null
  result_verdict: ResultVerdict | null
  result_at: string | null
}

const COLUMNS = 'id, page_kind, product_id, category_id, page, after, queries, decided_at, result, result_verdict, result_at'

function fail(error: { message: string }): never {
  throw createError({ statusCode: 500, message: error.message })
}

function toDays(rows: { keys?: string[], clicks?: number, impressions?: number, position?: number }[]): DayRow[] {
  return rows.map(r => ({ date: r.keys?.[0] ?? '', clicks: r.clicks ?? 0, impressions: r.impressions ?? 0, position: r.position ?? 0 }))
}

/** Названия страниц черновиков */
async function names(db: SupabaseClient, rows: ResultRow[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  const products = [...new Set(rows.map(r => r.product_id).filter(Boolean))] as string[]
  const categories = [...new Set(rows.map(r => r.category_id).filter(Boolean))] as string[]
  for (let i = 0; i < products.length; i += 100) {
    const { data } = await db.from('products').select('id, name').in('id', products.slice(i, i + 100))
    for (const p of data ?? [])
      out.set(p.id, p.name)
  }
  if (categories.length) {
    const { data } = await db.from('categories').select('id, name').in('id', categories)
    for (const c of data ?? [])
      out.set(c.id, c.name)
  }
  return out
}

/** Пропуск пишем в журнал раз в день: проверку зовёт каждое открытие админки */
async function logOnce(db: SupabaseClient, now: Date, status: 'skipped' | 'failed', summary: string, adminId: string | null) {
  const { data } = await db.from('ai_agent_log').select('id').eq('task', 'result').eq('summary', summary).gte('at', agentDayStart(now)).limit(1)
  if (!data?.length)
    await logEntry(db, { task: 'result', status, summary, adminId })
}

export interface ResultsRun {
  /** Миграции нет */
  installed: boolean
  checked: number
  /** Ключа Search Console нет */
  key: boolean
}

/**
 * Проверить одобренные черновики, у которых окно «после» уже есть в Search
 * Console: по запросу к Google на страницу и один — на весь сайт. Не больше
 * RESULTS_PER_RUN за проход; два прохода разом пишут одно и то же — запись
 * только туда, где результата ещё нет.
 */
export async function runAgentResults(db: SupabaseClient, adminId: string | null, now = new Date()): Promise<ResultsRun> {
  const { data, error } = await db.from('ai_agent_drafts').select(COLUMNS).eq('status', 'approved').is('result_at', null).order('decided_at').limit(200)
  if (resultsNotInstalled(error))
    return { installed: false, checked: 0, key: false }
  if (error)
    fail(error)
  const due = ((data ?? []) as ResultRow[]).filter(r => r.decided_at && resultDue(r.decided_at, now)).slice(0, RESULTS_PER_RUN)
  if (!due.length)
    return { installed: true, checked: 0, key: true }

  const key = await searchConsoleKey(db)
  if (!key || key === 'not-installed') {
    await logOnce(db, now, 'skipped', `Проверка результата: ${due.length} ${plural(due.length, 'текст ждёт', 'текста ждут', 'текстов ждут')} — нет ключа Search Console`, adminId)
    return { installed: true, checked: 0, key: false }
  }

  const windows = due.map(r => resultWindows(r.decided_at))
  const from = windows.map(w => w.before.start).sort()[0]!
  const to = windows.map(w => w.after.end).sort().at(-1)!
  let site: string
  let siteDays: DayRow[]
  try {
    site = await searchConsoleSite(key)
    siteDays = toDays(await searchConsoleSiteDays(key, site, from, to))
  }
  catch (e) {
    await logOnce(db, now, 'failed', `Проверка результата: ${e instanceof ScAccessError ? e.message : 'Search Console не ответил — проверю при следующем открытии'}`.slice(0, 500), adminId)
    return { installed: true, checked: 0, key: true }
  }

  const name = await names(db, due)
  const lines: string[] = []
  const tally: Record<ResultVerdict, number> = { 'better': 0, 'same': 0, 'worse': 0, 'no-data': 0 }
  let checked = 0
  for (const [i, r] of due.entries()) {
    const w = windows[i]!
    let days: DayRow[]
    try {
      const rows = await searchConsolePageDays(key, site, w.before.start, w.after.end, r.page)
      // «Содержит» ловит и /catalog/x-2 у /catalog/x — берём только свою страницу
      days = toDays(rows.filter(row => scPath(row.keys?.[1] ?? '') === r.page))
    }
    catch {
      continue
    }
    const result: AgentResultData = {
      before: { ...w.before, ...windowSum(days, w.before) },
      after: { ...w.after, ...windowSum(days, w.after) },
      site: { before: windowSum(siteDays, w.before), after: windowSum(siteDays, w.after) },
    }
    const verdict = resultVerdict(result)
    const { data: saved, error: saveError } = await db.from('ai_agent_drafts')
      .update({ result, result_verdict: verdict, result_at: now.toISOString() })
      .eq('id', r.id)
      .is('result_at', null)
      .select('id')
    if (saveError)
      fail(saveError)
    if (!saved?.length)
      continue
    checked++
    tally[verdict]++
    const targetId = (r.page_kind === 'product' ? r.product_id : r.category_id)!
    lines.push(`«${name.get(targetId) ?? r.page}» — ${VERDICT_LABEL[verdict].toLowerCase()}`)
  }
  if (checked) {
    const parts = (Object.keys(tally) as ResultVerdict[]).filter(v => tally[v]).map(v => `${VERDICT_LABEL[v].toLowerCase()} — ${tally[v]}`)
    await logEntry(db, {
      task: 'result',
      status: 'done',
      summary: `Проверено через 4 недели: ${checked} — ${parts.join(', ')}. ${lines.join('; ')}`.slice(0, 500),
      adminId,
    })
  }
  return { installed: true, checked, key: true }
}

/** Блок образцов для задания модели: сработавшие тексты того же вида страниц */
export async function agentExamplesBlock(db: SupabaseClient, kind: DraftKind, now = new Date()): Promise<string> {
  const since = new Date(now.getTime() - RESULT_EXAMPLE_DAYS * 86_400_000).toISOString()
  const { data, error } = await db.from('ai_agent_drafts').select(COLUMNS).eq('status', 'approved').eq('page_kind', kind).eq('result_verdict', 'better').gte('result_at', since).order('result_at', { ascending: false }).limit(20)
  if (resultsNotInstalled(error))
    return ''
  if (error)
    fail(error)
  const rows = (data ?? []) as ResultRow[]
  if (!rows.length)
    return ''
  const name = await names(db, rows)
  const all: ResultExample[] = rows.map(r => ({
    kind: r.page_kind,
    name: name.get((r.page_kind === 'product' ? r.product_id : r.category_id)!) ?? r.page,
    queries: r.queries ?? [],
    after: r.after,
    result: r.result!,
  }))
  return resultExamplesBlock(pickExamples(all, kind))
}

/** «На одобрение» → «Результат через 4 недели». null — миграции нет */
export async function agentResultsState(db: SupabaseClient): Promise<AgentResultsState | null> {
  const [checked, waiting, key] = await Promise.all([
    db.from('ai_agent_drafts').select(COLUMNS).eq('status', 'approved').not('result_at', 'is', null).order('result_at', { ascending: false }).limit(30),
    db.from('ai_agent_drafts').select('decided_at').eq('status', 'approved').is('result_at', null).order('decided_at').limit(500),
    searchConsoleKey(db),
  ])
  if (resultsNotInstalled(checked.error) || resultsNotInstalled(waiting.error))
    return null
  for (const r of [checked, waiting]) {
    if (r.error)
      fail(r.error)
  }
  const rows = (checked.data ?? []) as ResultRow[]
  const name = await names(db, rows)
  const wait = (waiting.data ?? []) as { decided_at: string | null }[]
  const first = wait.find(w => w.decided_at)?.decided_at
  return {
    checked: rows.map((r): AgentResult => {
      const targetId = (r.page_kind === 'product' ? r.product_id : r.category_id)!
      return {
        draftId: Number(r.id),
        kind: r.page_kind,
        targetId,
        name: name.get(targetId) ?? r.page,
        page: r.page,
        decidedAt: r.decided_at,
        checkedAt: r.result_at!,
        verdict: r.result_verdict!,
        result: r.result!,
      }
    }),
    waiting: wait.length,
    nextDay: first ? resultDueDay(first) : null,
    key: Boolean(key && key !== 'not-installed'),
  }
}
