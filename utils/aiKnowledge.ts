import type { AkCleanupState } from './aiKnowledgeCleanup'
import type { AkFlow } from './aiKnowledgeFlow'
import type { AkMerchantInfo } from './aiMerchant'
import type { OfferDemandTopic } from './offerDemand'
import type { KindProduct } from './offerKind'
import type { ScApiRow, ScPageKind } from './searchConsole'
import { topicMatches } from './offerDemand'
import { kindFits, kindStems } from './offerKind'
import { plural } from './restockOrder'
import { scPageRef, scPath, scShiftDay } from './searchConsole'

/**
 * «Прокачать ИИ» (3 декабря 2026) — хранилище знаний для текстов ИИ.
 * Владелец: «отдельный раздел — прокачать ИИ, где можно вгрузить ему данные и
 * там же видеть, чему научился ИИ, чтобы он писал то, что хотят найти
 * клиенты»; «мы это делаем, чтобы ИИ писал более ориентированные тексты,
 * чтобы попадать как можно лучше в топ».
 *
 * Сама модель не переучивается: её «знания» — запросы покупателей, правила
 * владельца и (дальше) удачные примеры, которые уходят ей с каждым заданием.
 * Здесь — чистые расчёты: строки Search Console → строки хранилища
 * (миграция 20261203120000_ai_knowledge), словарь раздела, бренда и товара,
 * блоки для заданий ИИ. Поход в Google и базу — server/utils/aiKnowledge.ts.
 */

/** Окно Search Console — 3 месяца, по день, до которого Google уже досчитал */
export const AK_WINDOW_DAYS = 90
export const AK_LAG_DAYS = 3
/** Обновление старше — страница раздела запустит новое сама */
export const AK_STALE_HOURS = 20

/** Налива не было или он старше hours — пора наливать (страница наливает сама при открытии) */
export function akPourStale(at: string | null | undefined, now: Date, hours = AK_STALE_HOURS): boolean {
  return !at || now.getTime() - Date.parse(at) > hours * 3600_000
}
export const AK_PHRASE_MAX = 200
export const AK_PAGE_MAX = 500
/** Правил — столько, сколько модель прочтёт внимательно; одно правило — одна мысль */
export const AK_RULES_LIMIT = 30
export const AK_RULE_MIN = 3
export const AK_RULE_MAX = 300
export const AK_STOPS_LIMIT = 500
/** Запросов темы — в задании «Тексты для сайта» */
export const AK_WRITER_PHRASES = 8
/** Запрос с одним показом за 3 месяца — случайность, а не спрос: модели не уходит */
export const AK_SITE_MIN_IMPRESSIONS = 2
/** Запросов — в строке «Как люди ищут» кнопки «Скопировать промпт» */
export const AK_PROMPT_PHRASES = 12
/** В списке раздела, бренда, товара — первые запросы */
export const AK_TOP_PHRASES = 5

/** Запрос в хранилище: нижний регистр, одиночные пробелы */
export function akPhrase(raw: string): string {
  return raw.toLowerCase().replace(/\s+/g, ' ').trim()
}

/** Окно дат обновления: 3 месяца, кончается за AK_LAG_DAYS до сегодня */
export function akWindow(today: string): { start: string, end: string } {
  const end = scShiftDay(today, -AK_LAG_DAYS)
  return { start: scShiftDay(end, -(AK_WINDOW_DAYS - 1)), end }
}

// ---------- строки Search Console → строки хранилища ----------

export interface AkSiteIds {
  /** слаг → id */
  categories: Map<string, string>
  brands: Map<string, string>
  products: Map<string, { id: string, categoryId: string | null, brandId: string | null }>
}

export interface AkPageIds {
  page_kind: ScPageKind
  product_id: string | null
  category_id: string | null
  brand_id: string | null
}

export interface AkRow extends AkPageIds {
  phrase: string
  page: string
  impressions: number
  clicks: number
  position: number | null
}

/**
 * Что за страница: товар — его раздел и бренд, раздел · бренд — оба,
 * линейка бренда (/brand/<бренд>/<линейка>) — бренд. Слага нет на сайте —
 * страница без ссылки.
 */
