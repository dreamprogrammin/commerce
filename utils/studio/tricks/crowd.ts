import type { StagedToy } from '../stage'
import type { Area, Tools, Trick } from './kit'
import { SHOTS } from '../sets'
import { chance, css, disc, fit, flood, focusOf, footShadow, glow, headOf, inBox, INK, mainOf, paper, poly, rgba, shade, shadeHex, sheetCanvas, silhouette, stamp, tone, white } from './kit'
import { sweets } from './props'

/** Приёмы для компании: лист наклеек, цветные клетки, матрёшка, хваталка, башня, фотографии, торт, подиум. */

const by = <T extends { near: number }>(list: readonly T[]) => [...list].sort((a, b) => a.near - b.near)

/** Средний цвет игрушки: чтобы не поставить жёлтую на жёлтое. */
function meanColor(image: CanvasImageSource): [number, number, number] {
  const [, pen] = sheetCanvas(16, 16)
  pen.drawImage(image, 0, 0, 16, 16)
  const { data } = pen.getImageData(0, 0, 16, 16)
  const sum = [0, 0, 0, 0]
  for (let i = 0; i < data.length; i += 4) {
    for (let c = 0; c < 3; c++)
      sum[c]! += data[i + c]! * data[i + 3]!
    sum[3]! += data[i + 3]!
  }
  return [0, 1, 2].map(c => sum[c]! / Math.max(1, sum[3]!)) as [number, number, number]
}

const rgbOf = (hex: string) => [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16))
const apart = (hex: string, rgb: readonly number[]) => Math.hypot(...rgbOf(hex).map((v, i) => v - rgb[i]!))

/** Каждой игрушке свой фон: самый непохожий на неё и на стену из ещё не взятых. */
function tints(images: readonly CanvasImageSource[], wall: string): string[] {
  const left = sweets(wall).filter(hex => hex !== white && apart(hex, rgbOf(wall)) > 70)
  return images.map((image) => {
    const mean = meanColor(image)
    const far = (hex: string) => apart(hex, mean) + 0.5 * Math.min(200, apart(hex, rgbOf(wall)))
    return left.sort((a, b) => far(b) - far(a)).shift()!
  })
}

// ---------- лист наклеек ----------

const PACK: Record<number, readonly (readonly [x: number, y: number, w: number, h: number, tilt: number])[]> = {
  1: [[0.14, 0.1, 0.72, 0.8, -6]],
  2: [[0.02, 0.28, 0.56, 0.68, -7], [0.5, 0.03, 0.47, 0.6, 8]],
  3: [[0.01, 0.34, 0.57, 0.62, -7], [0.5, 0.03, 0.47, 0.49, 8], [0.57, 0.52, 0.41, 0.45, 5]],
  4: [[0.01, 0.42, 0.52, 0.55, -7], [0.53, 0.02, 0.45, 0.48, 8], [0.54, 0.51, 0.44, 0.47, -4], [0.1, 0.03, 0.38, 0.38, 9]],
}

const HEART = 'M0 22 C-44 -6 -26 -36 0 -14 C26 -36 44 -6 0 22 Z'
const STAR = 'M0 -24 L7 -8 L25 -7 L11 5 L16 23 L0 13 L-16 23 L-11 5 L-25 -7 L-7 -8 Z'
const BOLT = 'M6 -28 L-16 4 L-2 4 L-8 28 L16 -6 L2 -6 Z'
const BLOOM = 'M0 -9 C-16 -34 16 -34 0 -9 C22 -28 34 4 9 2 C32 14 6 36 0 11 C-6 36 -32 14 -9 2 C-34 4 -22 -28 0 -9 Z'

/** Мелочь между игрушками. */
const BITS: Record<number, readonly (readonly [d: string, x: number, y: number, k: number, turn: number])[]> = {
  1: [[STAR, 0.1, 0.18, 1.5, -12], [HEART, 0.92, 0.2, 1.4, 12], [BOLT, 0.07, 0.72, 1.4, -8], [BLOOM, 0.93, 0.68, 1.2, 0]],
  2: [[STAR, 0.16, 0.15, 1.6, -12], [HEART, 0.38, 0.12, 1.2, 10], [BOLT, 0.68, 0.82, 1.5, 8], [BLOOM, 0.9, 0.78, 1.3, 0]],
  3: [[STAR, 0.14, 0.17, 1.7, -12], [HEART, 0.35, 0.12, 1.4, 10], [BLOOM, 0.28, 0.3, 0.9, 10]],
  4: [[STAR, 0.045, 0.2, 1, -12], [HEART, 0.5, 0.44, 0.9, 8]],
}

/** Наклейка: белая кромка вокруг игрушки и тень под ней. */
function peel(tools: Tools, toy: StagedToy, rim: number) {
  const { pen, scale, at: { s }, images } = tools
  const image = images[toy.n]!
  const k = Math.min(2, Math.max(scale, 0.5))
  const [w, h] = [toy.w, toy.h]
  const shape = silhouette(image, Math.min(900, w * k), Math.min(900, w * k) * h / w, white)
  const [canvas, own] = sheetCanvas((w + rim * 2) * k, (h + rim * 2) * k)
  own.scale(k, k)
  for (let i = 0; i < 32; i++)
    own.drawImage(shape, rim + Math.cos(i / 32 * Math.PI * 2) * rim, rim + Math.sin(i / 32 * Math.PI * 2) * rim, w, h)
  own.drawImage(shape, rim, rim, w, h)
  pen.save()
  pen.translate(toy.x, toy.y - toy.up - h / 2)
  pen.rotate(toy.tilt * Math.PI / 180)
  pen.shadowColor = css(INK, 0.3)
  pen.shadowBlur = 16 * s * scale
  pen.shadowOffsetX = 4 * s * scale
  pen.shadowOffsetY = 8 * s * scale
  pen.drawImage(canvas, -w / 2 - rim, -h / 2 - rim, w + rim * 2, h + rim * 2)
  pen.shadowColor = 'transparent'
  pen.drawImage(image, -w / 2, -h / 2, w, h)
  pen.restore()
}

