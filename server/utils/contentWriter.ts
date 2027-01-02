import type Anthropic from '@anthropic-ai/sdk'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { WriterEyes } from './writerEyes'
import type { AkSiteTopic } from '~/utils/aiKnowledge'
import type { SavedOfferProduct, WriterBrief, WriterCategory, WrittenOfferProduct, WrittenProduct } from '~/utils/aiWriter'
import type { SerpCheck } from '~/utils/serpCheck'
import type { OfferItem } from '~/utils/supplierOfferList'
import type { WriterDemand } from '~/utils/writerDemand'
import { Buffer } from 'node:buffer'
import { adminPromptTask, PROMPT_SHOP_RULES } from '~/constants/adminPrompts'
import { writerSystem } from '~/utils/aiGoldExamples'
import { akForeignTopics, akRulesBlock, akSentPhrases, akSiteBlock } from '~/utils/aiKnowledge'
import { toSavedOfferProduct } from '~/utils/aiWriter'
import { buyerPhrase, buyerWordsBlock, mainQueryWarning, phrasesInText, productStems, siteFitsProduct, topicPhraseFits } from '~/utils/buyerWords'
import { offerText, topicMatches } from '~/utils/offerDemand'
import { guessesOf } from '~/utils/offerGuess'
import { kindStems } from '~/utils/offerKind'
import { serpWriterBlock } from '~/utils/serpCheck'
import { demandBlock, demandPhrases, normPhrase, writerDemand, writerTopics } from '~/utils/writerDemand'
import { sanitizeBrandHtml } from '../../supabase/functions/generate-brand-seo/validate'
import { goldCounts, goldExamplesFor } from './aiGoldExamples'
import { serpFreshCheck } from './serpCheck'

/**
 * «Тексты для сайта» (23 ноября 2026). Владелец: «чтобы кнопка на сайт
 * отработала так чтобы были добавлено описание и подбираться разделы бренды а
 * если бренд отсутствует ии должна найти ее и написать описание для сайта».
 *
 * «На сайт» в «Товарах поставщиков» открывает форму нового товара, и модель
 * задачи «Тексты для сайта» со страницы «Модели ИИ» (по умолчанию Claude
 * Sonnet 5.5) пишет по фото и подписи поста название, описание и
 * SEO-описание, выбирает раздел и бренд из тех, что есть на сайте. Бренда на
 * сайте нет — модель только называет его (new_brand), а создаёт бренд
 * человек, в окне формы товара. Поиск бренда в интернете с его страницей был
 * (23.11) и убран 24.11.2026 по слову владельца: «если бренд отсутствует то
 * мы его вручную заполняем чтобы не уходила много денег на бренд» — первый
 * же бренд съел ~7 центов токенов и поиски сверху, а товар — ~2. Код поиска —
 * в коммите 1afd0ace.
 *
 * Правила магазина и задания — те же, что у кнопки «Скопировать промпт»
 * (constants/adminPrompts.ts): меняются там — меняются и здесь. Отличие одно:
 * ответ — JSON по схеме, а не строки «Имя поля:».
 *
 * В базу пишет только журнал расхода: тексты уходят в форму, человек их
 * читает, правит и сохраняет.
 *
 * Отказной запасной модели (`fallbacks`) здесь нет намеренно: у Sonnet 5.5
 * сервер повторяет на другой модели только отказы «cyber» и «frontier_llm»,
 * к описаниям игрушек они отношения не имеют. Отказ показывается как есть.
 */

/*
 * SDK и модуль чтения постов — по требованию, как в supplierVision.ts: файлы
 * server/utils попадают в общий чанк сервера.
 */
const loadAnthropic = () => import('@anthropic-ai/sdk').then(m => m.default)
const loadCore = () => import('../../supabase/functions/_shared/supplierVisionCore')

/** Ответа ждём не дольше: дальше «Повторить» в карточке над формой */
const WRITE_TIMEOUT_MS = 90_000
/** Потолок ответа; в него входят и размышления модели. Платится только выданное */
const MAX_TOKENS = 8000
/**
 * Уровень рассуждений — низкий, как у чтения постов: описание по готовым
 * правилам — не задача на долгие раздумья, а Sonnet 5.5 без явного уровня
 * думает на high — дольше и дороже.
 */
const EFFORT = 'low'
/** Подписи поставщика модели хватит начала: дальше обычно условия опта */
const CAPTION_CHARS = 1500
/** Закрытый бакет фото постов — как в supplierOffers.ts */
const PHOTO_BUCKET = 'supplier-photos'
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const
type PhotoType = typeof PHOTO_TYPES[number]

// ---------- разделы и бренды сайта ----------

export interface WriterBrand {
  id: string
  name: string
  slug: string
}

/**
 * Путь каждого раздела от верхнего — по нему модель понимает, что это за
 * раздел («Питомцы» у девочек и у мальчиков разные). Порядок — по пути:
 * промпт одинаков от запроса к запросу и берётся из кеша Anthropic.
 */
export function categoryPaths(rows: { id: string, name: string, parent_id: string | null }[]): WriterCategory[] {
  const byId = new Map(rows.map(r => [r.id, r]))
  const pathOf = (row: (typeof rows)[number]) => {
    const names: string[] = []
    const seen = new Set<string>()
    for (let cur: (typeof rows)[number] | undefined = row; cur && !seen.has(cur.id); cur = cur.parent_id ? byId.get(cur.parent_id) : undefined) {
      seen.add(cur.id)
      names.unshift(cur.name.trim())
    }
    return names.join(' › ')
  }
  return rows.map(r => ({ id: r.id, path: pathOf(r) })).sort((a, b) => a.path.localeCompare(b.path, 'ru'))
}

/** Название бренда для сравнения: «L.O.L. Surprise!», «LOL Surprise» и слаг lol-surprise — одно */
export function normBrandName(name: string): string {
  return name.toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, '')
}

