/**
 * Вырезка игрушки с фото товара для «Студии баннеров».
 *
 * Способов два. «По фону» — заливка от краёв: у товаров почти всегда белый
 * фон, и кромка выходит чёткой, а тень под игрушкой остаётся тенью. «Умная» —
 * нейросеть знает, что на фото предмет: спасает там, где игрушка белая или фон
 * пёстрый, но край у неё мягче, и тонкое она теряет. Вместе они закрывают друг
 * друга: из 24 случайных товаров с первого раза вышло 20 (29.12.2026).
 *
 * Здесь только расчёты по пикселям — без холста и без сети, поэтому их гоняют
 * обычные тесты. Работают они в отдельном потоке: см. `cut.worker.ts`.
 */

/** Как у ImageData: четыре байта на точку. */
export interface Pixels { data: Uint8ClampedArray, width: number, height: number }

export interface Cut {
  pixels: Pixels
  /** Доля фото, которую сочли фоном. */
  removed: number
  /** Цвет фона. */
  ground: [number, number, number]
}

/** Вырезка сетью: `seen` — насколько она уверена в каждой точке, от 0 до 1. */
export interface SmartCut extends Cut { seen: Float32Array }

const px = (data: Uint8ClampedArray, i: number) => data[i]!

/** Соседи точки: слева, справа, сверху, снизу. −1 — соседа нет. */
function around(i: number, w: number, n: number): [number, number, number, number] {
  const x = i % w
  return [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w < n ? i + w : -1]
}

/** Медиана края фото по каждому каналу; прозрачное считаем белым. */
function groundOf({ data, width: w, height: h }: Pixels): [number, number, number] {
  const channels: [number[], number[], number[]] = [[], [], []]
  const take = (i: number) => {
    const clear = px(data, i * 4 + 3) < 200
    channels.forEach((list, c) => list.push(clear ? 255 : px(data, i * 4 + c)))
  }
  for (let x = 0; x < w; x++) {
    take(x)
    take((h - 1) * w + x)
  }
  for (let y = 0; y < h; y++) {
    take(y * w)
    take(y * w + w - 1)
  }
  return channels.map(list => list.sort((a, b) => a - b)[list.length >> 1]!) as [number, number, number]
}

/**
 * Вырезка по ровному фону.
 *
 * `shadows` — серое под игрушкой считать тенью и оставить её тенью. У белой и
 * серой игрушки так пропадают ноги, поэтому есть и вариант без теней.
 */
