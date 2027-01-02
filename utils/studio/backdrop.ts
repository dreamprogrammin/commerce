import type { Shot, StageSet } from './sets'
import type { Staged, StagedToy } from './stage'
import type { Hush, Ramp, Rgb } from './tint'
import { posterInk } from '@/utils/bannerPoster'
import { blurred, chance, css, litToy, loadPicture, sheetCanvas, silhouette, stamp } from './brush'
import { CLAY, setFiles, SHOTS } from './sets'
import { arcCircle } from './stage'
import { clayRamp, ladder, mix, parseHex, recolor, recolorWall, shade, shadeHex } from './tint'
import { trickOf } from './tricks'
import { areaOf, footShadow } from './tricks/kit'

/**
 * Лист сцены: стена, декорации, игрушки с тенями — всё, кроме слов и наклейки.
 * Лист уходит на сайт одной картинкой, поэтому тени и отражения здесь настоящие,
 * нарисованные, а не из стилей.
 */

/** Цвета баннера: стена и второй цвет. */
export interface StageColors { wall: string, accent: string }

export interface StageArt { set: StageSet, colors: StageColors, toys: readonly CanvasImageSource[] }

/** Каким станет край листа: дальше него сайт продолжает баннер этим цветом. */
export function edgeColor(set: StageSet, wall: string): string {
  return set.edge ? shadeHex(wall, set.edge, 0.95) : set.wall === 'night' ? shadeHex(wall, 0.5, 0.9) : wall
}

// ---------- стена ----------

function paintWall(pen: CanvasRenderingContext2D, set: StageSet, shot: Shot, { wall, accent }: StageColors) {
  const { x, y, w, h } = SHOTS[shot]
  const down = pen.createLinearGradient(0, y, 0, y + h)
  if (set.wall === 'night') {
    down.addColorStop(0, shadeHex(wall, 0.40, 0.85))
    down.addColorStop(0.42, shadeHex(wall, 0.56, 0.95))
    down.addColorStop(0.80, shadeHex(wall, 0.84))
    down.addColorStop(1, shadeHex(wall, 0.95))
  }
  else if (set.wall === 'sky') {
    down.addColorStop(0, shadeHex(wall, 0.94))
    down.addColorStop(0.45, wall)
    down.addColorStop(0.82, shadeHex(wall, 1.42))
    down.addColorStop(1, shadeHex(wall, 1.55))
  }
  else {
    down.addColorStop(0, wall)
    down.addColorStop(1, wall)
  }
  pen.fillStyle = down
  pen.fillRect(x, y, w, h)
  if (set.wall !== 'night')
    return

  // Зарево за игрушками и звёзды: у слов они мелкие
  const [gx, gy, gr] = shot === 'l' ? [1010, 470, 760] : [179, 430, 330]
  const glow = pen.createRadialGradient(gx, gy, 0, gx, gy, gr)
  const warm = set.art === 'part' ? mix(parseHex(accent), [255, 214, 150], 0.45) : shade(wall, 1.45)
  glow.addColorStop(0, css(warm, 0.62))
  glow.addColorStop(0.5, css(warm, 0.2))
  glow.addColorStop(1, css(warm, 0))
  pen.fillStyle = glow
  pen.fillRect(x, y, w, h)
  const next = chance(shot === 'l' ? 11 : 23)
  const dot = shot === 'l' ? 1 : 0.62
  for (let i = 0; i < (shot === 'l' ? 230 : 150); i++) {
    const [sx, sy] = [x + next() * w, y + next() ** 1.25 * h * 0.86]
    pen.fillStyle = `rgb(255 255 255 / ${(0.25 + next() * 0.6).toFixed(2)})`
    pen.beginPath()
    pen.arc(sx, sy, (0.7 + next() * 1.1) * dot, 0, 7)
    pen.fill()
  }
  for (let i = 0; i < 16; i++) {
    const [sx, sy, r] = [x + next() * w, y + next() * h * 0.62, (7 + next() * 9) * dot]
    const star = pen.createRadialGradient(sx, sy, 0, sx, sy, r)
    star.addColorStop(0, 'rgb(255 255 255 / .95)')
    star.addColorStop(0.16, 'rgb(255 255 255 / .5)')
    star.addColorStop(1, 'rgb(255 255 255 / 0)')
    pen.fillStyle = star
    pen.fillRect(sx - r, sy - r, r * 2, r * 2)
  }
}

