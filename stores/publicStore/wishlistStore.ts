import type { Database, ProductWithGallery } from '@/types'
import { defineStore } from 'pinia'
import { toast } from 'vue-sonner'
import { useAuthStore } from '../auth'
import { useProductsStore } from './productsStore'

/** Номера идут в адрес запроса товаров: больше сотни в него не поместится */
const GUEST_LIMIT = 100

/**
 * Избранное. У вошедшего — таблица `wishlist`; у гостя (24.12.2026) — список в
 * браузере и его копия без имени в `guest_wishlist`, чтобы владелец видел спрос.
 * Вошёл — список гостя переезжает в аккаунт.
 */
export const useWishlistStore = defineStore('wishlistStore', () => {
  const supabase = useSupabaseClient<Database>()
  const authStore = useAuthStore() // Используем уже существующий AuthStore
  const { wishAdded, wishRemoved } = useToasts()
  const productsStore = useProductsStore() // Используем ProductsStore

  const wishlistProductIds = ref<string[]>([]) // Только ID товаров в избранном
  const wishlistProducts = ref<ProductWithGallery[]>([]) // Сами объекты товаров
  const isLoading = ref(false)

  /*
   * Список гостя — отдельно от wishlistProductIds. Хранилище подставляет его до
   * гидратации, и сердечки разошлись бы с разметкой сервера: на экран он
   * попадает из fetchWishlistIds, который app.vue зовёт после неё.
   */
  const guestProductIds = ref<string[]>([])
  const guestWishlistId = ref<string | null>(null)
  /** Сервер знает нынешний список: закрыли вкладку раньше отправки — уйдёт в следующий раз */
  const guestSynced = ref(true)
  let guestTimer: ReturnType<typeof setTimeout> | null = null

  async function sendGuestList() {
    guestTimer = null
    if (authStore.isLoggedIn || import.meta.server)
      return
    guestWishlistId.value ??= crypto.randomUUID()
    const sent = guestProductIds.value
    const { error } = await supabase.rpc('save_guest_wishlist', { p_guest_id: guestWishlistId.value, p_product_ids: sent })
    // Избранному это не мешает: у гостя оно живёт в браузере
    if (error)
      console.warn('[WishlistStore] Guest wishlist sync failed:', error.message)
    else if (sent === guestProductIds.value)
      guestSynced.value = true
  }

  function toggleGuest(productId: string, productName: string) {
    const had = guestProductIds.value.includes(productId)
    guestProductIds.value = had
      ? guestProductIds.value.filter(id => id !== productId)
      : [productId, ...guestProductIds.value].slice(0, GUEST_LIMIT)
    wishlistProductIds.value = [...guestProductIds.value]
    if (had)
      wishlistProducts.value = wishlistProducts.value.filter(p => p.id !== productId)
    guestSynced.value = false
    if (guestTimer)
      clearTimeout(guestTimer)
    guestTimer = setTimeout(sendGuestList, 1500)
    if (had)
      wishRemoved(productName)
    else
      wishAdded(productName)
  }

  /** Вошёл — список гостя в аккаунт. Не вышло — остаётся в браузере до следующего раза */
  let moving: Promise<void> | null = null
  function moveGuestList(userId: string): Promise<void> {
    if (!guestProductIds.value.length && !guestWishlistId.value)
      return Promise.resolve()
    moving ??= (async () => {
      const ids = guestProductIds.value
      if (ids.length) {
        // Удалённый с сайта товар не должен сорвать перенос остальных
        const { data, error } = await supabase.from('products').select('id').in('id', ids)
        if (error)
          throw error
        if (data.length) {
          const { error: failed } = await supabase.from('wishlist')
            .upsert(data.map(p => ({ user_id: userId, product_id: p.id })), { onConflict: 'user_id,product_id', ignoreDuplicates: true })
          if (failed)
            throw failed
        }
      }
      guestProductIds.value = []
      if (guestWishlistId.value) {
        // Иначе в спросе человек посчитался бы дважды
        const { error } = await supabase.rpc('save_guest_wishlist', { p_guest_id: guestWishlistId.value, p_product_ids: [] })
        // Номер остаётся до удачи; функции ещё нет в базе — удалять нечего
        if (error && error.code !== 'PGRST202')
          throw error
        guestWishlistId.value = null
      }
      guestSynced.value = true
    })()
      .catch(e => console.warn('[WishlistStore] Guest wishlist move failed:', e?.message))
      .finally(() => (moving = null))
    return moving
  }

  // --- ЧТЕНИЕ (Загрузка избранного) ---
  async function fetchWishlistProducts(limit?: number) {
    if (!authStore.isLoggedIn || !authStore.user?.id) {
      const ids = [...guestProductIds.value]
      wishlistProductIds.value = ids
      if (!ids.length) {
        wishlistProducts.value = []
        return
      }
      isLoading.value = true
      const found = await productsStore.fetchProductsByIds(ids) as ProductWithGallery[]
      // Последнее добавленное — первым; снятое с продажи не вернётся
      wishlistProducts.value = found.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
      isLoading.value = false
      return
    }

    isLoading.value = true
    try {
      await moveGuestList(authStore.user.id)
      // 1. Получаем ID избранных товаров пользователя (с лимитом если указан)
      let query = supabase
        .from('wishlist')
        .select('product_id')
        .eq('user_id', authStore.user.id)
        .order('created_at', { ascending: false })

      // ✅ Добавляем лимит если передан (для оптимизации)
      if (limit) {
        query = query.limit(limit)
      }

      const { data: idsData, error: idsError } = await query
      if (idsError)
        throw idsError

      const productIds = idsData.map(item => item.product_id)

      // Если лимит не задан, обновляем полный список ID
      if (!limit) {
        wishlistProductIds.value = productIds
      }

      // 2. Если есть ID, загружаем сами товары
      if (productIds.length > 0) {
        // Мы используем ProductsStore для загрузки полных данных о товаре
        const productsData = await productsStore.fetchProductsByIds(productIds)
        wishlistProducts.value = productsData as ProductWithGallery[]
      }
      else {
        wishlistProducts.value = []
      }
    }
    catch (e: any) {
      toast.error('Ошибка загрузки избранного', { description: e.message })
    }
    finally {
      isLoading.value = false
    }
  }

  // --- ИНИЦИАЛИЗАЦИЯ (Только ID, без полных данных товаров) ---
  async function fetchWishlistIds() {
    if (!authStore.isLoggedIn || !authStore.user?.id) {
      wishlistProductIds.value = [...guestProductIds.value]
      if (!guestSynced.value)
        await sendGuestList()
      return
    }

    await moveGuestList(authStore.user.id)
    const { data, error } = await supabase
      .from('wishlist')
      .select('product_id')
      .eq('user_id', authStore.user.id)

    if (!error && data) {
      wishlistProductIds.value = data.map(item => item.product_id)
    }
  }

  // --- ЗАПИСЬ (Toggle: Добавить/Удалить) ---
  async function toggleWishlist(productId: string, productName: string) {
    if (!authStore.isLoggedIn || !authStore.user?.id)
      return toggleGuest(productId, productName)

    const isCurrentlyInWishlist = wishlistProductIds.value.includes(productId)

    // OPTIMISTIC UPDATE: сразу меняем стейт, не дожидаясь сервера
    if (isCurrentlyInWishlist) {
      wishlistProductIds.value = wishlistProductIds.value.filter(id => id !== productId)
      wishlistProducts.value = wishlistProducts.value.filter(p => p.id !== productId)
    }
    else {
      wishlistProductIds.value = [...wishlistProductIds.value, productId]
    }

    try {
      if (isCurrentlyInWishlist) {
        const { error } = await supabase.from('wishlist').delete().match({ user_id: authStore.user.id, product_id: productId })
        if (error)
          throw error
        wishRemoved(productName)
      }
      else {
        const { error } = await supabase.from('wishlist').insert({ user_id: authStore.user.id, product_id: productId })
        // Игнорируем 23505 — товар уже в базе (рассинхрон вкладок)
        if (error && error.code !== '23505')
          throw error
        wishAdded(productName)
      }
    }
    catch (error: any) {
      // ROLLBACK: откатываем оптимистичное обновление при ошибке
      if (isCurrentlyInWishlist) {
        wishlistProductIds.value = [...wishlistProductIds.value, productId]
      }
      else {
        wishlistProductIds.value = wishlistProductIds.value.filter(id => id !== productId)
        wishlistProducts.value = wishlistProducts.value.filter(p => p.id !== productId)
      }
      toast.error('Ошибка при обновлении избранного', {
        description: error?.message || 'Неизвестная ошибка',
      })
    }
  }

  return {
    wishlistProducts,
    wishlistProductIds,
    isLoading,
    guestProductIds,
    guestWishlistId,
    guestSynced,
    fetchWishlistIds,
    fetchWishlistProducts,
    toggleWishlist,
    isProductInWishlist: computed(() => (id: string) => wishlistProductIds.value.includes(id)),
  }
}, {
  persist: {
    key: 'uhti-wishlist-v1',
    pick: ['guestProductIds', 'guestWishlistId', 'guestSynced'],
    storage: piniaPluginPersistedstate.localStorage(),
  },
})
