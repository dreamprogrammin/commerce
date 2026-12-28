import type {
  AccessoryProduct,
  AttributeWithValue,
  Brand,
  BrandForFilter,
  Country,
  Database,
  FullProduct,
  IProductFilters,
  Material,
  ProductLine,
  ProductRow,
  ProductWithGallery,
  ProductWithImages,
  SimpleBrand,
} from '@/types'
import { toast } from 'vue-sonner'
import { PRODUCT_COLUMNS } from '@/utils/productColumns'
import { inDisplayOrder } from '@/utils/productTiles'

/**
 * Оставить base64-заглушку только у первой картинки галереи.
 *
 * В карточке сетки галерея — свайп-лента, но слайды кроме первого вообще
 * не рендерятся, пока по ним не проведут: `v-if="visitedSlideIndexes.has(index)"`
 * в ProductCard.vue. Их заглушки на первой отрисовке не нужны никому,
 * а в payload уезжают все.
 *
 * Цифры со страницы категории: 135 объектов product_images при 12 товарах
 * на экране, заглушки по 1.4 КБ медианой — 182 КБ payload на заглушках.
 *
 * Размен: если посетитель пролистает карточку, второй и последующие кадры
 * появятся без размытой подложки — просто по готовности. Эффект виден доли
 * секунды и только при свайпе.
 */
function trimGalleryBlur<T extends { blur_placeholder?: string | null }>(
  images: T[],
): T[] {
  return images.map((img, index) =>
    index === 0 ? img : { ...img, blur_placeholder: null },
  )
}

/**
 * Сколько ПЕРВЫХ товаров списка получают заглушку вообще.
 *
 * Совпадает с `EAGER_CARDS` в `components/global/ProductCard.vue`: там ровно
 * столько карточек считаются «над сгибом» и грузят картинку жадно. Ниже
 * сгиба заглушка бесполезна — к моменту, когда до карточки долистают,
 * картинка давно загружена, а `ProgressiveImage` в её отсутствие честно
 * показывает shimmer.
 *
 * Цена вопроса, замер на превью (`/catalog/boys`): 34 data:URI на 43.5 КБ
 * сырьём, это 10.4 КБ по проводу и 21% всего документа. Из них подложки
 * первых четырёх карточек — малая часть.
 *
 * Почему не перекодировать сами заглушки помельче: проверено на боевых
 * данных, предел кодировщика WebP в Chromium около 770 байт независимо от
 * размера картинки (у формата фиксированный заголовок, плюс треть сверху
 * даёт base64). При нынешней медиане 1559 байт это дало бы экономию вдвое,
 * а не вчетверо, и потребовало бы переписать 1046 строк в боевой базе.
 * Здесь выигрыш больше и без записи в прод.
 */
const BLUR_PRODUCTS_LIMIT = 4

/**
 * Описание товара в списках обрезается до короткой выжимки.
 *
 * Целиком оно не нужно ни одному потребителю `fetchProducts`: карточка сетки
 * его не рисует вовсе, бестселлеры на главной и страницы брендов тоже.
 * Единственный читатель — разметка Schema.org на странице категории, а она
 * зовёт `cleanDescription(html, 200)`: снимает теги и обрезает до 200 знаков,
 * причём только у первых десяти товаров. То есть в payload ехал полный текст
 * ради двухсот знаков.
 *
 * Замер на превью (`/catalog/boys`): 39.9 КБ payload в 69 длинных текстах при
 * 12 товарах на странице — описания приезжали и для товаров из рекомендаций.
 *
 * Здесь делается ровно то же преобразование, что и в `cleanDescription`,
 * поэтому разметка Schema.org не меняется: повторный вызов на уже очищенной
 * строке даёт тот же результат.
 *
 * Полное описание живёт на странице товара, и она берёт его своим запросом —
 * этот путь правку не затрагивает.
 */
const DESCRIPTION_SNIPPET_LIMIT = 200