/** Игрушки — как лист наклеек: белая кромка, вразброс, между ними сердечки. */
export const stickers: Trick = {
  place: (maps, at) => maps.map((map, n) => {
    const [x, y, w, h, tilt] = PACK[maps.length]![n]!
    return inBox(map, n, at, [x, y, w, h], tilt, n === 0 ? 9 : 9 - n)
  }),
  back: (tools) => {
    const { at: { x, y, w, h, s }, wall, toys, pen, scale } = tools
    flood(tools, wall)
    glow(tools, x + w * 0.5, y + h * 0.5, w * 0.7, tone(wall, 1.25, 0.5), tone(wall, 1.25, 0))
    const colors = sweets(wall)
    BITS[toys.length]!.forEach(([d, bx, by, k, turn], i) => {
      pen.save()
      pen.translate(x + bx * w, y + by * h)
      pen.rotate(turn * Math.PI / 180)
      pen.scale(k * s * 1.15, k * s * 1.15)
      pen.lineJoin = 'round'
      pen.strokeStyle = white
      pen.lineWidth = 15
      pen.shadowColor = css(INK, 0.28)
      pen.shadowBlur = 12 * s * scale
      pen.shadowOffsetY = 6 * s * scale
      pen.stroke(new Path2D(d))
      pen.shadowColor = 'transparent'
      pen.fillStyle = [colors[5]!, colors[1]!, colors[4]!, colors[6]!].filter(Boolean)[i % 4]!
      pen.fill(new Path2D(d))
      pen.restore()
    })
  },
  cast: tools => by(tools.toys).forEach(toy => peel(tools, toy, 10 * tools.at.s)),
  solid: ({ x, y, w, h }) => [{ x: x + w * 0.02, y, w: w * 0.98, h }],
  marks: ({ x, y, w, h }) => [[x + w * 0.95, y + h * 0.5], [x + w * 0.5, y + h * 0.94], [x + w * 0.06, y + h * 0.2], [x + w * 0.96, y + h * 0.92]],
}

// ---------- цветные клетки ----------

interface Tile { x: number, y: number, w: number, h: number }

/** Клетки под число игрушек; одна — четыре клетки с ней самой. */
function tilesOf({ x, y, w, h, s }: Area, n: number): Tile[] {
  const gap = 12 * s
  const [W, H] = [w - 6 * s, h - 4 * s]
  const [half, tall] = [(W - gap) / 2, (H - gap) / 2]
  if (n === 2)
    return [{ x, y, w: half, h: H }, { x: x + half + gap, y, w: half, h: H }]
  if (n === 3) {
    const left = W * 0.54
    return [{ x, y, w: left, h: H }, ...[0, 1].map(i => ({ x: x + left + gap, y: y + i * (tall + gap), w: W - left - gap, h: tall }))]
  }
  return [0, 1, 2, 3].map(i => ({ x: x + (i % 2) * (half + gap), y: y + (i >> 1) * (tall + gap), w: half, h: tall }))
}

/** Игрушка двумя красками, как на афише. */
function twoInks(image: CanvasImageSource, w: number, h: number, dark: string, pale: string): HTMLCanvasElement {
  const [canvas, pen] = sheetCanvas(Math.min(560, w), Math.min(560, w) * h / w)
  pen.drawImage(image, 0, 0, canvas.width, canvas.height)
  const pixels = pen.getImageData(0, 0, canvas.width, canvas.height)
  const { data } = pixels
  const [a, b] = [rgbOf(dark), rgbOf(pale)]
  for (let i = 0; i < data.length; i += 4) {
    const t = (data[i]! * 0.3 + data[i + 1]! * 0.59 + data[i + 2]! * 0.11) / 255
    // Контраст круче, чем на фото: полутонов у афиши мало
    const k = Math.min(1, Math.max(0, (t - 0.22) / 0.5))
    for (let c = 0; c < 3; c++)
      data[i + c] = a[c]! + (b[c]! - a[c]!) * k
  }
  pen.putImageData(pixels, 0, 0)
  return canvas
}

const POP = [['#ffd300', '', ''], ['#ee3d86', '#4b0a33', '#ffe3ef'], ['#0094b8', '#06304a', '#ffd300'], ['#f4502f', '#5a1206', '#ffd2c4'], ['#6b4eff', '#1d0f63', '#ff8fbf']] as const

