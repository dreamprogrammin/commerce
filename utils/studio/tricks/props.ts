import type { Area, Tools, Trick } from './kit'
import { POSTER_COLORS } from '@/utils/bannerPoster'
import { SHOTS } from '../sets'
import { blurred, chance, css, fit, flood, glow, INK, mainOf, paper, poly, rgba, shade, shadeHex, stamp, tone, white } from './kit'

/** Приёмы с вещами: посылка, воздушные шарики. */

/** Яркие цвета магазина, кроме стены: шарики, конфетти. */
export const sweets = (wall: string) => [...POSTER_COLORS.map(c => c.hex as string), white].filter(hex => hex !== wall)

// ---------- посылка ----------

const CARD = { front: '#d9a066', side: '#bd8248', dark: '#8a5a2b', flap: '#e6b57e', tape: '#f3d3a4' }

function boxOf({ x, w, h, floor }: Area) {
  const [bw, bh] = [w * 0.68, h * 0.32]
  return { x: x + w * 0.5 - bw / 2, y: floor - bh, w: bw, h: bh }
}

/** Игрушка выпрыгивает из коробки магазина. */
export const parcel: Trick = {
  place: (maps, at) => {
    const box = boxOf(at)
    const [wide, high] = [box.w * 0.9, (box.y - at.y) * 1.4]
    const toy = fit(maps[0]!, 0, box.x + box.w / 2, 0, wide, high, 8)
    // Низ спрятан в коробке: у высокой — побольше, у широкой видно почти всю
    return [{ ...toy, y: box.y + Math.min(box.h * 0.8, toy.h * 0.3), tilt: -4 }]
  },
  back: (tools) => {
    const { pen, at, wall, scale } = tools
    const { s } = at
    const box = boxOf(at)
    flood(tools, wall)
    glow(tools, box.x + box.w / 2, at.y + at.h * 0.5, at.w * 0.7, tone(wall, 1.45, 0.7), tone(wall, 1.45, 0))
    blurred(pen, 14 * s, css(shade(wall, 0.3, 0.9), 0.6), scale, () => pen.fillRect(box.x - 6 * s, box.y + box.h - 12 * s, box.w + 52 * s, 22 * s))
    // Задняя створка и нутро
    const deep = 58 * s
    paper(tools, poly([[box.x + 26 * s, box.y - deep], [box.x + box.w - 26 * s, box.y - deep], [box.x + box.w - 52 * s, box.y - deep - 62 * s], [box.x + 56 * s, box.y - deep - 66 * s]]), CARD.side, { blur: 10 * s, y: 3 * s, dark: 0.2 })
    const inside = pen.createLinearGradient(0, box.y - deep, 0, box.y + 20 * s)
    inside.addColorStop(0, CARD.dark)
    inside.addColorStop(1, '#5d3a19')
    pen.fillStyle = inside
    pen.fill(poly([[box.x, box.y + 2], [box.x + 26 * s, box.y - deep], [box.x + box.w - 26 * s, box.y - deep], [box.x + box.w, box.y + 2]]))
    confetti(tools, box)
  },
  cast: ({ pen, at, toys, images, scale }) => {
    const toy = mainOf(toys)
    const box = boxOf(at)
    const sheet = SHOTS[at.shot]
    pen.save()
    pen.beginPath()
    pen.rect(sheet.x, sheet.y, sheet.w, box.y + 4 * at.s - sheet.y)
    pen.clip()
    pen.shadowColor = css(INK, 0.3)
    pen.shadowBlur = 20 * at.s * scale
    pen.shadowOffsetX = 8 * at.s * scale
    stamp(pen, images[toy.n]!, toy)
    pen.restore()
  },
  front: (tools) => {
    const { pen, at } = tools
    const { s } = at
    const { x, y, w, h } = boxOf(at)
    const face = pen.createLinearGradient(x, y, x + w, y + h)
    face.addColorStop(0, '#e2ad74')
    face.addColorStop(1, '#cf9357')
    paper(tools, poly([[x, y], [x + w, y], [x + w - 8 * s, y + h], [x + 8 * s, y + h]]), face, { blur: 12 * s, y: 4 * s, dark: 0.25 })
    // Створки по бокам отогнуты наружу
    const wing = (side: 1 | -1) => {
      const at = side > 0 ? x + w : x
      const fold = pen.createLinearGradient(at, y, at + side * 92 * s, y)
      fold.addColorStop(0, '#c98e52')
      fold.addColorStop(1, CARD.flap)
      paper(tools, poly([[at, y], [at - side * 26 * s, y - 56 * s], [at + side * 62 * s, y - 84 * s], [at + side * 96 * s, y - 14 * s]]), fold, { blur: 12 * s, y: 6 * s, dark: 0.26 })
    }
    wing(-1)
    wing(1)
    // Скотч и знак магазина
    pen.fillStyle = rgba(CARD.tape, 0.85)
    pen.fillRect(x + w / 2 - 21 * s, y, 42 * s, h * 0.34)
    pen.fillStyle = 'rgb(92 55 22 / .86)'
    pen.textAlign = 'center'
    pen.font = `800 ${50 * s}px "Montserrat Alternates"`
    pen.fillText('Ухтышка', x + w / 2, y + h * 0.34 + (h * 0.66) / 2 + 17 * s)
    pen.textAlign = 'left'
  },
  solid: (at) => {
    const box = boxOf(at)
    return [{ x: box.x - 100 * at.s, y: box.y - 90 * at.s, w: box.w + 200 * at.s, h: box.h + 90 * at.s }]
  },
  marks: (at) => {
    const box = boxOf(at)
    return [[box.x + box.w * 1.02, at.y + 100 * at.s], [box.x + box.w * 1.06, box.y + box.h * 0.5]]
  },
}

