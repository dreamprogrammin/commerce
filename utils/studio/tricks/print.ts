import type { Glass } from '../scene'
import type { StagedToy } from '../stage'
import type { Area, Cue, Trick } from './kit'
import { SHOTS } from '../sets'
import { chance, css, disc, fit, flood, focusOf, glow, INK, light, mainOf, paper, pasted, poly, raised, shadeHex, tone } from './kit'

/** Приёмы печати и стекла: громкий звук, почтовая марка, лупа, чертёж. */

const FONT = '"Onest Poster"'

// ---------- громкий звук ----------

/** Игрушка «звучит»: за ней во всю стену буквы — «ВЖУХ», «ГАВ», «БИП». */
export const sound: Trick = {
  place: (maps, at, { word }) => {
    const { lines, size } = shoutOf(word, at)
    // Игрушка заходит на буквы только снизу: звук должен читаться
    const free = at.h - 12 * at.s - lines.length * size * 0.86
    return [fit(maps[0]!, 0, at.x + at.w * 0.53, at.floor - 2, at.w * 0.8, Math.min(at.h * 0.74, Math.max(at.h * 0.5, free + size * 0.24)), 8)]
  },
  back: (tools) => {
    const { pen, at, wall, accent, cue } = tools
    const { x, y, w, s } = at
    flood(tools, wall)
    const { lines, size } = shoutOf(cue.word, at)
    const deep = shadeHex(wall, 0.72)
    const next = chance(lines.join('').length * 31)
    pen.save()
    pen.translate(x + w * 0.5, y + 12 * s)
    pen.rotate(-5 * Math.PI / 180)
    pen.textAlign = 'center'
    pen.font = `800 ${size}px ${FONT}`
    const glyphs = lines.flatMap((line, n) => {
      const wide = [...line].reduce((sum, c) => sum + pen.measureText(c).width, 0)
      let left = -wide / 2 + (lines.length > 1 ? (n ? 1 : -1) * Math.max(0, w * 0.94 - wide) * 0.42 : 0)
      return [...line].map((c, i) => {
        const own = pen.measureText(c).width
        left += own
        return { c, x: left - own / 2, y: size * (0.8 + n * 0.84) + (i % 2 ? 1 : -1) * size * 0.04, turn: (next() - 0.5) * 9 }
      })
    })
    // Сначала толща букв, потом лицо: буквы как вырезаны из дерева
    for (let d = Math.round(18 * s); d >= 0; d--) {
      pen.fillStyle = d ? deep : accent
      for (const g of glyphs) {
        pen.save()
        pen.translate(g.x + d * 0.9, g.y + d)
        pen.rotate(g.turn * Math.PI / 180)
        pen.fillText(g.c, 0, 0)
        pen.restore()
      }
    }
    pen.restore()
  },
  solid: (at, _, { word }) => {
    const { lines, size } = shoutOf(word, at)
    return [{ x: at.x, y: at.y, w: at.w, h: lines.length * size * 0.86 + 20 * at.s }]
  },
  marks: ({ x, y, w, h }) => [[x + w * 0.93, y + h * 0.84], [x + w * 0.06, y + h * 0.84], [x + w * 0.95, y + h * 0.66]],
}

/** Ширина букв на глаз: раскладке холст не нужен, а ошибка в пару процентов не видна. */
const wideOf = (line: string) => [...line.toUpperCase()].reduce((sum, c) => sum + (/[ЖШЩЮМФЫ]/.test(c) ? 0.96 : /[!.,I1]/.test(c) ? 0.34 : /[ГТЗСЕ]/.test(c) ? 0.66 : 0.76), 0)

/** Звук в одну строку, а «БИП-БИП» — в две. */
function shoutOf(word: string, { w, h }: Area): { lines: string[], size: number } {
  const lines = (word.trim() || 'Ух!').split(/[\s-]+/).filter(Boolean).slice(0, 2)
  return { lines, size: Math.min(w * 0.98 / Math.max(...lines.map(wideOf)), h * (lines.length > 1 ? 0.31 : 0.62)) }
}

// ---------- почтовая марка ----------

