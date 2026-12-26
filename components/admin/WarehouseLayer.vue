<script setup lang="ts">
import type { LibraryDrawing } from '@/utils/libraryArt'

/** Слой сцены «Склад Ухтышки»: рисунок целиком, без привязок к данным (24.12.2026) */
defineProps<{ art: LibraryDrawing, w: number, h: number }>()
</script>

<template>
  <svg v-memo="[art]" class="wh-layer" :width="w" :height="h" :viewBox="`0 0 ${w} ${h}`" aria-hidden="true">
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
  </svg>
</template>
