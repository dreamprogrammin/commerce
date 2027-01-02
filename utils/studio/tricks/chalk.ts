import type { Cue, Tools, Trick } from './kit'
import { chance, fit, flood, footShadow, glow, headOf, mainOf, raised, rgba, shade, shadeHex, stamp, tone, white } from './kit'

/**
 * Приём «Мелом»: игрушка настоящая, а мир вокруг неё нарисован, как на доске
 * или на асфальте. Что дорисовать — корону, крылья, огонь, — выбирает робот.
 */

/** Рисунки: имя для робота и что это. */
export const SKETCHES = {
  корона: 'корона на голове и сияние вокруг',
  крылья: 'крылья за спиной и нимб',
  огонь: 'пламя и дым из-под колёс, сзади',
  скорость: 'линии скорости и пыль сзади',
  волны: 'море, рыбы и солнце, игрушка плывёт',
  космос: 'планеты, звёзды и ракета',
  сердца: 'сердечки',
  ноты: 'ноты и нотный стан',
  зонт: 'зонт над игрушкой и дождь',
  цветы: 'цветы, трава, бабочка и солнце',
  дом: 'домик с трубой вокруг игрушки',
  праздник: 'колпак, флажки и конфетти',
} as const
export type Sketch = keyof typeof SKETCHES
export const isSketch = (v: unknown): v is Sketch => typeof v === 'string' && v in SKETCHES

/** Штрих: путь SVG, место, размер и наклон; `c` — цветной мелок. */
interface Stroke { d: string, x: number, y: number, k?: number, kx?: number, turn?: number, c?: boolean, w?: number, fill?: boolean }

