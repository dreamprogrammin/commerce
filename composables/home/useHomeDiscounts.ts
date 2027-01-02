import type { Database } from '@/types'
import type { MosaicProduct, MosaicSeason } from '@/utils/discountMosaic'
import { MOSAIC_POOL_SIZE, mosaicSequence, pickMosaic, seasonOf } from '@/utils/discountMosaic'

/** Только то, что рисует плитка: payload главной пишется в кеш ISR. */
export interface MosaicTileData {
  slug: string
  name: string
  price: number
  final_price: number | null
  discount_percentage: number
  bonus_points_award: number
  image_url: string | null
  big: boolean
}

export interface HomeDiscounts {
  season: MosaicSeason
  tiles: MosaicTileData[]
}

/**
 * Скидки для главной. Запрос прежний, переехал из `DiscountMosaic.vue`: от него
 * зависит не только красный блок. Скидок нет — блока нет, и «Товар дня» встаёт
 * первым в «Хитах продаж», а решать это надо до отрисовки обоих.
 */
export function useHomeDiscounts() {
  const supabase = useSupabaseClient<Database>()

  /*
   * На сервере и без `lazy` — по той же причине, что у «Популярных брендов» и
   * «Товара дня»: с `lazy` разметка уехала бы пустой, а payload досериализовался
   * бы уже с данными (расхождение гидратации). Сезон считается здесь же и едет
   * в payload: страница живёт в кеше, и дата браузера на стыке сезонов дала бы
   * другой заголовок, чем в разметке.
   */
  return useAsyncData<HomeDiscounts | null>(
    'home-discount-mosaic',
    async () => {
      const { data, error } = await supabase
        .from('products')
        .select('id, slug, name, price, final_price, discount_percentage, bonus_points_award, brand_id, product_images(image_url, display_order)')
        .eq('is_active', true)
        .gt('stock_quantity', 0)
        .gt('discount_percentage', 0)
        // Порядок обязан быть полным: при равных значениях без `id` база вправе
        // отдать строки в любом порядке, HTML менялся бы от пересборки к
        // пересборке, и каждая такая пересборка — платная запись ISR.
        .order('discount_percentage', { ascending: false })
        .order('price', { ascending: false })
        .order('id', { ascending: true })
        .order('display_order', { referencedTable: 'product_images', ascending: true })
        .order('image_url', { referencedTable: 'product_images', ascending: true })
        .limit(1, { referencedTable: 'product_images' })
        .limit(MOSAIC_POOL_SIZE)

      if (error) {
        console.error('❌ Не удалось загрузить скидки для главной:', error)
        return null
      }

      const pool: MosaicProduct[] = (data ?? []).map(row => ({
        id: row.id,
        slug: row.slug,
        name: row.name,
        price: Number(row.price),
        final_price: row.final_price == null ? null : Number(row.final_price),
        discount_percentage: Number(row.discount_percentage),
        bonus_points_award: row.bonus_points_award ?? 0,
        brand_id: row.brand_id,
        image_url: row.product_images?.[0]?.image_url ?? null,
      }))

      const { big, small } = pickMosaic(pool)
      const tiles = mosaicSequence(big, small).map(t => ({
        slug: t.slug,
        name: t.name,
        price: t.price,
        final_price: t.final_price,
        discount_percentage: t.discount_percentage,
        bonus_points_award: t.bonus_points_award,
        image_url: t.image_url,
        big: t.big,
      }))

      return tiles.length ? { season: seasonOf(new Date()), tiles } : null
    },
    { default: () => null },
  )
}
