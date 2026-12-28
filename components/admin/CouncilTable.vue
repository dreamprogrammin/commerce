<script setup lang="ts">
import type { CouncilMessage, CouncilSeatId, CouncilSpeaker } from '@/utils/council'
import type { CouncilIdea, CouncilPhase, CouncilStation } from '@/utils/councilStage'
import { useElementSize, useMediaQuery } from '@vueuse/core'
import { ThumbsUp } from 'lucide-vue-next'
import { COUNCIL_SEATS, COUNCIL_SPEAKER_NAME } from '@/utils/council'
import { COUNCIL_ENTER_ORDER, COUNCIL_ROBOT_RATIO, COUNCIL_SCENE, COUNCIL_SEAT_TEAM, COUNCIL_STICKER, COUNCIL_TEAM, councilRowFont } from '@/utils/councilScene'
import { COUNCIL_PLAN_ROWS, councilAsked, councilSeatOf } from '@/utils/councilStage'

/*
 * Круглый стол «Совета» — макет CouncilBoard.dc.html (Claude Design, 22.12.2026),
 * вместо ряда мест из шага 3. Семеро в форме «Ухтышки» и место владельца. Ведёт
 * Главный, говорит всегда один: его реплика — в облачке, целиком — в стенограмме.
 *
 * Компонент только рисует кадр: какой он и кто говорит, решает useCouncilStage.
 * Числа раскладки — utils/councilScene.ts, в условных пикселях; сцена целиком
 * масштабируется под своё место. Движение — CSS, при «уменьшить движение» — нет.
 */
const props = defineProps<{
  /** Раскладка: компьютер или телефон */
  wide: boolean
  phase: CouncilPhase
  seated: number
  /** Реплика в облачке */
  shown: CouncilMessage | null
  speaker: CouncilSeatId | null
  /** Шаг кадра идей и вывода */
  step: number
  ideas: CouncilIdea[]
  /** Сколько всего дел: на столе — три, остальные «ещё N» */
  actions: number
  writing: CouncilSpeaker | null
  /** На телефоне Главный встал перед владельцем, у нижнего листа, — за столом его нет */
  away?: boolean
  /** Владелец снял все дела */
  refused?: boolean
  /** План в деле: роботы за своими столами, на столе — листок с отметками. null — за круглым столом */
  work?: { stations: Record<Exclude<CouncilSeatId, 'main'>, CouncilStation>, plan: boolean[] } | null
}>()

const scene = computed(() => COUNCIL_SCENE[props.wide ? 'desk' : 'phone'])
const box = shallowRef<HTMLElement | null>(null)
const { width, height } = useElementSize(box)
const scale = computed(() => Math.min(width.value / scene.value.width, height.value / scene.value.height))

const at = (x: number, y: number, more = '') => ({ transform: `translate(${x}px, ${y}px)${more}` })
const px = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, `${v}px`]))

// ---------- кто где ----------

const calm = useMediaQuery('(prefers-reduced-motion: reduce)')
/** Встали из-за круглого стола на глазах и ещё идут: одобрили — к своим столам, собирают совет — за докладами */
const leaving = ref(false)
let leavingTimer: ReturnType<typeof setTimeout> | undefined
watch(() => (props.work ? 'work' : props.phase === 'gather' && !props.seated ? 'reports' : null), (to) => {
  clearTimeout(leavingTimer)
  leaving.value = !!to && !calm.value
  if (leaving.value)
    leavingTimer = setTimeout(() => (leaving.value = false), 1200)
}, { flush: 'sync' })
onBeforeUnmount(() => clearTimeout(leavingTimer))
/** Чем занят за своим столом; у Главного стола нет */
const stationOf = (id: CouncilSeatId) => (props.work && !leaving.value && id !== 'main' ? props.work.stations[id] : null)

const turnOf = (id: CouncilSeatId) => COUNCIL_ENTER_ORDER.indexOf(id)
/** Главный ждёт у стола с самого начала, остальные подходят по одному */
const sits = (id: CouncilSeatId) => props.phase !== 'gather' || id === 'main' || turnOf(id) < props.seated
const walker = computed(() => (props.phase === 'gather' && props.seated > 0 ? COUNCIL_ENTER_ORDER[props.seated] ?? null : null))
/** Где ждёт, пока не подошёл, — за краем карточки: на широком экране она шире сцены */
function enterOf(id: CouncilSeatId): [number, number] {
  const { enter, seat, width: w } = scene.value
  const from = enter[id]
  if (!from)
    return seat[id]
  const side = scale.value > 0 ? Math.max(0, width.value / scale.value - w) / 2 : 0
  return [from[0] + (from[0] < 0 ? -side : side), from[1]]
}
const placeOf = (id: CouncilSeatId) => (props.work ? scene.value.work[id] : sits(id) || id === walker.value ? scene.value.seat[id] : enterOf(id))
function sizeOf(id: CouncilSeatId) {
  const { seat, main, ask, mainWork, work } = scene.value.robot
  if (props.work)
    return seat * (id === 'main' ? mainWork : work)
  return seat * (id !== 'main' ? 1 : props.phase === 'ask' ? ask : main)
}
function headOf(id: CouncilSeatId): [number, number] {
  const [x, y] = placeOf(id)
  return [x, y - sizeOf(id) * 0.89]
}