/** Конфетти: летит вверх и в стороны из середины коробки. */
function confetti({ pen, at: { s, shot, y }, wall }: Tools, box: { x: number, y: number, w: number }) {
  const next = chance(shot === 'l' ? 14 : 15)
  const colors = sweets(wall)
  for (let i = 0; i < 46; i++) {
    const a = -Math.PI * (0.08 + next() * 0.84)
    const far = (110 + next() ** 0.7 * 330) * s
    const [px, py] = [box.x + box.w / 2 + Math.cos(a) * far * 1.25, box.y + Math.sin(a) * far]
    if (py < y - 10 * s)
      continue
    pen.save()
    pen.translate(px, py)
    pen.rotate(next() * 6)
    pen.fillStyle = colors[i % colors.length]!
    if (i % 3) {
      pen.beginPath()
      pen.roundRect(-9 * s, -4 * s, 18 * s, 8 * s, 2 * s)
      pen.fill()
    }
    else {
      pen.beginPath()
      pen.arc(0, 0, 5.5 * s, 0, 7)
      pen.fill()
    }
    pen.restore()
  }
}

// ---------- на шариках ----------

/** Шарики над игрушкой: где какой, в долях связки. */
const BUNCH = [[-0.72, 0.34, 0.92], [0.7, 0.38, 0.94], [-1.28, -0.02, 0.84], [1.3, 0.02, 0.86], [-0.4, -0.3, 1], [0.44, -0.34, 1.02], [0, 0.3, 1.1], [-0.96, -0.58, 0.82], [1, -0.56, 0.8], [0.02, -0.78, 0.9]] as const

function bunchOf({ y, h, s }: Area, toy: { x: number, y: number, h: number, up: number }) {
  const top = toy.y - toy.up - toy.h
  const r = 50 * s
  return { x: toy.x, y: Math.max(y + r * 2.5, top - h * 0.15), r, top: top + toy.h * 0.1 }
}