/** Бренд сайта под другим написанием — по названию или слагу */
export function matchSiteBrand<T extends { name: string, slug: string }>(brands: T[], name: string): T | null {
  const key = normBrandName(name)
  if (!key)
    return null
  return brands.find(b => normBrandName(b.name) === key || normBrandName(b.slug) === key) ?? null
}

async function siteLists(db: SupabaseClient): Promise<{ categories: WriterCategory[], brands: WriterBrand[] }> {
  const [cats, brands] = await Promise.all([
    db.from('categories').select('id, name, parent_id'),
    db.from('brands').select('id, name, slug'),
  ])
  if (cats.error)
    throw createError({ statusCode: 500, message: cats.error.message })
  if (brands.error)
    throw createError({ statusCode: 500, message: brands.error.message })
  return {
    categories: categoryPaths(cats.data),
    brands: (brands.data as WriterBrand[]).map(b => ({ ...b, name: b.name.trim() })).sort((a, b) => a.name.localeCompare(b.name, 'ru')),
  }
}

// ---------- данные поста ----------

/**
 * Подпись поставщика — без телефонов, ссылок, упоминаний и сумм: модели
 * они не нужны, а оптовая цена или чужой номер в тексте сайта — брак.
 */
export function cleanCaption(caption: string | null | undefined): string {
  if (!caption)
    return ''
  return caption
    .replace(/https?:\/\/\S+|(?:t|wa)\.me\/\S+/gi, ' ')
    .replace(/@\w{3,}/g, ' ')
    .replace(/(?:\+\s*7|\b8|\b7)[\s\-()]*\d{3}[\s\-()]*\d{3}[\s-]*\d{2}[\s-]*\d{2}\b/g, ' ')
    // Сумма — в пределах строки: через перевод строки съелся бы артикул выше
    .replace(/\d[\d .,\xA0]*(?:тг|тенге|₸|kzt|руб|₽)/gi, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, CAPTION_CHARS)
}

/** Блок ДАННЫЕ — подписи строк как у кнопки «Скопировать промпт» */
export function offerProductData(item: OfferItem, caption: string | null, itemsInPost: number, colors?: readonly string[]): string {
  const lines = [
    `- Название сейчас (с коробки / от поставщика): ${item.name}`,
    `- Бренд: ${item.brand ?? ''}`,
    `- Код модели (артикул с коробки): ${item.article ?? ''}`,
    `- Возраст: ${item.age ?? ''}`,
  ]
  const text = cleanCaption(caption)
  const where = itemsInPost > 1
    ? `В посте товаров: ${itemsInPost} — пиши только про этот: «${item.name}»${item.article ? `, артикул ${item.article}` : ''}. На фото могут быть и другие.`
    : ''
  // Варианты (1.12.2026): «На сайт» заводит по товару на вариант с общими
  // текстами — цвет в общем тексте был бы неверен у остальных вариантов
  const variants = colors?.length
    ? groupVariantsLine(colors)
    : item.variants?.length
      ? `- Варианты в посте: ${item.variants.join(', ')}. Каждый станет отдельным товаром, вариант допишется в конец названия — ни в названии, ни в описании цвет или вид не называй.`
      : ''
  return [
    'ДАННЫЕ:',
    ...lines,
    variants,
    `- Подпись поставщика к посту (сырые сведения о товаре; цены, условия опта, телефоны и ссылки на сайт не переносить):\n${text || '(без подписи)'}`,
    where,
  ].filter(Boolean).join('\n')
}

/**
 * Варианты, подтверждённые владельцем в ленте формы (14.12.2026): текст один
 * на всю группу. Цвет каждого допишется к названию — в названии его нет; а в
 * описании можно сказать, в каких цветах есть товар, — у всех вариантов это правда.
 */
export function groupVariantsLine(colors: readonly string[]): string {
  return `- Варианты: ${colors.join(', ')}. Каждый станет отдельным товаром с одним текстом на всех, цвет допишется в конец названия — в названии цвет или вид не называй. В описании одной фразой можно сказать, в каких цветах или видах есть товар, — назови ровно эти, другие не придумывай; про фото не пиши «на фото красный»: фото у варианта своё.`
}

/** Данные товара из формы — когда поста поставщика нет (14.12.2026) */
export interface FormProductInput {
  name: string
  brand: string | null
  article: string | null
  age: string | null
  /** Описание, которое уже стоит в форме, — без разметки, как сведения о товаре */
  notes: string | null
  /** Товар уже заведён: по номеру — корзины и избранное (24.12.2026) */
  id?: string | null
}

interface Interest { carts: number, wishes: number }

export function formProductData(p: FormProductInput, colors: readonly string[], interest: Interest | null = null): string {
  const notes = p.notes ? cleanCaption(p.notes.replace(/<[^>]*>/g, ' ')) : ''
  return [
    'ДАННЫЕ:',
    `- Название сейчас: ${p.name}`,
    `- Бренд: ${p.brand ?? ''}`,
    `- Код модели (артикул с коробки): ${p.article ?? ''}`,
    `- Возраст: ${p.age ?? ''}`,
    colors.length ? groupVariantsLine(colors) : '',
    `- Что владелец уже написал о товаре (сведения, а не готовый текст; цены и телефоны не переносить):\n${notes || '(ничего)'}`,
    interest && (interest.carts || interest.wishes) ? `- Интерес покупателей (сведения для вас, в текст не писать): в корзине у ${interest.carts} чел., в избранном у ${interest.wishes} чел.` : '',
  ].filter(Boolean).join('\n')
}

async function offerPhoto(db: SupabaseClient, offerId: string): Promise<{ mediaType: PhotoType, data: string } | null> {
  const { data: row, error } = await db.from('supplier_offers').select('photo_path').eq('id', offerId).maybeSingle()
  const path = (row as { photo_path: string | null } | null)?.photo_path
  if (error || !path)
    return null
  const { data: blob, error: downloadError } = await db.storage.from(PHOTO_BUCKET).download(path)
  if (downloadError || !blob) {
    console.error('[content-writer] фото поста не скачалось', path, downloadError?.message)
    return null
  }
  const byExt: Record<string, PhotoType> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' }
  const mediaType = (PHOTO_TYPES as readonly string[]).includes(blob.type)
    ? blob.type as PhotoType
    : byExt[path.split('.').pop()?.toLowerCase() ?? ''] ?? 'image/jpeg'
  return { mediaType, data: Buffer.from(await blob.arrayBuffer()).toString('base64') }
}