export const tiles: Trick = {
  place: (maps, at) => tilesOf(at, maps.length).map((t, i) => {
    const n = maps.length === 1 ? 0 : i
    const toy = fit(maps[n]!, n, t.x + t.w / 2, t.y + t.h * 0.94, t.w * 0.84, t.h * (maps.length === 1 ? 0.84 : 0.98), 9 - i)
    const centred = { ...toy, y: toy.y - Math.max(0, t.h * 0.88 - toy.h) * 0.5 }
    return maps.length === 1 && i % 2 ? { ...centred, flip: true as const } : centred
  }),
  back: (tools) => {
    const { at, wall } = tools
    flood(tools, wall)
    glow(tools, at.x + at.w / 2, at.y + at.h / 2, at.w * 0.7, tone(wall, 1.2, 0.4), tone(wall, 1.2, 0))
  },
  cast: (tools) => {
    const { pen, at, toys, images, wall, scale } = tools
    const one = images.length === 1
    const cells = tilesOf(at, images.length)
    const colors = one ? [] : tints(images, wall)
    const pops = POP.filter(([bg]) => bg !== wall).slice(0, 4)
    cells.forEach(({ x, y, w, h }, i) => {
      const box = new Path2D()
      box.roundRect(x, y, w, h, 26 * at.s)
      paper(tools, box, one ? pops[i]![0] : colors[i]!, { blur: 18 * at.s, y: 6 * at.s, dark: 0.2 })
      pen.save()
      pen.clip(box)
      glow(tools, x + w / 2, y + h * 0.55, w * 0.6, rgba(white, 0.3), rgba(white, 0))
      pen.restore()
    })
    toys.forEach((toy, i) => {
      const { x, y, w, h } = cells[i]!
      const [bg, dark, pale] = one ? pops[i]! : [colors[i]!, '', '']
      const image = dark ? twoInks(images[toy.n]!, toy.w * scale, toy.h * scale, dark, pale) : images[toy.n]!
      pen.save()
      // Голова может выглянуть из клетки, бока и ноги — нет
      const room = new Path2D()
      room.rect(x, y - 400, w, h + 400 - 2)
      pen.clip(room)
      if (!dark)
        footShadow(tools, image, toy, shade(bg, 0.34, 0.85), 0.7)
      stamp(pen, image, toy)
      pen.restore()
    })
  },
  solid: ({ x, y, w, h }) => [{ x, y, w, h }],
  marks: (at) => {
    const { x, y, w, h } = at
    return [[x + w * 0.5, y + h * 0.5], [x + w * 0.98, y + h * 0.5], [x + w * 0.98, y + h * 0.04], [x, y + h * 0.96], [x + w * 0.98, y + h * 0.96]]
  },
}

// ---------- матрёшка ----------

const GROWTH = [1, 0.62, 0.4, 0.26, 0.17]

/** Одна и та же игрушка от крошечной до большой: растёт не по дням. */
export const growing: Trick = {
  place: ([map], at) => {
    const { x, w, h, floor } = at
    const main = fit(map!, 0, 0, floor - 2, w * 0.62, h * 0.92, 9)
    // Каждая следующая чуть заходит за ту, что больше
    const wide = GROWTH.reduce((sum, k) => sum + main.w * k * 0.8, main.w * 0.2)
    const k = Math.min(1, w * 0.99 / wide)
    let right = x + w * 0.5 + wide * k / 2
    return GROWTH.map((size, i) => {
      const [tw, th] = [main.w * size * k, main.h * size * k]
      const toy = { ...main, x: right - tw / 2, y: floor - 2 - (1 - size) * h * 0.24, w: tw, h: th, near: 9 - i }
      right -= tw * 0.8
      return toy
    })
  },
  back: (tools) => {
    const { at: { x, y, w, h, floor }, wall, pen } = tools
    flood(tools, wall)
    const sheet = SHOTS[tools.at.shot]
    glow(tools, x + w * 0.66, y + h * 0.5, w * 0.75, tone(wall, 1.3, 0.6), tone(wall, 1.3, 0))
    const ground = pen.createLinearGradient(0, floor - h * 0.3, 0, floor)
    ground.addColorStop(0, tone(wall, 0.8, 0))
    ground.addColorStop(1, tone(wall, 0.8, 0.45))
    pen.fillStyle = ground
    pen.fillRect(sheet.x, floor - h * 0.3, sheet.w, sheet.h)
  },
  solid: (at, toys) => toys.map(t => ({ x: t.x - t.w / 2, y: t.y - t.h, w: t.w, h: t.h })),
  marks: ({ x, y, w, h }) => [[x + w * 0.12, y + h * 0.2], [x + w * 0.3, y + h * 0.16], [x + w * 0.95, y + h * 0.16]],
}

// ---------- хваталка ----------

const STEEL = ['#eef2f8', '#aab4c6', '#5d6880'] as const

