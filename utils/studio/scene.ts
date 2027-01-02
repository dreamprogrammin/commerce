import type { Pixels } from './cutout'
import type { PosterCard, PosterPlace } from '@/utils/bannerPoster'

/**
 * Раскладка баннера в «Студии»: насколько крупны буквы, где стоит игрушка и
 * куда приклеить «ух ты!» — чтобы игрушка была большой, но не лезла на слова.
 *
 * Виды сайта (`hero-*`, `card-*`) повторяют `components/banner/Poster.vue`: те
 * же точки макета, те же отступы. Готовое место уходит в `banners.design`, а
 * рисует баннер сам сайт. Картинки (`post`, `story`, `print`) рисует холст —
 * `paint.ts`.
 *
 * Считает по карте игрушки, а не по её рамке: у грузовика пустой угол над
 * кабиной, и фраза туда заходит.
 */

export const SCENES = ['hero-s', 'hero-m', 'hero-l', 'card-s', 'card-m', 'post', 'story', 'print'] as const
export type SceneId = typeof SCENES[number]

type Box = [x0: number, y0: number, x1: number, y1: number]

interface SceneSpec {
  w: number
  h: number
  /** Слова: левый край, верх и ширина столбика; `mid` — посередине по высоте. */
  text: { x: number, y: number, w: number, mid?: boolean }
  /** Самые крупные буквы фразы. */
  head: number
  /** Строка под фразой. */
  label?: number
  /** На баннере со сценой подпись шире этого идёт в две строки: рядом игрушки. Poster.vue держит ту же ширину. */
  wrap?: number
  plate: number
  /** Где может стоять игрушка. */
  toy: Box
  /** Игрушка ниже своего места: какая доля остатка — под ней. */
  lift: number
  /** Поперечник наклейки и где ей можно быть. */
  mark: number
  keep: Box
  /** Просвет между игрушкой и словами. */
  gap: number
  /** Слово «Ухтышка»: размер и место. */
  brand?: [size: number, x: number, y: number]
  /** Белая полоса внизу листовки. */
  band?: number
}

export const SPECS: Record<SceneId, SceneSpec> = {
  'hero-s': { w: 358, h: 505, text: { x: 0, y: 30, w: 352 }, head: 57, label: 20, wrap: 352, plate: 42, toy: [4, 0, 354, 505], lift: 0.12, mark: 106, keep: [6, 96, 352, 498], gap: 9 },
  'hero-m': { w: 704, h: 522, text: { x: 0, y: 0, w: 470, mid: true }, head: 84, label: 26, wrap: 380, plate: 54, toy: [318, 0, 722, 522], lift: 0.2, mark: 128, keep: [250, 10, 710, 505], gap: 14 },
  'hero-l': { w: 1320, h: 548, text: { x: 0, y: 0, w: 820, mid: true }, head: 134, label: 38, wrap: 560, plate: 80, toy: [600, 8, 1284, 548], lift: 0.12, mark: 192, keep: [560, -6, 1320, 520], gap: 22 },
  'card-s': { w: 316, h: 196, text: { x: 18, y: 16, w: 286 }, head: 28, plate: 34, toy: [126, 6, 324, 196], lift: 0.06, mark: 72, keep: [96, 4, 312, 190], gap: 5 },
  'card-m': { w: 712, h: 296, text: { x: 40, y: 34, w: 480 }, head: 48, plate: 48, toy: [326, 8, 728, 296], lift: 0.4, mark: 112, keep: [250, 6, 704, 290], gap: 9 },
  'post': { w: 1080, h: 1080, text: { x: 76, y: 142, w: 928 }, head: 126, label: 49, plate: 78, toy: [40, 0, 1040, 1080], lift: 0.25, mark: 236, keep: [40, 60, 1040, 1040], gap: 22, brand: [46, 76, 100] },
  'story': { w: 1080, h: 1920, text: { x: 84, y: 338, w: 912 }, head: 152, label: 58, plate: 98, toy: [50, 0, 1030, 1670], lift: 0.4, mark: 304, keep: [60, 300, 1020, 1640], gap: 30, brand: [58, 84, 270] },
  'print': { w: 1819, h: 2551, text: { x: 170, y: 178, w: 1480 }, head: 272, label: 88, plate: 190, toy: [90, 0, 1730, 2011], lift: 0.3, mark: 472, keep: [150, 150, 1670, 1960], gap: 40, band: 540 },
}

