import type { SupabaseClient } from '@supabase/supabase-js'
import type { AkEntity, AkPanel, AkPhrase, AkRefreshInfo, AkRule, AkScope, AkSiteIds, AkSiteRow, AkSiteTopic, AkStoredRow } from '~/utils/aiKnowledge'
import type { OfferDemandTopic } from '~/utils/offerDemand'
import type { KindProduct } from '~/utils/offerKind'
import type { ScKeyFile } from '~/utils/searchConsole'
import { akEntities, akKindPhrases, akMerge, akPourStale, akPromptLine, akRows, akScopeRows, akSiteTopics, akSubtree, akWindow } from '~/utils/aiKnowledge'
import { aiKnowledgeCleanupState } from './aiKnowledgeCleanup'
import { aiLeased, AK_POUR_LEASE } from './aiLease'
import { searchConsoleKey, searchConsoleQueryPages, searchConsoleSite } from './searchConsole'

/**
 * «Прокачать ИИ» (3 декабря 2026): хранилище знаний для текстов ИИ —
 * миграция 20261203120000_ai_knowledge. Расчёты — utils/aiKnowledge.ts.
 *
 * Обновление: запросы по страницам из Search Console за 3 месяца (ключ —
 * из карточки «Сайт в Google») → строки хранилища → одна транзакция в базе.
 * Задания ИИ читают только строки последнего обновления.
 */

/** Миграции хранилища нет: таблицы (PGRST205, 42P01) или функции (PGRST202, 42883) */
export function aiKnowledgeNotInstalled(error: { code?: string } | null | undefined): boolean {
  return ['PGRST205', '42P01', 'PGRST202', '42883'].includes(error?.code ?? '')
}

/**
 * Запись в хранилище не удалась. Миграции нет — 409: PostgREST 12 на запись в
 * несуществующую таблицу отвечает {} без кода и текста, такую ошибку тоже
 * считаем «миграции нет».
 */
export function aiKnowledgeWriteFailure(error: { code?: string, message?: string }): never {
  if (aiKnowledgeNotInstalled(error) || (!error.code && !error.message))
    throw createError({ statusCode: 409, message: 'Сначала миграция 20261203120000 (CI «Миграции Supabase», APPLY)' })
  throw createError({ statusCode: 500, message: error.message })
}

type DbError = { code?: string, message: string } | null
const PAGE = 1000
/** Самые большие числа спроса — на корешки папок в «Библиотеке»: больше на полку не встаёт */
const DEMAND_TOP = 22
/** Идентификаторов в одном .in(): адрес запроса — до ~8 КБ, uuid с запятой в адресе — 39 знаков */
const IDS_PER_QUERY = 100

/** Все строки страницами: PostgREST отдаёт не больше 1000 за раз; ошибка — с кодом, как пришла */
async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null, error: DbError }>): Promise<{ rows: T[], error: DbError }> {
  const rows: T[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1)
    if (error)
      return { rows, error }
    rows.push(...(data ?? []))
    if (!data || data.length < PAGE)
      return { rows, error: null }
  }
}

function fail(error: { message: string }): never {
  throw createError({ statusCode: 500, message: error.message })
}

const ROW_COLUMNS = 'phrase, page, page_kind, product_id, category_id, brand_id, impressions, clicks, position, first_seen'

interface RefreshRow { id: number, created_at: string, window_start: string, window_end: string, phrases: number, pages: number, new_phrases: number }

/** Последнее обновление; null — обновлений ещё не было */
export async function latestRefresh(db: SupabaseClient): Promise<{ info: AkRefreshInfo | null, error: DbError }> {
  const { data, error } = await db.from('ai_knowledge_refreshes')
    .select('id, created_at, window_start, window_end, phrases, pages, new_phrases')
    .order('id', { ascending: false })
    .limit(2)
  if (error)
    return { info: null, error }
  const [last, before] = (data ?? []) as RefreshRow[]
  if (!last)
    return { info: null, error: null }
  return {
    info: {
      id: Number(last.id),
      at: last.created_at,
      windowStart: last.window_start,
      windowEnd: last.window_end,
      phrases: last.phrases,
      pages: last.pages,
      newPhrases: last.new_phrases,
      first: !before,
    },
    error: null,
  }
}

