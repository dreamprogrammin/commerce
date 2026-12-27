<script setup lang="ts">
/**
 * «Всему классу»: одинаковые недорогие подарки, счётчик детей и сумма на всех.
 *
 * Зачем счётчик. Половина спроса к 8 марта — родители, которые покупают
 * одинаковое всем девочкам класса («что подарить девочкам на 8 марта в школе»).
 * Им нужны три ответа: хватит ли штук, сколько денег собрать и как положить в
 * корзину сразу двенадцать, а не нажимать «+» двенадцать раз.
 *
 * Сколько штук можно заказать, считает `orderLimit` — то же правило, что в
 * корзине (80 % остатка). Цвета — переменные `--gift-*` со страницы.
 */
import type { GiftClass } from '@/constants/giftPages'
import type { BaseProduct } from '@/types'
import { useMounted } from '@vueuse/core'
import { FREE_SHIPPING_THRESHOLD } from '@/constants'
import { SHOP } from '@/constants/shop'
import { useCartStore } from '@/stores/publicStore/cartStore'
import { formatTenge } from '@/utils/formatPrice'
import { ageLabel, orderLimit } from '@/utils/giftPages'
import { offerPrice } from '@/utils/offerSchema'
import { pluralRu } from '@/utils/seoDescription'

const props = defineProps<{
  block: GiftClass
  /** Повод — в письмо WhatsApp: «Подарки девочкам на 8 марта». */
  occasion: string
  products: BaseProduct[]
  /** Возраст с коробки, месяцев: id товара → от скольки. */
  ages: Record<string, number>
}>()

const MIN_KIDS = 1
const MAX_KIDS = 40

const cartStore = useCartStore()
const { triggerHaptic } = useHaptic()

const kids = ref(props.block.size)
function step(by: number) {
  kids.value = Math.min(MAX_KIDS, Math.max(MIN_KIDS, kids.value + by))
  triggerHaptic('light')
}

/** «12 девочек» — именительный: «Сколько: 12 девочек». */
const kidsLabel = computed(() => pluralRu(kids.value, ...props.block.kids))

const rows = computed(() => props.products.map((product) => {
  const available = orderLimit(product.stock_quantity)
  const pieces = Math.min(kids.value, available)
  return {
    product,
    age: ageLabel(props.ages[product.id]),
    pieces,
    enough: available >= kids.value,
    total: offerPrice(product) * pieces,
  }
}))

/** Письмо уже с числом детей и поводом — остаётся дописать пожелания. */
const whatsapp = computed(() =>
  `https://wa.me/${SHOP.phone.replace(/\D/g, '')}?text=${encodeURIComponent(`Здравствуйте! ${props.occasion}: нужны одинаковые подарки, ${kids.value} шт.`)}`)

/** Самый недорогой подарок, которого хватает на всех. */
const cheapest = computed(() => rows.value.find(row => row.enough) ?? null)
const freeDelivery = computed(() => (cheapest.value?.total ?? 0) >= FREE_SHIPPING_THRESHOLD)

/*
 * Корзина живёт в браузере, сервер её не знает: до монтирования кнопка у всех
 * одна и та же, иначе — расхождение гидратации.
 */
const mounted = useMounted()
function inCart(id: string): number {
  return mounted.value ? (cartStore.items.find(item => item.product.id === id)?.quantity ?? 0) : 0
}

function take(product: BaseProduct, pieces: number) {
  // Товар уже в корзине — ставим нужное число, а не прибавляем ещё столько же
  if (inCart(product.id) > 0)
    cartStore.updateQuantity(product.id, pieces)
  else
    void cartStore.addItem(product, pieces)
  triggerHaptic('medium')
}
</script>

<template>
  <section id="klassu" class="gc">
    <div class="gc__head">
      <div class="gc__copy">
        <h2 class="gc__title">
          {{ block.title }}
        </h2>
        <p class="gc__lead">
          {{ block.lead }}
        </p>
      </div>

      <div class="gc__counter" role="group" :aria-label="`Сколько ${block.kids[2]}`">
        <button type="button" class="gc__step" aria-label="Меньше" :disabled="kids <= MIN_KIDS" @click="step(-1)">
          <Icon name="lucide:minus" class="size-[18px]" />
        </button>
        <span class="gc__count" aria-live="polite">
          <span class="gc__count-num">{{ kids }}</span>
          <span class="gc__count-word">{{ kidsLabel }}</span>
        </span>
        <button type="button" class="gc__step" aria-label="Больше" :disabled="kids >= MAX_KIDS" @click="step(1)">
          <Icon name="lucide:plus" class="size-[18px]" />
        </button>
        <p v-if="cheapest" class="gc__sum">
          от <b>{{ formatTenge(cheapest.total) }}</b> на всех<span v-if="freeDelivery" class="gc__free">, доставка по Алматы бесплатно</span>
        </p>
        <p v-else class="gc__sum">
          Столько одинаковых сейчас нет — соберите из двух видов
        </p>
      </div>
    </div>

    <ul class="gc__grid">
      <li v-for="row in rows" :key="row.product.id" class="gc__item">
        <ProductCard :product="row.product" class="!h-auto flex-1" />
        <div class="gc__foot">
          <p class="gc__note">
            <span v-if="row.age" class="gc__age">{{ row.age }}</span>
            <span v-if="row.enough" class="gc__enough">хватит на всех</span>
            <span v-else class="gc__few">хватит на {{ row.pieces }} из {{ kids }}</span>
          </p>
          <button
            type="button"
            class="gc__take"
            :class="{ 'gc__take--done': inCart(row.product.id) === row.pieces }"
            @click="take(row.product, row.pieces)"
          >
            <template v-if="inCart(row.product.id) === row.pieces">
              <Icon name="lucide:check" class="size-4" /> {{ row.pieces }} шт в корзине
            </template>
            <template v-else>
              {{ row.pieces }} шт за {{ formatTenge(row.total) }}
            </template>
          </button>
        </div>
      </li>

      <li class="gc__item">
        <a :href="whatsapp" target="_blank" rel="noopener noreferrer" class="gc__ask">
          <Icon name="ic:baseline-whatsapp" class="size-8 text-[#1f9d55]" />
          <span class="gc__ask-title">Не нашли на весь класс?</span>
          <span class="gc__ask-text">Напишите нам — подскажем по наличию и возрасту.</span>
        </a>
      </li>
    </ul>
  </section>