/** Поле картинки в точках: пиксели готового файла. */
export const PICTURES = ['post', 'story', 'print'] as const
export type PictureId = typeof PICTURES[number]

/** Ценник карточки: место и размер — как в Poster.vue. */
const PILL = { 'card-s': { x: 18, y: 15, h: 32, pad: 13, fs: 15 }, 'card-m': { x: 40, y: 34, h: 46, pad: 22, fs: 18 } } as const

// ---------- карта игрушки ----------

/** Игрушка крупными клетками: где она есть и как далеко до неё снаружи. */
export interface ToyMap {
  /** Ширина к высоте. */
  ratio: number
  w: number
  h: number
  /** Поля вокруг игрушки, в клетках. */
  rim: number
  /** Расстояние до игрушки в клетках, вместе с полями. */
  near: Float32Array
  /** Во сколько раз низ шире верха: у самоката 3 и больше, у куклы около 1. */
  base: number
}

const CELLS = 120
const RIM = 20

/** Поле, где ноль — это игрушка, а остальное не посчитано, → расстояние до неё в клетках. */
export function spread(near: Float32Array, W: number, H: number): void {
  // В два прохода: вниз-вправо и вверх-влево
  const D = Math.SQRT2
  const at = (x: number, y: number) => x < 0 || y < 0 || x >= W || y >= H ? 1e6 : near[y * W + x]!
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++)
      near[y * W + x] = Math.min(at(x, y), at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + D, at(x + 1, y - 1) + D)
  }
  for (let y = H - 1; y >= 0; y--) {
    for (let x = W - 1; x >= 0; x--)
      near[y * W + x] = Math.min(at(x, y), at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + D, at(x - 1, y + 1) + D)
  }
}

export function mapToy({ data, width, height }: Pixels): ToyMap {
  const cell = Math.max(width, height) / CELLS
  const w = Math.max(1, Math.round(width / cell))
  const h = Math.max(1, Math.round(height / cell))
  const W = w + RIM * 2
  const near = new Float32Array(W * (h + RIM * 2)).fill(1e6)
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      if (data[(y * width + x) * 4 + 3]! > 60) {
        const cx = Math.min(w - 1, Math.floor(x * w / width))
        const cy = Math.min(h - 1, Math.floor(y * h / height))
        near[(cy + RIM) * W + cx + RIM] = 0
      }
    }
  }
  const split = Math.floor(h * 0.6)
  let [upper, lower] = [0, 0]
  for (let y = 0; y < h; y++) {
    let row = 0
    for (let x = 0; x < w; x++)
      row += near[(y + RIM) * W + x + RIM] === 0 ? 1 : 0
    if (y < split)
      upper += row / split
    else
      lower += row / Math.max(1, h - split)
  }

  spread(near, W, h + RIM * 2)
  return { ratio: width / height, w, h, rim: RIM, near, base: lower / Math.max(1, upper) }
}

// ---------- что на баннере ----------

export interface SceneWords {
  /** Строки фразы, как их увидит покупатель. */
  lines: string[]
  /** Под фразой: «Робот-собака, 17 990 ₸». */
  label: string
  /** Баннер со сценой: длинная подпись переносится, см. `wrap` места. */
  wrap?: true
  /** Табличка: знак бренда (ширина к высоте) или название буквами. */
  plate: { ratio: number } | { name: string } | null
  /** Ценник на карточке: полный и короткий, для телефона. */
  pill: { full: string, short: string } | null
  sticker: { top: string, big: string } | null
}

/** auto — по пропорциям, whole — целиком, close — крупно, низ уходит за край. */
export type ToyShow = 'auto' | 'whole' | 'close'

