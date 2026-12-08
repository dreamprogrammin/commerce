<script setup lang="ts">
import { gsap } from 'gsap'
import Button from '@/components/ui/button/Button.vue'

/*
 * Арена «ИИ-агенты» (8.12.2026). Постановка владельца: «показать работу
 * мультиагентной системы в виде живого мультфильма, где главный Робот-Босс
 * (Оркестратор) раздаёт пинки роботам-работникам, а над их головами всплывают
 * облака мыслей». Рисунок — свой SVG, сцены — GSAP.
 *
 * Это мультфильм, а не пульт: сцены ничего не запускают — ни модели, ни
 * Telegram, ни запросов к серверу. Настоящая команда агентов работает на
 * «Прокачать ИИ» (AkTeam.vue).
 *
 * Состояние между сценами живёт: пнутый Копирайтер пишет, пока не кончится
 * рабочий день; разбуженный Закупщик парсит, пока его не уложит вечер.
 * «Полный цикл за день» начинается утром и кончается вечером — ровно 10 с.
 *
 * «Уменьшить движение» — роботы стоят, облака сменяются без полёта, сцены
 * идут то же время. Страницы держатся в keepalive (app.vue) — уходя со
 * страницы, всё ставим на паузу.
 */

type AgentId = 'boss' | 'copy' | 'parser'
type SceneName = 'kick' | 'wake' | 'day'
type CopyState = 'lazy' | 'writing'
type ParserState = 'asleep' | 'parsing'
type LoopName = 'steam' | 'write' | 'snore' | 'radar'
type Tl = gsap.core.Timeline
interface Point { x: number, y: number }

const REDUCE = '(prefers-reduced-motion: reduce)'
const DAY_START = 9 * 60
const DAY_END = 18 * 60
const SKY = { morning: '#bfe3fb', noon: '#7cc8f5', sunset: '#fdba74', night: '#1e1b4b' } as const
const LOOPS: readonly LoopName[] = ['steam', 'write', 'snore', 'radar']

const AGENTS: readonly { id: AgentId, name: string }[] = [
  { id: 'boss', name: 'Оркестратор' },
  { id: 'copy', name: 'Копирайтер · SEO' },
  { id: 'parser', name: 'Закупщик · парсер' },
]
const NAME: Record<AgentId, string> = { boss: 'Босс', copy: 'Копирайтер', parser: 'Закупщик' }

const LINE = {
  bossIdle: 'Кто сегодня работает? 🤔',
  copyLazy: 'Вдохновения нет… может, кофе? ☕',
  asleep: 'Zzz…',
  kicked: 'Ай! Понял, пишу SEO для CADA!',
  parsing: 'Парсю Telegram MokaToys…',
} as const

/**
 * Ячейка сетки. Узкая сцена — Босс слева во весь рост, работники справа друг
 * под другом. Широкая (от 896 px) — все трое в ряд: в две строки сцена выше
 * 600 px и на ноутбуке 1366×768 под шапкой и пультом не помещается
 */
const CELL: Record<AgentId, string> = {
  boss: 'col-start-1 row-span-2 row-start-1 items-end justify-center pt-[96px] @2xl:pt-[104px] @4xl:row-span-1',
  copy: 'col-start-2 row-start-1 items-end justify-center pt-[104px] @2xl:justify-start @2xl:pl-[12%] @2xl:pt-[100px] @4xl:justify-center @4xl:pl-0',
  parser: 'col-start-2 row-start-2 items-end justify-center pt-[92px] @2xl:justify-start @2xl:pl-[30%] @2xl:pt-[100px] @4xl:col-start-3 @4xl:row-start-1 @4xl:justify-center @4xl:pl-0',
}
/**
 * Облако над головой. У работников на узкой сцене — правым краем по роботу:
 * справа у них край сцены, а Копирайтер ещё и улетает туда от пинка
 */
const CLOUD: Record<AgentId, string> = {
  boss: 'left-1/2 -translate-x-1/2',
  copy: 'right-0 @2xl:right-auto @2xl:left-1/2 @2xl:-translate-x-1/2',
  parser: 'right-0 @2xl:right-auto @2xl:left-1/2 @2xl:-translate-x-1/2',
}
const TAIL: Record<AgentId, [string, string]> = {
  boss: ['left-[44%]', 'left-[40%]'],
  copy: ['right-[26%] @2xl:right-auto @2xl:left-[44%]', 'right-[30%] @2xl:right-auto @2xl:left-[40%]'],
  parser: ['right-[26%] @2xl:right-auto @2xl:left-[44%]', 'right-[30%] @2xl:right-auto @2xl:left-[40%]'],
}
/** Куда разлетаются клочки лопнувшего облака, px от центра */
const PUFF: readonly Point[] = [{ x: -34, y: -16 }, { x: 30, y: -22 }, { x: -24, y: 16 }, { x: 28, y: 14 }]
const NOTES = ['♪', '♫', '♪'] as const
const BARS = [14, 24, 18, 30, 22] as const

const stage = useTemplateRef<HTMLElement>('stage')
const thoughts = reactive<Record<AgentId, string>>({ boss: LINE.bossIdle, copy: LINE.copyLazy, parser: LINE.asleep })
/** Последняя реплика — для экранного диктора */
const heard = ref('')
const minutes = ref(DAY_START)
const clock = computed(() => `${String(Math.floor(minutes.value / 60)).padStart(2, '0')}:${String(minutes.value % 60).padStart(2, '0')}`)
const dayPart = computed(() => minutes.value < 12 * 60 ? 'утро' : minutes.value < 17 * 60 ? 'день' : 'вечер')
const scene = ref<SceneName | null>(null)
const ready = ref(false)
const busy = computed(() => scene.value !== null)

const state: { copy: CopyState, parser: ParserState } = { copy: 'lazy', parser: 'asleep' }
let ctx: gsap.Context | null = null
let mq: MediaQueryList | null = null
let motion = true
let idle: Tl | null = null
let current: Tl | null = null
let settle: (() => void) | null = null
const loops = new Map<LoopName, gsap.core.Animation>()

// ---------- геометрия ----------

const robot = (id: AgentId) => `[data-testid="arena-robot"][data-agent="${id}"]`
const fly = (id: AgentId) => `[data-fly="${id}"]`

/** Точка внутри элемента в координатах сцены; fx, fy — доли его ширины и высоты */
function pointIn(sel: string, fx: number, fy: number): Point {
  const s = stage.value?.getBoundingClientRect()
  const r = stage.value?.querySelector(sel)?.getBoundingClientRect()
  if (!s || !r)
    return { x: 0, y: 0 }
  return { x: r.left - s.left + r.width * fx, y: r.top - s.top + r.height * fy }
}

/**
 * Насколько отлетит Копирайтер. Он летит вместе с облаком; справа — край сцены,
 * а в ряд на широкой сцене — ещё и Закупщик с его облаком. Делим на 1,32:
 * elastic перелетает цель примерно на четверть
 */
function kickDistance(): number {
  const root = stage.value
  if (!root)
    return 40
  const rect = (sel: string) => root.querySelector(sel)?.getBoundingClientRect()
  const real = (r: DOMRect | undefined): r is DOMRect => !!r
  const s = root.getBoundingClientRect()
  const moving = [rect(robot('copy')), rect('[data-cloud="copy"]')].filter(real)
  const others = [rect(robot('parser')), rect('[data-cloud="parser"]')].filter(real)
  let space = Number.POSITIVE_INFINITY
  for (const m of moving) {
    space = Math.min(space, s.right - 8 - m.right)
    // С запасом на подскок в полёте
    for (const o of others.filter(o => o.left >= m.right - 1 && o.top < m.bottom && o.bottom > m.top - 30))
      space = Math.min(space, o.left - 8 - m.right)
  }
  return Math.max(20, Math.min(170, space / 1.32))
}

