/**
 * «Все товары раздела» — список обычных ссылок под сеткой (CategoryProductList).
 *
 * Зачем (26 декабря 2026). Сетка раздела показывает 12 товаров, остальные — по
 * кнопке «Показать ещё». Google кнопки не нажимает, он ходит по `<a href>`: у
 * «Мальчикам» робот видел 12 товаров из 53, у «Девочкам» — 13 из 39, а на
 * четыре товара не вела ни одна ссылка сайта, только карта сайта.
 *
 * Страницы `?page=2` не помогли бы: раздел отдаётся через ISR без query, и
 * сервер ответил бы на неё той же первой дюжиной.
 */
import { offerPrice } from './offerSchema'

export interface SectionProductRow {
  name: string
  slug: string
  price: number | string | null
  final_price?: number | null
}

export interface SectionProductLink {
  name: string
  slug: string
  /** Цена со скидкой — как на карточке. */
  price: number
}

/**
 * Порядок не меняется: по имени сортирует база, и он приезжает в payload
 * готовым. Своя сортировка по-русски могла бы разойтись на сервере и в браузере.
 */
export function sectionProductLinks(
  rows: SectionProductRow[] | null | undefined,
  /** Сколько товаров сетка показывает сама. Не больше — список не нужен. */
  shownInGrid: number,
): SectionProductLink[] {
  if (!rows || rows.length <= shownInGrid)
    return []
  return rows.map(row => ({ name: row.name.trim(), slug: row.slug, price: offerPrice(row) }))
}
