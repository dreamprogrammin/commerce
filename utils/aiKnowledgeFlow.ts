import { resultDueDay } from './aiAgentResults'
import { plural } from './restockOrder'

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
  result_at?: string | null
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
  /** Последний итог «поднял страницу» — когда проверен; null — таких нет */
  lastBetterAt: string | null
  /** Ключ Anthropic есть — без него агент не пишет (для робота, 7.12.2026); не передан — неизвестно */
  aiKey?: boolean
}

/** Сколько точек рисовать на шаге; остальные — «+N» */
export const AK_FLOW_DOTS = 12

const DAY = 86_400_000
const almatyDayOf = (d: Date) => new Date(d.getTime() + 5 * 3600_000).toISOString().slice(0, 10)
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY)

export function akFlow(rows: AkFlowRow[], opts: { today: number, perDay: number, resultsInstalled: boolean, aiKey?: boolean }, now = new Date()): AkFlow {
  const verdicts: Record<AkFlowVerdict, number> = { 'better': 0, 'same': 0, 'worse': 0, 'no-data': 0 }
  const review: AkFlowDot[] = []
  const wait: AkFlowDot[] = []
  const today = almatyDayOf(now)
  let lastBetterAt: string | null = null
  for (const r of rows) {
    if (r.status === 'pending') {
      review.push({ id: r.id, name: r.name, step: 'review' })
      continue
    }
    if (r.result_verdict) {
      verdicts[r.result_verdict]++
      if (r.result_verdict === 'better' && r.result_at && (!lastBetterAt || r.result_at > lastBetterAt))
        lastBetterAt = r.result_at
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
    lastBetterAt,
    ...(opts.aiKey === undefined ? {} : { aiKey: opts.aiKey }),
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

// ---------- робот агента (7.12.2026) ----------
// Владелец: «можно даже сделать анимационного робота»; на план — «да делай
// робота». Настроение — по живому состоянию агента, облачко — что он знает.

export type AkRobotMood = 'drink' | 'clean' | 'sleep' | 'happy' | 'wait' | 'ready'

export interface AkRobotState {
  /** Идёт налив из Google или Merchant */
  pouring: boolean
  /** Агент чистит запросы */
  cleaning: boolean
  aiKey: boolean | null
  spentUsd: number | null
  budgetUsd: number | null
  today: number
  perDay: number
  pending: number
  lastBetterAt: string | null
}

/** «Радуется» — неделю после итога «поднял страницу» */
export const AK_ROBOT_HAPPY_DAYS = 7

/**
 * Настроение: занят делом (пьёт, чистит) → не может писать (спит: нет ключа,
 * кончились деньги) → итог «поднял» за неделю → ждёт вашего одобрения →
 * сегодня всё написал (спит) → готов.
 */
export function akRobotMood(s: AkRobotState, now = new Date()): AkRobotMood {
  if (s.pouring)
    return 'drink'
  if (s.cleaning)
    return 'clean'
  if (s.aiKey === false || (s.spentUsd !== null && s.budgetUsd !== null && s.spentUsd >= s.budgetUsd))
    return 'sleep'
  if (s.lastBetterAt && now.getTime() - Date.parse(s.lastBetterAt) < AK_ROBOT_HAPPY_DAYS * DAY)
    return 'happy'
  if (s.pending > 0)
    return 'wait'
  if (s.today >= s.perDay)
    return 'sleep'
  return 'ready'
}

const usd = (n: number) => `$${n.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const n = (v: number) => v.toLocaleString('ru-RU')

/** Что говорит робот: настроение одной фразой, потом что знает и сколько сделал */
export function akRobotSay(s: AkRobotState, mood: AkRobotMood, know: { phrases: number, shopping: number | null, rules: number, examples: number }): string[] {
  const line = {
    drink: 'Пью свежие данные из Google — сейчас узнаю больше.',
    clean: 'Разбираю новые запросы: мусор и чужие магазины — в «Не использовать».',
    sleep: s.aiKey === false
      ? 'Сплю: нет ключа ИИ — без него не пишу. Ключ — на странице «Модели ИИ».'
      : s.spentUsd !== null && s.budgetUsd !== null && s.spentUsd >= s.budgetUsd
        ? 'Сплю: деньги на этот месяц кончились. Проснусь первого числа.'
        : `Сплю: на сегодня всё — написал ${s.today} из ${s.perDay}. Завтра продолжу.`,
    happy: 'Ура! Мой текст поднял страницу в Google — беру его в образцы.',
    wait: `Жду вас: ${n(s.pending)} ${plural(s.pending, 'черновик', 'черновика', 'черновиков')} на одобрении.`,
    ready: 'Готов писать: открою очередь, когда вы зайдёте в админку.',
  }[mood]
  const parts = [`${n(know.phrases)} ${plural(know.phrases, 'запрос', 'запроса', 'запросов')} из Google`]
  if (know.shopping !== null)
    parts.push(`${n(know.shopping)} ${plural(know.shopping, 'товар', 'товара', 'товаров')} из «Покупок»`)
  parts.push(`${n(know.rules)} ${plural(know.rules, 'ваше правило', 'ваших правила', 'ваших правил')}`, `${n(know.examples)} ${plural(know.examples, 'образец', 'образца', 'образцов')}`)
  const out = [line, `Я знаю ${parts.join(', ')}.`]
  const money = s.spentUsd !== null && s.budgetUsd !== null ? `, потратил ${usd(s.spentUsd)} из ${usd(s.budgetUsd)} за месяц` : ''
  out.push(`Сегодня написал ${s.today} из ${s.perDay}${money}.`)
  return out
}