// ---------- облака ----------

function speak(who: AgentId, text: string) {
  thoughts[who] = text
  heard.value = `${NAME[who]}: ${text}`
}

/** Старое облако лопается, новое вылетает с текстом */
function say(tl: Tl, who: AgentId, text: string, at: number, m: boolean) {
  const cloud = `[data-cloud="${who}"]`
  if (!m) {
    tl.to(cloud, { opacity: 0, duration: 0.12 }, at)
      .call(speak, [who, text], at + 0.12)
      .to(cloud, { opacity: 1, duration: 0.2 }, at + 0.14)
    return
  }
  tl.to(cloud, { scale: 1.12, duration: 0.08, ease: 'power1.out' }, at)
    .to(cloud, { scale: 0.25, opacity: 0, duration: 0.14, ease: 'power2.in' }, at + 0.08)
    .fromTo(`[data-puff="${who}"]`, { x: 0, y: 0, scale: 1, opacity: 0.95 }, {
      x: i => PUFF[i]?.x ?? 0,
      y: i => PUFF[i]?.y ?? 0,
      scale: 0.3,
      opacity: 0,
      duration: 0.45,
      ease: 'power2.out',
      immediateRender: false,
    }, at + 0.16)
    .call(speak, [who, text], at + 0.22)
    .fromTo(cloud, { scale: 0.3, y: 12, opacity: 0 }, { scale: 1, y: 0, opacity: 1, duration: 0.5, ease: 'back.out(2.2)', immediateRender: false }, at + 0.26)
}

// ---------- постоянные петли: пар от кофе, перо, храп, радар ----------

const MAKE: Record<LoopName, () => gsap.core.Animation> = {
  steam: () => gsap.timeline({ repeat: -1 })
    .fromTo('.copy-steam', { y: 4, opacity: 0 }, { y: -3, opacity: 0.85, duration: 0.7, ease: 'sine.out', stagger: 0.35 })
    .to('.copy-steam', { y: -10, opacity: 0, duration: 0.6, ease: 'sine.in', stagger: 0.35 }, 0.7),
  write: () => gsap.timeline({ repeat: -1, repeatDelay: 0.3 })
    .set('.copy-line', { strokeDashoffset: 30 })
    .to('.copy-line', { strokeDashoffset: 0, duration: 0.5, ease: 'none', stagger: 0.55 }, 0.05)
    .to('.copy-quill', { keyframes: { rotation: [0, -10, 3, -8, 4, -6, 0], x: [0, -6, -2, -8, -3, -5, 0] }, duration: 2.3, ease: 'none' }, 0),
  snore: () => gsap.timeline({ repeat: -1 })
    .fromTo('.parser-z', { x: 0, y: 6, scale: 0.5, opacity: 0 }, { x: 6, y: -6, scale: 1, opacity: 1, duration: 0.9, ease: 'sine.out', stagger: 0.45 })
    .to('.parser-z', { opacity: 0, duration: 0.45, stagger: 0.45 }, 0.9),
  radar: () => gsap.timeline()
    .to('.parser-dish', { scaleX: -1, duration: 0.55, ease: 'sine.inOut', yoyo: true, repeat: -1 }, 0)
    .fromTo('.parser-wave', { scale: 0.4, opacity: 0.9 }, { scale: 1.5, opacity: 0, duration: 1.2, ease: 'sine.out', stagger: { each: 0.4, repeat: -1 } }, 0)
    .to('.parser-beacon', { opacity: 0.25, duration: 0.45, yoyo: true, repeat: -1 }, 0),
}
/** Как то же самое выглядит без движения — и после остановки петли */
const STILL: Record<LoopName, () => void> = {
  steam: () => gsap.set('.copy-steam', { y: 0, opacity: state.copy === 'lazy' ? 0.7 : 0 }),
  write: () => {
    gsap.set('.copy-quill', { rotation: 0, x: 0 })
    gsap.set('.copy-line', { strokeDashoffset: (i: number) => state.copy === 'lazy' && i > 0 ? 30 : 0 })
  },
  snore: () => gsap.set('.parser-z', { x: 0, y: 0, scale: 1, opacity: state.parser === 'asleep' ? 1 : 0 }),
  radar: () => {
    gsap.set('.parser-dish', { scaleX: 1 })
    gsap.set('.parser-wave', { scale: 1, opacity: state.parser === 'parsing' ? 0.45 : 0 })
    gsap.set('.parser-beacon', { opacity: 1 })
  },
}
const WANT: Record<LoopName, () => boolean> = {
  steam: () => state.copy === 'lazy',
  write: () => state.copy === 'writing',
  snore: () => state.parser === 'asleep',
  radar: () => state.parser === 'parsing',
}

function stopLoop(name: LoopName) {
  loops.get(name)?.kill()
  loops.delete(name)
}

/** Петли — по состоянию роботов и «уменьшить движение» */
function syncLoops() {
  ctx?.add(() => {
    for (const name of LOOPS) {
      const want = motion && WANT[name]()
      if (!want) {
        stopLoop(name)
        STILL[name]()
      }
      else if (!loops.has(name)) {
        STILL[name]()
        loops.set(name, MAKE[name]())
      }
    }
  })
}

function blink(sel: string, every: number): Tl {
  return gsap.timeline({ repeat: -1, repeatDelay: every })
    .to(sel, { scaleY: 0.1, duration: 0.07, yoyo: true, repeat: 1, ease: 'power1.inOut' })
}

/** Парение облаков, дыхание и моргание — пока движение не выключено */
function syncIdle() {
  const root = stage.value
  if (!ctx || !root)
    return
  if (!motion) {
    idle?.kill()
    idle = null
    ctx.add(() => gsap.set(['[data-float]', '.boss-bob', '.copy-rig', '.parser-rig', '.boss-eyes', '.copy-eyes', '.parser-eyes-open'], { y: 0, rotation: 0, scaleY: 1 }))
    return
  }
  if (idle)
    return
  ctx.add(() => {
    const tl = gsap.timeline()
    root.querySelectorAll('[data-float]').forEach((el, i) => {
      tl.to(el, { y: -5, rotation: i % 2 ? 0.8 : -0.8, duration: 2 + i * 0.35, ease: 'sine.inOut', yoyo: true, repeat: -1 }, i * 0.4)
    })
    tl.to('.boss-bob', { y: -3, duration: 1.7, ease: 'sine.inOut', yoyo: true, repeat: -1 }, 0)
      .to('.copy-rig', { y: -2, duration: 1.5, ease: 'sine.inOut', yoyo: true, repeat: -1 }, 0.3)
      .to('.parser-rig', { y: -2, duration: 1.9, ease: 'sine.inOut', yoyo: true, repeat: -1 }, 0.6)
      .add(blink('.boss-eyes', 3.4), 1)
      .add(blink('.copy-eyes', 2.8), 1.8)
      .add(blink('.parser-eyes-open', 3.1), 2.4)
    idle = tl
  })
}

// ---------- кусочки сцен ----------