async function rulesOf(db: SupabaseClient): Promise<{ rules: AkRule[], stops: AkRule[], error: DbError }> {
  // Кто спрятал и почему — с миграции 20261204120000; без неё — как прежде
  const query = (columns: string) => allRows<Record<string, unknown>>((from, to) => db.from('ai_knowledge_rules').select(columns).order('created_at').order('id').range(from, to) as unknown as PromiseLike<{ data: Record<string, unknown>[] | null, error: DbError }>)
  let res = await query('id, kind, text, created_at, source, reason')
  if (res.error?.code === '42703')
    res = await query('id, kind, text, created_at')
  const { error } = res
  const rows = res.rows as { id: number, kind: 'rule' | 'stop', text: string, created_at: string, source?: AkRule['source'], reason?: string | null }[]
  const to = (r: typeof rows[number]): AkRule => ({ id: Number(r.id), text: r.text, createdAt: r.created_at, source: r.source ?? 'owner', reason: r.reason ?? null })
  return { rules: rows.filter(r => r.kind === 'rule').map(to), stops: rows.filter(r => r.kind === 'stop').map(to), error }
}

const toRow = (r: AkStoredRow): AkStoredRow => ({ ...r, impressions: Number(r.impressions), clicks: Number(r.clicks), position: r.position === null ? null : Number(r.position) })

// ---------- раздел «Прокачать ИИ» ----------

export async function aiKnowledgePanel(db: SupabaseClient, now = new Date()): Promise<AkPanel> {
  const [refresh, rules] = await Promise.all([latestRefresh(db), rulesOf(db)])
  if (aiKnowledgeNotInstalled(refresh.error) || aiKnowledgeNotInstalled(rules.error))
    return { state: 'not-installed' }
  if (refresh.error)
    fail(refresh.error)
  if (rules.error)
    fail(rules.error)

  const keyRaw = await searchConsoleKey(db)
  const key = keyRaw === 'not-installed' ? 'not-installed' : keyRaw ? 'ok' : 'no-key'
  const info = refresh.info
  const stale = key === 'ok' && akPourStale(info?.at, now)

  const lists: Record<AkScope, AkEntity[]> = { category: [], brand: [], product: [] }
  if (info) {
    const [rowsRes, cats, brands] = await Promise.all([
      allRows<AkStoredRow>((from, to) => db.from('ai_knowledge_phrases').select(ROW_COLUMNS).eq('refresh_id', info.id).order('id').range(from, to)),
      db.from('categories').select('id, name, parent_id'),
      db.from('brands').select('id, name'),
    ])
    if (rowsRes.error)
      fail(rowsRes.error)
    if (cats.error || brands.error)
      fail((cats.error ?? brands.error)!)
    const rows = rowsRes.rows.map(toRow)
    const productIds = [...new Set(rows.map(r => r.product_id).filter((id): id is string => Boolean(id)))]
    // На бою 3.12.2026 с запросами — 120 товаров: одним .in() это уже 4,7 КБ адреса, и он растёт с каталогом
    const products: { id: string, name: string }[] = []
    for (let i = 0; i < productIds.length; i += IDS_PER_QUERY) {
      const { data, error } = await db.from('products').select('id, name').in('id', productIds.slice(i, i + IDS_PER_QUERY))
      if (error)
        fail(error)
      products.push(...((data ?? []) as { id: string, name: string }[]))
    }
    const stops = new Set(rules.stops.map(s => s.text))
    const tree = (cats.data ?? []) as { id: string, name: string, parent_id: string | null }[]
    const nameMap = (list: { id: string, name: string }[]) => new Map(list.map(x => [x.id, x.name.trim()]))
    lists.category = akEntities(rows, 'category', nameMap(tree), tree, stops)
    lists.brand = akEntities(rows, 'brand', nameMap((brands.data ?? []) as { id: string, name: string }[]), [], stops)
    lists.product = akEntities(rows, 'product', nameMap(products), [], stops)
  }

  const [all, withVolume] = await Promise.all([
    db.from('market_demand_keywords').select('keyword', { count: 'exact', head: true }),
    db.from('market_demand_keywords').select('search_volume', { count: 'exact' }).gt('search_volume', 0).order('search_volume', { ascending: false }).limit(DEMAND_TOP),
  ])

  return {
    state: 'ok',
    key,
    refresh: info,
    stale,
    lists,
    rules: rules.rules,
    stops: rules.stops,
    demand: { phrases: all.count ?? 0, withVolume: withVolume.count ?? 0, top: ((withVolume.data ?? []) as { search_volume: number }[]).map(r => Number(r.search_volume)) },
    cleanup: await aiKnowledgeCleanupState(db, now),
  }
}