// ---------- спрос ----------

/**
 * Фраз в одном запросе .in(): кириллица в адресе — по 6 байт на букву, 40
 * фраз — до ~6 КБ. На бою 27.11 у товара не больше 13 фраз (свои — до 4, у
 * темы и у персонажа — до 10) — один запрос.
 */
const PHRASES_PER_QUERY = 40

interface DemandTopicRow { topic_id: string, name: string, kind: 'type' | 'franchise', keywords: string[], match_terms: string[], is_active: boolean }

interface OfferWriterDemand {
  demand: WriterDemand | null
  /** Тема товара и персонаж — по ним же запросы сайта из «Прокачать ИИ» */
  topics: DemandTopicRow[]
  /** Темы про другие товары: запрос с их словом — не этому товару */
  foreign: DemandTopicRow[]
  /** Вид товара — запрос разбора ИИ («робот собака»); null — разбора нет */
  kind: string | null
  /** Основы слов вида и данных товара: фраза с другими словами — про другую вещь (utils/buyerWords.ts) */
  allowed?: Set<string>
  /** Свои запросы товара, у которых ещё нет чисел, — синонимы в базу знаний */
  unmeasured?: string[]
}

/**
 * Спрос для текста товара (27.11.2026, utils/writerDemand.ts): фразы товара
 * (search_queries и запрос разбора demand_guess), тема «Спроса на рынке»,
 * персонаж из названия и поисков в месяц по ним. Текст без спроса лучше,
 * чем никакого: любая ошибка или отсутствие миграций — пусто, генерация идёт
 * дальше. stops — «Не использовать» из «Прокачать ИИ» (3.12.2026).
 */
async function offerWriterDemand(db: SupabaseClient, offerId: string, itemIndex: number, offer: { caption: string, items: OfferItem[] | null }, stops: ReadonlySet<string>): Promise<OfferWriterDemand> {
  const none: OfferWriterDemand = { demand: null, topics: [], foreign: [], kind: null }
  try {
    const [row, topicsRes] = await Promise.all([
      db.from('supplier_offers').select('search_queries, demand_guess').eq('id', offerId).maybeSingle(),
      db.from('market_demand_topics').select('topic_id:id, name, kind, keywords, match_terms, is_active').eq('is_active', true),
    ])
    if (row.error || topicsRes.error) {
      console.error('[content-writer] спрос не прочитан', row.error?.message ?? topicsRes.error?.message)
      return none
    }
    const r = row.data as { search_queries: unknown, demand_guess: unknown } | null
    const queries = Array.isArray(r?.search_queries) ? r.search_queries[itemIndex] : null
    const guess = guessesOf(r?.demand_guess)?.[itemIndex] ?? null
    const own = [...(Array.isArray(queries) ? queries.filter((q): q is string => typeof q === 'string') : []), ...(guess?.query ? [guess.query] : [])]
    const item = offer.items?.[itemIndex]
    // Тема — по этому товару поста, а не по всему посту; персонаж — только по его названию и бренду
    const text = offerText({ caption: offer.caption, items: item ? [item] : [] })
    const itemText = offerText({ caption: '', items: item ? [item] : [] })
    return await demandByText(db, (topicsRes.data ?? []) as DemandTopicRow[], own, guess, text, itemText, stops) ?? none
  }
  catch (e) {
    console.error('[content-writer] спрос не собран', (e as Error).message)
    return none
  }
}

/** Спрос товара без поста (14.12.2026): темы и персонаж — по названию и тому, что написано в форме */
async function formWriterDemand(db: SupabaseClient, p: FormProductInput, stops: ReadonlySet<string>): Promise<OfferWriterDemand> {
  const none: OfferWriterDemand = { demand: null, topics: [], foreign: [], kind: null }
  try {
    const { data, error } = await db.from('market_demand_topics').select('topic_id:id, name, kind, keywords, match_terms, is_active').eq('is_active', true)
    if (error) {
      console.error('[content-writer] темы спроса не прочитаны', error.message)
      return none
    }
    const item = { name: p.name, brand: p.brand, article: p.article, age: p.age } as OfferItem
    const itemText = offerText({ caption: '', items: [item] })
    const text = offerText({ caption: p.notes?.replace(/<[^>]*>/g, ' ') ?? '', items: [item] })
    return await demandByText(db, (data ?? []) as DemandTopicRow[], [], null, text, itemText, stops) ?? none
  }
  catch (e) {
    console.error('[content-writer] спрос не собран', (e as Error).message)
    return none
  }
}

/** Общее у поста и формы: темы, поиски в месяц по фразам и выбор, что уйдёт модели; сбой базы — null */
async function demandByText(
  db: SupabaseClient,
  topics: DemandTopicRow[],
  own: string[],
  guess: { topic?: string | null, query?: string | null } | null,
  text: string,
  itemText: string,
  stops: ReadonlySet<string>,
): Promise<OfferWriterDemand | null> {
  const guessed = guess?.topic ? topics.filter(t => t.topic_id === guess.topic) : []
  const pool = guessed.length
    ? [...guessed, ...topics.filter(t => t.kind === 'franchise' && topicMatches(t, itemText))]
    : topics.filter(t => topicMatches(t, text))
  const phrases = [...new Set([...own, ...pool.flatMap(t => t.keywords)].map(normPhrase).filter(Boolean))]
  const volumes = new Map<string, number | null>()
  for (let i = 0; i < phrases.length; i += PHRASES_PER_QUERY) {
    const { data, error } = await db.from('market_demand_keywords')
      .select('keyword, search_volume')
      .in('keyword', phrases.slice(i, i + PHRASES_PER_QUERY))
    if (error) {
      console.error('[content-writer] поиски фраз не прочитаны', error.message)
      return null
    }
    for (const k of (data ?? []) as { keyword: string, search_volume: number | null }[])
      volumes.set(normPhrase(k.keyword), k.search_volume)
  }
  const chosen = writerTopics(pool, guess?.topic ?? undefined, text, itemText, volumes)
  // Фраза темы — только про эту вещь (14.12.2026): «робот трансформер» роботу-собаке не отдаётся
  const allowed = productStems(guess?.query, text)
  const fits = (phrase: string, t: { name: string, kind?: string, match_terms?: string[] | null }) => topicPhraseFits(phrase, allowed, t)
  const unmeasured = own.map(normPhrase).filter(p => p && volumes.get(p) == null)
  return { demand: writerDemand(own, chosen, volumes, stops, fits), topics: chosen, foreign: akForeignTopics(topics, chosen, text), kind: guess?.query ?? null, allowed, unmeasured }
}

