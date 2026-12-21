/**
 * Расход Claude по данным самого Anthropic (21 декабря 2026). Владелец: «есть
 * такое платформа (platform.claude.com, Billing) — мы можем так же сделать,
 * чтобы я реально мог отслеживать, как на Vercel».
 *
 * Источник — Admin API, /v1/organizations/analytics/cost (бета
 * analytics-usage-cost-2026-08-24), только по ключу администратора
 * (sk-ant-admin…). Суммы приходят строками в центах с шестью знаками:
 * "41280.000000" — это $412,80. Данные доходят за 4–24 часа; где они кончаются
 * — data_refreshed_at. Остатка на балансе в этих отчётах нет.
 *
 * Период — календарный месяц по UTC: так считает Billing у Anthropic.
 */

export interface ClaudeCostModel {
  /** Как в отчёте Anthropic: claude-opus-5-5 */
  model: string
  usd: number
}

export interface ClaudeCostDay {
  /** YYYY-MM-DD, день по UTC */
  day: string
  usd: number
}

export interface ClaudeCost {
  /** Начало месяца по UTC, ISO */
  periodStart: string
  /** До какого момента данные полные (data_refreshed_at); null — за период ещё ничего не дошло */
  dataUntil: string | null
  /** После скидок, до кредитов — как amount у Anthropic */
  totalUsd: number
  models: ClaudeCostModel[]
  days: ClaudeCostDay[]
  /** Сколько за тот же месяц насчитал сам сайт по своему журналу; null — посчитать нечем */
  siteUsd: number | null
}

export interface ClaudeCostPanel {
  /** Миграция 20261221140000 применена */
  installed: boolean
  key: { last4: string, updatedAt: string } | null
  cost: ClaudeCost | null
  error: string | null
}

/** Строка ответа /analytics/cost — только нужные поля */
export interface AnthropicCostRow {
  starting_at: string
  ending_at: string
  group?: { model?: string | null } | null
  cost?: { amount?: string | null, currency?: string | null } | null
}

/** Начало календарного месяца по UTC */
export function monthStartUtc(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
}

/** Начало текущего часа по UTC: Anthropic округляет концы вниз до часа */
export function hourFloorUtc(now: Date): Date {
  const d = new Date(now)
  d.setUTCMinutes(0, 0, 0)
  return d
}

/** Сумма Anthropic (центы строкой) → доллары. Мусор — 0 */
export function centsToUsd(amount: string | null | undefined): number {
  const n = Number(amount)
  return Number.isFinite(n) ? n / 100 : 0
}

/** Строки с разбивкой по модели → по модели одной строкой, дорогие первыми, без нулей */
export function costByModel(rows: AnthropicCostRow[]): ClaudeCostModel[] {
  const m = new Map<string, number>()
  for (const r of rows) {
    const key = r.group?.model || 'другое'
    m.set(key, (m.get(key) ?? 0) + centsToUsd(r.cost?.amount))
  }
  return [...m.entries()]
    .map(([model, usd]) => ({ model, usd }))
    .filter(x => x.usd >= 0.005)
    .sort((a, b) => b.usd - a.usd)
}

/** Дневные строки → по дням, по порядку; пустых дней у Anthropic нет — их нет и здесь */
export function costByDay(rows: AnthropicCostRow[]): ClaudeCostDay[] {
  const m = new Map<string, number>()
  for (const r of rows) {
    const day = r.starting_at.slice(0, 10)
    m.set(day, (m.get(day) ?? 0) + centsToUsd(r.cost?.amount))
  }
  return [...m.entries()].map(([day, usd]) => ({ day, usd })).sort((a, b) => a.day.localeCompare(b.day))
}

const FAMILY: Record<string, string> = { opus: 'Opus', sonnet: 'Sonnet', haiku: 'Haiku', fable: 'Fable', mythos: 'Mythos' }

/** claude-opus-5-5 → Opus 5.5; незнакомое имя — как есть */
export function claudeModelLabel(model: string): string {
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/.exec(model)
  if (!m || !FAMILY[m[1]!])
    return model
  return `${FAMILY[m[1]!]} ${m[3] ? `${m[2]}.${m[3]}` : m[2]}`
}

/** Ключ администратора по виду: sk-ant-admin…, без пробелов */
export function looksLikeAdminKey(key: string): boolean {
  return key.length <= 300 && /^sk-ant-admin[\w-]{20,}$/.test(key)
}
