import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database, Json } from '~/types'
import type { BannerCardRow, HomeBannerPlace, PosterDesign } from '~/utils/bannerPoster'

/**
 * О чём баннер: игрушка, раздел, бренд или новинка сайта — и всё, что о нём
 * знает каталог. Читают и страница студии, и робот на сервере.
 *
 * Цены, скидки и число товаров считаются ровно так же, как в функции базы
 * `get_banner_cards`: на бою баннер возьмёт цифры оттуда, и предпросмотр не
 * должен обещать другого.
 */

export const STUDIO_ABOUT = ['product', 'category', 'brand', 'link'] as const
export type StudioAbout = typeof STUDIO_ABOUT[number]

export interface StudioToy {
  id: string
  name: string
  sku: string | null
  price: number
  discount: number
  isNew: boolean
  /** Пути фото по порядку, как на странице товара. */
  photos: string[]
}

export interface StudioSubject {
  about: StudioAbout
  id: string | null
  name: string
  href: string
  logo: string | null
  count: number
  minPrice: number | null
  maxPrice: number | null
  minDiscount: number | null
  maxDiscount: number | null
  /** Игрушки, которые можно поставить на баннер: в наличии и с фото. */
  toys: StudioToy[]
}

type Db = SupabaseClient<Database>

const COLUMNS = 'id, name, sku, slug, price, final_price, discount_percentage, is_new, sales_count, created_at, product_images(image_url, display_order)'

interface ProductRow {
  id: string
  name: string
  sku: string | null
  slug: string
  price: number
  final_price: number | null
  discount_percentage: number | null
  is_new: boolean
  sales_count: number
  created_at: string
  product_images: { image_url: string, display_order: number }[]
}

function toToy(row: ProductRow): StudioToy {
  return {
    id: row.id,
    name: row.name.trim(),
    sku: row.sku,
    price: Number(row.final_price ?? row.price),
    discount: Number(row.discount_percentage ?? 0),
    isNew: row.is_new,
    photos: [...row.product_images].sort((a, b) => a.display_order - b.display_order).map(i => i.image_url),
  }
}

/** Покупаемые — первыми, дальше со скидкой и свежие: их и ставить на баннер. */
function byMerit(a: ProductRow, b: ProductRow): number {
  return b.sales_count - a.sales_count
    || Number(b.discount_percentage ?? 0) - Number(a.discount_percentage ?? 0)
    || b.created_at.localeCompare(a.created_at)
    || a.id.localeCompare(b.id)
}

const live = (db: Db) => db.from('products').select(COLUMNS).eq('is_active', true).gt('stock_quantity', 0)

export interface StudioSection { id: string, name: string, slug: string, href: string, parentId: string | null }
export interface StudioBrand { id: string, name: string, slug: string, logo: string | null }

/** Разделы и бренды для выбора. */
export async function readTargets(db: Db): Promise<{ sections: StudioSection[], brands: StudioBrand[] }> {
  const [sections, brands] = await Promise.all([
    db.from('categories').select('id, name, slug, href, parent_id').order('display_order').order('id'),
    db.from('brands').select('id, name, slug, logo_url').order('name').order('id'),
  ])
  if (sections.error || brands.error)
    throw sections.error ?? brands.error
  return {
    sections: sections.data.map(c => ({ id: c.id, name: c.name.trim(), slug: c.slug, href: c.href || `/catalog/${c.slug}`, parentId: c.parent_id })),
    brands: brands.data.map(b => ({ id: b.id, name: b.name.trim(), slug: b.slug, logo: b.logo_url })),
  }
}

/** Раздел вместе со всеми вложенными. */
export function sectionTree(sections: readonly StudioSection[], id: string): string[] {
  const ids = [id]
  for (let i = 0; i < ids.length; i++)
    ids.push(...sections.filter(s => s.parentId === ids[i] && !ids.includes(s.id)).map(s => s.id))
  return ids
}