/** Автомат с игрушками: одну уже тащат, остальные ждут внизу. */
export const claw: Trick = {
  place: (maps, at) => {
    const { x, y, w, h, s } = at
    const main = fit(maps[0]!, 0, x + w * 0.5, 0, w * 0.5, h * 0.44, 7)
    const hung = { ...main, y: y + h * 0.235 + main.h - 8 * s, tilt: -7 }
    // Внизу — куча: друзья по кругу, каждый со своим наклоном
    const heap = [[0.16, -13, 0.42], [0.47, 7, 0.36], [0.82, 12, 0.44], [0.64, -6, 0.34]] as const
    return [hung, ...heap.map(([px, tilt, high], i) => {
      const n = maps.length > 1 ? 1 + i % (maps.length - 1) : 0
      const toy = fit(maps[n]!, n, x + w * px, 0, w * 0.4, h * high, i < 3 ? 5 - i * 0.1 : 3)
      return { ...toy, y: y + h * (i === 3 ? 0.97 : 1.02), tilt }
    })]
  },
  back: (tools) => {
    const { pen, at, wall, accent, toys } = tools
    const { x, y, w, h, s, shot } = at
    flood(tools, wall)
    const sheet = SHOTS[shot]
    const glass = new Path2D()
    glass.roundRect(x + 12 * s, y + 4 * s, w - 24 * s, sheet.h, 34 * s)
    const shine = pen.createLinearGradient(x, y, x + w * 0.5, y + h)
    shine.addColorStop(0, tone(wall, 1.5, 0.9))
    shine.addColorStop(0.5, tone(wall, 1.18, 0.9))
    shine.addColorStop(1, tone(wall, 0.92, 0.9))
    paper(tools, glass, shadeHex(wall, 1.1), { blur: 24 * s, y: 4 * s, dark: 0.28 })
    pen.fillStyle = shine
    pen.fill(glass)
    pen.strokeStyle = accent
    pen.lineWidth = 17 * s
    pen.stroke(glass)
    // Лампочки по раме
    for (let i = 0; i < 40; i++) {
      const step = 44 * s
      const along = w - 92 * s
      const px = i * step
      const spots: [number, number][] = px <= along ? [[x + 46 * s + px, y + 4 * s]] : [[x + 12 * s, y + 46 * s + px - along], [x + w - 12 * s, y + 46 * s + px - along]]
      for (const [lx, ly] of spots) {
        if (ly > sheet.y + sheet.h)
          continue
        pen.fillStyle = i % 2 ? white : shadeHex(accent, 0.72)
        pen.fill(disc(lx, ly, 4.6 * s))
      }
    }
    const toy = mainOf(toys)
    hook(tools, toy, false)
  },
  cast: (tools) => {
    const { pen, at, toys, images, wall, scale } = tools
    const { x, w, s, floor } = at
    const main = mainOf(toys)
    pen.save()
    const inside = new Path2D()
    inside.rect(x + 20 * s, SHOTS[at.shot].y, w - 40 * s, floor + 200 * s - SHOTS[at.shot].y)
    pen.clip(inside)
    for (const toy of by(toys)) {
      if (toy === main)
        continue
      pen.save()
      pen.shadowColor = css(shade(wall, 0.3, 0.9), 0.5)
      pen.shadowBlur = 20 * s * scale
      pen.shadowOffsetY = 4 * s * scale
      stamp(pen, images[toy.n]!, toy)
      pen.restore()
    }
    pen.save()
    pen.shadowColor = css(shade(wall, 0.3, 0.9), 0.5)
    pen.shadowBlur = 34 * s * scale
    pen.shadowOffsetY = 26 * s * scale
    stamp(pen, images[main.n]!, main)
    pen.restore()
    pen.restore()
    hook(tools, main, true)
  },
  front: (tools) => {
    // Борт автомата: прячет ноги кучи
    const { at: { x, w, floor, s }, accent } = tools
    const tray = new Path2D()
    tray.rect(x + 3.5 * s, floor - 16 * s, w - 7 * s, 400)
    paper(tools, tray, accent, { blur: 18 * s, y: -5 * s, dark: 0.25 })
    tools.pen.fillStyle = shadeHex(accent, 0.86)
    tools.pen.fillRect(x + 3.5 * s, floor + 12 * s, w - 7 * s, 400)
    // Окошко, куда падает добыча: его видно только в Stories
    const hatch = new Path2D()
    hatch.roundRect(x + w * 0.36, floor + 44 * s, w * 0.28, 74 * s, 12 * s)
    tools.pen.fillStyle = shadeHex(accent, 0.42)
    tools.pen.fill(hatch)
  },
  solid: ({ x, y, w, h }) => [{ x, y, w, h: h + 60 }],
  marks: ({ x, y, w, h }) => [[x + w * 0.9, y + h * 0.3], [x + w * 0.1, y + h * 0.3]],
}

/** Клешня: трос и ступица — сзади, пальцы — спереди. */
function hook({ pen, at: { y, s, h }, scale }: Tools, toy: StagedToy, front: boolean) {
  const [cx, top] = [toy.x, y + h * 0.13]
  const reach = Math.min(toy.w * 0.52, 120 * s)
  pen.save()
  pen.lineCap = pen.lineJoin = 'round'
  pen.shadowColor = css(INK, 0.3)
  pen.shadowBlur = 10 * s * scale
  pen.shadowOffsetY = 5 * s * scale
  const metal = pen.createLinearGradient(cx - reach, 0, cx + reach, 0)
  metal.addColorStop(0, STEEL[0])
  metal.addColorStop(0.5, STEEL[1])
  metal.addColorStop(1, STEEL[2])
  pen.strokeStyle = metal
  const finger = (side: number) => {
    pen.lineWidth = 15 * s
    pen.beginPath()
    pen.moveTo(cx + side * 16 * s, top + 26 * s)
    pen.lineTo(cx + side * reach, top + 62 * s)
    pen.lineTo(cx + side * (reach + 4 * s), top + 118 * s)
    pen.lineTo(cx + side * (reach - 26 * s), top + 158 * s)
    pen.stroke()
  }
  if (!front) {
    pen.lineWidth = 7 * s
    pen.beginPath()
    pen.moveTo(cx, y + 10 * s)
    pen.lineTo(cx, top)
    pen.stroke()
    pen.lineWidth = 13 * s
    pen.beginPath()
    pen.moveTo(cx, top + 20 * s)
    pen.lineTo(cx, top + 96 * s)
    pen.stroke()
  }
  else {
    finger(-1)
    finger(1)
    pen.fillStyle = metal
    const hub = new Path2D()
    hub.roundRect(cx - 38 * s, top - 16 * s, 76 * s, 50 * s, [25 * s, 25 * s, 12 * s, 12 * s])
    pen.fill(hub)
    pen.shadowColor = 'transparent'
    pen.fillStyle = 'rgb(255 255 255 / .5)'
    pen.fillRect(cx - 24 * s, top - 6 * s, 9 * s, 28 * s)
  }
  pen.restore()
}