interface WriterContext {
  demand: WriterDemand | null
  /** Вид товара; null — разбора ИИ нет */
  kind: string | null
  /** Глаза Описателя — выдача Google по виду: свежая, посмотрел сейчас или почему нет */
  eyes: WriterEyes
  /** База знаний «Как ищут покупатели» по виду — блоком для модели; '' — нечего отдать */
  words: string
  /** Сколько слов о таком товаре накоплено */
  known: number
  allowed: Set<string>
  site: AkSiteTopic[]
  /** Выдача Google по запросу вида (13.12.2026); не смотрели 30 дней — null */
  serp: SerpCheck | null
  rules: string[]
}

/** Глаза без траты: только уже сохранённая выдача — форма показывает её до нажатия */
async function savedEyes(db: SupabaseClient, kind: string | null): Promise<WriterEyes> {
  const serp = kind ? await serpFreshCheck(db, kind) : null
  return { status: serp ? 'fresh' : 'none', serp }
}

/**
 * Всё, что модель знает о спросе (3.12.2026): СПРОС с рынка, запросы, по
 * которым Google уже показывает сайт (ПОИСК ПО САЙТУ), и правила владельца
 * из «Прокачать ИИ». Фраза из СПРОСА в ПОИСК ПО САЙТУ не повторяется. С
 * 13.12.2026 — и ВЫДАЧА GOOGLE по запросу вида: что Google показывает
 * покупателю. Её смотрит Оценщик или владелец кнопкой; здесь — только
 * сохранённая, Описатель за выдачу не платит и не ждёт её.
 *
 * peek (24.12.2026) — только посмотреть, что уйдёт в текст: выдачу не
 * покупает и в базу знаний не пишет.
 */
async function writerContext(db: SupabaseClient, demandOf: (stops: ReadonlySet<string>) => Promise<OfferWriterDemand>, peek = false): Promise<WriterContext> {
  const knowledge = await aiKnowledgeForWriter(db)
  const { demand, topics, foreign, kind, allowed = new Set<string>(), unmeasured = [] } = await demandOf(knowledge.stops)
  const skip = new Set(demandPhrases(demand).map(p => p.phrase))
  // Вид товара (13.12.2026): запросы о таких же товарах («кибер собака» у робота-собаки), а не всей темы
  // «Роботы» с «гидроэлектрическим роботом». Разбора ИИ нет или в нём одни общие слова — по темам, как раньше.
  // Выдачу нет свежей — Описатель смотрит сам (14.12.2026, server/utils/writerEyes.ts)
  const [siteAll, eyes, known] = await Promise.all([
    kind && kindStems(kind).length
      ? aiKnowledgeKindSite(db, knowledge, kind, skip, foreign)
      : aiKnowledgeSiteTopics(db, knowledge, topics, skip, foreign),
    peek ? savedEyes(db, kind) : writerEyes(db, kind),
    buyerWordsOf(db, kind),
  ])
  // Запросы сайта — тем же фильтром, что запросы темы (14.12.2026): «кибер собака» и «гидроэлектрический
  // робот» уходили роботу, который управляется жестами, а «сколько стоит» — любому товару
  const site = siteFitsProduct(siteAll, allowed, topics)
  // База знаний копит, что Описатель узнал: запросы с числами, показы Search Console, синонимы без чисел
  if (kind && !peek) {
    const k = buyerPhrase(kind)
    await saveBuyerWords(db, [
      ...demandPhrases(demand).map(p => ({ kind: k, phrase: p.phrase, source: 'volume' as const, volume: p.volume, domain: null })),
      ...site.filter(t => t.kind).flatMap(t => t.phrases).map(p => ({ kind: k, phrase: p.phrase, source: 'search_console' as const, volume: p.impressions, domain: null })),
      ...unmeasured.map(phrase => ({ kind: k, phrase, source: 'synonym' as const, volume: null, domain: null })),
    ])
  }
  // Что уже отдано другими блоками — в блок базы знаний не повторяется
  const given = new Set([...skip, ...akSentPhrases(site).map(p => buyerPhrase(p.phrase)), ...(eyes.serp?.related ?? []).map(buyerPhrase), ...(eyes.serp?.questions ?? []).map(buyerPhrase), ...(eyes.serp?.results ?? []).map(r => buyerPhrase(r.title))])
  const words = buyerWordsBlock(kind ? buyerPhrase(kind) : null, known, given, allowed)
  return { demand, kind, eyes, words, known: known.length, allowed, site, serp: eyes.serp, rules: knowledge.rules }
}

// ---------- ответ модели ----------

const PRODUCT_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    description: { type: 'string' },
    seo_description: { type: 'string' },
    category: { type: 'integer' },
    brand: { type: 'integer' },
    new_brand: { type: 'string' },
  },
  required: ['name', 'description', 'seo_description', 'category', 'brand', 'new_brand'],
  additionalProperties: false,
} as const

/**
 * Системный промпт: правила и задание кнопки + списки сайта + правила
 * владельца из «Прокачать ИИ». Одинаков для всех товаров — кешируется;
 * правило поменяли — кеш соберётся заново.
 */