/** Запросы раздела (со всеми подразделами), бренда или товара — последнего обновления, без «не использовать» */
export async function aiKnowledgeScope(db: SupabaseClient, scope: AkScope, id: string): Promise<AkPhrase[]> {
  const [refresh, rules] = await Promise.all([latestRefresh(db), rulesOf(db)])
  if (aiKnowledgeNotInstalled(refresh.error))
    return []
  if (refresh.error || rules.error)
    fail((refresh.error ?? rules.error)!)
  if (!refresh.info)
    return []
  const refreshId = refresh.info.id
  let tree: { id: string, parent_id: string | null }[] = []
  let res: { rows: AkStoredRow[], error: DbError }
  if (scope === 'category') {
    const cats = await db.from('categories').select('id, parent_id')
    if (cats.error)
      fail(cats.error)
    tree = (cats.data ?? []) as typeof tree
    const subtree = [...akSubtree(tree, id)]
    res = await allRows<AkStoredRow>((from, to) => db.from('ai_knowledge_phrases').select(ROW_COLUMNS).eq('refresh_id', refreshId).in('category_id', subtree).order('id').range(from, to))
  }
  else {
    res = await allRows<AkStoredRow>((from, to) => db.from('ai_knowledge_phrases').select(ROW_COLUMNS).eq('refresh_id', refreshId).eq(scope === 'brand' ? 'brand_id' : 'product_id', id).order('id').range(from, to))
  }
  if (res.error)
    fail(res.error)
  return akMerge(akScopeRows(res.rows.map(toRow), scope, id, tree), new Set(rules.stops.map(s => s.text)))
}

/**
 * Для кнопки «Скопировать промпт»: «Как люди ищут» — запросы раздела,
 * бренда; у товара — его страницы, а не хватило — его раздела. И правила.
 */
export async function aiKnowledgePrompt(db: SupabaseClient, scope: AkScope, id: string, categoryId?: string | null): Promise<{ queries: string, rules: string[] }> {
  const [own, rules] = await Promise.all([aiKnowledgeScope(db, scope, id), rulesOf(db)])
  let phrases = own
  if (scope === 'product' && categoryId && own.length < 5) {
    const seen = new Set(own.map(p => p.phrase))
    phrases = [...own, ...(await aiKnowledgeScope(db, 'category', categoryId)).filter(p => !seen.has(p.phrase))]
  }
  return { queries: akPromptLine(phrases), rules: aiKnowledgeNotInstalled(rules.error) ? [] : rules.rules.map(r => r.text) }
}

// ---------- обновление из Search Console ----------

async function siteIds(db: SupabaseClient): Promise<AkSiteIds> {
  const [cats, brands, products] = await Promise.all([
    db.from('categories').select('id, slug'),
    db.from('brands').select('id, slug'),
    allRows<{ id: string, slug: string | null, category_id: string | null, brand_id: string | null }>((from, to) => db.from('products').select('id, slug, category_id, brand_id').order('id').range(from, to)),
  ])
  if (cats.error || brands.error)
    fail((cats.error ?? brands.error)!)
  if (products.error)
    fail(products.error)
  const bySlug = (list: { id: string, slug: string | null }[]) => new Map(list.filter(x => x.slug).map(x => [x.slug!, x.id]))
  return {
    categories: bySlug((cats.data ?? []) as { id: string, slug: string | null }[]),
    brands: bySlug((brands.data ?? []) as { id: string, slug: string | null }[]),
    products: new Map(products.rows.filter(p => p.slug).map(p => [p.slug!, { id: p.id, categoryId: p.category_id, brandId: p.brand_id }])),
  }
}

export interface AiKnowledgeRefreshResult {
  refreshId: number
  phrases: number
  pages: number
  newPhrases: number
  windowStart: string
  windowEnd: string
}

/**
 * Налив пропущен (8.12.2026): busy — уже идёт (другая вкладка или начат до
 * перезагрузки), fresh — пока страница была открыта, налила другая вкладка
 */
export interface AiPourSkipped { off: 'busy' | 'fresh' }

/**
 * Обновить хранилище из Search Console. Ключа нет — 409; Google не пускает —
 * ScAccessError (маршрут отдаёт его текст как есть). Один налив за раз — под
 * арендой; auto (сама страница при открытии) — только если всё ещё старое.
 */
