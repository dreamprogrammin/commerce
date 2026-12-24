import type { SupabaseClient } from '@supabase/supabase-js'
import type { RateLimits, SupplierPost } from '../../supabase/functions/_shared/supplierVisionCore'
import type { VisionReader } from './supplierVision'
import type { ChannelPost, ReadOptions } from './telegramAccount'
import type { DemandTopic } from '~/utils/marketDemand'
import type { OfferDemandTopic, TopicSite } from '~/utils/offerDemand'
import type { OfferKind } from '~/utils/offerKind'
import type { CoveragePost, DemandCoverage, OfferNarrowSummary } from '~/utils/offerQueries'
import type { StockContext, StockProduct } from '~/utils/offerStock'
import type { Offer, OfferChannel, OfferItem, OfferReading, OfferStatus } from '~/utils/supplierOfferList'
import type { PreviewPost } from '~/utils/telegramPreview'
import { Buffer } from 'node:buffer'
import process from 'node:process'
import { savedOfferTexts } from '~/utils/aiWriter'
import { topicSiteDemand } from '~/utils/offerDemand'
import { GUESS_DUE_FILTER, guessesOf, guessIsCurrent } from '~/utils/offerGuess'
import { offerKinds } from '~/utils/offerKind'
import { demandCoverage, QUERIES_DUE_FILTER, queryLists } from '~/utils/offerQueries'
import { stockIndex, stockMatchesFor } from '~/utils/offerStock'
import { POSTS_DAYS, postsByDay } from '~/utils/supplierOfferList'
import { isPreviewPage, parsePreviewPosts } from '~/utils/telegramPreview'
import { aiKnowledgeSiteShows, kindProducts } from './aiKnowledge'
import { pgrstTableNotFound } from './pgrstErrors'
import { serpCards } from './serpCheck'
import { loadVisionReader, offerItemsReader, readFailure, visionModel } from './supplierVision'
import { meterNotInstalled } from './usageMeters'

/**
 * «Товары поставщиков» (4 ноября 2026) — список ссылок умного закупа на
 * /admin/supplier-offers. Товар — фото поста со своей подписью
 * (utils/supplierPosts.ts). Кнопка «Собрать» берёт новые посты канала после
 * прочитанного: открытого — со страницы t.me/s/<имя>, без аккаунта;
 * закрытого — аккаунтом со страницы «Аккаунт Telegram».
 *
 * Фото с t.me живут меньше суток, поэтому первое фото товара ложится в
 * закрытый бакет supplier-photos, а в строку — ссылка на него, подписанная на
 * OFFER_DAYS. Столько товар и держится: старше сборщик удаляет вместе с фото.
 * Фото — около 800 px: на снимках поставщиков артикул и цена, их должно быть
 * видно. Размер — около 100 КБ, у @amr_toys 10–58 постов в день (29.10–4.11):
 * за 30 дней ~80 МБ из 1 ГБ хранилища.
 *
 * Один запрос — один канал и до PER_COLLECT товаров: функция Vercel не висит,
 * а страница продолжает, пока сборщик отвечает `more`.
 *
 * Название, артикул и цену с фото читает ИИ (5 ноября 2026,
 * server/utils/supplierVision.ts) — сразу при сборе, пока фото ещё в памяти:
 * лишнего трафика из хранилища нет. Не прочёлся — «Прочитать» на странице,
 * тогда фото берётся из бакета. Без миграции 20261105120000 и без ключа ИИ
 * товары собираются, как прежде, только без чтения.
 */

const BUCKET = 'supplier-photos'
/** Столько дней товар держится в списке */
const OFFER_DAYS = 30
/** Первый сбор канала — посты за столько дней */
const FIRST_DAYS = 3
/** Товаров канала за один запрос */
const PER_COLLECT = 30
/** Страниц t.me/s за один запрос, не больше */
const MAX_PAGES = 15
/** Столько товаров отдаёт страница списка; остальные — после разбора этих */
const LIST_LIMIT = 300
/** Бакет больше не примет */
const PHOTO_MAX_BYTES = 2 * 1024 * 1024
const DAY_MS = 86_400_000
/** Строк за запрос: больше PostgREST на Supabase не отдаёт и молча обрезает */
const ROWS_PAGE = 1000
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
/** ИИ читает по столько товаров сразу: лимиты провайдера на новом счёте невелики */
const READ_AT_ONCE = 2
/** «Прочитать» за один запрос — товаров не больше */
const REREAD_PER_CALL = 10
/** Новое чтение не начинаем позже этого от начала запроса: функция Vercel живёт до 300 с */
const READ_BUDGET_MS = 120_000

const OFFER_COLUMNS = 'id, channel_id, posted_at, caption, post_url, photo_url, photo_count, status, status_at'
/** Колонки чтения ИИ — миграция 20261105120000 */
const READ_COLUMNS = 'read_items, read_error'
/** Запросы покупателя к товарам — миграция 20261118120000 */
const QUERY_COLUMNS = 'search_queries'
/** Разбор ИИ: как такую вещь ищут, тема по смыслу — миграция 20261122120000 */
const GUESS_COLUMNS = 'demand_guess'
/** Тексты для сайта, написанные ИИ, — миграция 20261126120000 */
const TEXT_COLUMNS = 'written_texts'

interface OfferRow {
  id: string
  channel_id: string
  posted_at: string
  caption: string
  post_url: string
  photo_url: string | null
  photo_count: number
  status: string
  status_at: string | null
  read_items?: unknown
  read_error?: string | null
  search_queries?: unknown
  demand_guess?: unknown
  written_texts?: unknown
}

interface DbError { code?: string, message: string }

/** Все строки выборки — страницами по ROWS_PAGE; ошибка — что успели и она сама */
async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null, error: DbError | null }>): Promise<{ rows: T[], error: DbError | null }> {
  const rows: T[] = []
  for (let from = 0; ; from += ROWS_PAGE) {
    const { data, error } = await page(from, from + ROWS_PAGE - 1)
    if (error)
      return { rows, error }
    rows.push(...((data ?? []) as T[]))
    if (!data || data.length < ROWS_PAGE)
      return { rows, error: null }
  }
}

