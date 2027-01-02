import type { StagedToy } from '../stage'
import type { Area, Trick } from './kit'
import { SHOTS } from '../sets'
import { blurred, chance, css, disc, fit, flood, focusOf, footShadow, glow, INK, mainOf, paper, poly, raised, rgba, shade, shadeHex, sheetCanvas, silhouette, stamp, tone, white } from './kit'

/** Приёмы света и сцены: крупный план, фонарик, пиксели, прожектор, афиша, снежный шар, мечта, качели, ку-ку. */

// ---------- крупный план ----------

/** Полоса второго цвета наискось: справа от слов, на телефоне — под ними. */
function slantOf({ shot, x, y, w, h }: Area): [number, number][] {
  const sheet = SHOTS[shot]
  const [right, bottom] = [sheet.x + sheet.w, sheet.y + sheet.h]
  return shot === 'l'
    // Верх полосы виден только на планшете: там он ровный, а не растворяется
    ? [[x + w * 0.37, -126], [x + w * 0.02, bottom], [right, bottom], [right, -126]]
    : [[sheet.x, y + h * 0.52], [right, y - h * 0.04], [right, bottom], [sheet.x, bottom]]
}

/** Игрушка не помещается в кадр. */
export const closeup: Trick = {
  place: ([map], { x, w, h, floor, s }, cue) => {
    const tall = map!.ratio < 0.85
    // Высокой видно по пояс, широкой — весь перед, а хвост и колёса уходят за край
    const high = tall ? Math.min(h * 1.62, w * 0.98 / map!.ratio) : Math.min(h * 1.28, w * 1.3 / map!.ratio)
    const wide = high * map!.ratio
    const left = cue.faces === 'left' || tall ? x + 6 * s : x + w - wide
    const middle = wide < w ? x + w * 0.53 : left + wide / 2
    return [{ n: 0, x: middle, y: tall ? floor + high * 0.36 + 30 * s : floor - 2 + Math.max(0, high - h * 1.02) - Math.max(0, h - high) * 0.3, w: wide, h: high, tilt: 0, near: 8, up: 0 }]
  },
  back: (tools) => {
    const { pen, at, wall, accent } = tools
    const { x, y, w, h } = at
    flood(tools, wall)
    pen.fillStyle = accent
    pen.fill(poly(slantOf(at)))
    glow(tools, x + w * 0.62, y + h * 0.4, w * 0.6, rgba(white, 0.3), rgba(white, 0))
  },
  cast: (tools) => {
    const { pen, images, toys, accent, scale, at: { s } } = tools
    const toy = mainOf(toys)
    const ink = shade(accent, 0.3, 0.9)
    const dark = silhouette(images[0]!, toy.w, toy.h, css(ink))
    blurred(pen, 15 * s, css(ink, 0.55), scale, () => pen.drawImage(dark, toy.x - toy.w / 2 + 26 * s, toy.y - toy.h + 20 * s, toy.w, toy.h))
    stamp(pen, images[0]!, toy)
  },
  solid: (at) => {
    const [[ax, ay], [bx, by]] = slantOf(at) as [[number, number], [number, number]]
    // Край косой: ступеньками
    return Array.from({ length: 12 }, (_, i) => {
      const [px, py] = [ax + (bx - ax) * i / 12, ay + (by - ay) * i / 12]
      return at.shot === 'l'
        ? { x: px, y: py, w: 2000, h: (by - ay) / 12 }
        : { x: px, y: py, w: (bx - ax) / 12, h: 900 }
    })
  },
  marks: ({ x, y, w, h }) => [[x + w * 0.92, y + h * 0.16], [x + w * 0.1, y + h * 0.9], [x + w * 0.93, y + h * 0.88], [x + w * 0.14, y + h * 0.16]],
}

// ---------- в темноте ----------

function beamOf({ y, w, h, s }: Area, toy: StagedToy, face: readonly [number, number, number]) {
  const r = Math.min(h * 0.33, w * 0.29)
  return { x: toy.x + (face[0] - 0.5) * toy.w, y: Math.max(y + r + 6 * s, toy.y - toy.h + face[1] * toy.h), r }
}

