<script setup lang="ts">
import type { BaseProduct, ProductWithGallery } from '@/types'
import { useProductsStore } from '@/stores/publicStore/productsStore'

/**
 * «Хиты продаж» и «Новинки» — один ряд товаров, переключатель прямо в
 * заголовке.
 *
 * Оба ряда лежат в разметке с сервера: ссылки на новинки должны видеть и
 * поисковики. Спрятан тот, что не выбран.
 */
const props = defineProps<{
  /** Лента новинок: страница берёт её сама (`home-guest-feed`). */
  newest: (BaseProduct | ProductWithGallery)[]
  /** Скидок нет, красного блока тоже — «Товар дня» встаёт первым в хиты. */
  withDeal?: boolean
}>()

const PAGE_SIZE = 8

const productsStore = useProductsStore()

const { data: hits, refresh: refreshHits } = await useAsyncData(
  'home-bestsellers-first',
  () =>
    productsStore.fetchProducts(
      { categorySlug: 'all', sortBy: 'popularity' },
      1,
      PAGE_SIZE,
    ),
)

// Сервер товаров не отдал — добираем в браузере, иначе остались бы серые заготовки
onMounted(() => {
  if (!hits.value?.products.length)
    void refreshHits()
})

const rows = computed(() => [
  { key: 'hits', name: 'Хиты продаж', to: '/catalog/all?sort_by=popularity', products: (hits.value?.products ?? []) as BaseProduct[] },
  { key: 'new', name: 'Новинки', to: '/catalog/all?sort_by=newest', products: props.newest },
])
const open = ref('hits')
const openRow = computed(() => rows.value.find(row => row.key === open.value)!)

const row = useTemplateRef<{ syncEdges: () => void }[]>('row')
/** У спрятанной ленты нет ширины: стрелки считаем заново, когда её показали. */
async function show(key: string) {
  open.value = key
  await nextTick()
  row.value?.forEach(r => r.syncEdges())
}

/** Стрелки ← → ходят по вкладкам, как положено переключателю. */
function onKey(event: KeyboardEvent) {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')
    return
  event.preventDefault()
  const next = rows.value.find(r => r.key !== open.value)!
  show(next.key)
  document.getElementById(`home-tab-${next.key}`)?.focus()
}
</script>

<template>
  <HomeSection :to="openRow.to" :link="`Все ${open === 'hits' ? 'хиты' : 'новинки'}`">
    <template #title>
      <div class="hn" role="tablist" aria-label="Товары" @keydown="onKey">
        <h2 v-for="tab in rows" :key="tab.key" class="hn__item" role="presentation">
          <button
            :id="`home-tab-${tab.key}`"
            type="button"
            role="tab"
            class="hn__tab"
            :class="{ 'hn__tab--on': tab.key === open }"
            :aria-selected="tab.key === open"
            :aria-controls="`home-row-${tab.key}`"
            :tabindex="tab.key === open ? undefined : -1"
            @click="show(tab.key)"
          >
            {{ tab.name }}
          </button>
        </h2>
      </div>
    </template>

    <div
      v-for="tab in rows"
      v-show="tab.key === open"
      :id="`home-row-${tab.key}`"
      :key="tab.key"
      role="tabpanel"
      :aria-labelledby="`home-tab-${tab.key}`"
    >
      <HomeProductRow ref="row" :products="tab.products" :placeholders="6">
        <template v-if="withDeal && tab.key === 'hits'" #first>
          <HomeDealTile class="hn__deal" />
        </template>
      </HomeProductRow>
    </div>
  </HomeSection>
</template>

<style scoped>
/* Стили лежат в @layer components — почему, см. docs/SCOPED_STYLES_TAILWIND_LAYERS.md */
@layer components {
  .hn {
    display: flex;
    gap: 18px;
    min-width: 0;
  }

  .hn__item {
    margin: 0;
    font-size: 22px;
    line-height: 1.2;
    letter-spacing: -0.02em;
  }

  /* Нажимать удобно по всем 44px, а строка заголовка от этого не выше */
  .hn__tab {
    position: relative;
    height: 44px;
    margin-block: -9px;
    padding: 0;
    border: none;
    background: none;
    color: var(--muted-foreground);
    font: inherit;
    font-weight: 800;
    letter-spacing: inherit;
    white-space: nowrap;
    cursor: pointer;
    transition: transform 0.12s ease;
  }

  .hn__tab:hover {
    color: var(--primary);
  }

  .hn__tab:active {
    transform: scale(0.97);
  }

  .hn__tab--on,
  .hn__tab--on:hover {
    color: var(--foreground);
  }

  /* Черта под выбранным: одного цвета букв мало */
  .hn__tab--on::after {
    content: '';
    position: absolute;
    right: 0;
    bottom: 3px;
    left: 0;
    height: 3px;
    border-radius: 9px;
    background: var(--primary);
  }

  /* В ряду хитов «Товар дня» шире соседей, на компьютере — в две карточки */
  .hn__deal {
    width: min(268px, 72vw);
    border: 1px solid var(--border);
    border-radius: 20px;
    box-shadow: 0 2px 10px rgb(15 23 42 / 0.06);
  }

  @media (min-width: 1024px) {
    .hn {
      gap: 28px;
    }

    .hn__item {
      font-size: 32px;
      line-height: 1.15;
    }

    .hn__tab {
      height: 48px;
      margin-block: -6px;
    }

    .hn__tab--on::after {
      bottom: -1px;
    }

    .hn__deal {
      width: calc(2 * var(--card) + 12px);
    }
  }
}
</style>