export function akPageIds(path: string, ids: AkSiteIds): AkPageIds {
  const ref = scPageRef(path)
  const ids0 = { product_id: null, category_id: null, brand_id: null }
  const s = path.split('/').filter(Boolean)
  if (ref.kind === 'other' && s[0] === 'brand' && s.length === 3)
    return { ...ids0, page_kind: 'brand', brand_id: ids.brands.get(s[1]!) ?? null }
  switch (ref.kind) {
    case 'product': {
      const p = ids.products.get(ref.slug!)
      return { page_kind: 'product', product_id: p?.id ?? null, category_id: p?.categoryId ?? null, brand_id: p?.brandId ?? null }
    }
    case 'category':
      return { ...ids0, page_kind: 'category', category_id: ids.categories.get(ref.slug!) ?? null }
    case 'category-brand':
      return { ...ids0, page_kind: 'category-brand', category_id: ids.categories.get(ref.slug!) ?? null, brand_id: ids.brands.get(ref.brand!) ?? null }
    case 'brand':
      return { ...ids0, page_kind: 'brand', brand_id: ids.brands.get(ref.brand!) ?? null }
    default:
      return { ...ids0, page_kind: ref.kind }
  }
}

/**
 * Строки Search Console (измерения query и page) → строки хранилища. Чужой
 * сайт — мимо; один запрос на одной странице — одна строка: http и https,
 * www, «/» на конце и ?… складываются, место — среднее по показам.
 */
export function akRows(api: ScApiRow[], ids: AkSiteIds): AkRow[] {
  const acc = new Map<string, { phrase: string, page: string, impressions: number, clicks: number, weighted: number, positions: number }>()
  for (const r of api) {
    const phrase = akPhrase(r.keys?.[0] ?? '')
    const path = scPath(r.keys?.[1] ?? '')
    if (!phrase || phrase.length > AK_PHRASE_MAX || !path)
      continue
    const page = path.slice(0, AK_PAGE_MAX)
    const key = `${page}\n${phrase}`
    const cur = acc.get(key) ?? { phrase, page, impressions: 0, clicks: 0, weighted: 0, positions: 0 }
    const shows = Math.max(0, Math.round(r.impressions ?? 0))
    cur.impressions += shows
    cur.clicks += Math.max(0, Math.round(r.clicks ?? 0))
    if (r.position && r.position > 0) {
      cur.weighted += r.position * Math.max(shows, 1)
      cur.positions += Math.max(shows, 1)
    }
    acc.set(key, cur)
  }
  return [...acc.values()].map(a => ({
    phrase: a.phrase,
    page: a.page,
    ...akPageIds(a.page, ids),
    impressions: a.impressions,
    clicks: a.clicks,
    position: a.positions ? Math.round((a.weighted / a.positions) * 100) / 100 : null,
  }))
}

// ---------- словарь: запрос со всех страниц вместе ----------

export interface AkStoredRow extends AkPageIds {
  phrase: string
  page: string
  impressions: number
  clicks: number
  position: number | null
  first_seen: string
}

export interface AkPhrase {
  phrase: string
  impressions: number
  clicks: number
  /** Среднее место сайта по показам; null — Google не дал */
  position: number | null
  /** На скольких страницах сайта Google его показывал */
  pages: number
  /** Когда хранилище узнало запрос */
  firstSeen: string
}