/** Ночь, фонарик выхватил лицо: кто это тут? */
export const torch: Trick = {
  place: ([map], at) => [raised(fit(map!, 0, at.x + at.w * 0.56, at.floor - 2, at.w * 0.8, at.h * 0.9, 8), at, 0, 0.3)],
  back: (tools) => {
    const { at: { x, y, w, h }, edge, wall } = tools
    flood(tools, edge)
    glow(tools, x + w * 0.56, y + h * 0.5, w * 0.7, tone(wall, 0.62, 0.55), tone(wall, 0.62, 0))
  },
  cast: (tools) => {
    const { pen, at, toys, images, wall, accent, cue, scale } = tools
    const { s, x, floor } = at
    const toy = mainOf(toys)
    const light = beamOf(at, toy, focusOf(toy, cue))
    // Вся игрушка — едва видна
    const [dim, own] = sheetCanvas(toy.w * scale, toy.h * scale)
    own.drawImage(images[0]!, 0, 0, dim.width, dim.height)
    own.globalCompositeOperation = 'source-atop'
    own.fillStyle = css(shade(wall, 0.2, 0.9), 0.87)
    own.fillRect(0, 0, dim.width, dim.height)
    footShadow(tools, images[0]!, toy, [4, 6, 20], 0.8)
    stamp(pen, dim, toy)
    // Луч от фонарика к лицу
    const [tx, ty] = [x + at.w * 0.07, floor - 26 * s]
    const turn = Math.atan2(light.y - ty, light.x - tx)
    const far = Math.hypot(light.x - tx, light.y - ty)
    const side = Math.asin(Math.min(0.9, light.r / far))
    const reach = Math.sqrt(Math.max(1, far * far - light.r * light.r))
    const beam = pen.createLinearGradient(tx, ty, light.x, light.y)
    beam.addColorStop(0, 'rgb(255 244 200 / .5)')
    beam.addColorStop(1, 'rgb(255 244 200 / .1)')
    pen.fillStyle = beam
    pen.fill(poly([
      [tx + Math.cos(turn - 1.57) * 17 * s, ty + Math.sin(turn - 1.57) * 17 * s],
      [tx + Math.cos(turn - side) * reach, ty + Math.sin(turn - side) * reach],
      [tx + Math.cos(turn + side) * reach, ty + Math.sin(turn + side) * reach],
      [tx + Math.cos(turn + 1.57) * 17 * s, ty + Math.sin(turn + 1.57) * 17 * s],
    ]))
    // Кружок света: в нём всё как днём
    pen.save()
    pen.shadowColor = 'rgb(255 240 180 / .7)'
    pen.shadowBlur = 40 * s * scale
    pen.fillStyle = accent
    pen.fill(disc(light.x, light.y, light.r))
    pen.restore()
    pen.save()
    pen.clip(disc(light.x, light.y, light.r))
    const spot = pen.createRadialGradient(light.x, light.y, 0, light.x, light.y, light.r)
    spot.addColorStop(0, 'rgb(255 252 232 / .8)')
    spot.addColorStop(1, 'rgb(255 244 200 / .1)')
    pen.fillStyle = spot
    pen.fillRect(light.x - light.r, light.y - light.r, light.r * 2, light.r * 2)
    stamp(pen, images[0]!, toy)
    pen.restore()
    // Сам фонарик
    pen.save()
    pen.translate(tx, ty)
    pen.rotate(turn)
    const body = new Path2D()
    body.roundRect(-112 * s, -15 * s, 84 * s, 30 * s, 8 * s)
    const head = poly([[-32 * s, -15 * s], [-4 * s, -25 * s], [4 * s, -25 * s], [4 * s, 25 * s], [-4 * s, 25 * s], [-32 * s, 15 * s]], 3 * s)
    paper({ pen, scale }, body, '#f4502f', { blur: 14 * s, y: 6 * s, dark: 0.5 })
    paper({ pen, scale }, head, '#ffd300', { blur: 10 * s, y: 4 * s, dark: 0.4 })
    pen.fillStyle = '#fffbe6'
    pen.fillRect(2 * s, -22 * s, 5 * s, 44 * s)
    pen.restore()
  },
  solid: (at, toys, cue) => {
    const toy = mainOf(toys)
    const { x, y, r } = beamOf(at, toy, focusOf(toy, cue))
    return [{ x: x - r, y: y - r, w: r * 2, h: r * 2 }, { x: at.x - 8 * at.s, y: at.floor - 90 * at.s, w: at.w * 0.3, h: 110 * at.s }]
  },
  marks: ({ x, y, w, h }) => [[x + w * 0.94, y + h * 0.84], [x + w * 0.94, y + h * 0.16], [x + w * 0.14, y + h * 0.16]],
}

// ---------- вышел из игры ----------

