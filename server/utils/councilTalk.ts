import type Anthropic from '@anthropic-ai/sdk'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { CouncilConclusion, CouncilFact, CouncilHistory, CouncilMessage, CouncilSeatId, CouncilSpeaker, CouncilState, CouncilTurn } from '~/utils/council'
import { aiRequestUsd } from '~/utils/aiCost'
import {
  afterHostTalk,
  COUNCIL_ANSWER_SCHEMA,
  COUNCIL_BUDGET_USD,
  COUNCIL_CONCLUDE_SCHEMA,
  COUNCIL_HOST_SCHEMA,
  councilAgentSystem,
  councilFactIndex,
  councilHistoryText,
  councilHostSystem,
  councilReportsText,
  councilSummary,
  councilTalkText,
  councilVerdict,
  nextCouncilTurn,
  realRefs,
} from '~/utils/council'
import { claudeFor } from './contentWriter'
import { councilNotInstalled, councilPlanReady, councilSpent, toConclusion } from './council'
import { writerBudget } from './usageMeters'

/**
 * «Совет», шаг 2 (18.12.2026): Главный ведёт, живые реплики. Каждую реплику
 * просит страница (POST /api/admin/council/step) — пока владелец на ней.
 * Ушёл — реплик никто не просит: совет на паузе; вернулся — следующая.
 * Одна реплика — один вызов модели от имени своего агента со своим докладом.
 * Правила (сколько кругов и реплик, когда итог) — utils/council.ts.
 */

const STEP_TIMEOUT_MS = 60_000
/** Пока модель пишет реплику, вторая вкладка не шлёт свою */
const LOCK_MS = 90_000
const MAX_TOKENS = 1500

function fail(error: { message: string }): never {
  throw createError({ statusCode: 500, message: error.message })
}

function talkMissing(error: { code?: string, message?: string } | null): boolean {
  return councilNotInstalled(error) || error?.code === '42703' || /column .* does not exist|could not find the .* column/i.test(error?.message ?? '')
}
const TALK_MIGRATION = 'Сначала миграция 20261218140000_ai_council_talk (CI «Миграции Supabase», APPLY)'

/** «Начать совет» — только владелец, только собранный */
export async function startCouncil(db: SupabaseClient, id: number, now = new Date()): Promise<void> {
  const spent = await councilSpent(db, now)
  if (spent >= COUNCIL_BUDGET_USD)
    throw createError({ statusCode: 409, message: `Бюджет совета на месяц кончился: потрачено $${spent.toFixed(2)} из $${COUNCIL_BUDGET_USD}` })
  const r = await db.from('ai_council_meetings').update({ status: 'running', started_at: now.toISOString(), last_turn_at: now.toISOString() }).eq('id', id).eq('status', 'gathered').select('id')
  if (talkMissing(r.error))
    throw createError({ statusCode: 409, message: TALK_MIGRATION })
  if (r.error)
    fail(r.error)
  if (!r.data?.length)
    throw createError({ statusCode: 409, message: 'Этот совет уже начат или закрыт' })
}

/** Ответы владельца на прошлые выводы и темы, перенесённые на прошлом совете */
async function councilHistory(db: SupabaseClient, meetingId: number): Promise<CouncilHistory> {
  const [decided, prev] = await Promise.all([
    db.from('ai_council_conclusions').select('text, status').in('status', ['done', 'rejected']).order('decided_at', { ascending: false }).limit(30),
    db.from('ai_council_meetings').select('id').in('status', ['done', 'postponed']).lt('id', meetingId).order('id', { ascending: false }).limit(1).maybeSingle(),
  ])
  if (decided.error)
    fail(decided.error)
  if (prev.error)
    fail(prev.error)
  let postponed: string[] = []
  if (prev.data) {
    const p = await db.from('ai_council_conclusions').select('text').eq('meeting_id', prev.data.id).eq('kind', 'postponed')
    if (p.error)
      fail(p.error)
    postponed = (p.data ?? []).map(r => r.text)
  }
  return { decided: (decided.data ?? []) as CouncilHistory['decided'], postponed }
}

