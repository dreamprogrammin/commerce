/*
 * «Библиотека Ухтышки» (Claude Design, 23.12.2026): рисунки вещей.
 *
 * Каждая вещь — отдельный рисунок: полка, книга, труба, капсула, тележка, лифт,
 * кресло… Рисует их LibraryThing.vue по имени, на сайт можно брать по одной.
 * Контуры одного цвета склеены в один <path>, поэтому полка с сотней книг — это
 * десяток элементов, а не сотня. Размеры — в пикселях сцены 1062 px; на телефоне
 * тот же рисунок уменьшается, а мелкие буквы и цифры убирает lite.
 */

export interface LibraryPath {
  d: string
  fill: string
  stroke?: string
  width?: number
  opacity?: number
  transform?: string
}
export interface LibraryText {
  value: string
  size: number
  weight: number
  fill: string
  transform: string
}
export interface LibraryGradient {
  id: string
  /** Сверху вниз: место 0…1, цвет, непрозрачность */
  stops: [number, string, number][]
}
export interface LibraryDrawing {
  paths: LibraryPath[]
  texts: LibraryText[]
  gradients: LibraryGradient[]
}

/** Что лежит на тележке */
export type LibraryLoad = 'empty' | 'few' | 'papers' | 'list' | 'cards' | 'stack' | 'book'

export interface LibraryThingOptions {
  w?: number
  h?: number
  /** Насколько полка полна, 0…1 */
  fill?: number
  /** Сколько вещей ровно: книги, правила, листы */
  n?: number
  /** Без мелких букв и цифр: на телефоне они стали бы меньше 12 px */
  lite?: boolean
  /** Во сколько раз крупнее цифры и даты: сцена чуть уменьшена, а текст держит 12 px */
  up?: number
  /** Уникальная приставка для градиентов */
  id?: string
  load?: LibraryLoad
  /** Цвета: основной, тёмный, светлый */
  tone?: readonly [string, string, string]
  /** Труба: 1 — вправо, −1 — влево */
  dir?: 1 | -1
  part?: 'glass' | 'shine'
  /** Лампа свежести: 1 — сегодня, 0 — неделя */
  level?: number
  time?: 'morning' | 'day' | 'evening' | 'night'
  hour?: number
  minute?: number
  house?: LibraryHouse
  /** Даты на закладках; книге без даты — короткая закладка */
  dates?: readonly string[]
  /** Числа на корешках папок; нет числа — просто полоска */
  numbers?: readonly string[]
}

/** Дом в разрезе */
export interface LibraryHouse {
  /** Этажи сверху вниз: потолок и пол */
  floors: readonly (readonly [number, number])[]
  /** Наружные стены */
  wall: readonly [number, number]
  /** Комнаты: левый и правый край */
  room: readonly [number, number]
  /** Стеклянная шахта лифта */
  shaft: readonly [number, number]
  /** Крыша: конёк, карниз */
  roof: readonly [number, number]
  /** Низ цоколя */
  base: number
  /** Панель на стене зала */
  panel: number
  /** Высота проёма в лифт */
  doorway: number
}

// ---------- палитра ----------

/** Дерево — как у круглого стола на «Совете» */
export const LIBRARY_WOOD = { hi: '#FFF6E6', top: '#FCEBD0', mid: '#F6DDB6', side: '#EBC692', edge: '#DDB079', deep: '#C08F56', in: '#E9CB9C' }
const W = LIBRARY_WOOD
const INK = '#1C2740'
const BRASS = '#F0B73A'
const BRASS_DARK = '#D0902A'
const PAPER = '#FFFDF6'
/** Холсты в мастерской: восемь цветов баннеров, чуть мягче */
const CANVAS = ['#F2765C', '#EE6FA0', '#8C78F2', '#5E8EF2', '#4FB0C9', '#4DB5A3', '#FFD84A', '#F7A9CC']
const SHADE = '#8A5A22'

// ---------- контуры ----------

