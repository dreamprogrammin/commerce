import type { ProductWithGallery } from '@/types'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useWishlistStore } from '@/stores/publicStore/wishlistStore'
import { mockQueryBuilder, mockSupabaseClient, mockToast } from '../setup'

const mockProduct: ProductWithGallery = {
  id: 'product-1',
  name: 'Test Product',
  slug: 'test-product',
  price: 1000,
  description: 'Test description',
  category_id: 'cat-1',
  brand_id: 'brand-1',
  is_active: true,
  stock: 10,
  bonus_points_award: 50,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  product_images: [
    {
      id: 'img-1',
      product_id: 'product-1',
      image_url: 'https://example.com/image.jpg',
      blur_placeholder: 'data:image/jpeg;base64,test',
      alt_text: 'Test image',
      display_order: 0,
      created_at: new Date().toISOString(),
    },
  ],
}

const mockAuthStore = {
  isLoggedIn: true,
  user: { id: 'user-123', email: 'test@example.com' },
}

const mockProductsStore = {
  fetchProductsByIds: vi.fn(),
}

vi.mock('@/stores/auth', () => ({
  useAuthStore: () => mockAuthStore,
}))

vi.mock('@/stores/publicStore/productsStore', () => ({
  useProductsStore: () => mockProductsStore,
}))

// Автоимпорт Nuxt: без заглушки стор не создаётся и файл падает целиком
const toasts = { wishAdded: vi.fn(), wishRemoved: vi.fn() }
vi.stubGlobal('useToasts', () => toasts)

