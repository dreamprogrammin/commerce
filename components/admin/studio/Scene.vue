<script setup lang="ts">
import type { StudioThingName } from '@/utils/studio/studioArt'
import { useStudio } from '@/composables/admin/useBannerStudio'
import { useRoom } from '@/composables/admin/useStudioRoom'
import { place as put, robotFace, ROOM_HEIGHT, ROOM_TIGHT } from '@/utils/studio/room'

/**
 * Сцена: стена с доской, мольберты, стол и робот. Каждая вещь — свой элемент и
 * двигается целиком; за делом робота следит AdminStudioWorker.
 */
const { hero, cutting } = useStudio()
const { robot: { step }, width, calm, mode, layout, desk, firstPhoto, beat, spot, needToy, trouble, away, saved, bench } = useRoom()

const busy = computed(() => mode.value === 'work')
/** На телефоне сцена невысокая: робот машет в начале и работает, остальное — просто столбиком. */
const box = computed(() => {
  if (!layout.value.phone)
    return { position: 'absolute', inset: 0 } as const
  const height = busy.value ? ROOM_HEIGHT.phone : mode.value === 'start' ? 172 : null
  return height ? { position: 'relative', height: `${height}px`, margin: '0 -14px', overflow: busy.value ? 'hidden' : undefined } as const : { position: 'relative' } as const
})
const rise = computed(() => ({ transform: `translateY(${-layout.value.lift}px)` }))
const px = (n: number) => `${n}px`

// ---------- вещи ----------

const showBoard = computed(() => busy.value && (!layout.value.phone || step.value === 'think'))
const showEasels = computed(() => mode.value !== 'tune' && !(layout.value.phone && (mode.value === 'start' || step.value === 'think')))
const NOTES = [0, 1, 2].map(i => ({ name: `note${i + 1}` as StudioThingName, style: { left: px(16 + i * 74), top: px(24 + i % 2 * 14), width: '72px', height: '64px', rotate: `${[-4, 3, -2][i]}deg` } }))
const BALLS = [[12, 0], [38, -3], [25, -11], [3, -10], [45, -14]].map(([x, y], i) => ({ left: px(x!), top: px(y!), width: '34px', height: '32px', rotate: `${i * 40}deg` }))

/** Фото: рядком под лупой, пока робот их рассматривает, и стопкой с краю, пока стол свободен. */
const prints = computed(() => {
  const { photos: { step: gap, y, size }, phone } = layout.value
  if (step.value === 'photos')
    return desk.value.map((src, i) => ({ src, style: { left: px(firstPhoto.value + gap * i - size / 2 - 5), top: px(y), width: px(size + 10), height: px(size + 18), padding: '5px 5px 13px', rotate: `${[-3, 2, -1.5, 3, -2][i]}deg` } }))
  if (phone || busy.value || mode.value === 'tune')
    return []
  return desk.value.slice(desk.value.length > 1 ? 1 : 0, 3).map((src, i) => ({ src, style: { left: px(82 + i * 48), top: px(516 + i * 12), width: '58px', height: '64px', padding: '4px 4px 10px', rotate: `${[-11, 6][i]}deg` } }))
})

// ---------- робот ----------

const gone = computed(() => away.value && !busy.value)
const stand = computed(() => {
  const at = layout.value.phone && !busy.value ? { x: width.value - 146, y: 6, s: 0.86 } : spot.value
  return gone.value ? { ...at, x: width.value + 40 } : at
})
interface Face { pose: 'rest' | 'wave' | 'open', mood: 'calm' | 'happy' | 'think', x: number, y: number }
/** Пока ждёт владельца: машет, радуется вырезке или вариантам, задумался, если не вышло. */
const waiting = computed<Face>(() => {
  const puzzled: Face = { pose: 'rest', mood: 'think', x: -0.6, y: 0.2 }
  switch (mode.value) {
    case 'start':
      return trouble.value ? puzzled : { pose: 'wave', mood: 'calm', x: layout.value.phone ? -0.2 : -0.5, y: 0 }
    case 'pick':
      return trouble.value ? puzzled : { pose: 'open', mood: 'happy', x: -0.9, y: -0.7 }
    case 'tune':
      return saved.value ? { pose: 'open', mood: 'happy', x: -0.7, y: -0.6 } : trouble.value ? puzzled : { pose: 'rest', mood: 'calm', x: -0.8, y: -0.5 }
  }
  return trouble.value ? puzzled : { pose: 'rest', mood: hero.value && !cutting.value ? 'happy' : 'think', x: -0.8, y: -0.6 }
})
const face = computed(() => step.value ? { pose: 'rest' as const, ...robotFace(step.value, beat.value) } : waiting.value)

