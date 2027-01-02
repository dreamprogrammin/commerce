<script setup lang="ts">
import type { CategoryMenuItem } from '@/types'
import type { PosterCard } from '@/utils/bannerPoster'
import { useSupabaseStorage } from '@/composables/menuItems/useSupabaseStorage'
import { useRailScroll } from '@/composables/useRailScroll'
import { BUCKET_NAME_CATEGORY } from '@/constants'
import {
  CATEGORY_TILE_TINT_FALLBACK,
  CATEGORY_TILE_TINTS,
} from '@/constants/homePlaceholders'
import { useCategoriesStore } from '@/stores/publicStore/categoriesStore'

/**
 * «Популярные категории»: слайдер баннеров разделов и десять плиток.
 *
 * Телефон и планшет — слайдер сверху, под ним плитки в один ряд, который
 * листают вбок. Компьютер — слайдер слева, плитки справа, все десять на виду.
 * Баннеров нет — плитки во всю ширину.
 *
 * Вкладок над плитками больше нет: те же разделы уже стоят кнопками под
 * поиском. Разметка одна на все ширины, раскладку меняют медиазапросы, поэтому
 * сервер отдаёт блок целиком.
 *
 * Картинки плиток ничем не обрабатываются: у картинки раздела должен быть
 * прозрачный фон (почему не `blend` и не подложка — см. CategoryTile.vue).
 */
defineProps<{ banners: PosterCard[] }>()

/** Плиток на главной: сперва корневые разделы, затем дети первых из них. */
const TILES = 10

const categoriesStore = useCategoriesStore()
const { getVariantUrl } = useSupabaseStorage()
const { railRef, onMouseDown } = useRailScroll()

// menuTree наполняется на сервере через useAsyncData('home-ssr-critical') в
// index.vue; подстраховка на клиенте, если стор пуст.
onMounted(async () => {
  if (!categoriesStore.menuTree.length)
    await categoriesStore.fetchCategoryData()
  void categoriesStore.loadCategoryBlurPlaceholders()
})

const roots = computed<CategoryMenuItem[]>(() =>
  (categoriesStore.menuTree ?? []).filter(c => c.display_in_menu !== false),
)

function imageOf(item: CategoryMenuItem, size: 'sm' | 'md') {
  return item.image_url ? getVariantUrl(BUCKET_NAME_CATEGORY, item.image_url, size) || null : null
}

const tiles = computed(() => {
  // Подкатегория берёт цвет своего раздела
  const pool = [
    ...roots.value.map((item, tint) => ({ item, tint })),
    ...roots.value.flatMap((root, tint) => (root.children ?? []).map(item => ({ item, tint }))),
  ]
  const seen = new Set<string>()
  return pool
    .filter(({ item }) => !seen.has(item.id) && seen.add(item.id))
    .slice(0, TILES)
    .map(({ item, tint }) => {
      const sm = imageOf(item, 'sm')
      const md = imageOf(item, 'md')
      return {
        id: item.id,
        name: item.name,
        href: item.href || `/catalog/${item.slug}`,
        src: sm,
        srcset: sm && md && sm !== md ? `${sm} 400w, ${md} 800w` : undefined,
        tint: CATEGORY_TILE_TINTS[tint % CATEGORY_TILE_TINTS.length] ?? CATEGORY_TILE_TINT_FALLBACK,
      }
    })
})
</script>

<template>
  <HomeSection title="Популярные категории" link="Все категории" to="/catalog/all">
    <div class="hc" :class="{ 'hc--solo': !banners.length }">
      <HomeBannerSlider
        v-if="banners.length"
        v-slot="{ item, ready }"
        :items="banners"
        look="card"
        label="Разделы магазина"
      >
        <BannerPoster :card="item" look="card" :with-toy="ready" />
      </HomeBannerSlider>

      <div ref="railRef" class="hc__tiles" @mousedown="onMouseDown">
        <template v-if="tiles.length">
          <!-- `sizes` — ширина картинки, а не плитки: на телефоне 90px, на
               компьютере до 116. Больше — и браузер возьмёт файл на 800px. -->
          <CategoryTile
            v-for="tile in tiles"
            :key="tile.id"
            class="hc__tile"
            :name="tile.name"
            :href="tile.href"
            :src="tile.src"
            :srcset="tile.srcset"
            sizes="116px"
            :tint="tile.tint"
            :radius="20"
            :min-height="0"
            layout="corner"
            size="md"
            interaction="press"
          />
        </template>
        <template v-else>
          <span v-for="i in TILES" :key="i" class="hc__tile hc__tile--empty" aria-hidden="true" />
        </template>
      </div>
    </div>
  </HomeSection>
</template>

<style scoped>
/* Стили лежат в @layer components — почему, см. docs/SCOPED_STYLES_TAILWIND_LAYERS.md */
@layer components {
  .hc {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
  }

  .hc__tiles {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 136px;
    grid-template-rows: 148px;
    gap: 10px;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scroll-snap-type: x proximity;
    scrollbar-width: none;
    margin-inline: calc(-1 * var(--page-gutter));
    padding-inline: var(--page-gutter);
    scroll-padding-inline: var(--page-gutter);
  }

  .hc__tiles::-webkit-scrollbar {
    display: none;
  }

  .hc__tile {
    scroll-snap-align: start;
  }

  .hc__tile--empty {
    border-radius: 20px;
    background: var(--muted);
  }

  @media (min-width: 1280px) {
    /* Плитки той же высоты, что слайдер вместе с точками и стрелками */
    .hc {
      /* 624px — чтобы «Интерактивные» влезло в плитку буквами не мельче 12px */
      grid-template-columns: minmax(0, 712fr) minmax(624px, 708fr);
      gap: 20px;
    }

    .hc--solo {
      grid-template-columns: minmax(0, 1fr);
    }

    .hc__tiles {
      grid-auto-flow: row;
      grid-auto-columns: auto;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      grid-template-rows: repeat(2, minmax(150px, 1fr));
      gap: 12px;
      overflow: visible;
      margin-inline: 0;
      padding-inline: 0;
    }

    .hc--solo .hc__tiles {
      grid-template-columns: repeat(10, minmax(0, 1fr));
      grid-template-rows: 164px;
    }
  }
}
</style>
