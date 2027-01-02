<script setup lang="ts">
import type { BaseProduct, ProductWithGallery } from '@/types'
import { useRailScroll } from '@/composables/useRailScroll'

/**
 * Ряд товаров главной: один ряд вбок. Пальцем и тачпадом листает браузер, на
 * компьютере есть стрелки; товары встают ровно до края: шесть в ряд, в окне
 * уже 1280px — пять.
 *
 * `placeholders` — серые заготовки той же высоты, пока товары едут.
 */
withDefaults(defineProps<{
  products: (BaseProduct | ProductWithGallery)[]
  placeholders?: number
}>(), { placeholders: 0 })

const { railRef, atStart, atEnd, syncEdges, nudge, onMouseDown } = useRailScroll()
// Удержанная страница: при возврате лента стоит там, где её оставили
onActivated(syncEdges)
defineExpose({ syncEdges })
</script>

<template>
  <div class="hp">
    <div ref="railRef" class="hp__rail" @scroll.passive="syncEdges" @mousedown="onMouseDown">
      <slot name="first" />
      <template v-if="products.length">
        <!-- h-auto: со своим h-full карточка не тянется за соседней, у которой есть строка с отзывами -->
        <ProductCard v-for="product in products" :key="product.id" :product="(product as BaseProduct)" class="hp__item h-auto!" />
      </template>
      <template v-else>
        <span v-for="i in placeholders" :key="i" class="hp__item hp__item--empty" aria-hidden="true" />
      </template>
    </div>
    <button v-show="!atStart" type="button" class="hp__arrow hp__arrow--prev" aria-label="Предыдущие товары" @click="nudge(-1)">
      <Icon name="lucide:chevron-left" class="size-[22px]" />
    </button>
    <button v-show="!atEnd" type="button" class="hp__arrow hp__arrow--next" aria-label="Следующие товары" @click="nudge(1)">
      <Icon name="lucide:chevron-right" class="size-[22px]" />
    </button>
  </div>
</template>

<style scoped>
/* Стили лежат в @layer components — почему, см. docs/SCOPED_STYLES_TAILWIND_LAYERS.md */
@layer components {
  .hp {
    position: relative;
  }

  /* Край в край экрана, но первый товар стоит по полю страницы. Поля сверху и
     снизу — под тень карточек: лента с прокруткой режет всё, что за её краем. */
  .hp__rail {
    /* Телефон: почти два товара — край второго подсказывает, что ряд листается */
    --card: clamp(164px, 48.7vw, 208px);
    display: flex;
    gap: 10px;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scroll-snap-type: x proximity;
    scrollbar-width: none;
    margin: -4px calc(-1 * var(--page-gutter)) -8px;
    padding: 4px var(--page-gutter) 8px;
    scroll-padding-inline: var(--page-gutter);
  }

  .hp__rail::-webkit-scrollbar {
    display: none;
  }

  .hp__rail > :slotted(*),
  .hp__item {
    flex: none;
    min-width: 0;
    scroll-snap-align: start;
  }

  .hp__item {
    width: var(--card);
  }

  /* Высота карточки товара — её ширина (квадратное фото) и ещё 155px */
  .hp__item--empty {
    padding-bottom: 155px;
    border-radius: 20px;
    background: var(--muted);
  }

  .hp__item--empty::before {
    content: '';
    display: block;
    padding-top: 100%;
  }

  .hp__arrow {
    display: none;
    place-items: center;
    position: absolute;
    /* по середине фото */
    top: 34%;
    z-index: 3;
    width: 44px;
    height: 44px;
    margin-top: -22px;
    border: none;
    border-radius: 99px;
    background: #fff;
    color: var(--primary);
    box-shadow: 0 6px 20px rgb(15 23 42 / 0.18);
    cursor: pointer;
    transition: transform 0.12s ease;
  }

  .hp__arrow:hover {
    background: var(--brand-surface);
  }

  .hp__arrow:active {
    transform: scale(0.92);
  }

  .hp__arrow--prev {
    left: -18px;
  }

  .hp__arrow--next {
    right: -18px;
  }

  @media (min-width: 640px) {
    .hp__rail {
      gap: 12px;
    }
  }

  @media (min-width: 1024px) {
    .hp__rail {
      --in-row: 5;
      --card: calc((100% - (var(--in-row) - 1) * 12px) / var(--in-row));
      margin-inline: 0;
      padding-inline: 0;
      scroll-padding-inline: 0;
    }

    .hp__arrow {
      display: grid;
    }

    /* v-show прячет через style, а display выше — классом: победит style */
  }

  @media (min-width: 1280px) {
    .hp__rail {
      --in-row: 6;
    }
  }
}
</style>