const SOURCE_OFFER = 'ОТКУДА ДАННЫЕ: товар пришёл от оптового поставщика. К блоку ДАННЫЕ приложено фото из его поста — что на нём видно (вид товара, цвет, детали комплекта, надписи на коробке), тоже данные. Название от поставщика бывает машинным переводом — перепиши его по схеме из задания.'
const SOURCE_FORM = 'ОТКУДА ДАННЫЕ: товар заводит владелец магазина в форме сайта. Если к блоку ДАННЫЕ приложено фото — это главное фото товара: что на нём видно (вид товара, детали комплекта, надписи на коробке), тоже данные. Название владелец мог написать коротко — перепиши его по схеме из задания.'

export function productSystem(categories: WriterCategory[], brands: WriterBrand[], rules: string[] = [], source: 'offer' | 'form' = 'offer'): string {
  const ownerRules = akRulesBlock(rules)
  return `${PROMPT_SHOP_RULES}

${adminPromptTask('product')}

СПРОС: если в сообщении есть блок СПРОС — это запросы, которыми покупатели в Казахстане ищут такие товары в Google, и сколько раз в месяц их ищут. Пиши словами покупателя:
- «Тип» в названии — самый частый из запросов, которые называют именно эту вещь: «настольный футбол», а не «настольные игры»; «машинка на пульте», если её ищут чаще, чем «радиоуправляемую машину». Общее слово раздела («куклы», «машинки», «настольные игры», «игрушки») типом не ставь, если вещь можно назвать точнее — запросом из блока или названием из ДАННЫХ;
- этот главный запрос повтори в первом предложении абзаца описания; SEO-описание начинай с него;
- ещё 1–2 частых запроса, которые подходят товару (другое название той же вещи, персонаж, общий вид товара), — в абзаце описания, связным текстом, а не списком; слова можно склонять и переставлять;
- запрос, который товару не подходит (другой персонаж, бренд, возраст или вид вещи), не используй и товар под него не подгоняй — правда о товаре важнее запроса;
- в описании один запрос — не больше двух раз; числа поисков — только для выбора, в текст их не пиши.
Блока СПРОС нет — пиши как обычно.

ПОИСК ПО САЙТУ: если в сообщении есть этот блок — это запросы, по которым Google уже показывает наш сайт с похожими товарами: сколько раз за 3 месяца и на каком месте в среднем. Это слова, которыми ищут именно у нас. Подходящие товару используй по тем же правилам, что и запросы из СПРОСА; из равных бери тот, у которого место от 4 до 20 — сайт уже близко к первой странице. Опечатку или запрос латиницей в текст не переноси — пиши слово правильно; запросы с названиями других магазинов и сайтов не используй; числа показов и места в текст не пиши.

ВЫДАЧА GOOGLE: если в сообщении есть этот блок — это то, что Google сейчас показывает покупателю в Казахстане по запросу вида товара: первые обычные результаты (магазин или статья, видео), подсказки «с этим ещё ищут» и вопросы, которые задают. Как с ним быть:
- по заголовкам магазинов видно, как такой товар называют продавцы, — слово, которое подходит именно этому товару, можно взять в название или описание. Заголовки и тексты чужих сайтов не копируй; названия магазинов, сайтов и чужих брендов из выдачи в текст не пиши;
- подсказку, которая подходит товару, используй по тем же правилам, что и запросы из СПРОСА;
- на вопрос, ответ на который есть в ДАННЫХ или виден на фото, ответь в абзаце описания одной фразой, своими словами, без раздела «Вопросы и ответы». Ответа в ДАННЫХ нет — вопрос пропусти, не выдумывай;
- магазинов в выдаче меньше половины — по этому запросу чаще ищут узнать, а не купить: главным запросом его не ставь, если в СПРОСЕ есть другой подходящий.

СЛОВА ПОКУПАТЕЛЕЙ: если в сообщении есть этот блок — это то, что магазин раньше узнал о таких товарах: запросы с числом поисков, запросы, по которым Google показывал сайт, названия товара в заголовках магазинов, подсказки и вопросы Google. Пользуйся ими по тем же правилам, что СПРОСОМ, ВЫДАЧЕЙ и ПОИСКОМ ПО САЙТУ; запросы из СПРОСА с числами — важнее, свежее — важнее старого. Названия магазинов и сайтов из заголовков в текст не пиши.

СЛОВА ТОЛЬКО ПОКУПАТЕЛЕЙ И ТОВАРА: как назвать вещь, бери из запросов этих блоков и из ДАННЫХ — не придумывай своё название, которого нет ни там, ни там. Свойства товара — только из ДАННЫХ и фото. Пиши не уже, чем ищут: если вещь ищут и общим словом («робот игрушка»), и точным («робот собака на пульте»), используй оба — но только там, где слово само ложится во фразу о товаре. Не вставляй запрос отдельной фразой ради него самого («её можно назвать и …», «также известна как …», «это … или …»): такую вставку видят и покупатель, и Google.
${ownerRules ? `\n${ownerRules}\n` : ''}
${source === 'form' ? SOURCE_FORM : SOURCE_OFFER}

РАЗДЕЛЫ КАТАЛОГА (номер. путь):
${categories.map((c, i) => `${i + 1}. ${c.path}`).join('\n')}

БРЕНДЫ НА САЙТЕ (номер. название):
${brands.length ? brands.map((b, i) => `${i + 1}. ${b.name}`).join('\n') : '(пока нет)'}

ОТВЕТ — JSON по схеме, а не строки «Имя поля:»:
- name — «Название товара»;
- description — «Описание», HTML по формату из правил;
- seo_description — «SEO описание»;
- category — номер раздела каталога, куда покупатель пойдёт за таким товаром. Бери самый узкий подходящий раздел (последний в пути); верхний («Девочкам», «Мальчикам», «Малышам») — только если ни один его подраздел не подходит. Не подходит ни один — 0;
- brand — номер бренда из списка, если товар этого бренда (бренд виден на коробке, в названии или в подписи); иначе 0;
- new_brand — если на товаре или в подписи явно указан бренд-производитель, а в списке его нет, — его название, как пишет сам бренд; иначе пустая строка. Не бренд: название поставщика или магазина, серия, персонаж, фабрика без торговой марки, «noname».`
}