const says = computed(() => mode.value === 'start' ? 'Сначала выберите, о чём баннер.' : needToy.value ? 'Сначала выберите игрушку и фото.' : null)
const bubble = computed(() => {
  const { phone, robot } = layout.value
  return phone
    ? { 'left': '16px', 'top': '36px', 'width': px(Math.min(186, width.value - 176)), '--tail': '88%' }
    : { 'left': px(Math.min(robot.x + 4, width.value - 194)), 'top': px(robot.y - 76), 'width': '178px', '--tail': '46%' }
})
</script>

<template>
  <div class="sb-scene" :style="box">
    <div v-if="showBoard" class="sb-thing sb-board" :style="put(layout.board)">
      <AdminStudioThing name="board" />
      <span v-for="(note, i) in NOTES" :key="i" class="sb-pin" :class="{ 'sb-on': i < beat.pinned }" :style="note.style"><AdminStudioThing :name="note.name" /></span>
    </div>

    <ul v-if="showEasels">
      <AdminStudioEasel v-for="i in 3" :key="i" :i="i - 1" />
    </ul>
    <!-- Доводка: один широкий мольберт; баннеры на нём ставит AdminStudioStage -->
    <div v-if="mode === 'tune' && !layout.phone" class="sb-thing sb-bench" :style="{ left: px(bench.easel.x), top: px(bench.easel.y), width: px(bench.easel.w), height: px(bench.easel.h) }">
      <AdminStudioThing name="easelWide" />
    </div>

    <div
      v-show="!layout.phone || busy"
      class="sb-thing sb-table"
      :style="{ left: px(layout.table.x), top: px(layout.phone || mode === 'tune' ? layout.table.y : 448), width: px(layout.table.w), height: px(layout.table.h), ...(layout.phone ? {} : rise) }"
    >
      <AdminStudioThing :name="layout.phone ? 'tableSmall' : 'table'" stretch />
    </div>
    <template v-if="!layout.phone">
      <div class="sb-thing sb-decor" :class="{ 'sb-off': mode === 'tune' }" :style="{ left: px(layout.mug.x), top: px(layout.mug.y), width: '76px', height: '101.3px', ...rise }">
        <AdminStudioThing name="mug" />
      </div>
      <div class="sb-thing sb-decor" :class="{ 'sb-off': mode !== 'pick' || width < ROOM_TIGHT }" :style="{ left: px(layout.sheet.x + layout.sheet.w + 7), top: '482px', width: '43px', height: '71px', rotate: '8deg' }">
        <AdminStudioThing name="scissors" />
      </div>
    </template>
    <span v-for="print in prints" :key="print.src" class="sb-print" :style="print.style"><img :src="print.src" alt=""></span>
    <div v-if="busy && step !== 'photos'" class="sb-thing sb-decor sb-basket" :style="put(layout.basket)">
      <AdminStudioThing name="basketBack" />
      <span v-for="(ball, i) in BALLS" :key="i" class="sb-lump" :class="{ 'sb-on': i < beat.balls }" :style="ball"><AdminStudioThing name="ball" /></span>
      <AdminStudioThing name="basketFront" />
    </div>

    <div v-if="!layout.phone || busy || mode === 'start'" class="sb-worker sb-back" :class="{ 'sb-away': gone }" :style="put(stand)">
      <AdminCouncilRobot role="designer" :pose="face.pose" :mood="face.mood" :look="{ x: face.x, y: face.y }" :no-right="busy" :failed="!!trouble && !busy" :blink="!calm" :move="gone && !calm ? 'hop' : null" />
    </div>
    <span v-if="!layout.phone && !busy && !gone" class="sb-name" :style="{ left: px(stand.x + 68 * stand.s), top: '598px' }">Дизайнер</span>
    <p v-if="says && !gone" class="sb-say" :style="bubble">
      {{ says }}
    </p>

    <AdminStudioWorker v-if="step" />
  </div>
</template>
