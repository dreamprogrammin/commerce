<script setup lang="ts">
import type { SlideRow } from '@/types'
import type { PosterCard } from '@/utils/bannerPoster'
import { useSwipe } from '@vueuse/core'
import { useSupabaseStorage } from '@/composables/menuItems/useSupabaseStorage'
import { BUCKET_NAME_SLIDES } from '@/constants'

/**
 * Полноэкранный герой главной (Homepage.dc.html: секция HERO).
 *
 * Отличие от CommonAppCarousel: тот рисует «подглядывающую» карточку со
 * стрелками (basis-4/5, aspect-21/9). Здесь — full-bleed кроссфейд с
 * точечной пагинацией и автоплеем 6с.
 *
 * Раскладка через CSS-медиазапросы (а не JS), чтобы SSR сразу отдавал верную
 * разметку и на телефоне не мелькал десктопный герой:
 *   • < 1024px — position:fixed за листом контента (лист наезжает сверху);
 *   • ≥ 1024px — обычный relative-герой, шапка-overlay поверх него.
 * Порог 1024 совпадает с lg-разделением шапки в layouts/Home.vue.
 *
 * Слайд бывает двух видов: живой баннер (`posters`, рисует BannerPoster) и
 * готовая картинка (`slides`). Баннеры идут первыми.
 *
 * Конвейер изображений скопирован из AppCarousel: art-directed <picture>
 * (мобильный источник < 768px) + LQIP-подложка из blur_placeholder.
 */
const props = withDefaults(
  defineProps<{
    posters?: PosterCard[]
    slides?: SlideRow[] | null
    isLoading?: boolean
    error?: Error | null
    autoplay?: boolean
  }>(),
  { posters: () => [], autoplay: true },
)

const { getVariantUrlWide } = useSupabaseStorage()

const AUTOPLAY_MS = 6000

function slideUrl(imageUrl: string | null, size: 'sm' | 'md' | 'lg'): string | null {
  if (!imageUrl || imageUrl.startsWith('http'))
    return imageUrl
  return getVariantUrlWide(BUCKET_NAME_SLIDES, imageUrl, size)
}

function buildSrcset(imageUrl: string | null): string | undefined {
  if (!imageUrl || imageUrl.startsWith('http'))
    return undefined
  const parts: string[] = []
  const sm = slideUrl(imageUrl, 'sm')
  const md = slideUrl(imageUrl, 'md')
  const lg = slideUrl(imageUrl, 'lg')
  if (sm)
    parts.push(`${sm} 640w`)
  if (md)
    parts.push(`${md} 1280w`)
  if (lg)
    parts.push(`${lg} 1920w`)
  return parts.length ? parts.join(', ') : undefined
}

const processed = computed(() => {
  if (!props.slides || !Array.isArray(props.slides))
    return []
  return props.slides.map((slide) => {
    const desktopUrl = slideUrl(slide.image_url, 'lg')
    const mobileUrl = slide.image_url_mobile
      ? slideUrl(slide.image_url_mobile, 'md')
      : desktopUrl
    return {
      id: slide.id,
      title: slide.title,
      alt: slide.alt_text || slide.title || 'Слайд',
      href: slide.cta_link || slide.link_url || '',
      external: !!(slide.cta_link || slide.link_url || '').startsWith('http'),
      blur: slide.blur_placeholder,
      desktopUrl,
      desktopSrcset: buildSrcset(slide.image_url),
      mobileUrl,
      mobileSrcset: buildSrcset(slide.image_url_mobile || slide.image_url),
    }
  })
})

const items = computed(() => [
  ...props.posters.map(poster => ({ id: poster.id, poster, picture: null })),
  ...processed.value.map(picture => ({ id: picture.id, poster: null, picture })),
])

const showSkeleton = computed(
  () => props.isLoading && items.value.length === 0,
)

const active = ref(0)
const loadedIds = reactive(new Set<string>())
function onLoaded(id: string) {
  loadedIds.add(id)
}

watch(
  () => items.value.length,
  (len) => {
    if (active.value >= len)
      active.value = 0
  },
)

/**
 * Сколько первых слайдов нарисовано. Следующий готовится на полпути к своему
 * показу, а не сразу: его не видно, а сеть в это время нужна товарам.
 */
const drawn = ref(1)

/** Слайд выбран рукой — дальше сами не листаем: человек уже смотрит, что хотел. */
let chosen = false

function goTo(i: number) {
  chosen = true
  stop()
  drawn.value = items.value.length
  active.value = (i + items.value.length) % items.value.length
}

const root = useTemplateRef('root')
useSwipe(root, {
  onSwipeEnd(_, direction) {
    if (items.value.length > 1 && (direction === 'left' || direction === 'right'))
      goTo(active.value + (direction === 'left' ? 1 : -1))
  },
})

// --- автоплей ---
let timer: ReturnType<typeof setInterval> | null = null
let prepared = false
const paused = ref(false)

/** Шаги чередуются: подготовить следующий слайд — показать его. */
function tick() {
  const len = items.value.length
  if (len < 2 || paused.value)
    return
  prepared = !prepared
  if (prepared)
    drawn.value = Math.max(drawn.value, active.value + 2)
  else
    active.value = (active.value + 1) % len
}

