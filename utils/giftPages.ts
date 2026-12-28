/**
 * Подборки подарков к праздникам (`/podarki/**`): какие товары попадают на
 * страницу и как они разложены.
 *
 * Товары отбираются правилом, а не списком: продался — ушёл сам, привезли
 * новый — появился сам. Список руками протух бы за неделю, а страница живёт
 * круглый год по одному адресу. Тексты и сами правила — в
 * `constants/giftPages.ts`, та же выборка решает, идёт ли страница в карту
 * сайта (`server/api/sitemap-routes.ts`).
 */
import { offerPrice } from './offerSchema'

export interface GiftCategory {
  id: string
  slug: string | null
  parent_id: string | null
}

/** Лёгкая строка товара — без фото: их дочитывают только у отобранных. */
export interface GiftCandidate {
  id: string
  slug: string | null
  price: number | string | null
  final_price?: number | null
  stock_quantity: number | null
  gender: string | null
  min_age_months: number | null
  category_id: string | null
  brand_id: string | null
}

export interface GiftRules {
  /**
   * Кому подарок: товар этого пола годится из любого раздела. `null` — и
   * мальчику, и девочке: пол не важен, решают раздел и возраст.
   */
  gender: 'female' | 'male' | null
  /** Товары «для всех» (а при `gender: null` — любые) — только из этих разделов и всего, что под ними. */
  sections: readonly string[]
  /** Разделы, которые к этому дню не подарок. */
  excludedSections?: readonly string[]
  /** Товары, которые правило пропускает, а по смыслу они лишние. */
  excludedSlugs?: readonly string[]
  /** Возраст с коробки, месяцев: от и до включительно. */
  ageFrom: number
  ageTo: number
}

export interface ClassRules {
  /** Потолок цены подарка «на всех». */
  maxPrice: number
  /** Сколько одинаковых штук должно быть можно заказать. */
  minPieces: number
  /** Обычный класс: столько детей стоит в счётчике сначала. */
  size: number
}

/** Полка страницы. Товар встаёт на первую, которой подошёл, — один раз на страницу. */
export interface GiftShelf {
  id: string
  /** Подзаголовок. У единственной полки блока его нет: хватает заголовка блока. */
  title?: string
  /** Цена: граница снизу не входит, сверху — входит. */
  from?: number
  to?: number
  /** Возраст с коробки, месяцев: от и до включительно. */
  ageFrom?: number
  ageTo?: number
  /** Только из этих разделов и всего, что под ними. */
  sections?: readonly string[]
  /** И эти товары: по смыслу они с этой полки, а в каталоге лежат в другом разделе. */
  slugs?: readonly string[]
}

/**
 * Сколько штук одного товара можно заказать: 80 % остатка, но не меньше одной.
 * То же правило, что у карточки, выбора количества и корзины (`ProductCard`,
 * `QuantitySelector`, `pages/cart.vue`): обещать «хватит на класс» от полного
 * остатка значило бы обещать больше, чем даст корзина.
 */
export function orderLimit(stock: number | null | undefined): number {
  const pieces = Number(stock) || 0
  return pieces > 0 ? Math.max(1, Math.floor(pieces * 0.8)) : 0
}

/** Раздел → его слаг и слаги всех разделов выше. Петля в данных не зацикливает. */
function sectionChains(categories: readonly GiftCategory[]): Map<string, Set<string>> {
  const byId = new Map(categories.map(c => [c.id, c]))
  const chains = new Map<string, Set<string>>()
  for (const category of categories) {
    const slugs = new Set<string>()
    const seen = new Set<string>()
    let current: GiftCategory | undefined = category
    while (current && !seen.has(current.id)) {
      seen.add(current.id)
      if (current.slug)
        slugs.add(current.slug)
      current = current.parent_id ? byId.get(current.parent_id) : undefined
    }
    chains.set(category.id, slugs)
  }
  return chains
}

/** Лежит ли товар в одном из этих разделов или глубже. */
function sectionMatcher(categories: readonly GiftCategory[]) {
  const chains = sectionChains(categories)
  return (categoryId: string | null, sections: readonly string[] = []) => {
    const chain = categoryId ? chains.get(categoryId) : undefined
    return !!chain && sections.some(slug => chain.has(slug))
  }
}

/** Товары в наличии, которые годятся в подарок по правилам страницы. */
export function giftCandidates<T extends GiftCandidate>(
  products: readonly T[],
  categories: readonly GiftCategory[],
  rules: GiftRules,
): T[] {
  const inAny = sectionMatcher(categories)

  return products.filter((p) => {
    if (!p.slug || orderLimit(p.stock_quantity) === 0 || offerPrice(p) <= 0)
      return false
    // Возраст не указан — не знаем, годится ли: лучше не показать
    if (p.min_age_months == null || p.min_age_months < rules.ageFrom || p.min_age_months > rules.ageTo)
      return false
    if (rules.excludedSlugs?.includes(p.slug) || inAny(p.category_id, rules.excludedSections))
      return false
    if (rules.gender && p.gender === rules.gender)
      return true
    return (!rules.gender || p.gender === 'unisex') && inAny(p.category_id, rules.sections)
  })
}

