import type { Pixels } from './cutout'
import type { Scene, SceneId } from './scene'
import { posterInk, posterStickerScale } from '@/utils/bannerPoster'
import { SPECS } from './scene'

/**
 * Баннер на холсте — по той же раскладке, что и на сайте. Нужен картинкам
 * (пост, Stories, листовка) и роботу: свою работу он смотрит глазами.
 */

export const POSTER_FONT = '"Onest Poster"'
const LOGO_FONT = '"Montserrat Alternates"'
const INK = '#17181c'

export interface SceneArt {
  bg: string
  /** Игрушка, а у баннера со сценой — готовый лист. */
  toy: CanvasImageSource
  /** Знак бренда. */
  logo?: CanvasImageSource | null
  /** Клетки кода для листовки. */
  code?: boolean[][] | null
  /** Строка на белой полосе листовки. */
  foot?: string
}

/** Поле вокруг сцены: у слайда цвет идёт во всю ширину экрана. */
export const FRAMES: Partial<Record<SceneId, [left: number, top: number, right: number, bottom: number]>> = {
  'hero-s': [16, 0, 16, 0],
  'hero-m': [32, 30, 32, 0],
  'hero-l': [47, 73, 47, 0],
}

/** Дождаться шрифтов: без них холст молча пишет чужими буквами. */
export async function posterFonts(): Promise<void> {
  const loaded = await Promise.all([
    document.fonts.load(`800 40px ${POSTER_FONT}`, 'Ухтышка 0₸'),
    document.fonts.load(`800 40px ${LOGO_FONT}`, 'Ухтышка'),
  ])
  if (!loaded[0]?.length)
    throw new Error('шрифт баннера не загрузился')
}

let ruler: CanvasRenderingContext2D | null = null

/** Ширина строки в долях размера букв. */
export function measurePhrase(text: string): number {
  ruler ??= document.createElement('canvas').getContext('2d')!
  ruler.font = `800 100px ${POSTER_FONT}`
  return ruler.measureText(text).width / 100
}

export function toCanvas({ data, width, height }: Pixels): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d', { willReadFrequently: true })!.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0)
  return canvas
}

export const fromCanvas = (canvas: HTMLCanvasElement): Pixels => canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, canvas.width, canvas.height)

/** Нарисовать. `scale` — сколько пикселей в точке сцены. */
export function paintScene(canvas: HTMLCanvasElement, scene: Scene, art: SceneArt, scale = 1): void {
  const [left, top, right, bottom] = FRAMES[scene.id] ?? [0, 0, 0, 0]
  canvas.width = Math.round((scene.w + left + right) * scale)
  canvas.height = Math.round((scene.h + top + bottom) * scale)
  const pen = canvas.getContext('2d')!
  const light = posterInk(art.bg) === 'light'
  const ink = light ? '#fff' : INK
  pen.imageSmoothingQuality = 'high'
  pen.fillStyle = art.bg
  pen.fillRect(0, 0, canvas.width, canvas.height)
  pen.scale(scale, scale)
  pen.translate(left, top)

  // Лист со сценой уже с тенями
  if (scene.toys)
    pen.drawImage(art.toy, scene.toy.x - scene.toy.w / 2, scene.toy.y - scene.toy.h / 2, scene.toy.w, scene.toy.h)
  else
    paintToy(pen, scene, art.toy, scale, light)

  if (scene.plate) {
    const { x, y, w, h, name } = scene.plate
    pen.fillStyle = '#fff'
    pen.beginPath()
    pen.roundRect(x, y, w, h, h * 0.27)
    pen.fill()
    if (name)
      write(pen, { text: name, x: x + h * 0.36, y: y + h * 0.67, size: h * 0.49, track: -0.01 }, INK)
    else if (art.logo)
      pen.drawImage(art.logo, x + h * 0.3, y + h * 0.2, w - h * 0.6, h * 0.6)
  }
  for (const line of scene.lines)
    write(pen, line, ink)
  if (scene.pill) {
    const { x, y, w, h, text, size } = scene.pill
    pen.fillStyle = '#fff'
    pen.beginPath()
    pen.roundRect(x, y, w, h, h / 2)
    pen.fill()
    write(pen, { text, x: x + (h === 46 ? 22 : 13), y: y + h / 2 + size * 0.36, size, track: -0.01 }, INK)
  }
  const { band, brand } = SPECS[scene.id]
  if (band)
    paintBand(pen, scene, art)
  else if (brand)
    paintLogo(pen, ...brand, ink)
  if (scene.sticker)
    paintSticker(pen, scene, art.bg, scale)
}