interface CoverageRow { id: string, search_queries: unknown, demand_guess?: unknown }

/**
 * Посты для долей спроса (coverageOf): новые прочитанные за OFFER_DAYS — все,
 * а не страница списка: в ней не больше LIST_LIMIT. На бою 1.12.2026 — 1 190
 * постов, ≈ 300 КБ JSON, сжатием — в разы меньше (fetch Node просит gzip).
 */
function coverageRows(db: SupabaseClient, since: string, withGuess: boolean) {
  return allRows<CoverageRow>((from, to) => db.from('supplier_offers')
    .select(withGuess ? 'id, search_queries, demand_guess' : 'id, search_queries')
    .eq('status', 'new')
    .gte('posted_at', since)
    .not('read_items->0', 'is', null)
    .order('id')
    .range(from, to))
}

/**
 * Товары новых прочитанных постов по ответу DataForSEO — карточка «Спрос в
 * Google» (макет «SupplierChannels.dc.html», 1.12.2026). Товаров в посте — по
 * фразам или разбору; у поста без того и другого — по read_items, отдельной
 * выборкой (таких почти не бывает, а read_items тяжёлые). Не посчиталось —
 * null: доли не врут нулями.
 */
async function coverageOf(db: SupabaseClient, since: string, main: { rows: CoverageRow[], error: DbError | null }, guessOn: boolean, volumes: Record<string, number | null>, guessVolumes: Record<string, number | null>): Promise<DemandCoverage | null> {
  const bare = new Map<string, number>()
  let error = main.error
  if (!error && main.rows.some(r => !Array.isArray(r.search_queries) && !(guessOn && guessIsCurrent(r.demand_guess)))) {
    const sizes = await allRows<{ id: string, read_items: unknown }>((from, to) => {
      const q = db.from('supplier_offers')
        .select('id, read_items')
        .eq('status', 'new')
        .gte('posted_at', since)
        .not('read_items->0', 'is', null)
        .is('search_queries', null)
      return (guessOn ? q.or(GUESS_DUE_FILTER) : q).order('id').range(from, to)
    })
    error = sizes.error
    for (const r of sizes.rows)
      bare.set(r.id, Array.isArray(r.read_items) ? r.read_items.length : 0)
  }
  if (error) {
    console.error('[supplier-offers] доли спроса не посчитались:', error.message)
    return null
  }
  const posts = main.rows.map((r): CoveragePost => {
    const queries = queryLists(r.search_queries)
    // Разбор по прежнему правилу — ждёт нового (GUESS_DUE_FILTER), его запрос не в счёт
    const guess = guessOn && guessIsCurrent(r.demand_guess) ? (guessesOf(r.demand_guess) ?? []).map(g => g?.query ?? null) : null
    return { items: queries?.length ?? guess?.length ?? bare.get(r.id) ?? 0, queries, guess }
  })
  return demandCoverage(posts, volumes, guessVolumes, guessOn)
}

/** Миграции 20261104160000 (или 20261105120000 — чтения ИИ) ещё нет: таблицы, функции или колонки. Запись на PostgREST 12 — пустая ошибка (pgrstErrors.ts) */
export function supplierOffersNotInstalled(error: { code?: string, message?: string } | null | undefined): boolean {
  return ['PGRST202', 'PGRST204', 'PGRST205', '42883', '42P01', '42703'].includes(error?.code ?? '') || pgrstTableNotFound(error)
}

function dbError(error: { code?: string, message: string }) {
  return supplierOffersNotInstalled(error)
    ? createError({ statusCode: 409, message: 'Товаров поставщиков ещё нет в базе: нужна миграция 20261104160000_supplier_offers' })
    : createError({ statusCode: 500, message: error.message })
}

// ---------- есть у нас ----------

/**
 * Наши товары для «Есть у нас» (2.12.2026, utils/offerStock.ts): товары с
 * артикулом, имена поставщиков и строки формирующихся заказов. Товары не
 * прочлись — null: карточки без пометки, а не сбой страницы; заказы не
 * прочлись — без «Уже в заказе».
 */
export async function loadStockContext(db: SupabaseClient): Promise<StockContext | null> {
  const [products, suppliers, drafts] = await Promise.all([
    allRows<{ id: string, name: string, sku: string, stock_quantity: number | null, supplier_id: string | null, restock_quantity: number | null }>((from, to) => db.from('products')
      .select('id, name, sku, stock_quantity, supplier_id, restock_quantity')
      .not('sku', 'is', null)
      .order('id')
      .range(from, to)),
    db.from('suppliers').select('id, name'),
    db.from('supplier_order_items')
      .select('product_id, quantity, supplier_orders!inner(number, status)')
      .eq('supplier_orders.status', 'draft')
      .not('product_id', 'is', null),
  ])
  const failed = products.error ?? suppliers.error
  if (failed) {
    console.error('[supplier-offers] наши товары для сверки не прочлись:', failed.message)
    return null
  }
  if (drafts.error)
    console.error('[supplier-offers] формирующиеся заказы не прочлись:', drafts.error.message)
  const ordered = new Map<string, { number: number, quantity: number }>()
  for (const r of (drafts.error ? [] : drafts.data ?? []) as unknown as { product_id: string, quantity: number, supplier_orders: { number: number } }[]) {
    if (!ordered.has(r.product_id))
      ordered.set(r.product_id, { number: r.supplier_orders.number, quantity: r.quantity })
  }
  return {
    index: stockIndex(products.rows.map((p): StockProduct => ({
      id: p.id,
      name: p.name,
      sku: p.sku,
      stock: p.stock_quantity ?? 0,
      supplierId: p.supplier_id,
      restock: p.restock_quantity ?? 0,
    }))),
    supplierNames: new Map(((suppliers.data ?? []) as { id: string, name: string }[]).map(s => [s.id, s.name])),
    ordered,
  }
}

