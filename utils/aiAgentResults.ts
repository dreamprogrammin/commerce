import type { DraftKind, QueuePhrase } from '~/utils/aiAgentDrafts'
import { plainText } from '~/utils/aiAgentDrafts'
import { AK_LAG_DAYS } from '~/utils/aiKnowledge'
import { scShiftDay } from '~/utils/searchConsole'

/*
 * Агент «Прокачать ИИ», шаг 3 (7.12.2026): проверка результата. Через 4 недели
 * после одобрения — место и клики страницы в Google до и после. Тексты,
 * которые подняли страницу, — образцы для следующих заданий модели.
 */

/** Окно «до» и «после» — по 28 дней */
export const RESULT_WINDOW_DAYS = 28
/** Google переобходит страницу не сразу: первые дни после одобрения не в счёт */
export const RESULT_SETTLE_DAYS = 3
/** Проверка — когда окно «после» целиком есть в Search Console */
export const RESULT_DUE_DAYS = RESULT_SETTLE_DAYS + RESULT_WINDOW_DAYS + AK_LAG_DAYS
/** Меньше показов в обоих окнах — судить не по чему */
export const RESULT_MIN_IMPRESSIONS = 10
/** Сдвиг места, который считаем сдвигом, а не шумом */
export const RESULT_POSITION_STEP = 1
/** Проверок за один проход — по запросу к Google на каждую */
export const RESULTS_PER_RUN = 10
/** Образцов в задании модели */
export const RESULT_EXAMPLES = 2
/** Образец — из проверенных за полгода: старые тексты пишутся под старые запросы */
export const RESULT_EXAMPLE_DAYS = 180
/** Длина текста образца в задании */
const EXAMPLE_CHARS = 900

export type ResultVerdict = 'better' | 'same' | 'worse' | 'no-data'

export interface ResultWindow { start: string, end: string }

/** День по Алматы */
function resultDay(at: Date): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Almaty' }).format(at)
}

/** Окна: «до» — 28 дней перед днём одобрения, «после» — 28 дней, начиная через 3 дня после него */
export function resultWindows(decidedAt: string): { before: ResultWindow, after: ResultWindow } {
  const d = resultDay(new Date(decidedAt))
  const afterStart = scShiftDay(d, RESULT_SETTLE_DAYS)
  return {
    before: { start: scShiftDay(d, -RESULT_WINDOW_DAYS), end: scShiftDay(d, -1) },
    after: { start: afterStart, end: scShiftDay(afterStart, RESULT_WINDOW_DAYS - 1) },
  }
}

/** Пора проверять: окно «после» закончилось и Search Console его уже отдаёт */
export function resultDue(decidedAt: string, now: Date): boolean {
  return resultWindows(decidedAt).after.end <= scShiftDay(resultDay(now), -AK_LAG_DAYS)
}

/** Первая дата, когда черновик можно проверить */
export function resultDueDay(decidedAt: string): string {
  return scShiftDay(resultWindows(decidedAt).after.end, AK_LAG_DAYS)
}

export interface DayRow { date: string, clicks: number, impressions: number, position: number }

export interface WindowSum {
  clicks: number
  impressions: number
  /** Среднее место, взвешенное показами; null — показов не было */
  position: number | null
}

/** Сумма по окну: клики, показы, место (средневзвешенное по показам — как считает Google) */
export function windowSum(rows: DayRow[], w: ResultWindow): WindowSum {
  let clicks = 0
  let impressions = 0
  let weighted = 0
  for (const r of rows) {
    if (r.date < w.start || r.date > w.end)
      continue
    clicks += r.clicks
    impressions += r.impressions
    weighted += r.position * r.impressions
  }
  return { clicks, impressions, position: impressions ? Math.round((weighted / impressions) * 10) / 10 : null }
}

export interface AgentResultData {
  before: ResultWindow & WindowSum
  after: ResultWindow & WindowSum
  /** Весь сайт за те же окна — сезон: в декабре клики растут у всех */
  site: { before: WindowSum, after: WindowSum }
}

/**
 * Итог. Место — главный признак: сезон его почти не двигает. Клики — только
 * с поправкой на сайт: страница должна вырасти заметно сильнее сайта.
 *   better — место выше на 1+ (показы не упали вдвое) или клики выросли в 1,5 раза сильнее сайта;
 *   worse — место ниже на 1+ или клики упали вдвое сильнее сайта;
 *   оба сразу или ни одного — same; мало показов — no-data.
 */