function stampOf({ shot, x, y, w, h }: Area) {
  const high = h * (shot === 'l' ? 0.84 : 0.9)
  const wide = Math.min(w * 0.82, high * 1.16)
  return { x: x + w * 0.54, y: y + h * 0.5, w: wide, h: high, turn: 4 }
}

/** Лист с зубчиками по краю. */
function perforated(w: number, h: number, tooth: number): Path2D {
  const path = new Path2D()
  const side = (length: number) => Math.max(4, Math.round(length / tooth / 2))
  const [nx, ny] = [side(w), side(h)]
  const [sx, sy] = [w / nx, h / ny]
  path.moveTo(-w / 2, -h / 2)
  for (let i = 0; i < nx; i++)
    path.arc(-w / 2 + (i + 0.5) * sx, -h / 2, tooth * 0.52, Math.PI, 0, true)
  path.lineTo(w / 2, -h / 2)
  for (let i = 0; i < ny; i++)
    path.arc(w / 2, -h / 2 + (i + 0.5) * sy, tooth * 0.52, -Math.PI / 2, Math.PI / 2, true)
  path.lineTo(w / 2, h / 2)
  for (let i = nx - 1; i >= 0; i--)
    path.arc(-w / 2 + (i + 0.5) * sx, h / 2, tooth * 0.52, 0, Math.PI, true)
  path.lineTo(-w / 2, h / 2)
  for (let i = ny - 1; i >= 0; i--)
    path.arc(-w / 2, -h / 2 + (i + 0.5) * sy, tooth * 0.52, Math.PI / 2, -Math.PI / 2, true)
  path.closePath()
  return path
}

/** Игрушка выходит из почтовой марки: подарок уже в пути. */
export const postage: Trick = {
  place: (maps, at) => {
    const m = stampOf(at)
    const toy = fit(maps[0]!, 0, m.x, m.y + m.h * 0.45, m.w * 1.04, m.h * 0.94, 8)
    return [{ ...toy, tilt: 0 }]
  },
  back: (tools) => {
    const { pen, at, wall, accent, scale } = tools
    const { s } = at
    flood(tools, wall)
    glow(tools, at.x + at.w * 0.5, at.y + at.h * 0.5, at.w * 0.7, tone(wall, 1.3, 0.55), tone(wall, 1.3, 0))
    const m = stampOf(at)
    pen.save()
    pen.translate(m.x, m.y)
    pen.rotate(m.turn * Math.PI / 180)
    paper({ pen, scale }, perforated(m.w, m.h, 15 * s), '#fbfaf5', { blur: 30 * s, x: 6 * s, y: 12 * s, dark: 0.36 })
    const inset = 26 * s
    const inner = new Path2D()
    inner.rect(-m.w / 2 + inset, -m.h / 2 + inset, m.w - inset * 2, m.h - inset * 2)
    pen.fillStyle = accent
    pen.fill(inner)
    pen.clip(inner)
    // Рисунок марки: лучистые круги в тон
    pen.strokeStyle = light(accent) ? shadeHex(accent, 0.9) : shadeHex(accent, 0.955, 1.06)
    pen.lineWidth = 15 * s
    for (let r = 40 * s; r < m.w; r += 34 * s) {
      pen.beginPath()
      pen.arc(0, m.h * 0.2, r, 0, 7)
      pen.stroke()
    }
    pen.restore()
  },
  cast: tools => tools.toys.forEach(toy => pasted(tools, tools.images[toy.n]!, toy, { dark: 0.34, blur: 11, x: 9, y: 11 })),
  front: (tools) => {
    // Штемпель: два круга и волны, как на письме
    const { pen, at: { s }, at } = tools
    const m = stampOf(at)
    pen.save()
    pen.translate(m.x + m.w * 0.36, m.y - m.h * 0.34)
    pen.rotate(-14 * Math.PI / 180)
    pen.strokeStyle = css(INK, 0.5)
    pen.lineWidth = 3.4 * s
    for (const r of [50, 40]) {
      pen.beginPath()
      pen.arc(0, 0, r * s, 0, 7)
      pen.stroke()
    }
    for (let i = -2; i <= 2; i++) {
      pen.beginPath()
      pen.moveTo(54 * s, i * 15 * s)
      for (let q = 0; q < 4; q++)
        pen.quadraticCurveTo((66 + q * 26) * s, (i * 15 - 9 * (q % 2 ? -1 : 1)) * s, (78 + q * 26) * s, i * 15 * s)
      pen.stroke()
    }
    pen.fillStyle = css(INK, 0.5)
    pen.textAlign = 'center'
    pen.font = `800 ${17 * s}px "Montserrat Alternates"`
    pen.fillText('Ухтышка', 0, 6 * s)
    pen.restore()
    pen.textAlign = 'left'
  },
  solid: (at) => {
    const m = stampOf(at)
    return [{ x: m.x - m.w * 0.54, y: m.y - m.h * 0.53, w: m.w * 1.08, h: m.h * 1.06 }]
  },
  marks: (at) => {
    const m = stampOf(at)
    return [[m.x - m.w * 0.5, m.y - m.h * 0.34], [m.x + m.w * 0.52, m.y + m.h * 0.36], [m.x - m.w * 0.48, m.y + m.h * 0.4]]
  },
}