const plainText = (s: string) => s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()

/** Шаблонная вода и чужие сроки доставки — те же проверки, что у генератора страниц брендов */
function textWarnings(text: string): string[] {
  const warnings: string[] = []
  if (/за\s+1\s+день|за\s+один\s+день|по\s+(?:всему\s+)?казахстану[^.]{0,40}1[–-]3/i.test(text))
    warnings.push('Неверное обещание доставки: по условиям Алматы 1–3 рабочих дня, Казахстан 3–7')
  if (/(?:широк|больш|огромн|богат)(?:ий|ой|ого|ый)\s+(?:выбор|ассортимент)|заказывайте|прямо сейчас|вы найд[её]те/i.test(text))
    warnings.push('Шаблонная вода («широкий выбор», «заказывайте прямо сейчас») — переписать')
  return warnings
}

/**
 * Ответ модели — в поля формы. Номера разделов и брендов — в id; номер не
 * из списка — «не выбрано». «Новый» бренд, который на сайте есть под другим
 * написанием, — существующий.
 */
export function parseProductReply(raw: string, categories: WriterCategory[], brands: WriterBrand[]): WrittenProduct {
  let data: Record<string, unknown>
  try {
    data = JSON.parse(raw)
  }
  catch {
    throw new Error('Ответ модели не разобрался')
  }
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  const num = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? v : 0)

  const name = plainText(str(data.name)).slice(0, 200)
  const { html: description, warnings } = sanitizeBrandHtml(str(data.description))
  const seoDescription = plainText(str(data.seo_description)).slice(0, 300)
  const c = num(data.category)
  const b = num(data.brand)
  const category = c >= 1 && c <= categories.length ? categories[c - 1]! : null
  let brand: WriterBrand | null = b >= 1 && b <= brands.length ? brands[b - 1]! : null
  let newBrand: string | null = plainText(str(data.new_brand)).slice(0, 60) || null
  if (newBrand) {
    const known = matchSiteBrand(brands, newBrand)
    brand ??= known
    // Бренд из списка — главнее: «новым» модель назвала то же или ошиблась
    if (brand)
      newBrand = null
  }

  const head = name.split(' — ')[0] ?? ''
  if (!name)
    warnings.push('Название пустое — оставлено прочитанное с фото')
  else if (head.length > 60)
    warnings.push(`Название до « — » — ${head.length} знаков: Google обрежет после 60`)
  if (!description)
    warnings.push('Описание пустое — напишите вручную')
  if (seoDescription && (seoDescription.length < 100 || seoDescription.length > 170))
    warnings.push(`SEO описание — ${seoDescription.length} знаков, нужно 120–160`)
  warnings.push(...textWarnings(`${name} ${seoDescription} ${plainText(description)}`))

  return {
    name,
    description,
    seoDescription,
    category,
    brand: brand && { id: brand.id, name: brand.name },
    newBrand,
    warnings,
  }
}

// ---------- запрос к Claude ----------

export interface Claude {
  client: Anthropic
  /** «anthropic/claude-sonnet-5-5» — для журнала расхода */
  spec: string
  model: string
  effort: boolean
}

export async function claudeFor(db: SupabaseClient, timeout: number, task: AiTaskKey = 'content_writer_model'): Promise<Claude> {
  const [spec, core, AnthropicSdk] = await Promise.all([aiTaskModel(db, task), loadCore(), loadAnthropic()])
  const { provider, model } = core.parseModelSpec(spec)
  if (provider !== 'anthropic')
    throw createError({ statusCode: 409, message: `«${AI_TASKS[task].label}» — только Claude: выберите модель Claude на странице «Модели ИИ»` })
  const { data: key, error } = await db.rpc('ai_key_get', { p_provider: provider })
  if (error)
    throw createError({ statusCode: 500, message: `Не прочитать ключ ${provider}: ${error.message}` })
  if (typeof key !== 'string' || !key)
    throw createError({ statusCode: 409, message: 'Ключа Anthropic нет — задайте его на странице «Модели ИИ»' })
  // Заглушка стража — та же, что у «Моделей ИИ» и чтения постов
  const client = new AnthropicSdk({ apiKey: key, baseURL: aiStubBase() ?? undefined, timeout, maxRetries: 1 })
  return { client, spec, model, effort: await core.supportsEffort(client, model) }
}

interface Spent { input: number, output: number }

function addUsage(spent: Spent, usage: Anthropic.Usage) {
  // Журнал считает весь вход одной ценой, хотя запись в кеш в 1,25 раза дороже, а чтение у Sonnet 5.5 — в 20 раз
  // дешевле: это оценка. Точная цена запроса — в ответе (usage) и в карточке «Тексты от ИИ» (utils/aiCost.ts)
  spent.input += usage.input_tokens + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0)
  spent.output += usage.output_tokens
}

/** Расход — в журнал «батареек», как у чтения постов; постов не прибавляем */
export async function recordWriterUsage(db: SupabaseClient, spec: string, spent: Spent) {
  if (!spent.input && !spent.output)
    return
  const { error } = await db.rpc('ai_usage_add', { p_model: spec, p_input: spent.input, p_output: spent.output, p_posts: 0 })
  if (error && !['PGRST202', '42883'].includes(error.code ?? ''))
    console.error('[content-writer] расход не записался:', error.message)
}

/** Сбой провайдера — фразой для карточки над формой; текст провайдера не отдаём: в нём бывает кусок ключа */
export async function writerProviderFailure(error: unknown): Promise<never> {
  if (isError(error))
    throw error
  const { text } = await readFailure(error)
  throw createError({ statusCode: 502, message: text.replace('прочитайте позже', 'попробуйте позже') })
}

function stopProblem(reply: Anthropic.Message, what: string): string | null {
  if (reply.stop_reason === 'refusal')
    return `Модель отказалась ${what} — заполните вручную`
  if (reply.stop_reason === 'max_tokens')
    return `Ответ модели не поместился в ${MAX_TOKENS} токенов — нажмите «Повторить»`
  return null
}

