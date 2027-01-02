import type { ToyMap } from './scene'
import type { StudioThingName } from './studioArt'

/**
 * Мастерская «Студии баннеров»: где что стоит и как двигается робот. Макет —
 * StudioBoard.dc.html (Claude Design, 30.12.2026).
 *
 * Здесь только вид. Что робот делает на самом деле и когда закончит, знает
 * `useBannerRobot`; дело длится столько, сколько длится, поэтому движения идут
 * по кругу. Числа — точки экрана; меняются только transform и opacity.
 */

/** Ничего не выбрано → игрушка выбрана → робот работает → три варианта → доводка. */
export type RoomMode = 'start' | 'toy' | 'work' | 'pick' | 'tune'

/** Четыре дела робота по порядку — ключи `ROBOT_STEPS`. */
export type RobotJob = 'photos' | 'think' | 'cut' | 'look'
export const ROBOT_MARKS: { id: RobotJob, name: string }[] = [
  { id: 'photos', name: 'Фото' },
  { id: 'think', name: 'Фразы' },
  { id: 'cut', name: 'Баннеры' },
  { id: 'look', name: 'Проверка' },
]

// ---------- размеры ----------

/** Уже этого комната складывается в столбик, как на телефоне. */
export const ROOM_WIDE = 960
/** А уже этого всё стоит теснее: ноутбук 1280 с открытым меню. */
export const ROOM_TIGHT = 1040
/** Высота сцены: на компьютере — вся комната, на телефоне — только пока робот работает. */
export const ROOM_HEIGHT = { wide: 620, phone: 336 }

/** Рисунок мольберта 344 × 392; холст стоит на полочке. */
export const EASEL = { w: 344, h: 392, ledge: 172, canvas: { x: 13, w: 318, h: 139.7 } }
/** Робот 160 × 230 точек рисунка — это 136 × 195.5 на экране. */
export const ROBOT = { w: 136, h: 195.5 }

const round = (n: number, k = 10) => Math.round(n * k) / k

/** Место вещи: левый верхний угол и во сколько раз она крупнее своего рисунка. */
export interface Spot { x: number, y: number, s: number }
export const place = ({ x, y, s }: Spot): { transform: string } => ({ transform: `translate(${round(x)}px, ${round(y)}px) scale(${round(s, 1000)})` })

const easel = (cx: number, y: number, s: number): Spot => ({ x: cx - EASEL.w * s / 2, y, s })

export interface RoomLayout {
  phone: boolean
  w: number
  /** На сколько пол и стол поднимаются, пока робот работает: внизу встаёт строка состояния. */
  lift: number
  easels: Spot[]
  table: { x: number, y: number, w: number, h: number }
  robot: Spot
  /** Листок с просьбой на столе. */
  sheet: { x: number, y: number, w: number }
  mug: { x: number, y: number }
  board: Spot
  basket: Spot
  /** Фото на столе: середина первого, шаг, верх и размер. */
  photos: { x: number, step: number, y: number, size: number, count: number }
}

