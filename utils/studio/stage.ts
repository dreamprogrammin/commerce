import type { Glass, Measure, Nudge, Scene, SceneId, SceneWords, ToyMap, ToyPose } from './scene'
import type { Shot, StageSet } from './sets'
import type { Cue, Twist } from './tricks/kit'
import { noNudge, placeWords, SPECS, spread, wordsIn } from './scene'
import { ROOM, ROWS, SHOTS } from './sets'
import { trickOf } from './tricks'
import { areaOf, focusOf, noTwist } from './tricks/kit'

/**
 * Постановка: где на сцене стоят игрушки и как лист со сценой ложится на каждое
 * место баннера. Игрушек до четырёх, первая — главная: она впереди и крупнее.
 *
 * Лист один на слайд, планшет и карточку (`l`) и один на телефон, пост, Stories
 * и листовку (`s`): игрушки на нём расставлены раз и навсегда, а на местах
 * меняются только масштаб, слова и наклейка.
 */

/** Игрушка на листе: ноги в точке x, y. */
export interface StagedToy {
  /** Номер в списке; ноль — главная. */
  n: number
  x: number
  y: number
  w: number
  h: number
  tilt: number
  /** Больше — ближе к зрителю. */
  near: number
  /** Насколько поднята над полом: летит. */
  up: number
  /** Не сама игрушка, а её тень: словам не мешает, мышью не берётся. */
  ghost?: true
  /** Отражена слева направо. */
  flip?: true
}

/** Лист крупными клетками: как далеко до игрушек и как далеко до всего, куда словам нельзя. */
export interface StageMap { w: number, h: number, cell: number, toys: Float32Array, all: Float32Array }

export interface Staged {
  shot: Shot
  toys: StagedToy[]
  map: StageMap
  /** Что слова оставили игрушкам. */
  room: Room
  cue: Cue
  /** Куда наклейку зовёт приём. */
  marks: readonly (readonly [x: number, y: number])[]
  /** Рисунок, который наклейка закрыть не должна. */
  joke: readonly [x: number, y: number, r: number] | null
  glass: Glass | null
  maps: readonly ToyMap[]
}

/** Круг сцены «Дуга»: слева от него или над ним — слова. */
export function arcCircle(shot: Shot, room: Room): { x: number, y: number, r: number } {
  if (shot === 's')
    return { x: 179, y: room.top + 14 + 262, r: 262 }
  const left = Math.min(600, Math.max(500, room.x0 - 70))
  return { x: left + 448, y: 456, r: 448 }
}

/** Место для игрушек на листе: от слов до края. */
export interface Room { x0: number, x1: number, top: number }

const CELL: Record<Shot, number> = { l: 8, s: 4 }

// ---------- клетки игрушки ----------

/** Есть ли игрушка в точке листа. */
function covers(toy: StagedToy, map: ToyMap, x: number, y: number): boolean {
  const turn = -toy.tilt * Math.PI / 180
  const [dx, dy] = [x - toy.x, y - (toy.y - toy.up - toy.h / 2)]
  const u = Math.floor((dx * Math.cos(turn) - dy * Math.sin(turn)) / toy.w * map.w + map.w / 2)
  const v = Math.floor((dx * Math.sin(turn) + dy * Math.cos(turn)) / toy.h * map.h + map.h / 2)
  return u >= 0 && v >= 0 && u < map.w && v < map.h && map.near[(v + map.rim) * (map.w + map.rim * 2) + u + map.rim] === 0
}

/** Точки игрушки на листе — не все, а через `step` клеток. */
function* dots(toy: StagedToy, map: ToyMap, step: number): Generator<[x: number, y: number]> {
  const turn = toy.tilt * Math.PI / 180
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
  for (let v = step >> 1; v < map.h; v += step) {
    for (let u = step >> 1; u < map.w; u += step) {
      if (map.near[(v + map.rim) * (map.w + map.rim * 2) + u + map.rim] !== 0)
        continue
      const [a, b] = [((u + 0.5) / map.w - 0.5) * toy.w, ((v + 0.5) / map.h - 0.5) * toy.h]
      yield [toy.x + a * cos - b * sin, toy.y - toy.up - toy.h / 2 + a * sin + b * cos]
    }
  }
}

