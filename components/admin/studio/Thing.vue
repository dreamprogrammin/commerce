<script setup lang="ts">
import type { StudioDrawing, StudioThingName } from '@/utils/studio/studioArt'
import { STUDIO_ART } from '@/utils/studio/studioArt'

/** Вещь мастерской: мольберт, стол, листок, инструмент. Рисунки — в utils/studio/studioArt.ts. */
const props = defineProps<{
  name: StudioThingName
  /** Растянуть под место: стол и полочка разной ширины. */
  stretch?: boolean
}>()
const art = computed<StudioDrawing>(() => STUDIO_ART[props.name])
</script>

<template>
  <svg class="sb-art" :viewBox="`0 0 ${art.w} ${art.h}`" :preserveAspectRatio="stretch ? 'none' : undefined" aria-hidden="true">
    <path v-for="(p, i) in art.paths" :key="i" :d="p.d" :fill="p.fill" :stroke="p.stroke" :stroke-width="p.width" :opacity="p.opacity" :transform="p.transform" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
</template>