// ---------- кто что делает ----------

const ideaStep = computed(() => Math.max(0, props.step - props.ideas.length))
/** Сколько «за» уже видно у идеи */
const votesOf = (i: CouncilIdea) => (props.phase === 'ideas' ? i.votes.slice(0, ideaStep.value) : i.votes)
/** Руку поднимают те, чьи факты стоят под выводами */
const hands = computed(() => new Set(props.phase === 'ideas' ? props.ideas.flatMap(votesOf) : props.phase === 'agree' ? ['reader', 'checker'] : []))

function moodOf(id: CouncilSeatId): 'talk' | 'happy' | 'think' | 'calm' | 'work' {
  if (props.phase === 'work') {
    const s = stationOf(id)
    return id === 'main' || s?.state === 'ok' ? 'happy' : s?.state === 'busy' ? 'work' : 'calm'
  }
  // От всего отказались — закрылись спокойно, без праздника
  if (props.phase === 'closed' && props.refused)
    return 'calm'
  if (id === props.speaker)
    return 'talk'
  if (props.phase === 'ideas')
    return hands.value.has(id) ? 'happy' : 'calm'
  if (props.phase === 'postponed')
    return 'think'
  return props.phase === 'agree' || props.phase === 'closed' ? 'happy' : 'calm'
}
function poseOf(id: CouncilSeatId): 'point' | 'open' | 'wave' | 'vote' | 'rest' {
  if (id === props.speaker)
    return props.phase === 'ask' && props.wide ? 'point' : 'open'
  if (id === 'main' && (props.phase === 'gather' || props.phase === 'idle'))
    return 'wave'
  return hands.value.has(id) ? 'vote' : 'rest'
}
function lookOf(id: CouncilSeatId) {
  const { width: w, height: h, table } = scene.value
  if (props.work) {
    // Главный — на листок с планом, занятый — в ноутбук, остальные прямо
    if (id === 'main')
      return { x: 0, y: (table.y + 60 - headOf(id)[1]) / (h * 0.42) }
    return stationOf(id)?.state === 'busy' ? { x: 0, y: 0.95 } : null
  }
  if (props.phase === 'ask')
    return { x: 0, y: 0.3 }
  if (props.phase === 'idle' || props.phase === 'closed' || props.phase === 'postponed')
    return null
  // На того, кто говорит или подходит; сам говорящий — на стол
  const to = props.speaker ?? walker.value
  const [hx, hy] = headOf(id)
  const [x, y] = to && to !== id ? headOf(to) : [table.x, table.y + (props.phase === 'talk' && to ? 40 : 0)]
  return { x: (x - hx) / (w * 0.42), y: (y - hy) / (h * 0.42) }
}

const bots = computed(() => COUNCIL_SEATS.map(({ id }) => {
  const [x, y] = placeOf(id)
  const size = sizeOf(id)
  const tall = size * COUNCIL_ROBOT_RATIO
  const talks = id === props.speaker
  const station = stationOf(id)
  // За говорящим — мягкий свет; Главный, когда говорит владельцу, крупнее, и круг у него свой
  const halo = size * (props.phase === 'ask' ? 0.8 : 0.92)
  return {
    id,
    talks,
    // Проверяющий и Оценщик сидят у самого края стола — поверх соседей
    style: { ...at(x, y), zIndex: Math.round(y) * 2 + 1 + (id === 'assessor' || id === 'checker' ? 150 : 0), opacity: props.away && id === 'main' ? 0 : 1 },
    box: px({ left: -size / 2, top: -tall * 0.98 - (station ? scene.value.robot.workLift : 0), width: size, height: tall }),
    halo: talks && !props.away ? px({ left: -halo, top: -tall * 0.55 - halo, width: halo * 2, height: halo * 2 }) : null,
    mood: moodOf(id),
    pose: poseOf(id),
    station,
    team: COUNCIL_TEAM[COUNCIL_SEAT_TEAM[id]],
    move: id === walker.value || (leaving.value && id !== 'main') ? 'hop' as const : talks ? 'rock' as const : null,
    look: lookOf(id),
  }
}))