</template>

<style scoped>
/* @layer components — см. docs/SCOPED_STYLES_TAILWIND_LAYERS.md */
@layer components {
  .gc {
    scroll-margin-top: 96px;
  }

  .gc__head {
    display: flex;
    flex-direction: column;
    gap: 16px;
    margin-bottom: 18px;
  }

  .gc__title {
    margin: 0;
    font-weight: 800;
    font-size: 23px;
    line-height: 1.2;
    letter-spacing: -0.03em;
    text-wrap: balance;
  }

  .gc__lead {
    margin: 8px 0 0;
    max-width: 62ch;
    color: var(--muted-foreground);
    font-size: 14.5px;
    line-height: 1.55;
    text-wrap: pretty;
  }

  /* Счётчик: − 12 девочек +, под ним сумма. */
  .gc__counter {
    display: grid;
    grid-template-columns: 48px 1fr 48px;
    align-items: center;
    gap: 6px 8px;
    padding: 8px;
    border: 1px solid var(--gift-line-soft);
    border-radius: 22px;
    background: var(--gift-tint-soft);
  }

  .gc__step {
    display: grid;
    place-content: center;
    width: 48px;
    height: 48px;
    border-radius: 999px;
    background: var(--gift-accent);
    color: #fff;
    cursor: pointer;
    transition:
      transform 0.12s ease,
      opacity 0.12s ease;
  }

  .gc__step:active {
    transform: scale(0.93);
  }

  .gc__step:disabled {
    opacity: 0.35;
    cursor: default;
  }

  .gc__count {
    display: flex;
    align-items: baseline;
    justify-content: center;
    gap: 7px;
    color: var(--gift-ink);
    white-space: nowrap;
  }

  .gc__count-num {
    font-weight: 800;
    font-size: 26px;
    font-variant-numeric: tabular-nums;
    letter-spacing: -0.02em;
  }

  .gc__count-word {
    font-weight: 600;
    font-size: 15px;
  }

  .gc__sum {
    grid-column: 1 / -1;
    margin: 0;
    padding: 0 6px 4px;
    color: var(--gift-ink-soft);
    font-size: 14px;
    line-height: 1.4;
    text-align: center;
    text-wrap: balance;
  }

  .gc__sum b {
    color: var(--gift-ink);
    font-weight: 800;
  }

  .gc__grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 18px 12px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .gc__item {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .gc__foot {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 8px 10px 0;
  }

  .gc__note {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 10px;
    margin: 0;
    color: var(--muted-foreground);
    font-size: 12.5px;
    line-height: 1.35;
  }

  .gc__age {
    padding: 0 6px;
    border-radius: 6px;
    background: var(--muted);
    color: var(--foreground);
    font-weight: 700;
  }

  .gc__enough {
    color: var(--success);
    font-weight: 700;
  }

  .gc__few {
    color: #9a5b00;
    font-weight: 700;
  }

  .gc__take {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 44px;
    padding: 0 10px;
    border: 1.5px solid var(--gift-line);
    border-radius: 999px;
    background: #fff;
    color: var(--gift-accent-text);
    font-weight: 700;
    font-size: 13.5px;
    white-space: nowrap;
    cursor: pointer;
    transition:
      background-color 0.15s ease,
      color 0.15s ease;
  }

  .gc__take--done {
    border-color: transparent;
    background: #e8f7ee;
    color: var(--success);
  }

  @media (hover: hover) {
    .gc__take:not(.gc__take--done):hover {
      background: var(--gift-accent);
      color: #fff;
    }
  }

  /* Последняя клетка — вопрос в WhatsApp. */
  .gc__ask {
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-height: 200px;
    padding: 18px 14px;
    border: 1.5px dashed var(--gift-line);
    border-radius: 20px;
    background: var(--gift-tint-soft);
    text-align: center;
  }

  .gc__ask-title {
    color: var(--gift-ink);
    font-weight: 800;
    font-size: 16px;
    line-height: 1.25;
    text-wrap: balance;
  }

  .gc__ask-text {
    color: var(--gift-ink-dim);
    font-size: 13px;
    line-height: 1.45;
    text-wrap: balance;
  }

  .gc__ask:focus-visible,
  .gc__step:focus-visible,
  .gc__take:focus-visible {
    outline: 3px solid var(--gift-accent);
    outline-offset: 2px;
  }

  @media (min-width: 768px) {
    .gc__grid {
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 24px 16px;
    }
  }

  @media (min-width: 1024px) {
    .gc__head {
      flex-direction: row;
      align-items: flex-end;
      justify-content: space-between;
      gap: 40px;
      margin-bottom: 24px;
    }

    .gc__title {
      font-size: 32px;
    }

    .gc__lead {
      font-size: 16px;
    }

    .gc__counter {
      flex: none;
      width: 372px;
    }

    .gc__grid {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
  }

  @media (min-width: 1280px) {
    .gc__grid {
      grid-template-columns: repeat(5, minmax(0, 1fr));
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .gc__step,
    .gc__take {
      transition: none;
    }
  }
}
</style>
