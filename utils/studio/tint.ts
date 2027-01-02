/**
 * Цвет для сцен студии. Кубы, арка, трасса сняты белыми: один снимок красится в
 * любой цвет магазина здесь, в браузере. Считаем в OKLab — там «темнее» и
 * «светлее» выглядят одинаково у синего и у жёлтого.
 */

export type Rgb = [r: number, g: number, b: number]

const toLinear = (v: number) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
const toScreen = (v: number) => v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055

export const parseHex = (hex: string): Rgb => [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16)) as Rgb
export const toHex = (rgb: Rgb) => `#${rgb.map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`

function toLab([r, g, b]: Rgb): [number, number, number] {
  const [R, G, B] = [r, g, b].map(v => toLinear(v / 255)) as Rgb
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B)
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B)
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

function fromLab(L: number, a: number, b: number): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map(v => 255 * toScreen(Math.min(1, Math.max(0, v)))) as Rgb
}

/** Тот же цвет светлее (`light` > 1) или темнее, с другой сочностью. */
export function shade(hex: string, light: number, rich = 1): Rgb {
  const [L, a, b] = toLab(parseHex(hex))
  // Очень светлый цвет сочным не бывает: иначе розовый уйдёт в красный
  const next = light > 1 ? L + (1 - L) * Math.min(1, light - 1) : L * light
  const fade = light > 1 ? 1 - (light - 1) * 0.86 : 1
  return fromLab(next, a * rich * fade, b * rich * fade)
}

export const shadeHex = (hex: string, light: number, rich = 1) => toHex(shade(hex, light, rich))

export const mix = (a: Rgb, b: Rgb, t: number): Rgb => a.map((v, i) => v + (b[i]! - v) * t) as Rgb

/** Таблица: серый снимка 0…255 → цвет. */
export type Ramp = Uint8ClampedArray

/**
 * Снимок белой сцены → цвет магазина. `mid` — серый стены на снимке: он станет
 * ровно этим цветом, тени — темнее и сочнее, блики — светлее.
 */
export function clayRamp(hex: string, mid: number): Ramp {
  const ramp = new Uint8ClampedArray(256 * 3)
  const at = (g: number) => Math.cbrt(toLinear(g / 255))
  const wall = at(mid)
  const top = at(255)
  for (let g = 0; g < 256; g++) {
    const t = at(g) / wall
    const color = t <= 1
      ? shade(hex, 0.12 + 0.88 * t ** 1.4, 0.62 + 0.38 * t + 0.5 * t * (1 - t))
      : shade(hex, 1 + 0.74 * ((t - 1) / (top / wall - 1)) ** 0.85)
    ramp.set(color, g * 3)
  }
  return ramp
}

/** Своя лестница цветов: облака, песок. */
export function ladder(steps: readonly (readonly [gray: number, color: Rgb])[]): Ramp {
  const ramp = new Uint8ClampedArray(256 * 3)
  for (let g = 0; g < 256; g++) {
    const next = Math.max(1, steps.findIndex(([at]) => at >= g))
    const [[a, from], [b, to]] = [steps[next - 1]!, steps[next]!]
    ramp.set(mix(from, to, Math.min(1, Math.max(0, (g - a) / (b - a)))), g * 3)
  }
  return ramp
}

/** Перекрасить серый снимок; прозрачность остаётся. */
export function recolor(data: Uint8ClampedArray, ramp: Ramp): void {
  for (let o = 0; o < data.length; o += 4) {
    const g = data[o]! * 3
    data[o] = ramp[g]!
    data[o + 1] = ramp[g + 1]!
    data[o + 2] = ramp[g + 2]!
  }
}

/** Среднее по соседям вдоль строк (`step` = 1) или столбцов. */
function average(from: Float32Array, lines: number, length: number, line: number, step: number, reach: number): Float32Array {
  const to = new Float32Array(from.length)
  for (let l = 0; l < lines; l++) {
    const at = l * line
    const edge = (i: number) => from[at + Math.min(length - 1, Math.max(0, i)) * step]!
    let sum = 0
    for (let i = -reach; i <= reach; i++)
      sum += edge(i)
    for (let i = 0; i < length; i++) {
      to[at + i * step] = sum / (reach * 2 + 1)
      sum += edge(i + reach + 1) - edge(i - reach)
    }
  }
  return to
}

/**
 * Тихое место под словами: всё, что светлее `from`, здесь почти сравнивается со
 * стеной. `across` и `down` — насколько тихо в столбце и в строке, 0…1.
 */
export interface Hush { from: number, across: Float32Array, down: Float32Array }

/**
 * То же для снимка во весь лист. Стена почти ровная, а серых всего 256: в цвете
 * видно, где кончается один и начинается другой. Поэтому ровные места сглаживаем
 * на `reach` точек — серый выходит дробным, — а остаток от округления разбрасываем
 * по точкам, как в печати. Края предметов остаются резкими.
 */
export function recolorWall(data: Uint8ClampedArray, width: number, ramp: Ramp, reach: number, hush?: Hush): void {
  const height = data.length / 4 / width
  const gray = Float32Array.from({ length: width * height }, (_, i) => data[i * 4]!)
  const rows = average(gray, height, width, width, 1, reach)
  const even = average(rows, width, height, 1, width, reach)
  // Случайные доли заранее: 65 537 — простое, узора не выйдет
  const dust = Float32Array.from({ length: 65537 }, () => Math.random() - 0.5)
  for (let i = 0, d = 0; i < gray.length; i++) {
    const own = gray[i]!
    const calm = Math.min(1, Math.max(0, 2.6 - Math.abs(even[i]! - own)))
    let g = own + (even[i]! - own) * calm
    if (hush && g > hush.from)
      g -= (g - hush.from) * 0.97 * hush.across[i % width]! * hush.down[Math.floor(i / width)]!
    const low = Math.min(254, Math.floor(g))
    const part = g - low
    for (let c = 0; c < 3; c++) {
      const a = ramp[low * 3 + c]!
      data[i * 4 + c] = a + (ramp[low * 3 + 3 + c]! - a) * part + dust[d = d === 65536 ? 0 : d + 1]!
    }
  }
}