/** Как игрушку показать; задаёт робот или владелец. */
export interface ToyPose {
  show: ToyShow
  /** Наклон, градусы. */
  tilt: number
  /** Лицо или главное: x, y и радиус в долях игрушки. Сюда не клеим. */
  face: [number, number, number] | null
}

/** Что владелец подвинул сам, поверх раскладки. */
export interface Nudge { dx: number, dy: number, zoom: number, mark: { x: number, y: number } | null }

export const noNudge = (): Nudge => ({ dx: 0, dy: 0, zoom: 1, mark: null })

/** Стекло лупы: в нём игрушка крупнее в `zoom` раз. */
export interface Glass { x: number, y: number, r: number, zoom: number }

export interface SceneLine { text: string, x: number, y: number, size: number, track: number }
export interface Scene {
  id: SceneId
  w: number
  h: number
  /** Размер букв фразы. */
  size: number
  lines: SceneLine[]
  plate: { x: number, y: number, w: number, h: number, name: string | null } | null
  pill: { x: number, y: number, w: number, h: number, text: string, size: number } | null
  toy: { x: number, y: number, w: number, h: number, tilt: number }
  /** Баннер со сценой: `toy` — весь лист, а игрушки на нём — здесь, см. `stage.ts`. */
  toys?: { n: number, x: number, y: number, w: number, h: number }[]
  glass?: Glass
  /** Место наклейки: считаем и когда клеить нечего — скидка может появиться завтра. */
  spot: { x: number, y: number }
  sticker: { d: number, top: string, big: string } | null
  /** Игрушке тесно: она меньше шестидесяти процентов от своего места. */
  tight: boolean
}

/** Ширина строки в долях размера букв (Onest 800, без сжатия). */
export type Measure = (text: string) => number

const TRACK = { phrase: -0.028, label: -0.012, plate: -0.01 }
const widthOf = (measure: Measure, text: string, size: number, track: number) => (measure(text) + track * text.length) * size

interface Rect { x: number, y: number, w: number, h: number }

/** Поделить подпись на строки, как это сделает браузер: по пробелам, а цена не рвётся. */
function labelRows(label: string, fits: (row: string) => boolean): string[] {
  const rows: string[] = []
  for (const word of label.split(' ')) {
    const longer = `${rows.at(-1)} ${word}`
    if (rows.length && fits(longer))
      rows[rows.length - 1] = longer
    else
      rows.push(word)
  }
  return rows
}

/** Слова на своих местах — как в Poster.vue. */
export function placeWords(id: SceneId, spec: SceneSpec, words: SceneWords, size: number, measure: Measure) {
  const card = id === 'card-s' || id === 'card-m'
  const lines: SceneLine[] = []
  const rects: Rect[] = []

  let plate: Scene['plate'] = null
  let up = 0
  if (words.plate) {
    const logo = 'ratio' in words.plate
    const h = spec.plate * (logo || !card ? 1 : 0.83)
    const inside = 'ratio' in words.plate
      ? spec.plate * 0.6 * words.plate.ratio
      : widthOf(measure, words.plate.name, spec.plate * 0.41, TRACK.plate)
    plate = { x: spec.text.x, y: 0, w: inside + spec.plate * 0.6, h, name: 'name' in words.plate ? words.plate.name : null }
    up = h + (card ? 0 : spec.plate * 0.36)
  }
  if (card)
    up += id === 'card-m' ? 12 : 8

  const leading = size * 1.03
  const wide = (text: string) => widthOf(measure, text, spec.label!, TRACK.label)
  const rows = !words.label || !spec.label ? [] : words.wrap && spec.wrap ? labelRows(words.label, text => wide(text) <= spec.wrap!) : [words.label]
  const under = rows.length ? { size: spec.label!, gap: size * 0.3, h: spec.label! * 1.2 } : null
  const height = up + words.lines.length * leading + (under ? under.gap + under.h * rows.length : 0)
  let y = spec.text.mid ? (spec.h - height) / 2 : spec.text.y
  if (plate) {
    plate.y = y
    rects.push(plate)
  }
  y += up
  for (const text of words.lines) {
    lines.push({ text, x: spec.text.x, y: y + size * 0.86, size, track: TRACK.phrase })
    rects.push({ x: spec.text.x, y: y + size * 0.1, w: widthOf(measure, text, size, TRACK.phrase), h: size * 0.9 })
    y += leading
  }
  if (under) {
    y += under.gap
    for (const text of rows) {
      const w = wide(text)
      // На сайте строка не мельчает, на картинке длинная — мельчает, но не вылезает
      const fit = spec.brand || spec.band ? Math.min(1, spec.text.w / w) : 1
      lines.push({ text, x: spec.text.x, y: y + under.size * 0.92, size: under.size * fit, track: TRACK.label })
      rects.push({ x: spec.text.x, y, w: w * fit, h: under.h })
      y += under.h
    }
  }

  let pill: Scene['pill'] = null
  if (card && words.pill) {
    const p = PILL[id]
    const text = id === 'card-m' ? words.pill.full : words.pill.short
    pill = { x: p.x, y: spec.h - p.y - p.h, w: widthOf(measure, text, p.fs, TRACK.plate) + p.pad * 2, h: p.h, text, size: p.fs }
    rects.push(pill)
  }
  return { lines, plate, pill, rects, bottom: y }
}

