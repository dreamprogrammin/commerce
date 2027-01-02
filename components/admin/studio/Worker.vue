<script setup lang="ts">
import type { Point, Tool } from '@/utils/studio/room'
import type { StudioThingName } from '@/utils/studio/studioArt'
import { useStudio } from '@/composables/admin/useBannerStudio'
import { useRoom } from '@/composables/admin/useStudioRoom'
import { cutLine, EASEL, fitBox, handMove, LEAF, onPaper, PAPER, playHand, place as put, reach, shoulder, TIME, toolOf, toPath, toRobot } from '@/utils/studio/room'

/**
 * Робот за делом: рука с инструментом и то, что под ней, — фото под лупой,
 * листок, бумага с игрушкой, наклейка на холсте. Настоящее дело длится, сколько
 * длится, поэтому движения идут по кругу (utils/studio/room.ts).
 */
const { hero } = useStudio()
const { robot: { step }, calm, layout, desk, firstPhoto, beat, spot, marks } = useRoom()

const px = (n: number) => `${Math.round(n * 10) / 10}px`
/** Точка комнаты глазами робота: всё здесь лежит внутри него. */
const see = (x: number, y: number) => toRobot([x, y], spot.value)

// ---------- вырезает ----------

const paper = computed(() => {
  const h = step.value === 'cut' ? hero.value : null
  if (!h)
    return null
  const at = onPaper(h.map.ratio)
  const line = cutLine(h.map).map(([x, y]): Point => [at.x + x * at.w, at.y + y * at.h])
  const own = line.map(([x, y]): Point => [x - PAPER.x, y - PAPER.y])
  const whole = [...own, own[0]!]
  const part = own.length / 12
  return {
    at,
    line,
    whole: toPath(whole),
    // Пройденное — сплошной линией, кусочек за кусочком
    parts: Array.from({ length: 12 }, (_, i) => ({
      d: toPath(whole.slice(i * part, (i + 1) * part + 1)),
      style: calm.value ? { opacity: i < 3 ? 1 : 0 } : { '--ms': `${TIME.cut}ms`, '--at': `${Math.round((i + 1) / 12 * TIME.cut * 0.92 - TIME.cut * 0.01)}ms` },
    })),
  }
})
const toy = useTemplateRef('toy')
watchPostEffect(() => {
  const [el, at] = [toy.value, paper.value?.at]
  if (!el || !at || !hero.value)
    return
  el.width = Math.round(at.w * 3)
  el.height = Math.round(at.h * 3)
  const pen = el.getContext('2d')!
  pen.imageSmoothingQuality = 'high'
  pen.drawImage(hero.value.canvas, 0, 0, el.width, el.height)
})

// ---------- проверяет ----------

/** Наклейка на холсте, у которого стоит. */
const target = computed<Point | null>(() => {
  const [mark, e] = [marks[beat.value.easel], layout.value.easels[beat.value.easel]]
  if (step.value !== 'look' || !mark || !e)
    return null
  const { width: w, height: h } = fitBox(mark.ratio, 318, mark.ratio > 2 ? 146.3 : 160)
  // Кисть — чуть ниже и левее середины, чтобы не закрывать цифру
  return see(e.x + (EASEL.w / 2 - w / 2 + (mark.x - mark.d * 0.22) * w) * e.s, e.y + (EASEL.ledge - 0.3 - h + mark.y * h + mark.d * 0.4 * w) * e.s)
})

// ---------- рука ----------

const move = computed(() => handMove(step.value!, beat.value, paper.value?.line ?? null, target.value))
const tool = computed(() => ({ id: move.value.hand.tool, ...toolOf(move.value.hand.tool) }))
const SIZE: Record<Tool, [w: number, h: number]> = { loupe: [100, 128], pencil: [16, 84], scissors: [56, 92], brush: [20, 104] }
const grip = computed(() => {
  const { id, at: [x, y], s } = tool.value
  return { width: `${SIZE[id][0]}px`, height: `${SIZE[id][1]}px`, transformOrigin: '0 0', transform: `translate(${-x * s}px, ${-y * s}px) scale(${s})` }
})
const pose = reach(move.value.hand)
const [arm, hand] = [useTemplateRef<HTMLElement>('arm'), useTemplateRef<HTMLElement>('hand')] as const
let first = true
function play() {
  if (!arm.value || !hand.value)
    return
  playHand(arm.value, hand.value, move.value, calm.value, first)
  first = false
}
onMounted(play)
watch([move, calm], play, { flush: 'post' })

// ---------- пишет ----------