export async function refreshAiKnowledge(db: SupabaseClient, adminId: string, today = new Date().toISOString().slice(0, 10), opts: { auto?: boolean, now?: Date } = {}): Promise<AiKnowledgeRefreshResult | AiPourSkipped> {
  const key = await searchConsoleKey(db)
  if (key === 'not-installed' || !key)
    throw createError({ statusCode: 409, message: 'Сначала ключ Search Console — карточка «Сайт в Google» на «Умном закупе»' })
  const r = await aiLeased(db, AK_POUR_LEASE, async () => {
    if (opts.auto) {
      const last = await latestRefresh(db)
      if (!last.error && !akPourStale(last.info?.at, opts.now ?? new Date()))
        return { off: 'fresh' } as const
    }
    return pourSearchConsole(db, adminId, key, today)
  })
  return r === 'busy' ? { off: 'busy' } : r
}

async function pourSearchConsole(db: SupabaseClient, adminId: string, key: ScKeyFile, today: string): Promise<AiKnowledgeRefreshResult> {
  const site = await searchConsoleSite(key)
  const { start, end } = akWindow(today)
  const [api, ids] = await Promise.all([searchConsoleQueryPages(key, site, start, end), siteIds(db)])
  const rows = akRows(api, ids)
  // Пустое обновление стало бы последним — и ИИ остался бы без знаний до следующего
  if (!rows.length)
    throw createError({ statusCode: 502, message: 'Search Console не вернул ни одного запроса по сайту за 3 месяца — знания оставлены прежними' })
  const { data, error } = await db.rpc('ai_knowledge_save_search_console', { p_window_start: start, p_window_end: end, p_rows: rows, p_admin: adminId })
  if (aiKnowledgeNotInstalled(error))
    throw createError({ statusCode: 409, message: 'Сначала миграция 20261203120000 (CI «Миграции Supabase», APPLY)' })
  if (error)
    fail(error)
  const r = data as { refresh_id: number, phrases: number, pages: number, new_phrases: number }
  return { refreshId: Number(r.refresh_id), phrases: r.phrases, pages: r.pages, newPhrases: r.new_phrases, windowStart: start, windowEnd: end }
}

// ---------- в «Тексты для сайта» ----------

export interface AiKnowledgeForWriter {
  refreshId: number | null
  rules: string[]
  stops: Set<string>
}

const EMPTY: AiKnowledgeForWriter = { refreshId: null, rules: [], stops: new Set() }

/** Правила, «не использовать» и последнее обновление. Хранилища нет или база не ответила — пусто: текст пишется без него */
export async function aiKnowledgeForWriter(db: SupabaseClient): Promise<AiKnowledgeForWriter> {
  try {
    const [refresh, rules] = await Promise.all([latestRefresh(db), rulesOf(db)])
    if (refresh.error || rules.error) {
      if (!aiKnowledgeNotInstalled(refresh.error ?? rules.error))
        console.error('[ai-knowledge] знания не прочитаны', (refresh.error ?? rules.error)!.message)
      return EMPTY
    }
    return { refreshId: refresh.info?.id ?? null, rules: rules.rules.map(r => r.text), stops: new Set(rules.stops.map(s => s.text)) }
  }
  catch (e) {
    console.error('[ai-knowledge] знания не прочитаны', (e as Error).message)
    return EMPTY
  }
}

/*
 * Шаг 5 агента (7.12.2026): показы сайта в Google по темам «Спроса» — для
 * «Товаров поставщиков»; с 13.12.2026 и по виду товара (utils/offerKind.ts):
 * ему нужна и карточка товара, на которой Google показывал сайт. Запросы
 * обновления (около 3 000 строк) держим в памяти, пока не придёт новое
 * обновление: страницу открывают часто, а трафик Supabase ограничен.
 */
let sitePhrases: { refreshId: number, rows: AkSiteRow[] } | null = null

/**
 * Запросы последнего обновления знаний и «Не использовать»; знаний нет или
 * ошибка — null (страница работает как раньше). `knowledge` — уже прочитанные
 * знания Писателя: без лишнего круга до базы.
 */
export async function aiKnowledgeSiteShows(db: SupabaseClient, knowledge?: AiKnowledgeForWriter): Promise<{ rows: AkSiteRow[], stops: ReadonlySet<string> } | null> {
  const k = knowledge ?? await aiKnowledgeForWriter(db)
  if (!k.refreshId)
    return null
  if (sitePhrases?.refreshId !== k.refreshId) {
    const res = await allRows<Omit<AkSiteRow, 'productId'> & { product_id: string | null }>((from, to) => db.from('ai_knowledge_phrases')
      .select('phrase, impressions, clicks, position, first_seen, product_id')
      .eq('refresh_id', k.refreshId!)
      .order('id')
      .range(from, to))
    if (res.error) {
      console.error('[ai-knowledge] показы сайта не прочитаны', res.error.message)
      return null
    }
    sitePhrases = {
      refreshId: k.refreshId,
      rows: res.rows.map(r => ({
        phrase: r.phrase,
        impressions: Number(r.impressions),
        clicks: Number(r.clicks),
        position: r.position === null ? null : Number(r.position),
        first_seen: r.first_seen,
        productId: r.product_id,
      })),
    }
  }
  return { rows: sitePhrases.rows, stops: k.stops }
}