function trimDescription(html: string | null | undefined): string | null {
  if (!html)
    return html ?? null
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, DESCRIPTION_SNIPPET_LIMIT)
}

/** Снять заглушки у товаров ниже сгиба целиком. */
function trimBelowFoldBlur<T extends { product_images?: { blur_placeholder?: string | null }[] }>(
  products: T[],
): T[] {
  return products.map((product, index) => {
    if (index < BLUR_PRODUCTS_LIMIT || !Array.isArray(product.product_images))
      return product
    return {
      ...product,
      product_images: product.product_images.map(img =>
        img.blur_placeholder ? { ...img, blur_placeholder: null } : img,
      ),
    }
  })
}

export const useProductsStore = defineStore('productsStore', () => {
  const supabase = useSupabaseClient<Database>()

  // ============================================
  // 🔥 STATE - КЭШИРОВАНИЕ МЕТАДАННЫХ
  // ============================================
  const brands = ref<Brand[]>([])
  const brandsByCategory = ref<Record<string, BrandForFilter[]>>({})
  const productLinesByCategory = ref<Record<string, ProductLine[]>>({})
  const attributesByCategory = ref<Record<string, AttributeWithValue[]>>({})
  const allMaterials = ref<Material[]>([])
  const allCountries = ref<Country[]>([])
  const priceRangeByCategory = ref<
    Record<string, { min_price: number, max_price: number }>
  >({})
  const pieceCountRangeByCategory = ref<
    Record<string, { min_count: number, max_count: number }>
  >({})
  const numericAttributeRangesByCategory = ref<
    Record<string, Record<number, { min: number, max: number }>>
  >({})

  // ============================================
  // 📦 МЕТОДЫ С КЭШИРОВАНИЕМ
  // ============================================

  async function fetchAllBrands() {
    if (brands.value.length > 0) {
      console.warn('✅ All brands from cache')
      return
    }
    try {
      const { data, error } = await supabase
        .from('brands')
        .select('*')
        .order('name', { ascending: true })
      if (error)
        throw error
      brands.value = data || []
    }
    catch (error: any) {
      toast.error('Ошибка при загрузке брендов', {
        description: error.message,
      })
    }
  }

  async function fetchBrandsForCategory(
    categorySlug: string,
  ): Promise<BrandForFilter[]> {
    if (!categorySlug || categorySlug === 'all')
      return []

    // Проверяем кэш
    if (brandsByCategory.value[categorySlug]) {
      console.warn('✅ Brands from cache:', categorySlug)
      return brandsByCategory.value[categorySlug]
    }

    console.warn('🌐 Fetching brands from server:', categorySlug)

    try {
      const { data, error } = await supabase.rpc(
        'get_brands_by_category_slug',
        {
          p_category_slug: categorySlug,
        },
      )
      if (error)
        throw error

      brandsByCategory.value[categorySlug] = data || []
      return data || []
    }
    catch (error: any) {
      console.error('Ошибка загрузки брендов для категории:', error)
      return []
    }
  }

  // Очистить кеш линеек продуктов
  function clearProductLinesCache(categorySlug?: string) {
    if (categorySlug) {
      delete productLinesByCategory.value[categorySlug]
      console.log('🗑️ Cleared product lines cache for:', categorySlug)
    }
    else {
      productLinesByCategory.value = {}
      console.log('🗑️ Cleared all product lines cache')
    }
  }

  async function fetchProductLinesForCategory(
    categorySlug: string,
    forceRefresh = false,
  ): Promise<ProductLine[]> {
    if (!categorySlug || categorySlug === 'all')
      return []

    // Проверяем кэш (если не форсируем обновление)
    if (!forceRefresh && productLinesByCategory.value[categorySlug]) {
      console.warn('✅ Product lines from cache:', categorySlug)
      return productLinesByCategory.value[categorySlug]
    }

    console.warn('🌐 Fetching product lines from server:', categorySlug)

    try {
      const { data, error } = await supabase.rpc(
        'get_product_lines_by_category_slug',
        {
          p_category_slug: categorySlug,
        },
      )

      if (error)
        throw error

      // Преобразуем результат RPC в ProductLine[]
      const productLines: ProductLine[] = (data || []).map((line: any) => ({
        id: line.id,
        brand_id: line.brand_id,
        name: line.name,
        slug: line.slug,
        description: line.description || null,
        logo_url: line.logo_url || null,
        seo_description: null,
        seo_keywords: null,
        created_at: '',
        updated_at: '',
      }))

      productLinesByCategory.value[categorySlug] = productLines
      return productLines
    }
    catch (error: any) {
      console.error('Ошибка загрузки линеек для категории:', error)
      return []
    }
  }

  /** Родители всех разделов — одним запросом, чтобы собрать ветку раздела. */
  let categoryParents: Map<string, string | null> | null = null

  async function branchOf(categoryId: string): Promise<Set<string> | null> {
    if (!categoryParents) {
      const { data, error } = await supabase.from('categories').select('id, parent_id')
      if (error || !data)
        return null
      categoryParents = new Map(data.map(c => [c.id, c.parent_id]))
    }
    const branch = new Set([categoryId])
    for (let grew = true; grew;) {
      grew = false
      for (const [id, parent] of categoryParents) {
        if (parent && branch.has(parent) && !branch.has(id)) {
          branch.add(id)
          grew = true
        }
      }
    }
    return branch
  }

  /** Варианты атрибутов, которые есть у активных товаров ветки раздела. `null` — узнать не вышло. */
  async function presentOptionIds(categoryId: string, attributeIds: number[]): Promise<Set<number> | null> {
    if (!attributeIds.length)
      return new Set()
    const branch = await branchOf(categoryId)
    if (!branch)
      return null
    const { data, error } = await supabase
      .from('product_attribute_values')
      .select('option_id, products!inner(category_id, is_active)')
      .in('attribute_id', attributeIds)
      .not('option_id', 'is', null)
      .eq('products.is_active', true)
    if (error || !data)
      return null
    const ids = new Set<number>()
    for (const row of data as unknown as { option_id: number, products: { category_id: string | null } | null }[]) {
      if (row.products?.category_id && branch.has(row.products.category_id))
        ids.add(row.option_id)
    }
    return ids
  }

  async function fetchAttributesForCategory(
    categorySlug: string,
  ): Promise<AttributeWithValue[]> {
    if (!categorySlug || categorySlug === 'all')
      return []

    // Проверяем кэш
    if (attributesByCategory.value[categorySlug]) {
      console.warn('✅ Attributes from cache:', categorySlug)
      return attributesByCategory.value[categorySlug]
    }

    console.warn('🌐 Fetching attributes from server:', categorySlug)

    try {
      const { data: categoryData, error: categoryError } = await supabase
        .from('categories')
        .select('id')
        .eq('slug', categorySlug)
        .maybeSingle()

      if (categoryError) {
        console.error('Error fetching category:', categoryError)
        return []
      }

      if (!categoryData) {
        console.warn(`Category not found: ${categorySlug}`)
        // Кэшируем пустой результат, чтобы не делать повторные запросы
        attributesByCategory.value[categorySlug] = []
        return []
      }

      const { data, error } = await supabase
        .from('attributes')
        .select(
          '*, attribute_options(*), category_attributes!inner(category_id)',
        )
        .eq('category_attributes.category_id', categoryData.id)
        .order('name')

      if (error)
        throw error

      /*
       * В фильтре — только варианты, которые есть у активных товаров раздела
       * (вместе с подразделами, как считает и выдача get_filtered_products).
       *
       * Раньше панель показывала все варианты атрибута подряд. Пока атрибутов
       * было два, это не мешало; с характеристиками 23 сентября 2026 цвет
       * получил 13 вариантов, и в разделе, где товары четырёх цветов, девять
       * кружков вели бы в пустую выдачу. Атрибут без единого варианта с
       * товарами прячется целиком. Числовые — как были, у них свой диапазон.
       * Не удалось узнать, что есть, — показываем всё, как раньше.
       */
      const attrs = data || []
      const present = await presentOptionIds(
        categoryData.id,
        attrs.filter(a => a.display_type !== 'numeric').map(a => a.id),
      )
      const visible = present === null
        ? attrs
        : attrs
            .map(a => a.display_type === 'numeric'
              ? a
              : { ...a, attribute_options: (a.attribute_options ?? []).filter(o => present.has(o.id)) })
            .filter(a => a.display_type === 'numeric' || a.attribute_options.length > 0)

      attributesByCategory.value[categorySlug] = visible
      return visible
    }
    catch (error: any) {
      console.error('Ошибка загрузки атрибутов для фильтров:', error)
      return []
    }
  }

  async function fetchAllMaterials(): Promise<Material[]> {
    if (allMaterials.value.length > 0) {
      console.warn('✅ Materials from cache')
      return allMaterials.value
    }

    console.warn('🌐 Fetching materials from server')

    try {
      const { data, error } = await supabase
        .from('materials')
        .select('*')
        .order('name')
      if (error)
        throw error
      allMaterials.value = data || []
      return data || []
    }
    catch (error: any) {
      toast.error('Ошибка при загрузке материалов', {
        description: error.message,
      })
      return []
    }
  }

  async function fetchAllCountries(): Promise<Country[]> {
    if (allCountries.value.length > 0) {
      console.warn('✅ Countries from cache')
      return allCountries.value
    }

    console.warn('🌐 Fetching countries from server')

    try {
      const { data, error } = await supabase
        .from('countries')
        .select('*')
        .order('name')
      if (error)
        throw error
      allCountries.value = data || []
      return data || []
    }
    catch (error: any) {
      toast.error('Ошибка при загрузке стран', { description: error.message })
      return []
    }
  }

  async function fetchPriceRangeForCategory(
    categorySlug: string,
  ): Promise<{ min_price: number, max_price: number }> {
    if (!categorySlug || categorySlug === 'all') {
      return { min_price: 0, max_price: 50000 }
    }

    // Проверяем кэш
    if (priceRangeByCategory.value[categorySlug]) {
      console.warn('✅ Price range from cache:', categorySlug)
      return priceRangeByCategory.value[categorySlug]
    }

    console.warn('🌐 Fetching price range from server:', categorySlug)

    try {
      const { data, error } = await supabase
        .rpc('get_category_price_range', { p_category_slug: categorySlug })
        .overrideTypes<{ min_price: number, max_price: number }[]>()

      if (error)
        throw error

      const range = data && data.length > 0 ? data[0] : null
      const result = {
        min_price: Number(range?.min_price || 0),
        max_price: Number(range?.max_price || 50000),
      }

      priceRangeByCategory.value[categorySlug] = result
      return result
    }
    catch (error: any) {
      console.error('Ошибка при получении диапазона цен:', error)
      toast.error('Ошибка при загрузке диапазона цен', {
        description: error.message,
      })
      return { min_price: 0, max_price: 50000 }
    }
  }

  async function fetchPieceCountRangeForCategory(
    categorySlug: string,
  ): Promise<{ min_count: number, max_count: number } | null> {
    if (!categorySlug || categorySlug === 'all') {
      return null
    }

    // Проверяем кэш
    if (pieceCountRangeByCategory.value[categorySlug]) {
      return pieceCountRangeByCategory.value[categorySlug]
    }

    try {
      const { data, error } = await supabase
        .rpc('get_category_piece_count_range', {
          p_category_slug: categorySlug,
        })
        .overrideTypes<{ min_count: number, max_count: number }[]>()

      if (error)
        throw error

      const range = data && data.length > 0 ? data[0] : null

      // Если нет товаров с piece_count в категории - возвращаем null
      if (!range || (range.min_count === null && range.max_count === null)) {
        return null
      }

      const result = {
        min_count: Number(range.min_count || 0),
        max_count: Number(range.max_count || 1000),
      }

      pieceCountRangeByCategory.value[categorySlug] = result
      return result
    }
    catch (error: any) {
      console.error('Ошибка при получении диапазона деталей:', error)
      return null
    }
  }

  async function fetchNumericAttributeRange(
    categorySlug: string,
    attributeId: number,
  ): Promise<{ min: number, max: number } | null> {
    if (!categorySlug || categorySlug === 'all') {
      return null
    }

    // Проверяем кэш
    const cached
      = numericAttributeRangesByCategory.value[categorySlug]?.[attributeId]
    if (cached) {
      console.warn(
        '✅ Numeric attribute range from cache:',
        categorySlug,
        attributeId,
      )
      return cached
    }

    console.warn(
      '🌐 Fetching numeric attribute range from server:',
      categorySlug,
      attributeId,
    )

    try {
      const { data, error } = await supabase.rpc(
        'get_numeric_attribute_range',
        {
          p_category_slug: categorySlug,
          p_attribute_id: attributeId,
        },
      )

      if (error)
        throw error

      const range = data && data.length > 0 ? data[0] : null

      // Если нет товаров с этим числовым атрибутом - возвращаем null
      if (!range || (range.min_value === null && range.max_value === null)) {
        return null
      }

      const result = {
        min: Number(range.min_value || 0),
        max: Number(range.max_value || 1000),
      }

      // Кэшируем результат
      if (!numericAttributeRangesByCategory.value[categorySlug]) {
        numericAttributeRangesByCategory.value[categorySlug] = {}
      }
      numericAttributeRangesByCategory.value[categorySlug][attributeId]
        = result

      return result
    }
    catch (error: any) {
      console.error(
        'Ошибка при получении диапазона числового атрибута:',
        error,
      )
      return null
    }
  }

  // ============================================
  // 🧹 УПРАВЛЕНИЕ КЭШЕМ
  // ============================================

  function clearCache() {
    brandsByCategory.value = {}
    productLinesByCategory.value = {}
    attributesByCategory.value = {}
    allMaterials.value = []
    allCountries.value = []
    priceRangeByCategory.value = {}
    pieceCountRangeByCategory.value = {}
    numericAttributeRangesByCategory.value = {}
    brands.value = []
    console.warn('🧹 All cache cleared')
  }

  function clearCategoryCache(categorySlug: string) {
    delete brandsByCategory.value[categorySlug]
    delete productLinesByCategory.value[categorySlug]
    delete attributesByCategory.value[categorySlug]
    delete priceRangeByCategory.value[categorySlug]
    delete pieceCountRangeByCategory.value[categorySlug]
    delete numericAttributeRangesByCategory.value[categorySlug]
    console.warn('🧹 Cache cleared for category:', categorySlug)
  }

  function invalidateProductLinesCache() {
    productLinesByCategory.value = {}
    console.warn('🧹 Product lines cache invalidated')
  }

  function invalidateBrandsCache() {
    brandsByCategory.value = {}
    brands.value = []
    console.warn('🧹 Brands cache invalidated')
  }

  function invalidateMaterialsCache() {
    allMaterials.value = []
    console.warn('🧹 Materials cache invalidated')
  }

  function invalidateCountriesCache() {
    allCountries.value = []
    console.warn('🧹 Countries cache invalidated')
  }

  // ============================================
  // 📊 МЕТОДЫ БЕЗ КЭШИРОВАНИЯ (товары)
  // ============================================

  async function fetchProducts(
    filters: IProductFilters,
    currentPage = 1,
    pageSize = 12,
  ): Promise<{ products: ProductWithGallery[], hasMore: boolean }> {
    try {
      const { data: rpcResponse, error } = await supabase.rpc(
        'get_filtered_products',
        {
          p_category_slug: filters.categorySlug,
          p_subcategory_ids: filters.subCategoryIds,
          p_brand_ids: filters.brandIds,
          p_price_min: filters.priceMin,
          p_price_max: filters.priceMax,
          p_sort_by: filters.sortBy,
          p_page_size: pageSize,
          p_page_number: currentPage,
          p_country_ids: filters.countryIds,
          p_material_ids: filters.materialIds,
          p_attributes: filters.attributes,
          p_product_line_ids: filters.productLineIds,
          p_piece_count_min: filters.pieceCountMin,
          p_piece_count_max: filters.pieceCountMax,
        },
      )

      if (error)
        throw error

      const newProducts = (rpcResponse || []).map((p) => {
        return {
          ...p,
          description: trimDescription(p.description),
          product_images: Array.isArray(p.product_images)
            ? trimGalleryBlur(p.product_images)
            : [],
          brands: p.brand_name
            ? ({
                id: p.brand_id,
                name: p.brand_name,
                slug: p.brand_slug,
              } as SimpleBrand)
            : null,
        }
      }) as unknown as ProductWithGallery[]

      // Заглушки оставляем только карточкам над сгибом — см. BLUR_PRODUCTS_LIMIT.
      const trimmed = trimBelowFoldBlur(newProducts)

      const hasMore = trimmed.length === pageSize
      return { products: trimmed, hasMore }
    }
    catch (error: any) {
      // На сервере — наверх: пустая сетка с 200 легла бы в кеш ISR на весь
      // срок (utils/ssrDbError.ts). Вызывающий превращает ошибку в 503.
      if (import.meta.server)
        throw error
      toast.error('Ошибка при загрузке товаров', {
        description: error.message,
      })
      return { products: [], hasMore: false }
    }
  }

  async function fetchProductBySlug(slug: string): Promise<FullProduct | null> {
    const { data, error } = await supabase
      .from('products')
      .select(
        `
        ${PRODUCT_COLUMNS},
        categories(name, slug, href),
        product_images(*),
        brands(*),
        product_lines(*),
        countries(*),
        materials(*),
        product_attribute_values(*, attributes(*, attribute_options(*), category_attributes(category_id)))
      `,
      )
      .eq('slug', slug)
      .eq('is_active', true)
      .order('display_order', {
        referencedTable: 'product_images',
        ascending: true,
      })
      .single()

    // Товар не найден — возвращаем null (вызывающий код покажет 404)
    if (error && error.code === 'PGRST116')
      return null

    // Ошибка сети/Supabase — пробрасываем наверх (НЕ глотаем)
    if (error)
      throw error

    return data as unknown as FullProduct | null
  }

  async function fetchProductsByIds(
    ids: string[],
  ): Promise<ProductWithImages[]> {
    if (!ids || ids.length === 0)
      return []
    try {
      const { data, error } = await supabase
        .from('products')
        .select(
          `${PRODUCT_COLUMNS}, product_images(*), categories(name, slug), brands(id, name, slug, logo_url)`,
        )
        .in('id', ids)
        .eq('is_active', true)
        .order('display_order', {
          referencedTable: 'product_images',
          ascending: true,
        })

      if (error)
        throw error
      return (data ?? []) as unknown as ProductWithImages[]
    }
    catch (error: any) {
      toast.error('Ошибка загрузки связанных товаров', {
        description: error.message,
      })
      return []
    }
  }

  async function fetchFeaturedProducts(
    limit: number = 5,
  ): Promise<FullProduct[]> {
    try {
      const { data, error } = await supabase
        .from('products')
        .select(`${PRODUCT_COLUMNS}, categories(name, slug), product_images(*)`)
        .eq('is_active', true)
        .eq('is_featured', true) // 🎯 Только избранные
        .order('featured_order', { ascending: true }) // 🎯 По порядку
        .order('display_order', {
          referencedTable: 'product_images',
          ascending: true,
        })
        .limit(limit)

      if (error)
        throw error

      // 🔄 Fallback: если избранных нет - берём по бонусам
      if (!data || data.length === 0) {
        const { data: fallbackData, error: fallbackError } = await supabase
          .from('products')
          .select(`${PRODUCT_COLUMNS}, categories(name, slug), product_images(*)`)
          .eq('is_active', true)
          .order('bonus_points_award', { ascending: false })
          .order('display_order', {
            referencedTable: 'product_images',
            ascending: true,
          })
          .limit(limit)

        if (fallbackError)
          throw fallbackError
        return (fallbackData as unknown as FullProduct[]) || []
      }

      return (data as unknown as FullProduct[]) || []
    }
    catch (error: any) {
      toast.error('Ошибка при загрузке товаров дня', {
        description: error.message,
      })
      return []
    }
  }

  async function fetchNewestProducts(
    limit: number = 10,
  ): Promise<ProductWithGallery[]> {
    const { products } = await fetchProducts(
      {
        categorySlug: 'all',
        sortBy: 'newest',
      },
      1,
      limit,
    )
    return products
  }

  async function fetchPopularProducts(
    limit: number = 10,
  ): Promise<ProductWithGallery[]> {
    const { products } = await fetchProducts(
      {
        categorySlug: 'all',
        sortBy: 'popularity',
      },
      1,
      limit,
    )
    return products
  }

  async function fetchSimilarProducts(
    categoryId: string | null,
    excludeIds: string[],
    limit?: number,
  ): Promise<AccessoryProduct[]> {
    if (!categoryId || !Array.isArray(excludeIds) || excludeIds.length === 0) {
      return []
    }

    try {
      /*
       * Только то, что рисует плитка (9 октября 2026). Было `*` — все 62
       * столбца товара с описаниями и SEO-текстами — и все картинки с
       * размытыми превью (~1,8 КБ каждое) по ВСЕМУ разделу: у LEGO 115 КБ
       * сжатых данных на один показ карточки, а страница берёт 12 товаров.
       * Адреса картинок нужны все (плитка листает галерею), превью — только
       * у первой (`cover`): остальные слайды грузятся при пролистывании.
       */
      const { data, error } = await supabase
        .from('products')
        .select('id, name, slug, price, final_price, discount_percentage, stock_quantity, bonus_points_award, is_new, avg_rating, review_count, brand_id, category_id, product_images(id, image_url, display_order), cover:product_images(blur_placeholder)')
        .eq('category_id', categoryId)
        .eq('is_active', true)
        .not('id', 'in', `(${excludeIds.join(',')})`)
        .order('display_order', { referencedTable: 'cover', ascending: true })
        .limit(1, { referencedTable: 'cover' })
        .limit(limit && limit > 0 ? limit : 12)
      if (error)
        throw error

      return (data ?? []).map(({ cover, product_images, ...product }) => ({
        ...product,
        product_images: inDisplayOrder(product_images).map((image, index) => ({
          ...image,
          blur_placeholder: index === 0 ? (cover?.[0]?.blur_placeholder ?? null) : null,
        })),
      })) as unknown as AccessoryProduct[]
    }
    catch (error: any) {
      toast.error('Ошибка при загрузке похожих товаров', {
        description: error.message,
      })
      return []
    }
  }

  async function getProductById(productId: string): Promise<ProductRow | null> {
    try {
      const { data, error } = await supabase
        .from('products')
        .select(PRODUCT_COLUMNS)
        .eq('id', productId)
        .single()
      if (error)
        throw error
      return data as unknown as ProductRow
    }
    catch (error) {
      console.error('Ошибка загрузки продукта по ID', error)
      return null
    }
  }

  /**
   * Поиск товаров по имени и описанию
   * @param query - поисковый запрос
   * @param page - номер страницы
   * @param pageSize - количество товаров на странице
   * @returns объект с товарами и флагом hasMore
   */
  async function searchProductsByQuery(
    query: string,
    page: number = 1,
    pageSize: number = 24,
  ): Promise<{
    products: ProductWithGallery[]
    hasMore: boolean
    total: number
  }> {
    if (!query.trim()) {
      return { products: [], hasMore: false, total: 0 }
    }

    try {
      const offset = (page - 1) * pageSize

      // Сначала получаем общее количество
      const { count, error: countError } = await supabase
        .from('products')
        .select('id', { count: 'exact', head: true })
        .eq('is_active', true)
        .or(`name.ilike.%${query}%,description.ilike.%${query}%`)

      if (countError)
        throw countError

      // Затем получаем товары для текущей страницы
      const { data, error } = await supabase
        .from('products')
        .select(
          `
        ${PRODUCT_COLUMNS},
        product_images(id, image_url, blur_placeholder, display_order, alt_text),
        brands(id, name, slug),
        categories(name, slug)
      `,
        )
        .eq('is_active', true)
        .or(`name.ilike.%${query}%,description.ilike.%${query}%`)
        .order('sales_count', { ascending: false })
        .order('created_at', { ascending: false })
        .range(offset, offset + pageSize - 1)

      if (error)
        throw error

      const products = ((data ?? []) as unknown as ProductWithGallery[]).map(product => ({
        ...product,
        product_images: Array.isArray(product.product_images)
          ? product.product_images.sort(
              (a, b) => a.display_order - b.display_order,
            )
          : [],
      }))

      const total = count || 0
      const hasMore = offset + pageSize < total

      return { products, hasMore, total }
    }
    catch (error: any) {
      console.error('Ошибка поиска товаров:', error)
      toast.error('Ошибка при поиске товаров', { description: error.message })
      return { products: [], hasMore: false, total: 0 }
    }
  }

  /**
   * Получение популярных поисковых запросов
   * (можно реализовать через таблицу search_analytics или возвращать статичные)
   */
  function getPopularSearchQueries(): string[] {
    return [
      'LEGO',
      'мягкие игрушки',
      'конструктор',
      'кукла',
      'машинка',
      'пазлы',
      'настольные игры',
    ]
  }

  /**
   * Автодополнение для поиска (suggestions)
   * Возвращает товары и бренды, подходящие под запрос
   */
  async function getSearchSuggestions(query: string, limit: number = 5) {
    if (!query.trim() || query.length < 2) {
      return { products: [], brands: [] }
    }

    try {
      // Поиск товаров
      const { data: products, error: productsError } = await supabase
        .from('products')
        .select('id, name, slug, price')
        .eq('is_active', true)
        .ilike('name', `%${query}%`)
        .order('sales_count', { ascending: false })
        .limit(limit)

      if (productsError)
        throw productsError

      // Поиск брендов
      const { data: brands, error: brandsError } = await supabase
        .from('brands')
        .select('id, name, slug')
        .ilike('name', `%${query}%`)
        .limit(3)

      if (brandsError)
        throw brandsError

      return {
        products: products || [],
        brands: brands || [],
      }
    }
    catch (error: any) {
      console.error('Ошибка получения подсказок:', error)
      return { products: [], brands: [] }
    }
  }

  // ============================================
  // 📤 RETURN
  // ============================================

  return {
    // State
    brands,
    brandsByCategory,
    productLinesByCategory,
    attributesByCategory,
    allMaterials,
    allCountries,
    priceRangeByCategory,
    pieceCountRangeByCategory,
    numericAttributeRangesByCategory,

    // Методы
    fetchAllBrands,
    fetchProducts,
    fetchProductBySlug,
    fetchFeaturedProducts,
    fetchNewestProducts,
    fetchPopularProducts,
    fetchSimilarProducts,
    fetchProductsByIds,
    fetchBrandsForCategory,
    fetchProductLinesForCategory,
    clearProductLinesCache,
    fetchAttributesForCategory,
    getProductById,
    fetchPriceRangeForCategory,
    fetchPieceCountRangeForCategory,
    fetchNumericAttributeRange,
    fetchAllMaterials,
    fetchAllCountries,
    searchProductsByQuery,
    getPopularSearchQueries,
    getSearchSuggestions,

    // Управление кэшем
    clearCache,
    clearCategoryCache,
    invalidateBrandsCache,
    invalidateProductLinesCache,
    invalidateMaterialsCache,
    invalidateCountriesCache,
  }
})