const r2 = (v: number) => +v.toFixed(2)
function box(x: number, y: number, w: number, h: number, r = 0): string {
  const q = Math.min(r, w / 2, h / 2)
  return q
    ? `M${r2(x + q)} ${r2(y)}h${r2(w - 2 * q)}a${r2(q)} ${r2(q)} 0 0 1 ${r2(q)} ${r2(q)}v${r2(h - 2 * q)}a${r2(q)} ${r2(q)} 0 0 1 ${r2(-q)} ${r2(q)}h${r2(2 * q - w)}a${r2(q)} ${r2(q)} 0 0 1 ${r2(-q)} ${r2(-q)}v${r2(2 * q - h)}a${r2(q)} ${r2(q)} 0 0 1 ${r2(q)} ${r2(-q)}z`
    : `M${r2(x)} ${r2(y)}h${r2(w)}v${r2(h)}h${r2(-w)}z`
}
const oval = (cx: number, cy: number, rx: number, ry = rx) => `M${r2(cx - rx)} ${r2(cy)}a${r2(rx)} ${r2(ry)} 0 1 0 ${r2(2 * rx)} 0a${r2(rx)} ${r2(ry)} 0 1 0 ${r2(-2 * rx)} 0z`
const poly = (pts: number[][]) => `M${pts.map(p => `${r2(p[0]!)} ${r2(p[1]!)}`).join('L')}z`
/** Корешок: скруглён сверху, стоит на полке */
const spine = (x: number, yb: number, w: number, h: number, r = 2.4) => `M${r2(x)} ${r2(yb)}v${r2(r - h)}q0 ${-r} ${r} ${-r}h${r2(w - 2 * r)}q${r} 0 ${r} ${r}v${r2(h - r)}z`
function star(cx: number, cy: number, r: number, k = 0.46): string {
  return poly(Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + i * Math.PI / 5
    const q = i % 2 ? r * k : r
    return [cx + Math.cos(a) * q, cy + Math.sin(a) * q]
  }))
}
/** Случайность с зерном: рисунок одинаков при каждой загрузке */
function seeded(seed: number) {
  let s = seed
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

/** Перо: копит контуры, соседние одного вида склеивает */
class Pen {
  paths: LibraryPath[] = []
  texts: LibraryText[] = []
  gradients: LibraryGradient[] = []
  private m = ''

  at(transform = '') {
    this.m = transform
    return this
  }

  /** Рисовать внутри сдвига и масштаба */
  inside(transform: string, draw: () => void) {
    const before = this.m
    this.m = `${before}${before ? ' ' : ''}${transform}`
    draw()
    this.m = before
    return this
  }

  private put(p: LibraryPath) {
    const l = this.paths.at(-1)
    if (l && l.fill === p.fill && l.stroke === p.stroke && l.width === p.width && l.opacity === p.opacity && l.transform === p.transform)
      l.d += p.d
    else
      this.paths.push(p)
    return this
  }

  f(d: string, fill: string, opacity = 1) {
    return this.put({ d, fill, opacity: opacity < 1 ? opacity : undefined, transform: this.m || undefined })
  }

  s(d: string, stroke: string, width = 2, opacity = 1, fill = 'none') {
    return this.put({ d, fill, stroke, width, opacity: opacity < 1 ? opacity : undefined, transform: this.m || undefined })
  }

  text(x: number, y: number, value: string, size: number, turn = 0, weight = 800) {
    this.texts.push({ value, size, weight, fill: '#3C4860', transform: `translate(${r2(x)} ${r2(y)})${turn ? ` rotate(${turn})` : ''}` })
    return this
  }

  fade(id: string, stops: [number, string, number][]) {
    this.gradients.push({ id, stops })
    return this
  }
}
type Draw = (p: Pen, o: LibraryThingOptions) => void

// ---------- игрушки магазина, поле 24 × 24 ----------

type Toy = 'car' | 'ball' | 'duck' | 'rings' | 'rocket' | 'bear' | 'boat' | 'drum' | 'cubes' | 'top'
const TOY: Record<Toy, (p: Pen) => void> = {
  car(p) {
    p.f('M1.5 17.6v-4.3q0-2.3 2.3-2.6l2.6-.4 2.7-4.4q.8-1.3 2.3-1.3h4.3q1.4 0 2.2 1.1l3 4.4.6.1q1.9.4 1.9 2.4v5q0 1-1 1H2.5q-1 0-1-1z', '#F0806A')
    p.f('M8.4 10.3l2-3.3q.4-.6 1.1-.6h1.3v3.9zM14.3 6.4h1.4q.7 0 1.1.6l2.3 3.3h-4.8z', '#E2F3FF')
    p.f(oval(6.7, 18.3, 3) + oval(17.5, 18.3, 3), '#3A4663').f(oval(6.7, 18.3, 1.25) + oval(17.5, 18.3, 1.25), '#fff').f(box(20.6, 12.4, 2.4, 1.9, 0.9), '#FFE08A')
  },
  ball(p) {
    p.f(oval(12, 12, 9.6), '#FF8FB4').f('M2.6 10Q12 16.4 21.4 10L21.6 13.6Q12 20 2.4 13.6z', '#fff').f(oval(8.4, 6.6, 2.7, 1.6), '#fff', 0.6)
  },
  duck(p) {
    p.f(`M4.2 14.4L1.2 9.8 7.4 11.8z${oval(11.4, 16, 9, 5.7)}${oval(16, 8.2, 5)}`, '#FFD04C').f(oval(9.8, 15.6, 4.4, 2.7), '#F0AE2C')
    p.f('M20.2 7.2h2.9q.8 0 .6.8-.6 2.2-3.8 2z', '#F08A3C').f(oval(17.3, 7, 1), '#27345A')
  },
  rings(p) {
    p.f(box(2.6, 18.6, 18.8, 3.8, 1.9), '#8FA9EE').f(box(4.4, 14.5, 15.2, 3.8, 1.9), '#5CC48F').f(box(6.2, 10.4, 11.6, 3.8, 1.9), '#FFCB45').f(box(7.8, 6.3, 8.4, 3.8, 1.9), '#F0806A').f(oval(12, 3.9, 2.7), '#B692E4')
  },
  rocket(p) {
    p.f('M7.2 12.4l-4.4 5v4l4.6-2.2zM16.8 12.4l4.4 5v4l-4.6-2.2z', '#F0806A').f('M9 18.4h6l-3 5z', '#FFCB45').f('M12 1Q17.4 5.4 17.4 13v5.6H6.6V13Q6.6 5.4 12 1z', '#fff')
    p.f('M12 1Q15.2 3.6 16.6 7.6H7.4Q8.8 3.6 12 1z', '#F0806A').f(oval(12, 11.8, 2.4), '#7CC6EE')
  },
  bear(p) {
    p.f(oval(5.4, 5.8, 3.4) + oval(18.6, 5.8, 3.4) + oval(12, 12.8, 8.8), '#D9A47A').f(oval(5.4, 5.8, 1.7) + oval(18.6, 5.8, 1.7), '#F3D6BC').f(oval(12, 16.3, 4.2, 3.2), '#F3D6BC')
    p.f(oval(8.7, 11.5, 1.15) + oval(15.3, 11.5, 1.15) + oval(12, 14.9, 1.5, 1.05), '#27345A')
  },
  boat(p) {
    p.f(box(11.2, 2.6, 1.6, 13, 0.8), '#B98247').f('M13.8 3Q20.4 8 20.8 14h-7z', '#fff').f('M10.4 5.4Q4.6 9.4 4 14h6.4z', '#FFCB45')
    p.f('M1.8 15.6h20.4l-2.7 5q-.6 1.1-1.8 1.1H6.3q-1.2 0-1.8-1.1z', '#F0806A').f(box(6, 17.6, 12, 1.5, 0.7), '#fff', 0.7)
  },
  drum(p) {
    p.f('M3 8.6h18v9.6q-2 3.2-9 3.2t-9-3.2z', '#5CC48F').f('M3 11l4.5 8.4L12 12.2l4.5 7.2L21 11v2.4l-4.4 7.4-4.6-6.6-4.6 6.6L3 13.4z', '#fff', 0.85)
    p.f(oval(12, 8.4, 9, 3.2), '#FFF1D2').s('M14 7.6L20.4 2', '#C08F56', 1.6).f(oval(20.6, 1.9, 1.5), '#F0806A')
  },
  cubes(p) {
    p.f(box(0.6, 12.4, 11, 11, 2.2), '#F0806A').f(box(12.4, 12.4, 11, 11, 2.2), '#5CC48F').f(box(6.4, 0.8, 11, 11, 2.2), '#FFCB45')
    p.f(`${oval(6.1, 17.9, 2.9)}M17.9 14.8l3.3 5.8h-6.6z${star(11.9, 6.5, 3.8)}`, '#fff')
  },
  /** Юла — силуэт с логотипа магазина */
  top(p) {
    p.inside('scale(.3) translate(-2 1) rotate(-9 42 72)', () => {
      p.f(box(37.5, 4, 9, 14, 4.5), '#F0806A').f(box(33, 15.5, 18, 6, 3), '#FFCB45').f('M14 36C14 22 70 22 70 36C70 40.6 66 44.4 61 44.4H23C18 44.4 14 40.6 14 36z', '#57B6EA')
      p.s('M23 32Q28 28.6 36 28', '#fff', 3.4, 0.75).f(box(18.5, 46.5, 47, 6.6, 3.3), '#FFD34D')
      p.f('M21.6 55.2H62.4C58.6 62 50.4 64.6 45 71A3.9 3.9 0 0 1 39 71C33.6 64.6 25.4 62 21.6 55.2z', '#FF8AC2')
    })
  },
}
const toy = (p: Pen, name: Toy, x: number, y: number, size: number) => p.inside(`translate(${r2(x)} ${r2(y)}) scale(${r2(size / 24)})`, () => TOY[name](p))

/** Мишка сидит на полке со словарями, 40 × 48 */
function sittingBear(p: Pen, x: number, y: number, k: number) {
  p.inside(`translate(${r2(x)} ${r2(y)}) scale(${k})`, () => {
    p.f(oval(9.5, 43, 7, 5) + oval(30.5, 43, 7, 5), '#C98E60').f(oval(20, 34, 12.5, 12.5), '#D9A47A').f(oval(20, 36, 7.6, 8), '#F3D6BC')
    p.s('M9.4 29Q3.8 33 5 38.4M30.6 29Q36.2 33 35 38.4', '#D9A47A', 6.4).f(oval(9.5, 43.6, 3.2, 2.6) + oval(30.5, 43.6, 3.2, 2.6), '#F3D6BC')
  })
  p.inside(`translate(${r2(x + 6.4 * k)} ${r2(y - 1.6 * k)}) scale(${r2(1.14 * k)})`, () => TOY.bear(p))
  p.inside(`translate(${r2(x)} ${r2(y)}) scale(${k})`, () => {
    p.f('M20 27.4L13.4 24Q12.2 27.6 13.4 31zM20 27.4L26.6 24Q27.8 27.6 26.6 31z', '#F0806A').f(oval(20, 27.4, 2.2), '#D8604B')
  })
}

// ---------- мятая бумажка ----------

const PAPERS = [['#FFFFFF', '#E6E3DB', '#C4BEB0'], ['#FCF6E8', '#EADFC7', '#CBBB96'], ['#FFFFFF', '#E2E7EE', '#BCC5D2'], ['#FFFBF0', '#EFE4CB', '#CDBE9C']] as const
function crumple(p: Pen, x: number, y: number, r: number, seed: number) {
  const q = seeded(seed * 97 + 13)
  const [light, dark, line] = PAPERS[seed % 4]!
  const n = 11
  const a0 = q() * 6
  const at = (a: number, k: number) => [x + Math.cos(a) * r * k, y + Math.sin(a) * r * k]
  const pts = Array.from({ length: n }, (_, i) => at(a0 + i / n * Math.PI * 2, i % 2 ? 0.84 + q() * 0.1 : 0.98 + q() * 0.1))
  p.s(poly(pts), line, 1, 1, light)
  // Тёмная грань снизу и две складки
  p.f(poly([...pts.map(([px, py]) => [x + (px! - x) * 0.93, y + (py! - y) * 0.93]).filter(([px, py]) => (py! - y) + (px! - x) * 0.35 > r * 0.05), at(a0 + 2.6, 0.22), at(a0 + 4.4, 0.3)]), dark, 0.75)
  const m1 = at(a0 + q() * 2, 0.38)
  const m2 = at(a0 + 3 + q() * 2, 0.34)
  const fold = (...ps: number[][]) => `M${ps.map(([px, py]) => `${r2(px!)} ${r2(py!)}`).join('L')}`
  p.s(fold(at(a0 + 0.4, 0.8), m1, m2) + fold(m1, at(a0 + 1.9, 0.62), at(a0 + 2.3, 0.86)) + fold(m2, at(a0 + 4.6, 0.6), at(a0 + 5.2, 0.82)), line, 0.9, 0.8)
  if (seed % 3 === 0)
    p.inside(`rotate(${Math.round(q() * 50 - 25)} ${r2(x)} ${r2(y)})`, () => p.f(box(x - r * 0.5, y - r * 0.42, r * 0.9, 1.3, 0.6) + box(x - r * 0.5, y - r * 0.02, r * 0.6, 1.3, 0.6), '#8FA0B8', 0.75))
}

// ---------- шкаф ----------

/** Корпус: ножки, стойки, задняя стенка с тёплой подсветкой, полки, цоколь */
function cabinet(p: Pen, w: number, h: number, boards: number[], id: string, inner = W.in) {
  p.fade(`${id}-lit`, [[0, '#FFF3CF', 0.9], [1, '#FFF3CF', 0]])
  p.f(oval(w / 2, h - 0.6, w / 2 + 3, 3), SHADE, 0.16)
  p.f(box(9, h - 6, 9, 6, 2) + box(w - 18, h - 6, 9, 6, 2), W.deep)
  p.f(box(0, 5, w, h - 9, 5), W.side).f(box(1.6, 16, 2, h - 32, 1), W.hi, 0.8).f(box(w - 3, 16, 1.8, h - 32, 0.9), W.deep, 0.35)
  p.f(box(6.5, 14, w - 13, h - 26, 2.5), inner).f(box(6.5, 14, w - 13, 52), `url(#${id}-lit)`).f(box(6.5, 14, w - 13, 4.6, 2), '#A8763B', 0.2)
  for (const y of boards)
    p.f(box(6.5, y + 5, w - 13, 5, 1), '#A8763B', 0.14).f(box(6.5, y, w - 13, 5, 1), W.top).f(box(6.5, y + 3.8, w - 13, 1.8, 0.8), W.edge)
  p.f(box(-1.5, h - 13, w + 3, 8, 3), W.mid).f(box(-1.5, h - 7.4, w + 3, 2.6, 1.3), W.edge)
}
/** Карниз: на него ложится табличка */
const cornice = (p: Pen, w: number) => p.f(box(-3.5, 0, w + 7, 14, 5), W.mid).f(box(-3.5, 10.6, w + 7, 3.4, 1.7), W.edge).f(box(2, 2, w - 4, 1.8, 0.9), '#fff', 0.75)
/** Две полки: низ верхней и нижней; книги ниже у шкафа пониже */
const tiers = (h: number) => ({ up: h > 144 ? 79 : 69, low: h - 13, tall: h > 144 ? 53 : 46 })

function foilBook(p: Pen, x: number, yb: number, hh: number, [c, d, l]: readonly [string, string, string], shine: string, glow = 0.5) {
  p.f(spine(x, yb, 21.2, hh, 3), c).f(box(x + 18, yb - hh + 3, 3.2, hh - 3, 1), d, 0.7).f(box(x + 1.7, yb - hh + 4, 2.2, hh - 8, 1.1), shine, glow)
  p.f(box(x, yb - hh + 6, 21.2, 2.2) + box(x, yb - 9, 21.2, 2.2), l)
}
function goldBook(p: Pen, x: number, yb: number, hh = 46) {
  foilBook(p, x, yb, hh, ['#F9CB4D', '#DE9C22', '#FFF0B4'], '#FFF6D2', 0.95)
  p.f(star(x + 10.6, yb - hh / 2 + 0.6, 7.2), '#fff').f(star(x + 10.6, yb - hh / 2 + 0.6, 4.4), '#FFE07A')
}
function exampleBook(p: Pen, x: number, yb: number, hh = 46) {
  foilBook(p, x, yb, hh, ['#5BBF84', '#36925B', '#D3F2DF'], '#fff')
  p.f(`M${r2(x + 10.6)} ${r2(yb - hh / 2 - 9)}l7 8.2h-4.1v9h-5.8v-9H${r2(x + 3.6)}z`, '#fff')
}
const SOFT = [['#8FBBD0', '#6B9AB1'], ['#E9A48F', '#CB7F69'], ['#A9C08B', '#869F67'], ['#C6A6CE', '#A483AE'], ['#EBC77E', '#CDA355'], ['#9CB6DC', '#7894BE'], ['#DDB08F', '#BE8B67']] as const
/** Обычная книга с закладкой-датой */
function datedBook(p: Pen, x: number, yb: number, i: number, bw: number, date: string | null, up = 1) {
  const hh = [46, 47, 45, 46][i % 4]!
  const [c, d] = SOFT[(i * 3 + 1) % 7]!
  const rib = date ? 15.2 : 7
  const m = x + (bw - 1) / 2
  const top = yb - hh - 2.6
  p.f(spine(x, yb, bw - 1, hh), c).f(box(x + bw - 3.8, yb - hh + 2, 2.8, hh - 2, 0.8), d, 0.55).f(box(x + 1.4, yb - hh + 3, 1.7, hh - 6, 0.85), '#fff', 0.42)
  const len = date ? 45 : 26
  const ribbon = (l: number) => `M${r2(m - rib / 2)} ${r2(top)}h${rib}v${r2(l)}l${r2(-rib / 2)} -3.4${r2(-rib / 2)} 3.4z`
  p.f(ribbon(len + 1.4), '#6E4517', 0.16).f(ribbon(len), PAPER).f(box(m - rib / 2, top, rib, 3, 1), '#F0806A')
  if (date)
    p.text(m + 4.2 * up, top + 22.6, date, r2(12 * up), -90, 700)
}

const SHELF = {
  /** 1. Запросы из Google — старинный каталог с ящичками и карточками */
  phrases(p, { w = 204, h = 154, fill = 1 }) {
    const cols = Math.max(2, Math.floor((w - 12) / 32))
    const rows = Math.round((h - 34) / 24.4)
    const n = cols * rows
    const dw = (w - 12) / cols
    const dh = (h - 34) / rows
    const at = (r: number, c: number) => [6 + c * dw + 0.9, 18 + r * dh + 0.7] as const
    const dW = dw - 1.8
    const dH = dh - 1.6
    p.f(oval(w / 2, h - 0.6, w / 2 + 3, 3), SHADE, 0.16).f(box(9, h - 7, 10, 7, 2.5) + box(w - 19, h - 7, 10, 7, 2.5), '#A8733A')
    p.f(box(0, 5, w, h - 10, 5), '#D7A363').f(box(4, 15, w - 8, h - 29, 3), '#B9824A').f(box(-1.5, h - 14, w + 3, 9, 3), '#E3B679').f(box(-1.5, h - 7.8, w + 3, 2.8, 1.4), '#B9824A')
    const front = (x: number, y: number, ww: number, hh: number, named: boolean) => {
      const m = x + ww / 2
      p.f(box(x, y, ww, hh, 2.8), '#F2CF9A').f(box(x + 1.6, y + 1.2, ww - 3.2, 1.7, 0.8), '#FFF3DC', 0.95).f(box(x + 0.4, y + hh - 2.8, ww - 0.8, 2.8, 1.4), '#DBAA6B')
      p.f(box(m - 9, y + 4.6, 18, 8.4, 1.8), '#C48B2C').f(box(m - 7.9, y + 5.7, 15.8, 6.2, 1), named ? '#FFFEFA' : '#E9C692')
      if (named)
        p.f(box(m - 5.2, y + 8, 10.4, 1.6, 0.8), '#AEB9C9')
      p.f(oval(m, y + hh - 5.2, 2.5), BRASS_DARK).f(oval(m - 0.5, y + hh - 5.8, 1.1), '#FFE9A8')
    }
    for (let i = 0; i < n; i++) {
      const [x, y] = at(Math.floor(i / cols), i % cols)
      front(x, y, dW, dH, (i * 7) % n < fill * n)
    }
    // Выдвинутые ящики: видно карточки
    const tabs = ['#F0806A', '#FFCB45', '#5CC48F', '#57B6EA', '#C493DE']
    const open = [[1, 1], [2, 4], [3, 0]].filter(([r, c]) => r! < rows && c! < cols).slice(0, fill > 0.6 ? 3 : fill > 0 ? 1 : 0)
    for (const [r, c] of open) {
      const [x, y] = at(r!, c!)
      for (let k = 0; k < 6; k++) {
        const cx = x + 1.6 + k * (dW - 10.6) / 5
        const cy = y - 11 + (k % 3) * 2
        p.s(box(cx, cy, 8.6, 20, 1.6), '#CDBB97', 0.7, 1, k % 2 ? '#F6F1E4' : '#FFFEFA').f(box(cx + 0.4, cy + 0.4, 7.8, 3.6, 1.4), tabs[(k + r! * 6 + c!) % 5]!)
      }
      p.f(box(x - 1, y + dH + 1, dW + 2, 5.4, 2.6), '#6E4517', 0.26)
      front(x - 1.4, y + 3.4, dW + 2.8, dH, true)
    }
    p.f(box(-3.5, 0, w + 7, 14, 5), '#E6BB80').f(box(-3.5, 10.6, w + 7, 3.4, 1.7), '#B9824A').f(box(2, 2, w - 4, 1.8, 0.9), '#FFF1D6', 0.9)
  },

  /** 2. Товары в «Покупках» — коробки с игрушками */
  shopping(p, { w = 204, h = 154, fill = 1, id = 'shopping' }) {
    const { up, low } = tiers(h)
    const k = h > 144 ? 1 : 0.9
    cabinet(p, w, h, [up], id)
    const C = { coral: ['#F6B3A3', '#DD8A77', '#FFF1ED'], mint: ['#AFE0C6', '#7FC3A0', '#F0FBF5'], sun: ['#FBDC93', '#E3B453', '#FFFAEC'], lilac: ['#D3C1EE', '#AE95D6', '#F8F4FE'], sky: ['#B5DBF1', '#83B9D8', '#F1F9FE'], rose: ['#F9C2D5', '#E08FAC', '#FFF3F7'] } as const
    const carton = (x: number, yb: number, ww: number, hh: number, c: keyof typeof C, t: Toy) => {
      const [m, d, l] = C[c]
      const s = Math.min(ww - 12, hh - 22)
      p.f(box(x, yb - hh, ww, hh, 3), m).f(box(x + ww - 3.4, yb - hh + 3, 3.4, hh - 3, 1.6), d, 0.5).f(box(x + 4, yb - hh + 9, ww - 8, hh - 19, 4), l)
      toy(p, t, x + ww / 2 - s / 2, yb - hh + 9 + (hh - 19 - s) / 2, s)
      p.f(`M${r2(x + 6)} ${r2(yb - hh + 21)}L${r2(x + 14)} ${r2(yb - hh + 11)}h4L${r2(x + 6)} ${r2(yb - hh + 26)}z`, '#fff', 0.55)
      p.f(box(x - 0.6, yb - hh - 0.6, ww + 1.2, 6.6, 2.6), d).f(box(x + ww / 2 - 8, yb - 7.4, 16, 4.2, 2.1), '#fff', 0.92)
    }
    type Carton = [number, number, keyof typeof C, Toy]
    const fits = (list: Carton[]) => {
      let x = 9
      return list.flatMap(([ww, hh, c, t]) => {
        const at = x
        x += ww + 0.9
        return at + ww > w - 6.9 ? [] : [[at, ww, hh, c, t] as const]
      })
    }
    const top = fits([[36, 50, 'coral', 'top'], [38, 46, 'sky', 'bear'], [34, 50, 'sun', 'boat'], [38, 44, 'mint', 'cubes'], [38, 50, 'lilac', 'drum']])
    const bottom = fits([[40, 44, 'mint', 'car'], [34, 50, 'lilac', 'rings'], [36, 44, 'sky', 'duck'], [34, 50, 'sun', 'rocket'], [38, 46, 'rose', 'ball']])
    const n = Math.round(fill * (top.length + bottom.length))
    for (const [x, ww, hh, c, t] of bottom.slice(0, n)) carton(x, low, ww, hh * k, c, t)
    for (const [x, ww, hh, c, t] of top.slice(0, Math.max(0, n - bottom.length))) carton(x, up, ww, hh * k, c, t)
    cornice(p, w)
  },

  /** 3. Цифры спроса — папки с числами на корешках */
  demand(p, { w = 204, h = 154, fill = 0.7, lite, up: big = 1, numbers = [], id = 'demand' }) {
    const { up, low, tall } = tiers(h)
    const bw = 17.2
    const per = Math.floor((w - 14) / bw)
    const n = Math.round(fill * per * 2)
    cabinet(p, w, h, [up], id)
    const C = [['#9CC7E4', '#74A5C8'], ['#A9D9C0', '#7DB89A'], ['#F7D58C', '#DDB35A'], ['#F4B9A8', '#D98F7B'], ['#CDBBEA', '#A892CF']] as const
    for (let i = 0; i < n; i++) {
      const [c, d] = C[Math.floor(i / 2.3) % 5]!
      const x = 7.6 + (i % per) * bw
      const yb = i < per ? up : low
      const m = x + (bw - 0.8) / 2
      p.f(spine(x, yb, bw - 0.8, tall), c).f(box(x + bw - 3.6, yb - tall + 2, 2.8, tall - 2, 0.8), d, 0.6).f(box(x + 2.2, yb - tall + 4.4, bw - 5.2, tall - 18, 2), PAPER)
      p.f(oval(m, yb - 6.8, 3.1), '#fff', 0.9).f(oval(m, yb - 6.8, 1.6), d)
      if (lite || !numbers[i])
        p.f(box(m - 1.4, yb - tall + 9, 2.8, (tall - 28) * (1 - i / (per * 2.4)), 1.4), '#8794A8')
      else
        p.text(m + 4.2 * big, yb - tall + 22, numbers[i]!, r2(12 * big), -90)
    }
    if (n < per * 2 - 3)
      toy(p, 'top', w - 62, low - 46.5, 49)
    cornice(p, w)
  },

  /** 4. Как ищут покупатели — толстые словари */
  words(p, { w = 208, h = 154, fill = 1, lite, id = 'words' }) {
    const { up, low, tall } = tiers(h)
    const top = Math.floor((w - 58) / 25)
    const bottom = Math.floor((w - 14) / 27.6)
    const n = Math.round(fill * (top + bottom))
    cabinet(p, w, h, [up], id)
    const letters = 'АБВГДЕЖЗИКЛМН'
    const C = [['#5FB0AA', '#438D88'], ['#E58A75', '#C4664F'], ['#A584D2', '#8362B3'], ['#E3AC47', '#BF8828'], ['#86B476', '#669357'], ['#E088A8', '#BE6484'], ['#6F9FD0', '#4F7FB2']] as const
    for (let i = 0; i < n; i++) {
      const [c, d] = C[i % 7]!
      const lo = i >= top
      const x = lo ? 8 + (i - top) * 27.6 : 8 + i * 25
      const yb = lo ? low : up
      const ww = lo ? 26.8 : 24.2
      const hh = tall - (i % 3) * 2
      const m = x + ww / 2
      p.f(spine(x, yb, ww, hh, 3.6), c).f(box(x + ww - 3.4, yb - hh + 3, 3.4, hh - 3, 1), d, 0.6).f(box(x + 1.8, yb - hh + 4, 2, hh - 8, 1), '#fff', 0.4)
      p.f(box(x, yb - hh + 6.4, ww, 2.2) + box(x, yb - 10, ww, 2.2), '#FFE7B0').f(box(x + 4, yb - hh / 2 - 9.8, ww - 8, 20, 5), PAPER)
      if (lite)
        p.f(box(m - 4.4, yb - hh / 2 - 3.4, 8.8, 2, 1) + box(m - 3, yb - hh / 2 + 1.6, 6, 2, 1), '#8794A8')
      else
        p.text(m, yb - hh / 2 + 4.9, letters[i] ?? '', 14)
    }
    sittingBear(p, w - 49.5, up - 47.6, 0.99)
    cornice(p, w)
  },

  /** 5. Ваши правила — раскрытая книга на подставке; строк столько, сколько правил */
  rules(p, { w = 142, n = 4 }) {
    p.at(`translate(${r2(w / 2 - 71)} 0)`)
    p.f(oval(71, 110.6, 44, 3.2), SHADE, 0.16)
    p.f('M60 66h22l5 36H55z', W.mid).f('M74 66h8l5 36H77z', W.side).f(box(39, 99, 64, 10, 4.5), W.mid).f(box(39, 105.6, 64, 3.4, 1.7), W.edge)
    p.f('M18 48H124L135 66.5Q136 71 131 71H11Q6 71 7 66.5z', W.side).f(box(4, 66, 134, 9, 4), W.mid).f(box(4, 71.6, 134, 3.4, 1.7), W.edge)
    p.f('M71 61C54 50 29 48.4 6.6 53.4V11.6C29 6 54 7.6 71 18.6C88 7.6 113 6 135.4 11.6V53.4C113 48.4 88 50 71 61z', '#E58A75').f('M71 61C54 50 29 48.4 6.6 53.4v-3C29 45.4 54 47 71 58C88 47 113 45.4 135.4 50.4v3C113 48.4 88 50 71 61z', '#C4664F')
    p.f('M71 57.6C55 46.6 31.6 44.4 10.4 49V8.6C31.6 3.8 55 5.4 71 16.4z', '#FFFEFA').f('M71 57.6C87 46.6 110.4 44.4 131.6 49V8.6C110.4 3.8 87 5.4 71 16.4z', '#FFF9EC')
    p.f('M71 16.4C67 13.6 62.6 11.4 58 9.8V50.4C62.6 52 67 54.6 71 57.6z', '#D9C49B', 0.34).f('M71 16.4C74 14.2 77.4 12.4 81 11V51.4C77.4 53 74 55.2 71 57.6z', '#D9C49B', 0.26)
    /** Строка идёт по изгибу страницы */
    const line = (x1: number, x2: number, y: number, right: boolean) => {
      const f = (x: number) => {
        const t = (right ? x - 71 : 71 - x) / 60.6
        return r2(y + 8.6 * Math.exp(-3.1 * t) - 1.8 * t)
      }
      const m = (x1 + x2) / 2
      return `M${x1} ${f(x1)}Q${r2(m)} ${f(m)} ${x2} ${f(x2)}`
    }
    for (const [i, [x, y, right, len]] of ([[17, 13, false, 31], [17, 29, false, 37], [79, 13, true, 26], [79, 29, true, 34]] as const).entries()) {
      if (i >= n)
        break
      p.f(oval(x + (right ? 3 : 2), y + (right ? 6.8 : 1.6), 2.5), '#F0806A')
      p.s(line(x + 8, x + 44, y, right), '#8794A8', 2.1).s(line(x + 8, x + len, y + 5.4, right), '#C2CAD6', 2.1)
    }
    p.f('M67 17.4H75V77L71 73.4 67 77z', '#F0806A').f('M67 17.4H69.2V75L67 77z', '#D8604B', 0.55)
    p.s('M98 69L126 63.4', '#33405C', 4.4).s('M118 65L126 63.4', BRASS, 4.4).f('M98.8 66.6L92.4 70.2 99.6 71z', BRASS_DARK)
    p.at()
  },

  /** 6. Не использовать — шкаф со стеклом, внутри мятые бумажки; замок — отдельная вещь */
  stops(p, { w = 196, h = 134, fill = 0.62, id = 'stops' }) {
    const q = seeded(11)
    const mid = w / 2
    const rows = [h - 17.5, 85, 50]
    cabinet(p, w, h, [50, 85], id, '#E3C595')
    const doors = [[12, mid - 5], [mid + 6, w - 12]] as const
    const per = Math.max(2, Math.round((mid - 17) / 16.4))
    let left = Math.round(fill * per * 8.4)
    let seed = 4
    for (const yb of rows) {
      for (const [xa, xb] of doors) {
        const step = (xb - xa - 15) / (per - 1)
        const low = Math.min(left, per)
        left -= low
        for (let i = 0; i < low; i++) {
          const r = 7.5 + q() * 1.4
          crumple(p, xa + 7.5 + i * step, yb - r + 0.6, r, seed++)
        }
        const up = Math.min(left, Math.floor(per / 2.4))
        left -= up
        for (let i = 0; i < up; i++) {
          const r = 6.8 + q() * 1.2
          crumple(p, xa + 7.5 + (i * 2 + 0.5 + q() * 0.5) * step, yb - 17.6 - r * 0.3, r, seed++)
        }
      }
    }
    // Стекло и блики, рамы, ручки
    const b = h - 13
    const wide = mid > 80
    p.f(box(6.5, 14, w - 13, h - 27, 2.5), '#D3EAF7', 0.22)
    p.f(`M22 ${b}L52 14h13L35 ${b}zM${mid + 16} ${b}L${mid + 46} 14h13L${mid + 29} ${b}z${wide ? `M42 ${b}L72 14h5L47 ${b}zM${mid + 36} ${b}L${mid + 66} 14h5L${mid + 41} ${b}z` : ''}`, '#fff', 0.34)
    for (const x of [6.5, mid + 0.6])
      p.s(box(x + 2, 16, mid - 11, h - 31, 3), W.mid, 4).s(box(x + 4.2, 18.2, mid - 15.4, h - 35.4, 2), W.deep, 0.9, 0.5)
    p.f(box(mid - 0.7, 14, 1.4, h - 27), W.deep, 0.8).f(box(mid - 8.4, 58, 4.4, 15, 2.2) + box(mid + 4, 58, 4.4, 15, 2.2), BRASS_DARK)
    cornice(p, w)
  },

  /** 7. Золотые эталоны — золотые корешки со звездой */
  gold(p, { w = 176, h = 134, n = 6, id = 'gold' }) {
    const { up, low } = tiers(h)
    const per = Math.floor((w - 15) / 22.4)
    cabinet(p, w, h, [up], id)
    for (let i = 0; i < Math.min(n, per * 2); i++)
      goldBook(p, 11 + (i % per) * 22.4, i < per ? up : low)
    if (n - per < per - 2)
      toy(p, 'cubes', w - 60, low - 41, 42)
    cornice(p, w)
  },

  /** 8. Образцы — зелёные корешки со стрелкой вверх */
  examples(p, { w = 126, h = 134, n = 2, id = 'examples' }) {
    const { up, low } = tiers(h)
    const per = Math.floor((w - 15) / 22.4)
    cabinet(p, w, h, [up], id)
    for (let i = 0; i < Math.min(n, per * 2); i++)
      exampleBook(p, 11 + (i % per) * 22.4, i < per ? up : low)
    if (n - per < per - 2)
      toy(p, 'car', w - 66, low - 47, 52)
    cornice(p, w)
  },

  /** 9. Одобренные тексты — обычные книги с закладкой-датой */
  approved(p, { w = 214, h = 134, n = 11, lite, up: big = 1, dates = [], id = 'approved' }) {
    const { up, low } = tiers(h)
    const bw = lite ? 17.4 : 26.2
    const per = Math.floor((w - 17) / bw)
    cabinet(p, w, h, [up], id)
    for (let i = 0; i < Math.min(n, per * 2); i++)
      datedBook(p, 8.4 + (i % per) * bw, i < per ? up : low, i, bw, lite ? null : dates[i] ?? null, big)
    cornice(p, w)
  },

  /** 10. Фразы для баннеров — листки на прищепках и ящик с холстами */
  banners(p, { w = 390, h = 98, n = 7 }) {
    const rope = (x: number) => 11 + 9 * (4 * x * (w - x)) / (w * w)
    p.f(oval(w / 2, h - 1, w / 2 - 4, 3), SHADE, 0.14)
    p.f(box(0, 3, 7, h - 4, 3) + box(w - 7, 3, 7, h - 4, 3), W.side).f(box(5, 6, 2, h - 9, 1) + box(w - 2, 6, 2, h - 9, 1), W.edge).f(oval(3.5, 3.5, 5) + oval(w - 3.5, 3.5, 5), BRASS)
    p.s(`M6 11Q${w / 2} 29 ${w - 6} 11`, W.deep, 1.8)
    // Холсты стоят в ящике: чем больше фраз, тем их больше
    const [l, r, top] = [w * 0.13, w * 0.87, h - 34]
    const most = Math.floor((r - l - 16) / 30)
    const step = (r - l - 16) / most
    for (let i = 0; i < Math.min(n, most); i++) {
      const x = l + 8 + i * step
      const up = [23, 15, 27, 19, 24, 14, 21, 17, 25][i % 9]!
      const lean = [-3, 2, 0, 3, -2, 1, -1, 2, 0][i % 9]!
      p.inside(`rotate(${lean} ${r2(x + 14)} ${h})`, () => p.f(box(x - 1.4, top - up - 1.4, 30.8, up + 30, 2), W.edge).f(box(x, top - up, 28, up + 28, 1.4), CANVAS[i % CANVAS.length]!).f(box(x + 4, top - up + 5, 13, 2.6, 1.3) + box(x + 4, top - up + 9.6, 9, 2.6, 1.3), '#fff', 0.92))
    }
    p.f(box(l, top, r - l, 33, 3), W.mid).f(box(l, top + 10, r - l, 1.6) + box(l, top + 21, r - l, 1.6), W.edge, 0.8).f(box(l, top, r - l, 2, 1), W.hi).f(box(l, h - 4, r - l, 3, 1.5), W.edge)
    p.f(box(l - 3, top - 3, 8, 37, 2.4) + box(r - 5, top - 3, 8, 37, 2.4), W.side).f(box(l + 3.4, top - 2, 1.6, 35, 0.8) + box(r + 1.4, top - 2, 1.6, 35, 0.8), W.edge)
    // Листки: по одному на фразу, пока есть место на верёвке
    const per = Math.floor((w - 36) / 38)
    for (let i = 0; i < Math.min(n, per); i++) {
      const x = 20 + i * (w - 36) / per
      const y = rope(x + 13)
      p.inside(`rotate(${[-3, 2, -1, 3, -2][i % 5]} ${r2(x + 13)} ${r2(y)})`, () => p.f(box(x + 0.8, y + 2.4, 26, 29, 2), SHADE, 0.16).s(box(x, y + 1, 26, 29, 2), '#D9E1ED', 0.9, 1, '#fff').f(box(x + 4, y + 11, 17, 2.6, 1.3) + box(x + 4, y + 16, 12, 2.6, 1.3) + box(x + 4, y + 21, 15, 2.6, 1.3), '#9FB0CB').f(box(x + 10, y - 5, 6, 13, 2), W.top).s(box(x + 10, y - 5, 6, 13, 2), W.edge, 0.9))
    }
  },
} satisfies Record<string, Draw>

// ---------- вещи ----------

const CORAL = ['#F3A593', '#DD8571', '#FBD3C8'] as const
const page = (p: Pen) => p.f(box(0.6, 2, 24.8, 30, 2.4), SHADE, 0.16).s(box(0.6, 0.6, 24, 30, 2.4), '#C9D1DD', 0.9, 1, '#fff')
/** Список «какие страницы важнее» — от Счётчика Писателю */
const orderList = (p: Pen) => page(p).f(box(4, 5, 17, 3.4, 1.7), '#8C74F0').f(box(4, 10.4, 13, 3.4, 1.7), '#A892F4').f(box(4, 15.8, 9.4, 3.4, 1.7), '#C4B5F8').f(box(4, 21.2, 6, 3.4, 1.7), '#DDD3FB')

const THING = {
  // ── отдельные книги, карточки, бумаги ──
  /** Книга-образец, 22 × 47 */
  exampleBook: p => exampleBook(p, 0.4, 46.6),
  goldBook: p => goldBook(p, 0.4, 46.6),
  /** Книга с закладкой-датой, 26 × 50 */
  datedBook: (p, { dates = [], up }) => datedBook(p, 0.4, 49.8, 4, 26.2, dates[0] ?? null, up),
  /** Карточка из капсулы, 16 × 13 */
  card(p, { tone = ['#57B6EA', '#3C97CB', '#CFE8F7'] }) {
    p.s(box(0.5, 0.5, 15, 12, 2), '#CDBB97', 0.8, 1, '#FFFEFA').f(box(1, 1, 14, 3.4, 1.6), tone[0]).f(box(3, 6.4, 9, 1.4, 0.7) + box(3, 9, 6, 1.4, 0.7), '#C2CAD6')
  },
  /** Мятая бумажка, 14 × 14 */
  crumple: (p, { n = 9 }) => crumple(p, 7, 7, 6.4, n),
  /** Две бумажки у метлы, 24 × 14 */
  litter(p) {
    crumple(p, 6, 7, 5.8, 13)
    crumple(p, 18.4, 8.2, 4.8, 18)
  },
  /** Готовый лист, 26 × 32 */
  sheet(p) {
    page(p)
    p.f(box(4, 5, 12, 2.4, 1.2), '#8794A8').f(box(4, 10, 17, 1.8, 0.9) + box(4, 13.8, 14, 1.8, 0.9) + box(4, 17.6, 17, 1.8, 0.9) + box(4, 21.4, 10, 1.8, 0.9), '#CCD4DF')
  },
  /** Список «какие страницы важнее», 26 × 32 */
  list: p => orderList(p),
  /** Стопка карточек и книг на столе Писателя, 36 × 17 */
  pile(p) {
    p.f(box(0, 10.6, 34, 6, 1.6), '#5BBF84').f(box(28, 10.6, 3, 6), '#D3F2DF').f(box(2, 5, 31, 5.6, 1.6), '#F9CB4D').f(box(4.6, 5, 3, 5.6), '#FFF0B4')
    p.s(box(6, 2.4, 22, 2.6, 0.8), '#CDBB97', 0.6, 1, '#FFFEFA').s(box(8, 0, 22, 2.6, 0.8), '#CDBB97', 0.6, 1, '#FFFEFA').f(box(8.4, 0.3, 5, 2, 0.8), '#57B6EA')
  },

  // ── почта ──
  /** Стеклянная труба: сверху вниз и плавно в бок шкафа; капсула — между glass и shine */
  tube(p, { w = 26, h = 133, dir = 1, part }) {
    const x = dir > 0 ? 9 : w - 9
    const r = 15
    const d = `M${x} 0V${h - 9 - r}Q${x} ${h - 9} ${x + dir * r} ${h - 9}H${dir > 0 ? w : 0}`
    if (part !== 'shine')
      p.s(d, '#9CC3DD', 17, 0.6).s(d, '#E6F4FC', 13.6, 0.85)
    if (part !== 'glass')
      p.s(`M${x - 4} 3V${h - 12 - r}`, '#fff', 2.4, 0.95).s(`M${x + 5} 3V${h - 16 - r}`, '#8FB9D6', 1.4, 0.5)
  },
  /** Капсула с карточками, 13 × 29 */
  capsule(p, { tone = CORAL }) {
    p.f(box(1, 4, 11, 24, 3), '#C9DDEB').f(box(2, 5, 9, 20, 2), '#FFFEFA').f(box(3.4, 9, 6.2, 1.5, 0.7) + box(3.4, 12.4, 6.2, 1.5, 0.7) + box(3.4, 15.8, 4.4, 1.5, 0.7), '#B9C4D3')
    p.f(box(0, 0, 13, 7.4, 3.6) + box(0, 21.6, 13, 7.4, 3.6), tone[0]).f(box(0, 5.2, 13, 2.2, 1) + box(0, 26.6, 13, 2.4, 1.2), tone[1], 0.8).f(box(2, 1.6, 4, 1.7, 0.8), '#fff', 0.7)
  },
  /** Заслонка на трубе без ключа, 30 × 16 */
  flap(p) {
    p.f(box(0, 1.6, 30, 14, 4), '#6B7890').f(box(0, 0, 30, 14, 4), '#A9B5C6').f(box(2.4, 1.8, 25.2, 2, 1), '#fff', 0.65)
    p.f(oval(5, 9, 1.7) + oval(25, 9, 1.7), '#6B7890').f(box(10, 5.4, 10, 5.4, 1.6), '#6B7890').f(oval(15, 7.6, 1.3) + box(14.4, 7.6, 1.2, 2.6, 0.5), '#E9EDF3')
  },
  /** Лампа свежести, 18 × 21 */
  bulb(p, { level = 1 }) {
    p.f(box(5, 15, 8, 5.6, 1.8), BRASS_DARK).f(box(5, 16.6, 8, 1.2, 0.6), '#FFE9A8', 0.8).f(oval(9, 8.6, 7.6), '#E6E1D3').f(oval(9, 8.6, 7.6), '#FFCE3A', level)
    p.f(oval(9, 8.6, 4.4), '#FFF6CE', 0.35 + 0.65 * level).f(oval(6.4, 5.8, 1.6), '#fff', 0.9)
  },
  /** Облако, из которого идёт труба, 54 × 22 */
  cloud(p) {
    p.f('M10 22Q0 22 0 14.4T9 7.4Q12 0 21 0T33.4 6.4Q36 4.4 40 4.8Q47 5.6 47.4 11.6Q54 12 54 17T47 22z', '#E4EFFB').s('M9 14.4Q10 10.4 14 10', '#fff', 2.4, 0.9)
  },

  // ── тележка и лифт ──
  /** Библиотечная тележка, 58 × 50; ручка справа — к роботу */
  cart(p, { load = 'empty' }) {
    p.f(oval(27, 49.2, 25, 2.4), SHADE, 0.18).s('M48 24V11Q48 5.6 53.4 5.6H56.6', '#B9824A', 3.4)
    p.f(box(4, 14, 4.4, 30, 2) + box(45.8, 14, 4.4, 30, 2), '#D39A58').f(box(5, 21, 44, 16, 1), '#E9C592', 0.7)
    if (load === 'papers') {
      for (const [x, y, r, s] of [[14, 32.4, 5.6, 7], [25, 32.8, 5.4, 5], [36.4, 32.2, 5.8, 10], [13, 11.6, 6.6, 4], [27, 11, 7, 6], [41, 11.8, 6.4, 9], [20, 3.4, 6.4, 8], [33.6, 3.2, 6.2, 11], [27, -3.6, 5.6, 14]] as const)
        crumple(p, x, y, r, s)
    }
    if (load === 'few') {
      crumple(p, 17, 12, 6.4, 4)
      crumple(p, 33, 12, 6.2, 9)
    }
    if (load === 'list')
      p.inside('rotate(-5 26 6) translate(13 -14)', () => orderList(p))
    if (load === 'cards' || load === 'stack') {
      for (const [i, c] of ['#F0806A', '#57B6EA', '#FFCB45', '#5CC48F'].entries())
        p.s(box(8 + i * 5, 2 + (i % 2) * 2, 15, 18, 2), '#CDBB97', 0.8, 1, '#FFFEFA').f(box(8.4 + i * 5, 2.4 + (i % 2) * 2, 14.2, 3.6, 1.6), c)
    }
    if (load === 'stack')
      p.inside('translate(30 -8) scale(.62)', () => goldBook(p, 0, 46)).inside('translate(39 -6) scale(.62)', () => exampleBook(p, 0, 46))
    if (load === 'book')
      p.inside('translate(18 -22) scale(.8)', () => datedBook(p, 0, 50, 4, 26.2, null))
    p.f(box(2, 14, 50, 11, 3.4), '#F0B36B').f(box(2, 21.4, 50, 3.6, 1.8), '#CF8E46').f(box(5, 16, 44, 1.7, 0.8), '#FFE8C4', 0.95)
    p.f(box(4, 36.6, 46, 6, 2.4), '#F0B36B').f(box(4, 40.4, 46, 2.4, 1.2), '#CF8E46')
    p.f(oval(13, 45, 5) + oval(41, 45, 5), '#4E5C74').f(oval(13, 45, 2) + oval(41, 45, 2), '#DCE4EE')
  },
  /** Кабина лифта: внутри встаёт робот с тележкой */
  cabin(p, { w = 102, h = 112 }) {
    p.f(box(5, 6, w - 10, h - 12, 7), '#FFF3DD').f(box(5, 6, w - 10, 14, 7), '#FFE4A6', 0.55).f(box(13, 26, w - 26, 40, 5), '#FFFBF2').f(box(12, 72, w - 24, 3.6, 1.8), BRASS).f(box(12, 74.4, w - 24, 1.4, 0.7), BRASS_DARK, 0.7)
    p.f(box(5, 10, 9, h - 18, 2) + box(w - 14, 10, 9, h - 18, 2), '#CFE8F7', 0.8).f(box(7, 14, 2, h - 30, 1) + box(w - 12, 14, 2, h - 30, 1), '#fff', 0.9)
    p.f(box(2, 6, 5, h - 10, 2.4) + box(w - 7, 6, 5, h - 10, 2.4), W.side).f(box(0, 0, w, 11, 5.4), W.mid).f(box(0, 7.4, w, 3.6, 1.8), W.edge).f(box(5, 2, w - 10, 1.8, 0.9), '#fff', 0.8).f(oval(w / 2, 11.6, 11, 3), '#FFF1B8')
    p.f(box(0, h - 9, w, 9, 3.6), W.mid).f(box(0, h - 3.6, w, 3.6, 1.8), W.edge)
  },
  /** Колесо лифта на крыше, 30 × 30 */
  wheel(p) {
    p.f(oval(15, 15, 15), '#8B98AD').f(oval(15, 15, 11.6), '#E9EDF3').s('M15 5V25M5 15H25M8 8L22 22M22 8L8 22', '#A9B5C6', 1.8).f(oval(15, 15, 4), '#8B98AD').f(oval(15, 15, 1.8), '#fff')
  },

  // ── зал ──
  /** Кресло, 90 × 97: спинка — за роботом, подлокотники и сиденье — перед ним */
  chairBack(p, { tone = CORAL }) {
    p.f(oval(45, 95, 42, 3), SHADE, 0.16)
    p.f('M11 86V32Q11 1 45 1T79 32V86z', tone[0]).f('M19.4 80V34Q19.4 9.6 45 9.6T70.6 34V80z', tone[2]).s('M18.6 24Q24 9.4 38 6', '#fff', 2.8, 0.65).s('M34 14V66M56 14V66', tone[1], 1.4, 0.38)
  },
  chairFront(p, { tone = CORAL }) {
    p.f(box(10, 88, 10, 7.6, 2.6) + box(70, 88, 10, 7.6, 2.6), W.deep)
    p.f(box(13, 68, 64, 22, 6), tone[1]).f(box(13, 66, 64, 13, 6), tone[2])
    p.f(box(0, 54, 19.6, 37, 9.4) + box(70.4, 54, 19.6, 37, 9.4), tone[0]).f(box(3.6, 57.6, 8.4, 4, 2) + box(74, 57.6, 8.4, 4, 2), '#fff', 0.55).f(box(15.6, 63, 4, 25, 2) + box(86, 63, 3.4, 24, 1.7), tone[1], 0.5)
  },
  /** Стул Главного, пока он на совете, 52 × 66 */
  stool(p) {
    p.f(box(6, 0, 40, 50, 11), '#C6D0DE').f(box(10, 4, 32, 40, 8), '#E3E9F1').s('M12 10Q14 6 19 5.4', '#fff', 2.4, 0.8).f(box(2, 46, 48, 12, 5), '#AEBBCD').f(box(6, 56, 5, 10, 2) + box(41, 56, 5, 10, 2), '#8B98AD')
  },
  /** Дверь «Умный закуп»: проём и створка отдельно, 72 × 116 */
  doorway(p, { w = 72, h = 116 }) {
    p.f(box(-3, h - 4, w + 6, 6, 2.5), W.edge)
    p.f(`M0 ${h}V14Q0 0 14 0H${w - 14}Q${w} 0 ${w} 14V${h}z`, W.side)
    p.f(`M6.5 ${h}V16Q6.5 6.5 16 6.5H${w - 16}Q${w - 6.5} 6.5 ${w - 6.5} 16V${h}z`, W.deep, 0.8).f(`M8 ${h}V16.5Q8 8 16.5 8H${w - 16.5}Q${w - 8} 8 ${w - 8} 16.5V${h}z`, '#FFEFC8').f(`M8 ${h}V${h - 22}H${w - 8}V${h}z`, '#F1D6A4')
  },
  doorLeaf(p, { w = 72, h = 116, tone }) {
    // Дверь «Студия баннеров» — такая же, но голубая
    const [face, side, ring, panel, edge, light] = tone ? [tone[0], tone[1], tone[1], tone[1], tone[1], tone[2]] : ['#A6DDC0', '#84C6A3', '#7CC09B', '#8ED0AC', '#6FB891', '#B4E4CB']
    p.f(`M8 ${h}V16.5Q8 8 16.5 8H${w - 16.5}Q${w - 8} 8 ${w - 8} 16.5V${h}z`, face).f(`M${w - 14} 8.4Q${w - 8} 9.6 ${w - 8} 16.5V${h}h-6z`, side, 0.7)
    p.f(oval(w / 2, 37, 16.4), ring).f(oval(w / 2, 36.4, 15), '#F4FBF7').f(oval(w / 2, 36.4, 12.4), '#DDF0FA').f(`M${w / 2 - 9} 42L${w / 2 + 1} 25h5L${w / 2 - 5} 45z`, '#fff', 0.85).f(box(w / 2 - 1, 24, 2, 25, 1) + box(w / 2 - 12.4, 35.4, 24.8, 2, 1), '#F4FBF7')
    p.f(box(16, 64, w - 32, h - 76, 6), panel).f(box(16, 64, w - 32, 3, 1.5), edge, 0.8).f(box(18.6, 67.4, w - 37.2, h - 82.6, 4.6), light)
    p.f(oval(w - 15.6, 62, 4), BRASS_DARK).f(oval(w - 16.2, 61.2, 3), BRASS).f(oval(w - 17, 60.4, 1.1), '#FFF6D2')
  },
  /** Мастерская под домом: почти белая стена, светлый пол */
  cellar(p, { w = 1042, h = 143, id = 'cellar' }) {
    const b = h - 17
    const [x0, x1] = [w > 500 ? 8 : 5, w - (w > 500 ? 8 : 5)]
    p.fade(`${id}-top`, [[0, SHADE, 0.15], [1, SHADE, 0]])
    p.f(oval(w / 2, h - 6, w / 2 + 3, 4.6), SHADE, 0.15).f(box(0, 0, w, h - 6, 5), W.side).f(box(1.6, 6, 2, h - 20, 1), W.hi, 0.8).f(box(w - 3.6, 6, 2, h - 20, 1), W.deep, 0.3)
    p.f(box(x0, 3, x1 - x0, b - 3, 2), '#FFFEFB').f(box(x0, b - 26, x1 - x0, 26), '#F8F1E5').f(box(x0, b - 27.5, x1 - x0, 1.6), '#EADFCB')
    p.f(box(x0, 3, x1 - x0, 13), `url(#${id}-top)`)
    p.f(box(0, b, w, h - 6 - b), W.mid).f(box(0, b, w, 1.8), W.hi).f(box(0, h - 8.6, w, 2.6, 1.3), W.edge)
  },
  /** Мольберт из мастерской: с баннером или с чистым холстом, 84 × 99 */
  studioEasel(p, { fill = 1 }) {
    p.f(oval(42, 97.4, 34, 2.8), SHADE, 0.12).s('M42 6V92', W.in, 3.6).s('M41 5L14 97M43 5L70 97', W.edge, 5.4).s('M41 5L14 97M43 5L70 97', W.top, 3.8).f(box(36, 1, 12, 6, 2.4), W.edge).f(box(37, 1.8, 10, 3.4, 1.7), W.top)
    p.f(box(3.4, 12.6, 78, 36, 1.6), W.edge, 0.7).s(box(2, 11, 78, 36, 1.6), W.edge, fill ? 0 : 0.9, 1, fill ? CANVAS[0]! : '#fff')
    if (fill)
      p.f(box(8, 20, 24, 5, 2) + box(8, 28, 17, 5, 2), '#fff').f(oval(56, 30, 9, 11), '#FFF0E8').f(oval(56, 23, 6.6), '#FFE3D6').f(oval(68, 21, 6.4), '#FFD300')
    p.f(box(-1, 46, 86, 5, 2.2), W.edge).f(box(0, 46.6, 84, 3, 1.5), W.top)
  },
  /** Стойка Главного */
  counter(p, { w = 122, h = 42 }) {
    const n = w > 90 ? 3 : 2
    const g = (w - 22) / n
    p.f(oval(w / 2, h - 0.6, w / 2, 3), SHADE, 0.16).f(box(5, 8, w - 10, h - 9, 4), W.mid)
    for (let i = 0; i < n; i++)
      p.f(box(11 + i * g + 1.5, 15, g - 3, h - 25, 4), W.side, 0.75).f(box(11 + i * g + 3, 16.6, g - 6, h - 28, 3), W.top)
    p.f(box(3, h - 6.4, w - 6, 6, 2.6), W.side).f(box(0, 0, w, 10, 4.6), W.top).f(box(0, 6.8, w, 3.6, 1.8), W.edge).f(box(5, 1.8, w - 10, 1.8, 0.9), '#fff', 0.85)
  },
  /** Настольная лампа, 32 × 38 */
  lamp(p) {
    p.f(box(7, 33, 18, 5, 2.5), BRASS_DARK).f(box(9, 33.6, 9, 1.6, 0.8), '#FFE9A8', 0.9).s('M16 34V18', BRASS, 2.8).f(oval(16, 16.4, 8.6, 3), '#FFF4C6')
    p.f('M2 16.4Q3 3 16 3T30 16.4Q30 18 28 17.6Q16 14.6 4 17.6Q2 18 2 16.4z', '#5CC48F').f('M23 4.8Q29.6 8 30 16.4Q30 18 28 17.6L23.4 16.8Q25.8 10 23 4.8z', '#3FA473', 0.7).s('M7.4 12Q9 7 13.6 6', '#fff', 2.2, 0.7).f(oval(16, 2.6, 2.2), BRASS)
  },
  /** Рычаг почты, 30 × 38: рукоять крутится вокруг точки 14 × 25 */
  leverArm(p) {
    p.s('M14 25L20.6 6.4', '#8B98AD', 3.8).f(oval(21, 5.4, 5), '#EE6A54').f(oval(19.6, 3.8, 1.6), '#fff', 0.7)
  },
  leverBox(p) {
    p.f(box(0, 20, 30, 18, 4.6), '#D7A363').f(box(0, 32.4, 30, 5.6, 2.8), '#B9824A').f(box(10.6, 19, 7, 4.4, 2), '#6E4517', 0.75).f(box(3, 21.8, 6, 1.6, 0.8), '#FFF1D6', 0.8)
    p.f(box(7.4, 25.6, 15.2, 9.4, 1.8), PAPER).s('M8.6 27L15 31.6 21.4 27', '#C48B2C', 1.3)
  },
  /** Доска «План на сегодня» */
  board(p, { w = 202, h = 144 }) {
    const b = h - 14
    p.f(`M30 ${b - 4}l-7 ${h - b + 4}h5.6l7-${h - b + 4}zM${w - 30} ${b - 4}l7 ${h - b + 4}h-5.6l-7-${h - b + 4}z`, W.deep).f(box(0, 0, w, b, 9), W.side).f(box(0, b - 5, w, 5, 2.5), W.edge)
    p.f(box(4, 1.8, w - 8, 2, 1), W.hi).f(box(6, 6, w - 12, b - 13, 5.5), '#fff').f(box(6, 6, w - 12, 4, 3), SHADE, 0.07).f(oval(w / 2, 0.6, 5.6), '#EE6A54').f(oval(w / 2 - 1.5, -1, 1.7), '#fff', 0.7)
  },
  /** Стол Писателя */
  desk(p, { w = 88, h = 32 }) {
    p.f(oval(w / 2, h - 0.6, w / 2, 2.8), SHADE, 0.16).f(box(30, 7, w - 60, 15, 2), W.side)
    for (const x of [4, w - 33])
      p.f(box(x, 6, 29, h - 7, 4), W.mid).f(box(x + 3.4, 11, 22.2, 7.4, 2.4) + box(x + 3.4, 20.6, 22.2, 7.4, 2.4), W.top).f(box(x + 11.4, 14, 6.2, 1.8, 0.9) + box(x + 11.4, 23.6, 6.2, 1.8, 0.9), W.deep)
    p.f(box(0, 0, w, 9, 4), W.top).f(box(0, 6, w, 3.4, 1.7), W.edge).f(box(4, 1.6, w - 8, 1.7, 0.8), '#fff', 0.85)
  },
  /** Чистая бумага, 26 × 12 */
  blanks(p) {
    p.f(box(0, 9, 24, 3, 1.2), '#E9E4D8').f(box(1.4, 6, 24, 3, 1.2), '#fff').f(box(0.2, 3, 24, 3, 1.2), '#F1ECE0').f(box(1.8, 0, 24, 3, 1.2), '#fff')
  },
  /** Лоток владельца: столик и листы, которые ждут одобрения */
  tray(p, { w = 80, n = 2 }) {
    p.f(oval(w / 2, 63.4, w / 2 - 4, 2.8), SHADE, 0.16).f(box(12, 41, 6, 23, 2.4) + box(w - 18, 41, 6, 23, 2.4), W.side).f(box(16, 52, w - 32, 4, 2), W.side)
    const s = Math.min(46, w - 22)
    for (let i = Math.min(n, 5) - 1; i >= 0; i--) {
      const y = 8 - i * 7
      p.inside(`rotate(${[-4, 5, -3, 6, 2][i]} ${w / 2} ${y + 14})`, () => {
        p.f(box(w / 2 - s / 2, y + 0.6, s + 0.8, 30, 2.6), SHADE, 0.16).s(box(w / 2 - s / 2, y - 1, s, 30, 2.6), '#C9D1DD', 0.9, 1, '#fff')
        p.f(box(w / 2 - s / 2 + 6, y + 4, s * 0.44, 2.4, 1.2), '#8794A8').f(box(w / 2 - s / 2 + 6, y + 9, s - 12, 2, 1) + box(w / 2 - s / 2 + 6, y + 13, s - 17, 2, 1), '#CCD4DF')
      })
    }
    p.f(box(5, 19, w - 10, 17, 5), '#F5A56B').f(box(5, 30.6, w - 10, 5.6, 2.8), '#DD8547').f(box(9, 21, w - 18, 2, 1), '#FFE0C4').f(box(w / 2 - 12, 24.2, 24, 5, 2.5), '#FFF1E4')
    p.f(box(0, 35, w, 8, 3.6), W.top).f(box(0, 40, w, 3.4, 1.7), W.edge)
  },
  /** Окно на горы: утро, день, вечер, ночь */
  window(p, { w = 96, h = 50, time = 'day', id = 'window' }) {
    const sky = { morning: ['#BFE1FB', '#FFF1D6'], day: ['#A9D8FA', '#E6F5FF'], evening: ['#8E9BD0', '#FFC9A3'], night: ['#2F3F74', '#5C6BA6'] }[time]
    const night = time === 'night'
    const sun = time === 'evening' ? 27 : 17
    const b = h - 6
    p.fade(`${id}-sky`, [[0, sky[0]!, 1], [1, sky[1]!, 1]])
    p.f(box(0, 0, w, h, 6), W.side).f(box(1.4, 1.2, w - 2.8, 1.8, 0.9), W.hi).f(box(5, 5, w - 10, h - 11, 3), `url(#${id}-sky)`)
    p.inside(`translate(5 0) scale(${r2((w - 10) / 86)} 1) translate(-5 0)`, () => {
      if (night)
        p.f(oval(70, 15, 5.4), '#FFF3C8').f(oval(20, 13, 0.9) + oval(34, 20, 0.8) + oval(50, 11, 0.9) + oval(84, 24, 0.8), '#fff')
      else
        p.f(oval(70, sun, 9.6), '#FFE59A', 0.55).f(oval(70, sun, 6), '#FFD24F')
      p.f(`M5 ${b}V34L18 23 27 30 42 14 56 28 66 21 80 31 91 24V${b}z`, night ? '#4A5A95' : '#9DB9DD')
      p.f('M42 14L33.4 23.2 38 22 41.6 25.4 45.4 21.6 50.4 22.8zM18 23L12.6 27.6 17.4 26.8 20.6 29 23.4 27.2zM66 21L60.4 25.2 65.6 24.6 69 27 73 26z', '#fff')
      p.f(`M5 ${b}V38Q24 31 48 37T91 35V${b}z`, night ? '#3C5C6B' : '#A8D49B')
    })
    p.f(box(w / 2 - 1.8, 5, 3.6, h - 11), W.mid).f(box(5, 5, w - 10, 3, 1.5), SHADE, 0.12).f(box(-3, h - 7, w + 6, 7, 3), W.mid).f(box(-3, h - 2.6, w + 6, 2.6, 1.3), W.edge)
  },
  /** Часы с временем Алматы, 42 × 42 */
  clock(p, { hour = 9, minute = 40 }) {
    const hand = (t: number, r: number) => `M21 21L${r2(21 + Math.sin(t) * r)} ${r2(21 - Math.cos(t) * r)}`
    p.f(oval(21, 22.4, 21), SHADE, 0.16).f(oval(21, 21, 21), W.edge).f(oval(21, 21, 18), '#fff').s('M8.6 15Q12.6 6.4 21 5.6', W.hi, 2, 0.9)
    p.f(Array.from({ length: 12 }, (_, i) => oval(21 + Math.sin(i * Math.PI / 6) * 14.4, 21 - Math.cos(i * Math.PI / 6) * 14.4, i % 3 ? 0.9 : 1.7)).join(''), '#8794A8')
    p.s(hand((hour % 12 + minute / 60) * Math.PI / 6, 8), INK, 3).s(hand(minute * Math.PI / 30, 12), INK, 2.2).f(oval(21, 21, 2.3), '#EE6A54')
  },
  /** Лампа под потолком с мягким светом, 32 × 28 */
  pendant(p, { id = 'pendant' }) {
    p.fade(`${id}-ray`, [[0, '#FFEAB0', 0.5], [1, '#FFEAB0', 0]])
    p.f('M5 25H27L52 112H-20z', `url(#${id}-ray)`).s('M16 0V11', '#B9824A', 1.6).f(oval(16, 25.4, 9, 2.6), '#FFF4C6').f('M3 25Q4.4 10 16 10T29 25Q16 21.4 3 25z', '#F0806A')
    p.f('M21.8 11.4Q28 15.4 29 25Q26 23.8 23.6 23.4Q24.8 16.4 21.8 11.4z', '#D8604B', 0.65).s('M8.6 20Q10.4 15 14.4 13.8', '#fff', 2, 0.7)
  },
  /** Замок шкафа «Не использовать», 22 × 32: дужка поднимается отдельно */
  lockBow: p => p.s('M5 16V8.6a6 6 0 0 1 12 0V16', '#8693A8', 3.4),
  lockBody(p) {
    p.f(box(1, 14.4, 20, 16.4, 4.4), BRASS).f(box(1, 26, 20, 4.8, 2.4), BRASS_DARK).f(box(4, 16.6, 7, 1.8, 0.9), '#FFF1C2', 0.9).f(oval(11, 21, 2.3) + box(9.9, 21, 2.2, 5.4, 1), '#7A4A00')
  },

  // ── дом ──
  /** Дом в разрезе: крыша, стены, перекрытия, стеклянная шахта */
  house(p, { house, id = 'house' }) {
    if (!house)
      return
    const { floors, wall: [xl, xr], room: [x0, x1], shaft: [s0, s1], roof: [ridge, eave], base, panel, doorway } = house
    const last = floors.length - 1
    const mid = (xl + xr) / 2
    const slope = eave - ridge - 6
    p.fade(`${id}-top`, [[0, SHADE, 0.17], [1, SHADE, 0]]).fade(`${id}-glass`, [[0, '#F6FBFE', 1], [1, '#E3F0F9', 1]])
    p.f(oval(mid, base, (xr - xl) / 2 + 5, 4.6), SHADE, 0.15)
    // Крыша
    const [rl, rr] = [xl - 9, xr + 9]
    const hip = slope * 0.81
    const top = ridge + 6
    const low = top + slope
    p.f(`M${rl} ${low}L${r2(rl + hip)} ${top}H${r2(rr - hip)}L${rr} ${low}z`, '#F4B9A4')
    let tiles = ''
    for (let r = 0; 4 + r * 11.2 < slope - 4; r++) {
      const y = top + 4 + r * 11.2
      const inset = hip - (y - top) * 0.81
      for (let x = rl + inset + 6 + (r % 2 ? 12 : 0); x < rr - inset - 26; x += 24)
        tiles += `M${r2(x)} ${r2(y)}q12 13 24 0`
    }
    p.s(tiles, '#E59F88', 1.5, 0.5).f(`M${rl} ${low}L${r2(rl + hip)} ${top}h14L${rl + 14} ${low}z`, '#FBD0C1', 0.8)
    p.f(box(rl + hip - 8, ridge, rr - rl - 2 * hip + 16, 9, 4.5), '#E9A38C').f(box(rl + hip - 4, ridge + 1.6, rr - rl - 2 * hip + 8, 2, 1), '#FCD9CD', 0.9)
    // Башенка лифта
    p.f(box(s0 + 6, ridge - 2, s1 - s0 - 12, eave - ridge + 7, 6), W.mid).f(box(s0 + 14, ridge + 8, s1 - s0 - 28, eave - ridge - 3, 4), '#EAF4FB')
    p.f(box(s0, ridge - 8, s1 - s0, 10, 5), W.side).f(box(s0, ridge - 1.4, s1 - s0, 3.4, 1.7), W.edge).f(box(s0 + 5, ridge - 6.2, s1 - s0 - 10, 1.8, 0.9), W.hi)
    // Стены и карниз
    p.f(box(xl, eave - 1, xr - xl, base - eave + 1, 6), W.side).f(box(xl - 7, eave - 6, xr - xl + 14, 9, 4.5), W.mid).f(box(xl - 7, eave - 0.4, xr - xl + 14, 3.4, 1.7), W.edge).f(box(xl - 1, eave - 4.4, xr - xl + 2, 1.8, 0.9), '#fff', 0.7)
    p.f(box(xl + 1.6, eave + 8, 2, base - eave - 14, 1), W.hi, 0.8).f(box(xr - 3.6, eave + 8, 2, base - eave - 14, 1), W.deep, 0.3)
    // Этажи: обои полосой, свет от потолка, перекрытие
    for (const [i, [a, b]] of floors.entries()) {
      p.f(box(x0, a, x1 - x0, b - a, 2), '#FFFCF6')
      let stripes = ''
      for (let x = x0 + 12; x < x1 - 8; x += 24)
        stripes += box(x, a, 11, b - a)
      p.f(stripes, '#F8EFDF', 0.5)
      if (i === last) {
        let boards = ''
        for (let x = x0 + 30; x < x1; x += 38)
          boards += box(x, panel + 6, 1.6, b - panel - 12, 0.8)
        p.f(box(x0, panel, x1 - x0, b - panel), '#F8ECD6').f(boards, '#E9D3AC', 0.8).f(box(x0, panel - 3, x1 - x0, 5, 1), W.top).f(box(x0, panel + 1, x1 - x0, 1.8), W.edge, 0.7)
      }
      p.f(box(x0, a, x1 - x0, 13), `url(#${id}-top)`).f(box(x0, b - 4.4, x1 - x0, 4.4), '#EBD2A6', 0.8)
      const e = floors[i + 1]?.[0] ?? base
      p.f(box(xl, b, xr - xl, e - b), W.mid).f(box(xl, b, xr - xl, 1.8), W.hi).f(box(xl, e - 2.6, xr - xl, 2.6, i < last ? 0 : 1.3), W.edge)
    }
    // Шахта: стекло, рельсы, блики, проёмы с этажей
    const [y0, y1] = [floors[0]![0], floors[last]![1]]
    const sw = s1 - s0
    p.f(box(s0, y0, sw, y1 - y0, 2), `url(#${id}-glass)`).f(box(s0 + 5, y0, 2, y1 - y0) + box(s1 - 7, y0, 2, y1 - y0), '#BFD3E2')
    let glare = ''
    for (const y of [y1 - 184, y1 - 40]) {
      const k = sw * 0.887
      glare += `M${s0} ${r2(y)}L${s1} ${r2(y - k)}v${r2(sw * 0.245)}L${s0} ${r2(y + sw * 0.245)}zM${s0} ${r2(y + sw * 0.34)}L${s1} ${r2(y - k + sw * 0.34)}v${r2(sw * 0.075)}L${s0} ${r2(y + sw * 0.415)}z`
    }
    p.f(glare, '#fff', 0.6)
    for (const [i, [, b]] of floors.entries()) {
      if (i < last)
        p.f(box(s0, b, sw, 2.4) + box(s0, floors[i + 1]![0] - 2.4, sw, 2.4), '#C9DBE8')
    }
    p.f(box(s0, y1, sw, base - y1), W.mid).f(box(s0, y1, sw, 1.8), W.hi).f(box(s0, base - 2.6, sw, 2.6), W.edge)
    for (const [, b] of floors)
      p.f(box(x1 - 0.5, b - doorway, s0 - x1 + 1, doorway), '#EAF4FB').f(box(x1 - 1, b - doorway - 3, s0 - x1 + 2, 4, 1.6), W.edge)
  },

  // ── загрузка ──
  /** Серый силуэт шкафа, пока страница грузится */
  ghost(p, { w = 204, h = 154 }) {
    p.f(box(0, 4, w, h - 8, 7), '#E3E8EF').f(box(8, 16, w - 16, (h - 40) / 2, 4) + box(8, 24 + (h - 40) / 2, w - 16, (h - 40) / 2, 4), '#F3F5F9').f(box(-3, 0, w + 6, 13, 5) + box(-1, h - 12, w + 2, 8, 3), '#D8DFE8')
  },
} satisfies Record<string, Draw>

const ART: Record<string, Draw> = { ...SHELF, ...THING }
export type LibraryThingName = keyof typeof SHELF | keyof typeof THING

/** Рисунок вещи: контуры, подписи и градиенты — их раскладывает LibraryThing.vue */
export function libraryDraw(name: LibraryThingName, options: LibraryThingOptions = {}): LibraryDrawing {
  const p = new Pen()
  ART[name]!(p, options)
  return { paths: p.paths, texts: p.texts, gradients: p.gradients }
}

/** Кисть, игрушки и контуры — «Складу» (utils/warehouseArt.ts). Одним именем: экспорт из utils виден всему сайту */
export const libraryKit = { Pen, TOY, toy, box, oval, poly }