/** Запрос со всех страниц вместе, «не использовать» — мимо; частые первыми */
export function akMerge(rows: Pick<AkStoredRow, 'phrase' | 'impressions' | 'clicks' | 'position' | 'first_seen'>[], stops: ReadonlySet<string> = new Set()): AkPhrase[] {
  const acc = new Map<string, { impressions: number, clicks: number, weighted: number, positions: number, pages: number, firstSeen: string }>()
  for (const r of rows) {
    if (stops.has(r.phrase))
      continue
    const cur = acc.get(r.phrase) ?? { impressions: 0, clicks: 0, weighted: 0, positions: 0, pages: 0, firstSeen: r.first_seen }
    cur.impressions += r.impressions
    cur.clicks += r.clicks
    cur.pages += 1
    if (r.position) {
      cur.weighted += Number(r.position) * Math.max(r.impressions, 1)
      cur.positions += Math.max(r.impressions, 1)
    }
    if (r.first_seen < cur.firstSeen)
      cur.firstSeen = r.first_seen
    acc.set(r.phrase, cur)
  }
  return [...acc.entries()]
    .map(([phrase, a]) => ({
      phrase,
      impressions: a.impressions,
      clicks: a.clicks,
      position: a.positions ? Math.round((a.weighted / a.positions) * 10) / 10 : null,
      pages: a.pages,
      firstSeen: a.firstSeen,
    }))
    .sort((a, b) => b.impressions - a.impressions || b.clicks - a.clicks || a.phrase.localeCompare(b.phrase, 'ru'))
}

/** Раздел и все его подразделы — текст раздела про всё дерево; петля в родителях не вешает */
export function akSubtree(categories: { id: string, parent_id: string | null }[], rootId: string): Set<string> {
  const children = new Map<string, string[]>()
  for (const c of categories) {
    if (c.parent_id)
      children.set(c.parent_id, [...(children.get(c.parent_id) ?? []), c.id])
  }
  const out = new Set<string>([rootId])
  const queue = [rootId]
  while (queue.length) {
    for (const child of children.get(queue.shift()!) ?? []) {
      if (!out.has(child)) {
        out.add(child)
        queue.push(child)
      }
    }
  }
  return out
}

export type AkScope = 'category' | 'brand' | 'product'

/** Строки области: раздел — со всеми подразделами, бренд, товар */
export function akScopeRows<T extends AkStoredRow>(rows: T[], scope: AkScope, id: string, categories: { id: string, parent_id: string | null }[] = []): T[] {
  if (scope === 'category') {
    const tree = akSubtree(categories, id)
    return rows.filter(r => r.category_id && tree.has(r.category_id))
  }
  if (scope === 'brand')
    return rows.filter(r => r.brand_id === id)
  return rows.filter(r => r.product_id === id)
}

export interface AkEntity {
  id: string
  name: string
  impressions: number
  /** Разных запросов */
  phrases: number
  top: string[]
}

/** Список разделов, брендов или товаров с запросами — по показам, без пустых */
export function akEntities(rows: AkStoredRow[], scope: AkScope, names: Map<string, string>, categories: { id: string, parent_id: string | null }[] = [], stops: ReadonlySet<string> = new Set()): AkEntity[] {
  const out: AkEntity[] = []
  for (const [id, name] of names) {
    const merged = akMerge(akScopeRows(rows, scope, id, categories), stops)
    if (!merged.length)
      continue
    out.push({
      id,
      name,
      impressions: merged.reduce((s, p) => s + p.impressions, 0),
      phrases: merged.length,
      top: merged.slice(0, AK_TOP_PHRASES).map(p => p.phrase),
    })
  }
  return out.sort((a, b) => b.impressions - a.impressions || a.name.localeCompare(b.name, 'ru'))
}

// ---------- в задания ИИ ----------

export interface AkSiteTopic {
  name: string
  phrases: AkPhrase[]
  /** Не тема, а вид товара — запрос разбора ИИ (13.12.2026, utils/offerKind.ts) */
  kind?: boolean
}

/**
 * Запросы темы товара: где есть слово темы (match_terms), как на «Товарах
 * поставщиков». Уже ушедшие модели (блок СПРОС, прошлая тема) — мимо.
 */
export function akTopicPhrases(phrases: AkPhrase[], topic: Pick<OfferDemandTopic, 'keywords' | 'match_terms'>, skip: ReadonlySet<string>, limit = AK_WRITER_PHRASES): AkPhrase[] {
  return phrases.filter(p => !skip.has(p.phrase) && topicMatches(topic, p.phrase)).slice(0, limit)
}