/**
 * Тексты, раздел и бренд для товара из поста поставщика: `item` — номер
 * товара в посте, как в адресе «На сайт».
 */
export async function writeOfferProduct(db: SupabaseClient, offerId: string, itemIndex: number, colors?: readonly string[]): Promise<WrittenOfferProduct> {
  const [offer, photo, lists] = await Promise.all([supplierOfferDraft(db, offerId), offerPhoto(db, offerId), siteLists(db)])
  const items = offer.items ?? []
  const item = items[itemIndex]
  if (!item?.name)
    throw createError({ statusCode: 409, message: 'ИИ ещё не прочитал этот товар — нажмите «Прочитать» в «Товарах поставщиков»' })

  const result = await writeProduct(db, {
    lists,
    photo,
    source: 'offer',
    data: offerProductData(item, offer.caption, items.length, colors),
    demandOf: stops => offerWriterDemand(db, offerId, itemIndex, offer, stops),
  })
  if (!photo)
    result.warnings.unshift('Фото поста не скачалось — текст написан только по подписи и прочитанному')
  if (colors?.length)
    result.colors = [...colors]
  result.savedAt = await saveWrittenText(db, offerId, itemIndex, offer.written, result)
  return result
}

/**
 * Что Описатель уже знает о товаре — для карточки в форме до нажатия
 * (24.12.2026). Собирает тот же код, что и текст; только свежую выдачу
 * Google он докупает уже по кнопке. Модель не зовёт, ничего не пишет.
 */
export async function writerBrief(db: SupabaseClient, offerId: string, itemIndex: number): Promise<WriterBrief> {
  const offer = await supplierOfferDraft(db, offerId)
  const item = offer.items?.[itemIndex]
  if (!item?.name)
    throw createError({ statusCode: 409, message: 'ИИ ещё не прочитал этот товар' })
  return briefOf(db, { name: item.name, article: item.article ?? null, form: false }, stops => offerWriterDemand(db, offerId, itemIndex, offer, stops))
}

/** То же для товара без поста — по вписанному в форму (24.12.2026) */
export async function formWriterBrief(db: SupabaseClient, input: FormProductInput): Promise<WriterBrief> {
  const [brief, interest] = await Promise.all([
    briefOf(db, { name: input.name, article: input.article, form: true }, stops => formWriterDemand(db, input, stops)),
    interestOf(db, input),
  ])
  return { ...brief, interest }
}

/** Корзины и избранное — подсказка: не прочитались — Описатель пишет без них */
async function interestOf(db: SupabaseClient, input: FormProductInput): Promise<Interest | null> {
  if (!input.id)
    return null
  try {
    return await productInterest(db, input.id)
  }
  catch (e) {
    console.warn('[content-writer] корзины и избранное не прочитаны', (e as Error).message)
    return null
  }
}

async function briefOf(db: SupabaseClient, read: WriterBrief['read'], demandOf: (stops: ReadonlySet<string>) => Promise<OfferWriterDemand>): Promise<WriterBrief> {
  const [context, gold] = await Promise.all([writerContext(db, demandOf, true), goldCounts(db)])
  return {
    read,
    demand: demandPhrases(context.demand),
    serp: context.serp && { total: context.serp.total, shops: context.serp.shops },
    words: context.known,
    site: akSentPhrases(context.site).length,
    rules: context.rules.length,
    gold: gold?.product ?? 0,
  }
}

/**
 * Текст товара из формы, когда поста поставщика нет: один на группу вариантов
 * (14.12.2026) или на сам товар — цветов нет (24.12.2026): данные — что владелец вписал в форму, фото — главное фото
 * товара. Ничего не сохраняет: текст ложится в поля формы, «Сохранить» — одобрение.
 */
export async function writeFormProduct(db: SupabaseClient, input: FormProductInput, colors: readonly string[], photo: { mediaType: PhotoType, data: string } | null): Promise<WrittenOfferProduct> {
  const [lists, interest] = await Promise.all([siteLists(db), interestOf(db, input)])
  const result = await writeProduct(db, {
    lists,
    photo,
    source: 'form',
    data: formProductData(input, colors, interest),
    demandOf: stops => formWriterDemand(db, input, stops),
  })
  if (colors.length)
    result.colors = [...colors]
  return result
}

export const isPhotoType = (t: string): t is PhotoType => (PHOTO_TYPES as readonly string[]).includes(t)

const MAX_PHOTO_CHARS = 3_000_000
const inputText = (v: unknown, max: number): string | null => typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null

/** Товар из тела запроса формы; без названия — null: писать не по чему */
export function formProductInput(raw: unknown): FormProductInput | null {
  const p = raw as Record<string, unknown> | undefined
  const name = inputText(p?.name, 300)
  return name ? { name, brand: inputText(p!.brand, 120), article: inputText(p!.article, 80), age: inputText(p!.age, 80), notes: inputText(p!.notes, 6000), id: typeof p!.id === 'string' && /^[\da-f-]{36}$/i.test(p!.id) ? p!.id : null } : null
}

/** Главное фото из тела запроса формы; не то — null, текст пишется без фото */
export function formProductPhoto(raw: unknown): { mediaType: PhotoType, data: string } | null {
  const ph = raw as { type?: unknown, data?: unknown } | null | undefined
  return typeof ph?.type === 'string' && isPhotoType(ph.type) && typeof ph.data === 'string' && ph.data.length <= MAX_PHOTO_CHARS && /^[\w+/]+=*$/.test(ph.data.slice(0, 200))
    ? { mediaType: ph.type, data: ph.data }
    : null
}