/** Большой круг второго цвета и полосы в тон по обе стороны от его края. */
function paintArc(pen: CanvasRenderingContext2D, { shot, room }: Staged, { wall, accent }: StageColors) {
  const { x: cx, y: cy, r } = arcCircle(shot, room)
  const rings = (color: string, ox: number, oy: number, from: number, step: number, wide: number, count: number) => {
    pen.strokeStyle = color
    pen.lineWidth = wide
    for (let i = 0; i < count; i++) {
      pen.beginPath()
      pen.arc(ox, oy, from + i * step, 0, 7)
      pen.stroke()
    }
  }
  const s = shot === 'l' ? 1 : 0.5
  rings(shadeHex(wall, 0.93, 1.02), shot === 'l' ? 40 : -20, shot === 'l' ? 640 : 40, 180 * s, 150 * s, 62 * s, 4)
  pen.fillStyle = accent
  pen.beginPath()
  pen.arc(cx, cy, r, 0, 7)
  pen.fill()
  pen.save()
  pen.clip()
  rings(posterInk(accent) === 'light' ? shadeHex(accent, 0.94) : shadeHex(accent, 0.965, 1.08), cx + r * 0.62, cy + r * 0.7, 120 * s, 150 * s, 62 * s, 5)
  pen.restore()
}

/** Золотые искры у ног: гуще к полу, мельче вверх. */
function paintSparks(pen: CanvasRenderingContext2D, shot: Shot, floor: number) {
  const next = chance(shot === 'l' ? 41 : 43)
  const [cx, wide, s] = shot === 'l' ? [960, 520, 1] : [179, 250, 0.6]
  const gold: Rgb[] = [[255, 226, 140], [255, 200, 84], [255, 246, 214]]
  for (let i = 0; i < 620; i++) {
    const t = next() + next() - 1
    const up = next() ** 3 * 150 * (1 - t * t * 0.7)
    const [px, py, r] = [cx + t * wide, floor + 26 * s - up * s + next() * 16 * s, (0.5 + next() ** 2 * 2.4) * s]
    pen.fillStyle = css(gold[Math.floor(next() * 3)]!, 0.35 + next() * 0.65)
    pen.beginPath()
    pen.arc(px, py, r, 0, 7)
    pen.fill()
  }
  for (let i = 0; i < 9; i++) {
    const [px, py, r] = [cx + (next() * 2 - 1) * wide * 0.8, floor + (10 - next() * 70) * s, (12 + next() * 20) * s]
    const star = pen.createRadialGradient(px, py, 0, px, py, r)
    star.addColorStop(0, 'rgb(255 250 226 / .95)')
    star.addColorStop(0.2, 'rgb(255 224 140 / .45)')
    star.addColorStop(1, 'rgb(255 210 110 / 0)')
    pen.fillStyle = star
    pen.fillRect(px - r, py - r, r * 2, r * 2)
    pen.fillStyle = 'rgb(255 252 236 / .9)'
    for (const [rx, ry] of [[r * 0.95, r * 0.035], [r * 0.035, r * 0.95]]) {
      pen.beginPath()
      pen.ellipse(px, py, rx!, ry!, 0, 0, 7)
      pen.fill()
    }
  }
}

function paintSnowfall(pen: CanvasRenderingContext2D, shot: Shot) {
  const { x, y, w, h } = SHOTS[shot]
  const next = chance(shot === 'l' ? 5 : 6)
  const s = shot === 'l' ? 1 : 0.62
  for (let i = 0; i < (shot === 'l' ? 260 : 170); i++) {
    const near = next() ** 3
    pen.fillStyle = `rgb(255 255 255 / ${(0.35 + next() * 0.5 - near * 0.2).toFixed(2)})`
    pen.beginPath()
    pen.arc(x + next() * w, y + next() * h * 0.9, (1.1 + near * 5) * s, 0, 7)
    pen.fill()
  }
}

// ---------- игрушка ----------

interface Dark { ink: Rgb, floor: number, wall: number }

/** Тень на полу и на стене: лампа слева сверху, как на снимках сцен. */
function paintShadows(pen: CanvasRenderingContext2D, image: CanvasImageSource, toy: StagedToy, set: StageSet, shot: Shot, { ink, floor, wall }: Dark, scale: number) {
  const { x, y, w, h, up } = toy
  const s = shot === 'l' ? 1 : 0.5
  const shape = silhouette(image, w, h, css(ink))
  if (wall > 0) {
    blurred(pen, 15 * s, css(ink, wall), scale, () => pen.drawImage(shape, x - w / 2 + 66 * s, y - h + 24 * s, w, h))
  }
  const flat = (squash: number, lean: number, blur: number, alpha: number, wide = 1) => blurred(pen, blur * s, css(ink, alpha), scale, () => {
    pen.transform(1, 0, -lean, squash, x, y - 2 * s)
    pen.drawImage(shape, -w / 2 * wide, -h, w * wide, h)
  })
  if (up > 0) {
    // Летит: тень одна, мягкая и далеко внизу
    blurred(pen, 16 * s, css(ink, floor * 0.6), scale, () => {
      pen.beginPath()
      pen.ellipse(x + 20 * s, y, w * 0.36, 11 * s, 0, 0, 7)
      pen.fillStyle = css(ink)
      pen.fill()
    })
    return
  }
  flat(0.16, 0.75, 9, floor * 0.62)
  flat(0.05, 0.1, 5, floor)
  // Вплотную под ногами — самая тёмная
  blurred(pen, 4 * s, css(ink, floor * 0.9), scale, () => {
    pen.beginPath()
    pen.rect(x - w / 2, y - h * 0.02 - 3 * s, w, h * 0.02 + 3 * s)
    pen.clip()
    pen.drawImage(shape, x - w / 2, y - h, w, h)
  })
}

