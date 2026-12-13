import { plural } from './restockOrder'

/*
 * Выдача Google по фразе (13.12.2026). Владелец про карточку робота-собаки:
 * «клиент не ищет так… видеть реальный результат». Сколько ищут, DataForSEO
 * уже говорит; здесь — что Google показывает: первые 10 обычных результатов
 * (магазины или статьи и видео, как называют товар), «Похожие запросы» и
 * «Похожие вопросы». Ответ DataForSEO serp/google/organic/live/advanced
 * разбирается тут, хранится в market_phrase_checks (server/utils/serpCheck.ts),
 * читают карточка «Товаров поставщиков» и Описатель.
 */

/** Наш сайт в выдаче — отдельной строкой карточки */
export const SERP_OUR_DOMAIN = 'uhti.kz'
/** Сколько обычных результатов разбирать: первая страница Google */
export const SERP_DEPTH = 10
/** Оценщику — не больше 10 выдач в день: $0,002 за выдачу, ≈ $0,60 в месяц */
export const SERP_PER_DAY = 10
/** Сбоев DataForSEO за день, после которых Оценщик ждёт завтра */
export const SERP_FAILS_PER_DAY = 3
/** Оценщик смотрит выдачу фраз, которые ищут от 100 раз в месяц */
export const SERP_MIN_VOLUME = 100
/** Выдача устаревает через 30 дней — тогда её смотрят снова */
export const SERP_FRESH_DAYS = 30
const RELATED_MAX = 8
const QUESTIONS_MAX = 6

export interface SerpResult {
  /** Место среди обычных результатов (rank_group) */
  position: number
  domain: string
  url: string
  title: string
  /** Магазин — страница, где такую вещь продают */
  shop: boolean
}

export interface SerpParsed {
  total: number
  shops: number
  results: SerpResult[]
  related: string[]
  questions: string[]
}

export interface SerpCheck extends SerpParsed {
  phrase: string
  checkedAt: string
  /** Цена запроса у DataForSEO, $ */
  cost: number | null
}

/*
 * Кто магазин. Известные площадки и магазины Казахстана и России — да;
 * видео, энциклопедии, ответы и соцсети — нет. Прочие — по признакам
 * страницы: цена в выдаче, адрес товара или каталога, «купить», «цена», ₸
 */
const SHOP_DOMAINS = /(?:^|\.)(?:kaspi\.kz|wildberries\.(?:kz|ru)|wb\.ru|ozon\.(?:kz|ru)|satu\.kz|olx\.kz|market\.yandex\.(?:kz|ru)|aliexpress\.(?:com|ru)|alibaba\.com|flip\.kz|marwin\.kz|meloman\.kz|technodom\.kz|mechta\.kz|sulpak\.kz|alser\.kz|detmir\.(?:kz|ru)|lamoda\.kz|halykmarket\.kz|jmart\.kz|megamarket\.ru|avito\.ru|toy\.ru|lego\.com|uhti\.kz)$/
const NOT_SHOP_DOMAINS = /(?:^|\.)(?:youtube\.com|youtu\.be|wikipedia\.org|otvet\.mail\.ru|dzen\.ru|pikabu\.ru|tiktok\.com|instagram\.com|vk\.com|facebook\.com|reddit\.com|habr\.com|pinterest\.[a-z.]+|livejournal\.com|t\.me)$/
const SHOP_PATH = /\/(?:product|products|catalog|shop|item|items|goods|tovar|p)\//i
const SHOP_WORDS = /купить|цен[аыуе]|₸|\bтг\b|тенге|руб\.|интернет-магазин|в наличии|доставк|заказать/i

export function serpDomain(domain: string): string {
  return domain.trim().toLowerCase().replace(/^www\./, '')
}

export function serpShop(domain: string, url: string, text: string, priced = false): boolean {
  const d = serpDomain(domain)
  if (NOT_SHOP_DOMAINS.test(d))
    return false
  if (SHOP_DOMAINS.test(d) || priced)
    return true
  let path = ''
  try {
    path = new URL(url).pathname
  }
  catch {}
  return SHOP_PATH.test(path) || SHOP_WORDS.test(text)
}

const str = (v: unknown, max: number) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : ''

function addUnique(list: string[], v: string, max: number) {
  if (v && list.length < max && !list.some(x => x.toLowerCase() === v.toLowerCase()))
    list.push(v)
}

/**
 * Разбор `tasks[0].result[0]` ответа DataForSEO: обычные результаты — первые
 * 10 по порядку; реклама, «Товары», картинки и прочие блоки — мимо, кроме
 * «Похожих запросов» и «Похожих вопросов». Не тот ответ — null.
 */
