<script setup lang="ts">
import type { SceneId } from '@/utils/studio/scene'
import { useStudio } from '@/composables/admin/useBannerStudio'
import { paintScene } from '@/utils/studio/paint'

/**
 * Один вид баннера: виды сайта рисует сам сайт, пост, Stories и листовку —
 * холст. Игрушку и наклейку можно двигать мышью или пальцем.
 */
const props = defineProps<{ id: SceneId }>()
const { composed, art, nudges, nudge } = useStudio()

/** Экран предпросмотра: размер, поле справа и сколько его точек в одной точке сцены (см. Poster.vue). */
const SITE = {
  'hero-l': { look: 'hero', device: 'computer', width: 1440, right: 48, unit: 1344 / 1320 },
  'hero-s': { look: 'hero', device: 'phone', width: 390, right: 16, unit: 1 },
  'card-m': { look: 'card', device: 'computer', width: 712, right: 0, unit: 1 },
  'card-s': { look: 'card', device: 'phone', width: 316, right: 0, unit: 1 },
} as const
const site = computed(() => props.id in SITE ? SITE[props.id as keyof typeof SITE] : null)
const scene = computed(() => composed.value?.scenes[props.id])

const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
watch([canvas, scene, art], () => {
  if (canvas.value && scene.value && art.value)
    paintScene(canvas.value, scene.value, art.value, 800 / scene.value.w)
}, { flush: 'post' })

/** Точка сцены под пальцем. Считаем от правого нижнего угла — оттуда же ставит игрушку сайт. */
function at(event: PointerEvent): [x: number, y: number] {
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const { w, h } = scene.value!
  const { width, right, unit } = site.value ?? { width: w, right: 0, unit: 1 }
  const k = width / box.width
  return [w - ((box.right - event.clientX) * k - right) / unit, h - (box.bottom - event.clientY) * k / unit]
}

let grab: { what: 'toy' | 'mark', x: number, y: number } | null = null
function onDown(event: PointerEvent) {
  if (!scene.value)
    return
  const [x, y] = at(event)
  const { toy, spot, sticker } = scene.value
  const { dx = 0, dy = 0 } = nudges.value[props.id] ?? {}
  if (sticker && Math.hypot(x - spot.x, y - spot.y) < sticker.d / 2)
    grab = { what: 'mark', x: spot.x - x, y: spot.y - y }
  else if (Math.abs(x - toy.x) < toy.w / 2 && Math.abs(y - toy.y) < toy.h / 2)
    grab = { what: 'toy', x: dx - x, y: dy - y }
  // Палец может уйти за край баннера — движения всё равно приходят сюда
  if (grab)
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}
function onMove(event: PointerEvent) {
  if (!grab || !scene.value)
    return
  const [x, y] = at(event)
  const to = { x: grab.x + x, y: grab.y + y }
  nudge(props.id, grab.what === 'mark' ? { mark: to } : { dx: to.x, dy: to.y })
}
</script>

<template>
  <div v-if="composed && scene" class="relative" :data-testid="`studio-${id}`">
    <AdminBannersPreview v-if="site" :card="composed.card" :look="site.look" :device="site.device" />
    <canvas v-else ref="canvas" class="mx-auto block max-h-[70vh] max-w-full rounded-lg ring-1 ring-black/10" />
    <div
      class="absolute inset-0 cursor-grab touch-none active:cursor-grabbing"
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="grab = null"
      @pointercancel="grab = null"
    />
  </div>
</template>
