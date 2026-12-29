import type { Pixels } from './cutout'
import { cutByGround, cutByMask, cutsDiffer, dropCrumbs, joinCuts, onWhite, solidBox } from './cutout'

/**
 * Отдельный поток для вырезки: на фото уходит до десяти секунд работы
 * процессора, и в общем потоке админка бы на это время застыла.
 *
 * Нейросеть — ISNet (Apache-2.0), 46 МБ, скачивается при первой умной вырезке
 * и дальше лежит в браузере. Считает она здесь же: фото никуда не уходит.
 */

/** Точная версия файла и его отпечаток: подменённый не запустится. */
const MODEL = {
  url: 'https://huggingface.co/Ko033/isnet-general-use-onnx/resolve/5349b617911fd60c619b52f32e2b593517b78df3/onnx/model_quantized.onnx',
  sha256: '5039225b9a4ac3df55f185d24b7a92d640c86cc4747002d7f23351e394de03a6',
  bytes: 45902969,
  /** сторона картинки, которую ждёт сеть */
  side: 1024,
}
const SHELF = 'uhti-studio-model'

/** plain — по фону, bold — по фону и без поиска тени, smart — сетью, both — вместе. */
export type CutKind = 'plain' | 'bold' | 'smart' | 'both'
export interface CutPiece { kind: CutKind, pixels: Pixels }

export interface CutOrder { id: number, bitmap: ImageBitmap, smart: boolean }
export type CutNews
  = | { id: number, step: 'model', done: number }
    | { id: number, step: 'think' }
    /** `even` — фон на фото белый и ровный: простой вырезке можно верить */
    | { id: number, step: 'done', pieces: CutPiece[], best: CutKind, even: boolean }
    | { id: number, step: 'failed', message: string }

const tell = (news: CutNews, move: Transferable[] = []) => globalThis.postMessage(news, { transfer: move })

async function fetchModel(progress: (done: number) => void): Promise<ArrayBuffer> {
  const shelf = await caches.open(SHELF).catch(() => null)
  const kept = await shelf?.match(MODEL.url)
  if (kept)
    return kept.arrayBuffer()

  const res = await fetch(MODEL.url)
  if (!res.ok || !res.body)
    throw new Error(`модель не скачалась (${res.status})`)
  const bytes = new Uint8Array(MODEL.bytes)
  let at = 0
  for (const reader = res.body.getReader(); ;) {
    const { done, value } = await reader.read()
    if (done)
      break
    if (at + value.length > bytes.length)
      throw new Error('модель не та: файл больше, чем должен быть')
    bytes.set(value, at)
    at += value.length
    progress(at / MODEL.bytes)
  }
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  if ([...hash].map(b => b.toString(16).padStart(2, '0')).join('') !== MODEL.sha256)
    throw new Error('модель не та: отпечаток не сошёлся')
  // Не поместилась — не беда: в следующий раз скачается снова
  await shelf?.put(MODEL.url, new Response(bytes)).catch(() => {})
  return bytes.buffer
}

type Net = (bitmap: ImageBitmap) => Promise<Float32Array>
let net: Promise<Net> | null = null

function loadNet(progress: (done: number) => void): Promise<Net> {
  net ??= (async (): Promise<Net> => {
    const [ort, { default: wasm }, model] = await Promise.all([
      import('onnxruntime-web/wasm'),
      import('onnxruntime-web/ort-wasm-simd-threaded.wasm?url'),
      fetchModel(progress),
    ])
    ort.env.wasm.wasmPaths = { wasm }
    // Несколько потоков браузер даёт только изолированной странице, наша — нет
    ort.env.wasm.numThreads = 1
    const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'], logSeverityLevel: 3 })
    const N = MODEL.side
    return async (bitmap) => {
      const { data } = read(bitmap, N, N)
      const input = new Float32Array(3 * N * N)
      for (let i = 0; i < N * N; i++) {
        for (let c = 0; c < 3; c++)
          input[c * N * N + i] = data[i * 4 + c]! / 255 - 0.5
      }
      const out = await session.run({ [session.inputNames[0]!]: new ort.Tensor('float32', input, [1, 3, N, N]) })
      const mask = Float32Array.from(out[session.outputNames[0]!]!.data as Float32Array)
      const least = mask.reduce((a, b) => Math.min(a, b), Infinity)
      const most = mask.reduce((a, b) => Math.max(a, b), -Infinity)
      return mask.map(v => (v - least) / Math.max(1e-6, most - least))
    }
  })().catch((error) => {
    // Следующая попытка начнёт заново
    net = null
    throw error
  })
  return net
}

/** Фото на белом листе нужного размера — точками. */
function read(bitmap: ImageBitmap, width: number, height: number): Pixels {
  const canvas = new OffscreenCanvas(width, height)
  const pen = canvas.getContext('2d', { willReadFrequently: true })!
  pen.imageSmoothingQuality = 'high'
  pen.fillStyle = '#fff'
  pen.fillRect(0, 0, width, height)
  pen.drawImage(bitmap, 0, 0, width, height)
  return pen.getImageData(0, 0, width, height)
}

/** Без крошек и пустых полей. `null` — вырезалось всё. */
function finish(kind: CutKind, pixels: Pixels): CutPiece | null {
  const clean = dropCrumbs(pixels)
  const box = solidBox(clean)
  if (!box)
    return null
  const [x, y, width, height] = box
  const data = new Uint8ClampedArray(width * height * 4)
  for (let row = 0; row < height; row++) {
    const from = ((y + row) * clean.width + x) * 4
    data.set(clean.data.subarray(from, from + width * 4), row * width * 4)
  }
  return { kind, pixels: { data, width, height } }
}

async function work({ id, bitmap, smart }: CutOrder) {
  try {
    const src = read(bitmap, bitmap.width, bitmap.height)
    const plain = cutByGround(src)
    const bold = cutByGround(src, { shadows: false })
    const pieces = [finish('plain', plain.pixels)]
    if (cutsDiffer(plain.pixels, bold.pixels) > 0.01)
      pieces.push(finish('bold', bold.pixels))

    const even = onWhite(plain)
    let best: CutKind = 'plain'
    if (smart) {
      const think = await loadNet(done => tell({ id, step: 'model', done }))
      tell({ id, step: 'think' })
      const wise = cutByMask(src, plain, await think(bitmap), MODEL.side)
      pieces.push(finish('smart', wise.pixels), finish('both', joinCuts(wise, plain)))
      // Простой верить нельзя — и складывать с ней нечего
      best = even ? 'both' : 'smart'
    }
    const whole = pieces.filter(p => p !== null)
    if (!whole.length)
      throw new Error('на фото не нашлось игрушки')
    if (!whole.some(p => p.kind === best))
      best = whole[0]!.kind
    tell({ id, step: 'done', pieces: whole, best, even }, whole.map(p => p.pixels.data.buffer))
  }
  catch (error) {
    tell({ id, step: 'failed', message: (error as Error).message })
  }
  finally {
    bitmap.close()
  }
}

// По одному: два фото сразу заняли бы вдвое больше памяти
let queue = Promise.resolve()
globalThis.onmessage = ({ data }: MessageEvent<CutOrder>) => {
  queue = queue.then(() => work(data))
}
