<script setup lang="ts">
import type { TeamMood } from '@/utils/aiAgentTeam'
import type { CouncilMessage, CouncilSceneItem, CouncilSpeaker, CouncilStatus } from '@/utils/council'
import { gsap } from 'gsap'
import { COUNCIL_SEATS, COUNCIL_SPEAKER_NAME, councilSceneDwell, councilScenePlan } from '@/utils/council'

/*
 * Стол «Совета» (21.12.2026), шаг 3 из 5. Владелец: «я должен видеть, как
 * они совещаются». Ведущий во главе, агенты за столом в порядке докладов.
 * Кто говорит — привстаёт, над ним облачко с началом реплики (полный текст —
 * в ленте «Обсуждение» ниже); вопрос Ведущего — пунктир по столу к тому, кого
 * спросили; кто пишет сейчас — три точки у головы. Остальные смотрят на
 * говорящего. Итог: состоялся — радуются, перенесён — грустят.
 *
 * Сцена только показывает то, что уже пришло, — запросов к модели не шлёт.
 * Реплики приходят быстрее, чем их успеваешь прочесть (Ведущий пишет все
 * вопросы круга разом), поэтому облачко держится councilSceneDwell и
 * следующие идут очередью. Открыл страницу посреди совета — сразу последняя
 * реплика, без повтора всего разговора.
 */
const props = defineProps<{
  meetingId: number
  status: CouncilStatus
  messages: CouncilMessage[]
  /** Кто пишет следующую реплику */
  next: CouncilSpeaker
  /** Реплика пишется прямо сейчас */
  typing: boolean
}>()

const SEATS: CouncilSpeaker[] = ['host', ...COUNCIL_SEATS.map(s => s.id)]

// ---------- раскладка: восемь мест в ряд за длинным столом ----------

const scene = shallowRef<HTMLElement | null>(null)
const width = ref(0)
let ro: ResizeObserver | null = null
onMounted(() => {
  ro = new ResizeObserver(() => {
    width.value = scene.value?.clientWidth ?? 0
  })
  if (scene.value)
    ro.observe(scene.value)
  width.value = scene.value?.clientWidth ?? 0
})

const BUBBLE_H = 112
const DOTS_H = 26
const slotW = computed(() => width.value / SEATS.length)
const R = computed(() => Math.max(36, Math.min(92, slotW.value * 0.92)))
const RH = computed(() => R.value * 150 / 140)
const rowTop = BUBBLE_H + DOTS_H
const tableTop = computed(() => rowTop + RH.value * 0.6)
const tableH = computed(() => Math.max(22, R.value * 0.42))
const names = computed(() => slotW.value >= 72)
const height = computed(() => tableTop.value + tableH.value + (names.value ? 26 : 10))
const rise = computed(() => Math.round(R.value * 0.2))
const cx = (s: CouncilSpeaker) => slotW.value * (SEATS.indexOf(s) + 0.5)
const table = computed(() => {
  const left = Math.max(0, cx('host') - R.value * 0.4)
  const right = Math.min(width.value, cx(SEATS.at(-1)!) + R.value * 0.5)
  return { left, width: right - left }
})

// ---------- очередь реплик ----------

const finished = computed(() => props.status === 'done' || props.status === 'postponed')
const plan = computed(() => councilScenePlan(props.messages, props.status === 'running' ? props.next : null))
const shownId = ref<number | null>(null)
let shownAt = 0
let timer: ReturnType<typeof setTimeout> | null = null

const shownIndex = computed(() => plan.value.findIndex(i => i.id === shownId.value))
const shown = computed<CouncilSceneItem | null>(() => plan.value[shownIndex.value] ?? null)
const caughtUp = computed(() => !plan.value.length || shownIndex.value === plan.value.length - 1)

function show(id: number | null) {
  shownId.value = id
  shownAt = Date.now()
}
function schedule() {
  if (timer)
    clearTimeout(timer)
  timer = null
  const items = plan.value
  if (!items.length)
    return
  const i = shownIndex.value
  // Совет начался при открытой странице — с первой реплики
  if (shownId.value === null) {
    show(items[0]!.id)
    return
  }
  // Показанная реплика пропала из плана (вопрос, на который уже не ответят) — к последней
  if (i < 0) {
    show(items.at(-1)!.id)
    return
  }
  if (i >= items.length - 1)
    return
  const wait = Math.max(0, councilSceneDwell(items[i]!.body) - (Date.now() - shownAt))
  timer = setTimeout(() => {
    show(items[i + 1]!.id)
    schedule()
  }, wait)
}

