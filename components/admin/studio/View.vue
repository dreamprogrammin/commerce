<script setup lang="ts">
import type { TuneGroup } from '@/composables/admin/useStudioRoom'
import type { SceneId } from '@/utils/studio/scene'
import { useStudio } from '@/composables/admin/useBannerStudio'
import { paintScene } from '@/utils/studio/paint'
import { SHOTS } from '@/utils/studio/sets'
import { shotOf } from '@/utils/studio/stage'

/**
 * Один вид баннера: виды сайта рисует сам сайт, пост, Stories и листовку —
 * холст. Игрушку и наклейку можно двигать мышью или пальцем, а нажатие без
 * движения открывает настройки того, на что нажали.
 */
const props = defineProps<{ id: SceneId }>()
const emit = defineEmits<{ pick: [group: TuneGroup] }>()
const { composed, art, nudges, nudge, moves, move, picked } = useStudio()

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

/** Сдвинули меньше — просто нажали. */
const TAP = 4
let grab: { what: 'toy' | 'mark', x: number, y: number } | { what: 'crew', n: number, x: number, y: number } | null = null
/** Точек места в одной точке листа. */
const sheetScale = () => scene.value!.toy.w / SHOTS[shotOf(props.id)].w
let tap: { x: number, y: number, group: TuneGroup } | null = null
function onDown(event: PointerEvent) {
  if (!scene.value)
    return
  const [x, y] = at(event)
  const { toy, toys, spot, sticker, lines } = scene.value
  // На сцене берём ту, что под пальцем и ближе всех
  const held = toys?.find(t => Math.abs(x - t.x) < t.w / 2 && Math.abs(y - t.y) < t.h / 2)
  const { dx = 0, dy = 0 } = nudges.value[props.id] ?? {}
  if (sticker && Math.hypot(x - spot.x, y - spot.y) < sticker.d / 2) {
    grab = { what: 'mark', x: spot.x - x, y: spot.y - y }
  }
  else if (held) {
    const at = moves.value[shotOf(props.id)]?.[held.n]
    picked.value = held.n
    grab = { what: 'crew', n: held.n, x: (at?.dx ?? 0) * sheetScale() - x, y: (at?.dy ?? 0) * sheetScale() - y }
  }
  else if (!toys && Math.abs(x - toy.x) < toy.w / 2 && Math.abs(y - toy.y) < toy.h / 2) {
    grab = { what: 'toy', x: dx - x, y: dy - y }
  }
  const onWords = lines.some(l => y > l.y - l.size && y < l.y + l.size * 0.2 && x > l.x - 8 && x < l.x + l.text.length * l.size * 0.62)
  // Соседок главной меняют в «Сцене», саму главную — в «Игрушке»
  const group: TuneGroup | null = grab?.what === 'mark' ? 'look' : onWords ? 'words' : held?.n ? 'stage' : grab ? 'toy' : null
  tap = group && { x: event.clientX, y: event.clientY, group }
  // Палец может уйти за край баннера — движения всё равно приходят сюда
  if (grab)
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}
function onMove(event: PointerEvent) {
  if (tap && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) >= TAP)
    tap = null
  if (!grab || tap || !scene.value)
    return
  const [x, y] = at(event)
  const to = { x: grab.x + x, y: grab.y + y }
  if (grab.what === 'crew')
    return move(shotOf(props.id), grab.n, { dx: to.x / sheetScale(), dy: to.y / sheetScale() })
  nudge(props.id, grab.what === 'mark' ? { mark: to } : { dx: to.x, dy: to.y })
}
function onUp() {
  if (tap)
    emit('pick', tap.group)
  grab = tap = null
}
</script>

<template>
  <div v-if="composed && scene" class="sb-view" :data-testid="`studio-${id}`">
    <AdminBannersPreview v-if="site" :card="composed.card" :look="site.look" :device="site.device" />
    <canvas v-else ref="canvas" />
    <div class="sb-grab" @pointerdown="onDown" @pointermove="onMove" @pointerup="onUp" @pointercancel="grab = tap = null" />
  </div>
</template>
