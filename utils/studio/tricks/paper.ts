import type { Area, Tools, Trick } from './kit'
import { SHOTS } from '../sets'
import { blurred, chance, css, disc, fit, flood, glow, INK, mainOf, paper, poly, rgba, shade, shadeHex, silhouette, stamp, tone, white } from './kit'

/** Приёмы из бумаги и света: тень великана, город, рваная бумага. */

// ---------- тень великана ----------

/** Где стена встречается с полом: там стоит великан. */
const wallEnd = ({ h, floor }: Area) => floor - h * 0.11

/** Маленькая игрушка, а на стене за ней — огромная тень: своя или другой игрушки. */
export const shadow: Trick = {
  place: (maps, at) => {
    const { x, y, w, h, floor } = at
    const own = fit(maps[0]!, 0, 0, floor - h * 0.01, w * 0.44, h * 0.44, 8)
    const n = maps.length > 1 ? 1 : 0
    // Великан — во всю стену, но с головой: без неё не узнать, чья тень
    const big = fit(maps[n]!, n, 0, wallEnd(at), w * 0.94, wallEnd(at) - y, 0)
    return [{ ...big, x: Math.min(x + w - big.w / 2, x + w * 0.64), ghost: true }, { ...own, x: x + Math.max(own.w / 2, w * 0.2) }]
  },
  marks: ({ x, y, w, h, s }) => [[x + w * 0.9, y + h * 0.84], [x + w - 60 * s, y + 70 * s]],
  back: (tools) => {
    const { pen, at: { x, y, w, h, s, shot }, wall, edge: base, toys, images, scale } = tools
    flood(tools, base)
    glow(tools, x + w * 0.52, y + h * 0.4, w * 0.86, tone(wall, 1.5, 0.75), tone(wall, 1.5, 0))
    // Пол светлее стены и без резкой границы
    const sheet = SHOTS[shot]
    const edge = wallEnd(tools.at)
    const ground = pen.createLinearGradient(0, edge - 10 * s, 0, edge + 40 * s)
    ground.addColorStop(0, tone(wall, 0.72, 0))
    ground.addColorStop(0.25, tone(wall, 0.72, 0.5))
    ground.addColorStop(1, tone(wall, 0.92, 0.5))
    pen.fillStyle = ground
    pen.fillRect(sheet.x, edge - 10 * s, sheet.w, sheet.h)
    const giant = toys.find(t => t.ghost)!
    const dark = shade(wall, 0.3, 0.9)
    const shape = silhouette(images[giant.n]!, giant.w, giant.h, css(dark))
    blurred(pen, 5 * s, css(dark, 0.78), scale, () => pen.drawImage(shape, giant.x - giant.w / 2, giant.y - giant.h, giant.w, giant.h))
    // Дорожка тени по полу: от ног игрушки к ногам великана
    const own = mainOf(toys)
    const path = poly([[own.x - own.w * 0.34, own.y], [own.x + own.w * 0.4, own.y], [giant.x + giant.w * 0.36, giant.y - 4 * s], [giant.x - giant.w * 0.34, giant.y - 4 * s]])
    blurred(pen, 8 * s, css(dark, 0.5), scale, () => pen.fill(path))
  },
}

// ---------- великан в городе ----------

interface House { x: number, w: number, h: number, roof: number }

/** Ряд домов во весь лист; под словами они пониже. */
function street({ shot, s, x }: Area, seed: number, wide: [number, number], high: [number, number], low: number): House[] {
  const next = chance(seed)
  const sheet = SHOTS[shot]
  const houses: House[] = []
  for (let at = sheet.x - 20 * s; at < sheet.x + sheet.w;) {
    const w = (wide[0] + next() * (wide[1] - wide[0])) * s
    const quiet = shot === 'l' && at + w < x + 10 ? low : 1
    houses.push({ x: at, w, h: (high[0] + next() * (high[1] - high[0])) * s * quiet, roof: Math.floor(next() * 4) })
    at += w + next() * 6 * s
  }
  return houses
}

