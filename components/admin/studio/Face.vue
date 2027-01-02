<script setup lang="ts">
import { useStudio } from '@/composables/admin/useBannerStudio'
import { focusOf } from '@/utils/studio/tricks/kit'

/** Где у игрушки лицо: туда смотрят лупа, луч и настоящая половина. Программа угадывает не всегда, а показать — одно нажатие. */
const { look, hero } = useStudio()

const spot = computed(() => {
  const [w, h] = hero.value!.size
  return focusOf({ w, h }, { ...look.twist, face: look.face })
})
function put(x: number, y: number) {
  const inside = (n: number) => Math.min(0.95, Math.max(0.05, n))
  look.face = [inside(x), inside(y), spot.value[2]]
}
function onTap(event: PointerEvent) {
  const { left, top, width, height } = (event.currentTarget as HTMLElement).getBoundingClientRect()
  put((event.clientX - left) / width, (event.clientY - top) / height)
}
const STEPS: Record<string, [number, number]> = { ArrowLeft: [-0.05, 0], ArrowRight: [0.05, 0], ArrowUp: [0, -0.05], ArrowDown: [0, 0.05] }
function onKey(event: KeyboardEvent) {
  const step = STEPS[event.key]
  if (!step)
    return
  event.preventDefault()
  put(spot.value[0] + step[0], spot.value[1] + step[1])
}
</script>

<template>
  <div v-if="hero" class="sb-face">
    <!-- Клавиши — на самой кнопке: стрелки двигают кружок, нажатие без мыши ничего не сдвигает -->
    <button type="button" aria-label="Где у игрушки лицо: нажмите на него или подвиньте кружок стрелками" data-testid="studio-face" @pointerdown.prevent="onTap" @keydown="onKey">
      <img :src="hero.url" alt="" draggable="false">
      <i :style="{ left: `${spot[0] * 100}%`, top: `${spot[1] * 100}%` }" />
    </button>
    <p class="sb-tip">
      <b>Где лицо?</b> Нажмите на него, если лупа или свет смотрят мимо.
    </p>
  </div>
</template>