const stands = computed(() => COUNCIL_SEATS.map(({ id }) => {
  const [x, y] = id === 'main' ? placeOf(id) : scene.value.seat[id]
  const k = (id === 'main' ? 1.1 : 1) * scene.value.robot.seat / 118
  return { id, team: COUNCIL_TEAM[COUNCIL_SEAT_TEAM[id]], style: { ...at(x, y), zIndex: Math.round(y) * 2, opacity: props.work && id !== 'main' ? 0 : 1 }, box: px({ left: -60 * k, top: -16 * k, width: 120 * k, height: 56 * k }) }
}))

/** Табличка: имя, у пустого места — «Ещё идёт», у того, кто пишет, — точки */
const tags = computed(() => COUNCIL_SEATS.map(({ id, name }) => {
  const { seat, name: { offset, font }, width: w } = scene.value
  const text = sits(id) ? name : 'Ещё идёт'
  const writes = !!props.writing && councilSeatOf(props.writing) === id
  // У края табличка не вылезает за сцену
  const half = text.length * font * 0.315 + 11 + (writes ? font * 0.8 : 0)
  const [x, y] = props.work ? placeOf(id) : seat[id]
  return {
    id,
    text,
    writes,
    late: !sits(id),
    talks: id === props.speaker,
    style: { ...at(Math.max(half + 4, Math.min(w - half - 4, x)), y + offset), opacity: props.away && id === 'main' ? 0 : 1 },
  }
}))

// ---------- идеи и план ----------

/** Стикер и пункт плана — один элемент: он едет с места идеи на место пункта */
const cards = computed(() => props.ideas.map((idea, i) => {
  const { sticker, plan } = scene.value
  // После «Договорились» пункт гаснет на своём месте, а не едет обратно к стикерам
  const row = !['talk', 'ideas'].includes(props.phase) && idea.good && i < COUNCIL_PLAN_ROWS
  const shown = props.phase === 'ideas' ? props.step > i : row && props.phase === 'agree'
  const [x, y, deg] = row ? [...plan.at[i]!, 0] : sticker.at[i]!
  const { width: w, height: h } = row ? plan : sticker
  const votes = votesOf(idea).length
  return {
    id: idea.id,
    n: i + 1,
    text: idea.text,
    by: idea.by ?? 'main' as const,
    row,
    shown,
    votes,
    // Не прошла: бледнеет, когда «за» посчитаны, и гаснет
    weak: !idea.good && (props.phase !== 'ideas' || ideaStep.value >= Math.max(0, ...props.ideas.map(v => v.votes.length))),
    paper: row ? '#fff' : COUNCIL_STICKER[idea.by ?? 'main'],
    font: row ? councilRowFont(idea.text, scene.value, props.wide ? 60 : 41) : sticker.font,
    style: { ...at(x - w / 2, y - h / 2, ` rotate(${deg}deg) scale(${shown ? 1 : 0.7})`), width: `${w}px`, height: `${h}px`, zIndex: 1110 - i },
  }
}))
/** Таблички под рабочими столами: имя, настоящее дело и полоска */
const stations = computed(() => bots.value.flatMap(({ id, station }) => {
  if (!station)
    return []
  const [x, y] = placeOf(id)
  const w = scene.value.station.width
  return [{ id, ...station, name: COUNCIL_SPEAKER_NAME[id], style: at(x, y + (props.wide ? 31 : 11)), box: { ...px({ left: -w / 2, width: w }), fontSize: `${scene.value.station.font - (props.wide ? 0 : 0.5)}px` } }]
}))
/** Листок с планом: до трёх дел — как в макете, больше — строки мельче */
const sheet = computed(() => {
  if (!props.work)
    return null
  const { x, y, width: w } = scene.value.sheet
  const rows = props.work.plan.slice(0, 8)
  const k = Math.min(1, 3 / rows.length)
  return { box: px({ left: x - w / 2, top: y - w * 0.42, width: w, height: w * 0.852 }), rows: rows.map((done, i) => ({ done, at: `translate(14 ${13 + i * 23 * k}) scale(${k})`, w: [52, 44, 48][i % 3]! })) }
})
const agreed = computed(() => props.phase === 'agree' && props.step > 0)
const more = computed(() => (props.phase === 'agree' ? Math.max(0, props.actions - COUNCIL_PLAN_ROWS) : 0))
const moreAt = computed(() => {
  const { at: rows, height: h } = scene.value.plan
  const [x, y] = rows[COUNCIL_PLAN_ROWS - 1]!
  // На телефоне кружки ближе друг к другу — строка встаёт над ними, а не между
  return at(x, y + h / 2 + (props.wide ? 18 : 2))
})

