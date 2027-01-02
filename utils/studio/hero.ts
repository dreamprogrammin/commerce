import type { ToyFacts } from './compose'
import { stripWebpIccBytes } from '@/utils/webpIcc'
import { rankColors } from './colors'
import { solidBox } from './cutout'
import { fromCanvas, toBlob } from './paint'
import { mapToy } from './scene'
import { ACCENTS } from './sets'

/** Картинки студии в браузере: загрузить фото, приготовить вырезанную игрушку, сохранить файлы. */

/** Самое крупное фото на хранилище — 1440 точек; своё фото ужимаем до того же. */
const SIDE = 1440

export async function loadBitmap(url: string): Promise<ImageBitmap> {
  const res = await fetch(url)
  if (!res.ok)
    throw new Error(`фото не скачалось (${res.status})`)
  const bitmap = await createImageBitmap(await res.blob())
  const k = SIDE / Math.max(bitmap.width, bitmap.height)
  if (k >= 1)
    return bitmap
  const small = await createImageBitmap(bitmap, {
    resizeWidth: Math.round(bitmap.width * k),
    resizeHeight: Math.round(bitmap.height * k),
    resizeQuality: 'high',
  })
  bitmap.close()
  return small
}

/** Вырезанная игрушка и всё, что о ней надо знать раскладке. */
export interface CutToy extends ToyFacts { canvas: HTMLCanvasElement }

/** Она же на баннере. */
export interface Hero extends CutToy {
  /** Картинка для предпросмотра. Не нужна — отпустить через `URL.revokeObjectURL`. */
  url: string
}

const known = new WeakMap<HTMLCanvasElement, CutToy>()
/** Рассмотреть вырезку. Её холст больше не меняется, поэтому считаем один раз. */
export function readToy(canvas: HTMLCanvasElement): CutToy {
  const ready = known.get(canvas)
  if (ready)
    return ready
  const pixels = fromCanvas(canvas)
  const toy = { canvas, size: [canvas.width, canvas.height] as [number, number], map: mapToy(pixels), rank: rankColors(pixels), duo: rankColors(pixels, ACCENTS) }
  known.set(canvas, toy)
  return toy
}

export async function makeHero(canvas: HTMLCanvasElement): Promise<Hero> {
  return { ...readToy(canvas), url: URL.createObjectURL(await toBlob(canvas, 'image/webp', 0.9)) }
}

/** Кусок картинки, при желании в другом размере. */
export function copyCanvas(from: CanvasImageSource, [x, y, w, h]: readonly [number, number, number, number], k = 1): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(w * k))
  canvas.height = Math.max(1, Math.round(h * k))
  const pen = canvas.getContext('2d', { willReadFrequently: true })!
  pen.imageSmoothingQuality = 'high'
  pen.drawImage(from, x, y, w, h, 0, 0, canvas.width, canvas.height)
  return canvas
}

/** Без пустых полей. `null` — на картинке ничего нет. */
export function trimCanvas(canvas: HTMLCanvasElement): HTMLCanvasElement | null {
  const box = solidBox(fromCanvas(canvas))
  return box && copyCanvas(canvas, box)
}

/** Знак бренда без белых полей: с ними он на табличке выходит мелким. */
export async function loadLogo(url: string): Promise<HTMLCanvasElement | null> {
  const bitmap = await loadBitmap(url)
  const whole = copyCanvas(bitmap, [0, 0, bitmap.width, bitmap.height])
  bitmap.close()
  const { data, width, height } = fromCanvas(whole)
  for (let o = 0; o < data.length; o += 4) {
    if (Math.min(data[o]!, data[o + 1]!, data[o + 2]!) > 244)
      data[o + 3] = 0
  }
  const box = solidBox({ data, width, height })
  return box && copyCanvas(whole, box)
}

/** Лист с пронумерованными фото для робота: белый, до четырёх в ряд. JPEG в base64. */
export async function contactSheet(urls: readonly string[]): Promise<string> {
  const cell = 300
  const across = Math.min(4, Math.ceil(Math.sqrt(urls.length)))
  const sheet = document.createElement('canvas')
  sheet.width = across * cell
  sheet.height = Math.ceil(urls.length / across) * cell
  const pen = sheet.getContext('2d')!
  pen.fillStyle = '#fff'
  pen.fillRect(0, 0, sheet.width, sheet.height)
  const bitmaps = await Promise.all(urls.map(url => loadBitmap(url).catch(() => null)))
  if (!bitmaps.some(Boolean))
    throw new Error('фото не скачались')
  pen.font = 'bold 26px sans-serif'
  pen.textAlign = 'center'
  pen.textBaseline = 'middle'
  bitmaps.forEach((bitmap, i) => {
    const [x, y] = [i % across * cell, Math.floor(i / across) * cell]
    if (bitmap) {
      const k = (cell - 12) / Math.max(bitmap.width, bitmap.height)
      const [w, h] = [bitmap.width * k, bitmap.height * k]
      pen.drawImage(bitmap, x + (cell - w) / 2, y + (cell - h) / 2, w, h)
      bitmap.close()
    }
    pen.fillStyle = '#17181c'
    pen.fillRect(x, y, 44, 36)
    pen.fillStyle = '#fff'
    pen.fillText(String(i + 1), x + 22, y + 19)
  })
  return toJpeg(sheet)
}

export function toJpeg(canvas: HTMLCanvasElement): string {
  const url = canvas.toDataURL('image/jpeg', 0.85)
  return url.slice(url.indexOf(',') + 1)
}

/** Файл для хранилища: WebP нужной длинной стороны, без цветового профиля. */
export async function toFile(canvas: HTMLCanvasElement, side: number, quality = 0.75): Promise<Blob> {
  const { width, height } = canvas
  const blob = await toBlob(copyCanvas(canvas, [0, 0, width, height], side / Math.max(width, height)), 'image/webp', quality)
  if (blob.type !== 'image/webp')
    throw new Error('этот браузер не сохраняет WebP — откройте студию в Chrome')
  const bytes = new Uint8Array(await blob.arrayBuffer())
  return new Blob([(stripWebpIccBytes(bytes) ?? bytes) as Uint8Array<ArrayBuffer>], { type: 'image/webp' })
}