const CROWN = 'M-50 4 L-60 -50 L-27 -20 L1 -66 L27 -21 L60 -52 L49 4 Z M-47 18 Q0 25 47 17'
const WING = 'M2 20 C10 -50 62 -112 148 -118 C146 -96 134 -80 116 -70 C134 -70 142 -66 148 -58 C138 -40 118 -32 98 -30 C112 -26 118 -20 122 -12 C108 6 84 10 66 8 C74 14 78 20 78 28 C52 42 20 38 2 20 M36 -34 C56 -58 80 -74 108 -84 M34 -8 C56 -22 78 -28 98 -30'
const FLAME = 'M0 30 C-52 34 -96 14 -150 26 C-126 8 -122 0 -140 -18 C-104 -12 -92 -18 -96 -46 C-66 -26 -50 -32 -36 -62 C-22 -36 -12 -30 0 -32'
const FLAME_IN = 'M-8 18 C-36 20 -58 8 -88 14 C-72 2 -70 -6 -78 -16 C-50 -10 -40 -16 -38 -30 C-26 -16 -16 -14 -8 -16'
const PUFF = 'M-34 10 C-50 8 -50 -14 -32 -14 C-30 -34 -2 -36 4 -20 C18 -34 42 -22 36 -4 C50 0 44 16 30 12 C16 22 -18 22 -34 10'
const STAR = 'M0 -20 L6 -6 L21 -5 L9 5 L13 20 L0 12 L-13 20 L-9 5 L-21 -5 L-6 -6 Z'
const SPARK = 'M0 -18 L0 -7 M0 7 L0 18 M-18 0 L-7 0 M7 0 L18 0'
const HEART = 'M0 22 C-44 -6 -26 -36 0 -14 C26 -36 44 -6 0 22 Z'
const PLANET = 'M-26 0 A26 26 0 1 0 26 0 A26 26 0 1 0 -26 0 M-27 8 C-58 22 -50 30 -6 14 C40 -2 60 -20 27 -9 M-10 -12 Q-2 -18 6 -14'
const MOON = 'M10 -28 C-22 -22 -24 20 10 28 C-4 12 -4 -12 10 -28'
const ROCKET = 'M0 -40 C18 -22 18 4 12 22 L-12 22 C-18 4 -18 -22 0 -40 M-12 6 L-26 24 L-12 20 M12 6 L26 24 L12 20 M0 -12 m-6 0 a6 6 0 1 0 12 0 a6 6 0 1 0 -12 0 M-6 26 L-3 40 M4 26 L3 44'
const NOTE = 'M-6 18 C-20 14 -26 30 -12 32 C-2 33 0 24 0 18 L0 -30 C10 -26 20 -20 18 -6'
const NOTES = 'M-20 20 C-34 16 -38 32 -26 34 C-16 34 -14 26 -14 20 L-14 -26 L24 -34 L24 12 C10 8 6 24 18 26 C28 26 30 18 30 12'
const SUN = 'M-24 0 A24 24 0 1 0 24 0 A24 24 0 1 0 -24 0 M0 -36 L0 -52 M26 -26 L37 -37 M36 0 L52 0 M26 26 L37 37 M0 36 L0 52 M-26 26 L-37 37 M-36 0 L-52 0 M-26 -26 L-37 -37'
const CLOUD = 'M-52 16 C-76 14 -74 -14 -50 -12 C-48 -38 -10 -42 0 -22 C18 -38 48 -24 42 -4 C64 -4 64 18 44 17 Z'
const FISH = 'M-30 0 C-12 -20 14 -18 28 0 C14 18 -12 20 -30 0 L-46 -14 M-30 0 L-46 14 M14 -5 L15 -4'
const FLOWER = 'M0 0 C-12 -24 12 -24 0 0 C24 -12 24 12 0 0 C12 24 -12 24 0 0 C-24 12 -24 -12 0 0 M0 8 C4 30 -2 50 2 74 M2 46 C16 34 24 36 28 32 C22 50 10 52 2 50'
const BUTTERFLY = 'M0 -14 L0 16 M0 -4 C-16 -34 -42 -20 -30 -2 C-42 14 -18 26 0 6 C18 26 42 14 30 -2 C42 -20 16 -34 0 -4 M0 -14 L-8 -24 M0 -14 L8 -24'
const GRASS = 'M-30 0 L-24 -18 L-18 0 L-10 -24 L-4 0 L4 -16 L10 0 L18 -22 L24 0'
const SPIRAL = 'M0 0 C4 -6 12 0 6 8 C-4 16 -18 4 -12 -10 C-4 -26 22 -20 24 2'
const HAT = 'M-34 6 L2 -78 L34 4 Q0 20 -34 6 M-22 -22 Q0 -14 20 -24 M-12 -46 Q2 -42 12 -48 M2 -78 m-9 -4 a9 9 0 1 0 18 0 a9 9 0 1 0 -18 0'
const UMBRELLA = 'M-100 0 C-96 -62 -46 -92 0 -92 C46 -92 96 -62 100 0 C86 -18 66 -18 52 0 C38 -18 16 -18 0 0 C-16 -18 -38 -18 -52 0 C-66 -18 -86 -18 -100 0 M0 -92 L0 -106 M-52 0 C-46 -44 -24 -74 0 -92 M52 0 C46 -44 24 -74 0 -92'

