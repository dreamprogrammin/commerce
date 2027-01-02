import type { StagedToy } from './stage'
import type { Rgb } from './tint'

/** Кисти студии: чем рисуют и стены сцен (`backdrop.ts`), и приёмы (`tricks/`). */

/** Снимки сцены: одни и те же для всех вариантов, грузим один раз. */
const loaded = new Map<string, Promise<ImageBitmap>>()
export function loadPicture(url: string): Promise<ImageBitmap> {
  const work = loaded.get(url) ?? fetch(url).then(async (res) => {
    if (!res.ok)
      throw new Error(`сцена не скачалась (${res.status})`)
    return createImageBitmap(await res.blob())
  })
  loaded.set(url, work)
  work.catch(() => loaded.delete(url))
  return work
}

export function sheetCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width))
  canvas.height = Math.max(1, Math.round(height))
  const pen = canvas.getContext('2d', { willReadFrequently: true })!
  pen.imageSmoothingQuality = 'high'
  return [canvas, pen]
}

/** Повторимая случайность: звёзды на том же месте и сегодня, и завтра. */
export function chance(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ a >>> 15, 1 | a)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
  }
}

export const css = (rgb: Rgb, alpha = 1) => `rgb(${rgb.map(Math.round).join(' ')} / ${alpha})`

// ---------- игрушка ----------

/** Нарисовать игрушку, наклонив вокруг середины. */
export function stamp(pen: CanvasRenderingContext2D, image: CanvasImageSource, { x, y, w, h, tilt, up, flip }: StagedToy) {
  pen.save()
  pen.translate(x, y - up - h / 2)
  pen.rotate(tilt * Math.PI / 180)
  if (flip)
    pen.scale(-1, 1)
  pen.drawImage(image, -w / 2, -h / 2, w, h)
  pen.restore()
}

/** Силуэт одним цветом: для теней. */
export function silhouette(image: CanvasImageSource, w: number, h: number, color: string): HTMLCanvasElement {
  const [canvas, pen] = sheetCanvas(Math.min(900, w), Math.min(900, w) * h / w)
  pen.drawImage(image, 0, 0, canvas.width, canvas.height)
  pen.globalCompositeOperation = 'source-in'
  pen.fillStyle = color
  pen.fillRect(0, 0, canvas.width, canvas.height)
  return canvas
}

/**
 * Размытая тень. Сама фигура рисуется далеко за краем листа, на лист попадает
 * только её тень: `filter` на холсте понимают не все браузеры.
 */
export function blurred(pen: CanvasRenderingContext2D, blur: number, color: string, scale: number, draw: () => void) {
  const far = 20000
  pen.save()
  pen.shadowColor = color
  pen.shadowBlur = blur * 2 * scale
  pen.shadowOffsetX = far * scale
  pen.translate(-far, 0)
  draw()
  pen.restore()
}

/** Игрушка в свете сцены: правый бок уходит в тень того же цвета, что и стена. */
export function litToy(image: CanvasImageSource, toy: StagedToy, ink: Rgb, deep: number, scale: number): HTMLCanvasElement {
  const [canvas, pen] = sheetCanvas(toy.w * scale, toy.h * scale)
  pen.drawImage(image, 0, 0, canvas.width, canvas.height)
  const side = pen.createLinearGradient(0, 0, canvas.width, canvas.height * 0.22)
  side.addColorStop(0.42, css(ink, 0))
  side.addColorStop(1, css(ink, deep))
  pen.globalCompositeOperation = 'source-atop'
  pen.fillStyle = side
  pen.fillRect(0, 0, canvas.width, canvas.height)
  return canvas
}
