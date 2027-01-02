<script setup lang="ts" generic="T extends { id: string }">
import { useIntersectionObserver } from '@vueuse/core'
import { BannerTrack } from '@/utils/bannerTrack'

/**
 * Слайдер баннеров — один на все места главной: верхний (`look="hero"`),
 * разделы и бренды (`look="card"`).
 *
 * Листается обычной прокруткой вбок с остановками (scroll-snap), правила — в
 * `utils/bannerTrack.ts`. Что рисовать в слайде, решает слот; `ready` в нём —
 * «до баннера вот-вот долистают, игрушку пора показать».
 *
 * Один баннер — без точек и стрелок. Ни одного — слайдера нет вовсе, это
 * решает тот, кто его ставит.
 */
const props = withDefaults(defineProps<{
  items: T[]
  look: 'hero' | 'card'
  /** Что листаем — для озвучки: «Разделы магазина». */
  label: string
  /** Чья видимость решает, листать ли самому; без него — самого слайдера. */
  seenBy?: HTMLElement | null
}>(), { seenBy: null })

const emit = defineEmits<{ change: [index: number] }>()

const box = useTemplateRef('box')
const rail = useTemplateRef('rail')
const index = ref(0)

/**
 * Игрушки рисуются не все сразу. Верхний слайдер на первом экране: с сервера —
 * только первая, соседняя — за три секунды до показа или как только слайдер
 * тронули. Карточки ниже экрана: сервер отдаёт их без игрушек, две первые
 * вставляются, когда блок уже близко (одного `loading="lazy"` мало — замер
 * 29.12.2026: на медленной сети такие картинки качались раньше скриптов).
 */
const upTo = ref(props.look === 'hero' ? 0 : -1)
const ready = (i: number) => i <= upTo.value
function reach(i: number) {
  upTo.value = Math.max(upTo.value, i)
}

const { stop: stopNear } = useIntersectionObserver(box, ([entry]) => {
  if (!entry?.isIntersecting)
    return
  reach(props.look === 'hero' ? 0 : 1)
  stopNear()
}, { rootMargin: '600px 0px' })

/*
 * Главная удерживается в памяти: ушли со страницы — слайдер не листает, а
 * вернулись — стоит там, где его оставили.
 */
let track: BannerTrack | null = null
function start() {
  if (!box.value || !rail.value)
    return
  track = new BannerTrack(box.value, rail.value, {
    seenBy: props.seenBy,
    onSoon: () => reach(index.value + 1),
    onChange: (i) => {
      index.value = i
      reach(i + 1)
      emit('change', i)
    },
  })
}
function stop() {
  track?.stop()
  track = null
}
useResumableEffect(start, stop)

// Распорка верхнего слайдера приходит сразу после него самого. Без неё он, спрятанный
// под белым листом, листал бы сам вместо тех, что на экране.
watch(() => props.seenBy, () => {
  if (!track)
    return
  stop()
  start()
}, { flush: 'post' })

function onDot(event: MouseEvent) {
  const dot = (event.target as HTMLElement).closest<HTMLElement>('[data-dot]')
  if (dot)
    track?.go(Number(dot.dataset.dot))
}
</script>

<template>
  <section
    ref="box"
    class="bs"
    :class="[`bs--${look}`, { 'bs--one': items.length === 1 }]"
    aria-roledescription="слайдер"
    :aria-label="label"
  >
    <!-- Tab ходит по самим баннерам, лента остановкой быть не должна -->
    <div ref="rail" class="bs__rail" tabindex="-1">
      <div
        v-for="(item, i) in items"
        :key="item.id"
        class="bs__slide"
        role="group"
        :aria-label="`${i + 1} из ${items.length}`"
      >
        <slot :item="item" :index="i" :ready="ready(i)" />
      </div>
    </div>

    <div v-if="items.length > 1" class="bs__bar">
      <!-- Точки показывают, какой баннер открыт. Мышью по ним можно нажать, а
           для клавиатуры и озвучки есть стрелки и сами баннеры. -->
      <div class="bs__dots" aria-hidden="true" @click="onDot">
        <span
          v-for="(item, i) in items"
          :key="item.id"
          class="bs__dot"
          :class="{ 'bs__dot--on': i === index }"
          :data-dot="i"
        />
      </div>
      <button type="button" class="bs__arrow bs__arrow--prev" aria-label="Предыдущий баннер" @click="track?.go(index - 1)">
        <Icon name="lucide:chevron-left" class="size-[22px]" />
      </button>
      <button type="button" class="bs__arrow bs__arrow--next" aria-label="Следующий баннер" @click="track?.go(index + 1)">
        <Icon name="lucide:chevron-right" class="size-[22px]" />
      </button>
    </div>
  </section>
</template>