interface KindProductRow { id: string, name: string, stock_quantity: number | null, brands: { name: string } | null, categories: { name: string } | null }

/** Свои активные товары для вида товара (utils/offerKind.ts): название, бренд и раздел, как у тем; не прочлись — null */
export async function kindProducts(db: SupabaseClient): Promise<KindProduct[] | null> {
  const res = await allRows<KindProductRow>((from, to) => db.from('products')
    .select('id, name, stock_quantity, brands(name), categories(name)')
    .eq('is_active', true)
    .order('id')
    .range(from, to) as unknown as PromiseLike<{ data: KindProductRow[] | null, error: DbError }>)
  if (res.error) {
    console.error('[ai-knowledge] свои товары для вида не прочлись', res.error.message)
    return null
  }
  return res.rows.map(p => ({ id: p.id, text: [p.name, p.brands?.name, p.categories?.name].filter(Boolean).join(' · '), inStock: (p.stock_quantity ?? 0) > 0 }))
}

/**
 * Запросы сайта по виду товара — блок ПОИСК ПО САЙТУ Описателя и «На сайт»
 * (13.12.2026): как строка вида на «Товарах поставщиков», а не вся тема.
 * Знаний нет или ошибка — пусто.
 */
export async function aiKnowledgeKindSite(db: SupabaseClient, knowledge: AiKnowledgeForWriter, kindPhrase: string, skip: ReadonlySet<string>, foreign: Pick<OfferDemandTopic, 'keywords' | 'match_terms'>[]): Promise<AkSiteTopic[]> {
  const [shows, products] = await Promise.all([aiKnowledgeSiteShows(db, knowledge), kindProducts(db)])
  if (!shows)
    return []
  const phrases = akKindPhrases(shows.rows, kindPhrase, products ?? [], new Set([...skip, ...shows.stops]), foreign)
  return phrases.length ? [{ name: kindPhrase, kind: true, phrases }] : []
}

/** Шаблон слова темы для ilike: «магнитн*конструктор» → «*магнитн*конструктор*» */
const likeTerm = (term: string) => `"*${term.toLowerCase().replace(/["\\]/g, '')}*"`

/**
 * Запросы сайта по темам товара (блок ПОИСК ПО САЙТУ): база отбирает строки
 * со словом темы грубо (ilike), точно — akSiteTopics по тем же правилам, что
 * темы на «Товарах поставщиков». Ошибка — пусто.
 */
export async function aiKnowledgeSiteTopics(db: SupabaseClient, knowledge: AiKnowledgeForWriter, topics: Pick<OfferDemandTopic, 'name' | 'keywords' | 'match_terms'>[], skip: ReadonlySet<string>, foreign: Pick<OfferDemandTopic, 'keywords' | 'match_terms'>[] = []): Promise<AkSiteTopic[]> {
  const terms = [...new Set(topics.flatMap(t => (t.match_terms.length ? t.match_terms : t.keywords)).filter(Boolean))]
  if (!knowledge.refreshId || !terms.length)
    return []
  try {
    const res = await allRows<Pick<AkStoredRow, 'phrase' | 'impressions' | 'clicks' | 'position' | 'first_seen'>>((from, to) => db.from('ai_knowledge_phrases')
      .select('phrase, impressions, clicks, position, first_seen')
      .eq('refresh_id', knowledge.refreshId!)
      .or(terms.map(t => `phrase.ilike.${likeTerm(t)}`).join(','))
      .order('id')
      .range(from, to))
    if (res.error) {
      console.error('[ai-knowledge] запросы сайта не прочитаны', res.error.message)
      return []
    }
    const phrases = akMerge(res.rows.map(r => ({ ...r, impressions: Number(r.impressions), clicks: Number(r.clicks), position: r.position === null ? null : Number(r.position) })), knowledge.stops)
    return akSiteTopics(phrases, topics, new Set([...skip, ...knowledge.stops]), foreign)
  }
  catch (e) {
    console.error('[ai-knowledge] запросы сайта не прочитаны', (e as Error).message)
    return []
  }
}
