import type { VariantProduct, VariantRow } from '@/utils/offerVariants'
import { variantProductName, variantProducts } from '@/utils/offerVariants'

/*
 * Варианты товара в одной форме (14.12.2026). Владелец: «нужно добавить товар,
 * а затем обратно войти в этот товар и добавить вариант. А я хочу, чтобы в
 * одной форме это было: сверху над картинками миниатюры, в которые я добавляю
 * картинку, и она будет говорить о том, что это другой вариант».
 *
 * Вариант — по-прежнему отдельный товар с общим model_group_id: сайт уже
 * показывает миниатюры вариантов по главному фото каждого, у цвета своя
 * страница и свой остаток. Меняется только форма — база та же.
 *
 * Цена общая (владелец: «цена общая»): своей у варианта нет.
 */

/** Новый вариант в ленте формы — ещё не заведён */
export interface VariantDraft<I = unknown> {
  /** Ключ плитки: не меняется, пока правят цвет */
  key: number
  /** «Синий» — цвет или вид, допишется к названию */
  color: string
  /** Остаток или сколько заказать поставщику */
  quantity: number | ''
  /** Свои фото варианта; первое — главное, его миниатюру и покажет сайт */
  images: I[]
}

/** Заведённый вариант той же группы — плитка-ссылка */
export interface VariantMember {
  id: string
  name: string
  colorName: string | null
  stock: number
  /** Путь главного фото в бакете товаров */
  imageUrl: string | null
  blur: string | null
  isActive: boolean
}

let lastKey = 0

const sameColor = (s: string) => s.trim().toLowerCase().replace(/ё/g, 'е')

export function emptyVariantDraft<I>(quantity: number | '' = ''): VariantDraft<I> {
  return { key: ++lastKey, color: '', quantity, images: [] }
}

/** Варианты, прочитанные ИИ из поста, — плитками: фото у них общие с формой, своих нет */
export function variantDraftsFrom<I>(colors: readonly string[], quantity: number | ''): VariantDraft<I>[] {
  return colors.map(color => ({ key: ++lastKey, color, quantity, images: [] }))
}

/**
 * Общее название группы: у заведённого варианта цвет дописан в конец —
 * «Ручка 3D, красный» → «Ручка 3D». Цвета нет или он не в конце — название как есть.
 */
export function variantBaseName(name: string, colorName: string | null | undefined): string {
  const n = name.trim()
  const c = colorName?.trim()
  if (!c)
    return n
  const tail = `, ${c}`.toLowerCase().replace(/ё/g, 'е')
  const low = n.toLowerCase().replace(/ё/g, 'е')
  return low.endsWith(tail) && n.length > tail.length ? n.slice(0, n.length - tail.length).trim() : n
}

/**
 * Что заводить по «Создать» на новом товаре: сам товар — первый вариант
 * (цвет из ленты), за ним новые плитки. Проверки — как у вариантов из поста
 * (utils/offerVariants.ts): повтор цвета, совпавший адрес, нет количества —
 * не заводится ни один.
 */
export function newGroupPlan(
  base: { name: string, sku: string | null },
  current: { color: string, quantity: number | '' },
  drafts: readonly VariantDraft[],
): { products: VariantProduct[], problems: string[] } {
  const rows: VariantRow[] = [
    { key: -1, name: current.color, quantity: current.quantity },
    ...drafts.map(d => ({ key: d.key, name: d.color, quantity: d.quantity })),
  ]
  const problems: string[] = []
  if (!current.color.trim())
    problems.push('Впишите цвет этого товара — первой плитки в «Вариантах»')
  const empty = drafts.filter(d => !d.color.trim()).length
  if (empty)
    problems.push(empty === 1 ? 'У нового варианта не вписан цвет' : `У ${empty} новых вариантов не вписан цвет`)
  const plan = variantProducts(base, rows)
  return { products: plan.products, problems: [...problems, ...plan.problems.filter(p => !p.startsWith('Вариантов меньше двух'))] }
}

/**
 * Новые варианты к заведённому товару (правка): название — общее название
 * группы и цвет; цвет не должен повторять ни один заведённый.
 */
export function addToGroupPlan(
  current: { name: string, sku: string | null, colorName: string | null },
  members: readonly Pick<VariantMember, 'colorName'>[],
  drafts: readonly VariantDraft[],
): { products: VariantProduct[], problems: string[] } {
  const base = { name: variantBaseName(current.name, current.colorName), sku: current.sku }
  const problems: string[] = []
  if (drafts.some(d => !d.color.trim()))
    problems.push('У нового варианта не вписан цвет')
  const taken = new Set([current.colorName, ...members.map(m => m.colorName)].filter((c): c is string => !!c).map(sameColor))
  for (const d of drafts) {
    if (d.color.trim() && taken.has(sameColor(d.color)))
      problems.push(`Вариант «${d.color.trim()}» уже есть в группе`)
  }
  // Проверки повтора и количества — те же; «меньше двух» здесь не про то: группа уже есть
  const rows: VariantRow[] = drafts.map(d => ({ key: d.key, name: d.color, quantity: d.quantity }))
  const plan = variantProducts(base, rows)
  return { products: plan.products, problems: [...problems, ...plan.problems.filter(p => !p.startsWith('Вариантов меньше двух'))] }
}

/** Название заведённого товара с цветом — тем же правилом, что у новых */
export function nameWithColor(base: string, color: string): string {
  return variantProductName(base, color)
}

/**
 * Общие поля группы: правка с галочкой «Применить ко всем вариантам»
 * переносит их на остальные варианты. Своё у варианта — название, адрес,
 * артикул, штрихкод, цвет, остаток, фото, «Активен» и витрина.
 */
export const GROUP_SHARED_FIELDS = [
  'description',
  'price',
  'discount_percentage',
  'cost_price',
  'category_id',
  'brand_id',
  'origin_country_id',
  'material_id',
  'bonus_points_award',
  'min_age_years',
  'max_age_years',
  'min_age_months',
  'max_age_months',
  'gender',
  'accessory_ids',
  'is_accessory',
  'product_line_id',
  'supplier_id',
  'seo_title',
  'seo_description',
  'meta_description',
  'seo_h1',
] as const

export function groupSharedFields(data: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const key of GROUP_SHARED_FIELDS) {
    if (key in data)
      out[key] = data[key]
  }
  return out
}

/**
 * «Убрать из группы»: после ухода варианта в группе остался один товар —
 * группа ему больше не нужна, её тоже снимаем.
 */
export function ungroupIds(memberIds: readonly string[], removedId: string): string[] {
  const left = memberIds.filter(id => id !== removedId)
  return left.length === 1 ? [removedId, left[0]!] : [removedId]
}
