import type { ProductWithGallery } from '@/types'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref, shallowRef } from 'vue'
import { useProductsStore } from '@/stores/publicStore/productsStore'

// Автоимпорт Nuxt, которого нет в tests/setup.ts
Object.assign(globalThis, { shallowRef })

const { useBrandPageFilters } = await import('@/composables/useBrandPageFilters')

/** Товар: старая (зачёркнутая) цена и цена со скидкой — то, что платит покупатель. */
function product(id: string, price: number, finalPrice: number | null): ProductWithGallery {
  return { id, name: id, price, final_price: finalPrice } as unknown as ProductWithGallery
}

function setup(products: ProductWithGallery[]) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const fetchProducts = vi.fn().mockResolvedValue({ products: [], hasMore: false })
  useProductsStore().fetchProducts = fetchProducts as any

  let state!: ReturnType<typeof useBrandPageFilters>
  const wrapper = mount(defineComponent({
    setup() {
      state = useBrandPageFilters({ brandId: ref('brand-1'), context: 'brand', ssrProducts: products })
      return () => h('div')
    },
  }), {
    global: { plugins: [pinia, [VueQueryPlugin, { queryClient: new QueryClient() }]] },
  })
  return { state, fetchProducts, wrapper }
}

describe('useBrandPageFilters — границы ползунка цены', () => {
  beforeEach(() => vi.clearAllMocks())

  /*
   * Huanger на бою, 26.12.2026: самый дешёвый товар стоит 3 990 ₸ (до скидки
   * 4 400), самый дорогой — 15 890 (до скидки 17 700). Ползунок шёл от 4 400
   * до 17 700: «до 4 000 ₸» выбрать было нельзя, хотя товар за 3 990 есть.
   */
  it('считаются по цене со скидкой, а не по зачёркнутой', () => {
    const { state } = setup([product('a', 4400, 3990), product('b', 17700, 15890)])

    expect(state.priceRange.value).toEqual({ min: 3900, max: 15900 })
    expect(state.priceFilter.value).toEqual([3900, 15900])
    expect(state.localPrice.value).toEqual([3900, 15900])
  })

  it('без скидки берётся обычная цена', () => {
    const { state } = setup([product('a', 2490, null), product('b', 9900, 7490)])

    expect(state.priceRange.value).toEqual({ min: 2400, max: 7500 })
  })

  it('нетронутый ползунок фильтром не считается и лишнего запроса не шлёт', async () => {
    const { state, fetchProducts } = setup([product('a', 4400, 3990), product('b', 17700, 15890)])
    await flushPromises()

    expect(state.activeFiltersCount.value).toBe(0)
    expect(fetchProducts).not.toHaveBeenCalled()
  })
})

/*
 * Товары первой отрисовки приходят с сервера и кладутся в запрос начальными
 * данными. Они обязаны относиться только к нетронутым фильтрам: до 26 декабря
 * 2026 подставлялись под любой набор, запрос не уходил, и фильтр с сортировкой
 * ничего не меняли, пока страницу открывали по прямой ссылке или из поиска.
 */
describe('useBrandPageFilters — фильтры отбирают товары и после первой отрисовки с сервера', () => {
  const cheap = product('cheap', 4400, 3990)
  const dear = product('dear', 17700, 15890)

  it('ползунок: «до 4 000 ₸» уходит в запрос и меняет список', async () => {
    const { state, fetchProducts } = setup([cheap, dear])
    fetchProducts.mockResolvedValue({ products: [cheap], hasMore: false })
    expect(state.products.value).toHaveLength(2)

    state.commitPrice([state.priceRange.value.min, 4000])
    await flushPromises()

    expect(state.activeFiltersCount.value).toBe(1)
    expect(fetchProducts).toHaveBeenCalledTimes(1)
    const [filters] = fetchProducts.mock.calls[0]!
    expect(filters.priceMax).toBe(4000)
    expect(filters.priceMin).toBeUndefined()
    expect(state.products.value.map(p => p.id)).toEqual(['cheap'])
  })

  it('материал, страна и сортировка — тоже', async () => {
    const { state, fetchProducts } = setup([cheap, dear])
    fetchProducts.mockResolvedValue({ products: [dear], hasMore: false })

    state.toggleMaterial('7')
    await flushPromises()
    state.toggleCountry('3')
    await flushPromises()
    state.sortBy.value = 'price_desc'
    await flushPromises()

    expect(fetchProducts.mock.calls.map(([f]) => [f.materialIds, f.countryIds, f.sortBy])).toEqual([
      [['7'], undefined, 'newest'],
      [['7'], ['3'], 'newest'],
      [['7'], ['3'], 'price_desc'],
    ])
    expect(state.products.value.map(p => p.id)).toEqual(['dear'])
  })

  it('сброс возвращает товары с сервера без нового запроса', async () => {
    const { state, fetchProducts } = setup([cheap, dear])
    fetchProducts.mockResolvedValue({ products: [cheap], hasMore: false })
    state.commitPrice([state.priceRange.value.min, 4000])
    await flushPromises()

    state.resetFilters()
    await flushPromises()

    expect(state.products.value.map(p => p.id)).toEqual(['cheap', 'dear'])
    expect(state.activeFiltersCount.value).toBe(0)
    expect(fetchProducts).toHaveBeenCalledTimes(1)
  })
})
