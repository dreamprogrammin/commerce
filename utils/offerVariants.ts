import { extractSpecs } from '@/utils/productSpecs'
import { slugify } from '@/utils/slugify'

/*
 * Варианты одного товара из поста поставщика (1 декабря 2026). Владелец:
 * «поставщики не упариваются с вариантами — выкладывают один пост, и в нём
 * может быть несколько вариантов или цветов». ИИ выписывает варианты с фото
 * (supplierVisionCore.ts, поле variants), а «На сайт» заводит по товару на
 * вариант в одной группе вариаций (model_group_id): описание, раздел, бренд
 * и цена — общие, вариант — в названии, в артикуле и в color_name. Каждый
 * ложится в заказ поставщику своим количеством и до приёмки скрыт.
 */

export interface VariantRow {
  /** Ключ строки списка: не меняется, пока правят название */
  key: number
  name: string
  quantity: number | ''
}

export interface VariantProduct {
  variant: string
  name: string
  slug: string
  sku: string | null
  /** «Красный» — в color_name */
  colorName: string
  /** Значение «Цвета» сайта, если вариант — цвет; «тигр» — null */
  color: string | null
  quantity: number
}

export const VARIANT_QTY_MAX = 9999

let lastKey = 0

/** Строки списка из прочитанного ИИ — у каждой своё количество в заказ */
export function variantRows(variants: readonly string[], quantity: number | ''): VariantRow[] {
  return variants.map(name => ({ key: ++lastKey, name, quantity }))
}

export function emptyVariantRow(quantity: number | '' = ''): VariantRow {
  return { key: ++lastKey, name: '', quantity }
}

/** «Мусоровоз City Series» + «красный» → «Мусоровоз City Series, красный» */
export function variantProductName(base: string, variant: string): string {
  const head = base.trim().replace(/[\s,.;:—–-]+$/u, '')
  return head ? `${head}, ${variant.trim()}` : variant.trim()
}

/**
 * Артикул уникален у каждого товара (products_sku_key): к общему через дефис
 * — вариант, «RJ2819-красный». Артикула нет — нет и у вариантов.
 */
export function variantSku(article: string | null | undefined, variant: string): string | null {
  const head = article?.trim()
  return head ? `${head}-${variant.trim().replace(/\s+/g, '-')}` : null
}

const sameKey = (s: string) => s.trim().toLowerCase().replace(/ё/g, 'е')

/** Количество строки в заказ: целое от 1; иначе null */
export function variantQuantity(row: Pick<VariantRow, 'quantity'>): number | null {
  const n = Number(row.quantity)
  return row.quantity !== '' && Number.isInteger(n) && n >= 1 && n <= VARIANT_QTY_MAX ? n : null
}

/** Заполненные строки — пустые (стёртое название) не в счёт */
export function filledVariantRows(rows: readonly VariantRow[]): VariantRow[] {
  return rows.filter(r => r.name.trim())
}

/** Всего штук в заказ — для подсказки под списком */
export function variantTotal(rows: readonly VariantRow[]): number {
  return filledVariantRows(rows).reduce((sum, r) => sum + (variantQuantity(r) ?? 0), 0)
}

/**
 * Что заводить: по товару на вариант. Повтор варианта, совпавший адрес или
 * нет количества — ошибка, и тогда не заводится ни один: на полпути
 * остановленный список оставил бы половину группы.
 */
export function variantProducts(base: { name: string, sku: string | null }, rows: readonly VariantRow[]): { products: VariantProduct[], problems: string[] } {
  const filled = filledVariantRows(rows)
  const problems: string[] = []
  if (filled.length < 2)
    problems.push('Вариантов меньше двух — снимите «Завести вариантами», и заведётся один товар')
  const seen = new Set<string>()
  const slugs = new Set<string>()
  const products: VariantProduct[] = []
  for (const row of filled) {
    const variant = row.name.trim().replace(/\s+/g, ' ')
    const key = sameKey(variant)
    if (seen.has(key)) {
      problems.push(`Вариант «${variant}» указан дважды`)
      continue
    }
    seen.add(key)
    const name = variantProductName(base.name, variant)
    const slug = slugify(name)
    if (slugs.has(slug))
      problems.push(`У варианта «${variant}» получился тот же адрес, что у другого: ${slug}`)
    slugs.add(slug)
    const quantity = variantQuantity(row)
    if (quantity == null)
      problems.push(`Сколько заказать «${variant}»? Впишите от 1 до ${VARIANT_QTY_MAX} шт.`)
    products.push({
      variant,
      name,
      slug,
      sku: variantSku(base.sku, variant),
      colorName: variant.charAt(0).toUpperCase() + variant.slice(1),
      color: extractSpecs(variant).color ?? null,
      quantity: quantity ?? 0,
    })
  }
  return { products, problems }
}

interface ColorAttribute {
  id: number
  attribute_options?: readonly { id: number, value: string }[] | null
}

/**
 * Характеристики варианта: общие из формы, а «Цвет» — свой. Цвет из формы
 * снят — он угадан по общему названию и у других вариантов был бы неверен.
 * Вариант не цвет или такого цвета нет в списке сайта — «Цвета» нет.
 */
export function variantAttributeValues<T extends { attribute_id: number }>(
  values: readonly T[],
  colorAttribute: ColorAttribute | null,
  color: string | null,
): (T | { attribute_id: number, option_id: number })[] {
  if (!colorAttribute)
    return [...values]
  const rest = values.filter(v => v.attribute_id !== colorAttribute.id)
  // «ё» и «е» — одна буква: цвет по названию всегда с «ё», а в списке сайта бывает и «Желтый» (12.12.2026)
  const option = color ? colorAttribute.attribute_options?.find(o => sameKey(o.value) === sameKey(color)) : null
  return option ? [...rest, { attribute_id: colorAttribute.id, option_id: option.id }] : rest
}
