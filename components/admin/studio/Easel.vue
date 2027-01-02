<script setup lang="ts">
import type { LayerMark } from '@/utils/studio/layers'
import { useStudio } from '@/composables/admin/useBannerStudio'
import { useRoom, VIEW_RATIO } from '@/composables/admin/useStudioRoom'
import { paintLayers } from '@/utils/studio/layers'
import { ideaName } from '@/utils/studio/library'
import { fitBox, place as put } from '@/utils/studio/room'

/**
 * Мольберт с холстом. Пока игрушка выбрана, а робот ещё не звали, на среднем —
 * сам баннер с «Вашей фразой»; потом — варианты робота, по одному на каждом.
 */
const props = defineProps<{ i: number }>()
const { sketch, artOf, composed, look } = useStudio()
const { robot, width, calm, mode, layout, views, easels, beat, marks, take } = useRoom()
const { step, reject } = robot

const variant = computed(() => mode.value === 'toy' ? null : easels.value[props.i] ?? null)
/** Свой баннер — на среднем мольберте. */
const own = computed(() => mode.value === 'toy' && props.i === 1 && !!composed.value)

// ---------- холст ----------

const [ground, words, mark] = [useTemplateRef('ground'), useTemplateRef('words'), useTemplateRef('mark')] as const
const drawn = shallowRef<{ ratio: number, mark: LayerMark | null } | null>(null)
watchPostEffect(() => {
  const v = variant.value
  if (!v || !ground.value || !words.value || !mark.value)
    return
  const whole = document.createElement('canvas')
  const now = artOf(v)
  const scene = sketch(v, whole, 760)
  drawn.value = now && scene ? paintLayers(whole, scene, now.art, [ground.value, words.value, mark.value]) : null
})
// Где наклейка, знает и робот: на проверке он поправляет её кистью
watch([variant, drawn], () => {
  const d = variant.value && drawn.value
  marks[props.i] = d?.mark ? { ratio: d.ratio, ...d.mark } : null
}, { immediate: true })
const spot = computed(() => {
  const m = drawn.value?.mark
  return m && { left: `${(m.x - m.d / 2) * 100}%`, top: `${(m.y - m.d / 2 * drawn.value!.ratio) * 100}%`, width: `${m.d * 100}%`, height: 'auto' }
})

/** Наклейки приклеены на бегу, косо; на проверке робот выравнивает их по очереди, один раз. */
const from = ref(0)
watch(step, now => now === 'look' && (from.value = beat.value.n))
const askew = computed(() => {
  if (calm.value)
    return false
  const { n, easel, near } = beat.value
  return step.value === 'cut' || (step.value === 'look' && n - from.value < 6 && (props.i > easel || (props.i === easel && !near)))
})

// ---------- размеры ----------

/** На телефоне холсты идут столбиком, а мольбертов не видно; на мольберте они стоят, только пока робот работает. */
const flow = computed(() => layout.value.phone && mode.value !== 'work')
const seat = computed(() => layout.value.easels[props.i]!)
const ratio = computed(() => variant.value ? drawn.value?.ratio ?? 2.277 : VIEW_RATIO[views.value[0]!])
const box = computed(() => {
  const inner = width.value - 28
  const empty = !variant.value && !own.value
  const { width: w, height: h } = empty
    ? { width: flow.value ? inner : 318, height: flow.value ? inner / 2.277 : 139.7 }
    : ratio.value > 2 ? fitBox(ratio.value, flow.value ? inner : 318, flow.value ? inner / ratio.value : 146.3) : fitBox(ratio.value, flow.value ? inner : 318, flow.value ? 250 : 160)
  // Готовые приходят почти разом, а загораются всё равно по одному
  return { 'width': `${w}px`, 'height': `${h}px`, '--wait': `${props.i * 0.7}s` }
})
</script>

<template>
  <li v-show="!flow || variant || own" class="sb-variant" :data-testid="variant && mode === 'pick' ? 'studio-variant' : undefined">
    <div class="sb-easel" :style="flow ? undefined : put(seat)">
      <!-- У большого мольберта ножки уходят за стол -->
      <div class="sb-fill" :style="!flow && seat.s > 1.2 ? { clipPath: 'inset(-20px -10px 52px)' } : undefined">
        <AdminStudioThing name="easel" />
      </div>
      <div class="sb-canvas" :class="{ 'sb-now': calm || mode === 'pick' }" :style="box">
        <AdminStudioView v-if="own" :id="views[0]!" inert />
        <template v-if="variant">
          <span class="sb-coat" :style="{ background: variant.look.bg ?? undefined }" />
          <canvas ref="ground" class="sb-toy" />
          <canvas ref="words" class="sb-full" role="img" :aria-label="`Баннер «${variant.look.phrase}»`" />
          <canvas v-show="spot" ref="mark" class="sb-mark" :class="{ 'sb-askew': askew }" :style="spot ?? undefined" />
        </template>
      </div>
      <div class="sb-ledge">
        <AdminStudioThing name="ledge" stretch />
      </div>
    </div>

    <div v-if="variant && mode === 'pick'" class="sb-note" :style="layout.phone ? undefined : { left: `${Math.round(seat.x + 22 * seat.s)}px`, top: `${Math.round(seat.y + 190 * seat.s)}px`, width: `${Math.round(300 * seat.s)}px` }">
      <p class="sb-phrase font-medium">
        «{{ variant.look.phrase }}»
      </p>
      <p class="sb-why">
        <b>{{ ideaName(variant.look.set) }}.</b> {{ variant.why }}
      </p>
      <p v-if="variant.dirty" class="sb-warn">
        Вырезано неровно — подчистите или возьмите другое фото.
      </p>
      <div>
        <button type="button" class="sb-btn sb-main" @click="take(i)">
          Взять
        </button>
        <button type="button" class="sb-btn" @click="reject(variant)">
          Не то
        </button>
      </div>
    </div>
    <span v-if="own" class="sb-hide">Баннер с фразой «{{ look.phrase.trim() || 'Ваша фраза' }}»</span>
  </li>
</template>