// ---------- под лупой ----------

/** Игрушка целиком, а лицо — под лупой: видно каждую ресницу. */
export const lens: Trick = {
  place: (maps, at, cue) => {
    const { x, w, h, floor } = at
    const toy = raised(fit(maps[0]!, 0, 0, floor - 2, w * 0.72, h * 0.74, 8), at, h * 0.2)
    const [fx] = focusOf(toy, cue)
    // Лупа — над лицом, поэтому игрушка отходит в другую сторону
    return [{ ...toy, x: x + w * 0.5 + (0.5 - fx) * toy.w * 0.55 }]
  },
  back: (tools) => {
    const { at: { x, y, w, h }, wall } = tools
    flood(tools, wall)
    glow(tools, x + w * 0.5, y + h * 0.5, w * 0.72, tone(wall, 1.34, 0.6), tone(wall, 1.34, 0))
  },
  front: (tools) => {
    const { pen, at, toys, images, accent, scale, cue } = tools
    const { s } = at
    const toy = mainOf(toys)
    const { x, y, r, zoom } = glassOf(at, toy, cue)
    const [fx, fy] = focusOf(toy, cue)
    // Ручка — вниз и от лица
    pen.save()
    pen.translate(x, y)
    pen.rotate((fx < 0.5 ? -42 : 42) * Math.PI / 180)
    const handle = new Path2D()
    handle.roundRect(-17 * s, r + 4 * s, 34 * s, r * 0.95, 17 * s)
    const wood = pen.createLinearGradient(-17 * s, 0, 17 * s, 0)
    wood.addColorStop(0, '#3a4154')
    wood.addColorStop(0.4, '#6a748c')
    wood.addColorStop(1, '#262b3a')
    paper({ pen, scale }, handle, wood, { blur: 18 * s, x: 6 * s, y: 10 * s, dark: 0.34 })
    pen.restore()
    paper({ pen, scale }, disc(x, y, r + 13 * s), '#f5f7fc', { blur: 30 * s, x: 8 * s, y: 14 * s, dark: 0.4 })
    pen.save()
    pen.clip(disc(x, y, r))
    pen.fillStyle = accent
    pen.fillRect(x - r, y - r, r * 2, r * 2)
    const [bw, bh] = [toy.w * zoom, toy.h * zoom]
    pen.drawImage(images[toy.n]!, x - fx * bw, y - fy * bh, bw, bh)
    // Стекло: блик сверху и тень по краю
    const rim = pen.createRadialGradient(x, y, r * 0.72, x, y, r)
    rim.addColorStop(0, css(INK, 0))
    rim.addColorStop(1, css(INK, 0.28))
    pen.fillStyle = rim
    pen.fillRect(x - r, y - r, r * 2, r * 2)
    pen.strokeStyle = 'rgb(255 255 255 / .55)'
    pen.lineWidth = 9 * s
    pen.lineCap = 'round'
    pen.beginPath()
    pen.arc(x, y, r * 0.83, -2.75, -1.95)
    pen.stroke()
    pen.restore()
  },
  solid: (at, toys, cue) => {
    const { x, y, r } = glassOf(at, mainOf(toys), cue)
    return [{ x: x - r - 16 * at.s, y: y - r - 16 * at.s, w: r * 2 + 32 * at.s, h: r * 2 + 32 * at.s }]
  },
  glass: (at, toys, cue) => glassOf(at, mainOf(toys), cue),
  marks: ({ x, y, w, h }, toys, cue) => focusOf(mainOf(toys), cue)[0] < 0.5
    ? [[x + w * 0.94, y + h * 0.16], [x + w * 0.05, y + h * 0.88], [x + w * 0.94, y + h * 0.86]]
    : [[x + w * 0.08, y + h * 0.16], [x + w * 0.94, y + h * 0.88], [x + w * 0.05, y + h * 0.86]],
}