/** Половина — из квадратиков, половина — настоящая. */
export const pixels: Trick = {
  place: ([map], at) => [raised(fit(map!, 0, at.x + at.w * 0.55, at.floor - 4 * at.s, at.w * 0.8, at.h * 0.86, 8), at, 0, 0.36)],
  back: (tools) => {
    const { pen, at, wall, accent } = tools
    const { x, y, w, h, s } = at
    flood(tools, wall)
    glow(tools, x + w * 0.55, y + h * 0.5, w * 0.7, tone(wall, 1.3, 0.55), tone(wall, 1.3, 0))
    // Сердечки и монетки из старой игры
    const bits: [string[], number, number, string][] = [
      [['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'], 0.86, 0.04, '#ff5b7f'],
      [['.XXX.', 'XX.XX', 'X.X.X', 'XX.XX', '.XXX.'], 0.04, 0.08, accent],
      [['.XXX.', 'XX.XX', 'X.X.X', 'XX.XX', '.XXX.'], 0.16, 0.16, accent],
      [['..X..', '..X..', 'XXXXX', '..X..', '..X..'], 0.94, 0.3, white],
    ]
    const cell = 8.5 * s
    for (const [rows, px, py, color] of bits) {
      pen.fillStyle = color
      rows.forEach((row, v) => [...row].forEach((c, u) => {
        if (c === 'X')
          pen.fillRect(x + px * w + u * cell, y + py * h + v * cell, cell + 0.4, cell + 0.4)
      }))
    }
  },
  cast: (tools) => {
    const { pen, at, toys, images, wall, cue } = tools
    const { s } = at
    const toy = mainOf(toys)
    const cell = Math.max(13 * s, toy.w / 26)
    const [nx, ny] = [Math.ceil(toy.w / cell), Math.ceil(toy.h / cell)]
    const [, own] = sheetCanvas(nx, ny)
    own.drawImage(images[0]!, 0, 0, toy.w / cell, toy.h / cell)
    const { data } = own.getImageData(0, 0, nx, ny)
    const [left, top] = [toy.x - toy.w / 2, toy.y - toy.h]
    // Настоящая — та половина, где лицо
    const flip = focusOf(toy, cue)[0] <= 0.5
    const next = chance(12)
    const steps = Array.from({ length: ny }, () => Math.round((next() - 0.5) * 5))
    const cut = (v: number) => Math.round(nx * 0.5) + steps[v]!
    footShadow(tools, images[0]!, toy, shade(wall, 0.34, 0.85), 0.8)
    pen.save()
    const real = new Path2D()
    for (let v = -1; v <= ny; v++) {
      const c = cut(Math.min(ny - 1, Math.max(0, v))) * cell
      const [yy, hh] = [top + v * cell, cell + 0.6]
      if (flip)
        real.rect(left - cell * 2, yy, toy.w - c + cell * 2, hh)
      else
        real.rect(left + c, yy, toy.w - c + cell * 2, hh)
    }
    pen.clip(real)
    stamp(pen, images[0]!, toy)
    pen.restore()
    for (let v = 0; v < ny; v++) {
      for (let u = 0; u < cut(v); u++) {
        const col = flip ? nx - 1 - u : u
        const i = (v * nx + col) * 4
        if (data[i + 3]! < 110)
          continue
        // Чем дальше от границы, тем охотнее квадратик улетает
        const loose = Math.max(0, 1 - u / (nx * 0.3))
        const fly = next() < loose * 0.62
        const away = fly ? (20 + next() * 90) * s * loose * (flip ? 1 : -1) : 0
        const size = cell * (fly ? 0.55 + next() * 0.4 : 1)
        pen.fillStyle = `rgb(${data[i]} ${data[i + 1]} ${data[i + 2]})`
        pen.fillRect(left + col * cell + away, top + v * cell - (fly ? next() * 50 * s * loose : 0), size + (fly ? 0 : 0.5), size + (fly ? 0 : 0.5))
      }
    }
  },
  solid: ({ x, y, w, h }) => [{ x, y, w, h: h * 0.3 }],
  marks: ({ x, y, w, h }) => [[x + w * 0.94, y + h * 0.84], [x + w * 0.06, y + h * 0.84], [x + w * 0.94, y + h * 0.5]],
}

// ---------- под прожектором ----------

