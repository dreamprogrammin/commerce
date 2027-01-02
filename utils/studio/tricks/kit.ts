import type { Glass, ToyMap, ToyPose } from '../scene'
import type { Shot } from '../sets'
import type { Room, StagedToy } from '../stage'
import type { Rgb } from '../tint'
import { posterInk } from '@/utils/bannerPoster'
import { blurred, chance, css, sheetCanvas, silhouette, stamp } from '../brush'
import { SHOTS } from '../sets'
import { parseHex, shade, shadeHex } from '../tint'

/**
 * Приёмы библиотеки идей: не где стоит игрушка, а как построена вся картинка —
 * тень великана, рваная бумага, марка, чертёж. Рисует их студия на холсте,
 * игрушка всегда с фото товара.
 *
 * У приёма две половины: `place` расставляет игрушки — без холста, это проверяют
 * тесты, — а `back` и `front` рисуют то, что за игрушками и перед ними.
 */

/** Место приёма на листе: справа от слов, на телефоне — под ними. `s` — единица: телефонный лист вдвое мельче. */
export interface Area { shot: Shot, s: number, x: number, y: number, w: number, h: number, floor: number }

export function areaOf(shot: Shot, room: Room): Area {
  // На слайде лист бывает крупнее самого слайда: верхние двадцать точек уходят за край
  return shot === 'l'
    ? { shot, s: 1, x: room.x0, y: 24, w: 1312 - room.x0, h: 524, floor: 520 }
    : { shot, s: 0.5, x: 8, y: room.top, w: 342, h: 498 - room.top, floor: 488 }
}

/** Что робот или человек уточнил к приёму. */
export interface Twist {
  /** Звук за игрушкой: «ВЖУХ». */
  word: string
  /** Что нарисовано мелом: «корона». */
  sketch: string
  /** Куда смотрит главная игрушка: за ней — огонь и дым, перед ней — дорога. */
  faces: 'left' | 'right'
}
export const noTwist = (): Twist => ({ word: '', sketch: '', faces: 'left' })

/** То же и лицо игрушки: его знает поза (`ToyPose`), а лупе и фотографии оно нужно тоже. */
export interface Cue extends Twist { face: ToyPose['face'] }

/** Всё, что нужно кисти. */
export interface Tools {
  pen: CanvasRenderingContext2D
  at: Area
  /** Пикселей в точке. */
  scale: number
  wall: string
  accent: string
  /** Край листа: дальше баннер продолжает сайт, поэтому и стена у приёма этого цвета. */
  edge: string
  toys: readonly StagedToy[]
  images: readonly CanvasImageSource[]
  maps: readonly ToyMap[]
  cue: Cue
}

interface Rect { x: number, y: number, w: number, h: number }

export interface Trick {
  /** Нет — игрушки встают как на сцене: кучкой или в ряд. */
  place?: (maps: readonly ToyMap[], at: Area, cue: Cue) => StagedToy[]
  back: (tools: Tools) => void
  /** Нарисовать игрушки по-своему; нет — каждая с тенью на полу. */
  cast?: (tools: Tools) => void
  front?: (tools: Tools) => void
  /** Светлое или пёстрое: слова сюда не кладём. */
  solid?: (at: Area, toys: readonly StagedToy[], cue: Cue) => Rect[]
  /** Где наклейке лучше: середины кружка, лучшие — первыми. Сама она садится на самое смешное. */
  marks?: (at: Area, toys: readonly StagedToy[], cue: Cue) => (readonly [x: number, y: number])[]
  /** Рисунок, в котором вся шутка: корона, колпак. Круг, куда наклейке нельзя, как и на лицо. */
  joke?: (at: Area, toys: readonly StagedToy[], cue: Cue, maps: readonly ToyMap[]) => readonly [x: number, y: number, r: number] | null
  /** Лупа: по ней робот понимает, где на самой игрушке то, что он видит в стекле. */
  glass?: (at: Area, toys: readonly StagedToy[], cue: Cue) => Glass
}

// ---------- расставить ----------

/** Игрушка ногами в точке: не выше `high` и не шире `wide`. */
export function fit(map: ToyMap, n: number, x: number, y: number, wide: number, high: number, near = 5): StagedToy {
  const h = Math.min(high, wide / map.ratio)
  return { n, x, y, w: h * map.ratio, h, tilt: 0, near, up: 0 }
}

/** Игрушка в рамке: не больше её и посередине. Рамка — в долях места. */
export function inBox(map: ToyMap, n: number, { x, y, w, h }: Area, [bx, by, bw, bh]: readonly [number, number, number, number], tilt = 0, near = 5): StagedToy {
  const high = Math.min(bh * h, bw * w / map.ratio)
  return { n, x: x + (bx + bw / 2) * w, y: y + (by + bh / 2) * h + high / 2, w: high * map.ratio, h: high, tilt, near, up: 0 }
}

/** Низкую — ближе к середине: иначе над машинкой пустая стена. `need` — сколько места сверху занято рисунком. */
export function raised(toy: StagedToy, at: Area, need = 0, share = 0.36): StagedToy {
  return { ...toy, y: toy.y - Math.max(0, toy.y - toy.h - at.y - need) * share }
}