/** Что нарисовать вокруг игрушки. Место — в точках листа, `s` — его единица. */
function scene({ at, toys, maps, cue }: Pick<Tools, 'at' | 'toys' | 'maps' | 'cue'>, name: Sketch): { back: Stroke[], front: Stroke[] } {
  const toy = mainOf(toys)
  const { s, x: ax, y: ay, w: aw, h: ah } = at
  const [left, right, top, bottom] = [toy.x - toy.w / 2, toy.x + toy.w / 2, toy.y - toy.up - toy.h, toy.y - toy.up]
  const head = headOf(maps[0]!)
  const hx = left + head.x * toy.w
  // Сзади — с той стороны, куда игрушка не смотрит
  const rear = cue.faces === 'left' ? 1 : -1
  const tail = rear > 0 ? right : left
  const k = s * Math.min(1.3, Math.max(0.85, toy.h / (ah * 0.5)))
  const ground: Stroke = { d: 'M-300 0 C-200 5 -100 -4 300 2', x: toy.x, y: toy.y + 11 * s, k: s * 1.1 }
  const spot = (px: number, py: number) => ({ x: ax + aw * px, y: ay + ah * py })
  const around = (d: string, list: readonly (readonly [number, number, number, number?])[], c = false): Stroke[] => list.map(([px, py, kk, turn = 0]) => ({ d, ...spot(px, py), k: kk * s, turn, c }))
  const sparks = around(SPARK, [[0.06, 0.24, 0.9], [0.95, 0.16, 1], [0.97, 0.62, 0.7, 20], [0.03, 0.66, 0.7, 30]])

  switch (name) {
    case 'корона': {
      // Лучи короны не должны доставать до слов над ней
      const size = Math.min(1.7 * s, Math.max(0.9 * s, head.w * toy.w / 116), (top - ay) / 118)
      return {
        back: [...sparks, ...around(STAR, [[0.14, 0.12, 0.9, -12], [0.88, 0.4, 0.8, 14]], true), ...Array.from({ length: 9 }, (_, i) => ({ d: 'M0 -92 L0 -116', x: hx, y: top - 10 * size, k: size, turn: -72 + i * 18 }))],
        front: [{ d: CROWN, x: hx, y: top + 2 * size, k: size, turn: -4, c: true, w: 7 }],
      }
    }
    case 'крылья': {
      const size = Math.min(aw * 0.0019, toy.h / 205)
      const y = top + toy.h * 0.5
      return {
        back: [
          { d: WING, x: toy.x + toy.w * 0.16, y, k: size * 1.5, turn: 4, w: 5 },
          { d: WING, x: toy.x - toy.w * 0.16, y, k: size * 1.5, kx: -1, turn: -4, w: 5 },
          ...sparks,
          ...around(CLOUD, [[0.1, 0.92, 0.9], [0.9, 0.94, 1]]),
        ],
        front: [{ d: 'M-46 0 C-46 -17 46 -17 46 0 C46 17 -46 17 -46 0', x: hx, y: top - 20 * s, k: 1.1 * s, turn: -5, c: true, w: 7 }],
      }
    }
    case 'огонь':
      return {
        back: [
          { d: FLAME, x: tail - rear * toy.w * 0.08, y: bottom - toy.h * 0.3, k: k * 1.75, kx: -rear, c: true, w: 6, fill: true },
          { d: FLAME_IN, x: tail - rear * toy.w * 0.06, y: bottom - toy.h * 0.3, k: k * 1.75, kx: -rear, w: 5 },
          { d: PUFF, x: tail + rear * 148 * k, y: bottom - 12 * k, k: k * 1.1 },
          { d: PUFF, x: tail + rear * 72 * k, y: bottom + 4 * k, k: k * 0.8 },
          ...sparks,
          ground,
        ],
        front: [],
      }
    case 'скорость':
      return {
        back: [
          ...[[0.16, 230, 0], [0.3, 300, 24], [0.45, 190, 6], [0.6, 270, 34], [0.76, 210, 10]].map(([v, long, off]): Stroke => ({ d: `M0 0 C${long! * 0.3} -3 ${long! * 0.6} 4 ${long} 0`, x: tail + rear * (off! - toy.w * 0.03 / s) * s, y: top + toy.h * v!, k, kx: rear, w: 7 })),
          { d: PUFF, x: tail + rear * 54 * k, y: bottom - 8 * k, k },
          { d: PUFF, x: tail + rear * 118 * k, y: bottom + 2 * k, k: k * 0.7 },
          ground,
          ...sparks.slice(0, 2),
        ],
        front: [],
      }
    case 'волны': {
      const wave = (shift: number) => `M${-360 + shift} 0 ${Array.from({ length: 9 }, () => 'q20 -22 40 0 t40 0').join(' ')}`
      return {
        back: [...around(SUN, [[0.9, 0.16, 1]], true), ...around(CLOUD, [[0.16, 0.14, 0.9]]), ...around('M-16 4 Q-8 -8 0 2 Q8 -8 16 4', [[0.36, 0.1, 1], [0.44, 0.17, 0.8]])],
        front: [
          { d: wave(0), x: ax + aw / 2, y: bottom - toy.h * 0.1, k: s * 1.02, w: 7 },
          { d: wave(-22), x: ax + aw / 2, y: bottom - toy.h * 0.1 + 30 * s, k: s * 1.02, w: 6 },
          ...around(FISH, [[0.12, 0.965, 0.8], [0.8, 0.975, 0.9]], true),
        ],
      }
    }
    case 'космос':
      return {
        back: [...around(PLANET, [[0.13, 0.2, 1.35, -8]], true), ...around(MOON, [[0.93, 0.5, 1.2]]), ...around(ROCKET, [[0.9, 0.15, 1.1, 38]]), ...around(STAR, [[0.06, 0.55, 0.7], [0.3, 0.07, 0.6, 20], [0.7, 0.08, 0.7, -10], [0.97, 0.8, 0.6]]), ...around(SPARK, [[0.2, 0.42, 0.7], [0.82, 0.34, 0.7], [0.04, 0.84, 0.8]])],
        front: [],
      }
    case 'сердца':
      return { back: [...around(HEART, [[0.1, 0.2, 1.5, -14], [0.9, 0.18, 1.8, 12], [0.97, 0.52, 1, 20], [0.04, 0.56, 1.1, -20], [0.74, 0.06, 0.9, 6]], true), ...around(HEART, [[0.24, 0.08, 0.8, 8], [0.95, 0.8, 0.8, -8], [0.1, 0.86, 0.7, 14]])], front: [] }
    case 'ноты':
      return {
        back: [...[0, 1, 2, 3, 4].map(i => ({ d: 'M-380 30 C-240 -60 -120 60 20 -10 C140 -70 260 20 380 -50', x: ax + aw / 2, y: ay + ah * 0.24 + i * 15 * s, k: s, w: 3 })), ...around(NOTES, [[0.1, 0.24, 1.5, -6], [0.88, 0.14, 1.5, 8]], true), ...around(NOTE, [[0.26, 0.12, 1.4, 6], [0.96, 0.46, 1.3, 10], [0.03, 0.6, 1.2, -8]])],
        front: [],
      }
    case 'зонт': {
      const size = Math.min(aw / 250, Math.max(toy.w * 0.72, toy.h * 0.5) / 100)
      const y = top + toy.h * 0.02
      const rain = [[0.03, 0.2], [0.09, 0.44], [0.02, 0.62], [0.95, 0.24], [0.9, 0.5], [0.98, 0.66], [0.07, 0.8], [0.94, 0.84], [0.14, 0.14], [0.86, 0.1]] as const
      return {
        back: [{ d: 'M0 0 L0 120', x: toy.x + toy.w * 0.3, y: y - 20 * size, k: size, w: 5 }, ...around('M4 -22 L-4 22', rain.map(([px, py]) => [px, py, 1.1] as const)), ...around('M-50 0 C-30 -9 30 -9 50 0 C30 9 -30 9 -50 0', [[0.14, 0.97, 1], [0.86, 0.98, 0.9]])],
        front: [{ d: UMBRELLA, x: toy.x + toy.w * 0.12, y, k: size, turn: 6, c: true, w: 5.5 / Math.max(1, size / s) + 1 }],
      }
    }
    case 'цветы':
      return {
        back: [...around(SUN, [[0.91, 0.16, 1]], true), ...around(CLOUD, [[0.12, 0.13, 0.9]]), ...around(BUTTERFLY, [[0.95, 0.46, 0.9, 16], [0.07, 0.4, 0.8, -14]], true)],
        front: [...around(FLOWER, [[0.05, 0.84, 1, -6], [0.15, 0.9, 0.8, 5], [0.87, 0.87, 0.95, 6], [0.96, 0.82, 1.05, -4]]), ...around(GRASS, [[0.1, 0.995, 1.1], [0.24, 1, 0.9], [0.78, 1, 1], [0.92, 0.995, 1.1]])],
      }
    case 'дом': {
      const [half, high] = [Math.min(aw * 0.44, toy.w * 0.66 + 26 * s), Math.min(toy.h * 0.98, ah * 0.66)]
      const [b, t] = [toy.y + 8 * s, toy.y + 8 * s - high]
      const peak = Math.max(ay + 8 * s, t - half * 0.62)
      const abs = (d: string, extra: Partial<Stroke> = {}): Stroke => ({ d, x: 0, y: 0, ...extra })
      return {
        back: [
          abs(`M${toy.x - half} ${t} L${toy.x - half + 3 * s} ${b} M${toy.x + half} ${t} L${toy.x + half - 2 * s} ${b} M${toy.x - half - 60 * s} ${b} L${toy.x + half + 60 * s} ${b - 3 * s}`, { k: 1, w: 7 * s }),
          abs(`M${toy.x - half - 30 * s} ${t + 8 * s} L${toy.x} ${peak} L${toy.x + half + 30 * s} ${t + 6 * s}`, { k: 1, w: 8 * s, c: true }),
          abs(`M${toy.x + half * 0.5} ${t - (t - peak) * 0.5} L${toy.x + half * 0.5} ${peak - 6 * s} L${toy.x + half * 0.72} ${peak - 6 * s} L${toy.x + half * 0.72} ${t - (t - peak) * 0.28}`, { k: 1, w: 6 * s }),
          { d: SPIRAL, x: toy.x + half * 0.66, y: peak - 26 * s, k: 0.9 * s, w: 5 },
          ...around(SUN, [[0.06, 0.14, 0.85]], true),
        ],
        front: around(GRASS, [[0.04, 1.0, 1], [0.96, 1.0, 1]]),
      }
    }
    case 'праздник': {
      const size = Math.min(1.3 * s, Math.max(0.8 * s, head.w * toy.w / 92))
      const flags = Array.from({ length: 11 }, (_, i) => {
        const t = i / 10
        return { d: 'M-15 0 L0 34 L15 0', x: ax + aw * t, y: ay + (26 + Math.sin(t * Math.PI) * 62) * s, k: s, turn: (0.5 - t) * 26, c: i % 2 === 0, w: 5 }
      })
      return {
        back: [{ d: `M${-aw / 2 / s} 0 C${-aw / 5 / s} 82 ${aw / 5 / s} 82 ${aw / 2 / s} 0`, x: ax + aw / 2, y: ay + 26 * s, k: s, w: 4 }, ...flags, ...around(SPARK, [[0.05, 0.5, 0.9], [0.95, 0.46, 0.9], [0.1, 0.76, 0.7], [0.92, 0.74, 0.8]]), ...around(STAR, [[0.14, 0.36, 0.7, 10], [0.9, 0.34, 0.7, -14]], true)],
        front: [{ d: HAT, x: hx, y: top + 6 * size, k: size, turn: 8, c: true, w: 6 }],
      }
    }
  }
}