/** Занавес и круг света: премьера. Игрушки встают кучкой. */
export const theatre: Trick = {
  back: (tools) => {
    const { pen, at, edge, toys, scale } = tools
    const { x, w, s, shot, floor, y, h } = at
    const sheet = SHOTS[shot]
    flood(tools, edge)
    // Складки занавеса: у слов почти не видны
    const fold = 62 * s
    for (let fx = sheet.x; fx < sheet.x + sheet.w; fx += fold) {
      const near = Math.min(1, Math.max(0.28, (fx - x + 160 * s) / (300 * s)))
      const g = pen.createLinearGradient(fx, 0, fx + fold, 0)
      g.addColorStop(0, css([0, 0, 0], 0.26 * near))
      g.addColorStop(0.3, css([255, 255, 255], 0.13 * near))
      g.addColorStop(0.62, css([0, 0, 0], 0.03 * near))
      g.addColorStop(1, css([0, 0, 0], 0.26 * near))
      pen.fillStyle = g
      pen.fillRect(fx, sheet.y, fold + 0.5, sheet.h)
    }
    const ground = Math.max(...toys.map(t => t.y)) - 34 * s
    const boards = pen.createLinearGradient(0, ground, 0, ground + 110 * s)
    boards.addColorStop(0, tone(edge, 0.36))
    boards.addColorStop(1, tone(edge, 0.58))
    pen.fillStyle = boards
    pen.fillRect(sheet.x, ground, sheet.w, sheet.h)
    // Луч и круг на занавесе
    const [cx, cy] = [x + w * 0.52, y + h * 0.46]
    const r = Math.min(w * 0.47, h * 0.5)
    const beam = pen.createLinearGradient(x + w * 1.1, y - 260 * s, cx, cy)
    beam.addColorStop(0, 'rgb(255 250 225 / .5)')
    beam.addColorStop(1, 'rgb(255 250 225 / .05)')
    pen.fillStyle = beam
    pen.fill(poly([[x + w * 1.06, y - 300 * s], [x + w * 1.12, y - 290 * s], [cx + r * 0.95, cy + r * 0.3], [cx - r * 0.8, cy - r * 0.6]]))
    blurred(pen, 6 * s, 'rgb(255 250 225 / .8)', scale, () => pen.fill(disc(cx, cy, r)))
    blurred(pen, 7 * s, 'rgb(255 250 225 / .62)', scale, () => {
      pen.beginPath()
      pen.ellipse(cx, floor - 6 * s, r * 1.12, 30 * s, 0, 0, 7)
      pen.fill()
    })
  },
  solid: ({ x, y, w, h }) => {
    const r = Math.min(w * 0.47, h * 0.5)
    return [{ x: x + w * 0.52 - r * 0.98, y: y + h * 0.46 - r, w: r * 1.96, h: r * 2 }]
  },
  marks: ({ x, y, w, h }) => [[x + w * 0.95, y + h * 0.2], [x + w * 0.1, y + h * 0.16], [x + w * 0.95, y + h * 0.82]],
}

// ---------- афиша ----------

function signOf({ x, y, w, h, s }: Area) {
  const r = Math.min(h * 0.475, w * 0.44)
  return { x: x + w * 0.52, y: y + r + 8 * s, r }
}

/** Цирковая афиша: лучи во всю стену и вывеска с лампочками. */
export const marquee: Trick = {
  back: (tools) => {
    const { pen, at, wall, accent, scale } = tools
    const { s } = at
    const sign = signOf(at)
    flood(tools, wall)
    const rays = 30
    pen.fillStyle = tone(wall, 1.13)
    for (let i = 0; i < rays; i += 2) {
      const [a, b] = [i / rays * Math.PI * 2 + 0.05, (i + 1) / rays * Math.PI * 2 + 0.05]
      pen.fill(poly([[sign.x, sign.y], [sign.x + Math.cos(a) * 2400, sign.y + Math.sin(a) * 2400], [sign.x + Math.cos(b) * 2400, sign.y + Math.sin(b) * 2400]]))
    }
    paper({ pen, scale }, disc(sign.x, sign.y, sign.r), shadeHex(accent, 0.8), { blur: 30 * s, y: 10 * s, dark: 0.34 })
    pen.fillStyle = accent
    pen.fill(disc(sign.x, sign.y, sign.r - 25 * s))
    glow({ pen, at }, sign.x, sign.y, sign.r - 25 * s, rgba(white, 0.3), rgba(white, 0))
    const bulbs = Math.round(sign.r * 2 * Math.PI / (40 * s))
    for (let i = 0; i < bulbs; i++) {
      const a = i / bulbs * Math.PI * 2
      const [bx, by] = [sign.x + Math.cos(a) * (sign.r - 12.5 * s), sign.y + Math.sin(a) * (sign.r - 12.5 * s)]
      const halo = pen.createRadialGradient(bx, by, 0, bx, by, 17 * s)
      halo.addColorStop(0, 'rgb(255 250 220 / .95)')
      halo.addColorStop(0.35, 'rgb(255 246 200 / .6)')
      halo.addColorStop(1, 'rgb(255 246 200 / 0)')
      pen.fillStyle = halo
      pen.fillRect(bx - 18 * s, by - 18 * s, 36 * s, 36 * s)
      pen.fillStyle = '#fffdf0'
      pen.fill(disc(bx, by, 6.4 * s))
    }
  },
  solid: (at) => {
    const { x, y, r } = signOf(at)
    return [{ x: x - r * 0.96, y: y - r * 0.9, w: r * 1.92, h: r * 1.8 }]
  },
  marks: (at) => {
    const { x, y, r } = signOf(at)
    return [[x + r * 0.94, y - r * 0.62], [x - r * 0.94, y - r * 0.62], [x + r * 1.02, y + r * 0.5]]
  },
}