// ---------- облачко ----------

const bubble = computed(() => {
  const m = props.shown
  if (!m || !props.speaker)
    return null
  const { left, width: w, top, bottom, middle, tail: [x0, y0, x1, y1] } = scene.value.bubble[props.speaker]
  // Хвостик вбок или вверх-вниз; заходит под облачко, чтобы шва не было видно
  const half = props.wide ? 13 : 9
  const over = props.wide ? 8 : 6
  const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2]
  const x = x0 + (x1 < x0 ? over : -over)
  const y = y0 + (y1 < y0 ? over : -over)
  return {
    id: m.id,
    kind: m.kind,
    speaker: m.speaker,
    text: m.body,
    // Вопрос — кому: «Главный → Продавец»
    name: councilAsked(m) ? `${COUNCIL_SPEAKER_NAME[m.speaker]} → ${councilAsked(m)}` : '',
    tail: middle !== undefined
      ? `M${x} ${y0 - half} Q${mx} ${my - 3} ${x1} ${y1} Q${mx} ${my + 6} ${x} ${y0 + half} Z`
      : `M${x0 - half} ${y} Q${mx - 3} ${my} ${x1} ${y1} Q${mx + 7} ${my} ${x0 + half} ${y} Z`,
    box: {
      left: `${left}px`,
      width: `${w}px`,
      ...(bottom !== undefined ? { bottom: `${scene.value.height - bottom}px` } : { top: `${top ?? middle}px` }),
      ...(middle !== undefined && { transform: 'translateY(-50%)' }),
    },
  }
})

// ---------- стол и обстановка ----------

const rug = computed(() => ({ ...scene.value.rug, dx: props.wide ? 16 : 10, dy: props.wide ? 13 : 10 }))
const table = computed(() => {
  const { x, y, rx, ry, edge } = scene.value.table
  const [w, h] = [rx + 24, ry + 14]
  return {
    // Пока работают, стол меньше — место рабочим столам
    style: { ...at(x, y + (props.work ? (props.wide ? 8 : -2) : 0), props.work ? ` scale(${scene.value.table.workScale})` : ' scale(1)'), zIndex: y * 2 },
    box: px({ left: -w, top: -h, width: w * 2, height: h * 2 + edge + 16 }),
    view: `${-w} ${-h} ${w * 2} ${h * 2 + edge + 16}`,
    rx,
    ry,
    side: `M${-rx} 0 L${-rx} ${edge} A${rx} ${ry} 0 0 0 ${rx} ${edge} L${rx} 0 Z`,
    shade: props.wide ? { y: edge + 12, rx: rx + 10, ry: ry + 4 } : { y: edge + 5, rx: rx + 4, ry: ry + 4 },
    top: props.wide ? { rx: rx - 13, ry: ry - 10 } : { rx: rx - 7, ry: ry - 7 },
    shine: props.wide ? 'M-172 -48 A184 130 0 0 1 -92 -111' : 'M-84 -48 A97 97 0 0 1 -50 -83',
  }
})
const mugs = computed(() => scene.value.mugs.at.map(([x, y]) => ({
  at: `translate(${x} ${y}) scale(${scene.value.mugs.scale})`,
  ear: x < 0 ? 'M-11 -17 H-14.5 A5.5 5.5 0 0 0 -14.5 -6 H-11' : 'M11 -17 H14.5 A5.5 5.5 0 0 1 14.5 -6 H11',
})))
const hung = ([x, y, w]: [number, number, number]) => ({ ...at(x - w / 2, y), width: `${w}px` })
/** «Ваше место» — спинка стула: владелец сидит за ней */
const owner = computed(() => {
  const { x, y, width: w } = scene.value.owner
  return { style: { ...at(x, y), opacity: props.away ? 0 : 1 }, hot: props.phase === 'ask', w }
})
/** Рукописная «У» на кружках — та же, что в CouncilRobot.vue */
const U = 'M80.3 13.8C77.9 11.2 75.9 10 74 10C70.5 10 68.6 15.5 67.1 20.2C63.8 29.7 62.2 39.6 56.1 48C52.6 53 49.6 55 46.3 55.1C42.6 55.2 41.2 52.4 41.2 48.3C41.2 41.5 44.8 33 46.4 25.3C48.2 16 43.6 9.9 36.3 9.9C26.8 9.9 19.2 18.6 19.2 26.3C19.2 31.6 22.4 34.3 28.1 33.7C27.3 32 27 30.2 27 28C27 21.4 30 14.9 34.9 14.9C37.7 14.9 38.7 17.4 38.7 20.4C38.7 27.5 33 39.2 33 49C33 57 36.4 61.3 43.6 61.3C49.5 61.3 54.6 58.6 58.7 53.4C58 61.8 54.8 74.1 49.7 80.4C47 83.7 43.9 85.3 40.7 85.3C36.6 85.3 34.4 82.9 34.4 79C34.4 76.5 35.1 74.3 35.8 72.7C31.2 73 27.3 76.2 27.3 81C27.3 87 32.6 90.3 39.6 90.3C46.5 90.3 51.6 87.3 54.9 84C64.6 74.2 68 49.2 71.9 35.2C73.1 31 74.4 26.7 76.1 22.7C77.4 19.8 78.8 16.6 80.3 13.8Z'
</script>

