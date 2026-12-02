import { needsRestock, plural } from './restockOrder'

/**
 * «Сайт в Google» на «Умном закупе» (2 декабря 2026). Владелец: «в серч
 * консоли если клики по страницам можно примерно по ним делать ориентир а
 * также прокачивать сео»; на предложение блока — «это нам нужно будет … обучить
 * ИИ на основе таких потоковых данных, чтобы он правильно писал SEO».
 *
 * Что показывает Search Console на 2.12 (по 29.11): за 28 дней 57 кликов и
 * 6 857 показов на весь сайт; у лучшего товара за 90 дней — 4 клика. По
 * кликам товары не различить, поэтому ориентир — показы: их в 120 раз
 * больше. Оговорка: Google считает только наши страницы и только когда мы
 * попали в выдачу — новые товары поставщиков сюда не попадают.
 *
 * Здесь — чистые расчёты: адрес страницы → раздел, бренд или товар, сумма по
 * страницам, окно дат, списки карточки. Ходит к Google
 * server/utils/searchConsole.ts.
 */

/** Окна карточки: четыре недели и три месяца */
export const SC_DAYS = [28, 90] as const
export type ScDays = (typeof SC_DAYS)[number]

export function scDays(raw: unknown): ScDays {
  return Number(raw) === 90 ? 90 : 28
}

/** Строка ответа searchAnalytics/query */
export interface ScApiRow {
  keys?: string[]
  clicks?: number
  impressions?: number
  ctr?: number
  position?: number
}

export interface ScMetrics {
  clicks: number
  impressions: number
  /** Средняя позиция, взвешенная по показам; нет показов — null */
  position: number | null
}