/** Какая часть игрушки видна из-за тех, что ближе. */
function seen(toy: StagedToy, all: readonly StagedToy[], maps: readonly ToyMap[]): number {
  const front = all.filter(t => t.near > toy.near)
  if (!front.length)
    return 1
  let [n, hidden] = [0, 0]
  for (const [x, y] of dots(toy, maps[toy.n]!, 4)) {
    n++
    if (front.some(t => covers(t, maps[t.n]!, x, y)))
      hidden++
  }
  return n ? 1 - hidden / n : 1
}

/** Ширина ног в долях игрушки: у робота они узкие, у машины — во всю длину. */
function footing({ w, h, rim, near }: ToyMap): number {
  let [left, right] = [w, 0]
  for (let v = Math.floor(h * 0.9); v < h; v++) {
    for (let u = 0; u < w; u++) {
      if (near[(v + rim) * (w + rim * 2) + u + rim] === 0) {
        left = Math.min(left, u)
        right = Math.max(right, u + 1)
      }
    }
  }
  return Math.max(0.1, (right - left) / w)
}

// ---------- расставить ----------

function orders(n: number): number[][] {
  if (n < 2)
    return [[0]]
  return orders(n - 1).flatMap(list => Array.from({ length: n }, (_, i) => [...list.slice(0, i), n - 1, ...list.slice(i)]))
}

/** Доля места: главная — единица. В ряду все почти равны. */
const SHARE = { group: [1, 0.62, 0.54, 0.4], row: [1, 0.94, 0.94, 0.9], own: [1, 0.8, 0.8, 0.7] }

/** Насколько соседи заходят друг за друга: рядом, вполоборота, один за другим. */
const LAPS = { row: [-0.05, 0.02, 0.1, 0.18], group: [0.02, 0.1, 0.18, 0.26, 0.4, 0.55, 0.7] }

/** Кучкой или в ряд: главная впереди, остальные сзади — по бокам, а где пол глубокий, то и выше. */
function groupToys(set: StageSet, shot: Shot, maps: readonly ToyMap[], room: Room): StagedToy[] {
  const [front, back] = (set.rows ?? ROWS)[shot]
  const row = set.stand === 'row'
  const deep = set.deep?.[shot] ?? 0
  const wide = room.x1 - room.x0
  const laps = (row ? LAPS.row : LAPS.group).flatMap(lap => (deep && maps.length > 1 ? [0, 0.5, 1] : [0]).map(l => [lap, l * deep] as const))
  // Кто кого загораживает, считать долго, а оценку это только снижает. Поэтому начинаем
  // с лучших по размеру и бросаем, когда остальным найденную уже не обогнать: иначе
  // четыре игрушки — секунда на каждую букву фразы
  const tries = orders(maps.length).flatMap((order) => {
    const middle = order.indexOf(0) - (order.length - 1) / 2
    return laps.map(([lap, lift]) => {
      const base = maps.map((map, n) => {
        const depth = row || n === 0 || n === 3 ? 1 : 0.94
        const h = Math.sqrt(SHARE[row ? 'row' : 'group'][n]! / map.ratio) * depth
        return { w: h * map.ratio, h, y: row || n === 0 ? front : n === 3 ? front + 8 : back - lift }
      })
      const steps = order.slice(1).map((n, i) => lap * Math.min(base[n]!.w, base[order[i]!]!.w))
      const total = base.reduce((sum, t) => sum + t.w, 0) - steps.reduce((a, b) => a + b, 0)
      const k = Math.min(wide / total, ...base.map(t => (t.y - room.top) / t.h))
      return { order, middle, base, steps, total, k, most: Math.log(k) - 0.05 * Math.abs(middle) }
    })
  }).map((t, turn) => ({ ...t, turn })).sort((a, b) => b.most - a.most)

  let best: { score: number, turn: number, toys: StagedToy[] } | null = null
  for (const { order, middle, base, steps, total, k, most, turn } of tries) {
    if (best && most < best.score)
      break
    // Все помещаются с запасом — кучка стоит посередине
    let x = room.x0 + (wide - total * k) / 2
    const toys: StagedToy[] = order.map((n, i) => {
      const { w, h, y } = base[n]!
      const left = x
      x += (w - (steps[i] ?? 0)) * k
      // В ряду ближе те, что к середине, в кучке — главная и самая маленькая
      const near = row ? 9 - Math.abs(i - (order.length - 1) / 2) - n * 0.01 : n === 0 ? 8 : n === 3 ? 9 : 5 - n
      return { n, x: left + w * k / 2, y, w: w * k, h: h * k, tilt: 0, near, up: 0 }
    })
    const shown: number[] = []
    const fits = toys.every((t) => {
      const part = seen(t, toys, maps)
      shown.push(part)
      return part >= (t.n === 0 ? 0.9 : 0.62)
    })
    if (!fits)
      continue
    // Крупнее — лучше, загораживать соседа — хуже; главной место в середине
    const score = Math.log(k) + 0.5 * shown.reduce((sum, part) => sum + Math.log(part), 0) - 0.05 * Math.abs(middle)
    if (!best || score > best.score || (score === best.score && turn < best.turn))
      best = { score, turn, toys }
  }
  return best?.toys ?? []
}