// Другой совет или первый показ — сразу последняя реплика, без повтора
watch(() => props.meetingId, () => {
  show(plan.value.at(-1)?.id ?? null)
}, { immediate: true })
watch(() => plan.value.map(i => i.id).join(','), schedule, { immediate: true })
watch(shownId, schedule)
onBeforeUnmount(() => {
  if (timer)
    clearTimeout(timer)
  ro?.disconnect()
})

// ---------- кто что делает ----------

const ASLEEP: CouncilStatus[] = ['gathered', 'cancelled']
const speaker = computed<CouncilSpeaker | null>(() => (ASLEEP.includes(props.status) ? null : shown.value?.speaker ?? null))

function moodOf(s: CouncilSpeaker): TeamMood {
  if (props.status === 'gathered')
    return s === 'host' ? 'wait' : 'sleep'
  if (props.status === 'cancelled')
    return 'sleep'
  if (finished.value && caughtUp.value)
    return props.status === 'done' ? 'happy' : 'sad'
  if (!speaker.value)
    return 'ready'
  return s === speaker.value ? 'talk' : 'listen'
}
function lookOf(s: CouncilSpeaker) {
  if (!speaker.value || s === speaker.value || !width.value)
    return null
  return { x: Math.max(-1, Math.min(1, (cx(speaker.value) - cx(s)) / (width.value / 3))), y: 0 }
}
const writing = computed<CouncilSpeaker | null>(() => (props.typing && props.status === 'running' && caughtUp.value ? props.next : null))

/** Облачко: реплика, а до начала — приглашение Ведущего */
const bubble = computed(() => {
  if (props.status === 'gathered')
    return { key: 'invite', speaker: 'host' as CouncilSpeaker, kind: 'note' as const, to: null, text: 'Доклады у всех готовы. Начнём, когда вы нажмёте «Начать совет».' }
  if (!shown.value || props.status === 'cancelled')
    return null
  const s = shown.value
  return { key: String(s.id), speaker: s.speaker, kind: s.kind, to: s.kind === 'question' ? s.addressee : null, text: s.body }
})
const BW = computed(() => Math.min(360, width.value - 8))
const bubbleLeft = computed(() => (bubble.value ? Math.max(4, Math.min(width.value - BW.value - 4, cx(bubble.value.speaker) - BW.value / 2)) : 0))
const tailLeft = computed(() => (bubble.value ? Math.max(14, Math.min(BW.value - 14, cx(bubble.value.speaker) - bubbleLeft.value)) : 0))
const bubbleName = computed(() => {
  const b = bubble.value
  if (!b)
    return ''
  if (b.to)
    return `${COUNCIL_SPEAKER_NAME[b.speaker]} → ${COUNCIL_SPEAKER_NAME[b.to]}`
  return b.kind === 'conclusion' ? `${COUNCIL_SPEAKER_NAME[b.speaker]} · итог` : COUNCIL_SPEAKER_NAME[b.speaker]
})

/** Вопрос — пунктир по столу от Ведущего к тому, кого спросили */
const ask = computed(() => {
  const to = bubble.value?.to
  if (!to || !width.value)
    return null
  const x0 = cx('host')
  const x1 = cx(to)
  const y = tableTop.value + tableH.value * 0.35
  return { to, d: `M ${x0.toFixed(1)} ${y.toFixed(1)} Q ${((x0 + x1) / 2).toFixed(1)} ${(y + tableH.value * 0.45).toFixed(1)} ${x1.toFixed(1)} ${y.toFixed(1)}` }
})

// ---------- движение (GSAP) ----------

const seatEls = new Map<CouncilSpeaker, HTMLElement>()
function seatRef(s: CouncilSpeaker) {
  return (el: unknown) => {
    if (el instanceof HTMLElement)
      seatEls.set(s, el)
    else
      seatEls.delete(s)
  }
}
const bubbleEl = ref<HTMLElement | null>(null)
const askEl = ref<SVGPathElement | null>(null)
const still = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Говорящий привстаёт, прежний садится */
watch([speaker, rise], ([now, r], [before]) => {
  for (const [s, el] of seatEls) {
    const y = s === now ? -r : 0
    if (still() || (s !== now && s !== before))
      gsap.set(el, { y })
    else
      gsap.to(el, { y, duration: s === now ? 0.45 : 0.3, ease: s === now ? 'back.out(2.2)' : 'power2.inOut', overwrite: true })
  }
}, { flush: 'post', immediate: true })

/** Новое облачко выскакивает из-под хвостика */
watch(() => bubble.value?.key, async (key, before) => {
  await nextTick()
  if (!key || !bubbleEl.value || key === before || still())
    return
  gsap.fromTo(bubbleEl.value, { autoAlpha: 0, scale: 0.7, y: 10 }, { autoAlpha: 1, scale: 1, y: 0, duration: 0.35, ease: 'back.out(1.7)', transformOrigin: `${tailLeft.value}px 100%`, overwrite: true })
  if (askEl.value)
    gsap.fromTo(askEl.value, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.4, delay: 0.15 })
})
</script>