/** Отражение в блестящем полу: перевёрнутая игрушка тает книзу. */
function paintMirror(pen: CanvasRenderingContext2D, image: CanvasImageSource, { x, y, w, h }: StagedToy, scale: number) {
  const deep = h * 0.4
  const [canvas, own] = sheetCanvas(w * scale, deep * scale)
  own.scale(scale, scale)
  own.translate(0, h)
  own.scale(1, -1)
  own.drawImage(image, 0, 0, w, h)
  own.setTransform(scale, 0, 0, scale, 0, 0)
  const fade = own.createLinearGradient(0, 0, 0, deep)
  fade.addColorStop(0, 'rgb(0 0 0 / .34)')
  fade.addColorStop(1, 'rgb(0 0 0 / 0)')
  own.globalCompositeOperation = 'destination-in'
  own.fillStyle = fade
  own.fillRect(0, 0, w, deep)
  pen.drawImage(canvas, x - w / 2, y - 3, w, deep)
}

// ---------- лист ----------

/** Какими цветами красить снимок. */
function rampOf(set: StageSet, shot: Shot, { wall, accent }: StageColors): Ramp | null {
  if (set.art === 'whole')
    return clayRamp(wall, set.mid[shot])
  if (set.paint === 'accent')
    return ladder([[0, shade(accent, 0.2, 0.5)], [60, shade(accent, 0.46, 0.8)], [128, shade(accent, 0.86)], [176, parseHex(accent)], [255, shade(accent, 1.72)]])
  if (set.paint === 'white')
    return ladder([[0, shade(wall, 0.7)], [120, shade(wall, 1.36)], [190, shade(wall, 1.66)], [238, shade(wall, 1.9)], [255, [255, 255, 255]]])
  return set.paint ? ladder(CLAY[set.paint]) : null
}

/**
 * Белые слова слайда и карточки ложатся на левую часть снимка. Светлое под ними —
 * бордюр трассы, кубики пола — приглушаем до цвета стены, к игрушкам и к низу
 * всё снова как снято. На телефоне слова наверху, там пусто.
 */
export function hushOf(set: StageSet, shot: Shot, wall: string, width: number, height: number): Hush | undefined {
  if (!set.busy || shot === 's' || posterInk(wall) === 'dark')
    return
  const { x, y, w, h } = SHOTS[shot]
  const slope = (length: number, from: number, size: number, full: number, none: number) =>
    Float32Array.from({ length }, (_, i) => {
      const t = Math.min(1, Math.max(0, (none - from - (i + 0.5) / length * size) / (none - full)))
      return t * t * (3 - 2 * t)
    })
  return { from: set.mid[shot] + 5, across: slope(width, x, w, 590, 730), down: slope(height, y, h, 468, 540) }
}

/** Последние перекрашенные снимки: пока двигают игрушку, сцена и цвет те же. */
const painted = new Map<string, HTMLCanvasElement>()
const KEEP = 8

async function paintPicture(pen: CanvasRenderingContext2D, url: string, set: StageSet, shot: Shot, colors: StageColors, scale: number) {
  const picture = await loadPicture(url)
  const { x, y, w, h } = SHOTS[shot]
  const ramp = rampOf(set, shot, colors)
  if (!ramp)
    return pen.drawImage(picture, x, y, w, h)
  const key = [url, colors.wall, colors.accent, scale].join()
  let ready = painted.get(key)
  if (!ready) {
    const [canvas, own] = sheetCanvas(w * scale, h * scale)
    own.drawImage(picture, 0, 0, canvas.width, canvas.height)
    const pixels = own.getImageData(0, 0, canvas.width, canvas.height)
    if (set.art === 'whole')
      recolorWall(pixels.data, canvas.width, ramp, Math.round(canvas.width / 90), hushOf(set, shot, colors.wall, canvas.width, canvas.height))
    else
      recolor(pixels.data, ramp)
    own.putImageData(pixels, 0, 0)
    ready = canvas
    painted.set(key, canvas)
    if (painted.size > KEEP)
      painted.delete(painted.keys().next().value!)
  }
  pen.drawImage(ready, x, y, w, h)
}