function glassOf({ x, y, w, h, s }: Area, toy: StagedToy, cue: Cue): Glass {
  const r = Math.min(h * 0.33, w * 0.3)
  const [fx, fy, fr] = focusOf(toy, cue)
  const [px, py] = [toy.x + (fx - 0.5) * toy.w, toy.y - toy.h + fy * toy.h]
  return {
    r,
    x: Math.min(x + w - r - 16 * s, Math.max(x + r + 14 * s, px)),
    y: Math.max(y + r + 14 * s, py),
    // Лицо занимает в стекле две трети
    zoom: Math.min(3.2, Math.max(1.7, r * 0.66 / (fr * Math.min(toy.w, toy.h)))),
  }
}

// ---------- чертёж ----------

/** Контуры игрушки белыми линиями: край и всё, что на ней видно. */
export function outline(image: CanvasImageSource, w: number, h: number): HTMLCanvasElement {
  const k = Math.min(1, 760 / Math.max(w, h))
  const [W, H] = [Math.max(8, Math.round(w * k)), Math.max(8, Math.round(h * k))]
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const pen = canvas.getContext('2d', { willReadFrequently: true })!
  pen.imageSmoothingQuality = 'high'
  pen.drawImage(image, 0, 0, W, H)
  const pixels = pen.getImageData(0, 0, W, H)
  const { data } = pixels
  const gray = new Float32Array(W * H)
  const solid = new Float32Array(W * H)
  for (let i = 0; i < gray.length; i++) {
    const a = data[i * 4 + 3]! / 255
    solid[i] = a
    gray[i] = (data[i * 4]! * 0.299 + data[i * 4 + 1]! * 0.587 + data[i * 4 + 2]! * 0.114) * a
  }
  const at = (f: Float32Array, x: number, y: number) => f[Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))]!
  const slope = (f: Float32Array, x: number, y: number) => Math.hypot(
    at(f, x + 1, y - 1) + 2 * at(f, x + 1, y) + at(f, x + 1, y + 1) - at(f, x - 1, y - 1) - 2 * at(f, x - 1, y) - at(f, x - 1, y + 1),
    at(f, x - 1, y + 1) + 2 * at(f, x, y + 1) + at(f, x + 1, y + 1) - at(f, x - 1, y - 1) - 2 * at(f, x, y - 1) - at(f, x + 1, y - 1),
  )
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x
      const inner = solid[i]! > 0.5 ? Math.min(1, Math.max(0, (slope(gray, x, y) - 70) / 190)) : 0
      const edge = Math.min(1, slope(solid, x, y) / 2.2)
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255
      data[i * 4 + 3] = 255 * Math.max(edge, inner * 0.9)
    }
  }
  pen.putImageData(pixels, 0, 0)
  return canvas
}