/** Товары поста с нашими товарами того же или похожего артикула */
function withOurs(list: OfferItem[] | null, stock: StockContext | null, postSupplierId: string | null): OfferItem[] | null {
  if (!list || !stock)
    return list
  return list.map((it) => {
    const ours = stockMatchesFor(it.article, stock, postSupplierId)
    return ours.length ? { ...it, ours } : it
  })
}

// ---------- список ----------

/** Что видит страница: товары одного статуса за OFFER_DAYS, каналы и счётчики */
export async function supplierOffersPage(db: SupabaseClient, status: OfferStatus) {
  const since = new Date(Date.now() - OFFER_DAYS * DAY_MS).toISOString()
  const listOffers = (columns: string) => db.from('supplier_offers')
    .select(columns)
    .eq('status', status)
    .gte('posted_at', since)
    .order('posted_at', { ascending: false })
    .limit(LIST_LIMIT)
  const postsSince = new Date(Date.now() - POSTS_DAYS * DAY_MS).toISOString()
  const [channels, withGuess, summary, secrets, readSummary, model, aiKeys, demand, narrowSummary, guessDue, queriesDue, readTotal, recent, covered, stock, ourProducts, shows] = await Promise.all([
    db.from('supplier_channels').select('id, title, invite_hash, collected_at, supplier_id, suppliers(name)').order('created_at'),
    listOffers(`${OFFER_COLUMNS}, ${READ_COLUMNS}, ${QUERY_COLUMNS}, ${GUESS_COLUMNS}`),
    db.rpc('supplier_offers_summary'),
    db.rpc('telegram_secrets_status'),
    db.rpc('supplier_offers_read_summary'),
    visionModel(db),
    db.rpc('ai_keys_status'),
    db.rpc('market_demand_summary'),
    db.rpc('supplier_offer_demand'),
    // «Не разобрано ИИ» — и разобранные по прежнему правилу (1.12.2026): их ИИ разберёт заново.
    // without_guess из supplier_offer_demand() считает только товары без разбора
    db.from('supplier_offers')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'new')
      .gte('posted_at', since)
      .not('read_items->0', 'is', null)
      .or(GUESS_DUE_FILTER),
    // «Ждут подбора запросов» — и подобранные по прежнему правилу (2.12.2026): их ИИ подберёт заново.
    // without_queries из supplier_offer_demand() считает только товары без запросов
    db.from('supplier_offers')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'new')
      .gte('posted_at', since)
      .not('read_items->0', 'is', null)
      .or(QUERIES_DUE_FILTER),
    // «N из M распознано»: новые с фото, как в supplier_offers_read_summary()
    db.from('supplier_offers')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'new')
      .gte('posted_at', since)
      .not('photo_path', 'is', null),
    // Столбики у канала — посты за POSTS_DAYS дней, всех статусов
    allRows<{ channel_id: string, posted_at: string }>((from, to) => db.from('supplier_offers')
      .select('channel_id, posted_at')
      .gte('posted_at', postsSince)
      .order('id')
      .range(from, to)),
    // Доли спроса — с разбором ИИ; нет его колонки — ниже ещё раз без неё
    coverageRows(db, since, true),
    // «Есть у нас» — товары с тем же артикулом (2.12.2026)
    loadStockContext(db),
    // Вид товара (13.12.2026): свои активные товары — название, бренд и раздел, как у тем
    kindProducts(db),
    // Показы сайта в Google (Search Console из «Прокачать ИИ») — у тем и у вида товара; знаний нет — null
    aiKnowledgeSiteShows(db),
  ])
  // Миграции разбора ИИ ещё нет — без него; точного спроса — без запросов; чтения ИИ — и без прочитанного, как до 5.11
  const guessInstalled = withGuess.error?.code !== '42703'
  const withQueries = guessInstalled ? withGuess : await listOffers(`${OFFER_COLUMNS}, ${READ_COLUMNS}, ${QUERY_COLUMNS}`)
  const narrowInstalled = !narrowSummary.error && withQueries.error?.code !== '42703'
  const withRead = narrowInstalled ? withQueries : await listOffers(`${OFFER_COLUMNS}, ${READ_COLUMNS}`)
  const readInstalled = !supplierOffersNotInstalled(readSummary.error) && withRead.error?.code !== '42703'
  const offers = readInstalled ? withRead : await listOffers(OFFER_COLUMNS)
  if ([channels, offers, summary].some(r => supplierOffersNotInstalled(r.error)))
    return { installed: false as const }
  const failed = channels.error ?? offers.error ?? summary.error ?? (readInstalled ? readSummary.error ?? readTotal.error : null)
  if (failed)
    throw dbError(failed)

  const counts = summary.data as { fresh: number, added: number, skipped: number }
  const rows = (channels.data ?? []) as unknown as { id: string, title: string, invite_hash: string | null, collected_at: string | null, supplier_id: string | null, suppliers: { name?: string } | null }[]
  const supplierOf = new Map(rows.map(c => [c.id, c.supplier_id]))
  const read = readSummary.data as { unread: number, failed: number } | null
  const items = readInstalled ? await offerItemsReader() : () => null
  // Ключи — только «задан или нет»: ни самих ключей, ни их последних знаков страница не видит
  const keyed = new Set(aiKeys.error ? [] : ((aiKeys.data ?? []) as { provider: string }[]).map(k => k.provider))
  const reading: OfferReading | null = readInstalled && read
    ? { model, key: keyed.has(model.slice(0, model.indexOf('/'))), unread: read.unread, failed: read.failed, total: readTotal.count ?? read.unread }
    : null
  // Темы спроса — страница сверяет с ними товары (utils/offerDemand.ts); миграции спроса нет — null
  if (demand.error && !demandNotInstalled(demand.error))
    throw dbError(demand.error)
  const topics: OfferDemandTopic[] | null = demand.error
    ? null
    : ((demand.data ?? []) as DemandTopic[]).map(t => ({
        topic_id: t.topic_id,
        name: t.name,
        kind: t.kind,
        keywords: t.keywords,
        match_terms: t.match_terms,
        is_active: t.is_active,
        volume_avg3: t.volume_avg3,
        trend_pct: t.trend_pct,
        season_soon: t.season_soon,
        our_total: t.our_total,
        our_in_stock: t.our_in_stock,
      }))
  // Показы сайта в Google по запросам темы — шаг 5 агента (7.12.2026), свежий спрос, пока DataForSEO
  // без денег; по виду товара — ниже. Знаний нет — без них, как раньше
  if (topics) {
    const site = shows ? topicSiteDemand(topics, shows.rows, shows.stops) : new Map<string, TopicSite>()
    for (const t of topics)
      t.site = site.get(t.topic_id) ?? null
  }
  if (narrowSummary.error && !supplierOffersNotInstalled(narrowSummary.error))
    throw dbError(narrowSummary.error)
  // guess_volumes и without_guess — с миграции 20261122120000
  const n = narrowInstalled ? narrowSummary.data as { volumes: Record<string, number | null>, guess_volumes?: Record<string, number | null>, unchecked: number, without_queries: number, without_guess?: number, pending: boolean, last: { status: 'pending' | 'done' | 'failed', error: string | null, items: number | null, sent: number, finished_at: string | null } | null } : null
  const coverage = n ? await coverageOf(db, since, guessInstalled ? covered : await coverageRows(db, since, false), guessInstalled, n.volumes ?? {}, n.guess_volumes ?? {}) : null
  const narrow: OfferNarrowSummary | null = n && {
    coverage,
    volumes: n.volumes ?? {},
    unchecked: n.unchecked,
    withoutQueries: (queriesDue.error ? null : queriesDue.count) ?? n.without_queries,
    guessVolumes: n.guess_volumes ?? {},
    withoutGuess: guessInstalled ? (guessDue.error ? null : guessDue.count) ?? n.without_guess ?? null : null,
    pending: n.pending,
    last: n.last && { status: n.last.status, error: n.last.error, items: n.last.items, sent: n.last.sent, finishedAt: n.last.finished_at },
  }
  // Столбики каналов: не прочлось — пусто, а не нули
  if (recent.error)
    console.error('[supplier-offers] посты по дням не прочлись:', recent.error.message)
  const postedBy = new Map<string, string[]>()
  for (const r of recent.rows)
    postedBy.set(r.channel_id, [...(postedBy.get(r.channel_id) ?? []), r.posted_at])
  const offerRows = (offers.data ?? []) as unknown as OfferRow[]
  // Вид товара (13.12.2026, utils/offerKind.ts): свои товары и показы Google по словам запроса разбора ИИ,
  // а не всей темы. Свои товары не прочлись — null, карточка показывает тему, как раньше
  const kindPhrases = offerRows.flatMap(o => (guessesOf(o.demand_guess) ?? []).map(g => g?.query ?? ''))
  const kinds: Record<string, OfferKind> | null = ourProducts
    ? offerKinds(kindPhrases, ourProducts, shows?.rows ?? [], shows?.stops)
    : null
  // Цифры Kaspi по товарам (20.11.2026); миграции нет — null. Выдача Google по запросам
  // разбора (13.12.2026, utils/serpCheck.ts); миграции нет — null: ни строк, ни кнопки
  const [kaspi, serps] = await Promise.all([
    kaspiSummariesFor(db, 'offer', offerRows.map(o => o.id)),
    serpCards(db, kindPhrases.filter(Boolean)),
  ])
  return {
    installed: true as const,
    topics,
    narrow,
    kinds,
    serps,
    kaspi,
    // Страж check-admin-supplier-offers.mjs не собирает, пока не увидит подделку Telegram и заглушки t.me и ИИ
    ...(process.env.TELEGRAM_FAKE === '1' ? { fake: true as const, web: telegramWebBase(), aiStub: aiStubBase() } : {}),
    reading,
    // Закрытые каналы без аккаунта не собрать; миграции аккаунта нет — тоже нет
    account: !secrets.error && ((secrets.data ?? []) as { name: string }[]).some(r => r.name === 'session'),
    counts: { new: counts.fresh, added: counts.added, skipped: counts.skipped },
    limit: LIST_LIMIT,
    channels: rows.map((c): OfferChannel => ({
      id: c.id,
      title: c.title,
      supplierName: c.suppliers?.name ?? '',
      closed: !!c.invite_hash,
      collectedAt: c.collected_at,
      posts: recent.error ? [] : postsByDay(postedBy.get(c.id) ?? []),
    })),
    offers: offerRows.map((o): Offer => ({
      id: o.id,
      channelId: o.channel_id,
      postedAt: o.posted_at,
      caption: o.caption,
      postUrl: o.post_url,
      photoUrl: o.photo_url,
      photoCount: o.photo_count,
      status: o.status as OfferStatus,
      statusAt: o.status_at,
      items: withOurs(items(o.read_items), stock, supplierOf.get(o.channel_id) ?? null),
      readError: o.read_error ?? null,
      queries: queryLists(o.search_queries),
      guess: guessesOf(o.demand_guess),
    })),
  }
}