/** Край, за который игрушке нельзя: телефонный лист на слайде крупнее самого слайда, поэтому с запасом. */
const EDGE: Record<Shot, readonly [left: number, right: number]> = { l: [-4, 1322], s: [6, 352] }

/** Каждой — своя площадка: перебираем, кому какая, чтобы все вышли крупнее. */
function ownPlaces(set: StageSet, shot: Shot, maps: readonly ToyMap[], room: Room): StagedToy[] {
  const spots = set.spots![shot]
  const feet = maps.map(footing)
  let best: { score: number, toys: StagedToy[] } | null = null
  for (const order of orders(spots.length)) {
    const toys = maps.map((map, n): StagedToy => {
      const spot = spots[order[n]!]!
      const wide = spot.x1 - spot.x0
      const middle = (spot.x0 + spot.x1) / 2
      // Крайняя может сойти с середины площадки к центру, но не уйти за край баннера
      const [left, right] = EDGE[shot]
      const side = Math.min(middle - left, right - middle) + wide * 0.1
      const h = Math.min(spot.high ?? spot.y - room.top, wide * (spot.high ? 0.96 : 1.24) / map.ratio, wide * 0.97 / feet[n]! / map.ratio, side * 2 / map.ratio)
      const w = h * map.ratio
      return { n, x: Math.min(right - w / 2, Math.max(left + w / 2, middle)), y: spot.y, w, h, tilt: 0, near: spot.y, up: 0 }
    })
    // Соседи загораживают друг друга — все чуть меньше
    for (let i = 0; i < 6 && toys.some(t => seen(t, toys, maps) < 0.93); i++) {
      for (const t of toys)
        Object.assign(t, { w: t.w * 0.95, h: t.h * 0.95 })
    }
    // Главной — первая площадка у арки, где повыше — у кубов
    const score = toys.reduce((sum, t) => sum + SHARE.own[t.n]! * Math.log(t.w * t.h), 0)
      + (set.id === 'arch' && order[0] !== 0 ? -9 : 0) + (toys[0]!.h >= Math.max(...toys.map(t => t.h)) ? 0.25 : 0)
    if (!best || score > best.score)
      best = { score, toys }
  }
  return best?.toys ?? []
}

/** Что владелец подвинул сам: по одной правке на игрушку, в точках листа. */
export type Moves = readonly (Nudge | null | undefined)[]

