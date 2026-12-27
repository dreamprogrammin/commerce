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
  /** Кому подарок. Товар этого пола годится из любого раздела. */
  gender: 'female' | 'male'
  /** Товары «для всех» — только из этих разделов и всего, что под ними. */
  unisexSections: readonly string[]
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
}

export interface BudgetBand {
  id: string
  title: string
  /** Граница снизу не входит, сверху — входит. */
  from: number
  to: number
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

/** Товары в наличии, которые годятся в подарок по правилам страницы. */
export function giftCandidates<T extends GiftCandidate>(
  products: readonly T[],
  categories: readonly GiftCategory[],
  rules: GiftRules,
): T[] {
  const chains = sectionChains(categories)
  const inAny = (categoryId: string | null, sections: readonly string[] = []) => {
    const chain = categoryId ? chains.get(categoryId) : undefined
    return !!chain && sections.some(slug => chain.has(slug))
  }

  return products.filter((p) => {
    if (!p.slug || orderLimit(p.stock_quantity) === 0 || offerPrice(p) <= 0)
      return false
    // Возраст не указан — не знаем, годится ли: лучше не показать
    if (p.min_age_months == null || p.min_age_months < rules.ageFrom || p.min_age_months > rules.ageTo)
      return false
    if (rules.excludedSlugs?.includes(p.slug) || inAny(p.category_id, rules.excludedSections))
      return false
    return p.gender === rules.gender
      || (p.gender === 'unisex' && inAny(p.category_id, rules.unisexSections))
  })
}

/** Слаг — просто строка латиницей: `localeCompare` зависел бы от данных ICU. */
function byPrice(a: GiftCandidate, b: GiftCandidate): number {
  return offerPrice(a) - offerPrice(b) || ((a.slug ?? '') < (b.slug ?? '') ? -1 : 1)
}

/**
 * Одинаковые подарки «всему классу»: недорогие, и штук хватает. Первыми — те,
 * которых достаточно на обычный класс (`classSize`), внутри — от дешёвых.
 */
export function classGifts<T extends GiftCandidate>(products: readonly T[], rules: ClassRules, classSize: number): T[] {
  const short = (p: T) => Number(orderLimit(p.stock_quantity) < classSize)
  return products
    .filter(p => offerPrice(p) <= rules.maxPrice && orderLimit(p.stock_quantity) >= rules.minPieces)
    .sort((a, b) => short(a) - short(b) || byPrice(a, b))
}

/**
 * До `limit` товаров на бюджет — по очереди из разных разделов и марок: иначе в
 * «дороже 10 000 ₸» встали бы десять кукол одного бренда. Очередь за остатком:
 * чего больше на складе, то дольше простоит на странице.
 */
export function pickVaried<T extends GiftCandidate>(products: readonly T[], limit: number, gender: GiftRules['gender']): T[] {
  const queues = new Map<string, T[]>()
  const ranked = [...products].sort((a, b) =>
    Number(b.gender === gender) - Number(a.gender === gender)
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
  /** «Всему классу». */
  forClass: T[]
  /** По бюджетам; пустые бюджеты сюда не попадают. */
  bands: { id: string, title: string, products: T[] }[]
}

/** Весь набор страницы. Один товар стоит на странице один раз. */
export function selectGifts<T extends GiftCandidate>(
  products: readonly T[],
  categories: readonly GiftCategory[],
  page: { rules: GiftRules, forClass: ClassRules, classSize: number, bands: readonly BudgetBand[], perBand: number },
): GiftSelection<T> {
  const suitable = giftCandidates(products, categories, page.rules)
  const forClass = classGifts(suitable, page.forClass, page.classSize)
  const taken = new Set(forClass.map(p => p.id))
  const rest = suitable.filter(p => !taken.has(p.id))
  return {
    forClass,
    bands: page.bands
      .map(band => ({
        id: band.id,
        title: band.title,
        products: pickVaried(
          rest.filter(p => offerPrice(p) > band.from && offerPrice(p) <= band.to),
          page.perBand,
          page.rules.gender,
        ),
      }))
      .filter(band => band.products.length > 0),
  }
}

/** «6+» — возраст с коробки, как его пишут на самой коробке. */
export function ageLabel(months: number | null | undefined): string {
  const years = Math.floor((months ?? 0) / 12)
  return years > 0 ? `${years}+` : ''
}

/** «Антистресс-брелок Кейкап HZJJ-9» — название до тире, без перечня свойств. */
export function shortGiftName(name: string): string {
  return name.replace(/\s+/g, ' ').trim().split(/\s[—–-]\s/)[0]!.trim()
}
