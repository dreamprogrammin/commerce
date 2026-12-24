/**
 * Расход Vercel и подсказки в админке (21 ноября 2026). Владелец, после
 * перехода на Pro: «а ты можешь взять и в версел данные и показывать в
 * админке и давать подсказки туда».
 *
 * Vercel отдаёт расход построчно (JSONL, формат FOCUS: /v1/billing/charges) —
 * по строке на услугу и сутки. Здесь: разбор, сумма по услугам, расчётный
 * период, прогноз и подсказки, что делать. Сервер — server/utils/vercelUsage.ts.
 *
 * 18.12.2026, сверено по настоящему счёту сайта. Подписка Pro — тоже строки:
 * по $20/30 в сутки, ChargeCategory «Purchase», и BilledCost у них равен
 * EffectiveCost. Карточка складывала их в «сверх включённого», и владелец
 * увидел «уже $11,33» при «On-demand $0» у самого Vercel. Теперь услуги —
 * только строки «Usage». Второе: включённые в Pro $20 — на расчётный период
 * Vercel, а он идёт с дня подключения тарифа (у сайта — с 20-го), не с 1-го.
 * Поэтому считаем с начала периода, а не месяца.
 */

export interface VercelService {
  name: string
  /** Сколько потреблено и в чём: «Writes», «minute», «gigabyte» */
  quantity: number
  unit: string
  /** Цена потреблённого, $ (до учёта включённого в тариф) */
  effective: number
  /** Сколько из этого пойдёт в счёт сверх включённого, $ */
  billed: number
}

export interface VercelDeploy {
  target: 'production' | 'preview'
  state: string
  createdAt: string
  branch: string | null
  message: string | null
}

export interface VercelUsage {
  /** Начало расчётного периода Vercel (у Pro — с дня подключения тарифа); периода не знаем — 1-е число по Лос-Анджелесу */
  periodStart: string
  /** Конец периода, не включая; null — неизвестен */
  periodEnd: string | null
  /** Расход в данных — по этот момент: строки суточные, свежие сутки Vercel отдаёт назавтра. null — строк нет */
  dataUntil: string | null
  /** Услуги, без подписки */
  services: VercelService[]
  /** Услуги за период по цене, $ — до вычета включённого в тариф */
  effective: number
  /** Сверх включённого — придёт в счёт, $ */
  billed: number
  /** Включено в тариф на услуги за период, $; null — тариф неизвестен */
  included: number | null
  /** Прогноз услуг к концу периода, $; null — рано или конец периода неизвестен */
  forecast: number | null
  deploys: VercelDeploy[]
}

export interface VercelPeriod {
  start: Date
  /** Не включая; null — неизвестен */
  end: Date | null
  /** Тариф команды: pro, hobby, enterprise; null — неизвестен */
  plan: string | null
}

export interface VercelHint {
  level: 'warn' | 'info'
  text: string
}

/** Включено в Pro на услуги за период, $ (страница Usage у Vercel, 18.12.2026: «Included Credit $20») */
export const PRO_INCLUDED_USD = 20

/** Подписка, а не расход — так узнаём строку прежней формы, без ChargeCategory */
const PLAN_SERVICES = new Set(['Pro', 'Hobby', 'Enterprise'])
const DAY = 86_400_000

type ChargeRow = Record<string, unknown>

function chargeRows(jsonl: string | null): ChargeRow[] {
  const rows: ChargeRow[] = []
  for (const line of (jsonl ?? '').split('\n')) {
    const t = line.trim()
    if (!t.startsWith('{'))
      continue
    try {
      const r = JSON.parse(t)
      if (r && typeof r === 'object')
        rows.push(r)
    }
    catch {}
  }
  return rows
}

const rowName = (r: ChargeRow) => String(r.ServiceName ?? r.ChargeDescription ?? '').trim()

/**
 * Строка — расход услуги: категория «Usage». Подписка и дополнения к ней —
 * «Purchase»; налог, кредит, поправка — тоже не услуги. Строка без категории
 * (прежняя форма) — по имени: тариф не услуга
 */
function isUsage(r: ChargeRow): boolean {
  return typeof r.ChargeCategory === 'string' ? r.ChargeCategory === 'Usage' : !PLAN_SERVICES.has(rowName(r))
}