function write(pen: CanvasRenderingContext2D, { text, x, y, size, track }: Scene['lines'][number], color: string) {
  pen.font = `800 ${size}px ${POSTER_FONT}`
  pen.letterSpacing = `${(size * track).toFixed(2)}px`
  pen.fillStyle = color
  pen.fillText(text, x, y)
  pen.letterSpacing = '0px'
}

/**
 * Игрушка и двойная тень, как от лампы. Для тени сама игрушка рисуется далеко
 * за краем, на холст попадает только тень: так умеют все браузеры.
 */
function paintToy(pen: CanvasRenderingContext2D, { toy, h: height, id }: Scene, image: CanvasImageSource, scale: number, light: boolean) {
  const stamp = (shift: number) => {
    pen.save()
    pen.translate(toy.x - shift, toy.y)
    pen.rotate(toy.tilt * Math.PI / 180)
    pen.drawImage(image, -toy.w / 2, -toy.h / 2, toy.w, toy.h)
    pen.restore()
  }
  const site = id.startsWith('hero') || id.startsWith('card')
  const s = site ? { 'hero-s': 13, 'hero-m': 18, 'hero-l': 24, 'card-s': 8, 'card-m': 10 }[id as 'hero-s'] : height * 0.024
  for (const [dx, dy, blur, alpha] of [[1, 0.85, 0.18, light ? 0.22 : 0.18], [1.7, 1.6, 1.3, 0.1]] as const) {
    pen.save()
    pen.shadowColor = `rgb(0 0 0 / ${alpha})`
    pen.shadowBlur = s * blur * 2 * scale
    pen.shadowOffsetX = (s * dx + 9000) * scale
    pen.shadowOffsetY = s * dy * scale
    stamp(9000)
    pen.restore()
  }
  stamp(0)
}

function paintSticker(pen: CanvasRenderingContext2D, { sticker, spot }: Scene, bg: string, scale: number) {
  const { d, top, big } = sticker!
  const red = bg.toLowerCase() === '#ffd300'
  pen.save()
  pen.translate(spot.x, spot.y)
  pen.shadowColor = 'rgb(0 0 0 / .22)'
  // Тень холст считает в пикселях, а не в точках сцены
  pen.shadowBlur = d * 0.12 * scale
  pen.shadowOffsetX = d * 0.04 * scale
  pen.shadowOffsetY = d * 0.06 * scale
  pen.fillStyle = '#fff'
  pen.beginPath()
  pen.arc(0, 0, d / 2, 0, 7)
  pen.fill()
  pen.shadowColor = 'transparent'
  pen.fillStyle = red ? '#e3262e' : '#ffd300'
  pen.beginPath()
  pen.arc(0, 0, d * 0.45, 0, 7)
  pen.fill()
  pen.fillStyle = red ? '#fff' : INK
  pen.textAlign = 'center'
  const size = d * posterStickerScale(big)
  pen.font = `800 ${d * 0.122}px ${POSTER_FONT}`
  pen.fillText(top, 0, -size * 0.42)
  pen.font = `800 ${size}px ${POSTER_FONT}`
  pen.letterSpacing = `${(-0.03 * size).toFixed(2)}px`
  pen.fillText(big, 0, size * 0.62)
  pen.restore()
  pen.letterSpacing = '0px'
}

function paintLogo(pen: CanvasRenderingContext2D, size: number, x: number, y: number, color: string) {
  pen.font = `800 ${size}px ${LOGO_FONT}`
  pen.fillStyle = color
  pen.fillText('Ухтышка', x, y)
}

/** Низ листовки: знак магазина, адрес сайта и код, который ведёт к игрушке. */
function paintBand(pen: CanvasRenderingContext2D, { w, h }: Scene, { code, foot }: SceneArt) {
  const top = h - 540
  pen.fillStyle = '#fff'
  // С запасом: обрезка листовки не должна оставить цветную нитку по краю
  pen.fillRect(-10, top, w + 20, 560)
  paintLogo(pen, 118, 170, top + 190, INK)
  write(pen, { text: 'uhti.kz', x: 170, y: top + 310, size: 84, track: -0.02 }, INK)
  if (foot)
    write(pen, { text: foot, x: 170, y: top + 392, size: 50, track: -0.01 }, INK)
  if (!code?.length)
    return
  const cell = Math.floor(330 / code.length)
  const x = w - 170 - cell * code.length
  code.forEach((row, j) => row.forEach((on, i) => on && pen.fillRect(x + i * cell, top + 86 + j * cell, cell, cell)))
}

/** Холст → файл. */
export function toBlob(canvas: HTMLCanvasElement, type: 'image/webp' | 'image/png' | 'image/jpeg', quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('картинка не сохранилась')), type, quality)
  })
}