function paintStreet({ pen, scale, at: { s } }: Tools, houses: readonly House[], ground: number, wall: string, lit: string, seed: number, glassy: number) {
  const next = chance(seed)
  const row = new Path2D()
  for (const { x, w, h, roof } of houses) {
    const top = ground - h
    row.rect(x, top, w, h + 400 * s)
    if (roof === 1)
      row.addPath(poly([[x - 5 * s, top + 1], [x + w / 2, top - w * 0.42], [x + w + 5 * s, top + 1]]))
    if (roof === 2)
      row.rect(x + w * 0.56, top - 24 * s, w * 0.22, 30 * s)
    if (roof === 3) {
      row.rect(x + w * 0.16, top - 14 * s, w * 0.68, 16 * s)
      row.rect(x + w / 2 - 1.5 * s, top - 44 * s, 3 * s, 32 * s)
    }
  }
  paper({ pen, scale }, row, wall, { blur: 26 * s, y: -5 * s, dark: 0.3 })
  // Окна: горят не все
  const [ww, wh, gap] = [10 * s, 14 * s, 23 * s]
  for (const { x, w, h } of houses) {
    const across = Math.max(1, Math.floor((w - 12 * s) / gap))
    const left = x + (w - (across - 1) * gap - ww) / 2
    for (let r = 0; r * 29 * s < h - 24 * s; r++) {
      for (let c = 0; c < across; c++) {
        const on = next() < glassy
        pen.fillStyle = on ? lit : shadeHex(wall, 0.86)
        pen.beginPath()
        pen.roundRect(left + c * gap, ground - h + 15 * s + r * 29 * s, ww, wh, 2 * s)
        pen.fill()
      }
    }
  }
}

function sunOf({ x, y, w, h, s }: Area) {
  const r = Math.min(h * 0.46, w * 0.44)
  return { x: x + w * 0.58, y: y + r + 4 * s, r }
}

/** Игрушка ростом с дом посреди бумажного города. */
export const city: Trick = {
  place: (maps, { x, w, h, floor }) => [fit(maps[0]!, 0, x + w * 0.52, floor, w * 0.86, h * 0.9, 8)],
  back: (tools) => {
    const { at, wall, accent, pen, scale } = tools
    const { s, floor, shot } = at
    flood(tools, wall)
    const sun = sunOf(at)
    paper({ pen, scale }, disc(sun.x, sun.y, sun.r), accent, { blur: 40 * s, y: 0, dark: 0.12 })
    paintStreet(tools, street(at, shot === 'l' ? 7 : 8, [66, 128], [150, 330], 0.42), floor + 10 * s, shadeHex(wall, 0.8), shadeHex(wall, 1.3), 3, 0.35)
  },
  front: (tools) => {
    const { at, wall } = tools
    paintStreet(tools, street(at, at.shot === 'l' ? 21 : 29, [84, 150], [40, 104], 0.5), at.floor + 14 * at.s, shadeHex(wall, 0.58, 0.95), '#ffd978', 5, 0.55)
  },
  solid: (at) => {
    const { x, y, r } = sunOf(at)
    return [{ x: x - r * 0.9, y: y - r, w: r * 1.8, h: r * 2 }]
  },
  marks: (at) => {
    const { x, y, r } = sunOf(at)
    return [[x + r * 1.02, y - r * 0.62], [x - r * 1.02, y - r * 0.5]]
  },
}

// ---------- сквозь бумагу ----------

/** Рваный край вокруг середины: длинные волны и мелкие зазубрины. */
function rip(cx: number, cy: number, rx: number, ry: number, seed: number, rough: number): [number, number][] {
  const next = chance(seed)
  const waves = Array.from({ length: 5 }, (_, i) => [i + 2, next() * 7, 0.075 / (i * 0.6 + 1)] as const)
  return Array.from({ length: 84 }, (_, i) => {
    const a = i / 84 * Math.PI * 2
    const r = 1 + waves.reduce((sum, [n, p, k]) => sum + Math.sin(a * n + p) * k, 0) + (next() - 0.5) * rough
    // Дыра шире, чем круг: углы заполняем
    const box = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) ** 0.45
    return [cx + Math.cos(a) * rx * r * box, cy + Math.sin(a) * ry * r * box]
  })
}

const holeOf = ({ x, y, w, h }: Area) => ({ cx: x + w * 0.53, cy: y + h * 0.56, rx: w * 0.43, ry: h * 0.34 })

