<script setup lang="ts">
import type { PosterCard } from '@/utils/bannerPoster'
import { useElementSize } from '@vueuse/core'

/**
 * Баннер в настоящую величину, уменьшенный под свободное место: в админке он
 * ровно такой, каким его увидит покупатель.
 */
const props = defineProps<{ card: PosterCard, look: 'hero' | 'card', device: 'phone' | 'computer' }>()

/** Видимая часть: у слайда — без полосы, которую закрывает белый лист. */
const SCREENS = {
  hero: { phone: [390, 505], computer: [1440, 662] },
  card: { phone: [316, 196], computer: [712, 296] },
} as const

const size = computed(() => SCREENS[props.look][props.device])

const box = useTemplateRef('box')
const { width } = useElementSize(box)
</script>

<template>
  <div
    ref="box"
    class="relative w-full overflow-hidden"
    :class="{ 'rounded-lg': look === 'hero' }"
    :style="{ aspectRatio: `${size[0]} / ${size[1]}` }"
  >
    <div
      class="screen"
      inert
      :style="{
        'width': `${size[0]}px`,
        'height': `${size[1]}px`,
        'transform': `scale(${width / size[0]})`,
        '--page-gutter': device === 'phone' ? '16px' : '48px',
        '--bp-top': device === 'phone' ? '0px' : '74px',
      }"
    >
      <BannerPoster :card="card" :look="look" :link="false" />
    </div>
  </div>
</template>

<style scoped>
@layer components {
  .screen {
    position: absolute;
    top: 0;
    left: 0;
    transform-origin: 0 0;
  }

  /* Ширину страницы задаёт окно админки, а здесь она — ширина предпросмотра */
  .screen :deep(.app-container) {
    max-width: none;
  }
}
</style>