/** Запрос к модели и разбор ответа — общее у поста и формы */
async function writeProduct(db: SupabaseClient, job: {
  lists: { categories: WriterCategory[], brands: WriterBrand[] }
  photo: { mediaType: PhotoType, data: string } | null
  source: 'offer' | 'form'
  data: string
  demandOf: (stops: ReadonlySet<string>) => Promise<OfferWriterDemand>
}): Promise<WrittenOfferProduct> {
  const { lists, photo } = job
  // Спрос и знания — заодно с ключом модели: всё это круги до базы
  // Эталоны владельца (16.12.2026) — два случайных текста товаров, вторым блоком после правил
  const [claude, { demand, site, serp, rules, words, eyes }, gold] = await Promise.all([claudeFor(db, WRITE_TIMEOUT_MS), writerContext(db, job.demandOf), goldExamplesFor(db, 'product')])
  // Курс для строки «Расход» — пока модель пишет; не бросает (server/utils/usdKzt.ts)
  const rate = usdKztRate()
  const reply = await claude.client.messages.create({
    model: claude.model,
    max_tokens: MAX_TOKENS,
    system: writerSystem(productSystem(lists.categories, lists.brands, rules, job.source), gold),
    output_config: { format: { type: 'json_schema', schema: PRODUCT_SCHEMA }, ...(claude.effort ? { effort: EFFORT } : {}) },
    messages: [{
      role: 'user',
      content: [
        ...(photo ? [{ type: 'image' as const, source: { type: 'base64' as const, media_type: photo.mediaType, data: photo.data } }] : []),
        { type: 'text' as const, text: [job.data, demandBlock(demand), akSiteBlock(site), serpWriterBlock(serp), words].filter(Boolean).join('\n\n') },
      ],
    }],
  }).catch(writerProviderFailure)

  // Токены платятся и за отказ — в журнал до разбора
  const spent: Spent = { input: 0, output: 0 }
  addUsage(spent, reply.usage)
  await recordWriterUsage(db, claude.spec, spent)

  const problem = stopProblem(reply, 'писать текст для этого товара')
  if (problem)
    throw createError({ statusCode: 502, message: problem })
  const block = reply.content.find(b => b.type === 'text')
  if (!block || block.type !== 'text' || !block.text)
    throw createError({ statusCode: 502, message: 'Модель вернула пустой ответ — нажмите «Повторить»' })
  let written: WrittenProduct
  try {
    written = parseProductReply(block.text, lists.categories, lists.brands)
  }
  catch (e) {
    throw createError({ statusCode: 502, message: `${(e as Error).message} — нажмите «Повторить»` })
  }
  // Бюджет — после записи расхода: этот запрос уже в журнале (server/utils/usageMeters.ts)
  const [usdKzt, budget] = await Promise.all([rate, writerBudget(db, claude.spec)])
  const usage = {
    input: reply.usage.input_tokens,
    cacheWrite: reply.usage.cache_creation_input_tokens ?? 0,
    cacheRead: reply.usage.cache_read_input_tokens ?? 0,
    output: reply.usage.output_tokens,
    rate: usdKzt,
  }
  // Что вошло в текст — сверяет сервер по словам, а не верит модели (14.12.2026)
  const sent = demandPhrases(demand)
  const { used } = phrasesInText([...sent, ...akSentPhrases(site)], `${written.name} ${written.description} ${written.seoDescription}`)
  const main = demand?.own[0] ?? sent[0]
  const mainWarning = main ? mainQueryWarning(main, used.some(p => p.phrase === main.phrase), written.name) : null
  if (mainWarning)
    written.warnings.push(mainWarning)
  return {
    ...written,
    model: claude.spec,
    photo: Boolean(photo),
    usage,
    budget,
    demand: sent,
    site: akSentPhrases(site),
    rules: rules.length,
    inText: [...new Set(used.map(p => p.phrase))],
    eyes: eyes.status,
    knowledge: Boolean(words),
  }
}

/**
 * Ответ — к товару поставщика (26.11.2026, владелец: «контент, который был
 * сгенерирован, должен сохраняться даже после перезагрузки страницы»). Форма
 * этот ответ уже получает; не сохранился — пропадёт только после
 * перезагрузки, поэтому ошибка здесь не роняет запрос. До миграции
 * 20261126120000 колонки нет — тогда null.
 *
 * Прежние ответы по другим товарам поста — из того же чтения, что и сам
 * товар: два «Сгенерировать» по разным товарам одного поста в одни и те же
 * секунды — случай, который здесь не разбирается.
 */
async function saveWrittenText(
  db: SupabaseClient,
  offerId: string,
  itemIndex: number,
  before: Record<string, SavedOfferProduct>,
  result: WrittenOfferProduct,
): Promise<string | null> {
  const writtenAt = new Date().toISOString()
  const { error } = await db.from('supplier_offers')
    .update({ written_texts: { ...before, [String(itemIndex)]: toSavedOfferProduct(result, writtenAt) } })
    .eq('id', offerId)
  if (error) {
    console.warn('[content-writer] ответ ИИ не сохранён у товара поставщика — миграция 20261126120000?', error.code, error.message)
    return null
  }
  return writtenAt
}

/**
 * Сохранённые ответы — к сегодняшним разделам и брендам (26.11.2026). Пока
 * ответ лежал, бренд, которого «на сайте нет», могли создать кнопкой формы,
 * а раздел или бренд — удалить: созданный подставляется, удалённый — нет.
 */
export async function freshSavedTexts(db: SupabaseClient, texts: Record<string, SavedOfferProduct>): Promise<Record<string, SavedOfferProduct>> {
  const entries = Object.entries(texts)
  if (!entries.length)
    return texts
  const { categories, brands } = await siteLists(db)
  const fresh: Record<string, SavedOfferProduct> = {}
  for (const [key, text] of entries) {
    // Бренд удалили — его название снова «нового» бренда: форма предложит создать
    const named = text.newBrand ?? (text.brand && !brands.some(b => b.id === text.brand!.id) ? text.brand.name : null)
    const brand = named ? matchSiteBrand(brands, named) : text.brand
    fresh[key] = {
      ...text,
      category: text.category ? (categories.find(c => c.id === text.category!.id) ?? null) : null,
      brand: brand && { id: brand.id, name: brand.name },
      newBrand: brand ? null : named,
    }
  }
  return fresh
}