/** Слаг — просто строка латиницей: `localeCompare` зависел бы от данных ICU. */
function byPrice(a: GiftCandidate, b: GiftCandidate): number {
  return offerPrice(a) - offerPrice(b) || ((a.slug ?? '') < (b.slug ?? '') ? -1 : 1)
}

/**
 * Одинаковые подарки «всему классу»: недорогие, и штук хватает. Первыми — те,
 * которых достаточно на обычный класс (`size`), внутри — от дешёвых.
 */
export function classGifts<T extends GiftCandidate>(products: readonly T[], rules: ClassRules): T[] {
  const short = (p: T) => Number(orderLimit(p.stock_quantity) < rules.size)
  return products
    .filter(p => offerPrice(p) <= rules.maxPrice && orderLimit(p.stock_quantity) >= rules.minPieces)
    .sort((a, b) => short(a) - short(b) || byPrice(a, b))
}

/**
 * До `limit` товаров на полку — по очереди из разных разделов и марок: иначе в
 * «дороже 10 000 ₸» встали бы десять кукол одного бренда. Очередь за остатком:
 * чего больше на складе, то дольше простоит на странице.
 */
export function pickVaried<T extends GiftCandidate>(products: readonly T[], limit: number, gender: GiftRules['gender']): T[] {
  const queues = new Map<string, T[]>()
  const own = (p: T) => Number(!!gender && p.gender === gender)
  const ranked = [...products].sort((a, b) =>
    own(b) - own(a)
    || (b.stock_quantity ?? 0) - (a.stock_quantity ?? 0)
    || byPrice(a, b))
  for (const product of ranked) {
    const key = `${product.category_id}|${product.brand_id}`
    const queue = queues.get(key)
    if (queue)
      queue.push(product)
    else
      queues.set(key, [product])
  }

  const picked: T[] = []
  while (picked.length < limit && [...queues.values()].some(q => q.length > 0)) {
    for (const queue of queues.values()) {
      const next = queue.shift()
      if (next && picked.length < limit)
        picked.push(next)
    }
  }
  return picked.sort(byPrice)
}

export interface GiftSelection<T> {
  /** «Всему классу»; у страницы без такого блока — пусто. */
  forClass: T[]
  /** Полки в порядке страницы; пустые сюда не попадают. */
  shelves: { id: string, products: T[] }[]
}

/** Весь набор страницы. Один товар стоит на странице один раз. */
export function selectGifts<T extends GiftCandidate>(
  products: readonly T[],
  categories: readonly GiftCategory[],
  page: {
    rules: GiftRules
    forClass?: ClassRules
    blocks: readonly { shelves: readonly GiftShelf[] }[]
    perShelf: number
  },
): GiftSelection<T> {
  const suitable = giftCandidates(products, categories, page.rules)
  const forClass = page.forClass ? classGifts(suitable, page.forClass) : []
  const inAny = sectionMatcher(categories)
  const taken = new Set(forClass.map(p => p.id))

  const shelves = page.blocks.flatMap(block => block.shelves).map((shelf) => {
    const { from = 0, to = Number.POSITIVE_INFINITY, ageFrom = 0, ageTo = Number.POSITIVE_INFINITY } = shelf
    const fits = suitable.filter((p) => {
      const price = offerPrice(p)
      const age = p.min_age_months ?? 0
      return !taken.has(p.id)
        && price > from && price <= to
        && age >= ageFrom && age <= ageTo
        && (!shelf.sections || inAny(p.category_id, shelf.sections) || !!shelf.slugs?.includes(p.slug ?? ''))
    })
    // Не влезшие на полку дальше тоже не идут: лишний толокар — не «развивающая игрушка»
    fits.forEach(p => taken.add(p.id))
    return { id: shelf.id, products: pickVaried(fits, page.perShelf, page.rules.gender) }
  })
  return { forClass, shelves: shelves.filter(shelf => shelf.products.length > 0) }
}

/** Все товары страницы в том порядке, в каком они на ней стоят. */
export function allGifts<T>({ forClass, shelves }: GiftSelection<T>): T[] {
  return [...forClass, ...shelves.flatMap(shelf => shelf.products)]
}

/** «6+» — возраст с коробки, как его пишут на самой коробке. */
export function ageLabel(months: number | null | undefined): string {
  const years = Math.floor((months ?? 0) / 12)
  return years > 0 ? `${years}+` : ''
}

/** «Антистресс-брелок Кейкап HZJJ-9» — название до тире или запятой, без перечня свойств. */
export function shortGiftName(name: string): string {
  return name.replace(/\s+/g, ' ').trim().split(/\s[—–-]\s|,\s/)[0]!.trim()
}