/** Вся раскладка числами. `w` — ширина комнаты. */
export function roomLayout(mode: RoomMode, w: number): RoomLayout {
  if (w < ROOM_WIDE) {
    const third = (i: number) => w * (i * 2 + 1) / 6
    return {
      phone: true,
      w,
      lift: 0,
      easels: [0, 1, 2].map(i => easel(third(i), 10, 0.335)),
      table: { x: 8, y: 218, w: w - 16, h: 122 },
      robot: { x: w * 0.1, y: 84, s: 0.95 },
      sheet: { x: 0, y: 0, w },
      mug: { x: 0, y: 0 },
      board: { x: w - 162, y: 16, s: 0.6 },
      basket: { x: w - 74, y: 256, s: 0.8 },
      photos: { x: w * 0.42, step: 74, y: 246, size: 62, count: 3 },
    }
  }
  const big = Math.min(1.1, w / 1062)
  const tight = w < ROOM_TIGHT
  const lift = mode === 'work' ? 76 : 0
  const table = mode === 'tune' ? { x: 6, y: 502, w: w - 170, h: 172 } : { x: 60, y: 448 - lift, w: w - 222, h: 172 }
  const middle = 60 + (w - 222) / 2
  return {
    phone: false,
    w,
    lift,
    easels: mode === 'work'
      ? [0.395, 0.635, 0.875].map(k => easel(w * k, 69, 0.72))
      : mode === 'pick'
        ? [0.175, 0.5, 0.825].map(k => easel(w * k, 63 - (big - 1) * 70, big))
        : [easel(w * 0.135, 145, 0.72), easel(w / 2, 26, 1.7), easel(w * 0.865, 145, 0.72)],
    table,
    robot: mode === 'work' ? { x: middle - 200, y: 188, s: 1.3 } : mode === 'pick' ? { x: w - 154, y: 404, s: 1 } : mode === 'tune' ? { x: w - 152, y: 408, s: 1 } : tight ? { x: w - 186, y: 381, s: 1.1 } : { x: w - 206, y: 352, s: 1.25 },
    sheet: { x: tight ? middle - 291 : middle - 300, y: 456, w: tight ? 650 : 658 },
    mug: { x: tight ? 66 : 92, y: 402 },
    board: tight ? { x: 22, y: 66, s: 0.92 } : { x: 36, y: 64, s: 1 },
    basket: { x: w - 136, y: 424, s: 1.1 },
    photos: { x: middle - 206, step: 112, y: 396, size: 84, count: 5 },
  }
}

/** Панель настроек справа; остальное — баннерам. */
export const PANEL = 312

export interface StandLayout {
  /** Сколько места под баннеры и какой они высоты. */
  wide: number
  high: number
  /** Широкий мольберт за ними. */
  easel: { x: number, y: number, w: number, h: number }
}

/** Доводка: виды баннера стоят в ряд, низом на одной полочке. `ratios` — ширина каждого к высоте. */
export function standLayout(w: number, ratios: readonly number[]): StandLayout {
  const phone = w < ROOM_WIDE
  const wide = phone ? w - 28 : w - PANEL - 56
  const most = phone ? (ratios.length > 1 ? 400 : 200) : 290
  const high = Math.min(most, (wide - 16 * (ratios.length - 1)) / ratios.reduce((sum, r) => sum + r, 0))
  return { wide, high, easel: { x: 20 + wide / 2 - 350, y: 352 - high - 30, w: 700, h: 520 } }
}

/** Холст под картинку: вписать, не выходя за ширину и высоту. */
export const fitBox = (ratio: number, wide: number, high: number): { width: number, height: number } => ratio * high > wide ? { width: wide, height: round(wide / ratio) } : { width: round(high * ratio), height: high }

// ---------- что робот делает в эту секунду ----------

export interface Beat {
  /** Номер шага: с новым номером движение начинается заново. */
  n: number
  /** Фото, над которым лупа. */
  stop: number
  /** Листок: пишет, прикалывает к доске, комкает в корзину. */
  act: 'write' | 'pin' | 'drop'
  /** Приколото к доске и лежит в корзине. */
  pinned: number
  balls: number
  /** У какого холста стоит и поправляет ли наклейку (иначе отошёл на шаг и щурится). */
  easel: number
  near: boolean
}

const FIRST: Beat = { n: 0, stop: 0, act: 'write', pinned: 0, balls: 0, easel: 0, near: false }
/** «Меньше движения»: робот стоит, по кадру видно, чем он занят. */
const STILL: Record<RobotJob, Beat> = {
  photos: { ...FIRST, stop: 1 },
  think: { ...FIRST, pinned: 2, balls: 2 },
  cut: { ...FIRST, pinned: 3, balls: 3 },
  look: { ...FIRST, pinned: 3, balls: 3, easel: 1, near: true },
}
/** Судьба листков по порядку; когда три приколоты, остальные — в корзину. */
const SHEETS: Beat['act'][] = ['drop', 'pin', 'drop', 'pin', 'drop', 'pin']
export const TIME = { stop: 1500, write: 2700, throw: 1000, back: 1900, near: 1700, cut: 9000 }
/** Больше комков в корзине не рисуем. */
export const MOST_BALLS = 5