// ---------- башня ----------

/** Игрушки стоят друг на друге: держится на честном слове. */
export const tower: Trick = {
  place: (maps, at) => {
    const { x, w, h, floor, s } = at
    // Широкие — вниз, главная — на самом верху, если она не самая широкая
    const order = maps.map((_, n) => n).sort((a, b) => maps[b]!.ratio - maps[a]!.ratio)
    const sizes = maps.map((m, n) => Math.sqrt((n === 0 ? 1.15 : 1) / m.ratio))
    // Верхняя стоит целиком, остальные чуть утоплены друг в друга
    const tall = order.reduce((sum, n, i) => sum + sizes[n]! * (i === order.length - 1 ? 1.02 : 0.93), 0)
    const wide = Math.max(...order.map(n => sizes[n]! * maps[n]!.ratio))
    const k = Math.min(h * 0.94 / tall, w * 0.74 / wide)
    const tilts = [0, 4, -5, 5]
    let [px, py] = [x + w * 0.5, floor - 2]
    return order.map((n, i) => {
      const th = sizes[n]! * k
      const tw = th * maps[n]!.ratio
      const toy = { n, x: px, y: py, w: tw, h: th, tilt: tilts[i]!, near: 9 - i, up: 0 }
      const head = headOf(maps[n]!)
      const lean = toy.tilt * Math.PI / 180
      px += (head.x - 0.5) * tw * 0.55 + Math.sin(lean) * th + (i % 2 ? -1 : 1) * 8 * s
      py -= th * 0.93
      return toy
    })
  },
  back: (tools) => {
    const { at: { x, y, w, h, s }, wall, accent, pen, toys } = tools
    flood(tools, wall)
    glow(tools, x + w * 0.5, y + h * 0.5, w * 0.7, tone(wall, 1.35, 0.6), tone(wall, 1.35, 0))
    // Дуги: башня качается
    pen.strokeStyle = accent
    pen.lineCap = 'round'
    const last = [...toys].sort((a, b) => a.y - b.y)[0]!
    for (const side of [-1, 1]) {
      for (const [i, far] of [30, 56, 82].entries()) {
        pen.lineWidth = (11 - i * 2.4) * s
        pen.beginPath()
        const r = (34 + i * 16) * s
        pen.arc(last.x + side * (last.w / 2 + far * s - r + 6 * s), last.y - last.h * 0.5, r, side > 0 ? -0.75 : Math.PI - 0.75, side > 0 ? 0.75 : Math.PI + 0.75)
        pen.stroke()
      }
    }
  },
  cast: (tools) => {
    const { pen, toys, images, wall, scale, at: { s } } = tools
    const ink = shade(wall, 0.34, 0.85)
    const list = by(toys).reverse()
    footShadow(tools, images[list[0]!.n]!, list[0]!, ink)
    for (const toy of list.reverse()) {
      pen.save()
      pen.shadowColor = css(ink, 0.45)
      pen.shadowBlur = 14 * s * scale
      pen.shadowOffsetY = 8 * s * scale
      stamp(pen, images[toy.n]!, toy)
      pen.restore()
    }
  },
  solid: (at, toys) => {
    const last = [...toys].sort((a, b) => a.y - b.y)[0]!
    return [{ x: last.x - last.w / 2 - 92 * at.s, y: last.y - last.h * 0.5 - 60 * at.s, w: last.w + 184 * at.s, h: 120 * at.s }]
  },
  marks: ({ x, y, w, h }) => [[x + w * 0.92, y + h * 0.8], [x + w * 0.08, y + h * 0.82], [x + w * 0.92, y + h * 0.2], [x + w * 0.08, y + h * 0.2]],
}

// ---------- фотографии ----------

const ALBUM: Record<number, readonly (readonly [x: number, y: number, w: number, tilt: number])[]> = {
  2: [[0.27, 0.56, 0.46, -8], [0.74, 0.45, 0.46, 7]],
  3: [[0.5, 0.6, 0.42, 2], [0.2, 0.42, 0.37, -11], [0.81, 0.42, 0.37, 10]],
  4: [[0.3, 0.68, 0.37, -7], [0.72, 0.7, 0.36, 6], [0.2, 0.27, 0.32, 7], [0.64, 0.25, 0.33, -6]],
}

interface Photo { x: number, y: number, w: number, tilt: number, toy: StagedToy }

function photosOf(maps: readonly { ratio: number }[], at: Area): Photo[] {
  const shots = ALBUM[maps.length === 1 ? 3 : maps.length]!
  return shots.map(([px, py, pw, tilt], i) => {
    const n = maps.length === 1 ? 0 : i
    const w = Math.min(pw * at.w, at.h * pw * 1.62)
    const [x, y] = [at.x + px * at.w, at.y + py * at.h]
    const ratio = maps[n]!.ratio
    const h = Math.min(w * 1.02, w * 0.92 / ratio)
    // Ноги — у нижнего края карточки, голова может выглянуть из рамки
    const down = w * 0.36 - h / 2
    const turn = tilt * Math.PI / 180
    const toy: StagedToy = { n, x: x - Math.sin(turn) * down, y: y + Math.cos(turn) * down + h / 2, w: h * ratio, h, tilt, near: i === 0 ? 9 : 5 - i, up: 0, ...(maps.length === 1 && i === 1 ? { flip: true as const } : {}) }
    return { x, y, w, tilt, toy }
  })
}

