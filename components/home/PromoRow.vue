<script setup lang="ts">
import type { PosterCard } from '@/utils/bannerPoster'
import { useIntersectionObserver } from '@vueuse/core'
import { sectionSpacingVariants } from '@/lib/variants'

/**
 * Ряд рекламных баннеров на главной: разделы под товарами, бренды под
 * логотипами. С 1024px — по два в строке, а нечётный последний занимает всю
 * строку; уже — лента, которую листают пальцем.
 */
defineProps<{ cards: PosterCard[], label: string }>()

/**
 * Игрушек в разметке с сервера нет, их вставляет браузер, когда ряд близко.
 * Одного `loading="lazy"` мало: на медленной сети такие картинки всё равно
 * качаются раньше скриптов, и страница оживала на 0,3 с позже (замер 29.12.2026).
 * Так же устроена лента скидок (DiscountMosaic).
 */
const near = ref(false)
const { stop } = useIntersectionObserver(useTemplateRef('row'), ([entry]) => {
  if (!entry?.isIntersecting)
    return
  near.value = true
  stop()
}, { rootMargin: '600px 0px' })
</script>

<template>
  <section :aria-label="label" :class="sectionSpacingVariants({ size: 'xs' })">
    <div ref="row" class="promo-row">
      <BannerPoster v-for="card in cards" :key="card.id" :card="card" look="card" :with-toy="near" />
    </div>
  </section>
</template>

<style scoped>
/* Стили лежат в @layer components — почему, см. docs/SCOPED_STYLES_TAILWIND_LAYERS.md */
@layer components {
  /* Край в край экрана, но первая карточка стоит по отступу страницы */
  .promo-row {
    display: flex;
    gap: 12px;
    overflow-x: auto;
    margin-inline: calc(-1 * var(--page-gutter));
    padding-inline: var(--page-gutter);
    scroll-padding-inline: var(--page-gutter);
    scroll-snap-type: x mandatory;
    scrollbar-width: none;
  }

  .promo-row::-webkit-scrollbar {
    display: none;
  }

  .promo-row > * {
    flex: 1 0 min(316px, 81vw);
    scroll-snap-align: start;
  }

  @media (min-width: 1024px) {
    .promo-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
      overflow: visible;
      margin-inline: 0;
      padding-inline: 0;
    }

    .promo-row > :last-child:nth-child(odd) {
      grid-column: 1 / -1;
      --bp-cols: 1440;
    }
  }
}
</style>
