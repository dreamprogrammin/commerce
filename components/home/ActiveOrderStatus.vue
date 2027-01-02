<script setup lang="ts">
import { useHomeReserve } from '@/composables/home/useHomeReserve'
import { useSupabaseStorage } from '@/composables/menuItems/useSupabaseStorage'
import { useUserOrders } from '@/composables/orders/useUserOrders'
import { IMAGE_SIZES } from '@/config/images'
import { BUCKET_NAME_PRODUCT } from '@/constants'

/**
 * Полоска активного заказа под поиском: фото товаров, статус, номер, сумма.
 * Вся она — ссылка на заказ.
 */
const user = useSupabaseUser()

// Только для авторизованных пользователей
const {
  activeOrder,
  isLoading,
  getStatusColor,
  getStatusLabel,
  fetchOrders,
  subscribeToOrderUpdates,
} = useUserOrders()

const { getImageUrl } = useSupabaseStorage()

/*
 * Резерв места под полоску — чтобы она не выталкивала страницу вниз.
 * Механизм и замеры — в useHomeReserve.
 */
const reserve = useHomeReserve()
const cardEl = ref<HTMLElement | null>(null)
const hasHeightHint = ref(false)

// Подписка на обновления заказов
let channel: any = null

/*
 * Заказы перечитываются и при возврате на страницу.
 *
 * Главная удерживается в памяти, поэтому onMounted отрабатывает один раз за
 * сессию. Подписка на обновления заказов при этом остаётся живой и обычно
 * держит карточку свежей сама — но не всегда: realtime отключается флагом
 * NUXT_PUBLIC_DISABLE_REALTIME (useOrderRealtime.ts:27), а соединение может
 * оборваться. Перечитывание при возврате — дешёвая страховка от того, чтобы
 * покупатель видел статус своего заказа устаревшим.
 *
 * Подписка оформляется ровно один раз: повторный вызов создал бы второй канал
 * на каждый возврат.
 */
useRefreshOnReturn(async (isReturn) => {
  hasHeightHint.value = reserve.has('order')

  if (!user.value) {
    reserve.drop('order')
    hasHeightHint.value = false
    return
  }

  await fetchOrders()
  if (!isReturn)
    channel = subscribeToOrderUpdates()

  // Заказ закрылся (или его и не было) — резерв надо снять, иначе на главной
  // останется пустая полоса, и не только в этот визит, но и в следующие.
  if (!activeOrder.value) {
    reserve.drop('order')
    hasHeightHint.value = false
  }
})

onUnmounted(() => {
  if (channel) {
    channel.unsubscribe()
  }
})

// 🎯 Локальная копия заказа для отображения (чтобы показывать отмененный заказ 5 секунд)
const displayOrder = ref<typeof activeOrder.value | null>(null)

// Фото товаров: на полоске видно три
const productThumbnails = computed(() => {
  if (!displayOrder.value?.order_items?.length)
    return []

  return displayOrder.value.order_items
    .filter(item => item.product)
    .slice(0, 3)
    .map((item) => {
      const firstImage = item.product.product_images?.[0]
      return {
        id: item.product.id,
        name: item.product.name,
        imageUrl: firstImage?.image_url
          ? getImageUrl(BUCKET_NAME_PRODUCT, firstImage.image_url, IMAGE_SIZES.CARD)
          : null,
      }
    })
})

// Общая стоимость
const totalAmount = computed(() => {
  if (!displayOrder.value?.final_amount)
    return 0
  return displayOrder.value.final_amount.toLocaleString('ru-RU')
})

// ⏱️ Автоматическое скрытие карточки после подтверждения
const shouldShowCard = ref(true)

/** Карточка готова к показу. */
const isCardVisible = computed(
  () => !isLoading.value && !!displayOrder.value && shouldShowCard.value,
)

/** Скелетон держит зарезервированное место, пока карточка едет. */
const showReservedSkeleton = computed(() => hasHeightHint.value && !isCardVisible.value)

// Высоту снимаем с уже отрисованной полоски: статус и сумма переносятся
// по-разному в зависимости от длины подписи и ширины экрана.
watch(isCardVisible, async (visible) => {
  if (!visible)
    return
  await nextTick()
  const px = cardEl.value?.offsetHeight ?? 0
  if (px > 0) {
    reserve.save('order', px)
    hasHeightHint.value = true
  }
}, { immediate: true })

// Флаг блокировки обновления displayOrder (когда показываем финальный статус)
const isShowingFinalStatus = ref(false)

// Обновляем displayOrder когда меняется activeOrder
watch(activeOrder, (newOrder, oldOrder) => {
  // Если показываем финальный статус - не обновляем displayOrder
  if (isShowingFinalStatus.value) {
    return
  }

  if (newOrder) {
    displayOrder.value = newOrder

    // Если это новый заказ (другой ID), показываем карточку снова
    if (!oldOrder || oldOrder.id !== newOrder.id) {
      shouldShowCard.value = true
    }
  }
}, { immediate: true })