/** Лежит ли игрушка на словах — с просветом `gap`. */
function touchesWords(toy: Scene['toy'], map: ToyMap, rects: Rect[], gap: number): boolean {
  const turn = -toy.tilt * Math.PI / 180
  const cos = Math.cos(turn)
  const sin = Math.sin(turn)
  const W = map.w + map.rim * 2
  const H = map.h + map.rim * 2
  const cell = toy.w / map.w
  const far = gap / cell
  const step = Math.max(3, gap * 0.8)
  for (const r of rects) {
    const nx = Math.max(1, Math.ceil(r.w / step))
    const ny = Math.max(1, Math.ceil(r.h / step))
    for (let i = 0; i <= nx; i++) {
      for (let j = 0; j <= ny; j++) {
        const x = r.x + r.w * i / nx - toy.x
        const y = r.y + r.h * j / ny - toy.y
        const u = Math.floor((x * cos - y * sin) / cell + map.w / 2) + map.rim
        const v = Math.floor((x * sin + y * cos) / cell + map.h / 2) + map.rim
        if (u >= 0 && v >= 0 && u < W && v < H && map.near[v * W + u]! < Math.min(far, map.rim))
          return true
      }
    }
  }
  return false
}

/**
 * Какая часть роста видна. Высокая игрушка целиком вышла бы мелкой, поэтому у
 * куклы видно по пояс, а на телефонном слайде, где высоты мало, — по грудь. А
 * самокат без колёс — уже не самокат: у кого низ намного шире, тот целиком.
 */
function shown(id: SceneId, { ratio, base }: ToyMap, show: ToyShow): number {
  if (show === 'whole' || (show === 'auto' && base > 1.7))
    return 1
  const tall = id === 'hero-s' ? 0.44 : 0.54
  const auto = ratio >= 0.78 ? 1 : ratio >= 0.5 ? 0.76 : tall
  return show === 'close' ? Math.min(auto, ratio >= 0.78 ? 0.78 : 0.6) : auto
}

function placeToy(spec: SceneSpec, map: ToyMap, show: number, tilt: number, top: number, k: number, shift: number): Scene['toy'] {
  const [x0, y0, x1, y1] = spec.toy
  const high = y1 - Math.max(y0, top)
  const h = Math.min(high / show, (x1 - x0) / map.ratio) * k
  const y = show < 1
    ? y1 - h * show + h / 2
    : y1 - Math.max(0, high - h) * spec.lift - h / 2
  return { x: (x0 + x1) / 2 + shift, y, w: h * map.ratio, h, tilt }
}

/**
 * Наклейка: рядом с игрушкой, чуть заходит на неё, но не на слова и не на лицо.
 * `null` — места нет, баннер лучше оставить без неё.
 */