// ---------- снежный шар ----------

function globeOf({ x, y, w, h, s }: Area) {
  const r = Math.min(h * 0.42, w * 0.44)
  return { x: x + w * 0.52, y: y + r + 4 * s, r }
}

/** Игрушки внутри стеклянного шара со снегом. */
export const globe: Trick = {
  place: (maps, at) => {
    const { x, y, r } = globeOf(at)
    const ground = y + r * 0.66
    return maps.length === 1
      ? [fit(maps[0]!, 0, x, ground, r * 1.42, r * 1.34, 8)]
      : [fit(maps[0]!, 0, x - r * 0.28, ground + r * 0.06, r * 0.98, r * 1.2, 8), fit(maps[1]!, 1, x + r * 0.44, ground - r * 0.04, r * 0.72, r * 0.98, 5)]
  },
  back: (tools) => {
    const { pen, at, wall, accent, scale } = tools
    const { s, floor } = at
    const { x, y, r } = globeOf(at)
    flood(tools, wall)
    glow(tools, x, y, r * 2, tone(wall, 1.4, 0.6), tone(wall, 1.4, 0))
    // Подставка
    const top = y + r * 0.86
    const base = poly([[x - r * 0.66, top], [x + r * 0.66, top], [x + r * 0.86, floor], [x - r * 0.86, floor]], 12 * s)
    const wood = pen.createLinearGradient(x - r, 0, x + r, 0)
    wood.addColorStop(0, shadeHex(accent, 1.1))
    wood.addColorStop(1, shadeHex(accent, 0.66))
    blurred(pen, 12 * s, css(shade(wall, 0.3, 0.9), 0.6), scale, () => pen.fillRect(x - r * 0.84, floor - 10 * s, r * 1.8, 18 * s))
    paper({ pen, scale }, base, wood, { blur: 14 * s, y: 4 * s, dark: 0.3 })
    pen.save()
    pen.clip(disc(x, y, r))
    const sky = pen.createLinearGradient(0, y - r, 0, y + r)
    sky.addColorStop(0, shadeHex(wall, 0.72))
    sky.addColorStop(1, shadeHex(wall, 1.6))
    pen.fillStyle = sky
    pen.fillRect(x - r, y - r, r * 2, r * 2)
    pen.fillStyle = '#f7faff'
    pen.beginPath()
    pen.ellipse(x - r * 0.3, y + r * 1.02, r * 1.1, r * 0.48, 0, 0, 7)
    pen.ellipse(x + r * 0.5, y + r * 1.05, r, r * 0.46, 0, 0, 7)
    pen.fill()
    pen.restore()
  },
  front: (tools) => {
    const { pen, at } = tools
    const { s, floor } = at
    const { x, y, r } = globeOf(at)
    pen.save()
    pen.clip(disc(x, y, r))
    // Сугроб у ног и снег в воздухе
    pen.fillStyle = '#ffffff'
    pen.beginPath()
    pen.ellipse(x, y + r * 1.0, r * 1.1, r * 0.33, 0, 0, 7)
    pen.fill()
    const next = chance(24)
    for (let i = 0; i < 70; i++) {
      pen.fillStyle = `rgb(255 255 255 / ${0.55 + next() * 0.45})`
      pen.fill(disc(x + (next() * 2 - 1) * r, y + (next() * 2 - 1) * r, (1.6 + next() * 4.2) * s))
    }
    const rim = pen.createRadialGradient(x, y, r * 0.72, x, y, r)
    rim.addColorStop(0, 'rgb(255 255 255 / 0)')
    rim.addColorStop(1, 'rgb(255 255 255 / .5)')
    pen.fillStyle = rim
    pen.fillRect(x - r, y - r, r * 2, r * 2)
    pen.strokeStyle = 'rgb(255 255 255 / .8)'
    pen.lineCap = 'round'
    pen.lineWidth = 13 * s
    pen.beginPath()
    pen.arc(x, y, r * 0.85, -2.8, -2.15)
    pen.stroke()
    pen.beginPath()
    pen.arc(x, y, r * 0.85, -1.98, -1.9)
    pen.stroke()
    pen.restore()
    pen.fillStyle = 'rgb(255 255 255 / .92)'
    pen.textAlign = 'center'
    pen.font = `800 ${30 * s}px "Montserrat Alternates"`
    pen.fillText('Ухтышка', x, floor - (floor - y - r * 0.86) * 0.34)
    pen.textAlign = 'left'
  },
  solid: (at) => {
    const { x, y, r } = globeOf(at)
    return [{ x: x - r, y: y - r, w: r * 2, h: r * 2 }]
  },
  marks: (at) => {
    const { x, y, r } = globeOf(at)
    return [[x + r * 1.02, y - r * 0.6], [x - r * 1.02, y - r * 0.6], [x + r * 1.12, y + r * 0.7]]
  },
}