/** Расставить игрушки. `room` — место, которое оставили слова. */
export function stageToys(set: StageSet, shot: Shot, maps: readonly ToyMap[], { room = ROOM[shot], tilt = 0, moves = [], twist = noTwist(), face = null }: { room?: Room, tilt?: number, moves?: Moves, twist?: Twist, face?: ToyPose['face'] } = {}): Staged {
  const trick = trickOf(set.id)
  const cue: Cue = { ...twist, face }
  const at = areaOf(shot, room)
  const toys = trick?.place
    ? trick.place(maps, at, cue)
    : set.stand === 'own' ? ownPlaces(set, shot, maps, room) : groupToys(set, shot, maps, room)
  // Низкие игрушки у нижнего края оставляют дыру под словами: пол ровный — поднимем всех
  if ((set.stand === 'group' || set.stand === 'row') && set.id !== 'road' && !set.front && !trick) {
    const free = Math.min(...toys.map(t => t.y - t.h)) - room.top
    const up = Math.max(0, Math.min(shot === 'l' ? 24 : 34, free * 0.25))
    for (const toy of toys)
      toy.y -= up
  }
  // Одна в небе — летит, и наклон ей к лицу; стоящую на полу не наклоняем
  const flies = !!set.fly && toys.length === 1 && toys[0]!.w > toys[0]!.h * 1.15
  for (const toy of toys) {
    if (flies) {
      // С наклоном и просветом под колёсами она выше — ужимаем, чтобы не вышла за край
      const lean = tilt || -5
      const k = Math.min(1, (toy.y - room.top) / (toy.h * 1.14 + toy.w * Math.abs(Math.sin(lean * Math.PI / 180))))
      const [w, h] = [toy.w * k, toy.h * k]
      Object.assign(toy, { w, h, up: Math.max(h * 0.12, (toy.y - h - room.top) * 0.62), tilt: lean })
    }
    const { dx, dy, zoom } = moves[toy.n] ?? noNudge()
    Object.assign(toy, { x: toy.x + dx, y: toy.y + dy, w: toy.w * zoom, h: toy.h * zoom })
  }
  return { shot, toys, map: mapStage(set, shot, toys, maps, room, cue), room, cue, marks: trick?.marks?.(at, toys, cue) ?? [], joke: trick?.joke?.(at, toys, cue, maps) ?? null, glass: trick?.glass?.(at, toys, cue) ?? null, maps }
}

function mapStage(set: StageSet, shot: Shot, toys: readonly StagedToy[], maps: readonly ToyMap[], room: Room, cue: Cue): StageMap {
  const sheet = SHOTS[shot]
  const cell = CELL[shot]
  const [w, h] = [Math.ceil(sheet.w / cell), Math.ceil(sheet.h / cell)]
  const near = new Float32Array(w * h).fill(1e6)
  const real = toys.filter(t => !t.ghost)
  for (const toy of real) {
    for (const [x, y] of dots(toy, maps[toy.n]!, 1)) {
      const [u, v] = [Math.floor((x - sheet.x) / cell), Math.floor((y - sheet.y) / cell)]
      if (u >= 0 && v >= 0 && u < w && v < h)
        near[v * w + u] = 0
    }
  }
  const all = near.slice()
  const own = trickOf(set.id)?.solid?.(areaOf(shot, room), real, cue).map(r => [r.x, r.y, r.w, r.h] as const)
  for (const [x, y, sw, sh] of own ?? set.solid?.[shot] ?? []) {
    for (let v = Math.max(0, Math.floor((y - sheet.y) / cell)); v < Math.min(h, (y + sh - sheet.y) / cell); v++) {
      for (let u = Math.max(0, Math.floor((x - sheet.x) / cell)); u < Math.min(w, (x + sw - sheet.x) / cell); u++)
        all[v * w + u] = 0
    }
  }
  // Белые слова на светлом круге не прочесть: круг для них — тоже занятое место
  if (set.id === 'arc') {
    const { x, y, r } = arcCircle(shot, room)
    for (let v = 0; v < h; v++) {
      for (let u = 0; u < w; u++) {
        if (Math.hypot((u + 0.5) * cell + sheet.x - x, (v + 0.5) * cell + sheet.y - y) < r)
          all[v * w + u] = 0
      }
    }
  }
  spread(near, w, h)
  spread(all, w, h)
  return { w, h, cell, toys: near, all }
}