/** Моментальные фотографии: семья игрушек, а если одна — снимки на паспорт. */
export const photos: Trick = {
  place: (maps, at) => photosOf(maps, at).map(p => p.toy),
  back: (tools) => {
    const { at: { x, y, w, h }, wall } = tools
    flood(tools, wall)
    glow(tools, x + w * 0.5, y + h * 0.5, w * 0.7, tone(wall, 1.25, 0.5), tone(wall, 1.25, 0))
  },
  cast: (tools) => {
    const { pen, at, images, maps, wall, accent, scale, toys, cue } = tools
    const { s } = at
    const one = images.length === 1
    const colors = one ? [accent, ...sweets(wall).filter(hex => hex !== accent && hex !== white)] : tints(images, wall)
    const list = photosOf(maps, at).map((photo, i) => ({ ...photo, toy: toys[i]!, color: colors[i]!, close: one && i === 2 }))
    for (const { x, y, w, tilt, toy, color, close } of by(list.map(p => ({ ...p, near: p.toy.near })))) {
      const [pad, side] = [w * 0.07, w * 0.86]
      pen.save()
      pen.translate(x, y)
      pen.rotate(tilt * Math.PI / 180)
      const card = new Path2D()
      card.roundRect(-w / 2, -w * 0.57, w, w * 1.18, 5 * s)
      paper(tools, card, '#fbfbf8', { blur: 26 * s, x: 4 * s, y: 11 * s, dark: 0.36 })
      pen.fillStyle = color
      pen.fillRect(-side / 2, -w * 0.57 + pad, side, side)
      const shine = pen.createLinearGradient(-side / 2, -side / 2, side / 2, side / 2)
      shine.addColorStop(0, 'rgb(255 255 255 / .34)')
      shine.addColorStop(0.5, 'rgb(255 255 255 / 0)')
      pen.fillStyle = shine
      pen.fillRect(-side / 2, -w * 0.57 + pad, side, side)
      pen.restore()
      pen.save()
      // Выглянуть можно только сверху
      pen.translate(x, y)
      pen.rotate(tilt * Math.PI / 180)
      pen.beginPath()
      pen.rect(-side / 2, close ? -w * 0.57 + pad : -w * 1.4, side, close ? side : w * 1.4 - w * 0.57 + pad + side)
      pen.clip()
      if (close) {
        const [fx, fy, fr] = focusOf(toy, cue)
        const zoom = Math.min(3, Math.max(1.6, side * 0.34 / (fr * Math.min(toy.w, toy.h))))
        pen.drawImage(images[toy.n]!, -fx * toy.w * zoom, -w * 0.57 + pad + side * 0.5 - fy * toy.h * zoom, toy.w * zoom, toy.h * zoom)
      }
      else {
        pen.rotate(-tilt * Math.PI / 180)
        pen.translate(-x, -y)
        pen.shadowColor = css(INK, 0.28)
        pen.shadowBlur = 14 * s * scale
        pen.shadowOffsetX = 5 * s * scale
        pen.shadowOffsetY = 6 * s * scale
        stamp(pen, images[toy.n]!, toy)
      }
      pen.restore()
      // Скотч
      pen.save()
      pen.translate(x, y)
      pen.rotate((tilt - 4) * Math.PI / 180)
      pen.fillStyle = 'rgb(255 255 255 / .42)'
      pen.fillRect(-w * 0.15, -w * 0.57 - 15 * s, w * 0.3, 30 * s)
      pen.restore()
    }
  },
  solid: ({ x, y, w, h }) => [{ x: x + w * 0.01, y: y + h * 0.02, w: w * 0.99, h: h * 0.98 }],
  marks: ({ x, y, w, h }) => [[x + w * 0.95, y + h * 0.9], [x + w * 0.06, y + h * 0.9], [x + w * 0.5, y + h * 0.1]],
}

// ---------- торт ----------

interface Cake { x: number, low: { y: number, w: number, h: number }, top: { y: number, w: number, h: number }, r: number }

function cakeOf({ x, w, h, floor }: Area, n: number): Cake {
  return {
    x: x + w * 0.5,
    low: { y: floor - h * 0.3, w: w * (n > 1 ? 0.94 : 0.82), h: h * 0.27 },
    top: { y: floor - h * 0.3 - h * 0.15, w: w * 0.56, h: h * 0.17 },
    r: 0.11,
  }
}

/** Глазурь: розовая, а на розовой стене — белая. */
const creamOf = (wall: string) => ['#ee3d86', '#ff8fbf', '#f4502f'].includes(wall) ? '#fffdf7' : '#ff8fbf'