function stick(spec: SceneSpec, toy: Scene['toy'], map: ToyMap, rects: Rect[], face: ToyPose['face']): { x: number, y: number } | null {
  const turn = toy.tilt * Math.PI / 180
  const cos = Math.cos(turn)
  const sin = Math.sin(turn)
  const cell = toy.w / map.w
  const W = map.w + map.rim * 2
  const H = map.h + map.rim * 2
  const out = (u: number, v: number): [number, number] => [toy.x + u * cos - v * sin, toy.y + u * sin + v * cos]
  /** насколько точка баннера далека от игрушки, в клетках */
  const near = (x: number, y: number) => {
    const u = Math.floor(((x - toy.x) * cos + (y - toy.y) * sin) / cell + map.w / 2) + map.rim
    const v = Math.floor((-(x - toy.x) * sin + (y - toy.y) * cos) / cell + map.h / 2) + map.rim
    return u >= 0 && v >= 0 && u < W && v < H ? map.near[v * W + u]! : 1e6
  }

  // Видимая часть игрушки: середина и размах
  let n = 0
  let mx = 0
  let my = 0
  let [lx, ly, hx, hy] = [1e6, 1e6, -1e6, -1e6]
  for (let v = 0; v < map.h; v += 2) {
    for (let u = 0; u < map.w; u += 2) {
      if (map.near[(v + map.rim) * W + u + map.rim]! > 0)
        continue
      const [x, y] = out((u - map.w / 2) * cell, (v - map.h / 2) * cell)
      if (x < 0 || y < 0 || x > spec.w || y > spec.h)
        continue
      n++
      mx += x
      my += y
      lx = Math.min(lx, x)
      ly = Math.min(ly, y)
      hx = Math.max(hx, x)
      hy = Math.max(hy, y)
    }
  }
  if (!n)
    return null
  mx /= n
  my /= n
  const wide = Math.max(1, hx - lx)
  const tall = Math.max(1, hy - ly)
  // Лицо не назвали — считаем, что у куклы и робота оно вверху, у машины и зверя ближе к середине
  const slim = wide < tall * 0.85
  const [fx, fy] = face ? out((face[0] - 0.5) * toy.w, (face[1] - 0.5) * toy.h) : [mx, ly + tall * (slim ? 0.2 : 0.36)]
  const fr = face ? face[2] * Math.min(toy.w, toy.h) : Math.min(wide, tall) * (slim ? 0.32 : 0.22)

  const R = spec.mark / 2
  const [x0, y0, x1, y1] = spec.keep
  const step = Math.max(3, R / 9)
  let best: { x: number, y: number, score: number } | null = null
  for (let y = y0 + R; y <= y1 - R; y += step) {
    for (let x = x0 + R; x <= x1 - R; x += step) {
      if (Math.hypot(x - fx, y - fy) < R + fr)
        continue
      if (rects.some(r => Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h)) < R + spec.gap * 0.8))
        continue
      let on = 0
      let all = 0
      for (let r = 0.2; r < 1; r += 0.26) {
        for (let a = 0; a < 6.28; a += 0.524) {
          all++
          if (near(x + Math.cos(a) * R * r, y + Math.sin(a) * R * r) === 0)
            on++
        }
      }
      on /= all
      const score = -Math.abs(on - 0.17) * (on > 0.17 ? 3.2 : 1.6) - (on > 0.02 ? 0 : 0.5)
        // Справа сверху привычнее: слева от игрушки слова, снизу её ноги
        + (x - mx) / wide * 0.42 - (y - my) / tall * 0.5 - Math.hypot((x - mx) / wide, (y - my) / tall) * 0.12
      if (!best || score > best.score)
        best = { x, y, score }
    }
  }
  return best && { x: best.x, y: best.y }
}

/**
 * Разложить баннер. Перебираем размер букв и для каждого — самую крупную
 * игрушку, которая не задевает слова; берём пару, где велико и то и другое.
 */