// ---------- на место баннера ----------

/**
 * Как лист ложится на место: масштаб от и до, и какая точка листа (`pin`) стоит
 * в какой точке места (`at`). У картинок от этого зависит, хватит ли листа до краёв.
 */
const LAY: Record<SceneId, { shot: Shot, k: [number, number], pin: [number, number], at: [number, number], text: number, head: number }> = {
  'hero-l': { shot: 'l', k: [0.84, 1.04], pin: [1300, 548], at: [1300, 548], text: 610, head: 122 },
  'hero-m': { shot: 'l', k: [0.44, 0.68], pin: [1300, 548], at: [708, 522], text: 340, head: 76 },
  'card-m': { shot: 'l', k: [0.42, 0.535], pin: [1300, 548], at: [702, 296], text: 330, head: 48 },
  'card-s': { shot: 'l', k: [0.21, 0.32], pin: [1300, 548], at: [313, 196], text: 190, head: 28 },
  'hero-s': { shot: 's', k: [0.86, 1.06], pin: [179, 505], at: [179, 505], text: 352, head: 57 },
  'post': { shot: 's', k: [1.93, 2.6], pin: [179, 530], at: [540, 1080], text: 928, head: 126 },
  'story': { shot: 's', k: [2.5, 3], pin: [179, 492], at: [540, 1650], text: 912, head: 152 },
  'print': { shot: 's', k: [3.25, 4.2], pin: [179, 492], at: [909, 1925], text: 1480, head: 272 },
}

export const shotOf = (id: SceneId): Shot => LAY[id].shot

interface Lay { k: number, x: number, y: number }
function layAt(id: SceneId, k: number): Lay {
  const { pin, at } = LAY[id]
  return { k, x: at[0] - pin[0] * k, y: at[1] - pin[1] * k }
}

/** Ширина самой длинной строки в долях размера букв. */
const widest = (lines: readonly string[], measure: Measure) => Math.max(0.1, ...lines.map(t => measure(t) - 0.028 * t.length))

/** Самые крупные буквы, какими строки встанут на место; `plate` — над ними табличка со знаком. */
function mostSize(id: SceneId, lines: readonly string[], measure: Measure, plate: boolean): number {
  const spec = SPECS[id]
  const { text, head } = LAY[id]
  const sign = plate ? spec.plate * 1.36 : 0
  let high = { 'card-m': 118, 'card-s': 88 }[id as string] ?? (spec.h - (spec.band ?? 0)) * (id === 'hero-s' ? 0.31 : 0.3) - sign * 0.5
  // Слова посередине высоты: между шапкой сайта и низом вся стопка — табличка, фраза, подпись
  if (spec.text.mid)
    high = (spec.h * 0.88 - sign - (spec.label ?? 0) * 1.2) * lines.length * 1.03 / (lines.length * 1.03 + 0.3)
  return Math.min(head, text / widest(lines, measure), high / (lines.length * 1.03))
}

/** Предлог в конце строки не оставляем. */
const HANGING = /^[«"(]?(?:[вк]|во|на|не|ни|за|от|до|со?|ко|из|[иаоуя]|но|по|под|об|для|без|мой|моя|ты)$/i

/** Одинокое «мы» или «и» в строке: обрывок, а не строка. */
const stub = (line: string) => /^\p{L}{1,3}$/u.test(line)

/** Поделить фразу на строки: на сцене слов в строке меньше — до трёх строк. */
export function breakForStage(phrase: string, ids: readonly SceneId[], measure: Measure, plate = false): string[] {
  const own = phrase.split('\n').map(line => line.trim()).filter(Boolean)
  if (own.length > 1 && own.length <= 3)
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
        bad += HANGING.test(word) ? 2 : 0
        lines.push([])
      }
      else if (/[.!?,:]$/.test(word)) {
        bad += 0.8
      }
    })
    if (lines.length > 3)
      continue
    const ready = lines.map(l => l.join(' '))
    bad += ready.length > 1 ? ready.filter(stub).length * 1.5 : 0
    const score = ids.reduce((all, id) => all * mostSize(id, ready, measure, plate) / LAY[id].head, 1) ** (1 / ids.length)
      * Math.max(0.1, 1 - 0.16 * bad) * (1 - 0.05 * ready.length)
      // «Где тут / копать?» лучше, чем «Где / тут копать?»
      * (1 - 0.06 * (1 - Math.min(...ready.map(t => t.length)) / Math.max(...ready.map(t => t.length))))
    if (!best || score > best.score)
      best = { score, lines: ready }
  }
  return best?.lines ?? [phrase]
}