/** Пинок: замах, удар, «БАЦ!», Копирайтер улетает вправо и пружинит. Возвращает миг удара */
function kick(tl: Tl, at: number, m: boolean): number {
  const impact = at + 0.36
  const bam = pointIn(robot('copy'), 0.12, 0.55)
  const lazy = state.copy === 'lazy'
  if (m) {
    const dist = kickDistance()
    tl.to('.boss-brows', { y: 2, duration: 0.15 }, at)
      .to('.boss-rig', { rotation: -5, duration: 0.28, ease: 'power2.in' }, at)
      .to('.boss-leg-r', { rotation: 24, duration: 0.28, ease: 'power2.in' }, at)
      .to('.boss-arm-l', { rotation: 14, duration: 0.28, ease: 'power2.in' }, at)
      .to('.boss-arm-r', { rotation: -16, duration: 0.28, ease: 'power2.in' }, at)
      .to('.boss-leg-r', { rotation: -84, duration: 0.12, ease: 'power4.out' }, at + 0.28)
      .to('.boss-rig', { rotation: 6, duration: 0.12, ease: 'power3.out' }, at + 0.28)
      .to('.boss-arm-l', { rotation: -28, duration: 0.14, ease: 'power3.out' }, at + 0.28)
      .to('.boss-arm-r', { rotation: 34, duration: 0.14, ease: 'power3.out' }, at + 0.28)
      .fromTo('.boss-whoosh', { opacity: 0, strokeDashoffset: 40 }, { opacity: 1, strokeDashoffset: 0, duration: 0.14, immediateRender: false }, at + 0.28)
      .to('.boss-whoosh', { opacity: 0, duration: 0.3 }, at + 0.5)
      .to(['.boss-leg-r', '.boss-rig', '.boss-arm-l', '.boss-arm-r'], { rotation: 0, duration: 0.55, ease: 'back.out(1.6)' }, at + 0.72)
      .to('.boss-brows', { y: 0, duration: 0.3 }, at + 0.9)
      .fromTo('[data-grid]', { x: -4 }, { x: 0, duration: 0.35, ease: 'elastic.out(1, 0.3)', immediateRender: false }, impact)
      .fromTo('.arena-bam', { x: bam.x, y: bam.y, xPercent: -50, yPercent: -50, scale: 0.2, rotation: -14, opacity: 1 }, { scale: 1.15, rotation: 0, duration: 0.22, ease: 'back.out(3)', immediateRender: false }, impact)
      .to('.arena-bam', { opacity: 0, scale: 0.8, duration: 0.3 }, impact + 0.6)
      // Полёт: ease из постановки — elastic.out(1, 0.4), смешной пружинистый отскок
      .to(fly('copy'), { x: dist, duration: 1.3, ease: 'elastic.out(1, 0.4)' }, impact)
      .to(fly('copy'), { y: -26, duration: 0.22, ease: 'power2.out' }, impact)
      .to(fly('copy'), { y: 0, duration: 0.55, ease: 'bounce.out' }, impact + 0.22)
      // Кренится только робот: облако над головой при наклоне ушло бы вбок за край сцены
      .to(robot('copy'), { rotation: 16, duration: 0.18, ease: 'power2.out' }, impact)
      .to(robot('copy'), { rotation: 0, duration: 1, ease: 'elastic.out(1, 0.3)' }, impact + 0.18)
    if (lazy)
      tl.to('.copy-cup', { x: 24, y: -34, rotation: 130, opacity: 0, duration: 0.5, ease: 'power2.out' }, impact)
  }
  else {
    tl.set('.arena-bam', { x: bam.x, y: bam.y, xPercent: -50, yPercent: -50, scale: 1, rotation: 0, opacity: 1 }, impact)
      .to('.arena-bam', { opacity: 0, duration: 0.3 }, impact + 0.8)
    if (lazy)
      tl.to('.copy-cup', { opacity: 0, duration: 0.2 }, impact)
  }
  tl.to('.copy-lids', { opacity: 0, duration: 0.1 }, impact)
  return impact
}

/** Копирайтер, переваливаясь, идёт на место */
function walkBack(tl: Tl, at: number, m: boolean) {
  if (!m)
    return
  tl.to(fly('copy'), { x: 0, duration: 0.8, ease: 'power1.inOut' }, at)
    .to(fly('copy'), { keyframes: { y: [0, -5, 0, -5, 0] }, duration: 0.8, ease: 'none' }, at)
    .to(robot('copy'), { keyframes: { rotation: [0, -5, 0, 5, 0] }, duration: 0.8, ease: 'none' }, at)
}

function toWriting(tl: Tl, at: number) {
  tl.set('.copy-cup', { opacity: 0 }, at)
    .set('.copy-lids', { opacity: 0 }, at)
    .to('.copy-quill', { opacity: 1, duration: 0.2 }, at)
    .call(() => {
      state.copy = 'writing'
      syncLoops()
    }, [], at)
}

function toLazy(tl: Tl, at: number) {
  tl.call(() => {
    state.copy = 'lazy'
    syncLoops()
  }, [], at)
    .to('.copy-quill', { opacity: 0, duration: 0.2 }, at)
    .set('.copy-cup', { x: 0, y: 0, rotation: 0 }, at)
    .to(['.copy-cup', '.copy-lids'], { opacity: 1, duration: 0.3 }, at + 0.1)
}

/** Свисток и лампа на антенне; ноты летят к Закупщику */
function whistle(tl: Tl, at: number, m: boolean) {
  if (!m) {
    tl.set(['.boss-whistle', '.boss-glow'], { opacity: 1, scale: 1 }, at)
      .set(['.boss-whistle', '.boss-glow'], { opacity: 0 }, at + 1.1)
    return
  }
  const from = pointIn('.boss-mouth', 1, 0.5)
  const to = pointIn(robot('parser'), 0.5, 0.3)
  const peak = Math.min(from.y, to.y) - 50
  tl.fromTo('.boss-whistle', { opacity: 1, scale: 0 }, { scale: 1, duration: 0.25, ease: 'back.out(3)', immediateRender: false }, at)
    .to('.boss-whistle', { rotation: 8, duration: 0.09, yoyo: true, repeat: 7, ease: 'sine.inOut' }, at + 0.25)
    .to('.boss-whistle', { scale: 0, duration: 0.2, ease: 'power2.in' }, at + 1.1)
    .set('.boss-whistle', { opacity: 0 }, at + 1.3)
    // Три вспышки за 1,2 с — реже трёх в секунду
    .fromTo('.boss-glow', { opacity: 0 }, { opacity: 0.85, duration: 0.2, yoyo: true, repeat: 5, ease: 'none', immediateRender: false }, at)
  stage.value?.querySelectorAll('.arena-note').forEach((note, i) => {
    const t = at + 0.25 + i * 0.2
    tl.set(note, { x: from.x, y: from.y, xPercent: -50, yPercent: -50, opacity: 0, scale: 0.6, rotation: -15 }, t)
      .to(note, { x: to.x, duration: 0.9, ease: 'none' }, t)
      .to(note, { y: peak, duration: 0.45, ease: 'sine.out' }, t)
      .to(note, { y: to.y, duration: 0.45, ease: 'sine.in' }, t + 0.45)
      .to(note, { opacity: 1, scale: 1.1, rotation: 15, duration: 0.2 }, t)
      .to(note, { opacity: 0, scale: 0.8, duration: 0.2 }, t + 0.72)
  })
}