export function arrange(id: SceneId, words: SceneWords, map: ToyMap, pose: ToyPose, measure: Measure, nudge: Nudge = noNudge()): Scene {
  const spec = SPECS[id]
  const widest = Math.max(0.1, ...words.lines.map(t => widthOf(measure, t, 1, TRACK.phrase)))
  const most = Math.min(spec.head, spec.text.w / widest)
  const high = (spec.h - (spec.band ?? 0)) * (spec.text.mid ? 0.8 : 0.42)
  const show = shown(id, map, pose.show)

  type Try = ReturnType<typeof placeWords> & { size: number, toy: Scene['toy'], k: number, score: number }
  let best: Try | null = null
  for (let size = most; size > most * 0.5; size *= 0.96) {
    if (size * 1.03 * words.lines.length > high)
      continue
    const put = placeWords(id, spec, words, size, measure)
    // Слова сверху — игрушка под ними; макушка может зайти в пустое место последней строки
    const top = spec.text.mid || id === 'card-s' || id === 'card-m' ? 0 : put.bottom - (spec.label ?? 0) * 0.7
    let found: { toy: Scene['toy'], k: number } | null = null
    for (let k = 1; k >= 0.5 && !found; k -= 0.02) {
      for (const shift of spec.text.mid || id.startsWith('card') ? [0, spec.w * 0.015, spec.w * 0.03] : [0]) {
        const toy = placeToy(spec, map, show, pose.tilt, top, k, shift)
        if (!touchesWords(toy, map, put.rects, spec.gap)) {
          found = { toy, k }
          break
        }
      }
    }
    const k = found?.k ?? 0.45
    const toy = found?.toy ?? placeToy(spec, map, show, pose.tilt, top, 0.5, 0)
    // У низких мест (под словами) крупные буквы сами отнимают высоту у игрушки
    const area = toy.w * toy.h / ((spec.toy[2] - spec.toy[0]) * (spec.toy[3] - spec.toy[1]))
    // Фразу читают, игрушку видят и небольшой — буквам места больше
    // Игрушка на словах — только если иначе никак
    const score = 0.62 * Math.log(size / spec.head) + 0.26 * Math.log(k) + 0.12 * Math.log(Math.max(0.01, area)) - (found ? 0 : 2)
    if (!best || score > best.score)
      best = { ...put, size, toy, k, score }
  }
  // Фраза в четыре строки мельче половины — такого не бывает, но пустым баннер не оставим
  if (!best) {
    const size = most * 0.5
    const put = placeWords(id, spec, words, size, measure)
    best = { ...put, size, toy: placeToy(spec, map, show, pose.tilt, put.bottom, 0.5, 0), k: 0.5, score: 0 }
  }

  const toy = {
    ...best.toy,
    x: best.toy.x + nudge.dx,
    y: best.toy.y + nudge.dy,
    w: best.toy.w * nudge.zoom,
    h: best.toy.h * nudge.zoom,
  }
  const spot = nudge.mark ?? stick(spec, toy, map, best.rects, pose.face)
  return {
    id,
    w: spec.w,
    h: spec.h,
    size: best.size,
    lines: best.lines,
    plate: best.plate,
    pill: best.pill,
    toy,
    // Не влезла никуда — баннер лучше без наклейки, чем с наклейкой на лице
    sticker: words.sticker && spot ? { d: spec.mark, ...words.sticker } : null,
    spot: spot ?? { x: spec.w - spec.mark * 0.6, y: spec.mark * 0.6 },
    tight: best.k < 0.6,
  }
}

// ---------- сайт ----------

const tenth = (n: number) => Math.round(n * 10) / 10

/** Место для `banners.design`: поперёк — от правого края (на телефонном слайде от середины), вверх — от низа. */
export function toPlace(scene: Scene): PosterPlace {
  const edge = scene.id === 'hero-s' ? scene.w / 2 : scene.w
  return {
    fs: tenth(scene.size),
    w: tenth(scene.toy.w),
    x: tenth(scene.toy.x - edge),
    b: tenth(scene.h - scene.toy.y - scene.toy.h / 2),
    r: tenth(scene.toy.tilt),
    mx: tenth(scene.spot.x - edge),
    my: tenth(scene.h - scene.spot.y),
  }
}

