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
