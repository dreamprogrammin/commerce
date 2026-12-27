/**
 * Выборка товаров для сетки плиток на страницах-подборках (`/catalog/promotions`,
 * `/catalog/new`).
 *
 * Было `select('*')` и все картинки с размытыми превью. На акциях это 703 КБ
 * `_payload.json` (замер 13 октября 2026): 277 data:URI на 438 КБ — превью
 * КАЖДОГО кадра галереи у всех 50 товаров — плюс все столбцы товара с
 * описаниями. Payload и HTML этой страницы пишутся в кеш ISR при каждой
 * пересборке, и Vercel считает записи по 8 КБ.
 *
 * Здесь — только то, что рисует `ProductCard`. Корзине этого хватает: при
 * добавлении она сама забирает товар целиком по id (`cartStore.addItem`).
 * Адреса картинок нужны все (плитка листает галерею), превью — только у
 * первого кадра (`cover`), и только у первых карточек — правило то же, что у
 * каталога (`BLUR_PRODUCTS_LIMIT` в productsStore, `EAGER_CARDS` в
 * ProductCard).
 */
export const PRODUCT_TILE_SELECT
  = 'id, name, slug, price, final_price, discount_percentage, stock_quantity, bonus_points_award, is_new, avg_rating, review_count, brand_id, category_id, product_images(id, image_url, display_order), cover:product_images(blur_placeholder)'

/** То же без размытого превью — для сеток, до которых надо доскроллить. */
export const PRODUCT_TILE_SELECT_BELOW_FOLD
  = 'id, name, slug, price, final_price, discount_percentage, stock_quantity, bonus_points_award, is_new, avg_rating, review_count, brand_id, category_id, product_images(id, image_url, display_order)'

/** Сколько первых карточек получают превью — совпадает с `EAGER_CARDS`. */
export const TILE_BLUR_LIMIT = 4

/**
 * Фото — в порядке `display_order`: первым то, что выбрано главным в админке.
 *
 * Порядок наводится здесь, а не в запросе. Когда рядом с `product_images`
 * стоит `cover:product_images(...)` — второе вложение той же таблицы, —
 * PostgREST соблюдает `order` только у `cover`, а галерею отдаёт как лежит. На
 * бою 27 декабря 2026 из-за этого у 22 из 46 проверенных карточек «Акций»
 * первым стояло не то фото, то же — в «Похожих товарах».
 */
export function inDisplayOrder<T extends { display_order?: number | null }>(images: readonly T[] | null | undefined): T[] {
  return [...(images ?? [])].sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0))
}

interface TileRow {
  product_images?: { display_order?: number | null }[] | null
  cover?: { blur_placeholder: string | null }[] | null
}

/**
 * Превью первого кадра — первым `TILE_BLUR_LIMIT` товарам, остальным null.
 * Запрос должен сортировать `cover` по `display_order` и ограничить одной
 * строкой; порядок самих фото наводит `inDisplayOrder`.
 */
export function toProductTiles<T extends TileRow>(rows: T[]) {
  return rows.map(({ cover, product_images, ...product }, position) => ({
    ...product,
    product_images: inDisplayOrder(product_images).map((image, index) => ({
      ...image,
      blur_placeholder: index === 0 && position < TILE_BLUR_LIMIT
        ? (cover?.[0]?.blur_placeholder ?? null)
        : null,
    })),
  }))
}