/**
 * Черновик товара сайта из товара поставщика — «На сайт» (5 ноября 2026).
 * Владелец 5.11: «когда я выбираю товар, который хочу выложить, пусть
 * вставляются, если есть откуда брать». Отсюда форма нового товара берёт
 * название, артикул, цену поставщика, поставщика и фото.
 */
export async function supplierOfferDraft(db: SupabaseClient, id: string) {
  const one = (columns: string) => db.from('supplier_offers')
    .select(`${columns}, supplier_channels(supplier_id, suppliers(name))`)
    .eq('id', id)
    .maybeSingle()
  let res = await one(`id, caption, post_url, photo_url, ${READ_COLUMNS}, ${TEXT_COLUMNS}`)
  // Без миграции текстов — черновик без сохранённого ответа ИИ
  if (res.error?.code === '42703')
    res = await one(`id, caption, post_url, photo_url, ${READ_COLUMNS}`)
  // Без миграции чтения — черновик без прочитанного
  if (res.error?.code === '42703')
    res = await one('id, caption, post_url, photo_url')
  if (res.error)
    throw dbError(res.error)
  if (!res.data)
    throw createError({ statusCode: 404, message: 'Товар поставщика не найден — возможно, он старше 30 дней' })
  const row = res.data as unknown as OfferRow & { supplier_channels: { supplier_id: string, suppliers: { name: string } | null } | null }
  const [items, stock] = await Promise.all([offerItemsReader(), loadStockContext(db)])
  return {
    id: row.id,
    caption: row.caption,
    postUrl: row.post_url,
    photoUrl: row.photo_url,
    supplierId: row.supplier_channels?.supplier_id ?? null,
    supplierName: row.supplier_channels?.suppliers?.name ?? null,
    items: withOurs(items(row.read_items), stock, row.supplier_channels?.supplier_id ?? null),
    /** Ответы ИИ по номерам товаров поста (26.11.2026) */
    written: savedOfferTexts(row.written_texts),
  }
}