/** JSONL расхода → суммы по услугам (без подписки), сначала дорогие */
export function aggregateCharges(jsonl: string): VercelService[] {
  return aggregateRows(chargeRows(jsonl))
}

function aggregateRows(rows: ChargeRow[]): VercelService[] {
  const by = new Map<string, VercelService>()
  for (const r of rows) {
    const name = rowName(r)
    if (!name || !isUsage(r))
      continue
    const s = by.get(name) ?? { name, quantity: 0, unit: String(r.ConsumedUnit ?? r.PricingUnit ?? ''), effective: 0, billed: 0 }
    s.quantity += Number(r.ConsumedQuantity) || 0
    s.effective += Number(r.EffectiveCost) || 0
    s.billed += Number(r.BilledCost) || 0
    by.set(name, s)
  }
  return [...by.values()].sort((a, b) => b.effective - a.effective || a.name.localeCompare(b.name))
}

/** Начало месяца Vercel: расчётный месяц у них — по Лос-Анджелесу */
export function billingMonthStart(now: Date): Date {
  const [y, m] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit' }).format(now).split('-').map(Number) as [number, number]
  // Полночь 1-го по Лос-Анджелесу: смещение берём на этот момент (зимой −8, летом −7)
  const guess = new Date(Date.UTC(y, m - 1, 1, 8))
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Los_Angeles', hour: '2-digit', hourCycle: 'h23' }).format(guess))
  return new Date(guess.getTime() - hour * 3600_000)
}

/**
 * Расчётный период — у команды: billing.period в мс (в публичной схеме API его
 * нет, в ответе есть — сверено 18.12.2026). Нет его или он уже кончился —
 * календарный месяц по Лос-Анджелесу, как считали до 18.12
 */
export function billingPeriod(team: unknown, now: Date): VercelPeriod {
  const billing = (team as { billing?: { plan?: unknown, period?: { start?: unknown, end?: unknown } | null } | null } | null)?.billing
  const plan = typeof billing?.plan === 'string' ? billing.plan : null
  const start = billing?.period?.start
  const end = billing?.period?.end
  if (typeof start === 'number' && typeof end === 'number' && start <= now.getTime() && now.getTime() < end)
    return { start: new Date(start), end: new Date(end), plan }
  const month = billingMonthStart(now)
  return { start: month, end: billingMonthStart(new Date(month.getTime() + 32 * DAY)), plan }
}

/**
 * Прогноз к концу периода по темпу от его начала до конца данных — не до
 * «сейчас»: свежие сутки Vercel отдаёт назавтра. Меньше суток данных — рано
 */
export function forecastPeriod(effective: number, start: Date, end: Date | null, until: Date | null): number | null {
  if (!end || !until)
    return null
  if (until.getTime() >= end.getTime())
    return Math.round(effective * 100) / 100
  const elapsed = (until.getTime() - start.getTime()) / DAY
  if (elapsed < 1)
    return null
  return Math.round((effective / elapsed) * ((end.getTime() - start.getTime()) / DAY) * 100) / 100
}

const round4 = (n: number) => Math.round(n * 10000) / 10000

/** Сводка за период: услуги без подписки, сверх включённого, прогноз. jsonl = null — расхода за период у Vercel ещё нет */
export function usageSummary(jsonl: string | null, period: VercelPeriod, now: Date): Omit<VercelUsage, 'deploys'> {
  const rows = chargeRows(jsonl)
  const services = aggregateRows(rows)
  // Конец последних суток в данных; у строк прежней формы дат нет — тогда прогноз по «сейчас»
  let until = 0
  for (const r of rows) {
    const t = Date.parse(String(r.ChargePeriodEnd ?? ''))
    if (Number.isFinite(t) && t > until)
      until = t
  }
  const dataUntil = until ? new Date(period.end ? Math.min(until, period.end.getTime()) : until) : null
  const effective = round4(services.reduce((n, s) => n + s.effective, 0))
  const pro = period.plan === 'pro' || rows.some(r => r.ChargeCategory === 'Purchase' && rowName(r) === 'Pro')
  return {
    periodStart: period.start.toISOString(),
    periodEnd: period.end?.toISOString() ?? null,
    dataUntil: dataUntil?.toISOString() ?? null,
    services,
    effective,
    // Без подписки: у её строк BilledCost равен цене, а сверх включённого — только услуги
    billed: round4(services.reduce((n, s) => n + s.billed, 0)),
    included: pro ? PRO_INCLUDED_USD : null,
    forecast: forecastPeriod(effective, period.start, period.end, dataUntil ?? now),
  }
}