// ---------- мечта ----------

const cloudOf = ({ x, y, w, h }: Area) => ({ x: x + w * 0.65, y: y + h * 0.35, w: w * 0.68, h: h * 0.66 })

/** Одна игрушка мечтает о другой: облако с мыслью. */
export const dream: Trick = {
  place: (maps, at) => {
    const { x, w, h, floor, s } = at
    const c = cloudOf(at)
    const own = fit(maps[0]!, 0, 0, floor - 2, w * 0.46, h * 0.56, 8)
    const wish = fit(maps[1]!, 1, c.x, 0, c.w * 0.74, c.h * 0.74, 5)
    return [{ ...own, x: x + Math.max(own.w / 2 + 4 * s, w * 0.2) }, { ...wish, y: c.y + wish.h / 2 }]
  },
  back: (tools) => {
    const { pen, at, wall, toys, scale } = tools
    const { s } = at
    flood(tools, wall)
    glow(tools, at.x + at.w * 0.3, at.y + at.h * 0.8, at.w * 0.6, tone(wall, 1.3, 0.5), tone(wall, 1.3, 0))
    const c = cloudOf(at)
    const puffs = [[-0.3, 0.1, 0.22], [-0.12, -0.17, 0.25], [0.14, -0.2, 0.26], [0.33, 0.02, 0.21], [0.2, 0.2, 0.23], [-0.08, 0.22, 0.25], [0, 0, 0.3]] as const
    const cloud = new Path2D()
    for (const [px, py, pr] of puffs)
      cloud.addPath(disc(c.x + px * c.w, c.y + py * c.h, pr * c.w * 0.96))
    // Облако из кругов: тень одна на всех
    const [layer, own] = sheetCanvas(pen.canvas.width, pen.canvas.height)
    own.setTransform(pen.getTransform())
    own.fillStyle = white
    own.fill(cloud)
    const main = mainOf(toys)
    const [hx, hy] = [main.x + main.w * 0.2, main.y - main.h]
    const [ex, ey] = [c.x - c.w * 0.3, c.y + c.h * 0.34]
    own.fill(disc(hx + (ex - hx) * 0.16, hy + (ey - hy) * 0.16 - 12 * s, 11 * s))
    own.fill(disc(hx + (ex - hx) * 0.52, hy + (ey - hy) * 0.52 - 12 * s, 18 * s))
    pen.save()
    pen.setTransform(1, 0, 0, 1, 0, 0)
    pen.shadowColor = css(INK, 0.26)
    pen.shadowBlur = 26 * s * scale
    pen.shadowOffsetY = 10 * s * scale
    pen.drawImage(layer, 0, 0)
    pen.restore()
  },
  cast: (tools) => {
    const { pen, toys, images, wall, scale, at: { s } } = tools
    for (const toy of toys) {
      if (toy.n === 0) {
        footShadow(tools, images[0]!, toy, shade(wall, 0.34, 0.85))
        stamp(pen, images[0]!, toy)
        continue
      }
      pen.save()
      pen.shadowColor = css(INK, 0.2)
      pen.shadowBlur = 14 * s * scale
      pen.shadowOffsetY = 6 * s * scale
      stamp(pen, images[toy.n]!, toy)
      pen.restore()
    }
  },
  solid: (at) => {
    const c = cloudOf(at)
    return [{ x: c.x - c.w * 0.52, y: c.y - c.h * 0.5, w: c.w * 1.04, h: c.h }]
  },
  marks: ({ x, y, w, h }) => [[x + w * 0.9, y + h * 0.86], [x + w * 0.7, y + h * 0.9], [x + w * 0.1, y + h * 0.2]],
}

