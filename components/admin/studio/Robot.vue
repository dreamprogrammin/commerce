<script setup lang="ts">
import { ROBOT_STEPS } from '@/composables/admin/useBannerRobot'
import { useStudio } from '@/composables/admin/useBannerStudio'
import { useRoom } from '@/composables/admin/useStudioRoom'
import { ROBOT_MARKS } from '@/utils/studio/room'

/** Просьба роботу «Дизайнер» — листок на столе; пока он работает, на том же месте — чем он занят. */
const studio = useStudio()
const { robot, mode, layout, width, calm, made, easels, taken, trouble } = useRoom()
const { step, tenge, canRun, run } = robot

const wish = ref('')
const HINTS = ['Веселее', 'Без шуток', 'Короче', 'На казахском']

/** Нейросеть качается один раз — показываем, сколько осталось. */
const loading = computed(() => step.value === 'cut' && studio.step.value === 'model')
const status = computed(() => loading.value
  ? `Качает нейросеть для вырезки: ${Math.round(studio.loaded.value * 100)}%. Это один раз`
  : step.value && ROBOT_STEPS[step.value])
const marks = computed(() => {
  const now = ROBOT_MARKS.findIndex(m => m.id === step.value)
  return ROBOT_MARKS.map((m, i) => ({ ...m, past: i < now, here: i === now, said: i < now ? ' — готово' : i === now ? ' — сейчас' : ' — дальше' }))
})

/** На телефоне просьба — в самом низу: причину отказа там не увидеть, она стоит вверху, у баннера. */
const above = computed(() => layout.value.phone && (mode.value === 'pick' || mode.value === 'tune'))

/** В доводке листок короче: рядом с ним стоят остальные варианты. */
const brief = computed(() => mode.value === 'tune')
const spot = computed(() => {
  const { phone, sheet } = layout.value
  if (phone)
    return undefined
  if (!brief.value)
    return { left: `${sheet.x}px`, width: `${sheet.w}px`, bottom: '16px' }
  const others = easels.value.filter((v, i) => v && i !== taken.value).length
  const left = others * 154 + (others ? 8 : 0)
  // Справа — робот
  return { left: `${20 + left}px`, width: `${width.value - 196 - left}px`, bottom: '14px' }
})
</script>

<template>
  <div v-if="step" class="sb-strip">
    <p role="status">
      {{ status }}<span v-if="loading" class="sb-load"><i :style="{ transform: `scaleX(${studio.loaded.value})` }" /></span>
    </p>
    <ol class="sb-marks">
      <li v-for="m in marks" :key="m.id" :class="{ 'sb-past': m.past, 'sb-here': m.here }">
        <span class="sb-dot" aria-hidden="true"><svg viewBox="0 0 20 20">
          <circle cx="10" cy="10" r="8.5" :fill="m.past ? '#27AE60' : '#fff'" :stroke="m.past ? '#27AE60' : m.here ? '#2F80ED' : '#C6CFDC'" stroke-width="2" />
          <path v-if="m.past" d="M6 10.3L8.9 13.2L14.2 7.3" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
        </svg><i v-if="m.here" /></span>{{ m.name }}<span class="sb-hide">{{ m.said }}</span>
      </li>
    </ol>
  </div>

  <form v-else class="sb-sheet" :class="{ 'sb-brief': brief }" :style="spot" @submit.prevent="run(wish)">
    <p v-if="trouble && !above" class="sb-fail" role="alert">
      {{ trouble }}
    </p>
    <div class="sb-ask">
      <label for="studio-wish"><span v-if="layout.phone && mode !== 'start'" class="sb-head"><AdminCouncilRobot role="designer" head :mood="trouble ? 'think' : 'calm'" :failed="!!trouble" :blink="!calm" /></span>{{ made ? 'Что изменить' : 'Пожелание, если есть' }}</label>
      <small>Около 60–130 ₸ за раз</small>
      <input id="studio-wish" v-model="wish" class="sb-field" maxlength="300" placeholder="Например: сделай смешнее, для мальчика 5 лет">
      <button type="submit" class="sb-btn" :class="mode === 'toy' ? 'sb-main' : 'sb-quiet'" :disabled="!canRun">
        <Icon name="lucide:sparkles" class="size-[17px]" />
        {{ made ? 'Ещё три' : 'Придумать три баннера' }}
      </button>
    </div>
    <div v-if="!brief && !(trouble && made && !layout.phone)" class="sb-hints">
      <button v-for="hint in HINTS" :key="hint" type="button" class="sb-pick" :aria-pressed="wish === hint" @click="wish = hint">
        {{ hint }}
      </button>
      <span v-if="tenge" class="sb-spent">Потрачено на этот баннер: около {{ tenge }} ₸</span>
    </div>
  </form>
</template>