export function cutByGround(src: Pixels, { shadows = true } = {}): Cut {
  const { data: d, width: w, height: h } = src
  const n = w * h
  const ground = groundOf(src)
  const light = (ground[0] + ground[1] + ground[2]) / 3

  /** насколько точка не похожа на фон, её яркость и цветность */
  const far = new Float32Array(n)
  const lum = new Float32Array(n)
  const chroma = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const clear = px(d, i * 4 + 3) < 200
    const r = clear ? 255 : px(d, i * 4)
    const g = clear ? 255 : px(d, i * 4 + 1)
    const b = clear ? 255 : px(d, i * 4 + 2)
    far[i] = Math.max(Math.abs(r - ground[0]), Math.abs(g - ground[1]), Math.abs(b - ground[2]))
    lum[i] = (r + g + b) / 3
    chroma[i] = Math.max(r, g, b) - Math.min(r, g, b)
  }

  // 1 — фон, 2 — тень на фоне
  const mark = new Uint8Array(n)
  const stack = new Int32Array(n * 2)
  let top = 0
  const isGround = (i: number) => far[i]! <= 12 || px(d, i * 4 + 3) < 200
  const seed = (i: number) => {
    if (!mark[i] && isGround(i)) {
      mark[i] = 1
      stack[top++] = i
    }
  }
  for (let x = 0; x < w; x++) {
    seed(x)
    seed((h - 1) * w + x)
  }
  for (let y = 0; y < h; y++) {
    seed(y * w)
    seed(y * w + w - 1)
  }
  while (top) {
    for (const j of around(stack[--top]!, w, n)) {
      if (j >= 0)
        seed(j)
    }
  }

  if (shadows) {
    // Тень ищем только у земли: выше серое — это уже сама игрушка (крылья, лестница)
    let first = h
    let last = 0
    for (let i = 0; i < n; i++) {
      if (!mark[i]) {
        const y = Math.floor(i / w)
        first = Math.min(first, y)
        last = Math.max(last, y)
      }
    }
    const floor = Math.ceil(first + (last - first) * 0.72) * w
    for (let i = floor; i < n; i++) {
      if (mark[i] === 1)
        stack[top++] = i
    }
    while (top) {
      const i = stack[--top]!
      for (const j of around(i, w, n)) {
        // серая, темнее фона, и темнеет плавно
        if (j >= floor && !mark[j] && chroma[j]! < 14 && lum[j]! > light * 0.62 && lum[j]! < light && Math.abs(lum[j]! - lum[i]!) < 7) {
          mark[j] = 2
          stack[top++] = j
        }
      }
    }
  }

  // Закрытые окошки: ровный цвет фона внутри игрушки (под ручкой, между колёсами)
  const seen = new Uint8Array(n)
  const queue = new Int32Array(n)
  for (let s = 0; s < n; s++) {
    if (mark[s] || seen[s] || far[s]! > 4)
      continue
    let head = 0
    let tail = 0
    queue[tail++] = s
    seen[s] = 1
    while (head < tail) {
      for (const j of around(queue[head++]!, w, n)) {
        if (j >= 0 && !seen[j] && !mark[j] && far[j]! <= 4) {
          seen[j] = 1
          queue[tail++] = j
        }
      }
    }
    if (tail > n * 0.0025) {
      for (let t = 0; t < tail; t++)
        mark[queue[t]!] = 1
    }
  }

  // Кромка: в точке на краю часть цвета — от фона, его вычитаем
  const out = new Uint8ClampedArray(d)
  let removed = 0
  for (let i = 0; i < n; i++) {
    const o = i * 4
    if (mark[i] === 1) {
      out[o + 3] = 0
      removed++
      continue
    }
    if (mark[i] === 2) {
      out[o] = out[o + 1] = out[o + 2] = 0
      out[o + 3] = Math.round(255 * (1 - lum[i]! / light))
      removed++
      continue
    }
    const a = Math.min(1, far[i]! / 44)
    if (a < 1 && touches(mark, i, w, h)) {
      for (let c = 0; c < 3; c++)
        out[o + c] = (px(d, o + c) - (1 - a) * ground[c]!) / Math.max(a, 0.05)
      out[o + 3] = Math.round(255 * a)
    }
  }
  return { pixels: { data: out, width: w, height: h }, removed: removed / n, ground }
}

/** Фон ровный и светлый: простой вырезке можно верить. */
export const onWhite = ({ removed, ground }: Cut) => removed > 0.12 && Math.min(...ground) > 200

/** Есть ли фон в двух точках от этой. */
function touches(mark: Uint8Array, i: number, w: number, h: number): boolean {
  const x = i % w
  const y = (i - x) / w
  for (let yy = Math.max(0, y - 2); yy <= Math.min(h - 1, y + 2); yy++) {
    for (let xx = Math.max(0, x - 2); xx <= Math.min(w - 1, x + 2); xx++) {
      if (mark[yy * w + xx] === 1)
        return true
    }
  }
  return false
}

/** Маска нейросети (N×N, от 0 до 1) в размер фото, чуть сглаженная. */
function maskTo(mask: Float32Array, N: number, w: number, h: number): Float32Array {
  const big = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    const v = Math.min(N - 1, Math.max(0, (y + 0.5) * N / h - 0.5))
    const y0 = Math.floor(v)
    const y1 = Math.min(N - 1, y0 + 1)
    for (let x = 0; x < w; x++) {
      const u = Math.min(N - 1, Math.max(0, (x + 0.5) * N / w - 0.5))
      const x0 = Math.floor(u)
      const x1 = Math.min(N - 1, x0 + 1)
      const a = mask[y0 * N + x0]! * (1 - u + x0) + mask[y0 * N + x1]! * (u - x0)
      const b = mask[y1 * N + x0]! * (1 - u + x0) + mask[y1 * N + x1]! * (u - x0)
      big[y * w + x] = a * (1 - v + y0) + b * (v - y0)
    }
  }
  // Два прохода 3×3 — почти то же, что размытие на пару точек: ступеньки сетки 1024 уходят
  let from = big
  let to = new Float32Array(w * h)
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sum = 0
        for (let yy = y - 1; yy <= y + 1; yy++) {
          for (let xx = x - 1; xx <= x + 1; xx++)
            sum += from[Math.min(h - 1, Math.max(0, yy)) * w + Math.min(w - 1, Math.max(0, xx))]!
        }
        to[y * w + x] = sum / 9
      }
    }
    const spare = from
    from = to
    to = spare
  }
  return from
}

