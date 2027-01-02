<script setup lang="ts">
import type { SlideRow } from '@/types'
import type { PosterCard } from '@/utils/bannerPoster'
import { useSupabaseStorage } from '@/composables/menuItems/useSupabaseStorage'
import { BUCKET_NAME_SLIDES } from '@/constants'

/**
 * Верхний слайдер главной: во всю ширину, снизу на него наезжает белый лист.
 *
 * Слайд бывает двух видов: живой баннер (`posters`, рисует BannerPoster) и
 * готовая картинка (`slides`, раздел «Слайды»). Баннеры идут первыми. Как
 * листается — в BannerSlider.
 *
 * Раскладка — медиазапросами, а не JS, чтобы сервер сразу отдавал верную:
 *   • < 1024px — слайдер прибит к экрану, лист едет поверх него;
 *   • ≥ 1024px — обычный блок, шапка лежит поверх.
 */
const props = withDefaults(
  defineProps<{
    posters?: PosterCard[]
    slides?: SlideRow[] | null
    isLoading?: boolean
  }>(),
  { posters: () => [] },
)

const { getVariantUrlWide } = useSupabaseStorage()

function slideUrl(imageUrl: string | null, size: 'sm' | 'md' | 'lg'): string | null {
  if (!imageUrl || imageUrl.startsWith('http'))
    return imageUrl
  return getVariantUrlWide(BUCKET_NAME_SLIDES, imageUrl, size)
}

function buildSrcset(imageUrl: string | null): string | undefined {
  if (!imageUrl || imageUrl.startsWith('http'))
    return undefined
  const steps = [['sm', 640], ['md', 1280], ['lg', 1920]] as const
  return steps
    .map(([size, width]) => [slideUrl(imageUrl, size), width])
    .filter(([url]) => url)
    .map(([url, width]) => `${url} ${width}w`)
    .join(', ') || undefined
}

const items = computed(() => [
  ...props.posters.map(poster => ({ id: poster.id, poster, picture: null })),
  ...(props.slides ?? []).map((slide) => {
    const href = slide.cta_link || slide.link_url || ''
    return {
      id: slide.id,
      poster: null,
      picture: {
        alt: slide.alt_text || slide.title || 'Слайд',
        href,
        external: href.startsWith('http'),
        blur: slide.blur_placeholder,
        src: slideUrl(slide.image_url, 'lg'),
        srcset: buildSrcset(slide.image_url),
        mobileSrcset: buildSrcset(slide.image_url_mobile || slide.image_url),
      },
    }
  }),
])

const active = ref(0)
const loadedIds = reactive(new Set<string>())
const spacer = useTemplateRef('spacer')
</script>

<template>
  <!-- Фон — цвет открытого баннера: его видно, когда ленту оттянули за край -->
  <div
    v-if="items.length || isLoading"
    class="home-hero"
    :style="{ background: items[active]?.poster?.design.bg }"
  >
    <HomeBannerSlider
      v-if="items.length"
      v-slot="{ item, index, ready }"
      :items="items"
      look="hero"
      label="Главные предложения"
      :seen-by="spacer"
      @change="active = $event"
    >
      <BannerPoster v-if="item.poster" :card="item.poster" look="hero" :eager="index === 0" :with-toy="ready" />
      <component
        :is="item.picture.href ? 'a' : 'div'"
        v-else
        :href="item.picture.href || undefined"
        :target="item.picture.external ? '_blank' : undefined"
        :rel="item.picture.external ? 'noopener' : undefined"
        class="home-hero__picture"
      >
        <img
          v-if="item.picture.blur && !loadedIds.has(item.id)"
          :src="item.picture.blur"
          alt=""
          class="home-hero__lqip"
        >
        <picture v-if="ready">
          <source
            v-if="item.picture.mobileSrcset"
            media="(max-width: 767px)"
            :srcset="item.picture.mobileSrcset"
            sizes="100vw"
          >
          <img
            v-if="item.picture.src"
            :src="item.picture.src"
            :srcset="item.picture.srcset"
            sizes="100vw"
            :alt="item.picture.alt"
            class="home-hero__img"
            :fetchpriority="index === 0 ? 'high' : 'auto'"
            :loading="index === 0 ? 'eager' : 'lazy'"
            decoding="async"
            @load="loadedIds.add(item.id)"
            @error="loadedIds.add(item.id)"
          >
        </picture>
      </component>
    </HomeBannerSlider>
  </div>

  <!-- Место под прибитым к экрану слайдером. По ней же слайдер узнаёт, видно ли
       его: сам он «на экране» всегда, просто под белым листом. -->
  <div v-if="items.length || isLoading" ref="spacer" class="home-hero-spacer" aria-hidden="true" />
</template>

<style scoped>
/* Стили лежат в @layer components — почему, см. docs/SCOPED_STYLES_TAILWIND_LAYERS.md */
@layer components {
  .home-hero {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    height: min(62vh, 540px);
    overflow: hidden;
    background: #dfe7ee;
    z-index: 0;
    /* сколько слайда закрывает белый лист (.home-content) — см. pages/index.vue */
    --sheet: 18px;
    --bp-bottom: var(--sheet);
  }

  .home-hero-spacer {
    height: min(62vh, 540px);
  }

  /* Обрезка — ради размытой заготовки: она шире слайда и ложилась полосой на
     край соседнего баннера, пока картинка грузится */
  .home-hero__picture {
    position: absolute;
    inset: 0;
    display: block;
    overflow: hidden;
  }

  .home-hero__lqip {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    filter: blur(24px);
    transform: scale(1.1);
  }

  .home-hero__img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  @media (min-width: 1024px) {
    .home-hero {
      position: relative;
      /* Слайд, кнопки под ним и вопрос о возрасте — вместе не выше окна */
      height: clamp(470px, 100vh - 293px, 640px);
      --sheet: clamp(36px, 4vw, 60px);
      /* под шапку, она лежит поверх слайда */
      --bp-top: 74px;
    }

    .home-hero-spacer {
      display: none;
    }
  }
}
</style>