// ---------- качели ----------

const boardOf = ({ x, w, h, floor }: Area) => ({ x: x + w * 0.51, y: floor - h * 0.2, half: w * 0.48, turn: -9 })

/** Доска на бревне: маленький перевесил большого. */
export const seesaw: Trick = {
  place: (maps, at) => {
    const b = boardOf(at)
    const turn = b.turn * Math.PI / 180
    const sit = (map: typeof maps[number], n: number, along: number, wide: number, high: number) => {
      const toy = fit(map, n, 0, 0, wide, high, n ? 5 : 8)
      const [px, py] = [b.x + Math.cos(turn) * along, b.y + Math.sin(turn) * along]
      // Поворот вокруг середины: ноги остаются на доске
      const [cx, cy] = [px + Math.sin(turn) * toy.h / 2, py - Math.cos(turn) * toy.h / 2]
      return { ...toy, x: cx, y: cy + toy.h / 2, tilt: b.turn }
    }
    return [sit(maps[0]!, 0, -b.half * 0.58, at.w * 0.38, at.h * 0.5), sit(maps[1]!, 1, b.half * 0.52, at.w * 0.48, at.h * 0.56)]
  },
  back: (tools) => {
    const { pen, at, wall, accent, scale } = tools
    const { s, floor, x, y, w, h } = at
    const b = boardOf(at)
    flood(tools, wall)
    glow(tools, x + w * 0.5, y + h * 0.45, w * 0.7, tone(wall, 1.35, 0.6), tone(wall, 1.35, 0))
    blurred(pen, 12 * s, css(shade(wall, 0.3, 0.9), 0.55), scale, () => {
      pen.beginPath()
      pen.ellipse(b.x + 12 * s, floor, b.half * 0.9, 11 * s, 0, 0, 7)
      pen.fill()
    })
    const log = new Path2D()
    log.arc(b.x, floor, floor - b.y - 4 * s, Math.PI, 0)
    log.closePath()
    const wood = pen.createLinearGradient(b.x - 100 * s, 0, b.x + 100 * s, 0)
    wood.addColorStop(0, shadeHex(accent, 0.8))
    wood.addColorStop(1, shadeHex(accent, 0.56))
    paper({ pen, scale }, log, wood, { blur: 14 * s, y: 4 * s, dark: 0.3 })
    pen.save()
    pen.translate(b.x, b.y)
    pen.rotate(b.turn * Math.PI / 180)
    const board = new Path2D()
    board.roundRect(-b.half, -2 * s, b.half * 2, 24 * s, 12 * s)
    paper({ pen, scale }, board, accent, { blur: 16 * s, y: 9 * s, dark: 0.34 })
    pen.fillStyle = shadeHex(accent, 0.84)
    pen.beginPath()
    pen.roundRect(-b.half, 12 * s, b.half * 2, 10 * s, [0, 0, 10 * s, 10 * s])
    pen.fill()
    pen.restore()
  },
  cast: (tools) => {
    const { pen, toys, images, wall, scale, at: { s } } = tools
    for (const toy of [...toys].sort((a, b) => a.near - b.near)) {
      pen.save()
      pen.shadowColor = css(shade(wall, 0.3, 0.9), 0.4)
      pen.shadowBlur = 16 * s * scale
      pen.shadowOffsetX = 6 * s * scale
      pen.shadowOffsetY = 6 * s * scale
      stamp(pen, images[toy.n]!, toy)
      pen.restore()
    }
  },
  solid: (at) => {
    const b = boardOf(at)
    return [{ x: b.x - b.half, y: b.y - 20 * at.s, w: b.half * 2, h: 110 * at.s }]
  },
  marks: ({ x, y, w, h }) => [[x + w * 0.14, y + h * 0.16], [x + w * 0.93, y + h * 0.84], [x + w * 0.36, y + h * 0.14]],
}