interface Reply<T> { data: T, usd: number, spec: string }

/** Один вызов модели с JSON-ответом по схеме; расход — в общий журнал ИИ */
async function ask<T>(db: SupabaseClient, system: string, user: string, schema: object): Promise<Reply<T>> {
  const claude = await claudeFor(db, STEP_TIMEOUT_MS)
  let reply: Anthropic.Message
  try {
    reply = await claude.client.messages.create({
      model: claude.model,
      max_tokens: MAX_TOKENS,
      system,
      output_config: { format: { type: 'json_schema', schema: schema as any }, ...(claude.effort ? { effort: 'low' as const } : {}) },
      messages: [{ role: 'user', content: user }],
    })
  }
  catch {
    // Текст провайдера не отдаём: в нём бывает кусок ключа
    throw createError({ statusCode: 502, message: 'Модель не ответила — нажмите «Продолжить»' })
  }
  const u = reply.usage
  const usd = aiRequestUsd(claude.spec, { input: u.input_tokens, output: u.output_tokens, cacheWrite: u.cache_creation_input_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0 }) ?? 0
  const input = u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0)
  const logged = await db.rpc('ai_usage_add', { p_model: claude.spec, p_input: input, p_output: u.output_tokens, p_posts: 0 })
  if (logged.error && !['PGRST202', '42883'].includes(logged.error.code ?? ''))
    console.error('[council] расход не записался:', logged.error.message)
  const block = reply.content.find(b => b.type === 'text')
  if (reply.stop_reason === 'refusal' || !block || block.type !== 'text')
    throw Object.assign(createError({ statusCode: 502, message: 'Модель не ответила по делу — нажмите «Продолжить»' }), { usd })
  try {
    return { data: JSON.parse(block.text) as T, usd, spec: claude.spec }
  }
  catch {
    throw Object.assign(createError({ statusCode: 502, message: 'Модель ответила не по форме — нажмите «Продолжить»' }), { usd })
  }
}

export interface StepResult { done: boolean, turn: CouncilTurn['kind'] | 'budget' }

/**
 * Следующая реплика совета. Занята другой вкладкой — 409 «busy», страница
 * подождёт. Кончились деньги совета или общий бюджет ИИ — совет закрывается
 * «перенесённым» без вызова модели.
 */