/**
 * Кверху лист становится ровным: под шапкой сайта его продолжает цвет баннера.
 * Бока растворяет сам сайт (`.bp__sheet` в Poster.vue) — и только там, где экран
 * шире листа.
 */
function fadeTop(pen: CanvasRenderingContext2D, shot: Shot, edge: string) {
  if (shot === 's')
    return
  const { x, y, w } = SHOTS[shot]
  const fade = pen.createLinearGradient(0, y, 0, y + 90)
  fade.addColorStop(0, css(parseHex(edge)))
  fade.addColorStop(1, css(parseHex(edge), 0))
  pen.fillStyle = fade
  pen.fillRect(x, y, w, 90)
}

/** И слева тоже: у приёма пол и дома тянутся под слова, а край листа на мелком слайде виден. */
function fadeLeft(pen: CanvasRenderingContext2D, shot: Shot, edge: string) {
  if (shot === 's')
    return
  const { x, y, h } = SHOTS[shot]
  const fade = pen.createLinearGradient(x, 0, x + 190, 0)
  fade.addColorStop(0, css(parseHex(edge)))
  fade.addColorStop(1, css(parseHex(edge), 0))
  pen.fillStyle = fade
  pen.fillRect(x, y, 190, h)
}

/** Нарисовать лист. `scale` — пикселей в точке. */
export async function paintStage(staged: Staged, { set, colors, toys }: StageArt, scale: number): Promise<HTMLCanvasElement> {
  const { shot } = staged
  const { x, y, w, h } = SHOTS[shot]
  const files = setFiles(set, shot)
  // Снимки — заранее: пока грузится второй, первый уже нельзя показать без него
  if (files)
    await Promise.all([files.base, files.front].map(url => url && loadPicture(url)))

  const [canvas, pen] = sheetCanvas(w * scale, h * scale)
  pen.scale(scale, scale)
  pen.translate(-x, -y)
  const trick = trickOf(set.id)
  if (trick) {
    const near = [...staged.toys].filter(t => !t.ghost).sort((a, b) => a.near - b.near)
    const edge = edgeColor(set, colors.wall)
    const tools = { pen, at: areaOf(shot, staged.room), scale, ...colors, edge, toys: staged.toys, images: toys, maps: staged.maps, cue: staged.cue }
    trick.back(tools)
    if (trick.cast) {
      trick.cast(tools)
    }
    else {
      const ink = shade(colors.wall, 0.34, 0.85)
      for (const toy of near) {
        const image = litToy(toys[toy.n]!, toy, ink, 0.2, scale)
        footShadow(tools, image, toy, ink)
        stamp(pen, image, toy)
      }
    }
    trick.front?.(tools)
    fadeTop(pen, shot, edge)
    fadeLeft(pen, shot, edge)
    return canvas
  }
  if (set.art !== 'whole')
    paintWall(pen, set, shot, colors)
  if (set.id === 'arc')
    paintArc(pen, staged, colors)
  if (files)
    await paintPicture(pen, files.base, set, shot, colors, scale)

  // Тень — тёмный тон того, на чём стоят
  const ground = set.id === 'arc' ? colors.accent : set.paint === 'sand' ? '#c98a45' : set.id === 'planet' ? colors.accent : set.id === 'snow' ? shadeHex(colors.wall, 1.3, 0.6) : colors.wall
  const dark: Dark = {
    ink: shade(ground, 0.34, 0.85),
    floor: set.front ? 0.34 : set.mirror ? 0.5 : 0.62,
    wall: set.stand === 'own' ? 0.3 : 0,
  }
  const list = [...staged.toys].sort((a, b) => a.near - b.near)
  const images = new Map(list.map(toy => [toy, litToy(toys[toy.n]!, toy, dark.ink, set.wall === 'night' ? 0.42 : 0.24, scale)]))
  if (set.id === 'stars')
    paintSparks(pen, shot, Math.max(...list.map(t => t.y)))
  for (const toy of list) {
    const image = images.get(toy)!
    if (set.mirror)
      paintMirror(pen, image, toy, scale)
    paintShadows(pen, image, toy, set, shot, dark, scale)
    stamp(pen, image, toy)
  }
  if (files?.front)
    await paintPicture(pen, files.front, set, shot, colors, scale)
  if (set.id === 'snow')
    paintSnowfall(pen, shot)
  fadeTop(pen, shot, edgeColor(set, colors.wall))
  return canvas
}