/** Ход дела: шаги идут по кругу, пока дело не сменилось. */
export class StudioWork {
  beat: Beat = { ...FIRST }
  job: RobotJob | null = null
  private timer: ReturnType<typeof setTimeout> | undefined
  constructor(private readonly changed: () => void, private readonly photos = () => 5) {}

  show(job: RobotJob | null, calm: boolean) {
    clearTimeout(this.timer)
    const { pinned, balls } = this.job ? this.beat : FIRST
    this.job = job
    this.beat = job && calm ? { ...STILL[job], stop: Math.min(STILL[job].stop, this.photos() - 1) } : { ...FIRST, n: this.beat.n + 1, pinned, balls }
    // К вырезанию фразы уже отобраны, сколько бы ни писал
    if (job === 'cut' || job === 'look')
      Object.assign(this.beat, { pinned: 3, balls: Math.max(3, balls) })
    this.changed()
    if (job && !calm)
      this.wait()
  }

  stop() {
    clearTimeout(this.timer)
  }

  private wait() {
    const { act, near } = this.beat
    const ms = { photos: TIME.stop, think: act === 'write' ? TIME.write : TIME.throw, cut: TIME.cut, look: near ? TIME.near : TIME.back }[this.job!]
    this.timer = setTimeout(() => {
      this.next()
      this.changed()
      this.wait()
    }, ms)
  }

  private next() {
    const b = this.beat = { ...this.beat, n: this.beat.n + 1 }
    if (this.job === 'photos') {
      // Туда и обратно
      const last = Math.max(1, this.photos() - 1)
      const round = b.n % (last * 2)
      b.stop = Math.min(this.photos() - 1, round > last ? last * 2 - round : round)
    }
    else if (this.job === 'think') {
      if (b.act === 'write') {
        b.act = b.pinned < 3 ? SHEETS[(b.pinned + b.balls) % SHEETS.length]! : 'drop'
      }
      else {
        if (b.act === 'pin')
          b.pinned++
        else
          b.balls++
        b.act = 'write'
      }
    }
    else if (this.job === 'look') {
      if (b.near)
        b.easel = (b.easel + 1) % 3
      b.near = !b.near
    }
  }
}

// ---------- рука и инструмент ----------

/** Всё в точках рисунка робота 136 × 195.5, от его левого верхнего угла. */
export type Point = [x: number, y: number]
const SHOULDER: Point = [109.7, 124.1]

/** Рабочая точка рисунка, размер и на каком расстоянии от неё держит ладонь. */
const TOOLS = {
  loupe: { thing: 'loupe', at: [50, 50], s: 0.8, grip: 57 },
  pencil: { thing: 'pencil', at: [8, 0], s: 0.62, grip: 29 },
  scissors: { thing: 'scissors', at: [28, 3], s: 0.66, grip: 46 },
  brush: { thing: 'brush', at: [10, 1], s: 1.05, grip: 78 },
} as const satisfies Record<string, { thing: StudioThingName, at: Point, s: number, grip: number }>
export type Tool = keyof typeof TOOLS

export interface Hand {
  tool: Tool
  /** Куда направлен рабочий конец. */
  at: Point
  /** Поворот; без него ручка смотрит на плечо. */
  turn?: number
}

const deg = (rad: number) => rad * 180 / Math.PI

