import type { SupabaseClient } from '@supabase/supabase-js'
import type { SerpCheck } from '~/utils/serpCheck'
import { agentDayStart } from '~/utils/aiAgentDrafts'
import { BUY_TASKS } from '~/utils/buyTeam'
import { SERP_FAILS_PER_DAY, SERP_PER_DAY } from '~/utils/serpCheck'
import { logEntry } from './aiKnowledgeCleanup'
import { serpCheckPhrase, serpFreshCheck } from './serpCheck'

/*
 * Описатель «открывает глаза» (14.12.2026). Владелец: «для писателя нужно ещё
 * дать возможность открыть глаза через DataForSEO; на данный момент денег туда
 * нет, но в будущем я пополню — нужно, чтобы писатель это учитывал. А пока то,
 * что есть в базе знаний, оттуда брать».
 *
 * Нет свежей выдачи по виду товара — Описатель смотрит её сам, перед текстом:
 * в общий с Оценщиком лимит 10 выдач в день ($0,002 за выдачу, баланс
 * DataForSEO), ждёт не дольше 20 с. DataForSEO сказал «нет денег» — до конца
 * дня туда не ходит: отказ в журнале агента виден и Оценщику, и Описателю.
 * Пополнят счёт — со следующего дня всё само.
 */

const EYES_WAIT_MS = 20_000
const NO_MONEY = /не хватает денег/

export type EyesStatus
  /** Выдача уже была свежей (30 дней) */
  = | 'fresh'
  /** Посмотрел сейчас */
    | 'checked'
  /** На счёте DataForSEO нет денег — сегодня или только что */
    | 'no_money'
  /** Ключа DataForSEO нет или выдачи ещё нет в базе (миграция) */
    | 'off'
  /** Лимит выдач на сегодня выбран или DataForSEO сегодня сбоит */
    | 'limit'
  /** Не ответил вовремя или ошибся */
    | 'failed'
  /** Вида товара нет — смотреть нечего */
    | 'none'

export interface WriterEyes {
  status: EyesStatus
  serp: SerpCheck | null
}

/** Отказы выдачи за сегодня — по журналу агента; журнала нет — как будто отказов не было */
async function serpToday(db: SupabaseClient, now: Date): Promise<{ done: number, failed: number, noMoney: boolean }> {
  const { data, error } = await db.from('ai_agent_log').select('status, summary').eq('task', BUY_TASKS.serp).gte('at', agentDayStart(now))
  if (error)
    return { done: 0, failed: 0, noMoney: false }
  const rows = (data ?? []) as { status: string, summary: string }[]
  return {
    done: rows.filter(r => r.status === 'done').length,
    failed: rows.filter(r => r.status === 'failed').length,
    noMoney: rows.some(r => r.status === 'failed' && NO_MONEY.test(r.summary)),
  }
}

export async function writerEyes(db: SupabaseClient, kind: string | null, adminId: string | null = null, now = new Date()): Promise<WriterEyes> {
  if (!kind)
    return { status: 'none', serp: null }
  const fresh = await serpFreshCheck(db, kind, now)
  if (fresh)
    return { status: 'fresh', serp: fresh }
  const today = await serpToday(db, now)
  if (today.noMoney)
    return { status: 'no_money', serp: null }
  if (today.done >= SERP_PER_DAY || today.failed >= SERP_FAILS_PER_DAY)
    return { status: 'limit', serp: null }
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<'late'>((resolve) => {
    timer = setTimeout(resolve, EYES_WAIT_MS, 'late')
  })
  // Не дождались — выдача всё равно сохранится, когда DataForSEO ответит: пригодится следующему тексту
  const checking = serpCheckPhrase(db, kind, adminId, now).then(
    async (check) => {
      await logEntry(db, {
        task: BUY_TASKS.serp,
        status: 'done',
        summary: `«${check.phrase}»: в Google из ${check.total} — магазинов ${check.shops} (смотрел Описатель)`,
        details: { phrase: check.phrase, total: check.total, shops: check.shops, dataforseo_usd: check.cost, by: 'writer' },
        adminId,
      })
      return check
    },
    async (e: { statusCode?: number, message?: string }) => {
      const message = e?.message ?? String(e)
      // Нет ключа или таблицы — не сбой DataForSEO: в журнал не пишем, лимит отказов не тратим
      if (e?.statusCode === 400 || e?.statusCode === 409)
        return 'off' as const
      await logEntry(db, { task: BUY_TASKS.serp, status: 'failed', summary: message, details: { phrase: kind, by: 'writer' }, adminId })
      return NO_MONEY.test(message) ? 'no_money' as const : 'failed' as const
    },
  )
  const r = await Promise.race([checking, late]).finally(() => clearTimeout(timer))
  if (r === 'late')
    return { status: 'failed', serp: null }
  if (typeof r === 'string')
    return { status: r, serp: null }
  return { status: 'checked', serp: r }
}