/** Как назвать услугу владельцу */
export const SERVICE_RU: Record<string, string> = {
  'ISR Writes': 'Пересборки кеша страниц',
  'ISR Reads': 'Чтения кеша страниц',
  'Build CPU Minutes': 'Минуты сборки',
  'Fluid Active CPU': 'Процессор функций',
  'Fluid Provisioned Memory': 'Память функций',
  'Function Invocations': 'Вызовы функций',
  'Fast Data Transfer': 'Трафик к посетителям',
  'Fast Origin Transfer': 'Трафик к функциям',
  'CDN Requests': 'Запросы к сайту',
  'Image Optimization Transformation': 'Обработка картинок',
  'Image Optimization Cache Writes': 'Кеш картинок',
  'Function Storage': 'Хранение функций',
  'Deployment Storage': 'Хранение сборок',
  'Observability Events': 'Журналы',
}

const ADVICE: Record<string, string> = {
  'ISR Writes': 'Страницы пересобираются часто. Для страниц, которые меняются редко (бренды, разделы), можно увеличить срок кеша — какие именно, видно по журналу пересборок.',
  'Build CPU Minutes': 'Главный расход — сборки. Каждая отправка в dev собирает превью: отправлять пачкой, а не по одному коммиту.',
  'Fluid Active CPU': 'Функции много считают — скорее всего, часть страниц отрисовывается без кеша. Стоит найти, какие.',
  'Fluid Provisioned Memory': 'Функции долго держат память — обычно это медленные запросы к базе или внешним API. Стоит найти самые долгие.',
  'Function Invocations': 'Много вызовов функций — запросы проходят мимо кеша. Стоит найти, какие адреса не кешируются.',
  'Fast Data Transfer': 'Много трафика к посетителям — обычно картинки или большие страницы.',
  'Fast Origin Transfer': 'Много трафика между кешем и функциями — страницы часто собираются заново.',
  'Image Optimization Transformation': 'Картинки обрабатывает Vercel. Их можно отдавать сразу из Supabase готовыми размерами.',
  'CDN Requests': 'Очень много запросов к сайту — возможно, боты. Это видно в журнале запросов Vercel.',
}

/** $20 — целые без копеек, остальное с двумя знаками: $28,10, $0,22 */
function usd(n: number): string {
  const r = Math.round(n * 100) / 100
  const whole = Number.isInteger(r) && r !== 0
  return `$${r.toLocaleString('ru-RU', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`
}

/** Подсказки: счёт сверх тарифа, что дороже всего и что с этим делать, упавшие сборки */
export function vercelHints(u: VercelUsage): VercelHint[] {
  const hints: VercelHint[] = []
  if (u.billed >= 0.01)
    hints.push({ level: 'warn', text: `Сверх включённого в Pro уже ${usd(u.billed)} — это придёт в счёт в конце периода.` })

  const usage = u.services.filter(s => s.effective > 0)
  const usageTotal = usage.reduce((n, s) => n + s.effective, 0)
  const top = usage[0]
  // Мелочь не разбираем: меньше доллара за период — советовать нечего
  if (top && usageTotal >= 1 && top.effective / usageTotal >= 0.4) {
    const share = Math.round((top.effective / usageTotal) * 100)
    hints.push({ level: 'info', text: `${SERVICE_RU[top.name] ?? top.name} — ${share}% расхода (${usd(top.effective)}). ${ADVICE[top.name] ?? ''}`.trim() })
  }

  const prod = u.deploys.find(d => d.target === 'production')
  if (prod && prod.state === 'ERROR')
    hints.push({ level: 'warn', text: 'Последняя сборка боевого сайта упала — uhti.kz работает на предыдущей. Причину нужно разобрать до следующей выкатки.' })
  const preview = u.deploys.find(d => d.target === 'preview')
  if (preview && preview.state === 'ERROR')
    hints.push({ level: 'warn', text: `Превью${preview.branch ? ` (${preview.branch})` : ''} не собралось — dev.uhti.kz показывает прежнюю сборку.` })
  return hints
}

export function usdText(n: number): string {
  return usd(n)
}