// ---------- ку-ку ----------

function hillOf({ shot, x, y, w, h }: Area) {
  return shot === 'l'
    ? { x: x + w * 0.58, y: y + h * 1.62, rx: w * 0.82, ry: h * 0.98 }
    : { x: x + w * 0.5, y: y + h * 1.9, rx: w * 0.95, ry: h * 1.24 }
}

/** Из-за холма видны только макушки: прячутся, но не очень. */
export const peek: Trick = {
  place: (maps, at) => {
    const hill = hillOf(at)
    const n = maps.length
    const sizes = maps.map((m, i) => Math.sqrt((i === 0 ? 1.3 : 1) / m.ratio))
    const wide = sizes.reduce((sum, v, i) => sum + v * maps[i]!.ratio * (i ? 0.84 : 1), 0)
    const k = Math.min(at.w * 1.02 / wide, at.h * 0.98 / Math.max(...sizes))
    // Главная — в середине, остальные по бокам
    const order = [[0], [0, 1], [1, 0, 2], [1, 0, 2, 3]][n - 1]!
    let left = at.x + at.w * 0.52 - wide * k / 2
    return order.map((i, place) => {
      const th = sizes[i]! * k
      const tw = th * maps[i]!.ratio
      const cx = left + tw / 2
      left += tw * 0.84
      const edge = hill.y - hill.ry * Math.sqrt(Math.max(0, 1 - ((cx - hill.x) / hill.rx) ** 2))
      return { n: i, x: cx, y: edge + th * (i ? 0.36 : 0.3), w: tw, h: th, tilt: n === 1 ? -5 : (place - (n - 1) / 2) * 6, near: i === 0 ? 8 : 5 - i, up: 0 }
    })
  },
  back: (tools) => {
    const { at: { x, y, w, h }, wall } = tools
    flood(tools, wall)
    glow(tools, x + w * 0.55, y + h * 0.6, w * 0.7, tone(wall, 1.4, 0.65), tone(wall, 1.4, 0))
  },
  cast: (tools) => {
    const { pen, toys, images, wall, scale, at: { s } } = tools
    for (const toy of [...toys].sort((a, b) => a.near - b.near)) {
      pen.save()
      pen.shadowColor = css(shade(wall, 0.3, 0.9), 0.35)
      pen.shadowBlur = 18 * s * scale
      pen.shadowOffsetX = 8 * s * scale
      stamp(pen, images[toy.n]!, toy)
      pen.restore()
    }
  },
  front: (tools) => {
    const { pen, at, accent, scale } = tools
    const { s } = at
    const hill = hillOf(at)
    const shape = new Path2D()
    shape.ellipse(hill.x, hill.y, hill.rx, hill.ry, 0, 0, Math.PI * 2)
    paper({ pen, scale }, shape, accent, { blur: 26 * s, y: -6 * s, dark: 0.34 })
    // Трава по гребню
    const next = chance(41)
    pen.strokeStyle = shadeHex(accent, 0.84)
    pen.lineCap = 'round'
    pen.lineWidth = 5 * s
    for (let i = 0; i < 26; i++) {
      const a = -Math.PI * (0.16 + next() * 0.68)
      const k = 0.9 - next() * 0.12
      const [gx, gy] = [hill.x + Math.cos(a) * hill.rx * k, hill.y + Math.sin(a) * hill.ry * k]
      pen.beginPath()
      pen.moveTo(gx - 6 * s, gy)
      pen.lineTo(gx - 9 * s, gy - 13 * s)
      pen.moveTo(gx, gy)
      pen.lineTo(gx, gy - 18 * s)
      pen.moveTo(gx + 6 * s, gy)
      pen.lineTo(gx + 9 * s, gy - 12 * s)
      pen.stroke()
    }
  },
  solid: (at) => {
    const hill = hillOf(at)
    return Array.from({ length: 12 }, (_, i) => {
      const t = (i + 0.5) / 12 * 2 - 1
      const top = hill.y - hill.ry * Math.sqrt(1 - t * t)
      return { x: hill.x + t * hill.rx - hill.rx / 12, y: top, w: hill.rx / 6, h: 500 }
    })
  },
  marks: ({ x, y, w, h }) => [[x + w * 0.9, y + h * 0.16], [x + w * 0.12, y + h * 0.18], [x + w * 0.92, y + h * 0.86]],
}