export async function stepCouncil(db: SupabaseClient, id: number, now = new Date()): Promise<StepResult> {
  // Замок — по числу строк: PostgREST проверяет вернувшуюся строку тем же
  // фильтром, и с новым lock_until она под «or» уже не подходит — ответ пустой
  const lock = await db.from('ai_council_meetings')
    .update({ lock_until: new Date(now.getTime() + LOCK_MS).toISOString() }, { count: 'exact' })
    .eq('id', id)
    .eq('status', 'running')
    .or(`lock_until.is.null,lock_until.lt.${now.toISOString()}`)
  if (talkMissing(lock.error))
    throw createError({ statusCode: 409, message: TALK_MIGRATION })
  if (lock.error)
    fail(lock.error)
  const cur = await db.from('ai_council_meetings').select('*').eq('id', id).maybeSingle()
  if (cur.error)
    fail(cur.error)
  if (!cur.data)
    throw createError({ statusCode: 404, message: 'Совет не найден' })
  if (!lock.count) {
    if (cur.data.status !== 'running')
      return { done: true, turn: 'conclude' }
    throw createError({ statusCode: 409, message: 'busy' })
  }
  const m = cur.data

  let spentNow = 0
  const release = async (patch: Record<string, unknown> = {}) => {
    const r = await db.from('ai_council_meetings').update({ ...patch, lock_until: null, cost_usd: Number(m.cost_usd) + spentNow }).eq('id', id)
    if (r.error)
      fail(r.error)
  }

  try {
    const [msgs, monthSpent, global] = await Promise.all([
      db.from('ai_council_messages').select('*').eq('meeting_id', id).order('id'),
      councilSpent(db, now),
      writerBudget(db, '', now),
    ])
    if (msgs.error)
      fail(msgs.error)
    const messages = (msgs.data ?? []) as (CouncilMessage & { addressee: CouncilSeatId | null })[]
    const reports = messages.filter(x => x.kind === 'report') as { speaker: CouncilSpeaker, body: string, facts: CouncilFact[] }[]
    const index = councilFactIndex(reports)

    const globalOut = global?.budgetUsd != null && global.spentUsd != null && global.spentUsd >= global.budgetUsd
    if (monthSpent >= COUNCIL_BUDGET_USD || globalOut) {
      const why = globalOut ? 'кончился общий бюджет ИИ' : `кончился бюджет совета на месяц ($${COUNCIL_BUDGET_USD})`
      await release({ status: 'postponed', finished_at: now.toISOString(), summary: `Перенесено: ${why}.` })
      return { done: true, turn: 'budget' }
    }

    const state: CouncilState = { round: m.round, turns: m.turns, queue: Array.isArray(m.queue) ? m.queue : [], concluding: m.concluding, costUsd: Number(m.cost_usd) }
    const turn = nextCouncilTurn(state)
    const reportsAll = councilReportsText(reports)
    const talk = councilTalkText(messages)
    const save = async (rows: Record<string, unknown>[]) => {
      const r = await db.from('ai_council_messages').insert(rows.map(row => ({ meeting_id: id, ...row })))
      if (r.error)
        fail(r.error)
    }

    if (turn.kind === 'answer') {
      const user = [`Твой доклад:\n${councilReportsText(reports, turn.to)}`, talk && `Разговор на совете:\n${talk}`, `Вопрос Главного тебе: ${turn.question}`].filter(Boolean).join('\n\n')
      const r = await ask<{ say: string, refs: { label: string }[] }>(db, councilAgentSystem(turn.to), user, COUNCIL_ANSWER_SCHEMA)
      spentNow += r.usd
      await save([{ speaker: turn.to, kind: 'answer', body: String(r.data.say ?? '').trim().slice(0, 4000) || 'Нечего добавить.', refs: realRefs(r.data.refs, index, turn.to), model: r.spec, cost_usd: r.usd }])
      await release({ turns: state.turns + 1, queue: state.queue.slice(1), last_turn_at: new Date().toISOString() })
      return { done: false, turn: 'answer' }
    }

    const history = councilHistoryText(await councilHistory(db, id))
    const user = [`Доклады агентов:\n${reportsAll}`, talk && `Разговор на совете:\n${talk}`, `Решения владельца на прошлых советах:\n${history}`].filter(Boolean).join('\n\n')

    if (turn.kind === 'open' || turn.kind === 'review') {
      const r = await ask<{ say: string, questions: { to: string, question: string }[] }>(db, councilHostSystem(turn.kind), user, COUNCIL_HOST_SCHEMA)
      spentNow += r.usd
      const next = afterHostTalk(state, r.data.questions ?? [])
      await save([
        { speaker: 'host', kind: 'note', addressee: null, body: String(r.data.say ?? '').trim().slice(0, 4000) || 'Продолжаем.', model: r.spec, cost_usd: r.usd },
        ...next.queue.map(q => ({ speaker: 'host', kind: 'question', addressee: q.to, body: q.question, model: null, cost_usd: 0 })),
      ])
      await release({ turns: state.turns + 1, round: next.round, queue: next.queue, concluding: next.concluding, last_turn_at: new Date().toISOString() })
      return { done: false, turn: turn.kind }
    }

    // Итог
    const r = await ask<{ say: string, conclusions: any[], postponed: any[], owner: any[] }>(db, councilHostSystem('conclude'), user, COUNCIL_CONCLUDE_SCHEMA)
    spentNow += r.usd
    const v = councilVerdict(r.data, index)
    await save([{ speaker: 'host', kind: 'conclusion', body: String(r.data.say ?? '').trim().slice(0, 4000) || 'Подводим итог.', model: r.spec, cost_usd: r.usd }])
    // Поля у всех строк одни и те же: пачкой PostgREST ставит недостающим NULL, а не DEFAULT
    // title — только когда колонка есть: превью собирается раньше, чем применят миграцию
    const titled = councilPlanReady(m)
    const rows = [
      ...v.actions.map(a => ({ meeting_id: id, kind: 'action', text: a.text, why: null, refs: a.refs, ...(titled && { title: a.title }) })),
      ...v.postponed.map(p => ({ meeting_id: id, kind: 'postponed', text: p.text, why: p.why || null, refs: [], ...(titled && { title: null }) })),
      ...v.owner.map(p => ({ meeting_id: id, kind: 'owner', text: p.text, why: p.why || null, refs: [], ...(titled && { title: null }) })),
    ]
    if (rows.length) {
      const c = await db.from('ai_council_conclusions').insert(rows)
      if (c.error)
        fail(c.error)
    }
    await release({
      turns: state.turns + 1,
      queue: [],
      status: v.actions.length ? 'done' : 'postponed',
      finished_at: new Date().toISOString(),
      summary: councilSummary(v, turn.forced),
      last_turn_at: new Date().toISOString(),
    })
    return { done: true, turn: 'conclude' }
  }
  catch (e: any) {
    // Деньги за неудачный ответ всё равно ушли — в счёт совета
    spentNow += Number(e?.usd ?? 0)
    await release().catch(() => {})
    throw e
  }
}