function start() {
  stop()
  // Ушли со страницы нажатием на слайд — курсор и фокус остались «на нём»
  paused.value = false
  prepared = false
  if (props.autoplay && !chosen && !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    timer = setInterval(tick, AUTOPLAY_MS / 2)
}

function stop() {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
}

function onVisibility() {
  paused.value = document.hidden
}

/*
 * Автопрокрутка останавливается на время ухода со страницы. Главная
 * удерживается в памяти, и без этого слайды продолжали бы меняться, пока
 * человек в каталоге, — он вернулся бы не на тот слайд, с которого уходил.
 */
useResumableEffect(start, stop)

onMounted(() => {
  document.addEventListener('visibilitychange', onVisibility)
})

onUnmounted(() => {
  // Остановкой автопрокрутки владеет useResumableEffect — здесь только слушатель.
  document.removeEventListener('visibilitychange', onVisibility)
})
</script>

<template>
  <section
    ref="root"
    class="home-hero"
    aria-label="Главные предложения"
    :style="{ background: items[active]?.poster?.design.bg }"
    @mouseenter="paused = true"
    @mouseleave="paused = false"
    @focusin="paused = true"
    @focusout="paused = false"
  >
    <!-- скелетон / пустое состояние: просто нейтральный фон героя -->
    <div v-if="showSkeleton" class="home-hero__skeleton" />

    <template v-else>
      <div
        v-for="(item, i) in items"
        :key="item.id"
        class="home-hero__slide"
        :class="{ 'home-hero__slide--active': i === active }"
        :inert="i !== active"
      >
        <template v-if="i < drawn">
          <BannerPoster v-if="item.poster" :card="item.poster" look="hero" :eager="i === 0" />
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
            <picture>
              <source
                v-if="item.picture.mobileSrcset"
                media="(max-width: 767px)"
                :srcset="item.picture.mobileSrcset"
                sizes="100vw"
              >
              <img
                v-if="item.picture.desktopUrl"
                :src="item.picture.desktopUrl"
                :srcset="item.picture.desktopSrcset"
                sizes="100vw"
                :alt="item.picture.alt"
                class="home-hero__img"
                :fetchpriority="i === 0 ? 'high' : 'auto'"
                :loading="i === 0 ? 'eager' : 'lazy'"
                decoding="async"
                @load="onLoaded(item.id)"
                @error="onLoaded(item.id)"
              >
            </picture>
          </component>
        </template>
      </div>

      <!-- точки -->
      <div v-if="items.length > 1" class="home-hero__dots">
        <button
          v-for="(item, i) in items"
          :key="`dot-${item.id}`"
          type="button"
          class="home-hero__dot"
          :class="{ 'home-hero__dot--active': i === active }"
          :aria-label="`Слайд ${i + 1}`"
          :aria-current="i === active ? 'true' : undefined"
          @click="goTo(i)"
        />
      </div>
    </template>
  </section>
</template>

<style scoped>
/* Стили ниже намеренно лежат в @layer components.

   Scoped-стиль в SFC по умолчанию компилируется ВНЕ слоёв, а утилиты
   Tailwind живут в @layer utilities. Беслойное правило бьёт слой независимо
   от специфичности, поэтому свой класс молча отменял бы утилиту на том же
   элементе (так на проекте умирали `hidden`, `lg:flex` и `gap-[...]`).

   Внутри слоя порядок нормальный: components объявлен раньше utilities, и
   утилита всегда перебивает класс. Значит раскладку можно править классом
   в разметке, не трогая этот блок.

   Подробности и порядок слоёв: docs/SCOPED_STYLES_TAILWIND_LAYERS.md */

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
    /* вверх-вниз листается страница, вбок — слайды */
    touch-action: pan-y;
    /* сколько героя закрывает белый лист (.home-content) — см. pages/index.vue */
    --sheet: 18px;
    --bp-bottom: var(--sheet);
  }

  .home-hero__skeleton {
    position: absolute;
    inset: 0;
    background: #dfe7ee;
  }

  /* Новый слайд проявляется поверх прежнего, а прежний гаснет, когда его уже
     не видно: гаснут оба сразу — и на середине просвечивал бы фон. */
  .home-hero__slide {
    position: absolute;
    inset: 0;
    z-index: 1;
    opacity: 0;
    transition: opacity 0s 0.7s;
  }

  .home-hero__slide--active {
    z-index: 2;
    opacity: 1;
    transition: opacity 0.7s ease;
  }

  @media (prefers-reduced-motion: reduce) {
    .home-hero__slide {
      transition: none;
    }
  }

  .home-hero__picture {
    position: absolute;
    inset: 0;
    display: block;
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

  .home-hero__dots {
    position: absolute;
    left: 50%;
    bottom: calc(var(--sheet) + 2px);
    z-index: 6;
    display: flex;
    padding: 0 4px;
    transform: translateX(-50%);
  }

  /* Подложка: точки стоят поверх игрушки, на светлой их не видно */
  .home-hero__dots::before {
    content: '';
    position: absolute;
    inset: 5px 0;
    border-radius: 99px;
    background: rgb(0 0 0 / 0.18);
  }

  /* Кнопка больше точки: в девять пикселей пальцем не попасть (WCAG — от 24) */
  .home-hero__dot {
    position: relative;
    display: grid;
    place-items: center;
    height: 28px;
    padding: 0 7.5px;
    border: none;
    background: none;
    cursor: pointer;
  }

  .home-hero__dot::before {
    content: '';
    width: 9px;
    height: 9px;
    border-radius: 99px;
    background: rgb(255 255 255 / 0.6);
    transition: all 0.25s ease;
  }

  .home-hero__dot--active::before {
    width: 26px;
    background: #fff;
  }

  @media (min-width: 1024px) {
    .home-hero {
      position: relative;
      height: clamp(560px, 80vh, 760px);
      --sheet: clamp(36px, 4vw, 60px);
      /* под шапку, она лежит поверх героя */
      --bp-top: 74px;
    }

    /* над кнопкой «Перейти к покупкам»: она торчит из листа на 19px */
    .home-hero__dots {
      bottom: calc(var(--sheet) + 22px);
    }
  }
}
</style>
