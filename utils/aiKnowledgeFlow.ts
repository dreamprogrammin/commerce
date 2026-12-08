import { resultDueDay } from './aiAgentResults'

/*
 * «Прокачать ИИ», схема «Как это работает» (7 декабря 2026). Владелец: «не ясно
 * как работает база знаний … как работает серч консоль и датафорсео … нарисовать
 * типа канистры с данными»; «давай вперёд» на план: три канистры наливают склад
 * знаний, ниже дорога одного текста с живыми цифрами.
 *
 * Здесь — дорога: где сейчас тексты агента (ждут одобрения, ждут итога, итог).
 */

export type AkFlowVerdict = 'better' | 'same' | 'worse' | 'no-data'

export interface AkFlowRow {
  id: number
  status: 'pending' | 'approved'
  name: string
  decided_at: string | null
  result_verdict: AkFlowVerdict | null
}

/** Текст в пути — точка на дороге */
export interface AkFlowDot {
  id: number
  name: string
  /** review — ждёт вашего одобрения; wait — на сайте, ждёт итога */
  step: 'review' | 'wait'
  /** Для wait: прошло дней из days и когда итог */
  passed?: number
  days?: number
  dueDay?: string
}

export interface AkFlow {
  /** Ждут одобрения */
  pending: number
  /** Одобрено всего */
  approved: number
  /** Одобренные без итога */
  waiting: number
  /** Итог есть: поднял / без изменений / опустилась / мало показов */
  verdicts: Record<AkFlowVerdict, number>
  /** Ближайший итог */
  nextDay: string | null
  /** Написано сегодня и сколько можно в день */
  today: number
  perDay: number
  /** Тексты в пути: ждущие одобрения, потом ждущие итога — ближайшие первыми */
  dots: AkFlowDot[]
  /** Колонок результата нет (миграция 20261207120000) — итогов не видно */
  resultsInstalled: boolean
}

/** Сколько точек рисовать на шаге; остальные — «+N» */
export const AK_FLOW_DOTS = 12

const DAY = 86_400_000
const almatyDayOf = (d: Date) => new Date(d.getTime() + 5 * 3600_000).toISOString().slice(0, 10)
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY)

export function akFlow(rows: AkFlowRow[], opts: { today: number, perDay: number, resultsInstalled: boolean }, now = new Date()): AkFlow {
  const verdicts: Record<AkFlowVerdict, number> = { 'better': 0, 'same': 0, 'worse': 0, 'no-data': 0 }
  const review: AkFlowDot[] = []
  const wait: AkFlowDot[] = []
  const today = almatyDayOf(now)
  for (const r of rows) {
    if (r.status === 'pending') {
      review.push({ id: r.id, name: r.name, step: 'review' })
      continue
    }
    if (r.result_verdict) {
      verdicts[r.result_verdict]++
      continue
    }
    if (!r.decided_at)
      continue
    const start = almatyDayOf(new Date(r.decided_at))
    const dueDay = resultDueDay(r.decided_at)
    const days = daysBetween(start, dueDay)
    wait.push({ id: r.id, name: r.name, step: 'wait', passed: Math.min(Math.max(daysBetween(start, today), 0), days), days, dueDay })
  }
  review.sort((a, b) => b.id - a.id)
  wait.sort((a, b) => a.dueDay!.localeCompare(b.dueDay!) || a.id - b.id)
  return {
    pending: review.length,
    approved: rows.filter(r => r.status === 'approved').length,
    waiting: wait.length,
    verdicts,
    nextDay: wait[0]?.dueDay ?? null,
    today: opts.today,
    perDay: opts.perDay,
    dots: [...review, ...wait],
    resultsInstalled: opts.resultsInstalled,
  }
}

/**
 * Уровень канистры Search Console — свежесть: полная сразу после налива, за
 * 7 дней опускается до четверти и дальше не ниже. Сколько запросов — число под ней.
 */
export function akFreshLevel(at: string | null | undefined, now = new Date()): number {
  if (!at)
    return 0
  const days = Math.max(0, (now.getTime() - Date.parse(at)) / DAY)
  return Math.max(0.25, 1 - 0.75 * Math.min(days, 7) / 7)
}