<style scoped>
/* Стили лежат в @layer components — почему, см. docs/SCOPED_STYLES_TAILWIND_LAYERS.md */
@layer components {
  .bs {
    position: relative;
    min-width: 0;
  }

  .bs__rail {
    display: flex;
    overflow-x: auto;
    overflow-y: hidden;
    overscroll-behavior-x: contain;
    scroll-snap-type: x mandatory;
    scrollbar-width: none;
    outline: none;
  }

  .bs__rail::-webkit-scrollbar {
    display: none;
  }

  /* Мышь держит ленту: остановки мешали бы вести её за рукой */
  .bs__rail[data-drag] {
    scroll-snap-type: none;
    cursor: grabbing;
    user-select: none;
  }

  .bs__slide {
    position: relative;
    flex: none;
    scroll-snap-align: start;
    /* Быстрый взмах — всё равно один баннер, а не три */
    scroll-snap-stop: always;
  }

  .bs__dots {
    display: flex;
    align-items: center;
  }

  /* Точка 8px, а нажать можно по всей высоте полосы: поле вокруг — её же */
  .bs__dot {
    display: grid;
    place-items: center;
    height: 8px;
    padding: 0 3px;
  }

  .bs__dot::before {
    content: '';
    width: 8px;
    height: 8px;
    border-radius: 99px;
    background: var(--bs-dot);
  }

  .bs__dot--on::before {
    width: 22px;
    background: var(--bs-dot-on);
  }

  .bs__arrow {
    display: none;
    place-items: center;
    border: none;
    cursor: pointer;
    transition:
      transform 0.12s ease,
      opacity 0.12s ease;
  }

  .bs__arrow:active {
    transform: scale(0.92);
  }

  /* ─── Верхний: во всю ширину, рамку и высоту задаёт Hero.vue ───────────── */
  .bs--hero {
    --bs-dot: rgb(255 255 255 / 0.5);
    --bs-dot-on: #fff;
    position: absolute;
    inset: 0;
  }

  .bs--hero .bs__rail,
  .bs--hero .bs__slide {
    height: 100%;
  }

  .bs--hero .bs__slide {
    width: 100%;
  }

  /* Полоса с точками повторяет поля страницы и сама нажатий не ловит. На
     телефоне игрушка занимает весь низ слайда, свободно только над фразой. */
  .bs--hero .bs__bar {
    position: absolute;
    inset: 0;
    padding: calc(clamp(6px, 1.7vh, 14px) + env(safe-area-inset-top))
      calc(max(0px, (100% - 96rem) / 2) + var(--page-gutter) - 3px) 0;
    pointer-events: none;
  }

  /* Планшет и шире: игрушка справа, под фразой есть место */
  @media (min-width: 640px) {
    .bs--hero .bs__bar {
      display: flex;
      align-items: flex-end;
      padding-block: 0 var(--sheet, 0px);
    }

    .bs--hero .bs__dot {
      align-items: end;
      height: 44px;
      padding-bottom: 12px;
    }
  }

  /* ─── Карточки ──────────────────────────────────────────────────────────── */
  .bs--card {
    --bs-dot: #cfd6e2;
    --bs-dot-on: var(--primary);
  }

  /* Край в край экрана, но первая карточка стоит по полю страницы, а справа
     выглядывает следующая: видно, что можно листать */
  .bs--card .bs__rail {
    gap: 12px;
    margin-inline: calc(-1 * var(--page-gutter));
    padding-inline: var(--page-gutter);
    scroll-padding-inline: var(--page-gutter);
  }

  .bs--card .bs__slide {
    width: min(316px, 81vw);
  }

  .bs--card .bs__slide:only-child {
    width: 100%;
  }

  .bs--card .bs__bar {
    display: flex;
    justify-content: center;
    margin-top: 12px;
  }

  /* Рамка фокуса — внутрь: снаружи её срезает край ленты */
  .bs--card :deep(a.bp--card:focus-visible .bp__stage) {
    outline-offset: -6px;
  }

  @media (min-width: 640px) {
    .bs--card .bs__slide {
      width: 520px;
    }

    /* Одна карточка во всю строку — шире, но не выше, чем были бы две */
    .bs--card .bs__slide:only-child {
      --bp-cols: 1000;
    }
  }

  @media (min-width: 1024px) {
    .bs__arrow {
      display: grid;
    }

    /* Стрелки — на полях, у самого края окна: там нет ни фразы, ни игрушки */
    .bs--hero .bs__arrow {
      position: absolute;
      top: calc(50% + (var(--bp-top, 0px) - var(--sheet, 0px)) / 2);
      width: 44px;
      height: 72px;
      margin-top: -36px;
      background: rgb(0 0 0 / 0.16);
      color: #fff;
      pointer-events: auto;
    }

    .bs--hero .bs__arrow:hover {
      background: rgb(0 0 0 / 0.26);
    }

    .bs--hero .bs__arrow--prev {
      left: 0;
      border-radius: 0 22px 22px 0;
    }

    .bs--hero .bs__arrow--next {
      right: 0;
      border-radius: 22px 0 0 22px;
    }

    .bs--hero .bs__dot {
      cursor: pointer;
      pointer-events: auto;
    }

    /* Под карточками слева точки, справа стрелки */
    .bs--card .bs__bar {
      justify-content: flex-start;
      gap: 8px;
    }

    .bs--card .bs__dots {
      margin-right: auto;
      margin-left: -3px;
    }

    .bs--card .bs__dot {
      height: 44px;
      cursor: pointer;
    }

    .bs--card .bs__arrow {
      width: 44px;
      height: 44px;
      border: 1px solid var(--border);
      border-radius: 99px;
      background: #fff;
      color: var(--primary);
    }

    .bs--card .bs__arrow:hover {
      background: var(--brand-surface);
    }
  }

  /* Рядом с плитками: карточка одна во всю колонку */
  @media (min-width: 1280px) {
    .bs--card .bs__rail {
      gap: 16px;
      margin-inline: 0;
      padding-inline: 0;
      scroll-padding-inline: 0;
      border-radius: 28px;
    }

    .bs--card .bs__slide {
      width: 100%;
    }

    .bs--card .bs__slide:only-child {
      --bp-cols: 712;
    }

    /* Один баннер — полосы под ним нет, и он тянется до низа плиток */
    .bs--card.bs--one :is(.bs__rail, .bs__slide),
    .bs--card.bs--one :deep(:is(.bp, .bp__frame, .bp__stage)) {
      height: 100%;
      aspect-ratio: auto;
    }
  }
}
</style>