// Когда заказ подтвержден, запускаем таймер на скрытие (10 секунд)
watch(() => displayOrder.value?.status, (newStatus, oldStatus) => {
  if (newStatus === 'confirmed' && oldStatus === 'pending') {
    // Заказ только что подтвердили - запускаем таймер на 10 секунд
    setTimeout(() => {
      shouldShowCard.value = false
    }, 10000) // 10 секунд
  }
  else if (newStatus === 'delivered' || newStatus === 'completed') {
    // Заказ доставлен - скрываем сразу
    shouldShowCard.value = false
  }
}, { immediate: true })

// Отдельный watcher для отмены заказа (используем displayOrder)
watch(() => displayOrder.value?.status, (newStatus, oldStatus) => {
  if (newStatus === 'cancelled' && oldStatus && oldStatus !== 'cancelled') {
    // Заказ только что отменили - блокируем обновления и показываем 5 секунд
    isShowingFinalStatus.value = true

    setTimeout(() => {
      shouldShowCard.value = false
      isShowingFinalStatus.value = false

      // Переключаемся на следующий активный заказ если есть
      if (activeOrder.value) {
        displayOrder.value = activeOrder.value
        shouldShowCard.value = true
      }
      else {
        displayOrder.value = null
      }
    }, 5000) // 5 секунд
  }
})
</script>

<template>
  <div ref="cardEl" class="os-slot">
    <!-- Заглушка в зарезервированном месте: подмена полоской ничего не сдвигает -->
    <div v-if="showReservedSkeleton" class="os os--empty" aria-hidden="true" />

    <NuxtLink
      v-if="isCardVisible"
      :to="`/profile/order/${displayOrder!.id}`"
      class="os"
    >
      <span class="os__photos">
        <span v-for="photo in productThumbnails" :key="photo.id" class="os__photo">
          <img v-if="photo.imageUrl" :src="photo.imageUrl" :alt="photo.name" loading="lazy" decoding="async">
          <Icon v-else name="lucide:package" class="size-5 text-muted-foreground" />
        </span>
      </span>
      <span class="os__text">
        <span class="os__status" :class="getStatusColor(displayOrder!.status)">{{ getStatusLabel(displayOrder!.status) }}</span>
        <b class="os__number">№{{ displayOrder!.order_number ?? displayOrder!.id.slice(-6) }}</b>
        <span class="os__sum">{{ totalAmount }}&nbsp;₸</span>
      </span>
      <Icon name="lucide:chevron-right" class="os__go size-5" />
    </NuxtLink>
  </div>
</template>

<style scoped>
/* Стили лежат в @layer components — почему, см. docs/SCOPED_STYLES_TAILWIND_LAYERS.md */
@layer components {
  /* Отступ до кнопок внутри: он входит в высоту, которую запоминает резерв, а
     нет заказа — нет и отступа */
  .os-slot:not(:empty) {
    padding-bottom: 12px;
  }

  .os {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 68px;
    padding: 9px 12px 9px 10px;
    border: 1px solid var(--border);
    border-radius: 20px;
    background: #fff;
    box-shadow: 0 2px 10px rgb(15 23 42 / 0.05);
    color: var(--foreground);
    text-decoration: none;
    transition: transform 0.12s ease;
  }

  .os--empty {
    border-color: transparent;
    background: var(--muted);
    box-shadow: none;
  }

  .os:active {
    transform: scale(0.985);
  }

  .os__photos {
    flex: none;
    display: flex;
  }

  /* Фото стопкой: каждое следующее выглядывает из-под соседнего */
  .os__photo {
    display: grid;
    place-items: center;
    width: 48px;
    height: 48px;
    overflow: hidden;
    border: 1px solid var(--border);
    border-radius: 13px;
    background: #fff;
  }

  .os__photo + .os__photo {
    margin-left: -26px;
  }

  .os__photo:nth-child(1) {
    z-index: 3;
  }

  .os__photo:nth-child(2) {
    z-index: 2;
  }

  .os__photo img {
    width: 100%;
    height: 100%;
    padding: 3px;
    object-fit: contain;
  }

  .os__text {
    flex: 1;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 3px 8px;
    min-width: 0;
  }

  .os__status {
    padding: 3px 9px;
    border-radius: 99px;
    font-size: 12px;
    font-weight: 700;
    line-height: 1.2;
    white-space: nowrap;
  }

  .os__number {
    font-size: 15px;
    font-weight: 800;
  }

  /* На телефоне сумма — второй строкой, на компьютере всё в одну */
  .os__sum {
    flex-basis: 100%;
    font-size: 14px;
    font-weight: 700;
    white-space: nowrap;
  }

  .os__go {
    flex: none;
    color: var(--muted-foreground);
  }

  @media (min-width: 640px) {
    .os__text {
      gap: 3px 14px;
    }

    .os__sum {
      flex-basis: auto;
    }
  }

  @media (min-width: 1024px) {
    .os-slot:not(:empty) {
      padding-bottom: 16px;
    }
  }
}
</style>