export function serpParse(result: unknown): SerpParsed | null {
  const items = (result as { items?: unknown } | null)?.items
  if (items !== null && items !== undefined && !Array.isArray(items))
    return null
  const results: SerpResult[] = []
  const related: string[] = []
  const questions: string[] = []
  for (const raw of (items ?? []) as Record<string, unknown>[]) {
    if (!raw || typeof raw !== 'object')
      continue
    if (raw.type === 'organic' && results.length < SERP_DEPTH) {
      const domain = serpDomain(str(raw.domain, 120))
      const url = str(raw.url, 500)
      const title = str(raw.title, 200)
      if (!domain || !url)
        continue
      const position = typeof raw.rank_group === 'number' ? raw.rank_group : results.length + 1
      const priced = !!raw.price && typeof raw.price === 'object'
      results.push({ position, domain, url, title, shop: serpShop(domain, url, `${title} ${str(raw.description, 400)}`, priced) })
    }
    else if (raw.type === 'related_searches' && Array.isArray(raw.items)) {
      for (const r of raw.items)
        addUnique(related, str(r, 120), RELATED_MAX)
    }
    else if (raw.type === 'people_also_ask' && Array.isArray(raw.items)) {
      for (const q of raw.items as { title?: unknown }[])
        addUnique(questions, str(q?.title, 200), QUESTIONS_MAX)
    }
  }
  return { total: results.length, shops: results.filter(r => r.shop).length, results, related, questions }
}

/** Свежая ли выдача: смотрели меньше 30 дней назад */
export function serpFresh(checkedAt: string | null | undefined, now = new Date()): boolean {
  return !!checkedAt && Date.parse(checkedAt) > now.getTime() - SERP_FRESH_DAYS * 86_400_000
}

/**
 * Какие фразы Оценщику смотреть в Google: запросы разбора ИИ (вид товара)
 * новых постов, которые ищут от 100 раз в месяц и выдачу которых за 30 дней
 * не смотрели; сначала самые ходовые.
 */
export function serpDue(phrases: Iterable<string>, volumes: Record<string, number | null>, checkedAt: ReadonlyMap<string, string>, now = new Date()): { phrase: string, volume: number }[] {
  const out: { phrase: string, volume: number }[] = []
  for (const phrase of new Set(phrases)) {
    const volume = volumes[phrase]
    if (volume != null && volume >= SERP_MIN_VOLUME && !serpFresh(checkedAt.get(phrase), now))
      out.push({ phrase, volume })
  }
  return out.sort((a, b) => b.volume - a.volume || a.phrase.localeCompare(b.phrase, 'ru'))
}

/** Выдача для карточки: коротко, без заголовков */
export interface SerpCard {
  checkedAt: string
  total: number
  shops: number
  /** Первые магазины выдачи, без повторов */
  shopDomains: string[]
  /** Место нашего сайта; нет в первой десятке — null */
  ours: number | null
  related: string[]
}

export function serpCard(c: Pick<SerpCheck, 'checkedAt' | 'total' | 'shops' | 'results' | 'related'>): SerpCard {
  const shopDomains: string[] = []
  for (const r of c.results) {
    if (r.shop && r.domain !== SERP_OUR_DOMAIN)
      addUnique(shopDomains, r.domain, 3)
  }
  const ours = c.results.find(r => r.domain === SERP_OUR_DOMAIN)?.position ?? null
  return { checkedAt: c.checkedAt, total: c.total, shops: c.shops, shopDomains, ours, related: c.related.slice(0, 3) }
}

/** «В Google из 10 — 7 магазинов: kaspi.kz, ozon.kz, wildberries.kz» */
export function serpShopsText(c: Pick<SerpCard, 'total' | 'shops' | 'shopDomains'>): string {
  if (!c.total)
    return 'Google по этой фразе ничего не нашёл'
  const shops = c.shops ? `${c.shops} ${plural(c.shops, 'магазин', 'магазина', 'магазинов')}` : 'магазинов нет'
  return `В Google из ${c.total} — ${shops}${c.shopDomains.length ? `: ${c.shopDomains.join(', ')}` : ''}`
}

/** Магазинов меньше половины — так ищут, чтобы узнать, а не купить */
export const serpFewShops = (c: Pick<SerpCard, 'total' | 'shops'>) => c.total > 0 && c.shops * 2 < c.total

/** «uhti.kz — 4-е место» / «uhti.kz в первой десятке нет» */
export function serpOursText(c: Pick<SerpCard, 'ours' | 'total'>): string | null {
  if (!c.total)
    return null
  return c.ours ? `${SERP_OUR_DOMAIN} — ${c.ours}-е место` : `${SERP_OUR_DOMAIN} в первой десятке нет`
}

/** «Google подсказывает: «…», «…»» */
export function serpRelatedText(c: Pick<SerpCard, 'related'>): string | null {
  return c.related.length ? `Google подсказывает: ${c.related.map(r => `«${r}»`).join(', ')}` : null
}

/**
 * Блок ВЫДАЧА GOOGLE для Описателя: первые результаты с пометкой «магазин»
 * и «наш сайт», подсказки и вопросы Google. Нет выдачи — пустая строка.
 */
export function serpWriterBlock(c: SerpCheck | null | undefined): string {
  if (!c || (!c.total && !c.related.length && !c.questions.length))
    return ''
  const lines = [`ВЫДАЧА GOOGLE по запросу «${c.phrase}» (Казахстан; первые ${c.total} обычных результатов, магазинов — ${c.shops}):`]
  for (const r of c.results)
    lines.push(`${r.position}. ${r.domain} — «${r.title}»${r.domain === SERP_OUR_DOMAIN ? ' (наш сайт)' : r.shop ? ' (магазин)' : ''}`)
  if (c.related.length)
    lines.push(`ПОДСКАЗКИ GOOGLE (с этим ещё ищут): ${c.related.join('; ')}`)
  if (c.questions.length)
    lines.push(`ВОПРОСЫ В GOOGLE: ${c.questions.join(' | ')}`)
  return lines.join('\n')
}