/** Шершавость мела: плитка с дырочками, общая на все баннеры. */
let grain: HTMLCanvasElement | null = null
function dust(): HTMLCanvasElement {
  if (!grain) {
    grain = document.createElement('canvas')
    grain.width = grain.height = 220
    const pen = grain.getContext('2d')!
    const next = chance(77)
    for (let i = 0; i < 5200; i++) {
      pen.fillStyle = `rgb(0 0 0 / ${(0.25 + next() * 0.6).toFixed(2)})`
      pen.fillRect(next() * 220, next() * 220, 0.8 + next() * 1.5, 0.8 + next() * 1.3)
    }
  }
  return grain
}

/** Нарисовать штрихи мелом: два прохода чуть вразбег, потом выщербить. */
function draw({ pen, scale, accent, wall }: Tools, strokes: readonly Stroke[]) {
  if (!strokes.length)
    return
  const sheet = pen.canvas
  const layer = document.createElement('canvas')
  layer.width = sheet.width
  layer.height = sheet.height
  const own = layer.getContext('2d')!
  own.setTransform(pen.getTransform())
  own.lineCap = own.lineJoin = 'round'
  // Мелок в тон второму цвету, но всегда светлый: на доске тёмного мела не бывает
  const color = shadeHex(accent === wall ? '#ffd300' : accent, 1.18)
  for (const [turnBy, alpha] of [[0, 0.96], [0.7, 0.5]] as const) {
    for (const { d, x, y, k = 1, kx = 1, turn = 0, c, w = 6, fill } of strokes) {
      own.save()
      own.translate(x + turnBy * 1.6 * k, y - turnBy * 1.2 * k)
      own.rotate((turn + turnBy) * Math.PI / 180)
      own.scale(k * kx, k)
      own.globalAlpha = alpha
      own.strokeStyle = c ? color : white
      own.lineWidth = w
      const line = new Path2D(d)
      if (fill) {
        own.fillStyle = own.strokeStyle
        own.globalAlpha = alpha * 0.34
        own.fill(line)
        own.globalAlpha = alpha
      }
      own.stroke(line)
      own.restore()
    }
  }
  own.setTransform(Math.max(0.5, scale), 0, 0, Math.max(0.5, scale), 0, 0)
  own.globalCompositeOperation = 'destination-out'
  own.fillStyle = own.createPattern(dust(), 'repeat')!
  own.fillRect(0, 0, layer.width * 3, layer.height * 3)
  pen.save()
  pen.setTransform(1, 0, 0, 1, 0, 0)
  pen.drawImage(layer, 0, 0)
  pen.restore()
}