export function resultVerdict(r: AgentResultData): ResultVerdict {
  const { before: b, after: a } = r
  if (b.impressions < RESULT_MIN_IMPRESSIONS && a.impressions < RESULT_MIN_IMPRESSIONS)
    return 'no-data'
  // До одобрения Google страницу не показывал, после — показывает
  if (b.position === null || b.impressions < RESULT_MIN_IMPRESSIONS)
    return a.impressions >= RESULT_MIN_IMPRESSIONS ? 'better' : 'no-data'
  if (a.position === null || a.impressions < RESULT_MIN_IMPRESSIONS)
    return 'worse'
  const siteRatio = r.site.before.clicks > 0 ? r.site.after.clicks / r.site.before.clicks : 1
  const pageRatio = b.clicks > 0 ? a.clicks / b.clicks : null
  const up = (b.position - a.position >= RESULT_POSITION_STEP && a.impressions >= b.impressions * 0.5)
    || (pageRatio !== null && b.clicks >= 3 && pageRatio >= siteRatio * 1.5)
    || (b.clicks === 0 && a.clicks >= 3)
  const down = a.position - b.position >= RESULT_POSITION_STEP
    || (pageRatio !== null && b.clicks >= 3 && pageRatio < siteRatio * 0.5)
  if (up === down)
    return 'same'
  return up ? 'better' : 'worse'
}

// ---------- образцы для задания модели ----------

export interface ResultExample {
  kind: DraftKind
  name: string
  queries: QueuePhrase[]
  after: Record<string, string>
  result: AgentResultData
}

const placeText = (p: number | null) => (p === null ? 'не показывался' : `${p.toLocaleString('ru-RU')}-е место`)

/** Строка «место 14,2 → 9,8 · клики 3 → 8» */
export function resultLine(r: AgentResultData): string {
  return `${placeText(r.before.position)} → ${placeText(r.after.position)} · клики ${r.before.clicks} → ${r.after.clicks} · показы ${r.before.impressions} → ${r.after.impressions}`
}

/**
 * Блок задания: тексты этого же вида страниц, которые подняли страницу.
 * Не копировать — перенять подход: как запросы встроены в текст.
 */
export function resultExamplesBlock(examples: ResultExample[]): string {
  if (!examples.length)
    return ''
  const items = examples.map((e, i) => {
    const text = plainText(e.after.description ?? e.after.seo_text ?? '').slice(0, EXAMPLE_CHARS)
    const seo = e.after.meta_description ?? e.after.seo_description ?? e.after.meta_title ?? e.after.seo_title ?? ''
    const queries = e.queries.slice(0, 5).map(q => `«${q.phrase}»`).join(', ')
    return `${i + 1}. «${e.name}» — после текста: ${resultLine(e.result)}
Запросы: ${queries || '—'}
${seo ? `SEO: ${seo}\n` : ''}Текст: ${text}`
  })
  return `ПРИМЕРЫ, КОТОРЫЕ СРАБОТАЛИ (тексты агента, после которых страница поднялась в Google). Не копируй их и не бери оттуда факты — перейми подход: как запросы покупателей встроены в текст, длину, построение.
${items.join('\n\n')}`
}

/** Образцы: сработавшие тексты того же вида страниц, сильнее всего поднявшие место — первыми */
export function pickExamples(all: ResultExample[], kind: DraftKind, n = RESULT_EXAMPLES): ResultExample[] {
  const gain = (e: ResultExample) => (e.result.before.position ?? 100) - (e.result.after.position ?? 100)
  return all.filter(e => e.kind === kind).sort((x, y) => gain(y) - gain(x)).slice(0, n)
}

// ---------- для страницы ----------

export interface AgentResult {
  draftId: number
  kind: DraftKind
  targetId: string
  name: string
  page: string
  decidedAt: string
  checkedAt: string
  verdict: ResultVerdict
  result: AgentResultData
}

export interface AgentResultsState {
  /** Проверенные — свежие первыми */
  checked: AgentResult[]
  /** Одобренные, ждущие проверки */
  waiting: number
  /** Когда проверится ближайший */
  nextDay: string | null
  /** Ключа Search Console нет — проверять нечем */
  key: boolean
}

export const VERDICT_LABEL: Record<ResultVerdict, string> = {
  'better': 'Поднял страницу',
  'same': 'Без изменений',
  'worse': 'Страница опустилась',
  'no-data': 'Мало показов',
}