const HOST = /^https?:\/\/(?:www\.)?uhti\.kz(?=[/?#]|$)/i

/**
 * Путь страницы сайта из адреса Search Console: без домена, запроса, якоря и
 * «/» в конце. Чужой адрес — null.
 */
export function scPath(url: string): string | null {
  const m = HOST.exec(url.trim())
  if (!m)
    return null
  let path = url.trim().slice(m[0].length).replace(/[?#].*$/, '')
  try {
    path = decodeURI(path)
  }
  catch {}
  path = path.replace(/\/+$/, '')
  return path || '/'
}

export type ScPageKind = 'home' | 'catalog' | 'category' | 'category-brand' | 'brand' | 'brands' | 'product' | 'other'

export interface ScPageRef {
  kind: ScPageKind
  /** Слаг товара или раздела */
  slug: string | null
  /** Слаг бренда */
  brand: string | null
}

/**
 * Что за страница — по пути: `/catalog/products/<товар>`,
 * `/catalog/<…>/<раздел>`, `/catalog/<…>/<раздел>/brand/<бренд>`,
 * `/brand/<бренд>`. Слаги разделов на бою уникальны (`categories_slug_key`),
 * поэтому раздел — последний слаг пути.
 */
export function scPageRef(path: string): ScPageRef {
  const s = path.split('/').filter(Boolean)
  const ref = (kind: ScPageKind, slug: string | null = null, brand: string | null = null): ScPageRef => ({ kind, slug, brand })
  if (!s.length)
    return ref('home')
  if (s[0] === 'catalog') {
    if (s.length === 1)
      return ref('catalog')
    if (s[1] === 'products')
      return s.length === 3 ? ref('product', s[2]) : ref('other')
    const b = s.indexOf('brand')
    if (b === -1)
      return ref('category', s.at(-1)!)
    if (b >= 2 && b === s.length - 2)
      return ref('category-brand', s[b - 1]!, s[b + 1]!)
    return ref('other')
  }
  if (s[0] === 'brand' && s.length === 2)
    return ref('brand', null, s[1]!)
  if (s[0] === 'brands' && s.length === 1)
    return ref('brands')
  return ref('other')
}

/**
 * Строки по страницам (dimensions: page) → по пути. Один путь бывает под
 * несколькими адресами (http, www, «/» в конце): клики и показы
 * складываются, позиция — средняя по показам.
 */
export function scMergePages(rows: ScApiRow[]): Map<string, ScMetrics> {
  const acc = new Map<string, { clicks: number, impressions: number, weighted: number }>()
  for (const r of rows) {
    const path = r.keys?.[0] ? scPath(r.keys[0]) : null
    if (!path)
      continue
    const a = acc.get(path) ?? { clicks: 0, impressions: 0, weighted: 0 }
    const impressions = r.impressions ?? 0
    a.clicks += r.clicks ?? 0
    a.impressions += impressions
    a.weighted += (r.position ?? 0) * impressions
    acc.set(path, a)
  }
  return new Map([...acc].map(([path, a]) => [path, { clicks: a.clicks, impressions: a.impressions, position: a.impressions ? a.weighted / a.impressions : null }]))
}

/** День YYYY-MM-DD, сдвинутый на `n` дней */
export function scShiftDay(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export interface ScPeriod {
  start: string
  end: string
  /** То же число дней перед окном — для сравнения */
  prevStart: string
  prevEnd: string
}

/**
 * Окно из `days` дней по последний день, за который у Google есть данные
 * (они приходят с задержкой в 2–3 дня), и такое же окно перед ним. Данных
 * нет — null.
 */
export function scPeriod(dates: string[], days: ScDays): ScPeriod | null {
  const end = dates.filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort().at(-1)
  if (!end)
    return null
  const start = scShiftDay(end, -(days - 1))
  const prevEnd = scShiftDay(start, -1)
  return { start, end, prevStart: scShiftDay(prevEnd, -(days - 1)), prevEnd }
}

/** Итог по дням (dimensions: date) с `from` по `to` включительно — весь сайт, как в отчёте Search Console */
export function scTotals(dateRows: ScApiRow[], from: string, to: string): ScMetrics {
  let clicks = 0
  let impressions = 0
  let weighted = 0
  for (const r of dateRows) {
    const day = r.keys?.[0]
    if (!day || day < from || day > to)
      continue
    clicks += r.clicks ?? 0
    impressions += r.impressions ?? 0
    weighted += (r.position ?? 0) * (r.impressions ?? 0)
  }
  return { clicks, impressions, position: impressions ? weighted / impressions : null }
}

// ---------- списки карточки ----------

/** Наш товар для сверки — из `loadRestock` (только активные) */
export interface ScProduct {
  id: string
  name: string
  slug: string | null
  stock: number
  minStock: number
  pending?: number
  forming?: number
}

export interface ScProductLine extends ScMetrics {
  id: string
  name: string
  path: string
  stock: number
  /** Дошёл до порога «К закупке» — с учётом заказанного и формирующегося */
  low: boolean
}

/** Товаров в списке «что ищут» — не больше */
export const SC_PRODUCT_LINES = 10

/**
 * Наши товары, которые видят в Google, — от частых показов к редким. Это
 * ориентир для закупа: товар ищут, а на складе он дошёл до порога.
 */
export function scProductLines(pages: Map<string, ScMetrics>, products: ScProduct[], limit = SC_PRODUCT_LINES): ScProductLine[] {
  const bySlug = new Map(products.flatMap(p => p.slug ? [[p.slug, p] as const] : []))
  const lines: ScProductLine[] = []
  for (const [path, m] of pages) {
    const ref = scPageRef(path)
    const p = ref.kind === 'product' && ref.slug ? bySlug.get(ref.slug) : undefined
    if (!p || !m.impressions)
      continue
    lines.push({ ...m, id: p.id, name: p.name, path, stock: p.stock, low: needsRestock(p) })
  }
  return lines
    .sort((a, b) => b.impressions - a.impressions || b.clicks - a.clicks || a.name.localeCompare(b.name, 'ru'))
    .slice(0, limit)
}

/** Названия для страниц: разделы и бренды по слагу, товары — по слагу */
export interface ScNames {
  categories: Map<string, string>
  brands: Map<string, { id: string, name: string }>
  products: Map<string, { id: string, name: string }>
}

export interface ScPageLine extends ScMetrics {
  path: string
  kind: ScPageKind
  title: string
  /** Где править текст страницы в админке; нет такой страницы — null */
  admin: string | null
}

/**
 * «У порога первой страницы»: средняя позиция с 4-й по 20-ю — страницу уже
 * показывают, но клики достаются первым трём местам. Ниже 20-го места
 * показов почти нет, выше 4-го — уже в тройке.
 */
export const SC_NEAR_TOP = { from: 4, to: 20 } as const
export const SC_PAGE_LINES = 8
/** Показов за окно — не меньше: единичные показы — шум */
export const SC_PAGE_MIN_IMPRESSIONS = 20

export const SC_KIND_LABEL: Record<ScPageKind, string> = {
  'home': 'Главная',
  'catalog': 'Каталог',
  'category': 'Раздел',
  'category-brand': 'Раздел и бренд',
  'brand': 'Бренд',
  'brands': 'Бренды',
  'product': 'Товар',
  'other': 'Страница',
}

export function scPageTitle(ref: ScPageRef, names: ScNames): string | null {
  switch (ref.kind) {
    case 'home': return 'Главная'
    case 'catalog': return 'Каталог'
    case 'brands': return 'Все бренды'
    case 'category': return names.categories.get(ref.slug!) ?? null
    case 'brand': return names.brands.get(ref.brand!)?.name ?? null
    case 'product': return names.products.get(ref.slug!)?.name ?? null
    case 'category-brand': {
      const cat = names.categories.get(ref.slug!)
      const brand = names.brands.get(ref.brand!)?.name
      return cat && brand ? `${cat} · ${brand}` : null
    }
    default: return null
  }
}

function adminLink(ref: ScPageRef, names: ScNames): string | null {
  if (ref.kind === 'product') {
    const p = names.products.get(ref.slug!)
    return p ? `/admin/products/${p.id}` : null
  }
  if (ref.kind === 'brand') {
    const b = names.brands.get(ref.brand!)
    return b ? `/admin/brands/${b.id}` : null
  }
  return null
}

export function scPageLines(pages: Map<string, ScMetrics>, names: ScNames, limit = SC_PAGE_LINES, minImpressions = SC_PAGE_MIN_IMPRESSIONS): ScPageLine[] {
  const lines: ScPageLine[] = []
  for (const [path, m] of pages) {
    if (m.position == null || m.position < SC_NEAR_TOP.from || m.position > SC_NEAR_TOP.to || m.impressions < minImpressions)
      continue
    const ref = scPageRef(path)
    const title = scPageTitle(ref, names)
    // Слага нет среди разделов, брендов и товаров («Новинки», удалённый бренд) — просто страница
    lines.push({ ...m, path, kind: title ? ref.kind : 'other', title: title ?? path, admin: adminLink(ref, names) })
  }
  return lines
    .sort((a, b) => b.impressions - a.impressions || b.clicks - a.clicks || a.path.localeCompare(b.path))
    .slice(0, limit)
}

// ---------- тексты ----------

/** «7-е место», «12-е место, 2-я страница» — по средней позиции */
export function scPlace(position: number): string {
  const p = Math.max(1, Math.round(position))
  return p > 10 ? `${p}-е место, ${Math.ceil(p / 10)}-я страница` : `${p}-е место`
}

const num = (n: number) => n.toLocaleString('ru-RU')

export function scClicks(n: number): string {
  return `${num(n)} ${plural(n, 'клик', 'клика', 'кликов')}`
}

export function scImpressions(n: number): string {
  return `${num(n)} ${plural(n, 'показ', 'показа', 'показов')}`
}

// ---------- ключ ----------

/** Ключ сервисного аккаунта: адрес и закрытый ключ из JSON-файла Google */
export interface ScKeyFile {
  email: string
  privateKey: string
}

/**
 * JSON-файл ключа, который владелец скачал в Google Cloud. Не тот файл —
 * понятной причиной: OAuth-клиент вместо сервисного аккаунта, обрезанный
 * текст, чужой формат.
 */
export function scParseKeyFile(text: string): ScKeyFile | { error: string } {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  }
  catch {
    return { error: 'Это не JSON-файл ключа: выберите файл, который скачался из Google Cloud' }
  }
  const k = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  if ('installed' in k || 'web' in k)
    return { error: 'Это ключ OAuth-клиента, а нужен ключ сервисного аккаунта (Service account → Keys → JSON)' }
  const email = typeof k.client_email === 'string' ? k.client_email.trim().toLowerCase() : ''
  const privateKey = typeof k.private_key === 'string' ? k.private_key.trim() : ''
  if (k.type !== 'service_account' || !email || !privateKey)
    return { error: 'В файле нет ключа сервисного аккаунта: нужен JSON-ключ из Service account → Keys' }
  if (!/^[\w.-]{1,64}@[a-z0-9.-]{1,100}\.gserviceaccount\.com$/.test(email))
    return { error: 'Адрес в файле не похож на сервисный аккаунт Google' }
  if (!privateKey.startsWith('-----BEGIN PRIVATE KEY-----') || !privateKey.endsWith('-----END PRIVATE KEY-----'))
    return { error: 'Закрытый ключ в файле повреждён — скачайте ключ заново' }
  return { email, privateKey }
}

// ---------- ответ карточке ----------

export interface ScReport {
  site: string
  days: ScDays
  period: ScPeriod
  totals: ScMetrics
  prev: ScMetrics
  products: ScProductLine[]
  pages: ScPageLine[]
}

/**
 * Ответ карточке. `no-access` — ключ задан, но Google не пускает (нет
 * доступа к сайту, выключен API, ключ отозван): чинит владелец. `error` —
 * Google не ответил или ответил ошибкой: повторить позже.
 */
export type SearchConsolePanel
  = | { state: 'not-installed' }
    | { state: 'no-key' }
    | { state: 'no-access', email: string, message: string }
    | { state: 'error', email: string, message: string }
    | ({ state: 'ok', email: string } & ScReport)