/** «Добавил на сайт», «Не брать», «Вернуть» */
export async function setSupplierOffersStatus(db: SupabaseClient, adminId: string, ids: string[], status: OfferStatus) {
  const marked = status !== 'new'
  const { data, error } = await db.from('supplier_offers')
    .update({ status, status_at: marked ? new Date().toISOString() : null, status_by: marked ? adminId : null })
    .in('id', ids)
    .select('id')
  if (error)
    throw dbError(error)
  return { updated: data.length }
}

/**
 * «Дозаказать» (2.12.2026): товар поставщика уже есть у нас — в формирующийся
 * заказ ложится наш товар, а не новый. Только тот же артикул и только у
 * поставщика поста: у нашего товара он тот же или не указан — тогда товару
 * записывается поставщик поста. Другой — отказ: заказ ушёл бы не тому
 * поставщику. Пост — «Добавлен», как после «На сайт».
 */
export async function reorderFromOffer(db: SupabaseClient, adminId: string, offerId: string, item: number, productId: string, quantity: number) {
  const { data, error } = await db.from('supplier_offers')
    .select(`id, ${READ_COLUMNS}, supplier_channels(supplier_id)`)
    .eq('id', offerId)
    .maybeSingle()
  if (error)
    throw dbError(error)
  if (!data)
    throw createError({ statusCode: 404, message: 'Товар поставщика не найден — возможно, он старше 30 дней' })
  const row = data as unknown as { read_items: unknown, supplier_channels: { supplier_id: string | null } | null }
  const [items, stock] = await Promise.all([offerItemsReader(), loadStockContext(db)])
  if (!stock)
    throw createError({ statusCode: 500, message: 'Наши товары не прочитались — попробуйте ещё раз' })
  const postSupplierId = row.supplier_channels?.supplier_id ?? null
  const match = stockMatchesFor(items(row.read_items)?.[item]?.article, stock, postSupplierId).find(m => m.id === productId && m.kind === 'same')
  if (!match)
    throw createError({ statusCode: 409, message: 'Артикул товара поставщика больше не совпадает с нашим — обновите страницу' })
  if (match.supplier === 'other')
    throw createError({ statusCode: 409, message: `У товара «${match.name}» записан поставщик «${match.supplierName ?? 'другой'}» — дозаказать его можно в «К закупке»` })
  let supplierSet = false
  if (match.supplier === 'none') {
    if (!postSupplierId)
      throw createError({ statusCode: 409, message: 'У канала не указан поставщик — выберите его на странице «Поставщики»' })
    const set = await db.from('products').update({ supplier_id: postSupplierId }).eq('id', productId).is('supplier_id', null).select('id')
    if (set.error)
      throw createError({ statusCode: 500, message: set.error.message })
    if (!set.data?.length)
      throw createError({ statusCode: 409, message: 'Поставщика у товара только что записали — обновите страницу' })
    supplierSet = true
  }
  const added = await db.rpc('admin_add_to_supplier_draft', {
    p_product_id: productId,
    p_quantity: quantity,
    p_admin_id: adminId,
    p_show_on_receipt: false,
  })
  if (added.error) {
    // В заказ не легло — поставщика, записанного сейчас, у товара не оставляем
    if (supplierSet)
      await db.from('products').update({ supplier_id: null }).eq('id', productId).eq('supplier_id', postSupplierId!)
    throwDeliveryRpcError(added.error)
  }
  const marked = await setSupplierOffersStatus(db, adminId, [offerId], 'added').then(() => true, () => false)
  return {
    ...(added.data as { id: string, number: number, positions: number, created: boolean }),
    quantity,
    name: match.name,
    supplierSet,
    supplierName: supplierSet ? stock.supplierNames.get(postSupplierId!) ?? null : null,
    marked,
  }
}

// ---------- сбор ----------

/** Товар канала — у открытого и у закрытого одинаково */
interface Collected {
  posts: (Omit<ChannelPost, 'lastId'> & { url: string })[]
  upTo: number | null
  more: boolean
}

const delay = (ms: number) => new Promise(r => setTimeout(r, ms))

/** Фото с CDN Telegram (или заглушки стража); null — не скачалось */
async function downloadPhoto(url: string): Promise<ChannelPost['photo']> {
  const stub = telegramWebBase()
  const allowed = stub === 'https://t.me'
    ? /^https:\/\/[\w.-]+\.(?:telesco\.pe|telegram\.org|cdn-telegram\.org)\//.test(url)
    : url.startsWith(`${stub}/`)
  if (!allowed)
    return null
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) })
    const type = res.headers.get('content-type')?.split(';')[0]?.trim() ?? ''
    if (!res.ok || !EXT[type]) {
      await res.body?.cancel()
      return null
    }
    const bytes = new Uint8Array(await res.arrayBuffer())
    return bytes.length && bytes.length <= PHOTO_MAX_BYTES ? { bytes, type } : null
  }
  catch {
    return null
  }
}