/** Не сказали, что рисовать, — корона: она к лицу всем. */
export const sketchOf = ({ sketch }: Pick<Cue, 'sketch'>): Sketch => isSketch(sketch) ? sketch : 'корона'

/** Надето на голову. */
const ON_HEAD: readonly Sketch[] = ['корона', 'крылья', 'зонт', 'праздник']

/** Сколько места рисунку: корона и зонт — сверху, огонь — сзади, волнам нужен низ. `top` — занято над игрушкой. */
const LEAVE: Record<Sketch, { high: number, wide: number, side?: number, up?: number, top?: number }> = {
  корона: { high: 0.67, wide: 0.74, top: 0.3 },
  крылья: { high: 0.72, wide: 0.46, top: 0.16 },
  огонь: { high: 0.68, wide: 0.7, side: 0.13 },
  скорость: { high: 0.72, wide: 0.68, side: 0.14 },
  волны: { high: 0.66, wide: 0.72, up: 0.1 },
  космос: { high: 0.72, wide: 0.68, up: 0.06 },
  сердца: { high: 0.84, wide: 0.68, top: 0.1 },
  ноты: { high: 0.74, wide: 0.72, top: 0.26 },
  зонт: { high: 0.62, wide: 0.5, top: 0.4 },
  цветы: { high: 0.76, wide: 0.64, top: 0.2 },
  дом: { high: 0.56, wide: 0.52, top: 0.9 },
  праздник: { high: 0.62, wide: 0.68, top: 0.36 },
}