/** Ярус торта: бисквит, глазурь с потёками и посыпка. */
function tier(tools: Tools, cx: number, { y, w, h }: { y: number, w: number, h: number }, r: number, cream: string, seed: number) {
  const { pen, at: { s }, wall } = tools
  const ry = w * r
  const body = new Path2D()
  body.moveTo(cx - w / 2, y)
  body.lineTo(cx - w / 2, y + h)
  body.ellipse(cx, y + h, w / 2, ry, 0, Math.PI, 0, true)
  body.lineTo(cx + w / 2, y)
  body.ellipse(cx, y, w / 2, ry, 0, 0, Math.PI, true)
  const side = pen.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0)
  side.addColorStop(0, '#ffe9c9')
  side.addColorStop(0.45, '#fff6e6')
  side.addColorStop(1, '#e9bd8c')
  paper(tools, body, side, { blur: 22 * s, y: 8 * s, dark: 0.26 })
  // Слой крема посередине бисквита
  pen.save()
  pen.clip(body)
  pen.strokeStyle = rgba(cream, 0.9)
  pen.lineWidth = h * 0.14
  pen.beginPath()
  pen.ellipse(cx, y + h * 0.66, w / 2, ry, 0, 0, Math.PI)
  pen.stroke()
  pen.restore()
  // Глазурь сверху и потёки
  const next = chance(seed)
  const icing = new Path2D()
  icing.ellipse(cx, y, w / 2 + 3 * s, ry + 2 * s, 0, 0, Math.PI * 2)
  const drops = Math.round(w / (38 * s))
  const shape = new Path2D()
  shape.moveTo(cx - w / 2 - 3 * s, y)
  for (let i = 0; i < drops; i++) {
    const [a, b] = [i / drops, (i + 1) / drops]
    const at = (t: number) => [cx - (w / 2 + 3 * s) * Math.cos(t * Math.PI), y + (ry + 2 * s) * Math.sin(t * Math.PI)] as const
    const [x1, y1] = at(a)
    const [x2, y2] = at(b)
    const long = h * (0.16 + next() * 0.3)
    const inner = (x2 - x1) * 0.16
    shape.lineTo(x1 + inner, y1)
    shape.bezierCurveTo(x1 + inner, y1 + long * 1.3, x2 - inner, y2 + long * 1.3, x2 - inner, y2)
    shape.lineTo(x2, y2)
  }
  shape.lineTo(cx + w / 2 + 3 * s, y)
  shape.closePath()
  const gloss = pen.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0)
  gloss.addColorStop(0, shadeHex(cream, 1.14))
  gloss.addColorStop(1, shadeHex(cream, 0.84))
  pen.fillStyle = gloss
  pen.fill(shape)
  pen.fill(icing)
  pen.fillStyle = shadeHex(cream, 1.2)
  pen.beginPath()
  pen.ellipse(cx, y - 1 * s, w / 2 - 9 * s, ry - 5 * s, 0, 0, Math.PI * 2)
  pen.fill()
  const colors = sweets(wall).filter(hex => hex !== cream)
  for (let i = 0; i < w / (9 * s); i++) {
    const [a, k] = [next() * Math.PI * 2, 0.35 + next() * 0.6]
    pen.save()
    pen.translate(cx + Math.cos(a) * k * w / 2, y + Math.sin(a) * k * ry)
    pen.rotate(next() * 3)
    pen.fillStyle = colors[i % colors.length]!
    pen.beginPath()
    pen.roundRect(-5 * s, -1.7 * s, 10 * s, 3.4 * s, 2 * s)
    pen.fill()
    pen.restore()
  }
}

function candle({ pen, at: { s } }: Tools, x: number, y: number, h: number, color: string) {
  const w = 12 * s
  pen.fillStyle = color
  pen.beginPath()
  pen.roundRect(x - w / 2, y - h, w, h, 3 * s)
  pen.fill()
  pen.fillStyle = 'rgb(255 255 255 / .75)'
  for (let i = 0; i < 3; i++)
    pen.fill(poly([[x - w / 2, y - h * (0.2 + i * 0.28)], [x + w / 2, y - h * (0.3 + i * 0.28)], [x + w / 2, y - h * (0.38 + i * 0.28)], [x - w / 2, y - h * (0.28 + i * 0.28)]]))
  const [fx, fy] = [x, y - h - 5 * s]
  const halo = pen.createRadialGradient(fx, fy - 10 * s, 0, fx, fy - 10 * s, 46 * s)
  halo.addColorStop(0, 'rgb(255 226 120 / .75)')
  halo.addColorStop(1, 'rgb(255 226 120 / 0)')
  pen.fillStyle = halo
  pen.fillRect(fx - 50 * s, fy - 60 * s, 100 * s, 100 * s)
  pen.fillStyle = '#ffb21a'
  const flame = new Path2D()
  flame.moveTo(fx, fy - 32 * s)
  flame.bezierCurveTo(fx + 15 * s, fy - 12 * s, fx + 10 * s, fy, fx, fy)
  flame.bezierCurveTo(fx - 10 * s, fy, fx - 15 * s, fy - 12 * s, fx, fy - 32 * s)
  pen.fill(flame)
  pen.fillStyle = '#fff3c4'
  pen.beginPath()
  pen.ellipse(fx, fy - 8 * s, 4 * s, 8 * s, 0, 0, 7)
  pen.fill()
}