async function previewPage(username: string, query: string) {
  const page = await getTelegramPage(`s/${username}${query}`)
  if (page.status !== 200 || !isPreviewPage(page.html))
    throw createError({ statusCode: 409, message: 'Посты канала больше не видны без аккаунта — проверьте канал на странице «Поставщики»' })
  // Подряд t.me отвечает 429
  await delay(400)
  return parsePreviewPosts(page.html)
}

/** Открытый канал — t.me/s/<имя>, по 20 сообщений на странице */
async function readOpenChannel(username: string, { afterId, since, limit }: ReadOptions): Promise<Collected> {
  let taken: PreviewPost[] = []
  let newestId = afterId
  let more = false
  if (afterId) {
    // После прочитанного вперёд: ?after= отдаёт следующие от старых к новым
    let after = afterId
    let page = 0
    for (; page < MAX_PAGES && !more; page++) {
      const { posts, lastId } = await previewPage(username, `?after=${after}`)
      if (!lastId || lastId <= after)
        break
      for (const post of posts.filter(p => p.id > after).sort((a, b) => a.id - b.id)) {
        if (taken.length === limit) {
          more = true
          break
        }
        taken.push(post)
      }
      newestId = lastId
      after = lastId
    }
    more ||= page === MAX_PAGES
  }
  else {
    // Первый сбор: с последней страницы назад, пока посты не старше since
    const seen: PreviewPost[] = []
    let before: number | null = null
    for (let page = 0; page < MAX_PAGES; page++) {
      const { posts, firstId, lastId } = await previewPage(username, before ? `?before=${before}` : '')
      if (page === 0)
        newestId = lastId
      seen.push(...posts)
      if (!firstId || posts.some(p => p.date && Date.parse(p.date) < since.getTime()))
        break
      before = firstId
    }
    const fresh = seen.filter(p => p.date && Date.parse(p.date) >= since.getTime()).sort((a, b) => a.id - b.id)
    taken = fresh.slice(0, limit)
    more = fresh.length > limit
  }

  const posts: Collected['posts'] = []
  for (const p of taken) {
    posts.push({
      id: p.id,
      date: p.date ?? new Date().toISOString(),
      caption: p.caption,
      photoCount: p.photos.length,
      photo: await downloadPhoto(p.photos[0]!),
      url: `https://t.me/${username}/${p.id}`,
    })
  }
  return { posts, upTo: more && taken.length ? taken.at(-1)!.id : newestId, more }
}

async function readClosed(db: SupabaseClient, hash: string, options: ReadOptions): Promise<Collected> {
  const read = await readClosedChannel(db, hash, options)
  return {
    posts: read.posts.map(({ lastId: _, ...p }) => ({ ...p, url: `https://t.me/c/${read.chatId}/${p.id}` })),
    upTo: read.upTo,
    more: read.more,
  }
}

/** Первые фото в бакет, ссылки на них — подписанные на OFFER_DAYS */
async function savePhotos(db: SupabaseClient, channelId: string, posts: Collected['posts']) {
  const bucket = db.storage.from(BUCKET)
  const paths = new Map<number, string>()
  const withPhoto = posts.filter(p => p.photo)
  // По 4 сразу: 30 фото по одному — секунды ожидания
  for (let i = 0; i < withPhoto.length; i += 4) {
    await Promise.all(withPhoto.slice(i, i + 4).map(async (p) => {
      const path = `${channelId}/${p.id}.${EXT[p.photo!.type]}`
      // Браузеру срок кеша задаёт подпись ссылки — Expires на её конец; cacheControl —
      // для остальных путей хранилища
      const { error } = await bucket.upload(path, p.photo!.bytes, {
        contentType: p.photo!.type,
        cacheControl: String(OFFER_DAYS * 86_400),
        upsert: true,
      })
      if (error)
        console.error('[supplier-offers] фото', path, error.message)
      else
        paths.set(p.id, path)
    }))
  }
  const urls = new Map<number, { path: string, url: string }>()
  if (!paths.size)
    return urls
  const { data, error } = await bucket.createSignedUrls([...paths.values()], OFFER_DAYS * 86_400)
  if (error)
    throw createError({ statusCode: 500, message: error.message })
  const signed = new Map(data.flatMap(d => d.path && d.signedUrl ? [[d.path, d.signedUrl]] : []))
  for (const [id, path] of paths) {
    const url = signed.get(path)
    if (url)
      urls.set(id, { path, url })
  }
  return urls
}

/**
 * Старше OFFER_DAYS — из списка и из бакета. Фото каналов, которых больше
 * нет, — тоже: строки уходят с каналом каскадом, а файлы бакета сами нет.
 */
async function dropExpired(db: SupabaseClient) {
  const bucket = db.storage.from(BUCKET)
  const cutoff = new Date(Date.now() - OFFER_DAYS * DAY_MS).toISOString()
  const { data: old, error } = await db.from('supplier_offers').select('id, photo_path').lt('posted_at', cutoff).limit(500)
  if (error)
    throw dbError(error)
  if (old.length) {
    const paths = old.flatMap(r => r.photo_path ? [r.photo_path] : [])
    const removed = paths.length ? await bucket.remove(paths) : { error: null }
    if (removed.error)
      console.error('[supplier-offers] удаление фото', removed.error.message)
    else
      await db.from('supplier_offers').delete().in('id', old.map(r => r.id))
  }

  const [{ data: folders }, { data: channels }] = await Promise.all([
    bucket.list('', { limit: 1000 }),
    db.from('supplier_channels').select('id'),
  ])
  const known = new Set((channels ?? []).map(c => c.id))
  for (const folder of folders ?? []) {
    if (folder.id !== null || known.has(folder.name))
      continue
    const { data: files } = await bucket.list(folder.name, { limit: 1000 })
    if (files?.length)
      await bucket.remove(files.map(f => `${folder.name}/${f.name}`))
  }
}

// ---------- чтение ИИ ----------

