import type { Pixels } from './cutout'
import { POSTER_COLORS, posterInk } from '@/utils/bannerPoster'

/**
 * Какой из восьми цветов магазина ставить под игрушку. Важен край: белая фигура
 * на розовом видна, розовая — пропадает. Сравниваем в OKLab — там расстояние
 * между цветами близко к тому, что видит глаз.
 */
export interface ColorFit {
  hex: string
  /** чем больше, тем лучше */
  score: number
  /** доля края, которая сольётся с фоном */
  lost: number
}

type Lab = [l: number, a: number, b: number]

function toLab(r: number, g: number, b: number): Lab {
  const [R, G, B] = [r, g, b].map((v) => {
    const c = v / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as Lab
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B)
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B)
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

const POSTER = POSTER_COLORS.map(c => c.hex as string)

/** Восемь цветов магазина или другие, `hexes`; лучший — первым. */
export function rankColors({ data, width, height }: Pixels, hexes: readonly string[] = POSTER): ColorFit[] {
  const step = Math.max(1, Math.max(width, height) / 220)
  const w = Math.floor(width / step)
  const h = Math.floor(height / step)
  const at = (x: number, y: number) => (Math.floor(y * step) * width + Math.floor(x * step)) * 4
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && data[at(x, y) + 3]! > 200

  const edge: Lab[] = []
  let [sumA, sumB] = [0, 0]
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!solid(x, y))
        continue
      const o = at(x, y)
      const lab = toLab(data[o]!, data[o + 1]!, data[o + 2]!)
      sumA += lab[1]
      sumB += lab[2]
      if (!solid(x - 2, y) || !solid(x + 2, y) || !solid(x, y - 2) || !solid(x, y + 2))
        edge.push(lab)
    }
  }
  const hue = Math.atan2(sumB, sumA)
  const n = Math.max(1, edge.length)
  return hexes.map((hex) => {
    const [L, A, B] = toLab(...[1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16)) as Lab)
    let sum = 0
    let lost = 0
    for (const [l, a, b] of edge) {
      const far = Math.hypot((l - L) * 1.3, a - A, b - B)
      sum += Math.min(far, 0.5)
      if (far < 0.13)
        lost++
    }
    // Чуть охотнее берём цвет, противоположный самой игрушке
    const opposite = (1 - Math.cos(Math.atan2(B, A) - hue)) / 2
    return { hex, score: sum / n - 1.1 * lost / n + 0.09 * opposite, lost: lost / n }
  }).sort((a, b) => b.score - a.score)
}

/** Дальше этого от лучшего цвета не уходим и такую долю края терять не согласны. */
const CLOSE = 0.12
const MAY_LOSE = 0.08

/**
 * Цвет для баннера. Фиолетовый выигрывает почти у всякой тёплой игрушки, и ряд
 * баннеров вышел бы одного цвета — поэтому из почти равных берём тот, которого
 * рядом ещё нет. `dark` — только цвета, на которых читается белая шапка сайта.
 */
export function pickColor(rank: readonly ColorFit[], { dark = false, taken = [] as readonly string[] } = {}): string {
  const list = rank.filter(c => !dark || posterInk(c.hex) === 'light')
  const best = list[0]!
  const count = (hex: string) => taken.filter(t => t.toLowerCase() === hex).length
  return list
    .filter(c => c === best || (c.lost < MAY_LOSE && c.score > best.score - CLOSE))
    .reduce((a, b) => count(b.hex) < count(a.hex) ? b : a)
    .hex
}

/** Несколько игрушек на одном фоне: каждой должно быть хорошо, поэтому потери — у худшей. */
export function rankTogether(ranks: readonly (readonly ColorFit[])[]): ColorFit[] {
  return ranks[0]!.map(({ hex }) => {
    const own = ranks.map(rank => rank.find(c => c.hex === hex)!)
    return { hex, score: own.reduce((sum, c) => sum + c.score, 0) / own.length, lost: Math.max(...own.map(c => c.lost)) }
  }).sort((a, b) => b.score - a.score)
}

/** Сольётся ли игрушка с этим цветом — проверка того, что выбрал робот или человек. */
export const losesToy = (rank: readonly ColorFit[], hex: string) => (rank.find(c => c.hex === hex.toLowerCase())?.lost ?? 0) > 0.2