/** Тяжёлая игрушка улетает на связке шариков. */
export const balloons: Trick = {
  place: (maps, { x, w, h, floor }) => {
    const toy = fit(maps[0]!, 0, x + w * 0.5, floor, w * 0.74, h * 0.48, 8)
    return [{ ...toy, up: h * 0.05, tilt: -4 }]
  },
  marks: ({ x, y, w, h }) => [[x + w * 0.9, y + h * 0.62], [x + w * 0.9, y + h * 0.82], [x + w * 0.1, y + h * 0.8]],
  back: (tools) => {
    const { pen, at, wall, toys, scale } = tools
    const { s, shot } = at
    const sheet = SHOTS[shot]
    const sky = pen.createLinearGradient(0, sheet.y, 0, sheet.y + sheet.h)
    sky.addColorStop(0, shadeHex(wall, 0.94))
    sky.addColorStop(0.5, wall)
    sky.addColorStop(0.95, shadeHex(wall, 1.5))
    flood(tools, sky)
    const toy = mainOf(toys)
    blurred(pen, 14 * s, css(shade(wall, 0.4, 0.9), 0.35), scale, () => {
      pen.beginPath()
      pen.ellipse(toy.x + 14 * s, toy.y + 6 * s, toy.w * 0.36, 10 * s, 0, 0, 7)
      pen.fill()
    })
    const { x, y, r, top } = bunchOf(at, toy)
    const colors = sweets(wall)
    pen.lineWidth = 1.6 * s
    pen.strokeStyle = 'rgb(255 255 255 / .8)'
    const balls = BUNCH.map(([dx, dy, k], i) => ({ x: x + dx * r * 2, y: y + dy * r * 1.9, r: r * k, color: colors[i % colors.length]! }))
    for (const b of balls) {
      pen.beginPath()
      pen.moveTo(b.x, b.y + b.r * 1.2)
      pen.quadraticCurveTo(b.x * 0.4 + toy.x * 0.6, b.y + (top - b.y) * 0.62, toy.x, top)
      pen.stroke()
    }
    for (const b of balls)
      balloon(tools, b)
  },
  cast: tools => tools.toys.forEach(toy => stamp(tools.pen, tools.images[toy.n]!, toy)),
  solid: (at, toys) => {
    const { x, y, r } = bunchOf(at, mainOf(toys))
    return [{ x: x - r * 3.5, y: y - r * 2.5, w: r * 7, h: r * 5 }]
  },
}

function balloon({ pen, scale, at: { s } }: Tools, { x, y, r, color }: { x: number, y: number, r: number, color: string }) {
  const shape = new Path2D()
  shape.moveTo(x, y + r * 1.16)
  shape.bezierCurveTo(x - r * 0.62, y + r * 0.86, x - r, y + r * 0.34, x - r, y - r * 0.12)
  shape.bezierCurveTo(x - r, y - r * 0.72, x - r * 0.56, y - r * 1.1, x, y - r * 1.1)
  shape.bezierCurveTo(x + r * 0.56, y - r * 1.1, x + r, y - r * 0.72, x + r, y - r * 0.12)
  shape.bezierCurveTo(x + r, y + r * 0.34, x + r * 0.62, y + r * 0.86, x, y + r * 1.16)
  shape.addPath(poly([[x, y + r * 1.1], [x - r * 0.14, y + r * 1.28], [x + r * 0.14, y + r * 1.28]]))
  const body = pen.createRadialGradient(x - r * 0.34, y - r * 0.46, r * 0.05, x, y, r * 1.35)
  body.addColorStop(0, shadeHex(color, 1.5))
  body.addColorStop(0.35, color)
  body.addColorStop(1, shadeHex(color, 0.68))
  paper({ pen, scale }, shape, body, { blur: 16 * s, x: 3 * s, y: 8 * s, dark: 0.22 })
  pen.fillStyle = 'rgb(255 255 255 / .62)'
  pen.beginPath()
  pen.ellipse(x - r * 0.42, y - r * 0.52, r * 0.13, r * 0.25, 0.55, 0, 7)
  pen.fill()
}