const LINES = [[22, 1], [40, 2], [58, 3]] as const
/** Листок: пишет; хороший прикалывает к доске, слабый комкает — и в корзину. */
const leaf = computed(() => {
  if (step.value !== 'think')
    return null
  const { act, n, pinned } = beat.value
  const { board, basket } = layout.value
  const note = see(board.x + (16 + pinned * 74) * board.s, board.y + (24 + pinned % 2 * 14) * board.s)
  const [bx, by] = see(basket.x + 25 * basket.s, basket.y + 2 * basket.s)
  const k = basket.s / spot.value.s * 1.05
  return {
    // Один листок на «написал и решил»
    key: act === 'write' ? n : n - 1,
    act,
    style: {
      'left': px(LEAF.x),
      'top': px(LEAF.y),
      'width': px(LEAF.w),
      'height': px(LEAF.h),
      'transformOrigin': act === 'pin' ? '0 0' : '50% 50%',
      '--bx': px(note[0] - LEAF.x),
      '--by': px(note[1] - LEAF.y),
      '--bs': (72 * board.s / spot.value.s / LEAF.w).toFixed(3),
    },
    rows: LINES.slice(0, calm.value ? 2 : 3).map(([y, i]) => ({
      name: `line${i}` as StudioThingName,
      style: { left: '14px', top: px(y - 8), width: '66px', height: '11.5px' },
      late: act === 'write' ? { animationDelay: `${(0.26 + (i - 1) * 0.78).toFixed(2)}s` } : { animation: 'none' },
    })),
    ball: act === 'drop'
      ? { 'left': px(LEAF.x + 36), 'top': px(LEAF.y + 24), 'width': px(32 * k), 'height': px(30 * k), '--tx': px(bx - LEAF.x - 36), '--ty': px(by - LEAF.y - 24) }
      : null,
  }
})

// ---------- рассматривает ----------

/** Под стеклом то же фото, крупнее. */
const glass = computed(() => {
  if (step.value !== 'photos')
    return null
  const { photos: { step: gap, y, size } } = layout.value
  const [x, s] = [spot.value.x, spot.value.s]
  const [big, r, cx, cy] = [1.75 / s, 35, 166, 196]
  return {
    style: { left: px(cx - r), top: px(cy - r), width: px(r * 2), height: px(r * 2) },
    shift: { transform: `translate(${px((firstPhoto.value - x - cx * s) * big)}, ${px((y + 5 + size / 2 - spot.value.y - cy * s) * big)})` },
    photos: desk.value.map((src, i) => ({ src, style: { left: px(gap * big * i), top: 0, width: px(size * big), height: px(size * big) } })),
  }
})
</script>

<template>
  <div class="sb-worker sb-front" :style="put(spot)" aria-hidden="true">
    <template v-if="leaf">
      <div :key="`leaf-${leaf.key}`" class="sb-leaf" :class="{ 'sb-leaf-pin': leaf.act === 'pin', 'sb-leaf-drop': leaf.act === 'drop' }" :style="leaf.style">
        <AdminStudioThing name="leaf" />
        <span v-for="row in leaf.rows" :key="row.name" class="sb-row" :style="row.style"><span :style="row.late"><span><AdminStudioThing :name="row.name" /></span></span></span>
      </div>
      <span v-if="leaf.ball" :key="`ball-${leaf.key}`" class="sb-toss" :style="leaf.ball"><span><AdminStudioThing name="ball" /></span></span>
    </template>

    <div v-if="paper" class="sb-cut" :style="{ left: px(PAPER.x), top: px(PAPER.y), width: px(PAPER.w), height: px(PAPER.h) }">
      <canvas ref="toy" :style="{ left: px(paper.at.x - PAPER.x), top: px(paper.at.y - PAPER.y), width: px(paper.at.w), height: px(paper.at.h) }" />
      <svg :viewBox="`0 0 ${PAPER.w} ${PAPER.h}`">
        <path :d="paper.whole" stroke="#9FB2D0" stroke-width="1.6" stroke-dasharray="3.5 4.5" />
        <path v-for="(part, i) in paper.parts" :key="i" class="sb-trace" :style="part.style" :d="part.d" stroke="#F0407F" stroke-width="2.4" />
      </svg>
    </div>

    <div v-if="glass" class="sb-glass" :style="glass.style">
      <div :style="glass.shift">
        <img v-for="p in glass.photos" :key="p.src" :src="p.src" alt="" :style="p.style">
      </div>
    </div>

    <div ref="arm" class="sb-arm" :style="{ transform: pose.arm }">
      <AdminStudioThing name="arm" stretch />
    </div>
    <div class="sb-joint" :style="shoulder">
      <AdminStudioThing name="joint" />
    </div>
    <div ref="hand" class="sb-hand" :style="{ transform: pose.hand }">
      <div :style="grip">
        <template v-if="tool.id === 'scissors'">
          <span class="sb-snip-a"><AdminStudioThing name="scissorsA" /></span>
          <span class="sb-snip-b"><AdminStudioThing name="scissorsB" /></span>
        </template>
        <AdminStudioThing v-else :name="tool.thing" />
      </div>
      <div class="sb-palm" :style="{ left: '-10.2px', top: px(tool.grip - 10.2) }">
        <AdminStudioThing name="palm" />
      </div>
    </div>
  </div>
</template>