/** Наполовину чертёж, наполовину настоящая: придумал — собрал. */
export const blueprint: Trick = {
  place: (maps, at) => [raised(fit(maps[0]!, 0, at.x + at.w * 0.53, at.floor - at.h * 0.09, at.w * 0.86, at.h * 0.78, 8), at, at.h * 0.1)],
  back: (tools) => {
    const { pen, at, edge } = tools
    const { s, shot } = at
    flood(tools, edge)
    const sheet = SHOTS[shot]
    for (const [step, alpha, width] of [[26, 0.13, 1], [130, 0.26, 1.6]] as const) {
      pen.strokeStyle = `rgb(255 255 255 / ${alpha})`
      pen.lineWidth = width * Math.max(s, 0.7)
      pen.beginPath()
      for (let gx = Math.ceil(sheet.x / (step * s)) * step * s; gx < sheet.x + sheet.w; gx += step * s) {
        pen.moveTo(gx, sheet.y)
        pen.lineTo(gx, sheet.y + sheet.h)
      }
      for (let gy = Math.ceil(sheet.y / (step * s)) * step * s; gy < sheet.y + sheet.h; gy += step * s) {
        pen.moveTo(sheet.x, gy)
        pen.lineTo(sheet.x + sheet.w, gy)
      }
      pen.stroke()
    }
  },
  cast: (tools) => {
    const { pen, at, toys, images, scale, cue } = tools
    const { s } = at
    const toy = mainOf(toys)
    const [left, top] = [toy.x - toy.w / 2, toy.y - toy.h]
    const lines = outline(images[0]!, toy.w * scale, toy.h * scale)
    // Половина — чертёж, половина — игрушка; граница наискось
    const [cut, lean] = [toy.x - toy.w * 0.03, toy.h * 0.17]
    const right = poly([[cut + lean, top - 40 * s], [left + toy.w + 60 * s, top - 40 * s], [left + toy.w + 60 * s, toy.y + 60 * s], [cut - lean, toy.y + 60 * s]])
    const before = poly([[left - 60 * s, top - 40 * s], [cut + lean, top - 40 * s], [cut - lean, toy.y + 60 * s], [left - 60 * s, toy.y + 60 * s]])
    // Настоящая — та половина, где лицо
    const [real, drawn] = focusOf(toy, cue)[0] > 0.5 ? [right, before] : [before, right]
    pen.save()
    pen.clip(drawn)
    pen.drawImage(lines, left, top, toy.w, toy.h)
    pen.restore()
    pen.save()
    pen.clip(real)
    pasted(tools, images[0]!, toy, { dark: 0.34, blur: 12, x: 10, y: 12 })
    pen.restore()
    // Размерные линии: снизу — длина, сбоку — рост
    pen.strokeStyle = pen.fillStyle = 'rgb(255 255 255 / .85)'
    pen.lineWidth = 2.2 * s
    const arrow = (x: number, y: number, turn: number) => {
      pen.save()
      pen.translate(x, y)
      pen.rotate(turn)
      pen.fill(poly([[0, 0], [15 * s, -5 * s], [15 * s, 5 * s]]))
      pen.restore()
    }
    const line = (...p: [number, number, number, number]) => {
      pen.beginPath()
      pen.moveTo(p[0], p[1])
      pen.lineTo(p[2], p[3])
      pen.stroke()
    }
    const [low, far] = [toy.y + 26 * s, left - 24 * s]
    line(left, low, left + toy.w, low)
    line(left, toy.y + 8 * s, left, low + 10 * s)
    line(left + toy.w, toy.y + 8 * s, left + toy.w, low + 10 * s)
    arrow(left, low, 0)
    arrow(left + toy.w, low, Math.PI)
    line(far, top, far, toy.y)
    line(far - 10 * s, top, left + toy.w * 0.3, top)
    line(far - 10 * s, toy.y, left - 6 * s, toy.y)
    arrow(far, top, Math.PI / 2)
    arrow(far, toy.y, -Math.PI / 2)
    // Граница — пунктиром, как линия разреза
    pen.setLineDash([12 * s, 9 * s])
    line(cut + lean * 1.16, top - 16 * s, cut - lean * 1.16, toy.y + 16 * s)
    pen.setLineDash([])
  },
  marks: ({ x, y, w, h }) => [[x + w * 0.95, y + h * 0.16], [x + w * 0.05, y + h * 0.16], [x + w * 0.95, y + h * 0.84]],
}