/** Что вышло из чтения за запрос */
export interface ReadOutcome {
  done: number
  /** Не прочлись — причина на карточке */
  failed: number
  /** Не дошла очередь: кончилось время запроса или провайдер отказал */
  left: number
  /** Почему не читали вовсе: нет миграции чтения, ключа ИИ или чтение не запустилось */
  off: 'migration' | 'key' | 'error' | null
  /** Токены прохода — роботам закупа для их бюджета (11.12.2026); модель не звали — нет */
  spent?: { model: string, input: number, output: number }
}

/** Есть ли колонки чтения ИИ — миграция 20261105120000 */
async function readColumnsInstalled(db: SupabaseClient) {
  const { error } = await db.from('supplier_offers').select('read_at').limit(0)
  if (error && !supplierOffersNotInstalled(error))
    throw dbError(error)
  return !error
}

/**
 * Прочесть товары ИИ и записать прочитанное — по READ_AT_ONCE сразу. Новых
 * чтений не начинаем после `deadline`; провайдер отказал (ключ, лимит,
 * связь) — дальше не читаем: остаток прочтёт «Прочитать». `post: null` — фото
 * не нашлось.
 */
async function readOffers(db: SupabaseClient, jobs: { id: string, post: SupplierPost | null }[], deadline: number): Promise<ReadOutcome> {
  const outcome: ReadOutcome = { done: 0, failed: 0, left: jobs.length, off: null }
  if (!jobs.length)
    return outcome
  // Сбор к этому времени уже записан: сбой здесь — товары без чтения, а не ошибка сбора
  const failedToStart = (e: unknown) => {
    console.error('[supplier-offers] чтение ИИ не запустилось:', e instanceof Error ? e.message : e)
    return undefined
  }
  const installed = await readColumnsInstalled(db).catch(failedToStart)
  if (installed === undefined)
    return { ...outcome, off: 'error' }
  if (!installed)
    return { ...outcome, off: 'migration' }
  const loaded = await loadVisionReader(db).catch(failedToStart)
  if (loaded === undefined)
    return { ...outcome, off: 'error' }
  if (!loaded)
    return { ...outcome, off: 'key' }
  const reader: VisionReader = loaded

  const save = async (id: string, fields: Record<string, unknown>) => {
    const { error } = await db.from('supplier_offers')
      .update({ read_model: reader.model, read_at: new Date().toISOString(), ...fields })
      .eq('id', id)
    if (error)
      console.error('[supplier-offers] прочитанное не записалось', id, error.message)
    return !error
  }
  let next = 0
  let stopped = false
  // Для «батареек» дашборда: расход прохода и лимиты после последнего ответа
  const spent = { input: 0, output: 0, posts: 0 }
  let limits: { at: number, value: RateLimits } | null = null
  const seen = (value: RateLimits | null) => {
    if (value)
      limits = { at: Date.now(), value }
  }
  await Promise.all(Array.from({ length: READ_AT_ONCE }, async () => {
    while (next < jobs.length && !stopped && Date.now() < deadline) {
      const job = jobs[next++]!
      if (!job.post) {
        await save(job.id, { read_items: null, read_error: 'Фото товара не нашлось в хранилище', read_input_tokens: null, read_output_tokens: null })
        outcome.failed++
        continue
      }
      try {
        const result = await reader.read(job.post)
        spent.input += result.inputTokens ?? 0
        spent.output += result.outputTokens ?? 0
        spent.posts++
        seen(result.limits)
        const saved = await save(job.id, { read_items: result.items, read_error: null, read_input_tokens: result.inputTokens, read_output_tokens: result.outputTokens })
        outcome[saved ? 'done' : 'failed']++
      }
      catch (e) {
        const failure = await readFailure(e)
        seen(reader.limitsOf(e))
        stopped ||= failure.stop
        await save(job.id, { read_items: null, read_error: failure.text, read_input_tokens: null, read_output_tokens: null })
        outcome.failed++
      }
    }
  }))
  outcome.left = jobs.length - next
  await saveUsage(db, reader.model, spent, limits)
  return { ...outcome, spent: { model: reader.model, input: spent.input, output: spent.output } }
}

/**
 * Расход и лимиты — в журнал «батареек» (миграция 20261106120000). Без неё
 * или при сбое — только запись в журнал сервера: прочитанное уже записано.
 */
async function saveUsage(db: SupabaseClient, model: string, spent: { input: number, output: number, posts: number }, limits: { at: number, value: RateLimits } | null) {
  const writes: PromiseLike<{ error: { code?: string, message: string } | null }>[] = []
  if (spent.posts)
    writes.push(db.rpc('ai_usage_add', { p_model: model, p_input: spent.input, p_output: spent.output, p_posts: spent.posts }))
  if (limits) {
    const provider = model.slice(0, model.indexOf('/'))
    writes.push(db.from('service_meters').upsert({ key: `ai_limits:${provider}`, value: { model, ...limits.value }, updated_at: new Date(limits.at).toISOString() }))
  }
  for (const { error } of await Promise.all(writes)) {
    if (error && !meterNotInstalled(error))
      console.error('[supplier-offers] расход ИИ не записался:', error.message)
  }
}

/**
 * «Прочитать» — новые товары с фото, которые ИИ ещё не прочёл или не смог
 * прочесть; фото — из бакета, до REREAD_PER_CALL за запрос. `before` —
 * начало прохода: что пробовали после него, второй раз не берём, и проход
 * кончается, даже если товар не читается. `more` — есть ещё.
 */