/** Игрушка прорывается сквозь бумагу: низ ещё внутри, верх уже снаружи. */
export const torn: Trick = {
  place: (maps, at) => {
    const { cx, cy, rx, ry } = holeOf(at)
    return [fit(maps[0]!, 0, cx, cy + ry * 1.02, rx * 2.04, at.h * 0.84, 8)]
  },
  back: (tools) => {
    const { pen, at, wall, accent, scale } = tools
    const { s } = at
    flood(tools, wall)
    const { cx, cy, rx, ry } = holeOf(at)
    const outer = rip(cx, cy, rx * 1.075, ry * 1.11, 5, 0.05)
    paper({ pen, scale }, poly(outer), '#f4f6fb', { blur: 20 * s, y: 8 * s, dark: 0.35 })
    const hole = poly(rip(cx, cy, rx, ry, 5, 0.035))
    pen.save()
    pen.clip(hole)
    pen.fillStyle = accent
    pen.fillRect(cx - rx * 2, cy - ry * 2, rx * 4, ry * 4)
    glow(tools, cx, cy + ry * 0.3, rx * 1.2, rgba(white, 0.35), rgba(white, 0))
    // Бумага толстая: сверху и слева она бросает тень внутрь
    const frame = new Path2D()
    frame.rect(cx - rx * 3, cy - ry * 3, rx * 6, ry * 6)
    frame.addPath(hole)
    pen.shadowColor = css(INK, 0.5)
    pen.shadowBlur = 34 * s * scale
    pen.shadowOffsetX = 10 * s * scale
    pen.shadowOffsetY = 16 * s * scale
    pen.fillStyle = '#f4f6fb'
    pen.fill(frame, 'evenodd')
    pen.restore()
  },
  cast: (tools) => {
    const { pen, at, toys, images, scale } = tools
    const { cx, cy, rx, ry } = holeOf(at)
    const toy = mainOf(toys)
    const sheet = SHOTS[at.shot]
    pen.save()
    // Ниже середины игрушку видно только в дыре
    const seen = poly(rip(cx, cy, rx, ry, 5, 0.035))
    seen.rect(sheet.x, sheet.y, sheet.w, cy - sheet.y)
    pen.clip(seen)
    pen.shadowColor = css(INK, 0.34)
    pen.shadowBlur = 26 * at.s * scale
    pen.shadowOffsetX = 14 * at.s * scale
    pen.shadowOffsetY = 12 * at.s * scale
    stamp(pen, images[toy.n]!, toy)
    pen.restore()
  },
  front: (tools) => {
    // Лоскуты: бумага отогнулась наружу
    const { pen, at, wall, scale } = tools
    const { s } = at
    const { cx, cy, rx, ry } = holeOf(at)
    const edge = rip(cx, cy, rx * 1.03, ry * 1.05, 5, 0.035)
    for (const [i, span, long] of [[9, 9, 46], [21, 8, 58], [33, 9, 44], [47, 7, 40], [76, 7, 48]] as const) {
      const [a, b] = [edge[i]!, edge[(i + span) % edge.length]!]
      const [mx, my] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
      const far = Math.hypot(mx - cx, my - cy) || 1
      const [dx, dy] = [(mx - cx) / far * long * s, (my - cy) / far * long * s]
      const flap = new Path2D()
      flap.moveTo(...a)
      flap.quadraticCurveTo(mx - dx * 0.25, my - dy * 0.25, ...b)
      flap.quadraticCurveTo(b[0] + dx * 0.8, b[1] + dy * 0.8, mx + dx, my + dy)
      flap.quadraticCurveTo(a[0] + dx * 0.7, a[1] + dy * 0.7, ...a)
      const fold = pen.createLinearGradient(mx, my, mx + dx, my + dy)
      fold.addColorStop(0, '#cfd6e6')
      fold.addColorStop(0.35, '#ffffff')
      fold.addColorStop(1, shadeHex(wall, 1.72))
      paper({ pen, scale }, flap, fold, { blur: 14 * s, x: 2 * s, y: 7 * s, dark: 0.34 })
    }
  },
  solid: (at) => {
    const { cx, cy, rx, ry } = holeOf(at)
    return [{ x: cx - rx * 1.2, y: cy - ry * 1.3, w: rx * 2.4, h: ry * 2.6 }]
  },
  marks: (at) => {
    const { cx, cy, rx, ry } = holeOf(at)
    return [[cx + rx * 0.94, cy - ry * 1.05], [cx - rx * 0.9, cy - ry * 1.05], [cx + rx, cy + ry * 0.9]]
  },
}
