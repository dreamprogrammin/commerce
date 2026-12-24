import type { LibraryDrawing, LibraryThingName, LibraryThingOptions } from './libraryArt'
import { libraryDraw, libraryKit, LIBRARY_WOOD as W } from './libraryArt'

/*
 * «Склад Ухтышки» на «Умном закупе» (24.12.2026): рисунки сцены — стеллажи,
 * лента, ворота с фурой. Кисть и игрушки — из «Библиотеки» (utils/libraryArt.ts):
 * оба дома нарисованы одной рукой. Слои отдельно: полные полки видны, когда
 * товара хватает, коробки — когда заказ собран, фура — когда что-то едет.
 * Настоящие товары на стеллаже — фотографиями поверх (Warehouse.vue).
 */
type Brush = InstanceType<typeof libraryKit.Pen>
type Toy = keyof typeof libraryKit.TOY
const { Pen, toy, box, oval, poly } = libraryKit

export interface WarehouseArt {
  w: number
  h: number
  bg: LibraryDrawing
  full: LibraryDrawing
  van: LibraryDrawing
  ord: LibraryDrawing
  front: LibraryDrawing
}

const BLUE = '#2F80ED'
const G = { roof: '#8FD3AF', dark: '#6DBB92', deep: '#3F9468', light: '#C9EEDA' }
const CARD = ['#E8BE8A', '#D5A46A', '#F5D9B2', '#B98247'] as const
const TOYS: readonly Toy[] = ['cubes', 'car', 'bear', 'rings', 'top', 'drum']