/** Дальше картинку от слов не отодвинуть: игрушки станут мелкими. */
const FAR = 680

/** То же место, но картинка дальше от слов: название раздела бывает длиннее самой фразы. */
export function fartherRooms(shot: Shot, room: Room): Room[] {
  const steps = [60, 120, 210].map(more => Math.min(FAR, room.x0 + more))
  // На телефоне картинка под словами, а не сбоку
  return shot === 's' ? [] : steps.filter((x0, i) => x0 > (steps[i - 1] ?? room.x0)).map(x0 => ({ ...room, x0 }))
}

/** Сколько места на листе остаётся игрушкам, когда слова уже стоят; `cap` — насколько слова ужаты. */
export function roomFor(shot: Shot, id: SceneId, words: SceneWords, measure: Measure, cap = 1): Room {
  const room = ROOM[shot]
  const size = mostSize(id, words.lines, measure, !!words.plate) * cap
  if (shot === 'l') {
    // Место считаем по тому виду, ради которого лист рисуем, и переводим в точки листа
    const lay = layAt(id, LAY[id].k[1])
    const right = SPECS[id].text.x + widest(words.lines, measure) * size + SPECS[id].gap * 1.4
    return { ...room, x0: Math.min(FAR, Math.max(470, (right - lay.x) / lay.k)) }
  }
  const lay = layAt(id, LAY[id].k[0])
  const { bottom } = placeWords(id, SPECS[id], words, size, measure)
  return { ...room, top: Math.min(260, Math.max(120, (bottom - lay.y) / lay.k)) }
}

function cellAt(map: StageMap, shot: Shot, lay: Lay, x: number, y: number): number {
  const sheet = SHOTS[shot]
  const u = Math.floor(((x - lay.x) / lay.k - sheet.x) / map.cell)
  const v = Math.floor(((y - lay.y) / lay.k - sheet.y) / map.cell)
  return u >= 0 && v >= 0 && u < map.w && v < map.h ? v * map.w + u : -1
}

interface Rect { x: number, y: number, w: number, h: number }

/** Лежат ли слова на игрушках или на мебели. */
function crossed(id: SceneId, { map, shot }: Staged, lay: Lay, rects: readonly Rect[], gap: number): boolean {
  // Клетка крупная: округляем в пользу слов
  const far = gap / lay.k / map.cell + 1
  const step = Math.max(3, map.cell * lay.k)
  return rects.some((r) => {
    const [nx, ny] = [Math.ceil(r.w / step), Math.ceil(r.h / step)]
    for (let i = 0; i <= nx; i++) {
      for (let j = 0; j <= ny; j++) {
        const at = cellAt(map, shot, lay, r.x + r.w * i / nx, r.y + r.h * j / ny)
        if (at >= 0 && map.all[at]! < far)
          return true
      }
    }
    return false
  })
}

/** Где у игрушки лицо: у куклы и робота вверху, у машины ближе к середине. */
function faceOf({ x, y, w, h, up }: StagedToy, face: ToyPose['face']): [x: number, y: number, r: number] {
  const top = y - up - h
  if (face)
    return [x + (face[0] - 0.5) * w, top + face[1] * h, face[2] * Math.min(w, h)]
  const slim = w < h * 0.85
  return [x, top + h * (slim ? 0.2 : 0.4), Math.min(w, h) * (slim ? 0.32 : 0.26)]
}