/** Что написано на баннере в этом виде — из той же карточки, что рисует сайт. */
export function wordsOf(card: Pick<PosterCard, 'phrase' | 'name' | 'label' | 'price' | 'count' | 'sticker'>, look: 'hero' | 'card' | 'picture', logoRatio: number | null): SceneWords {
  const short = card.price || card.count || 'Смотреть'
  return {
    lines: card.phrase.split('\n').filter(Boolean),
    label: look === 'card' ? '' : card.label,
    plate: logoRatio ? { ratio: logoRatio } : look === 'card' && card.name ? { name: card.name } : null,
    pill: look === 'card' ? { short, full: card.count && card.price ? `${card.count}\u00A0${short}` : short } : null,
    sticker: card.sticker,
  }
}

/** Предлог в конце строки не оставляем. */
const HANGING = /^[«"(]?(?:[вк]|во|на|не|ни|за|от|до|со?|ко|из|[иаоуя]|но|по|под|об|для|без|мой|моя|ты)$/i

/** Самые крупные буквы, какими эти строки встанут на место, не тесня игрушку сбоку. */
function fitSize(id: SceneId, lines: number, wide: number, map: ToyMap, show: ToyShow): number {
  const spec = SPECS[id]
  const card = id.startsWith('card')
  const room = (spec.h - (spec.band ?? 0)) * (spec.text.mid ? 0.52 : card ? 0.36 : 0.3)
  const toy = placeToy(spec, map, shown(id, map, show), 0, 0, 1, 0)
  const free = spec.text.mid || card ? toy.x - toy.w / 2 - spec.gap - spec.text.x : spec.text.w
  // Широкая игрушка всё равно уступит словам часть места
  const width = Math.min(spec.text.w, Math.max(free, spec.text.w * 0.45))
  return Math.min(spec.head, width / wide, room / (lines * 1.03)) / spec.head
}

/** Слова фразы. Тире со слова впереди не отрываем: с него строка не начинается. */
export const wordsIn = (phrase: string) => phrase.replace(/\s+([—–-])\s+/g, '\u00A0$1 ').split(' ').filter(Boolean)

/**
 * Перенести фразу так, чтобы буквы вышли самыми крупными сразу во всех видах:
 * на сайте перенос один и для телефона, и для компьютера. `most` — сколько
 * строк можно: на сайте две, на картинке до четырёх. Перенос, который человек
 * поставил сам, не трогаем.
 */
export function breakPhrase(text: string, ids: readonly SceneId[], most: number, map: ToyMap, show: ToyShow, measure: Measure): string[] {
  const own = text.split('\n').map(line => line.trim()).filter(Boolean)
  if (own.length > 1 && own.length <= most)
    return own
  const words = wordsIn(own.join(' '))
  let best: { score: number, lines: string[] } | null = null
  for (let mask = 0; mask < 1 << Math.max(0, words.length - 1); mask++) {
    const lines: string[][] = [[]]
    let bad = 0
    words.forEach((word, i) => {
      lines.at(-1)!.push(word)
      if (i === words.length - 1)
        return
      if (mask >> i & 1) {
        if (HANGING.test(word))
          bad += 2
        lines.push([])
      }
      else if (/[.!?,:]$/.test(word)) {
        bad += 0.8
      }
    })
    if (lines.length > most)
      continue
    const ready = lines.map(l => l.join(' '))
    const wide = Math.max(...ready.map(t => widthOf(measure, t, 1, TRACK.phrase)))
    const score = ids.reduce((all, id) => all * fitSize(id, ready.length, wide, map, show), 1) ** (1 / ids.length)
      * Math.max(0.1, 1 - 0.16 * bad) * (1 - 0.1 * ready.length)
    if (!best || score > best.score)
      best = { score, lines: ready }
  }
  return best?.lines ?? [text]
}