/** Поиск игрушки по названию или артикулу. Кавычки — чтобы запятая в запросе не сломала фильтр. */
export async function findToys(db: Db, query: string, limit = 12): Promise<StudioToy[]> {
  const text = query.trim().replace(/[\\"%_*]/g, ' ').replace(/\s+/g, ' ')
  if (text.length < 2)
    return []
  const { data, error } = await live(db).or(`name.ilike."%${text}%",sku.ilike."%${text}%"`).limit(200)
  if (error)
    throw error
  return (data as ProductRow[]).filter(r => r.product_images.length).sort(byMerit).slice(0, limit).map(toToy)
}

export interface SubjectRequest {
  about: StudioAbout
  id?: string | null
  /** У новинки сайта: как назвать и куда ведёт. */
  name?: string
  href?: string
  /** Игрушка на картинке, если баннер не о ней самой. */
  toyId?: string | null
}

const TOYS = 36

/** Всё о предмете баннера. `null` — такого раздела, бренда или товара нет. */
export async function readSubject(db: Db, { about, id, name, href, toyId }: SubjectRequest): Promise<StudioSubject | null> {
  if (about === 'link') {
    const toys = toyId ? await toysById(db, [toyId]) : []
    // Адрес вставляют как придётся — своему сайту нужен путь
    const path = (href?.trim() ?? '').replace(/^(?:https?:\/\/)?(?:www\.)?uhti\.kz(?=\/|$)/, '')
    const page = /^https?:\/\//.test(path) ? path : `/${path.replace(/^\/+/, '')}`
    return { about, id: null, name: name?.trim() ?? '', href: page, logo: null, ...figures([]), toys: toys.map(toToy) }
  }
  if (!id)
    return null

  if (about === 'product') {
    const [row] = await toysById(db, [id])
    return row ? { about, id, name: row.name.trim(), href: `/catalog/products/${row.slug}`, logo: null, ...figures([row]), toys: [toToy(row)] } : null
  }

  const { sections, brands } = await readTargets(db)
  const section = about === 'category' ? sections.find(s => s.id === id) : null
  const brand = about === 'brand' ? brands.find(b => b.id === id) : null
  if (!section && !brand)
    return null
  // Каталог — сотни товаров; больше тысячи в одном разделе база за раз не отдаст
  const { data, error } = section
    ? await live(db).in('category_id', sectionTree(sections, id))
    : await live(db).eq('brand_id', id)
  if (error)
    throw error
  const rows = data as ProductRow[]
  return {
    about,
    id,
    name: (section ?? brand)!.name,
    href: section?.href ?? `/brand/${brand!.slug}`,
    logo: brand?.logo ?? null,
    ...figures(rows),
    toys: rows.filter(r => r.product_images.length).sort(byMerit).slice(0, TOYS).map(toToy),
  }
}

async function toysById(db: Db, ids: string[]): Promise<ProductRow[]> {
  const { data, error } = await live(db).in('id', ids)
  if (error)
    throw error
  return data as ProductRow[]
}

function figures(rows: ProductRow[]) {
  const prices = rows.map(r => Number(r.final_price ?? r.price))
  const discounts = rows.map(r => Number(r.discount_percentage ?? 0))
  const edge = (list: number[], pick: (...n: number[]) => number) => list.length ? pick(...list) : null
  return {
    count: rows.length,
    minPrice: edge(prices, Math.min),
    maxPrice: edge(prices, Math.max),
    minDiscount: edge(discounts, Math.min),
    maxDiscount: edge(discounts, Math.max),
  }
}

/** Артикул: в названии он нужен складу, а не покупателю. */
const isCode = (word: string) => /\d/.test(word) && /^[\p{L}\d/.-]{4,}$/u.test(word)
const LINK = /^(?:со?|[ивку]|на|для|из|от|по|без|за|под)$/i
/** «Детский», «интерактивная»: без него название короче, но всё ещё понятно. */
const isAdjective = (word: string) => /(?:[ыио]й|[ая]я|[ое]е|ые|[кгхшчщ]ие)$/i.test(word)
/** На таком слове название не обрывают: «Адвент-календарь с», «Пистолет мыльных». */
const hangs = (word: string) => LINK.test(word) || isAdjective(word) || /(?:[ыи]х|[ое]го)$/i.test(word)

/** Как назвать игрушку в подписи: «Радиоуправляемый робот Панда 22006A — 33 см…» → «Робот Панда». */
export function shortName(name: string, most = 20): string {
  const words = name.split(/[,(«"]|\s[-–—]\s/)[0]!.split(/\s+/).filter(word => word && !isCode(word))
  // «С уточкой» — не прилагательное
  const extra = words.map((word, i) => isAdjective(word) && !LINK.test(words[i - 1] ?? ''))
  let end = words.length
  const kept = () => words.slice(0, end).filter((_, i) => !extra[i]).join(' ')
  while (end > 1 && (kept().length > most || (end < words.length && hangs(words[end - 1]!))))
    end--
  // Осталось место — прилагательные обратно, ближние к названию первыми
  for (let i = end - 1; i >= 0; i--) {
    const was = extra[i]!
    extra[i] = false
    if (was && kept().length > most)
      extra[i] = true
  }
  const short = kept().slice(0, most)
  return short.charAt(0).toUpperCase() + short.slice(1)
}

/** Баннер, каким он ляжет в базу, — для предпросмотра и для записи. */
export function toBannerRow(subject: StudioSubject, draft: {
  place: HomeBannerPlace
  phrase: string
  label: string
  toyId: string | null
  image: string
  design: PosterDesign
}): BannerCardRow {
  const { about } = subject
  return {
    id: 'studio',
    placement: draft.place,
    display_order: 0,
    is_active: false,
    about,
    phrase: draft.phrase,
    label: draft.label.trim() || null,
    image_url: draft.image,
    design: draft.design as unknown as Json,
    cta_link: about === 'link' ? subject.href || null : null,
    category_id: about === 'category' ? subject.id : null,
    brand_id: about === 'brand' ? subject.id : null,
    product_id: draft.toyId,
    target_name: about === 'category' || about === 'brand' ? subject.name : null,
    target_href: subject.href || null,
    logo_url: subject.logo,
    product_count: subject.count,
    min_price: subject.minPrice,
    max_price: subject.maxPrice,
    min_discount: subject.minDiscount,
    max_discount: subject.maxDiscount,
    toy_on_sale: about === 'link' || !!draft.toyId,
  }
}
