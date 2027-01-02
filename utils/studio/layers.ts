import type { SceneArt } from './paint'
import type { Scene } from './scene'
import { FRAMES, paintScene } from './paint'

/**
 * Готовый вариант робота — тремя слоями: игрушка на цвете или вся сцена, слова, наклейка. Так
 * холст загорается по очереди, а наклейку робот может поправить. Все вместе — то
 * же самое, что нарисовал `paintScene`.
 */

/** Наклейка в долях холста: середина и поперечник. */
export interface LayerMark { x: number, y: number, d: number }

export function paintLayers(whole: HTMLCanvasElement, scene: Scene, { bg, toy }: Pick<SceneArt, 'bg' | 'toy'>, [ground, words, mark]: [HTMLCanvasElement, HTMLCanvasElement, HTMLCanvasElement]): { ratio: number, mark: LayerMark | null } {
  const [left, top, right] = FRAMES[scene.id] ?? [0, 0, 0]
  const { width, height } = whole
  const k = width / (scene.w + left + right)
  paintScene(ground, { ...scene, lines: [], plate: null, pill: null, sticker: null }, { bg, toy }, k)

  words.width = width
  words.height = height
  const pen = words.getContext('2d')!
  pen.drawImage(whole, 0, 0)
  if (!scene.sticker)
    return { ratio: width / height, mark: null }

  // Наклейка — отдельно; под ней, пока её не приклеили, — игрушка
  const [x, y, r] = [(scene.spot.x + left) * k, (scene.spot.y + top) * k, scene.sticker.d / 2 * k]
  const disc = (to: CanvasRenderingContext2D, cx: number, cy: number) => {
    to.beginPath()
    to.arc(cx, cy, r, 0, 7)
    to.clip()
  }
  pen.save()
  disc(pen, x, y)
  pen.drawImage(ground, 0, 0)
  pen.restore()
  mark.width = mark.height = Math.ceil(r * 2)
  const own = mark.getContext('2d')!
  disc(own, r, r)
  own.drawImage(whole, r - x, r - y)
  return { ratio: width / height, mark: { x: x / width, y: y / height, d: r * 2 / width } }
}