/**
 * Чужие темы товара: не выбраны для него и не подходят к его подписи и
 * названию. Запрос со словом такой темы — про другой товар: на снимке боя
 * 3.12.2026 пожарной машинке из темы «Машинки» уходили «толокар машинка» и
 * «радиоуправляемая машинка».
 */
export function akForeignTopics<T extends Pick<OfferDemandTopic, 'topic_id' | 'keywords' | 'match_terms'>>(all: T[], chosen: Pick<OfferDemandTopic, 'topic_id'>[], text: string): T[] {
  const ids = new Set(chosen.map(t => t.topic_id))
  return all.filter(t => !ids.has(t.topic_id) && !topicMatches(t, text))
}

/**
 * Темы товара → блоки запросов сайта; одна фраза — один раз. Мимо — запросы
 * с одним показом и со словом чужой темы (akForeignTopics).
 */
export function akSiteTopics(phrases: AkPhrase[], topics: Pick<OfferDemandTopic, 'name' | 'keywords' | 'match_terms'>[], skip: ReadonlySet<string> = new Set(), foreign: Pick<OfferDemandTopic, 'keywords' | 'match_terms'>[] = []): AkSiteTopic[] {
  const pool = phrases.filter(p => p.impressions >= AK_SITE_MIN_IMPRESSIONS && !foreign.some(t => topicMatches(t, p.phrase)))
  const used = new Set(skip)
  const out: AkSiteTopic[] = []
  for (const t of topics) {
    const found = akTopicPhrases(pool, t, used)
    found.forEach(p => used.add(p.phrase))
    if (found.length)
      out.push({ name: t.name, phrases: found })
  }
  return out
}

/** Строка хранилища с карточкой товара — для вида товара */
export type AkSiteRow = Pick<AkStoredRow, 'phrase' | 'impressions' | 'clicks' | 'position' | 'first_seen'> & { productId: string | null }

/**
 * Запросы вида товара для блока ПОИСК ПО САЙТУ (13.12.2026, utils/offerKind.ts):
 * со всеми словами вида и со страниц своих товаров этого вида — как строка
 * вида на «Товарах поставщиков». Мимо — с одним показом, уже ушедшие в СПРОС
 * и «Не использовать» (skip) и со словом чужой темы.
 */
export function akKindPhrases(rows: AkSiteRow[], kindPhrase: string, products: KindProduct[], skip: ReadonlySet<string> = new Set(), foreign: Pick<OfferDemandTopic, 'keywords' | 'match_terms'>[] = [], limit = AK_WRITER_PHRASES): AkPhrase[] {
  const stems = kindStems(kindPhrase)
  if (!stems.length)
    return []
  const ours = new Set(products.filter(p => kindFits(stems, kindStems(p.text))).map(p => p.id))
  const picked = rows.filter(r => (r.productId && ours.has(r.productId)) || kindFits(stems, kindStems(r.phrase)))
  return akMerge(picked, skip)
    .filter(p => p.impressions >= AK_SITE_MIN_IMPRESSIONS && !foreign.some(t => topicMatches(t, p.phrase)))
    .slice(0, limit)
}

const shows = (n: number) => `${n.toLocaleString('ru-RU').replace(/\s/g, ' ')} ${plural(n, 'показ', 'показа', 'показов')}`

/** Блок ПОИСК ПО САЙТУ для сообщения модели; запросов нет — пустая строка */
export function akSiteBlock(topics: AkSiteTopic[]): string {
  if (!topics.some(t => t.phrases.length))
    return ''
  return [
    'ПОИСК ПО САЙТУ (запросы, по которым Google уже показывает uhti.kz: показов за 3 месяца и среднее место сайта):',
    ...topics.flatMap(t => [
      t.kind ? `Такие товары («${t.name}»):` : `Тема «${t.name}»:`,
      ...t.phrases.map(p => `- ${p.phrase} — ${shows(p.impressions)}${p.position ? `, место ${Math.max(1, Math.round(p.position))}` : ''}`),
    ]),
  ].join('\n')
}