export const chalk: Trick = {
  place: (maps, at, cue) => {
    const { x, w, h, floor } = at
    const { high, wide, side = 0, up = 0, top = 0.06 } = LEAVE[sketchOf(cue)]
    const toy = fit(maps[0]!, 0, x + w * (0.51 + (cue.faces === 'left' ? -side : side)), floor - 8 * at.s, w * wide, h * high, 8)
    return [{ ...raised(toy, at, h * (top + up)), up: h * up }]
  },
  back: (tools) => {
    const { at: { x, y, w, h }, wall } = tools
    flood(tools, wall)
    // Разводы от тряпки: доска живая, а не заливка
    glow(tools, x + w * 0.3, y + h * 0.3, w * 0.5, rgba(white, 0.07), rgba(white, 0))
    glow(tools, x + w * 0.8, y + h * 0.75, w * 0.45, rgba(white, 0.06), rgba(white, 0))
    glow(tools, x + w * 0.5, y + h * 1.05, w * 0.6, tone(wall, 0.7, 0.3), tone(wall, 0.7, 0))
    draw(tools, scene(tools, sketchOf(tools.cue)).back)
  },
  cast: (tools) => {
    const { toys, images, wall, pen } = tools
    for (const toy of toys) {
      if (!toy.up)
        footShadow(tools, images[toy.n]!, toy, shade(wall, 0.34, 0.85), 0.9)
      stamp(pen, images[toy.n]!, toy)
    }
  },
  front: tools => draw(tools, scene(tools, sketchOf(tools.cue)).front),
  // Белым по белому не прочесть: рисунок — по всему месту
  solid: ({ x, y, w, h }) => [{ x, y, w, h }],
  joke: (at, toys, cue, maps) => {
    const name = sketchOf(cue)
    if (!ON_HEAD.includes(name))
      return null
    const { x, y, k = 1 } = scene({ at, toys, maps, cue }, name).front[0]!
    return [x, y - 30 * k, 56 * k]
  },
  marks: ({ x, y, w, h }, _, { sketch, faces }) => {
    // Сзади пламя и полосы скорости: там наклейка закрыла бы саму шутку
    const front = faces === 'left' ? 0.06 : 0.93
    return sketch === 'огонь' || sketch === 'скорость'
      ? [[x + w * (1 - front), y + h * 0.13], [x + w * front, y + h * 0.14], [x + w * front, y + h * 0.9]]
      : [[x + w * 0.93, y + h * 0.86], [x + w * 0.06, y + h * 0.88], [x + w * 0.93, y + h * 0.18]]
  },
}
