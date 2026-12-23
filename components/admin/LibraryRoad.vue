<script setup lang="ts">
import type { LibraryRoadFacts } from '@/utils/libraryFacts'
import { libraryRoad } from '@/utils/libraryFacts'
import { libraryGlue } from '@/utils/libraryView'

/*
 * «Дорога одного текста» под «Библиотекой» (Claude Design, 23.12.2026): шесть шагов
 * от страницы до итога, четвёртый — ваш. null — ещё грузится.
 */
const props = defineProps<{ road: LibraryRoadFacts | null }>()
const steps = computed(() => libraryRoad(props.road))
</script>

<template>
  <section class="lb-box" aria-label="Дорога одного текста" data-testid="library-road">
    <h2>Дорога одного текста</h2>
    <ol class="lb-road">
      <li v-for="s in steps" :key="s.n" :class="{ 'lb-you': s.you }">
        <i>{{ s.n }}</i><span>{{ libraryGlue(s.text) }}<small v-if="s.note">{{ libraryGlue(s.note) }}</small></span>
      </li>
    </ol>
  </section>
</template>