/** Закупщик просыпается: подскок, «!», радар поднимается и начинает крутиться */
function wake(tl: Tl, at: number, m: boolean) {
  tl.call(stopLoop, ['snore'], at)
    .to('.parser-z', { opacity: 0, duration: 0.15 }, at)
    .set('.parser-eyes-sleep', { opacity: 0 }, at + 0.05)
    .set('.parser-eyes-open', { opacity: 1 }, at + 0.05)
  if (m) {
    tl.to(fly('parser'), { y: -24, duration: 0.18, ease: 'power2.out' }, at)
      .to(fly('parser'), { y: 0, duration: 0.55, ease: 'bounce.out' }, at + 0.18)
      .fromTo('.parser-alert', { opacity: 1, scale: 0.2 }, { scale: 1, duration: 0.35, ease: 'back.out(3)', immediateRender: false }, at + 0.05)
      .to('.parser-dish', { rotation: 0, duration: 0.5, ease: 'back.out(2)' }, at + 0.15)
  }
  else {
    tl.set('.parser-alert', { opacity: 1, scale: 1 }, at + 0.05)
      .set('.parser-dish', { rotation: 0 }, at + 0.15)
  }
  tl.to('.parser-alert', { opacity: 0, duration: 0.3 }, at + 1.1)
    .call(() => {
      state.parser = 'parsing'
      syncLoops()
    }, [], at + 0.6)
}

/** Уже не спит — просто подпрыгивает */
function hop(tl: Tl, at: number, m: boolean) {
  if (m) {
    tl.to(fly('parser'), { y: -12, duration: 0.15, ease: 'power2.out' }, at)
      .to(fly('parser'), { y: 0, duration: 0.4, ease: 'bounce.out' }, at + 0.15)
  }
}

/** Закупщик засыпает: радар никнет, глаза закрываются, пошли «Z» */
function doze(tl: Tl, at: number, m: boolean) {
  tl.call(stopLoop, ['radar'], at)
    .set('.parser-dish', { scaleX: 1 }, at)
    .to('.parser-wave', { opacity: 0, duration: 0.2 }, at)
    .to('.parser-dish', { rotation: 40, duration: m ? 0.6 : 0.01, ease: 'power2.inOut' }, at)
    .set('.parser-eyes-open', { opacity: 0 }, at + 0.35)
    .set('.parser-eyes-sleep', { opacity: 1 }, at + 0.35)
    .call(() => {
      state.parser = 'asleep'
      syncLoops()
    }, [], at + 0.6)
}

/**
 * Посылка (или лист с текстом) летит к Боссу по дуге. Облако Копирайтера на
 * пути — дуга выше него, чтобы не закрыть текст
 */
function deliver(tl: Tl, what: '.arena-packet' | '.arena-sheet', from: AgentId, at: number, m: boolean) {
  if (!m)
    return
  const a = pointIn(robot(from), 0.5, 0.6)
  const b = pointIn(robot('boss'), 0.72, 0.6)
  let peak = Math.min(a.y, b.y) - 70
  if (from !== 'copy') {
    const top = pointIn('[data-cloud="copy"]', 0, 0)
    const bottom = pointIn('[data-cloud="copy"]', 1, 1)
    const across = top.x < Math.max(a.x, b.x) && bottom.x > Math.min(a.x, b.x)
    if (across && bottom.y > peak - 36 && top.y < Math.max(a.y, b.y))
      peak = Math.max(8, top.y - 24)
  }
  tl.set(what, { x: a.x, y: a.y, xPercent: -50, yPercent: -50, opacity: 1, scale: 0.6, rotation: 0 }, at)
    .to(what, { x: b.x, duration: 0.9, ease: 'power1.inOut' }, at)
    .to(what, { y: peak, duration: 0.45, ease: 'sine.out' }, at)
    .to(what, { y: b.y, duration: 0.45, ease: 'sine.in' }, at + 0.45)
    .to(what, { scale: 1, rotation: -360, duration: 0.9, ease: 'power1.inOut' }, at)
    .to(what, { opacity: 0, scale: 0.5, duration: 0.2 }, at + 0.9)
    .to('.boss-head', { rotation: 5, duration: 0.15, yoyo: true, repeat: 1, ease: 'sine.inOut' }, at + 0.9)
}

function morning(tl: Tl, at: number, m: boolean) {
  const d = m ? 0.4 : 0.01
  tl.call(() => {
    minutes.value = DAY_START
  }, [], at)
    .to('.arena-sky', { backgroundColor: SKY.morning, duration: d }, at)
    .to('.arena-sun', { left: '8%', top: '62%', opacity: 1, duration: d }, at)
    .to(['.arena-moon', '.arena-dim'], { opacity: 0, duration: d }, at)
    .to('.arena-bar', { scaleY: 1, duration: d }, at)
}

/** Часы с 09:00 до 18:00, солнце по дуге, небо от утра к закату */
function daylight(tl: Tl, at: number, dur: number, m: boolean) {
  const time = { m: DAY_START }
  tl.to(time, {
    m: DAY_END,
    duration: dur,
    ease: 'none',
    onUpdate: () => {
      minutes.value = Math.round(time.m / 10) * 10
    },
  }, at)
    .to('.arena-sky', { backgroundColor: SKY.noon, duration: dur * 0.45, ease: 'none' }, at)
    .to('.arena-sky', { backgroundColor: SKY.sunset, duration: dur * 0.5, ease: 'none' }, at + dur * 0.5)
  if (m) {
    tl.to('.arena-sun', { left: '78%', duration: dur, ease: 'none' }, at)
      .to('.arena-sun', { top: '14%', duration: dur / 2, ease: 'sine.out' }, at)
      .to('.arena-sun', { top: '70%', duration: dur / 2, ease: 'sine.in' }, at + dur / 2)
      // repeat рядом со stagger повторяет всю группу: итерация — 0,4 с плюс сдвиг последнего столбика
      .to('.arena-bar', { scaleY: () => gsap.utils.random(0.35, 1.25), duration: 0.4, ease: 'sine.inOut', stagger: 0.06, repeat: Math.floor(dur / (0.4 + 0.06 * (BARS.length - 1))) - 1, yoyo: true, repeatRefresh: true }, at)
  }
  else {
    tl.set('.arena-sun', { left: '44%', top: '14%' }, at + dur * 0.3)
      .set('.arena-sun', { left: '78%', top: '66%' }, at + dur * 0.8)
  }
}

function nightfall(tl: Tl, at: number, m: boolean) {
  const d = m ? 0.6 : 0.01
  tl.to('.arena-sky', { backgroundColor: SKY.night, duration: d }, at)
    .to('.arena-sun', { opacity: 0, duration: d / 2 }, at)
    .to('.arena-moon', { opacity: 1, duration: d }, at + 0.2)
    .to('.arena-dim', { opacity: 0.16, duration: d }, at)
    .to('.arena-bar', { scaleY: 0.35, duration: d }, at)
}

// ---------- сцены ----------

function play(name: SceneName, build: (tl: Tl, m: boolean) => void): Promise<void> {
  const c = ctx
  if (!c || !ready.value || scene.value)
    return Promise.resolve()
  scene.value = name
  return new Promise<void>((resolve) => {
    settle = () => {
      settle = null
      current = null
      scene.value = null
      resolve()
    }
    c.add(() => {
      const tl = gsap.timeline({ onComplete: () => settle?.() })
      build(tl, motion)
      current = tl
    })
  })
}

/** Босс с размаху пинает Копирайтера — тот отлетает и садится писать */
function kickCopywriter(): Promise<void> {
  return play('kick', (tl, m) => {
    const writing = state.copy === 'writing'
    say(tl, 'boss', writing ? 'Пиши быстрее! 😠' : 'А ну за работу! 😠', 0, m)
    const impact = kick(tl, 0.5, m)
    say(tl, 'copy', writing ? 'Ай! За что?! Я же пишу! 😤' : LINE.kicked, impact + 0.1, m)
    walkBack(tl, impact + 1.35, m)
    say(tl, 'boss', 'Так-то лучше 😎', impact + 1.7, m)
    if (!writing)
      toWriting(tl, impact + 2.15)
    tl.set({}, {}, impact + 2.6)
  })
}

