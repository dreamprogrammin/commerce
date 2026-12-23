<script setup lang="ts">
import type { LibraryThingName, LibraryThingOptions } from '@/utils/libraryArt'
import { libraryDraw } from '@/utils/libraryArt'

/*
 * Вещь из «Библиотеки Ухтышки» — макет LibraryThing.dc.html (Claude Design, 23.12.2026):
 * полка, книга, труба, капсула, тележка, лифт, кресло… по имени. Рисунок w × h,
 * на странице растягивается под своё место. Полка с сотней книг — десяток путей.
 */
const props = defineProps<{
  name: LibraryThingName
  /** Поле рисунка, а не размер на экране */
  w: number
  h: number
  /** Насколько полна полка, что на тележке, который час — LibraryThingOptions */
  options?: LibraryThingOptions
}>()

const id = useId()
// Доска перерисовывается каждый шаг, и options — каждый раз новый объект. Рисунок
// считаем заново, только когда поменялось содержимое
const key = computed(() => JSON.stringify([props.name, props.w, props.h, props.options ?? {}]))
const art = computed(() => {
  const [name, w, h, options] = JSON.parse(key.value) as [LibraryThingName, number, number, LibraryThingOptions]
  return { box: `0 0 ${w} ${h}`, ...libraryDraw(name, { w, h, id, ...options }) }
})
</script>

<template>
  <svg v-memo="[art]" :viewBox="art.box" class="block h-full w-full overflow-visible font-sans" aria-hidden="true">
    <linearGradient v-for="g in art.gradients" :id="g.id" :key="g.id" x1="0" y1="0" x2="0" y2="1">
      <stop v-for="([at, color, alpha], i) in g.stops" :key="i" :offset="at" :stop-color="color" :stop-opacity="alpha" />
    </linearGradient>
    <path
      v-for="(p, i) in art.paths"
      :key="i"
      :d="p.d"
      :fill="p.fill"
      :stroke="p.stroke"
      :stroke-width="p.width"
      stroke-linecap="round"
      stroke-linejoin="round"
      :opacity="p.opacity"
      :transform="p.transform"
    />
    <text v-for="(t, i) in art.texts" :key="i" :transform="t.transform" text-anchor="middle" :font-size="t.size" :font-weight="t.weight" :fill="t.fill">{{ t.value }}</text>
  </svg>
</template>