/** Куда смотреть: лицо, а не показали — у высокой вверху, у машины и зверя с той стороны, куда едет. */
export function focusOf({ w, h }: { w: number, h: number }, { face, faces }: Cue): readonly [x: number, y: number, r: number] {
  if (face)
    return face
  return w < h * 0.85 ? [0.5, 0.2, 0.26] : [faces === 'left' ? 0.3 : 0.7, 0.44, 0.3]
}

/** Главная игрушка на листе. */
export const mainOf = (toys: readonly StagedToy[]) => toys.find(t => t.n === 0 && !t.ghost)!

/** Макушка: середина и ширина верхней десятой доли, в долях игрушки. Сюда садится корона. */
export function headOf({ w, h, rim, near }: ToyMap): { x: number, w: number } {
  let [left, right] = [w, 0]
  for (let v = 0; v < Math.max(3, h * 0.1); v++) {
    for (let u = 0; u < w; u++) {
      if (near[(v + rim) * (w + rim * 2) + u + rim] === 0) {
        left = Math.min(left, u)
        right = Math.max(right, u + 1)
      }
    }
  }
  return right > left ? { x: (left + right) / 2 / w, w: (right - left) / w } : { x: 0.5, w: 0.4 }
}

// ---------- нарисовать ----------

export const white = '#ffffff'
export const light = (hex: string) => posterInk(hex) === 'light'
export const tone = (hex: string, k: number, alpha = 1, rich = 1) => css(shade(hex, k, rich), alpha)
export const rgba = (hex: string, alpha: number) => css(parseHex(hex), alpha)
export const INK: Rgb = [18, 22, 44]

/** Весь лист одним цветом. */
export function flood({ pen, at }: Tools, color: string | CanvasGradient) {
  const { x, y, w, h } = SHOTS[at.shot]
  pen.fillStyle = color
  pen.fillRect(x, y, w, h)
}

/** Мягкое пятно света. */
export function glow({ pen, at }: Pick<Tools, 'pen' | 'at'>, x: number, y: number, r: number, color: string, clear: string) {
  const spot = pen.createRadialGradient(x, y, 0, x, y, r)
  spot.addColorStop(0, color)
  spot.addColorStop(1, clear)
  const sheet = SHOTS[at.shot]
  pen.fillStyle = spot
  pen.fillRect(sheet.x, sheet.y, sheet.w, sheet.h)
}

/** Лист бумаги: фигура с мягкой тенью под ней. Тень холст считает в пикселях, а не в точках. */
export function paper({ pen, scale }: Pick<Tools, 'pen' | 'scale'>, shape: Path2D, color: string | CanvasGradient, { blur = 16, x = 0, y = 6, dark = 0.34 } = {}) {
  pen.save()
  pen.shadowColor = css(INK, dark)
  pen.shadowBlur = blur * scale
  pen.shadowOffsetX = x * scale
  pen.shadowOffsetY = y * scale
  pen.fillStyle = color
  pen.fill(shape)
  pen.restore()
}

/** Тени игрушки на полу: длинная по полу и тёмная вплотную. */
export function footShadow({ pen, at: { s }, scale }: Tools, image: CanvasImageSource, { x, y, w, h }: StagedToy, ink: Rgb, strong = 1) {
  const shape = silhouette(image, w, h, css(ink))
  const flat = (squash: number, lean: number, blur: number, alpha: number) => blurred(pen, blur * s, css(ink, alpha * strong), scale, () => {
    pen.transform(1, 0, -lean, squash, x, y - 2 * s)
    pen.drawImage(shape, -w / 2, -h, w, h)
  })
  flat(0.16, 0.75, 9, 0.36)
  flat(0.05, 0.1, 5, 0.55)
}

/** Просто игрушки с тенью от лампы — как вырезанные и наклеенные. */
export function pasted({ pen, scale, at: { s } }: Pick<Tools, 'pen' | 'scale' | 'at'>, image: CanvasImageSource, toy: StagedToy, { dark = 0.3, blur = 14, x = 10, y = 12 } = {}) {
  pen.save()
  pen.shadowColor = css(INK, dark)
  pen.shadowBlur = blur * s * 2 * scale
  pen.shadowOffsetX = x * s * scale
  pen.shadowOffsetY = y * s * scale
  stamp(pen, image, toy)
  pen.restore()
}

/** Многоугольник; `soft` — скруглить углы на столько точек. */
export function poly(points: readonly (readonly [number, number])[], soft = 0): Path2D {
  const path = new Path2D()
  if (!soft) {
    points.forEach(([x, y], i) => i ? path.lineTo(x, y) : path.moveTo(x, y))
  }
  else {
    const [[ax, ay], [bx, by]] = [points.at(-1)!, points[0]!]
    path.moveTo((ax + bx) / 2, (ay + by) / 2)
    points.forEach(([x, y], i) => {
      const [nx, ny] = points[(i + 1) % points.length]!
      path.arcTo(x, y, nx, ny, soft)
    })
  }
  path.closePath()
  return path
}

export function disc(x: number, y: number, r: number) {
  const path = new Path2D()
  path.arc(x, y, r, 0, Math.PI * 2)
  return path
}

export { blurred, chance, css, shade, shadeHex, sheetCanvas, silhouette, stamp }