<template>
  <!-- Телефон: на коротком экране сцена чуть меньше, чтобы главная кнопка под ней осталась над нижней панелью -->
  <div
    ref="box"
    class="relative select-none overflow-hidden text-[#1C2740]"
    :class="wide ? 'min-h-0 flex-1' : 'aspect-[390/376] max-h-[max(340px,calc(100dvh-315px))]'"
    aria-hidden="true"
    data-testid="council-table"
    :data-phase="phase"
  >
    <div
      v-if="scale > 0"
      class="absolute left-1/2 top-0 origin-top"
      :style="{ width: `${scene.width}px`, height: `${scene.height}px`, marginLeft: `${-scene.width / 2}px`, transform: `scale(${scale})` }"
    >
      <!-- пол и коврик -->
      <svg :viewBox="`0 0 ${scene.width} ${scene.height}`" class="absolute inset-0 size-full overflow-visible">
        <ellipse :cx="rug.x" :cy="rug.y" :rx="rug.rx" :ry="rug.ry" fill="#EFF5FE" />
        <ellipse :cx="rug.x" :cy="rug.y" :rx="rug.rx - rug.dx" :ry="rug.ry - rug.dy" fill="none" stroke="#DCE8FB" stroke-width="3" stroke-dasharray="2 12" stroke-linecap="round" />
      </svg>

      <!-- стена магазина: полка, плакат; коробка с игрушками в углу -->
      <AdminCouncilDecor v-if="wide" thing="shelf" class="council-move absolute left-0 top-0" :class="{ 'opacity-0': work }" :style="hung([532, 60, 156])" />
      <AdminCouncilDecor thing="poster" class="council-move absolute left-0 top-0" :style="hung(work ? scene.poster.work : scene.poster.at)" />
      <AdminCouncilDecor thing="toybox" class="council-move absolute left-0 top-0" :class="{ 'opacity-0': work }" :style="hung(scene.toybox)" />

      <!-- стол и кружки -->
      <div class="council-move absolute left-0 top-0 origin-top-left" :style="table.style">
        <svg :viewBox="table.view" class="absolute overflow-visible" :style="table.box">
          <ellipse cx="0" :cy="table.shade.y" :rx="table.shade.rx" :ry="table.shade.ry" fill="#2B4A86" opacity=".1" />
          <path :d="table.side" fill="#DDB079" />
          <ellipse cx="0" cy="0" :rx="table.rx" :ry="table.ry" fill="#F6DDB6" />
          <ellipse cx="0" cy="0" :rx="table.top.rx" :ry="table.top.ry" fill="#FCEBD0" />
          <path :d="table.shine" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".75" />
          <g v-for="(m, i) in mugs" :key="i" :transform="m.at">
            <ellipse cx="2" cy="1.5" rx="16" ry="4" fill="#B98A50" opacity=".3" />
            <path :d="m.ear" fill="none" stroke="#1F66C7" stroke-width="4" />
            <path d="M-12 -21 H12 V-5 A6 6 0 0 1 6 1 H-6 A6 6 0 0 1 -12 -5 Z" fill="#2F80ED" />
            <ellipse cx="0" cy="-21" rx="12" ry="3.6" fill="#1F66C7" />
            <path transform="translate(-8.4 -17.6) scale(.168)" :d="U" fill="#fff" />
          </g>
        </svg>
      </div>

      <!-- место владельца: спинка стула, зритель сидит за ней -->
      <div class="council-move absolute left-0 top-0 z-[1450]" :style="owner.style" data-testid="council-owner" :data-hot="owner.hot ? '' : undefined">
        <span class="absolute rounded-lg" :class="[wide ? 'top-[17px] h-[15px]' : 'top-[9px] h-2', owner.hot ? 'bg-[#8DB9F6]' : 'bg-[#DCE8FA]']" :style="px({ left: -owner.w * 0.43, width: owner.w * 0.86 })" />
        <span
          v-for="leg in [-1, 1]"
          :key="leg"
          class="absolute rounded"
          :class="[wide ? 'top-5 h-6 w-2' : 'top-2.5 h-[13px] w-[5px]', owner.hot ? 'bg-[#2F80ED]' : 'bg-[#C7DAF6]']"
          :style="{ left: `${leg * owner.w * 0.32 - (leg > 0 ? (wide ? 8 : 5) : 0)}px` }"
        />
        <span
          class="absolute box-border flex items-center justify-center whitespace-nowrap border-solid font-extrabold text-[#1A5BBB]"
          :class="[
            wide ? '-top-7 h-[54px] rounded-[17px] border-[3px] text-[15px]' : '-top-[15px] h-[30px] rounded-[10px] border-2 text-xs',
            owner.hot ? 'border-[#2F80ED] bg-[#EAF2FE] shadow-[0_0_0_7px_rgba(47,128,237,.18)]' : 'border-[#C7DAF6] bg-white shadow-[0_4px_10px_rgba(28,39,64,.1)]',
          ]"
          :style="px({ left: -owner.w / 2, width: owner.w })"
        >Ваше место</span>
      </div>

      <!-- подставки цвета команды -->
      <div v-for="s in stands" :key="s.id" class="council-move absolute left-0 top-0" :style="s.style">
        <svg viewBox="-60 -16 120 56" class="absolute overflow-visible" :style="s.box">
          <ellipse cx="0" cy="25" rx="57" ry="13" fill="#2B4A86" opacity=".12" />
          <path d="M-50 0 L-50 20 A50 14 0 0 0 50 20 L50 0 Z" :fill="s.team.color" />
          <ellipse cx="0" cy="0" rx="50" ry="14" :fill="s.team.top" />
        </svg>
      </div>

      <!-- роботы -->
      <div
        v-for="b in bots"
        :key="b.id"
        class="council-move absolute left-0 top-0"
        :style="b.style"
        data-testid="council-seat"
        :data-speaker="b.id"
        :data-mood="b.mood"
        :data-pose="b.pose"
        :data-talks="b.talks ? '' : undefined"
        :data-late="sits(b.id) ? undefined : ''"
      >
        <span v-if="b.halo" class="council-in absolute rounded-full bg-[radial-gradient(circle,rgba(255,211,107,.8)_0%,rgba(255,218,128,.42)_46%,rgba(255,224,146,0)_70%)]" :style="b.halo" />
        <div class="council-move absolute" :style="b.box">
          <AdminCouncilRobot :role="b.id" :mood="b.mood" :pose="b.pose" :move="b.move" :look="b.look" :blink="!b.talks" :detail="wide ? 'full' : 'mini'" :free="!!b.station" :failed="b.station?.failed" />
        </div>
        <AdminCouncilDesk v-if="b.station" :who="b.id" :color="b.team.color" :top="b.team.top" class="council-in absolute" :class="wide ? '-left-[72px] -top-11 h-[74px] w-36' : '-left-[33px] -top-[22px] h-[34px] w-[66px]'" />
      </div>

      <!-- таблички с именами -->
      <div v-for="t in tags.filter(x => !stationOf(x.id))" :key="t.id" class="council-move absolute left-0 top-0 z-[1500]" :style="t.style">
        <span
          class="absolute flex -translate-x-1/2 -translate-y-1/2 items-center whitespace-nowrap rounded-full font-extrabold"
          :class="[
            wide ? 'gap-1.5 px-2.5 py-[3px] text-[13px] leading-[18px]' : 'gap-1 px-[7px] py-0.5 text-[11px] leading-[15px]',
            t.talks ? 'bg-[#1C2740] text-white' : t.late ? 'bg-[#F1F4F8] text-[#5F6B7C]' : 'bg-white',
            t.late ? 'shadow-[inset_0_0_0_1.5px_#D3DAE6]' : 'shadow-[0_2px_6px_rgba(28,39,64,.16)]',
          ]"
        >
          {{ t.text }}
          <span v-if="t.writes" class="flex gap-0.5" data-testid="council-seat-typing" :data-speaker="t.id">
            <i v-for="d in 3" :key="d" class="council-dot size-1 rounded-full bg-current" :style="{ animationDelay: `${(d - 1) * 0.16}s` }" />
          </span>
        </span>
      </div>

      <!-- рабочие места: имя, дело, полоска -->
      <div v-for="s in stations" :key="s.id" class="absolute left-0 top-0 z-[1500]" :style="s.style" data-testid="council-station" :data-robot="s.id" :data-state="s.state">
        <span
          class="council-in absolute top-0 box-border flex flex-col bg-white shadow-[0_3px_10px_rgba(28,39,64,.13)]"
          :class="wide ? 'rounded-xl px-3 pb-[9px] pt-1.5 leading-[18px]' : 'rounded-[9px] px-2 pb-1.5 pt-[3px] leading-[14px]'"
          :style="s.box"
        >
          <b class="font-extrabold">{{ s.name }}</b>
          <span class="truncate font-semibold" :class="s.state === 'ok' ? 'text-[#0B6B35]' : 'text-[#4E5C74]'" data-testid="council-station-task">{{ s.text }}</span>
          <span class="relative block overflow-hidden rounded" :class="[wide ? 'mt-[5px] h-1' : 'mt-[3px] h-[3px]', s.state === 'idle' ? 'bg-[#EDF0F5]' : 'bg-[#DCE8FB]']">
            <i v-if="s.state !== 'idle'" class="absolute inset-y-0 left-0 rounded" :class="s.state === 'ok' ? 'w-full bg-[#27AE60]' : 'council-slide w-[38%] bg-[#2F80ED]'" />
          </span>
        </span>
      </div>

      <!-- листок с планом на столе -->
      <svg v-if="sheet" viewBox="0 0 108 92" class="council-in absolute z-[1300] overflow-visible" :style="sheet.box" data-testid="council-sheet">
        <rect x="3" y="5" width="102" height="86" rx="12" fill="#C89A62" opacity=".28" />
        <rect x="3" y="1" width="102" height="86" rx="12" fill="#fff" />
        <g v-for="(r, i) in sheet.rows" :key="i" :transform="r.at" :data-done="r.done ? '' : undefined">
          <rect width="17" height="17" rx="5.5" :fill="r.done ? '#1E8E4E' : '#fff'" :stroke="r.done ? '#1E8E4E' : '#B4C0D3'" stroke-width="2" />
          <path v-if="r.done" d="M4.4 8.8l3 3 5.4-6" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
          <rect x="26" y="5.5" :width="r.w" height="6" rx="3" :fill="r.done ? '#A9DDBE' : '#D5DDE9'" />
        </g>
      </svg>

      <!-- идеи: сначала стикеры, потом пункты плана -->
      <div
        v-for="c in cards"
        :key="c.id"
        class="council-move pointer-events-none absolute left-0 top-0"
        :class="[!c.shown ? 'opacity-0' : c.weak ? 'opacity-50 grayscale-[.75]' : '']"
        :style="c.style"
        data-testid="council-idea"
        :data-shown="c.shown ? '' : undefined"
        :data-row="c.row ? '' : undefined"
        :data-weak="c.weak ? '' : undefined"
        :data-votes="c.votes"
      >
        <div
          class="absolute inset-0 box-border flex items-center"
          :class="[
            wide ? 'gap-2.5' : 'gap-2',
            c.row ? (wide ? 'rounded-xl px-3' : 'rounded-[10px] pl-[9px] pr-1') : (wide ? 'rounded-[14px] pb-3 pl-4 pr-2.5 pt-1' : 'rounded-[9px] pb-[7px] pl-3 pr-1.5 pt-0.5'),
            { 'shadow-[0_5px_12px_rgba(118,79,28,.2)]': !c.weak },
          ]"
          :style="{ background: c.paper }"
        >
          <span v-if="c.row" class="flex shrink-0 items-center justify-center rounded-full bg-[#1A66D2] font-extrabold text-white" :class="wide ? 'size-[26px] text-[15px]' : 'size-5 text-xs'">{{ c.n }}</span>
          <span
            class="min-w-0 [overflow-wrap:anywhere]"
            :class="c.row ? 'truncate font-extrabold leading-tight' : wide ? 'line-clamp-3 font-bold leading-[18.5px]' : 'line-clamp-2 font-bold leading-[14.5px]'"
            :style="{ fontSize: `${c.font}px` }"
          >{{ c.text }}</span>
        </div>
        <template v-if="!c.row && c.shown">
          <span class="absolute rounded-full bg-white shadow-[0_2px_6px_rgba(28,39,64,.18)]" :class="wide ? '-left-[13px] -top-[15px] size-9 px-[3.5px] py-[5px]' : '-left-2 -top-[9px] size-[22px] px-0.5 py-[3px]'">
            <AdminCouncilRobot :role="c.by" head />
          </span>
          <span
            v-if="c.votes"
            class="absolute flex items-center rounded-full bg-[#1A66D2] font-extrabold text-white shadow-[0_2px_6px_rgba(28,39,64,.2)]"
            :class="wide ? '-bottom-2.5 -right-[7px] h-6 gap-1 pl-[7px] pr-[9px] text-[13px]' : '-bottom-[7px] -right-[5px] h-[18px] gap-[3px] pl-[5px] pr-1.5 text-[11.5px]'"
          >
            <ThumbsUp :class="wide ? 'size-3.5' : 'size-[11px]'" :stroke-width="2.6" />за {{ c.votes }}
          </span>
        </template>
      </div>
      <span
        v-if="more"
        class="council-in absolute left-0 top-0 z-[1110] font-extrabold text-[#8A5A1F]"
        :class="wide ? 'text-[15px]' : 'text-xs'"
        :style="moreAt"
      ><span class="absolute -translate-x-1/2 whitespace-nowrap">и ещё {{ more }}</span></span>

      <div
        v-if="agreed"
        class="council-in absolute z-[1200] flex w-[300px] items-center justify-center font-black leading-[1.35] tracking-[-0.01em]"
        :class="wide ? 'gap-[9px]' : 'gap-1.5'"
        :style="{ left: `${scene.plan.title[0] - 150}px`, top: `${scene.plan.title[1] - scene.plan.titleFont * 0.75}px`, fontSize: `${scene.plan.titleFont}px` }"
        data-testid="council-agreed"
      >
        <svg :class="wide ? 'size-7' : 'size-5'" viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="11" fill="#1E8E4E" />
          <path d="M7 12.4l3.4 3.4L17 9" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        Договорились
      </div>

      <!-- облачко того, кто говорит -->
      <Transition name="council-bubble" mode="out-in">
        <div v-if="bubble" :key="bubble.id" class="pointer-events-none absolute inset-0 z-[3000] drop-shadow-[0_6px_12px_rgba(28,39,64,.2)]">
          <svg :viewBox="`0 0 ${scene.width} ${scene.height}`" class="absolute inset-0 size-full overflow-visible">
            <path :d="bubble.tail" fill="#fff" />
          </svg>
          <div
            class="absolute box-border bg-white text-center font-bold"
            :class="wide ? 'rounded-2xl py-2.5' : 'rounded-[13px] py-1.5'"
            :style="{ ...bubble.box, fontSize: `${scene.bubbleFont[0]}px`, lineHeight: `${scene.bubbleFont[1]}px` }"
            data-testid="council-bubble"
            :data-speaker="bubble.speaker"
            :data-kind="bubble.kind"
          >
            <span v-if="bubble.name" class="block truncate font-extrabold text-[#5F6B7C]" :class="wide ? 'px-3.5 text-[13px] leading-[18px]' : 'px-2 text-[11px] leading-[15px]'" data-testid="council-bubble-name">{{ bubble.name }}</span>
            <!-- Поля — у самого текста: многоточие обрезанной строки заходит на них, а не режется -->
            <p class="text-balance [overflow-wrap:anywhere]" :class="wide ? 'line-clamp-2 px-3.5' : 'line-clamp-3 px-2'" data-testid="council-bubble-text">
              {{ bubble.text }}
            </p>
          </div>
        </div>
      </Transition>

      <!-- цвета команд -->
      <div v-if="wide" class="absolute inset-x-0 top-[705px] z-[1500] flex justify-center gap-5 text-[13px] font-bold leading-[18px] text-[#4E5C74]">
        <span v-for="t in COUNCIL_TEAM" :key="t.name" class="inline-flex items-center gap-[7px]"><i class="size-[11px] rounded-full" :style="{ background: t.color }" />{{ t.name }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* Робот переходит, карточка едет; прозрачность — быстрее */
.council-move {
  transition:
    transform 1.1s cubic-bezier(0.45, 0.05, 0.25, 1),
    opacity 0.5s ease,
    width 0.8s cubic-bezier(0.45, 0.05, 0.25, 1),
    height 0.8s cubic-bezier(0.45, 0.05, 0.25, 1),
    left 0.8s cubic-bezier(0.45, 0.05, 0.25, 1),
    top 0.8s cubic-bezier(0.45, 0.05, 0.25, 1),
    filter 0.6s ease;
}
.council-in,
.council-bubble-enter-active {
  animation: council-in 0.4s cubic-bezier(0.3, 1.3, 0.5, 1) both;
}
@keyframes council-in {
  from {
    opacity: 0;
    transform: translateY(8px) scale(0.96);
  }
}
.council-bubble-leave-active {
  transition:
    transform 0.3s ease,
    opacity 0.3s ease;
}
.council-bubble-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}
.council-slide {
  animation: council-slide 1.5s ease-in-out infinite alternate;
}
@keyframes council-slide {
  to {
    left: 62%;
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
  .council-move,
  .council-bubble-leave-active {
    transition: none;
  }
  .council-in,
  .council-bubble-enter-active,
  .council-slide,
  .council-dot {
    animation: none;
  }
}
</style>