/** Тень, которую оставила вырезка по фону: чёрная и полупрозрачная. */
function isShade(d: Uint8ClampedArray, o: number): boolean {
  return px(d, o) + px(d, o + 1) + px(d, o + 2) === 0 && px(d, o + 3) < 200
}

/**
 * Умная вырезка: ЧТО вырезать, говорит маска нейросети, а кромку на ровном
 * светлом фоне берём у простой — у неё она чётче.
 */
export function cutByMask(src: Pixels, plain: Cut, mask: Float32Array, N: number): SmartCut {
  const { data: d, width: w, height: h } = src
  const { ground } = plain
  const L = plain.pixels.data
  const M = maskTo(mask, N, w, h)
  const crisp = onWhite(plain)
  const out = new Uint8ClampedArray(d)
  let removed = 0
  for (let i = 0; i < w * h; i++) {
    const o = i * 4
    const m = M[i]!
    let a = Math.max(0, Math.min(1, (m - 0.42) / 0.24))
    if (m > 0.8) {
      a = 1
    }
    else if (m < 0.12) {
      a = 0
    }
    else if (crisp) {
      a = Math.min(a, px(L, o + 3) / 255)
    }
    if (a > 0 && a < 1) {
      for (let c = 0; c < 3; c++)
        out[o + c] = (px(d, o + c) - (1 - a) * ground[c]!) / Math.max(a, 0.08)
    }
    out[o + 3] = Math.round(255 * a)
    if (a < 0.5)
      removed++
  }
  return { pixels: { data: out, width: w, height: h }, removed: removed / (w * h), ground, seen: M }
}

/** На сколько точек вокруг своей игрушки сеть ошибается в кромке. */
const RIM = 4

/**
 * Обе вырезки вместе. Основа — умная, а из простой берём то, что сеть
 * потеряла: лестницу робота, белую крышу. Но простая оставляет и лишнее —
 * тень на полу, просветы, обрезки чужого у края фото, — поэтому каждый её
 * кусок сперва судим: см. `isRubbish`.
 */
export function joinCuts(smart: SmartCut, plain: Cut): Pixels {
  const { width: w, height: h, data: S } = smart.pixels
  const L = plain.pixels.data
  const n = w * h

  // Шаги от игрушки сети: 0 — она сама, 1…RIM — её кромка, −1 — дальше
  const rim = new Int8Array(n).fill(-1)
  let ring: number[] = []
  let mass = 0
  let [x0, y0, x1, y1] = [w, h, 0, 0]
  for (let i = 0; i < n; i++) {
    if (px(S, i * 4 + 3) < 128)
      continue
    rim[i] = 0
    ring.push(i)
    mass++
    const x = i % w
    const y = (i - x) / w
    x0 = Math.min(x0, x)
    x1 = Math.max(x1, x)
    y0 = Math.min(y0, y)
    y1 = Math.max(y1, y)
  }
  for (let step = 1; step <= RIM; step++) {
    const next: number[] = []
    for (const i of ring) {
      for (const j of around(i, w, n)) {
        if (j >= 0 && rim[j] === -1) {
          rim[j] = step
          next.push(j)
        }
      }
    }
    ring = next
  }

  const drop = new Uint8Array(n)
  const known = new Uint8Array(n)
  const queue = new Int32Array(n)
  const extra = (i: number) => rim[i] === -1 && px(L, i * 4 + 3) >= 24 && !isShade(L, i * 4)
  for (let s = 0; s < n; s++) {
    if (known[s] || !extra(s))
      continue
    const piece: Piece = { size: 0, x: 0, y: 0, far: 0, light: 0, seen: 0, edge: 0, near: 0 }
    let head = 0
    let tail = 0
    queue[tail++] = s
    known[s] = 1
    while (head < tail) {
      const i = queue[head++]!
      const x = i % w
      const y = (i - x) / w
      const [r, g, b] = [px(L, i * 4), px(L, i * 4 + 1), px(L, i * 4 + 2)]
      piece.x += x
      piece.y += y
      piece.light += (r + g + b) / 3
      piece.far += Math.max(Math.abs(r - plain.ground[0]), Math.abs(g - plain.ground[1]), Math.abs(b - plain.ground[2]))
      piece.seen += smart.seen[i]!
      for (const j of around(i, w, n)) {
        if (j < 0) {
          piece.edge++
        }
        else if (rim[j]! >= 0) {
          piece.near++
        }
        else if (!known[j] && extra(j)) {
          known[j] = 1
          queue[tail++] = j
        }
      }
    }
    for (const key of ['x', 'y', 'far', 'light', 'seen'] as const)
      piece[key] /= tail
    piece.size = tail / Math.max(1, mass)
    piece.x = (piece.x - x0) / Math.max(1, x1 - x0)
    piece.y = (piece.y - y0) / Math.max(1, y1 - y0)
    if (!isRubbish(piece))
      continue
    // Вместе с куском уходит и его полоска в кромке: где она кончается, знает только сеть
    for (let t = 0; t < tail; t++)
      drop[queue[t]!] = 1
    for (let from = 0, to = tail, step = RIM; step > 0; step--) {
      for (const end = to; from < end; from++) {
        for (const j of around(queue[from]!, w, n)) {
          if (j >= 0 && rim[j]! > 0 && !drop[j]) {
            drop[j] = 1
            queue[to++] = j
          }
        }
      }
    }
  }

  const data = new Uint8ClampedArray(S)
  for (let i = 0; i < n; i++) {
    const o = i * 4
    const a = drop[i] || isShade(L, o) ? 0 : px(L, o + 3)
    if (a > px(S, o + 3)) {
      for (let c = 0; c < 3; c++)
        data[o + c] = px(L, o + c)
      data[o + 3] = a
    }
  }
  return { data, width: w, height: h }
}