/** Всё, что ушло модели из Search Console, — для карточки «Тексты от ИИ» */
export interface AkSentPhrase {
  phrase: string
  impressions: number
}
export const akSentPhrases = (topics: AkSiteTopic[]): AkSentPhrase[] => topics.flatMap(t => t.phrases.map(p => ({ phrase: p.phrase, impressions: p.impressions })))

/** Правила владельца для системного промпта; нет — пустая строка */
export function akRulesBlock(rules: string[]): string {
  if (!rules.length)
    return ''
  return [
    'ПРАВИЛА ВЛАДЕЛЬЦА МАГАЗИНА (выполняй их; если правило спорит с правдой о товаре — правда важнее):',
    ...rules.map(r => `- ${r}`),
  ].join('\n')
}

/** «Как люди ищут» для кнопки «Скопировать промпт»: частые первыми, с показами */
export function akPromptLine(phrases: AkPhrase[], limit = AK_PROMPT_PHRASES): string {
  if (!phrases.length)
    return ''
  return `${phrases.slice(0, limit).map(p => `${p.phrase} (${p.impressions})`).join(', ')} — запросы из Google Search Console, в скобках показов за 3 месяца`
}

// ---------- правила и «не использовать» ----------

export function akRuleText(raw: unknown): string | { error: string } {
  const text = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : ''
  if (text.length < AK_RULE_MIN)
    return { error: 'Напишите правило — хотя бы несколько слов' }
  if (text.length > AK_RULE_MAX)
    return { error: `Правило длиннее ${AK_RULE_MAX} знаков — разбейте на несколько` }
  return text
}

export function akStopText(raw: unknown): string | { error: string } {
  const text = typeof raw === 'string' ? akPhrase(raw) : ''
  if (!text)
    return { error: 'Нужен запрос' }
  if (text.length > AK_PHRASE_MAX)
    return { error: `Запрос длиннее ${AK_PHRASE_MAX} знаков` }
  return text
}

// ---------- ответ раздела ----------

export interface AkRefreshInfo {
  id: number
  at: string
  windowStart: string
  windowEnd: string
  phrases: number
  pages: number
  newPhrases: number
  /** Первое обновление — «новые» это всё */
  first: boolean
}

export interface AkRule {
  id: number
  text: string
  createdAt: string
  /** Кто спрятал запрос: владелец, правило агента, модель агента (4.12.2026); нет — владелец */
  source?: 'owner' | 'auto' | 'ai'
  /** Почему спрятал агент */
  reason?: string | null
}

/**
 * GET /api/admin/ai-knowledge. not-installed — миграции 20261203120000 нет;
 * key — ключ Search Console из карточки «Сайт в Google» (no-key — не задан,
 * not-installed — нет его миграции).
 */
export type AkPanel
  = | { state: 'not-installed' }
    | {
      state: 'ok'
      key: 'ok' | 'no-key' | 'not-installed'
      refresh: AkRefreshInfo | null
      /** Обновление старое или его нет, а ключ есть — страница обновит сама */
      stale: boolean
      lists: Record<AkScope, AkEntity[]>
      rules: AkRule[]
      stops: AkRule[]
      /** «Спрос на рынке»: фраз в базе и фраз с числом поисков; top — самые большие числа, на корешки папок в «Библиотеке» */
      demand: { phrases: number, withVolume: number, top?: number[] }
      /** Чистка запросов агентом (4.12.2026); null — миграции 20261204120000 нет */
      cleanup?: AkCleanupState | null
      /** Дорога текста в «Библиотеке»: тексты агента в пути (7.12.2026); null — миграции черновиков нет */
      flow?: AkFlow | null
      /** Труба Merchant Center (7.12.2026): последний налив; null — не наливали; 'not-installed' — миграции 20261207140000 нет */
      merchant?: AkMerchantInfo | null | 'not-installed'
      /** Налив старше суток или его нет, а ключ есть — страница нальёт сама */
      merchantStale?: boolean
      /** Когда налив или чистка последний раз кончились (8.12.2026); пульс новее — страница перечитывает знания */
      doneAt?: string | null
    }

export const AK_SCOPE_LABEL: Record<AkScope, string> = { category: 'Разделы', brand: 'Бренды', product: 'Товары' }