/** Где плечо, ладонь и инструмент: рука — одна палка, которая тянется вдоль. */
export function reach({ tool, at, turn }: Hand): { arm: string, hand: string, palm: Point } {
  const { grip } = TOOLS[tool]
  const [dx, dy] = [SHOULDER[0] - at[0], SHOULDER[1] - at[1]]
  const lean = turn ?? deg(Math.atan2(-dx, dy))
  const a = lean * Math.PI / 180
  const palm: Point = [at[0] - Math.sin(a) * grip, at[1] + Math.cos(a) * grip]
  const [ax, ay] = [palm[0] - SHOULDER[0], palm[1] - SHOULDER[1]]
  return {
    arm: `translate(${SHOULDER[0]}px, ${SHOULDER[1]}px) rotate(${round(deg(Math.atan2(ay, ax)), 100)}deg) scaleX(${round(Math.max(4, Math.hypot(ax, ay)) / 100, 1000)})`,
    hand: `translate(${round(at[0], 100)}px, ${round(at[1], 100)}px) rotate(${round(lean, 100)}deg)`,
    palm,
  }
}
export const toolOf = (tool: Tool) => TOOLS[tool]
export const shoulder = { transform: `translate(${SHOULDER[0]}px, ${SHOULDER[1]}px)` }

/** Листок, на котором пишет, и бумага, из которой вырезает. */
export const LEAF = { x: 94, y: 152, w: 104, h: 80 }
export const PAPER = { x: 106, y: 145, w: 120, h: 120 }

const LINES = [22, 40, 58]
/** Карандаш идёт по трём строчкам. */
function writing(): Hand[] {
  const out: Hand[] = []
  for (const [i, y] of LINES.entries()) {
    const long = [62, 54, 40][i]!
    for (let k = 0; k <= 8; k++)
      out.push({ tool: 'pencil', at: [LEAF.x + 17 + long * k / 8, LEAF.y + y + (k % 2 ? -3 : 2)], turn: -155 })
  }
  return out
}

/** Контур игрушки, чуть отступив: точки в долях её рамки, по кругу. */
export function cutLine(map: ToyMap, points = 48, away = 3): Point[] {
  const { w, h, rim, near } = map
  const W = w + rim * 2
  const at = (x: number, y: number) => near[(Math.round(y) + rim) * W + Math.round(x) + rim] ?? 1e6
  const [cx, cy] = [w / 2, h / 2]
  const far = Array.from({ length: points }, (_, i) => {
    const a = i / points * Math.PI * 2 - Math.PI / 2
    let r = Math.hypot(w, h) / 2 + away
    while (r > 4 && at(Math.max(-rim, Math.min(w + rim - 1, cx + Math.cos(a) * r)), Math.max(-rim, Math.min(h + rim - 1, cy + Math.sin(a) * r))) > away)
      r -= 0.5
    return r
  })
  // Ножницы не дёргаются на каждом выступе
  const smooth = far.map((_, i) => [-2, -1, 0, 1, 2].reduce((sum, d) => sum + far[(i + d + points) % points]!, 0) / 5)
  return smooth.map((r, i): Point => {
    const a = i / points * Math.PI * 2 - Math.PI / 2
    const least = Math.max(r, far[i]! * 0.98)
    return [(cx + Math.cos(a) * least) / w, (cy + Math.sin(a) * least) / h]
  })
}

/** Где игрушка на бумаге: целиком, с полями. */
export function onPaper(ratio: number): { x: number, y: number, w: number, h: number } {
  const room = PAPER.w - 26
  const [w, h] = ratio > 1 ? [room, room / ratio] : [room * ratio, room]
  return { x: PAPER.x + (PAPER.w - w) / 2, y: PAPER.y + (PAPER.h - h) / 2, w, h }
}

export const toPath = (points: Point[]): string => `M${points.map(([x, y]) => `${round(x)} ${round(y)}`).join('L')}`

export interface HandMove { hand: Hand, frames?: Hand[], ms?: number, loop?: boolean }