/** Какую часть наклейки занимают игрушки под ней. */
function onToys({ map, shot }: Staged, lay: Lay, x: number, y: number, R: number): number {
  let [on, all] = [0, 0]
  for (let r = 0.2; r < 1.01; r += 0.2) {
    for (let a = 0; a < 6.28; a += 0.524) {
      all++
      const at = cellAt(map, shot, lay, x + Math.cos(a) * R * r, y + Math.sin(a) * R * r)
      if (at >= 0 && map.toys[at] === 0)
        on++
    }
  }
  return on / all
}

/** Места, которые наклейке назвал приём: берём то, где она меньше закроет игрушку и не тронет ни слов, ни лица. */
function stickAt(id: SceneId, staged: Staged, lay: Lay, rects: readonly Rect[], face: ToyPose['face']): { x: number, y: number } | null {
  const spec = SPECS[id]
  const R = spec.mark / 2
  const [x0, y0, x1, y1] = spec.keep
  const dear = [faceOf(staged.toys.find(t => t.n === 0 && !t.ghost)!, face), ...(staged.joke ? [staged.joke] : [])]
  let best: { x: number, y: number, score: number } | null = null
  staged.marks.forEach(([sx, sy], i) => {
    const x = Math.min(x1 - R, Math.max(x0 + R, sx * lay.k + lay.x))
    const y = Math.min(y1 - R, Math.max(y0 + R, sy * lay.k + lay.y))
    if (rects.some(r => Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h)) < R + spec.gap * 0.5))
      return
    const near = dear.reduce((sum, [fx, fy, fr]) => sum + Math.max(0, R + fr * lay.k - Math.hypot(x - fx * lay.k - lay.x, y - fy * lay.k - lay.y)) / R, 0)
    const score = -onToys(staged, lay, x, y, R) * 2.2 - near * 1.4 - i * 0.07
    if (!best || score > best.score)
      best = { x, y, score }
  })
  return best
}

/** Наклейка: у кучки сбоку, чуть заходит на игрушку, но не на слова и не на лица. */
function stick(id: SceneId, staged: Staged, lay: Lay, rects: readonly Rect[], face: ToyPose['face']): { x: number, y: number } | null {
  const spec = SPECS[id]
  const R = spec.mark / 2
  const [x0, y0, x1, y1] = spec.keep
  const shown = staged.toys.filter(t => !t.ghost)
  const faces = shown.map((t) => {
    const [x, y, r] = faceOf(t, t.n === 0 ? face : null)
    return { x: x * lay.k + lay.x, y: y * lay.k + lay.y, r: r * lay.k, main: t.n === 0 }
  })
  if (staged.joke) {
    const [x, y, r] = staged.joke
    faces.push({ x: x * lay.k + lay.x, y: y * lay.k + lay.y, r: r * lay.k, main: true })
  }
  const hero = faces.find(f => f.main)!
  const tall = Math.max(1, ...shown.map(t => t.h)) * lay.k
  const step = Math.max(3, R / 7)
  let best: { x: number, y: number, score: number } | null = null
  for (let y = y0 + R; y <= y1 - R; y += step) {
    for (let x = x0 + R; x <= x1 - R; x += step) {
      if (faces.some(f => Math.hypot(x - f.x, y - f.y) < R + f.r * (f.main ? 1 : 0.8)))
        continue
      if (rects.some(r => Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h)) < R + spec.gap * 0.8))
        continue
      const on = onToys(staged, lay, x, y, R)
      if (on > 0.42)
        continue
      const at = cellAt(staged.map, staged.shot, lay, x, y)
      const off = at < 0 ? 1e3 : staged.map.toys[at]! * staged.map.cell * lay.k
      const score = -Math.max(0, on - 0.045) * 4.5 - Math.max(0, 0.03 - on) * 4 - Math.max(0, off - R * 1.1) / R * 0.6
        - (y - hero.y) / tall * 0.4 - Math.abs(x - hero.x) / tall * 0.08 + (x > hero.x ? 0.05 : 0)
      if (!best || score > best.score)
        best = { x, y, score }
    }
  }
  return best && { x: best.x, y: best.y }
}