export async function rereadSupplierOffers(db: SupabaseClient, before: string) {
  const started = Date.now()
  const since = new Date(started - OFFER_DAYS * DAY_MS).toISOString()
  const { data, error } = await db.from('supplier_offers')
    .select('id, caption, photo_path')
    .eq('status', 'new')
    .gte('posted_at', since)
    .not('photo_path', 'is', null)
    .is('read_items', null)
    // before — уже ISO-строка из маршрута, в фильтр сырой ввод не попадает
    .or(`read_at.is.null,read_at.lt."${before}"`)
    .order('posted_at', { ascending: false })
    .limit(REREAD_PER_CALL)
  if (error) {
    throw supplierOffersNotInstalled(error)
      ? createError({ statusCode: 409, message: 'Чтения ИИ ещё нет в базе: нужна миграция 20261105120000_supplier_offers_read' })
      : createError({ statusCode: 500, message: error.message })
  }
  if (!data.length)
    return { done: 0, failed: 0, left: 0, more: false }

  const bucket = db.storage.from(BUCKET)
  const jobs = await Promise.all(data.map(async (r) => {
    const { data: blob, error: downloadError } = await bucket.download(r.photo_path!)
    if (downloadError || !blob) {
      console.error('[supplier-offers] фото из бакета', r.photo_path, downloadError?.message)
      return { id: r.id, post: null }
    }
    const ext = r.photo_path!.split('.').pop()!
    const mediaType = EXT[blob.type] ? blob.type : Object.keys(EXT).find(t => EXT[t] === ext) ?? 'image/jpeg'
    return { id: r.id, post: { images: [{ mediaType, data: Buffer.from(await blob.arrayBuffer()).toString('base64') }], caption: r.caption } }
  }))
  const outcome = await readOffers(db, jobs, started + READ_BUDGET_MS)
  if (outcome.off === 'key')
    throw createError({ statusCode: 409, message: 'Ключа ИИ нет — задайте его на странице «Модели ИИ»' })
  if (outcome.off === 'error')
    throw createError({ statusCode: 500, message: 'Чтение ИИ не запустилось — подробности в журнале сервера' })
  const { done, failed, left } = outcome
  return { done, failed, left, more: data.length === REREAD_PER_CALL && !left }
}

// ---------- сбор ----------

/** Новые товары одного канала: до PER_COLLECT за раз, `more` — есть ещё */
export async function collectSupplierOffers(db: SupabaseClient, channelId: string) {
  const started = Date.now()
  const { data: channel, error } = await db.from('supplier_channels')
    .select('id, username, invite_hash, collected_up_to, collected_at')
    .eq('id', channelId)
    .maybeSingle()
  if (error)
    throw dbError(error)
  if (!channel)
    throw createError({ statusCode: 404, message: 'Канал не найден' })

  await dropExpired(db)
  const now = Date.now()
  const cutoff = now - OFFER_DAYS * DAY_MS
  // Не собирали дольше OFFER_DAYS — всё после прочитанного уже старое: заново, как первый раз
  const options: ReadOptions = {
    afterId: channel.collected_at && Date.parse(channel.collected_at) > cutoff ? channel.collected_up_to : null,
    since: new Date(now - FIRST_DAYS * DAY_MS),
    limit: PER_COLLECT,
  }
  const read = channel.invite_hash
    ? await readClosed(db, channel.invite_hash, options)
    : await readOpenChannel(channel.username!, options)

  const posts = read.posts.filter(p => Date.parse(p.date) >= cutoff)
  const photos = await savePhotos(db, channel.id, posts)
  const rows = posts.map(p => ({
    channel_id: channel.id,
    message_id: p.id,
    posted_at: p.date,
    caption: p.caption.slice(0, 4096),
    post_url: p.url,
    photo_path: photos.get(p.id)?.path ?? null,
    photo_url: photos.get(p.id)?.url ?? null,
    photo_count: p.photoCount,
  }))
  let fresh: { id: string, message_id: number }[] = []
  if (rows.length) {
    // Уже собранные (два сбора подряд) остаются со своим статусом — и со своим прочитанным
    const { data, error: insertError } = await db.from('supplier_offers')
      .upsert(rows, { onConflict: 'channel_id,message_id', ignoreDuplicates: true })
      .select('id, message_id')
    if (insertError)
      throw dbError(insertError)
    fresh = data
  }
  const collectedAt = new Date().toISOString()
  // Прочитанное пишется, только если его не сдвинул другой сбор, пока этот листал канал.
  // Читатель команды закупа и кнопка «Собрать» бывают в одном канале разом, и сбор,
  // кончившийся позже, откатывал ушедшего дальше: следующий листал канал заново (11.12.2026).
  // Не записалось — значит, записал тот, другой, вместе со своим временем сбора
  const update = db.from('supplier_channels')
    .update({ collected_up_to: read.upTo ?? channel.collected_up_to, collected_at: collectedAt })
    .eq('id', channel.id)
  const { error: updateError } = await (channel.collected_up_to === null
    ? update.is('collected_up_to', null)
    : update.eq('collected_up_to', channel.collected_up_to))
  if (updateError)
    throw dbError(updateError)

  // Чтение ИИ — после записи сбора: сбой или долгий ответ модели собранного не отнимет
  const byMessage = new Map(posts.map(p => [p.id, p]))
  const ai = await readOffers(db, fresh.flatMap((r) => {
    const p = byMessage.get(r.message_id)
    return p?.photo
      ? [{ id: r.id, post: { images: [{ mediaType: p.photo.type, data: Buffer.from(p.photo.bytes).toString('base64') }], caption: p.caption } }]
      : []
  }), started + READ_BUDGET_MS)
  return { added: fresh.length, more: read.more, collectedAt, read: ai }
}

/**
 * Фото товара поставщика из закрытого бакета — base64 для модели ИИ (сверка
 * с выдачей Kaspi по фото, 20.11.2026); фото нет или не скачалось — null.
 */
export async function supplierOfferPhoto(db: SupabaseClient, offerId: string): Promise<{ mediaType: string, data: string } | null> {
  const { data: row } = await db.from('supplier_offers').select('photo_path').eq('id', offerId).maybeSingle()
  if (!row?.photo_path)
    return null
  const { data: blob, error } = await db.storage.from(BUCKET).download(row.photo_path)
  if (error || !blob)
    return null
  const ext = row.photo_path.split('.').pop()!
  const mediaType = EXT[blob.type] ? blob.type : Object.keys(EXT).find(t => EXT[t] === ext) ?? 'image/jpeg'
  return { mediaType, data: Buffer.from(await blob.arrayBuffer()).toString('base64') }
}