/** Босс свистит и мигает лампой — Закупщик просыпается, радар крутится */
function wakeSupplierParser(): Promise<void> {
  return play('wake', (tl, m) => {
    const asleep = state.parser === 'asleep'
    say(tl, 'boss', asleep ? 'Закупщик, подъём! 📣' : 'Закупщик, как успехи? 📣', 0, m)
    whistle(tl, 0.2, m)
    if (asleep)
      wake(tl, 1.05, m)
    else
      hop(tl, 1.05, m)
    say(tl, 'parser', asleep ? LINE.parsing : 'Не отвлекай! Парсю MokaToys… 🙉', 1.2, m)
    say(tl, 'boss', 'Так держать 👍', 2.2, m)
    tl.set({}, {}, 3)
  })
}

/** Рабочий день за 10 секунд: утро → подъём → пинок → работа → отчёт → вечер */
function runFullDay(): Promise<void> {
  return play('day', (tl, m) => {
    morning(tl, 0, m)
    if (state.copy !== 'lazy')
      toLazy(tl, 0)
    if (state.parser !== 'asleep')
      doze(tl, 0, m)
    say(tl, 'boss', 'Доброе утро! План: тексты и закупка 📋', 0.05, m)
    if (thoughts.copy !== LINE.copyLazy)
      say(tl, 'copy', LINE.copyLazy, 0.15, m)
    if (thoughts.parser !== LINE.asleep)
      say(tl, 'parser', LINE.asleep, 0.25, m)
    daylight(tl, 0.4, 8.4, m)

    say(tl, 'boss', 'Закупщик, подъём! 📣', 1, m)
    whistle(tl, 1.15, m)
    wake(tl, 2, m)
    say(tl, 'parser', LINE.parsing, 2.15, m)

    say(tl, 'boss', 'Копирайтер, а ты чего? 😠', 2.85, m)
    const impact = kick(tl, 3.4, m)
    say(tl, 'copy', LINE.kicked, impact + 0.1, m)
    walkBack(tl, impact + 1.35, m)
    say(tl, 'boss', 'Так-то лучше 😎', 5, m)
    toWriting(tl, impact + 2.1)

    say(tl, 'parser', 'Нашёл новинки! Несу Боссу 📦', 6, m)
    deliver(tl, '.arena-packet', 'parser', 6.5, m)
    say(tl, 'copy', 'Готово! Отдаю на проверку 📝', 6.95, m)
    say(tl, 'boss', 'Принято! В план закупки ✅', 7.3, m)
    toLazy(tl, 7.5)
    deliver(tl, '.arena-sheet', 'copy', 7.55, m)

    say(tl, 'copy', 'Смена всё! До завтра 👋', 8.5, m)
    doze(tl, 8.6, m)
    say(tl, 'parser', LINE.asleep, 8.8, m)
    nightfall(tl, 8.9, m)
    say(tl, 'boss', 'День закрыт ✅ Всем спасибо!', 9.1, m)
    tl.set({}, {}, 10)
  })
}

// ---------- жизненный цикл ----------

function onMotionChange() {
  motion = !mq?.matches
  syncIdle()
  syncLoops()
}

onMounted(() => {
  const root = stage.value
  if (!root)
    return
  mq = window.matchMedia(REDUCE)
  motion = !mq.matches
  ctx = gsap.context(() => {
    gsap.set('[data-cloud]', { transformOrigin: '50% 100%' })
    gsap.set('.boss-rig', { svgOrigin: '110 258' })
    gsap.set('.boss-leg-r', { svgOrigin: '134 218' })
    gsap.set('.boss-arm-l', { svgOrigin: '48 150' })
    gsap.set('.boss-arm-r', { svgOrigin: '172 150' })
    gsap.set('.boss-head', { svgOrigin: '110 128' })
    gsap.set('.boss-whistle', { svgOrigin: '106 104', scale: 0 })
    gsap.set(['.boss-eyes', '.copy-eyes', '.parser-eyes-open', '.parser-z'], { transformOrigin: '50% 50%' })
    gsap.set('.copy-quill', { svgOrigin: '80 166' })
    gsap.set(robot('copy'), { transformOrigin: '50% 90%' })
    gsap.set('.copy-cup', { svgOrigin: '106 146' })
    gsap.set('.parser-dish', { svgOrigin: '85 28', rotation: 40 })
    gsap.set('.parser-wave', { svgOrigin: '85 8' })
    gsap.set('.parser-alert', { transformOrigin: '50% 100%' })
    gsap.set('.arena-bar', { transformOrigin: '50% 100%' })
  }, root)
  syncIdle()
  syncLoops()
  mq.addEventListener('change', onMotionChange)
  ready.value = true
})

// keepalive: ушли со страницы — петли и сцену на паузу, вернулись — дальше
onDeactivated(() => {
  current?.pause()
  idle?.pause()
  loops.forEach(l => l.pause())
})
onActivated(() => {
  current?.resume()
  idle?.resume()
  loops.forEach(l => l.resume())
})

onBeforeUnmount(() => {
  mq?.removeEventListener('change', onMotionChange)
  ctx?.revert()
  ctx = null
  idle = null
  loops.clear()
  settle?.()
  ready.value = false
})

defineExpose({ kickCopywriter, wakeSupplierParser, runFullDay, busy, ready, scene })
</script>