/** Игрушка в точках места: по ней студия понимает, за что взялись мышью. */
export interface SceneToy { n: number, x: number, y: number, w: number, h: number }

/**
 * Одно место: масштаб листа и размер букв — такие, чтобы слова не лежали на
 * игрушках, а крупным вышло и то и другое. `toy` в ответе — весь лист: сайт
 * ставит его так же, как ставил бы одну игрушку.
 */
export function arrangeStage(id: SceneId, words: SceneWords, staged: Staged, face: ToyPose['face'], measure: Measure, nudge?: Nudge, cap = 1): Scene {
  const spec = SPECS[id]
  const { k: [least, most], shot, head } = LAY[id]
  const top = mostSize(id, words.lines, measure, !!words.plate) * cap
  type Put = ReturnType<typeof placeWords>
  let best: { size: number, put: Put, lay: Lay, score: number, clear: boolean } | null = null
  for (let size = top; size > top * 0.55; size *= 0.965) {
    const put = placeWords(id, spec, words, size, measure)
    const onPill = !!put.pill && put.bottom > put.pill.y - 6
    for (let k = most; k >= least - 1e-6; k -= (most - least) / 8) {
      const lay = layAt(id, k)
      const clear = !onPill && !crossed(id, staged, lay, put.rects, spec.gap)
      const score = 0.62 * Math.log(size / head) + 0.38 * Math.log(k / most) - (clear ? 0 : 3)
      if (!best || score > best.score)
        best = { size, put, lay, score, clear }
      if (clear || onPill)
        break
    }
  }
  const { size, put, lay, clear } = best!
  const { glass } = staged
  const spot = nudge?.mark ?? stickAt(id, staged, lay, put.rects, face) ?? stick(id, staged, lay, put.rects, face)
  const sheet = SHOTS[shot]
  return {
    id,
    w: spec.w,
    h: spec.h,
    size,
    lines: put.lines,
    plate: put.plate,
    pill: put.pill,
    toy: { x: lay.x + (sheet.x + sheet.w / 2) * lay.k, y: lay.y + (sheet.y + sheet.h / 2) * lay.k, w: sheet.w * lay.k, h: sheet.h * lay.k, tilt: 0 },
    // Ближняя — первой: за неё и возьмутся мышью
    toys: staged.toys.filter(t => !t.ghost).sort((a, b) => b.near - a.near).map(t => ({ n: t.n, x: lay.x + t.x * lay.k, y: lay.y + (t.y - t.up - t.h / 2) * lay.k, w: t.w * lay.k, h: t.h * lay.k })),
    ...(glass ? { glass: { ...glass, x: lay.x + glass.x * lay.k, y: lay.y + glass.y * lay.k, r: glass.r * lay.k } } : {}),
    sticker: words.sticker && spot ? { d: spec.mark, ...words.sticker } : null,
    spot: spot ?? { x: spec.w - spec.mark * 0.6, y: spec.mark * 0.6 },
    tight: !clear,
  }
}

/**
 * Какое место главной игрушки видно в точке баннера — в долях игрушки. В стекле
 * лупы всё крупнее: на самой игрушке это место ближе к тому, что в его середине.
 * Если игрушка стоит несколько раз, берём ближнюю.
 */
export function pointOn({ toy, toys, glass }: Scene, cue: Cue, x: number, y: number): { at: { w: number, h: number }, x: number, y: number } {
  const copies = toys?.filter(t => t.n === 0) ?? [toy]
  const at = copies.reduce((a, b) => Math.hypot(x - b.x, y - b.y) < Math.hypot(x - a.x, y - a.y) ? b : a)
  const [fx, fy] = focusOf(at, cue)
  const [u, v] = glass && Math.hypot(x - glass.x, y - glass.y) < glass.r
    ? [fx + (x - glass.x) / glass.zoom / at.w, fy + (y - glass.y) / glass.zoom / at.h]
    : [(x - at.x) / at.w + 0.5, (y - at.y) / at.h + 0.5]
  const inside = (share: number) => Math.min(0.95, Math.max(0.05, share))
  return { at, x: inside(u), y: inside(v) }
}