<template>
  <div ref="scene" class="relative w-full select-none" :style="{ height: `${height}px` }" aria-hidden="true" data-testid="council-table" :data-status="status">
    <template v-if="width">
      <!-- Роботы: за столом видно до груди, говорящий привстаёт -->
      <div
        v-for="s in SEATS"
        :key="s"
        :ref="seatRef(s)"
        class="absolute"
        :style="{ left: `${cx(s) - R / 2}px`, top: `${rowTop}px`, width: `${R}px`, height: `${RH}px` }"
        data-testid="council-seat"
        :data-speaker="s"
        :data-mood="moodOf(s)"
        :data-risen="s === speaker ? '' : undefined"
      >
        <AdminAkRobot :role="s" :mood="moodOf(s)" :look="lookOf(s)" />
      </div>

      <!-- Стол: столешница чуть в перспективе и кромка -->
      <div class="absolute z-10" :style="{ left: `${table.left}px`, top: `${tableTop}px`, width: `${table.width}px`, height: `${tableH}px` }">
        <div class="absolute inset-x-0 top-0 h-[70%] bg-amber-100 [clip-path:polygon(1.5%_0,98.5%_0,100%_100%,0_100%)]" />
        <div class="absolute inset-x-0 bottom-0 h-[30%] rounded-b-md bg-amber-300" />
      </div>

      <!-- Вопрос Ведущего — пунктир к тому, кого спросили -->
      <svg v-if="ask" class="pointer-events-none absolute inset-0 z-20 overflow-visible" :width="width" :height="height">
        <path ref="askEl" :d="ask.d" fill="none" stroke-width="2" stroke-linecap="round" stroke-dasharray="5 6" class="council-ask stroke-yellow-600" data-testid="council-ask" :data-to="ask.to" />
      </svg>

      <!-- Имена под столом -->
      <template v-if="names">
        <span
          v-for="s in SEATS"
          :key="s"
          class="absolute z-10 truncate text-center text-[11px] leading-4"
          :class="s === speaker ? 'font-semibold text-foreground' : 'text-muted-foreground'"
          :style="{ left: `${cx(s) - slotW / 2 + 2}px`, width: `${slotW - 4}px`, top: `${tableTop + tableH + 6}px` }"
        >{{ COUNCIL_SPEAKER_NAME[s] }}</span>
      </template>

      <!-- Пишет сейчас -->
      <span
        v-if="writing"
        class="absolute z-30 flex h-5 items-center gap-[3px] rounded-full bg-background px-1.5 shadow ring-1 ring-black/5 transition-[top] duration-300"
        :style="{ left: `${cx(writing) + R * 0.22}px`, top: `${rowTop - 24 - (writing === speaker ? rise : 0)}px` }"
        data-testid="council-seat-typing"
        :data-speaker="writing"
      >
        <i v-for="d in 3" :key="d" class="council-dot size-1.5 rounded-full bg-muted-foreground" :style="{ animationDelay: `${(d - 1) * 0.16}s` }" />
      </span>

      <!-- Облачко реплики -->
      <div
        v-if="bubble"
        ref="bubbleEl"
        class="absolute z-40 rounded-2xl bg-background px-3 py-2 shadow-md ring-1 ring-black/5"
        :style="{ left: `${bubbleLeft}px`, width: `${BW}px`, bottom: `${height - BUBBLE_H + 10}px` }"
        data-testid="council-bubble"
        :data-speaker="bubble.speaker"
        :data-kind="bubble.kind"
      >
        <span class="block truncate text-xs font-semibold" :class="bubble.kind === 'conclusion' ? 'text-green-700' : 'text-muted-foreground'" data-testid="council-bubble-name">{{ bubbleName }}</span>
        <p class="line-clamp-3 text-sm leading-5 text-pretty" data-testid="council-bubble-text">
          {{ bubble.text }}
        </p>
        <span class="absolute -bottom-[6px] size-3 -translate-x-1/2 rotate-45 bg-background shadow-[2px_2px_2px_-1px_rgb(0_0_0/0.08)]" :style="{ left: `${tailLeft}px` }" />
      </div>
    </template>
  </div>
</template>

<style scoped>
.council-ask {
  animation: council-flow 0.8s linear infinite;
}
@keyframes council-flow {
  to {
    stroke-dashoffset: -11;
  }
}
.council-dot {
  animation: council-dot 0.9s ease-in-out infinite;
}
@keyframes council-dot {
  0%,
  60%,
  100% {
    opacity: 0.35;
    transform: translateY(0);
  }
  30% {
    opacity: 1;
    transform: translateY(-2px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .council-ask,
  .council-dot {
    animation: none;
  }
}
</style>