/** Игрушки — на именинном торте вместо фигурок. */
export const cake: Trick = {
  place: (maps, at) => {
    const c = cakeOf(at, maps.length)
    const main = fit(maps[0]!, 0, c.x, c.top.y + 6 * at.s, at.w * 0.54, at.h * 0.56, 5)
    return [main, ...maps.slice(1).map((map, i) => fit(map, i + 1, c.x + (i ? 1 : -1) * at.w * 0.37, c.low.y + at.h * 0.035, at.w * 0.25, at.h * 0.38, 8))]
  },
  back: (tools) => {
    const { at, wall, pen } = tools
    const { s, x, y, w, h, floor } = at
    flood(tools, wall)
    const c = cakeOf(at, tools.images.length)
    glow(tools, x + w * 0.5, y + h * 0.4, w * 0.66, tone(wall, 1.4, 0.7), tone(wall, 1.4, 0))
    // Тарелка
    const plate = new Path2D()
    plate.ellipse(c.x, floor - 4 * s, c.low.w * 0.62, c.low.w * 0.115, 0, 0, 7)
    paper(tools, plate, '#f4f6fb', { blur: 30 * s, y: 12 * s, dark: 0.34 })
    pen.strokeStyle = '#d5dbe8'
    pen.lineWidth = 3 * s
    pen.beginPath()
    pen.ellipse(c.x, floor - 6 * s, c.low.w * 0.56, c.low.w * 0.095, 0, 0, 7)
    pen.stroke()
    const cream = creamOf(wall)
    tier(tools, c.x, c.low, c.r, cream, 4)
    tier(tools, c.x, c.top, c.r, cream, 9)
    const colors = sweets(wall).filter(hex => hex !== cream && hex !== white)
    const toy = mainOf(tools.toys)
    for (const [i, side] of [-1, 1].entries()) {
      const px = c.x + side * Math.min(c.top.w * 0.43, Math.max(c.top.w * 0.34, toy.w * 0.5 + 14 * s))
      candle(tools, px, c.top.y + 3 * s, h * 0.15, colors[i]!)
    }
    if (tools.images.length === 1) {
      for (const [i, at0] of [-0.43, -0.34, 0.34, 0.43].entries())
        candle(tools, c.x + at0 * c.low.w, c.low.y + (i % 3 ? 5 : 0) * s, h * 0.15, colors[i + 1]!)
    }
  },
  solid: (at, toys) => {
    const c = cakeOf(at, new Set(toys.map(t => t.n)).size)
    return [
      { x: c.x - c.low.w * 0.62, y: c.low.y - at.h * 0.06, w: c.low.w * 1.24, h: at.h * 0.5 },
      { x: c.x - c.top.w * 0.5, y: c.top.y - at.h * 0.24, w: c.top.w, h: at.h * 0.4 },
    ]
  },
  marks: ({ x, y, w, h }) => [[x + w * 0.92, y + h * 0.22], [x + w * 0.1, y + h * 0.22], [x + w * 0.94, y + h * 0.42]],
}

// ---------- подиум ----------

function stepsOf({ x, w, h, floor }: Area) {
  return [
    { x: x + w * 0.5, w: w * 0.35, y: floor - h * 0.3 },
    { x: x + w * 0.165, w: w * 0.33, y: floor - h * 0.19 },
    { x: x + w * 0.835, w: w * 0.33, y: floor - h * 0.12 },
  ]
}

/** Первое, второе, третье место: для хитов и новинок. */
export const podium: Trick = {
  place: (maps, at) => stepsOf(at).map((step, n) => fit(maps[n]!, n, step.x, step.y + 9 * at.s, step.w * (n ? 1.02 : 1.16), at.h * (n ? 0.52 : 0.62), 9 - n)),
  back: (tools) => {
    const { at, wall, accent, pen } = tools
    const { x, y, w, h, s, floor } = at
    flood(tools, wall)
    glow(tools, x + w * 0.5, y + h * 0.35, w * 0.6, tone(wall, 1.5, 0.75), tone(wall, 1.5, 0))
    const sheet = SHOTS[at.shot]
    const steps = stepsOf(at)
    for (const n of [2, 1, 0]) {
      const { x: cx, w: sw, y: top } = steps[n]!
      const face = new Path2D()
      face.rect(cx - sw / 2, top, sw, sheet.y + sheet.h - top)
      const color = pen.createLinearGradient(0, top, 0, floor + 40 * s)
      color.addColorStop(0, n ? shadeHex(accent, 0.93) : accent)
      color.addColorStop(1, shadeHex(accent, 0.72))
      paper(tools, face, color, { blur: 20 * s, x: 0, y: 2 * s, dark: 0.3 })
      pen.fillStyle = shadeHex(accent, 1.16)
      pen.fill(poly([[cx - sw / 2, top], [cx + sw / 2, top], [cx + sw / 2 - 16 * s, top - 20 * s], [cx - sw / 2 + 16 * s, top - 20 * s]]))
      pen.fillStyle = white
      pen.textAlign = 'center'
      pen.font = `800 ${(n ? 62 : 104) * s}px "Onest Poster"`
      pen.fillText(String(n + 1), cx, top + (n ? 66 : 112) * s)
    }
    pen.textAlign = 'left'
    const next = chance(31)
    const colors = sweets(wall)
    for (let i = 0; i < 44; i++) {
      pen.save()
      pen.translate(x + next() * w, y + next() * h * 0.62)
      pen.rotate(next() * 6)
      pen.fillStyle = colors[i % colors.length]!
      pen.beginPath()
      pen.roundRect(-8 * s, -3.6 * s, 16 * s, 7.2 * s, 2 * s)
      pen.fill()
      pen.restore()
    }
  },
  solid: ({ x, y, w, h }) => [{ x, y: y + h * 0.66, w, h: h * 0.5 }, { x: x + w * 0.03, y, w: w * 0.97, h: h * 0.62 }],
  marks: ({ x, y, w, h }) => [[x + w * 0.93, y + h * 0.18], [x + w * 0.08, y + h * 0.16]],
}