const out = (p: Brush): LibraryDrawing => ({ paths: p.paths, texts: p.texts, gradients: p.gradients })
/** Вещь из «Библиотеки» — на своё место; градиенты с приставкой: сцена на странице одна */
function lib(p: Brush, name: LibraryThingName, x: number, y: number, o: LibraryThingOptions) {
  const d = libraryDraw(name, { id: 'wh-', ...o })
  p.gradients.push(...d.gradients)
  for (const q of d.paths)
    p.paths.push({ ...q, transform: `translate(${x} ${y})${q.transform ? ` ${q.transform}` : ''}` })
}
/** Картонная коробка */
function carton(p: Brush, x: number, y: number, w: number, h: number, tone = 0) {
  const [c, d, l, k] = tone ? ['#DDB07C', '#C8955B', '#EFCFA3', '#A8733A'] as const : CARD
  p.f(box(x, y, w, h, 2.5), c).f(box(x, y, w, h * 0.16, 2), l).f(box(x + w - 4, y + 2, 4, h - 3, 1.5), d, 0.7).f(box(x + w / 2 - w * 0.08, y, w * 0.16, h * 0.42, 1), '#F9E7C8').f(box(x, y + h - 2.6, w, 2.6, 1.3), k, 0.45)
}
/** Складской стеллаж: зелёные стойки, деревянные полки */
function rack(p: Brush, x: number, y: number, w: number, h: number, shelves: number[]) {
  p.f(oval(x + w / 2, y + h, w / 2 + 4, 3.4), '#8A5A22', 0.16)
  p.f(box(x + 5, y + 8, w - 10, h - 14, 3), '#EFD9B4').f(box(x + 5, y + 8, w - 10, 26, 3), '#FFF3CF', 0.7)
  for (const s of shelves) p.f(box(x + 2, y + s + 7, w - 4, 5, 1), '#8A5A22', 0.13).f(box(x, y + s, w, 7, 2), W.top).f(box(x, y + s + 5, w, 2.6, 1.2), W.edge)
  for (const px of [x - 3, x + w - 6]) {
    p.f(box(px, y, 9, h, 3), G.deep).f(box(px + 1.6, y + 4, 2, h - 8, 1), G.roof)
    for (let i = y + 14; i < y + h - 8; i += 13) p.f(oval(px + 5.6, i, 1.3), '#2B6E4B')
  }
}
function wall(p: Brush, x: number, y: number, w: number, h: number) {
  p.f(box(x, y, w, h), '#FFFBF1')
  for (let i = x + 14; i < x + w - 10; i += 34) p.f(box(i, y, 17, h), '#F8EFDC', 0.75)
  p.f(box(x, y, w, 12), '#8A5A22', 0.07)
}
const slab = (p: Brush, x: number, y: number, w: number) => p.f(box(x, y, w, 12), W.side).f(box(x, y, w, 4), W.top).f(box(x, y + 9.4, w, 2.6), W.edge)
function roof(p: Brush, w: number, y: number, h: number) {
  p.f(poly([[26, y], [w - 26, y], [w, y + h], [0, y + h]]), G.roof)
  for (let i = 1; i < w / 22; i++) {
    const t = i * 22
    const x0 = 26 + (w - 52) * t / w
    p.s(`M${x0.toFixed(1)} ${y + 4}L${t} ${y + h}`, G.dark, 2, 0.6)
  }
  p.f(box(22, y - 4, w - 44, 8, 4), G.light).f(box(0, y + h - 2, w, 10, 3), W.top).f(box(0, y + h + 5, w, 3.4, 1.6), W.edge)
}
/** Ворота: за ними двор */
function gate(p: Brush, x: number, y: number, w: number, h: number) {
  p.f(box(x - 8, y - 14, w + 16, h + 14, 5), G.deep).f(box(x - 8, y - 14, w + 16, 14, 5), G.dark)
  p.f(box(x, y, w, h), '#DDF0FB').f(oval(x + w * 0.2, y + 24, 20, 7) + oval(x + w * 0.27, y + 19, 12, 7), '#fff')
  p.f(box(x, y + h - 16, w, 16), '#B9C3D1')
  for (let i = 0; i < 3; i++) p.f(box(x, y + i * 6, w, 5), i % 2 ? '#E9EEF4' : '#F8FAFC')
}
/** Фура задом в воротах: только когда что-то едет */
function truck(p: Brush, x: number, y: number, w: number, h: number) {
  const tx = x + w * 0.11
  const tw = w * 0.78
  const ty = y + 28
  const th = h - 44
  p.f(box(tx + 10, ty + th - 4, 24, 16, 5) + box(tx + tw - 34, ty + th - 4, 24, 16, 5), '#34405C')
  p.f(box(tx, ty, tw, th, 7), BLUE).f(box(tx + 7, ty + 7, tw - 14, th - 18, 4), '#F6DDB6').f(box(tx + 7, ty + 7, tw - 14, 9, 3), '#C08F56', 0.35)
  const by = ty + th - 11
  const cw = (tw - 26) / 3
  carton(p, tx + 11, by - 30, cw, 30)
  carton(p, tx + 13 + cw, by - 38, cw, 38, 1)
  carton(p, tx + 15 + cw * 2, by - 28, cw, 28)
  toy(p, 'bear', tx + 12 + cw / 2 - 11, by - 50, 22)
  toy(p, 'top', tx + 16 + cw * 2.5 - 11, by - 50, 22)
  p.f(box(tx + 3, ty + th - 9, 14, 5, 2.5) + box(tx + tw - 17, ty + th - 9, 14, 5, 2.5), '#FF8570').f(box(tx + tw / 2 - 17, ty + th - 10, 34, 7, 2), '#fff')
}
function scales(p: Brush, x: number, y: number) {
  p.f(box(x + 25, y + 6, 6, 50, 3), G.deep).f(box(x + 12, y + 54, 32, 7, 3.5), G.dark).s(`M${x + 2} ${y + 16}L${x + 54} ${y + 8}`, G.deep, 4).f(oval(x + 28, y + 11, 5), '#FFCB45')
  p.s(`M${x + 2} ${y + 16}l-9 17h18zM${x + 54} ${y + 8}l-9 17h18z`, '#83B12B', 1.4)
  p.f(`M${x - 10} ${y + 33}h24q-2 9-12 9t-12-9z` + `M${x + 42} ${y + 25}h24q-2 9-12 9t-12-9z`, '#FFCB45')
  toy(p, 'car', x - 7, y + 17, 18)
  p.f(oval(x + 54, y + 18, 7), '#fff').s(`M${x + 59} ${y + 23}l3.6 3.6`, BLUE, 2.6).s(oval(x + 54, y + 18, 6), BLUE, 2.4, 1, '#E3EEFE')
}
function easel(p: Brush, x: number, y: number) {
  p.s(`M${x + 10} ${y + 6}l-9 58M${x + 38} ${y + 6}l9 58`, W.deep, 4).f(box(x, y, 48, 42, 3), '#fff').s(box(x, y, 48, 42, 3), W.edge, 2)
  p.f(box(x + 6, y + 7, 16, 16, 3), '#FFE3EE').f(box(x + 26, y + 8, 16, 3, 1.5) + box(x + 26, y + 14, 12, 3, 1.5) + box(x + 6, y + 28, 36, 3, 1.5) + box(x + 6, y + 34, 26, 3, 1.5), '#AEB9C9')
  toy(p, 'duck', x + 7, y + 8, 14)
  p.f(box(x - 4, y + 42, 56, 5, 2.5), W.edge)
}
function chute(p: Brush, x: number, y0: number, y1: number) {
  p.f(box(x, y0, 34, y1 - y0), '#D9EEFA', 0.92).f(box(x + 4, y0, 4, y1 - y0), '#fff', 0.8).f(box(x + 30, y0, 4, y1 - y0), '#9CC9E4', 0.7)
  p.f(box(x - 4, y1 - 10, 42, 12, 4), BLUE).f(box(x - 4, y0 + 2, 42, 9, 3), BLUE)
  const m = (y0 + y1) / 2
  p.f(box(x + 7, m - 13, 20, 26, 3), '#fff').f(box(x + 10, m - 8, 14, 9, 2), '#FF9DC2').f(box(x + 10, m + 4, 14, 2, 1) + box(x + 10, m + 8, 9, 2, 1), '#AEB9C9')
}
function belt(p: Brush, x: number, y: number, w: number, floor: number) {
  for (let i = x + 26; i < x + w - 10; i += (w - 60) / 4) p.f(box(i, y + 20, 9, floor - y - 20, 2), '#4E5C74').f(box(i - 4, floor - 5, 17, 5, 2), '#34405C')
  p.f(box(x, y, w, 26, 13), '#4E5C74').f(box(x + 3, y + 3, w - 6, 5, 2.5), '#8B98AD').f(box(x, y + 13, w, 5), '#34405C', 0.5)
  for (let i = x + 13; i < x + w - 4; i += 25) p.f(oval(i, y + 15, 6.4), '#C6D0DE').f(oval(i, y + 15, 2.4), '#4E5C74')
}
function cartons3(p: Brush, x: number, y: number, w: number, base: number) {
  const cw = (w - 28) / 3
  ;(['cubes', 'car', 'top'] as const).forEach((t, i) => {
    const cx = x + 8 + i * (cw + 6)
    toy(p, t, cx + cw / 2 - 15, base - 72, 30)
    p.f(poly([[cx, base - 48], [cx - 5, base - 58], [cx + 9, base - 58], [cx + 13, base - 48]]) + poly([[cx + cw, base - 48], [cx + cw + 4, base - 58], [cx + cw - 9, base - 58], [cx + cw - 13, base - 48]]), CARD[2])
    carton(p, cx, base - 48, cw, 48, i % 2)
  })
}
const COL = ['#F7B6A6', '#A9CDEB', '#BFE0B4', '#F3D27F', '#D4BDEB', '#A5DFD9']
function gifts(p: Brush, x: number, w: number, base: number, n: number, names: Toy[]) {
  const cw = (w - 8) / n
  for (let i = 0; i < n; i++) {
    const cx = x + 4 + i * cw
    const h = 44
    p.f(box(cx + 1, base - h, cw - 4, h, 3), COL[i % 6]!).f(box(cx + 1, base - h, cw - 4, 7, 3), '#fff', 0.45).f(box(cx + 4, base - h + 11, cw - 10, 24, 3), '#fff', 0.85)
    toy(p, names[i]!, cx + cw / 2 - 11.5, base - h + 13, 20)
  }
}
/** Всего хватает: ящики полные */
function filled(p: Brush, x: number, y: number, w: number, cols: number, bases: number[]) {
  const s = 27
  TOYS.forEach((t, i) => {
    const bx = x + (i % cols) * w / cols
    const base = y + bases[Math.floor(i / cols)]!
    for (let k = 0; k < 3; k++)
      toy(p, t, bx + 9 + k * (s + 2), base - s - 1, s)
  })
}
export function warehouseDesk(): WarehouseArt {
  const L = { w: 1054, h: 544 }
  const bg = new Pen()
  roof(bg, 1054, 10, 46)
  wall(bg, 14, 64, 1026, 198)
  wall(bg, 14, 274, 1026, 250)
  bg.f(box(4, 62, 12, 470, 3) + box(1038, 62, 12, 470, 3), W.mid).f(box(13, 62, 3, 470) + box(1038, 62, 3, 470), W.edge)
  slab(bg, 4, 262, 1046)
  bg.f(box(0, 524, 1054, 14, 4), W.side).f(box(0, 524, 1054, 4, 2), W.top)
  // верх: три стеллажа и доска поставок
  rack(bg, 30, 88, 340, 174, [84, 164])
  rack(bg, 398, 88, 216, 174, [84, 164])
  rack(bg, 642, 88, 182, 174, [164])
  gifts(bg, 404, 204, 172, 6, ['rocket', 'duck', 'boat', 'ball', 'drum', 'bear'])
  gifts(bg, 404, 204, 252, 6, ['ball', 'rings', 'rocket', 'car', 'duck', 'boat'])
  lib(bg, 'pendant', 720, 272, {})
  bg.f(box(852, 96, 172, 146, 7), W.edge).f(box(858, 102, 160, 134, 4), '#fff').f(oval(938, 97, 5), '#F0806A')
  // низ
  lib(bg, 'doorway', 24, 380, { w: 74, h: 144 })
  lib(bg, 'doorLeaf', 24, 380, { w: 74, h: 144 })
  chute(bg, 222, 274, 458)
  scales(bg, 502, 416)
  easel(bg, 694, 410)
  gate(bg, 878, 366, 146, 158)
  const van = new Pen()
  truck(van, 878, 366, 146, 158)
  const full = new Pen()
  filled(full, 38, 88, 326, 3, [84, 164])
  const ord = new Pen()
  cartons3(ord, 648, 88, 172, 252)
  const front = new Pen()
  belt(front, 206, 474, 556, 524)
  lib(front, 'counter', 108, 468, { w: 92, h: 56 })
  front.at('translate(0 44)').f(box(776, 446, 66, 34, 4), W.side).f(box(772, 440, 74, 9, 4), W.top).f(box(784, 430, 48, 10, 2), '#fff').f(box(787, 425, 44, 6, 2), '#E3EEFE').f(box(790, 433, 28, 2.4, 1.2), '#AEB9C9').f(box(770, 447, 78, 3, 1.5), W.edge)
  return { ...L, bg: out(bg), full: out(full), van: out(van), ord: out(ord), front: out(front) }
}
export function warehousePhone(): WarehouseArt {
  const L = { w: 358, h: 934 }
  const bg = new Pen()
  roof(bg, 358, 12, 40)
  const fl = [[60, 236], [248, 414], [426, 676], [688, 920]]
  for (const [a, b] of fl) wall(bg, 10, a!, 338, b! - a!)
  bg.f(box(2, 58, 10, 868, 3) + box(346, 58, 10, 868, 3), W.mid)
  for (const y of [236, 414, 676]) slab(bg, 2, y, 354)
  bg.f(box(0, 920, 358, 13, 4), W.side).f(box(0, 920, 358, 4, 2), W.top)
  rack(bg, 20, 92, 318, 144, [66, 134])
  rack(bg, 20, 298, 158, 116, [106])
  rack(bg, 196, 298, 142, 116, [106])
  gifts(bg, 26, 146, 404, 4, ['rocket', 'duck', 'boat', 'ball'])
  lib(bg, 'doorway', 20, 786, { w: 66, h: 134 })
  lib(bg, 'doorLeaf', 20, 786, { w: 66, h: 134 })
  gate(bg, 200, 790, 134, 130)
  const van = new Pen()
  truck(van, 200, 790, 134, 130)
  const full = new Pen()
  filled(full, 26, 92, 306, 3, [66, 134])
  const ord = new Pen()
  cartons3(ord, 200, 298, 134, 404)
  const front = new Pen()
  belt(front, 14, 632, 330, 676)
  lib(front, 'counter', 96, 868, { w: 84, h: 52 })
  return { ...L, bg: out(bg), full: out(full), van: out(van), ord: out(ord), front: out(front) }
}

/** Игрушка на этикетке коробки, что едет по ленте, 22 × 22 */
export function warehouseToy(name: Toy): LibraryDrawing {
  const p = new Pen()
  toy(p, name, 0, 0, 22)
  return out(p)
}
