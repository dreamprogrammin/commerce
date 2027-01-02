<script setup lang="ts">
import type { BaseProduct, FullProduct } from '@/types'
import { storeToRefs } from 'pinia'
import { useSupabaseStorage } from '@/composables/menuItems/useSupabaseStorage'
import { BUCKET_NAME_PRODUCT } from '@/constants'
import { useCartStore } from '@/stores/publicStore/cartStore'
import { useProductsStore } from '@/stores/publicStore/productsStore'
import { formatTenge } from '@/utils/formatPrice'

/**
 * «Товар дня» — крупная плитка с обратным отсчётом. Стоит первой в красном
 * блоке скидок, а когда скидок нет — первой в «Хитах продаж».
 *
 * Товар настоящий (`is_featured`), отсчёт — до конца суток у покупателя
 * (DEAL_COUNTDOWN_MODE в constants/homePlaceholders.ts). На сервере время не
 * рисуем: главная лежит в кеше, и оттуда приехал бы вчерашний час.
 */
const productsStore = useProductsStore()
const cartStore = useCartStore()
const { getVariantUrl } = useSupabaseStorage()
const { items } = storeToRefs(cartStore)
const { flyToCart } = useCartFly()

// Картинка товара — источник полёта в корзину.
const imgRef = ref<HTMLElement | null>(null)

const { data: product } = await useAsyncData(
  'home-deal-of-the-day',
  async () => {
    const featured = await productsStore.fetchFeaturedProducts(1)
    return (featured?.[0] ?? null) as FullProduct | null
  },
  { default: () => null },
)

/** Кадр плитки — 190px на телефоне и 230 на компьютере: см. DiscountMosaic. */
const image = computed(() => {
  const raw = product.value?.product_images?.[0]?.image_url
  if (!raw)
    return null
  if (raw.startsWith('http') || /\.\w{3,4}$/.test(raw))
    return { src: raw.startsWith('http') ? raw : getVariantUrl(BUCKET_NAME_PRODUCT, raw, 'sm'), srcset: undefined }
  const url = (size: 'sm' | 'card' | 'md') => getVariantUrl(BUCKET_NAME_PRODUCT, raw, size)
  return { src: url('sm'), srcset: `${url('sm')} 400w, ${url('card')} 480w, ${url('md')} 800w` }
})

const priceNow = computed(() => product.value?.final_price ?? 0)
/** price — «старая» цена, final_price — текущая (old_price-колонки нет). */
const priceOld = computed(() => {
  const p = product.value
  return p && p.price > p.final_price ? p.price : null
})

const qty = computed(() =>
  items.value.find(i => i.product.id === product.value?.id)?.quantity ?? 0,
)

/** Полёт — до добавления: кнопка тут же сменится счётчиком. */
function addOne(event: MouseEvent) {
  if (!product.value)
    return
  flyToCart(imgRef.value, undefined, event.currentTarget as HTMLElement)
  cartStore.addItem(product.value, 1)
}

// --- обратный отсчёт до конца суток ---
const countdown = ref('--:--:--')
let timer: ReturnType<typeof setInterval> | null = null

function tick() {
  const now = new Date()
  const end = new Date(now).setHours(24, 0, 0, 0)
  const left = Math.max(0, Math.floor((end - now.getTime()) / 1000))
  countdown.value = [left / 3600, left / 60 % 60, left % 60]
    .map(v => String(Math.floor(v)).padStart(2, '0'))
    .join(':')
}

// Главная удерживается в памяти: ушли со страницы — часы стоят.
useResumableEffect(
  () => {
    tick()
    timer = setInterval(tick, 1000)
  },
  () => {
    if (timer)
      clearInterval(timer)
    timer = null
  },
)
</script>

<template>
  <article v-if="product" class="dt">
    <div class="dt__top">
      <span class="dt__tag">
        <Icon name="lucide:flame" class="dt__flame size-[17px]" />
        Товар дня
      </span>
      <span class="dt__timer" role="timer" aria-label="До конца предложения">{{ countdown }}</span>
    </div>

    <NuxtLink :to="`/catalog/products/${product.slug}`" class="dt__link" draggable="false">
      <span ref="imgRef" class="dt__media">
        <img
          v-if="image?.src"
          :src="image.src"
          :srcset="image.srcset"
          sizes="(max-width: 639px) 172px, 228px"
          :alt="product.name"
          class="dt__img"
          loading="lazy"
          decoding="async"
          draggable="false"
        >
      </span>
      <span class="dt__name">{{ product.name }}</span>
    </NuxtLink>

    <div class="dt__buy">
      <span class="dt__price">
        <span class="dt__now">{{ formatTenge(priceNow) }}</span>
        <span v-if="priceOld" class="dt__old">{{ formatTenge(priceOld) }}</span>
      </span>
      <ClientOnly>
        <QuantitySelector v-if="qty > 0" :product="(product as unknown as BaseProduct)" :quantity="qty" />
        <button v-else type="button" class="dt__add" aria-label="Товар дня — в корзину" @click="addOne">
          <Icon name="lucide:plus" class="size-[22px]" />
        </button>
        <template #fallback>
          <span class="dt__add" />
        </template>
      </ClientOnly>
    </div>
  </article>
</template>

<style scoped>
/* Стили лежат в @layer components — почему, см. docs/SCOPED_STYLES_TAILWIND_LAYERS.md */
@layer components {
  .dt {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    padding: 10px 12px 12px;
    border-radius: 16px;
    background: #fff;
    scroll-snap-align: start;
  }

  .dt__top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }

  .dt__tag {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: var(--foreground);
    font-size: 15px;
    font-weight: 800;
    letter-spacing: -0.01em;
    white-space: nowrap;
  }

  .dt__flame {
    flex: none;
    color: var(--discount);
  }

  .dt__timer {
    padding: 5px 9px;
    border-radius: 99px;
    background: var(--discount);
    color: #fff;
    font-size: 13px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    line-height: 1;
  }

  .dt__link {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    color: inherit;
    text-decoration: none;
  }

  .dt__link:focus-visible {
    border-radius: 12px;
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }

  .dt__media {
    position: relative;
    flex: 1;
    min-height: 0;
    margin: 8px 0;
  }

  .dt__img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }

  .dt__name {
    display: -webkit-box;
    overflow: hidden;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    color: var(--foreground);
    font-size: 14px;
    font-weight: 600;
    line-height: 1.35;
  }

  .dt__buy {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: 44px;
    margin-top: 8px;
  }

  .dt__price {
    display: flex;
    flex-direction: column;
    gap: 3px;
    line-height: 1;
    white-space: nowrap;
  }

  .dt__now {
    color: var(--discount);
    font-size: 21px;
    font-weight: 800;
    letter-spacing: -0.01em;
  }

  .dt__old {
    color: var(--price-old);
    font-size: 13px;
    text-decoration: line-through;
  }

  .dt__add {
    flex: none;
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border: none;
    border-radius: 99px;
    background: var(--primary);
    color: #fff;
    cursor: pointer;
    transition: transform 0.12s ease;
  }

  .dt__add:hover {
    background: var(--brand-hover);
  }

  .dt__add:active {
    transform: scale(0.92);
  }

  @media (min-width: 640px) {
    .dt {
      padding: 14px 16px 16px;
    }

    .dt__tag {
      font-size: 17px;
    }

    .dt__timer {
      padding: 6px 11px;
      font-size: 14px;
    }

    .dt__now {
      font-size: 24px;
    }

    .dt__old {
      font-size: 14px;
    }
  }
}
</style>