describe('wishlistStore', () => {
  beforeEach(() => {
    // Избранное гостя хранится в браузере — между тестами не переносим
    localStorage.clear()
    toasts.wishAdded.mockReset()
    toasts.wishRemoved.mockReset()
    setActivePinia(createPinia())

    // mockReset, а не mockClear: последний оставляет очередь
    // mockResolvedValueOnce, и непотреблённое значение утекает в соседний тест.
    mockQueryBuilder.select.mockReset().mockReturnThis()
    mockQueryBuilder.eq.mockReset().mockReturnThis()
    mockQueryBuilder.delete.mockReset().mockReturnThis()
    mockQueryBuilder.insert.mockReset().mockResolvedValue({ data: null, error: null })
    mockQueryBuilder.match.mockReset().mockResolvedValue({ data: null, error: null })
    // Выборка избранного заканчивается .order(), а не .eq() — подставлять
    // ответ нужно в последнее звено цепочки, иначе await получит сам билдер.
    mockQueryBuilder.order.mockReset().mockResolvedValue({ data: [], error: null })
    mockSupabaseClient.from.mockReset().mockReturnValue(mockQueryBuilder)
    mockProductsStore.fetchProductsByIds.mockReset()
    mockToast.success.mockReset()
    mockToast.error.mockReset()
    mockToast.info.mockReset()

    // ✅ Сбрасываем authStore
    mockAuthStore.isLoggedIn = true
    mockAuthStore.user = { id: 'user-123', email: 'test@example.com' }
  })

  describe('fetchWishlistProducts', () => {
    it('должен загрузить избранные товары', async () => {
      const store = useWishlistStore()

      mockQueryBuilder.order.mockResolvedValueOnce({
        data: [{ product_id: 'product-1' }],
        error: null,
      })

      mockProductsStore.fetchProductsByIds.mockResolvedValueOnce([mockProduct])

      await store.fetchWishlistProducts()

      expect(store.wishlistProductIds).toEqual(['product-1'])
      expect(store.wishlistProducts).toHaveLength(1)
      expect(store.wishlistProducts[0].id).toBe('product-1')
      expect(store.isLoading).toBe(false)
    })

    it('должен очистить wishlist если пользователь не авторизован', async () => {
      const store = useWishlistStore()
      mockAuthStore.isLoggedIn = false
      mockAuthStore.user = null

      await store.fetchWishlistProducts()

      expect(store.wishlistProductIds).toEqual([])
      expect(store.wishlistProducts).toEqual([])
    })

    it('должен обработать пустой wishlist', async () => {
      const store = useWishlistStore()

      mockQueryBuilder.order.mockResolvedValueOnce({
        data: [],
        error: null,
      })

      await store.fetchWishlistProducts()

      expect(store.wishlistProductIds).toEqual([])
      expect(store.wishlistProducts).toEqual([])
      expect(mockProductsStore.fetchProductsByIds).not.toHaveBeenCalled()
    })

    it('должен обработать ошибку при загрузке', async () => {
      const store = useWishlistStore()

      const error = new Error('Database error')
      mockQueryBuilder.order.mockResolvedValueOnce({
        data: null,
        error,
      })

      await store.fetchWishlistProducts()

      expect(store.isLoading).toBe(false)
      // Toast.error должен быть вызван с правильным сообщением
      expect(mockToast.error).toHaveBeenCalled()
    })

    it('должен загрузить несколько товаров', async () => {
      const store = useWishlistStore()

      mockQueryBuilder.order.mockResolvedValueOnce({
        data: [{ product_id: 'product-1' }, { product_id: 'product-2' }],
        error: null,
      })

      const products = [
        mockProduct,
        { ...mockProduct, id: 'product-2', name: 'Product 2' },
      ]
      mockProductsStore.fetchProductsByIds.mockResolvedValueOnce(products)

      await store.fetchWishlistProducts()

      expect(store.wishlistProductIds).toHaveLength(2)
      expect(store.wishlistProducts).toHaveLength(2)
    })
  })

  describe('toggleWishlist', () => {
    it('должен добавить товар в избранное', async () => {
      const store = useWishlistStore()

      // Начальное состояние - пустой wishlist
      mockQueryBuilder.order.mockResolvedValueOnce({
        data: [],
        error: null,
      })
      await store.fetchWishlistProducts()

      // Добавляем товар
      mockQueryBuilder.insert.mockResolvedValueOnce({
        error: null,
      })

      mockQueryBuilder.order.mockResolvedValueOnce({
        data: [{ product_id: 'product-1' }],
        error: null,
      })

      mockProductsStore.fetchProductsByIds.mockResolvedValueOnce([mockProduct])

      await store.toggleWishlist('product-1', 'Test Product')

      expect(toasts.wishAdded).toHaveBeenCalledWith('Test Product')
      expect(store.wishlistProductIds).toContain('product-1')
    })

    it('должен удалить товар из избранного', async () => {
      const store = useWishlistStore()

      // Начальное состояние - товар в wishlist
      mockQueryBuilder.order.mockResolvedValueOnce({
        data: [{ product_id: 'product-1' }],
        error: null,
      })
      mockProductsStore.fetchProductsByIds.mockResolvedValueOnce([mockProduct])
      await store.fetchWishlistProducts()

      // Удаляем товар
      mockQueryBuilder.delete.mockReturnThis()
      mockQueryBuilder.match.mockResolvedValueOnce({
        error: null,
      })

      mockQueryBuilder.order.mockResolvedValueOnce({
        data: [],
        error: null,
      })

      await store.toggleWishlist('product-1', 'Test Product')

      expect(toasts.wishRemoved).toHaveBeenCalledWith('Test Product')
    })

    /** Гость (24.12.2026): сердечко без входа — список в браузере и копия без имени на сервере */
    describe('гость', () => {
      const user = { id: 'user-123', email: 'test@example.com' }
      beforeEach(() => {
        vi.useFakeTimers()
        mockAuthStore.isLoggedIn = false
        mockAuthStore.user = null as any
        mockSupabaseClient.rpc.mockReset().mockResolvedValue({ data: null, error: null })
      })
      afterEach(() => {
        vi.useRealTimers()
      })

      it('добавил и убрал — список в браузере, в таблицу аккаунтов ничего не идёт', async () => {
        const store = useWishlistStore()
        await store.toggleWishlist('product-1', 'Мишка')
        await store.toggleWishlist('product-2', 'Кукла')
        expect(store.wishlistProductIds).toEqual(['product-2', 'product-1'])
        await store.toggleWishlist('product-2', 'Кукла')
        expect(store.guestProductIds).toEqual(['product-1'])
        expect(mockSupabaseClient.from).not.toHaveBeenCalled()
        await vi.advanceTimersByTimeAsync(1600)
        expect(mockSupabaseClient.rpc).toHaveBeenCalledTimes(1)
        expect(mockSupabaseClient.rpc).toHaveBeenCalledWith('save_guest_wishlist', { p_guest_id: store.guestWishlistId, p_product_ids: ['product-1'] })
        expect(store.guestSynced).toBe(true)
      })

      it('сервер не принял — сердечко остаётся, список уйдёт при следующем заходе', async () => {
        const store = useWishlistStore()
        mockSupabaseClient.rpc.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'нет функции' } })
        await store.toggleWishlist('product-1', 'Мишка')
        await vi.advanceTimersByTimeAsync(1600)
        expect(store.wishlistProductIds).toEqual(['product-1'])
        expect(mockToast.error).not.toHaveBeenCalled()
        expect(store.guestSynced).toBe(false)
        await store.fetchWishlistIds()
        expect(store.guestSynced).toBe(true)
      })

      it('вошёл — список переезжает в аккаунт, гостевой удаляется', async () => {
        const store = useWishlistStore()
        await store.toggleWishlist('product-1', 'Мишка')
        await vi.advanceTimersByTimeAsync(1600)
        const guest = store.guestWishlistId
        mockAuthStore.isLoggedIn = true
        mockAuthStore.user = user
        mockQueryBuilder.in.mockResolvedValueOnce({ data: [{ id: 'product-1' }], error: null })
        await store.fetchWishlistIds()
        expect(mockQueryBuilder.upsert).toHaveBeenCalledWith([{ user_id: 'user-123', product_id: 'product-1' }], { onConflict: 'user_id,product_id', ignoreDuplicates: true })
        expect(mockSupabaseClient.rpc).toHaveBeenLastCalledWith('save_guest_wishlist', { p_guest_id: guest, p_product_ids: [] })
        expect([store.guestProductIds, store.guestWishlistId]).toEqual([[], null])
      })

      it('перенос не удался — список гостя не теряется', async () => {
        const store = useWishlistStore()
        await store.toggleWishlist('product-1', 'Мишка')
        mockAuthStore.isLoggedIn = true
        mockAuthStore.user = user
        mockQueryBuilder.in.mockResolvedValueOnce({ data: null, error: new Error('сети нет') })
        await store.fetchWishlistIds()
        expect(store.guestProductIds).toEqual(['product-1'])
      })
    })

    it('bUG: должен правильно форматировать ошибку', async () => {
      const store = useWishlistStore()

      // Начальное состояние - пустой wishlist
      mockQueryBuilder.order.mockResolvedValueOnce({
        data: [],
        error: null,
      })
      await store.fetchWishlistProducts()

      // Ошибка при добавлении
      const dbError = new Error('Duplicate key violation')
      mockQueryBuilder.insert.mockResolvedValueOnce({
        error: dbError,
      })

      await store.toggleWishlist('product-1', 'Test Product')

      // BUG: Текущий код в строке 84 делает: `${error}'Ошибка...`
      // Это выведет: "[object Object]Ошибка при обновлении избранного"
      // вместо нормального сообщения

      expect(mockToast.error).toHaveBeenCalled()

      // После исправления должно быть:
      // toast.error('Ошибка при обновлении избранного', {
      //   description: error.message || 'Неизвестная ошибка'
      // })
    })

    it('должен обновить список после успешного toggle', async () => {
      const store = useWishlistStore()

      // Начальное состояние - пустой wishlist
      mockQueryBuilder.order.mockResolvedValueOnce({
        data: [],
        error: null,
      })
      await store.fetchWishlistProducts()

      expect(store.wishlistProductIds).toHaveLength(0)

      // Добавляем товар
      mockQueryBuilder.insert.mockResolvedValueOnce({
        error: null,
      })

      // После toggle должен загрузиться обновленный список
      mockQueryBuilder.order.mockResolvedValueOnce({
        data: [{ product_id: 'product-1' }],
        error: null,
      })
      mockProductsStore.fetchProductsByIds.mockResolvedValueOnce([mockProduct])

      await store.toggleWishlist('product-1', 'Test Product')

      // Проверяем, что fetchWishlistProducts был вызван
      expect(store.wishlistProductIds).toHaveLength(1)
    })
  })

  describe('isProductInWishlist computed', () => {
    it('должен правильно определить наличие товара в wishlist', async () => {
      const store = useWishlistStore()

      mockQueryBuilder.order.mockResolvedValueOnce({
        data: [{ product_id: 'product-1' }],
        error: null,
      })
      mockProductsStore.fetchProductsByIds.mockResolvedValueOnce([mockProduct])

      await store.fetchWishlistProducts()

      expect(store.isProductInWishlist('product-1')).toBe(true)
      expect(store.isProductInWishlist('product-2')).toBe(false)
    })

    it('должен вернуть false для пустого wishlist', () => {
      const store = useWishlistStore()

      expect(store.isProductInWishlist('product-1')).toBe(false)
    })
  })

  describe('edge cases', () => {
    it('должен обработать null в ответе от fetchProductsByIds', async () => {
      const store = useWishlistStore()

      mockQueryBuilder.order.mockResolvedValueOnce({
        data: [{ product_id: 'product-1' }],
        error: null,
      })

      mockProductsStore.fetchProductsByIds.mockResolvedValueOnce([])

      await store.fetchWishlistProducts()

      expect(store.wishlistProducts).toEqual([])
    })

    it('должен обработать параллельные вызовы toggleWishlist', async () => {
      const store = useWishlistStore()

      // Начальное состояние
      mockQueryBuilder.eq.mockResolvedValue({
        data: [],
        error: null,
      })
      await store.fetchWishlistProducts()

      // Параллельные вызовы toggle для одного товара
      mockQueryBuilder.insert.mockResolvedValue({
        error: null,
      })

      mockProductsStore.fetchProductsByIds.mockResolvedValue([mockProduct])

      const promise1 = store.toggleWishlist('product-1', 'Test Product')
      const promise2 = store.toggleWishlist('product-1', 'Test Product')

      await Promise.all([promise1, promise2])

      // Должно быть два запроса на добавление (потенциальная проблема)
      // Можно добавить защиту от параллельных операций, как в cartStore
    })
  })
})