/** Открытые выводы — для «Умного закупа» */
export async function openConclusions(db: SupabaseClient): Promise<{ installed: boolean, items: CouncilConclusion[] }> {
  const r = await db.from('ai_council_conclusions').select('*').eq('status', 'open').in('kind', ['action', 'owner']).order('created_at', { ascending: false }).limit(20)
  if (councilNotInstalled(r.error))
    return { installed: false, items: [] }
  if (r.error)
    fail(r.error)
  return {
    installed: true,
    items: (r.data ?? []).map(toConclusion),
  }
}

/** «Сделано» / «Не то» */
export async function decideConclusion(db: SupabaseClient, id: number, status: 'done' | 'rejected', adminId: string | null): Promise<void> {
  const r = await db.from('ai_council_conclusions').update({ status, decided_at: new Date().toISOString(), decided_by: adminId }).eq('id', id).eq('status', 'open').select('id')
  if (councilNotInstalled(r.error))
    throw createError({ statusCode: 409, message: TALK_MIGRATION })
  if (r.error)
    fail(r.error)
  if (!r.data?.length)
    throw createError({ statusCode: 404, message: 'Вывод не найден или уже отмечен' })
}

const PLAN_REFUSAL: Record<string, [number, string]> = {
  missing: [404, 'Совет не найден'],
  closed: [409, 'Этот совет уже закрыт — обновите страницу'],
  foreign: [400, 'В плане чужой пункт — обновите страницу'],
  empty: [400, 'Одобрять нечего: сняты все пункты'],
}

/** План дня целиком: «Одобрить», «Не делать», «Вернуть план» — одной функцией базы, всё или ничего */
export async function planCouncil(db: SupabaseClient, id: number, reject: number[], approve: boolean, adminId: string | null): Promise<void> {
  const r = await db.rpc('council_plan', { p_id: id, p_reject: reject, p_approve: approve, p_admin: adminId })
  if (['PGRST202', '42883'].includes(r.error?.code ?? ''))
    throw createError({ statusCode: 409, message: 'Сначала миграция 20261224120000_ai_council_plan (CI «Миграции Supabase», APPLY)' })
  if (r.error)
    fail(r.error)
  if (r.data !== 'ok') {
    const [statusCode, message] = PLAN_REFUSAL[r.data as string] ?? [500, 'План не сохранился']
    throw createError({ statusCode, message })
  }
}