/** Кусок, который простая вырезка оставила, а сеть выбросила. */
interface Piece {
  /** доля от игрушки */
  size: number
  /** середина: 0 — левый и верхний край игрушки, 1 — правый и нижний */
  x: number
  y: number
  /** непохожесть на фон и яркость, 0–255 */
  far: number
  light: number
  /** насколько сеть всё же видела в нём предмет */
  seen: number
  /** точек у края фото и у игрушки */
  edge: number
  near: number
}

/** Пороги подобраны на 24 случайных товарах (29.12.2026). */
function isRubbish({ size, x, y, far, light, seen, edge, near }: Piece): boolean {
  // просвет, где виден фон
  if (far < 6 && seen < 0.05)
    return true
  // обрезок чужого у края фото
  if (edge && seen < 0.03)
    return true
  // значок или подпись в стороне; крупное в стороне — часть набора
  if (!near && size < 0.06 && (x < 0 || x > 1 || y < 0 || y > 1))
    return true
  // тень и пол; большой кусок — скорее сама игрушка, которую сеть не узнала
  return y > 0.6 && size < 0.25 && (seen < 0.03 || (light > 215 && seen < 0.13))
}

/** Крошки вокруг игрушки: остаются куски не мельче `part` самого большого. */
export function dropCrumbs({ data: d, width, height }: Pixels, part = 0.004): Pixels {
  const n = width * height
  const id = new Int32Array(n)
  const size = [0]
  const queue = new Int32Array(n)
  for (let s = 0; s < n; s++) {
    if (id[s] || px(d, s * 4 + 3) < 24)
      continue
    const k = size.length
    let head = 0
    let tail = 0
    queue[tail++] = s
    id[s] = k
    while (head < tail) {
      for (const j of around(queue[head++]!, width, n)) {
        if (j >= 0 && !id[j] && px(d, j * 4 + 3) >= 24) {
          id[j] = k
          queue[tail++] = j
        }
      }
    }
    size.push(tail)
  }
  const least = size.reduce((a, b) => Math.max(a, b), 0) * part
  const data = new Uint8ClampedArray(d)
  for (let i = 0; i < n; i++) {
    if (size[id[i]!]! < least)
      data[i * 4 + 3] = 0
  }
  return { data, width, height }
}

/** Рамка самой игрушки: x, y, ширина, высота. `null` — на холсте пусто. */
export function solidBox({ data, width: w, height: h }: Pixels, least = 40): [number, number, number, number] | null {
  let x0 = w
  let y0 = h
  let x1 = -1
  let y1 = -1
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (px(data, (y * w + x) * 4 + 3) > least) {
        x0 = Math.min(x0, x)
        x1 = Math.max(x1, x)
        y0 = Math.min(y0, y)
        y1 = Math.max(y1, y)
      }
    }
  }
  return x1 < 0 ? null : [x0, y0, x1 - x0 + 1, y1 - y0 + 1]
}

/** Доля, на которую две вырезки расходятся: 0 — одинаковые, 1 — ничего общего. */
export function cutsDiffer(a: Pixels, b: Pixels): number {
  let any = 0
  let odd = 0
  for (let o = 0; o < a.data.length; o += 4) {
    const p = px(a.data, o + 3) > 127
    const q = px(b.data, o + 3) > 127
    if (p || q) {
      any++
      if (p !== q)
        odd++
    }
  }
  return any ? odd / any : 0
}