<template>
  <section
    ref="stage"
    class="@container relative isolate overflow-hidden rounded-[20px] border border-sky-100 bg-linear-to-b from-sky-50 via-white to-indigo-50 shadow-sm"
    aria-label="Арена ИИ-агентов"
    data-testid="arena"
  >
    <!-- Комната: сетка на стене, пол, вечерний полумрак -->
    <div class="arena-grid-bg pointer-events-none absolute inset-0" aria-hidden="true" />
    <div class="pointer-events-none absolute inset-x-0 bottom-0 h-[46%] border-t border-slate-200/70 bg-linear-to-b from-slate-100/40 to-slate-200/80" aria-hidden="true" />

    <!-- Стена: окно с небом, монитор, часы, кнопка дня -->
    <div class="relative z-10 flex items-center gap-3 px-3 pt-3 @2xl:gap-4 @2xl:px-5 @2xl:pt-4">
      <div class="relative h-11 w-[68px] shrink-0 overflow-hidden rounded-lg border-[3px] border-white shadow-sm @2xl:h-14 @2xl:w-24" aria-hidden="true">
        <div class="arena-sky absolute inset-0" style="background-color: #bfe3fb" />
        <div class="arena-sun absolute size-3.5 rounded-full bg-amber-300 shadow-[0_0_12px_rgb(252_211_77)]" style="left: 8%; top: 62%" />
        <div class="arena-moon absolute size-3 rounded-full bg-slate-100 opacity-0 shadow-[0_0_8px_rgb(241_245_249)]" style="left: 64%; top: 18%" />
        <div class="absolute inset-y-0 left-1/2 w-[3px] -translate-x-1/2 bg-white" />
        <div class="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 bg-white" />
      </div>
      <div class="hidden h-14 items-end gap-1 rounded-lg border-2 border-slate-600 bg-slate-800 px-2 pb-1.5 pt-2 @2xl:flex" aria-hidden="true">
        <span v-for="(h, i) in BARS" :key="i" class="arena-bar w-2 rounded-sm bg-emerald-400" :style="{ height: `${h}px` }" />
      </div>
      <div class="flex flex-col gap-0.5 leading-none" data-testid="arena-clock">
        <span class="font-mono text-lg font-bold tabular-nums text-slate-700 @2xl:text-xl">{{ clock }}</span>
        <span class="text-[11px] text-slate-500">{{ dayPart }}</span>
      </div>
      <Button
        size="sm"
        variant="secondary"
        class="ml-auto shrink-0 bg-white/90 shadow-sm"
        :disabled="!ready || busy"
        data-testid="arena-play"
        @click="runFullDay()"
      >
        ▶️ Полный цикл за день
      </Button>
    </div>

    <!-- Роботы -->
    <div class="relative z-10 grid grid-cols-2 gap-x-2 px-2 pb-3 @2xl:gap-x-6 @2xl:px-6 @2xl:pb-5 @4xl:grid-cols-3" data-grid>
      <div
        v-for="a in AGENTS"
        :key="a.id"
        class="flex"
        :class="CELL[a.id]"
        data-testid="arena-agent"
        :data-agent="a.id"
      >
        <div class="flex flex-col items-center">
          <div class="relative" :data-fly="a.id">
            <!-- Облако мыслей -->
            <div class="pointer-events-none absolute bottom-full z-10 mb-2 w-max" :class="CLOUD[a.id]">
              <span
                v-for="n in 4"
                :key="n"
                class="absolute left-1/2 top-1/2 size-2.5 rounded-full bg-white opacity-0 shadow-sm"
                :data-puff="a.id"
              />
              <div :data-cloud="a.id" data-testid="arena-cloud" :data-agent="a.id">
                <div :data-float="a.id">
                  <div class="arena-cloud-body relative">
                    <span class="absolute -top-2 left-[14%] size-6 rounded-full bg-white" />
                    <span class="absolute -top-3 left-[36%] size-8 rounded-full bg-white" />
                    <span class="absolute -top-1.5 right-[12%] size-5 rounded-full bg-white" />
                    <p
                      class="relative max-w-[150px] rounded-[20px] bg-white px-3 py-2 text-[12px] font-medium leading-snug text-slate-700 text-pretty @2xl:max-w-[210px] @2xl:text-[13px] @4xl:max-w-[240px] @4xl:text-sm"
                      data-testid="arena-think"
                    >
                      {{ thoughts[a.id] }}
                    </p>
                    <span class="absolute -bottom-2.5 size-3 rounded-full bg-white" :class="TAIL[a.id][0]" />
                    <span class="absolute -bottom-5 size-2 rounded-full bg-white" :class="TAIL[a.id][1]" />
                  </div>
                </div>
              </div>
            </div>

            <!-- Босс-Оркестратор: пиджак, галстук, антенна с лампой, планшет с планом -->
            <svg
              v-if="a.id === 'boss'"
              viewBox="0 0 220 270"
              class="block h-[178px] w-auto overflow-visible @2xl:h-[232px] @4xl:h-[250px]"
              aria-hidden="true"
              data-testid="arena-robot"
              data-agent="boss"
            >
              <ellipse cx="110" cy="262" rx="72" ry="7" class="fill-slate-900/10" />
              <g class="boss-bob">
                <g class="boss-rig">
                  <g class="boss-leg-l">
                    <rect x="74" y="214" width="24" height="34" rx="9" class="fill-slate-500" />
                    <path d="M 62 258 C 62 246 72 242 86 242 C 98 242 102 248 102 258 Z" class="fill-slate-800" />
                  </g>
                  <g class="boss-leg-r">
                    <rect x="122" y="214" width="24" height="34" rx="9" class="fill-slate-500" />
                    <path d="M 118 258 C 118 248 122 242 134 242 C 148 242 158 246 158 258 Z" class="fill-slate-800" />
                  </g>
                  <path d="M 150 250 Q 192 244 200 200" fill="none" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="6 7" opacity="0" class="boss-whoosh stroke-slate-400" />
                  <rect x="98" y="120" width="24" height="16" rx="4" class="fill-slate-400" />

                  <g class="boss-torso">
                    <rect x="40" y="132" width="140" height="96" rx="30" stroke-width="2.5" class="fill-slate-700 stroke-slate-800" />
                    <path d="M 86 133 L 110 182 L 134 133 Z" class="fill-white" />
                    <path d="M 86 133 L 110 182 L 95 168 L 78 140 Z" class="fill-slate-600" />
                    <path d="M 134 133 L 110 182 L 125 168 L 142 140 Z" class="fill-slate-600" />
                    <g class="boss-tie">
                      <path d="M 103 136 L 117 136 L 114 146 L 106 146 Z" class="fill-red-600" />
                      <path d="M 106 146 L 114 146 L 120 172 L 110 184 L 100 172 Z" class="fill-red-500" />
                      <path d="M 107 154 L 116 162 M 104 166 L 117 176" stroke-width="2" stroke-linecap="round" class="stroke-red-300/70" />
                    </g>
                    <path d="M 54 156 H 74 V 161 H 54 Z" class="fill-slate-800" />
                    <path d="M 56 156 L 60 150 L 64 156 L 68 151 L 72 156 Z" class="fill-amber-300" />
                    <rect x="140" y="150" width="30" height="14" rx="4" class="fill-white" />
                    <text x="155" y="160" text-anchor="middle" font-size="8" font-weight="800" class="fill-slate-700">БОСС</text>
                    <circle cx="110" cy="198" r="3.2" class="fill-slate-500" />
                    <circle cx="110" cy="212" r="3.2" class="fill-slate-500" />
                  </g>

                  <g class="boss-arm-l">
                    <path d="M 48 150 C 28 160 22 184 28 206" fill="none" stroke-width="15" stroke-linecap="round" class="stroke-slate-700" />
                    <rect x="4" y="196" width="30" height="38" rx="4" stroke-width="2" class="fill-white stroke-slate-400" />
                    <rect x="12" y="192" width="14" height="7" rx="2" class="fill-slate-500" />
                    <path d="M 9 208 L 12 211 L 17 205 M 9 218 L 12 221 L 17 215" fill="none" stroke-width="2" stroke-linecap="round" class="stroke-emerald-500" />
                    <path d="M 20 209 H 29 M 20 219 H 29 M 10 228 H 28" stroke-width="2" stroke-linecap="round" class="stroke-slate-300" />
                    <circle cx="30" cy="212" r="10" stroke-width="2" class="fill-slate-300 stroke-slate-400" />
                  </g>
                  <g class="boss-arm-r">
                    <path d="M 172 150 C 192 160 198 184 192 206" fill="none" stroke-width="15" stroke-linecap="round" class="stroke-slate-700" />
                    <circle cx="192" cy="212" r="10" stroke-width="2" class="fill-slate-300 stroke-slate-400" />
                  </g>

                  <g class="boss-head">
                    <line x1="110" y1="44" x2="110" y2="20" stroke-width="4" stroke-linecap="round" class="stroke-slate-400" />
                    <circle cx="110" cy="14" r="17" opacity="0" class="boss-glow fill-amber-300" />
                    <circle cx="110" cy="14" r="8" stroke-width="2" class="fill-amber-400 stroke-amber-500" />
                    <rect x="34" y="70" width="16" height="32" rx="7" stroke-width="2" class="fill-slate-300 stroke-slate-400" />
                    <rect x="170" y="70" width="16" height="32" rx="7" stroke-width="2" class="fill-slate-300 stroke-slate-400" />
                    <rect x="44" y="40" width="132" height="88" rx="30" stroke-width="2.5" class="fill-slate-200 stroke-slate-400" />
                    <rect x="56" y="52" width="108" height="64" rx="20" class="fill-slate-800" />
                    <path d="M 76 66 L 98 72 M 144 66 L 122 72" fill="none" stroke-width="4" stroke-linecap="round" class="boss-brows stroke-sky-300" />
                    <g class="boss-eyes">
                      <rect x="82" y="76" width="15" height="20" rx="7.5" class="fill-sky-300" />
                      <rect x="123" y="76" width="15" height="20" rx="7.5" class="fill-sky-300" />
                      <circle cx="92" cy="81" r="2.6" class="fill-white/80" />
                      <circle cx="133" cy="81" r="2.6" class="fill-white/80" />
                    </g>
                    <path d="M 98 104 Q 110 110 122 104" fill="none" stroke-width="3.5" stroke-linecap="round" class="boss-mouth stroke-sky-300" />
                    <g class="boss-whistle" opacity="0">
                      <rect x="104" y="100" width="12" height="8" rx="2" class="fill-amber-500" />
                      <rect x="114" y="96" width="30" height="15" rx="7.5" stroke-width="1.5" class="fill-amber-400 stroke-amber-600" />
                      <circle cx="137" cy="103.5" r="3" class="fill-amber-700" />
                    </g>
                  </g>
                </g>
              </g>
            </svg>

            <!-- Копирайтер: берет, очки, шарф, блокнот; ленится — с кофе, пишет — пером -->
            <svg
              v-else-if="a.id === 'copy'"
              viewBox="0 0 170 210"
              class="block h-[104px] w-auto overflow-visible @2xl:h-[132px] @4xl:h-[168px]"
              aria-hidden="true"
              data-testid="arena-robot"
              data-agent="copy"
            >
              <ellipse cx="85" cy="203" rx="46" ry="6" class="fill-slate-900/10" />
              <g class="copy-rig">
                <rect x="62" y="160" width="14" height="30" rx="6" class="fill-slate-400" />
                <rect x="94" y="160" width="14" height="30" rx="6" class="fill-slate-400" />
                <path d="M 54 200 C 54 192 60 188 69 188 C 78 188 81 193 81 200 Z" class="fill-violet-600" />
                <path d="M 89 200 C 89 193 92 188 101 188 C 110 188 116 192 116 200 Z" class="fill-violet-600" />
                <rect x="44" y="108" width="82" height="62" rx="24" stroke-width="2.5" class="fill-white stroke-slate-300" />
                <path d="M 54 110 Q 85 126 116 110 L 116 119 Q 85 135 54 119 Z" class="fill-violet-500" />
                <path d="M 96 121 L 104 150 L 94 152 L 89 123 Z" class="fill-violet-400" />

                <g class="copy-head">
                  <rect x="38" y="36" width="94" height="74" rx="30" stroke-width="2.5" class="fill-slate-100 stroke-slate-300" />
                  <rect x="49" y="48" width="72" height="50" rx="18" class="fill-slate-800" />
                  <g class="copy-eyes">
                    <circle cx="71" cy="72" r="6" class="fill-sky-300" />
                    <circle cx="99" cy="72" r="6" class="fill-sky-300" />
                  </g>
                  <g class="copy-lids">
                    <rect x="62" y="62" width="18" height="10" class="fill-slate-800" />
                    <rect x="90" y="62" width="18" height="10" class="fill-slate-800" />
                  </g>
                  <g fill="none" stroke-width="2.5" class="stroke-slate-300">
                    <circle cx="71" cy="72" r="11" />
                    <circle cx="99" cy="72" r="11" />
                    <path d="M 82 71 Q 85 68 88 71" />
                  </g>
                  <path d="M 79 88 Q 85 91 91 88" fill="none" stroke-width="3" stroke-linecap="round" class="stroke-sky-300" />
                  <path d="M 40 46 C 40 22 112 12 130 36 C 122 46 62 52 40 46 Z" class="fill-violet-500" />
                  <circle cx="88" cy="18" r="5" class="fill-violet-600" />
                </g>

                <path d="M 48 122 C 34 130 34 146 50 152" fill="none" stroke-width="9" stroke-linecap="round" class="stroke-slate-300" />
                <g>
                  <rect x="44" y="130" width="40" height="48" rx="4" stroke-width="2" class="fill-amber-50 stroke-amber-400" />
                  <path d="M 50 130 V 126 M 58 130 V 126 M 66 130 V 126 M 74 130 V 126" stroke-width="2" stroke-linecap="round" class="stroke-slate-400" />
                  <path d="M 50 142 H 78" stroke-width="2" stroke-linecap="round" stroke-dasharray="30" class="copy-line stroke-violet-400" />
                  <path d="M 50 151 H 78" stroke-width="2" stroke-linecap="round" stroke-dasharray="30" stroke-dashoffset="30" class="copy-line stroke-violet-400" />
                  <path d="M 50 160 H 72" stroke-width="2" stroke-linecap="round" stroke-dasharray="30" stroke-dashoffset="30" class="copy-line stroke-violet-400" />
                  <path d="M 50 169 H 76" stroke-width="2" stroke-linecap="round" stroke-dasharray="30" stroke-dashoffset="30" class="copy-line stroke-violet-400" />
                </g>
                <path d="M 122 122 C 142 132 128 158 98 160" fill="none" stroke-width="9" stroke-linecap="round" class="stroke-slate-300" />
                <g class="copy-cup">
                  <path d="M 102 132 Q 98 126 102 120 Q 106 114 102 108" fill="none" stroke-width="2" stroke-linecap="round" class="copy-steam stroke-slate-400" />
                  <path d="M 110 132 Q 106 126 110 120 Q 114 114 110 108" fill="none" stroke-width="2" stroke-linecap="round" class="copy-steam stroke-slate-400" />
                  <rect x="96" y="136" width="20" height="20" rx="4" stroke-width="2" class="fill-white stroke-slate-400" />
                  <rect x="97" y="137" width="18" height="5" rx="2" class="fill-amber-800/60" />
                  <path d="M 116 140 Q 123 140 123 146 Q 123 152 116 152" fill="none" stroke-width="2.5" class="stroke-slate-400" />
                </g>
                <g class="copy-quill" opacity="0">
                  <path d="M 82 164 C 98 146 118 126 142 108 C 134 130 112 150 88 166 Z" stroke-width="1.5" class="fill-violet-200 stroke-violet-400" />
                  <path d="M 84 163 L 136 114" stroke-width="1.2" class="stroke-violet-400" />
                  <path d="M 78 169 L 84 162" stroke-width="3" stroke-linecap="round" class="stroke-slate-700" />
                </g>
                <circle cx="96" cy="160" r="6.5" class="fill-slate-300" />
              </g>
            </svg>

            <!-- Закупщик: радар на голове, бинокль на ремне, жилет -->
            <svg
              v-else
              viewBox="0 0 170 214"
              class="block h-[106px] w-auto overflow-visible @2xl:h-[134px] @4xl:h-[170px]"
              aria-hidden="true"
              data-testid="arena-robot"
              data-agent="parser"
            >
              <ellipse cx="85" cy="207" rx="46" ry="6" class="fill-slate-900/10" />
              <g class="parser-rig">
                <rect x="62" y="164" width="14" height="30" rx="6" class="fill-slate-400" />
                <rect x="94" y="164" width="14" height="30" rx="6" class="fill-slate-400" />
                <path d="M 54 204 C 54 196 60 192 69 192 C 78 192 81 197 81 204 Z" class="fill-emerald-700" />
                <path d="M 89 204 C 89 197 92 192 101 192 C 110 192 116 196 116 204 Z" class="fill-emerald-700" />
                <path d="M 46 128 C 32 136 30 154 36 166" fill="none" stroke-width="9" stroke-linecap="round" class="stroke-slate-400" />
                <circle cx="36" cy="170" r="6.5" stroke-width="1.5" class="fill-slate-300 stroke-slate-400" />
                <path d="M 124 128 C 138 136 140 154 134 166" fill="none" stroke-width="9" stroke-linecap="round" class="stroke-slate-400" />
                <circle cx="134" cy="170" r="6.5" stroke-width="1.5" class="fill-slate-300 stroke-slate-400" />
                <rect x="42" y="114" width="86" height="60" rx="22" stroke-width="2.5" class="fill-slate-200 stroke-slate-400" />
                <path d="M 44 132 Q 44 116 62 115 L 72 115 L 68 173 L 60 173 Q 44 172 44 158 Z" class="fill-emerald-500" />
                <path d="M 126 132 Q 126 116 108 115 L 98 115 L 102 173 L 110 173 Q 126 172 126 158 Z" class="fill-emerald-500" />
                <rect x="106" y="138" width="12" height="10" rx="2" class="fill-emerald-600" />
                <path d="M 66 116 Q 85 140 104 116" fill="none" stroke-width="2.5" class="stroke-amber-700" />
                <g>
                  <rect x="70" y="132" width="13" height="20" rx="5" class="fill-slate-700" />
                  <rect x="87" y="132" width="13" height="20" rx="5" class="fill-slate-700" />
                  <rect x="82" y="137" width="6" height="7" rx="1.5" class="fill-slate-600" />
                  <circle cx="76.5" cy="150" r="4.5" stroke-width="1.5" class="fill-sky-200 stroke-slate-800" />
                  <circle cx="93.5" cy="150" r="4.5" stroke-width="1.5" class="fill-sky-200 stroke-slate-800" />
                </g>

                <g class="parser-head">
                  <line x1="85" y1="46" x2="85" y2="27" stroke-width="3.5" stroke-linecap="round" class="stroke-slate-400" />
                  <g fill="none" stroke-width="2.5" stroke-linecap="round">
                    <path d="M 74 2 Q 85 -6 96 2" opacity="0" class="parser-wave stroke-emerald-400" />
                    <path d="M 74 2 Q 85 -6 96 2" opacity="0" class="parser-wave stroke-emerald-400" />
                    <path d="M 74 2 Q 85 -6 96 2" opacity="0" class="parser-wave stroke-emerald-400" />
                  </g>
                  <g class="parser-dish">
                    <path d="M 64 12 C 66 32 104 32 106 12 Z" stroke-width="2" class="fill-slate-300 stroke-slate-500" />
                    <path d="M 85 24 L 92 7" stroke-width="2" stroke-linecap="round" class="stroke-slate-500" />
                    <circle cx="93" cy="5" r="3.5" class="parser-beacon fill-emerald-400" />
                  </g>
                  <rect x="30" y="70" width="10" height="22" rx="4" stroke-width="2" class="fill-slate-300 stroke-slate-400" />
                  <rect x="130" y="70" width="10" height="22" rx="4" stroke-width="2" class="fill-slate-300 stroke-slate-400" />
                  <rect x="38" y="44" width="94" height="72" rx="24" stroke-width="2.5" class="fill-slate-200 stroke-slate-400" />
                  <rect x="49" y="55" width="72" height="50" rx="16" class="fill-slate-800" />
                  <g class="parser-eyes-open" opacity="0">
                    <rect x="64" y="69" width="12" height="16" rx="6" class="fill-emerald-300" />
                    <rect x="94" y="69" width="12" height="16" rx="6" class="fill-emerald-300" />
                  </g>
                  <g fill="none" stroke-width="3" stroke-linecap="round" class="parser-eyes-sleep stroke-emerald-300">
                    <path d="M 63 79 Q 70 84 77 79" />
                    <path d="M 93 79 Q 100 84 107 79" />
                  </g>
                  <path d="M 79 95 H 91" stroke-width="3" stroke-linecap="round" class="stroke-emerald-300" />
                </g>
                <g font-weight="800" class="fill-slate-400">
                  <text x="120" y="42" font-size="14" class="parser-z">z</text>
                  <text x="130" y="28" font-size="18" class="parser-z">Z</text>
                  <text x="142" y="12" font-size="22" class="parser-z">Z</text>
                </g>
                <text x="138" y="40" font-size="30" font-weight="900" opacity="0" class="parser-alert fill-amber-500">!</text>
              </g>
            </svg>
          </div>
          <span class="relative mt-1 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-medium text-slate-600 shadow-sm @2xl:text-xs" data-testid="arena-name">{{ a.name }}</span>
        </div>
      </div>
    </div>

    <!-- Вечер: комната темнеет -->
    <div class="arena-dim pointer-events-none absolute inset-0 z-[15] bg-indigo-950 opacity-0" aria-hidden="true" />

    <!-- Летящее: ноты свистка, посылка, лист с текстом, «БАЦ!» -->
    <div class="pointer-events-none absolute inset-0 z-20" aria-hidden="true">
      <span v-for="(n, i) in NOTES" :key="i" class="arena-note absolute left-0 top-0 text-xl font-bold text-amber-500 opacity-0">{{ n }}</span>
      <div class="arena-packet absolute left-0 top-0 opacity-0">
        <svg viewBox="0 0 32 32" class="size-8">
          <rect x="4" y="9" width="24" height="19" rx="3" stroke-width="2" class="fill-amber-300 stroke-amber-600" />
          <path d="M 4 15 H 28" stroke-width="2" class="stroke-amber-600" />
          <rect x="13" y="9" width="6" height="8" class="fill-amber-100" />
        </svg>
      </div>
      <div class="arena-sheet absolute left-0 top-0 opacity-0">
        <svg viewBox="0 0 28 34" class="h-8 w-7">
          <path d="M 3 2 H 19 L 25 8 V 32 H 3 Z" stroke-width="2" class="fill-white stroke-violet-400" />
          <path d="M 8 13 H 20 M 8 19 H 20 M 8 25 H 16" stroke-width="2" stroke-linecap="round" class="stroke-violet-300" />
        </svg>
      </div>
      <div class="arena-bam absolute left-0 top-0 opacity-0">
        <svg viewBox="0 0 84 64" class="h-11 w-[58px] @2xl:h-14 @2xl:w-[74px]">
          <path d="M 42 2 L 49 18 L 66 8 L 60 24 L 82 26 L 62 34 L 74 50 L 54 44 L 48 62 L 40 46 L 24 58 L 26 42 L 4 40 L 22 30 L 10 14 L 30 20 Z" stroke-width="2.5" stroke-linejoin="round" class="fill-yellow-300 stroke-orange-500" />
          <text x="42" y="38" text-anchor="middle" font-size="15" font-weight="900" class="fill-red-600">БАЦ!</text>
        </svg>
      </div>
    </div>

    <p class="sr-only" role="status">
      {{ heard }}
    </p>
  </section>
</template>

<style scoped>
.arena-grid-bg {
  background-image:
    linear-gradient(to right, rgb(148 163 184 / 0.16) 1px, transparent 1px),
    linear-gradient(to bottom, rgb(148 163 184 / 0.16) 1px, transparent 1px);
  background-size: 28px 28px;
}

/* Контур и тень облака — по силуэту вместе с «барашками» сверху */
.arena-cloud-body {
  filter: drop-shadow(1px 0 0 #dbe3ee) drop-shadow(-1px 0 0 #dbe3ee) drop-shadow(0 1px 0 #dbe3ee)
    drop-shadow(0 -1px 0 #dbe3ee) drop-shadow(0 6px 8px rgb(15 23 42 / 0.1));
}
</style>