/** Что рука делает на этом шаге. `spot` — наклейка, до которой тянется кисть. */
export function handMove(job: RobotJob, beat: Beat, line: Point[] | null, spot: Point | null): HandMove {
  if (job === 'photos')
    return { hand: { tool: 'loupe', at: [166, 196], turn: 126 } }
  if (job === 'think') {
    const lines = writing()
    return beat.act === 'write'
      ? { hand: lines[0]!, frames: lines, ms: TIME.write - 300 }
      : { hand: { tool: 'pencil', at: [150, 118], turn: -165 } }
  }
  if (job === 'cut') {
    const path = (line ?? []).map((at): Hand => ({ tool: 'scissors', at }))
    return path.length
      ? { hand: path[Math.round(path.length * 0.2)]!, frames: [...path, path[0]!], ms: TIME.cut, loop: true }
      : { hand: { tool: 'scissors', at: [150, 180] } }
  }
  return beat.near && spot
    ? { hand: { tool: 'brush', at: spot } }
    : { hand: { tool: 'brush', at: [176, 92], turn: 14 } }
}

/** Куда смотрит и с каким лицом. */
export function robotFace(job: RobotJob, beat: Beat): { mood: 'calm' | 'think' | 'happy' | 'work' | 'squint', x: number, y: number } {
  if (job === 'photos')
    return { mood: 'calm', x: 0.7, y: 0.9 }
  if (job === 'think')
    return beat.act === 'write' ? { mood: 'think', x: 0.6, y: 0.9 } : beat.act === 'pin' ? { mood: 'happy', x: -0.7, y: -0.7 } : { mood: 'calm', x: 0.9, y: 0.2 }
  if (job === 'cut')
    return { mood: 'work', x: 0.7, y: 0.8 }
  return beat.near ? { mood: 'calm', x: 0.5, y: -0.9 } : { mood: 'squint', x: 0.4, y: -0.8 }
}

/** Где стоит робот на этом шаге. */
export function robotSpot(layout: RoomLayout, job: RobotJob | null, beat: Beat): Spot {
  const { robot, photos, easels, phone } = layout
  if (job === 'photos')
    return { ...robot, x: photos.x + photos.step * beat.stop - 166 * robot.s }
  if (job === 'look') {
    const at = easels[beat.easel]!
    const x = at.x + EASEL.w * at.s / 2 - (phone ? 96 : 150)
    // Отошёл на шаг — ближе к нам, значит ниже и чуть крупнее
    return { x: Math.max(phone ? 4 : 20, x), y: robot.y + (beat.near ? 0 : phone ? 8 : 14), s: robot.s * (beat.near ? 1 : 1.04) }
  }
  return robot
}

/** Точка комнаты глазами робота. */
export const toRobot = ([x, y]: Point, spot: Spot): Point => [(x - spot.x) / spot.s, (y - spot.y) / spot.s]

/** Провести руку: сначала мягко к началу движения, потом само движение — один раз или по кругу. */
export function playHand(arm: HTMLElement, hand: HTMLElement, { hand: pose, frames, ms = 0, loop = false }: HandMove, calm: boolean, first: boolean): void {
  for (const [el, part] of [[arm, 'arm'], [hand, 'hand']] as const) {
    const from = getComputedStyle(el).transform
    el.getAnimations().forEach(a => a.cancel())
    el.style.transform = reach(pose)[part]
    if (calm)
      continue
    const start = reach(frames?.[0] ?? pose)[part]
    const glide = el.animate([{ transform: first ? start : from }, { transform: start }], { duration: first ? 1 : 260, easing: 'ease-in-out' })
    if (!frames)
      continue
    const steps = frames.map(f => ({ transform: reach(f)[part] }))
    glide.finished.then(() => el.isConnected && el.animate(steps, { duration: ms, iterations: loop ? Infinity : 1, fill: 'forwards' }), () => {})
  }
}
