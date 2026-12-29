import type { CutKind, CutNews, CutOrder, CutPiece } from '@/utils/studio/cut.worker'

/**
 * Вырезка игрушки для «Студии баннеров». Работает в отдельном потоке браузера,
 * чтобы админка не замирала, — см. utils/studio/cut.worker.ts. Нейросеть
 * занимает много памяти, а страницы админки из неё не выгружаются: поток без
 * дела гасим сами.
 */
const IDLE_MS = 2 * 60_000

export interface CutResult { pieces: CutPiece[], best: CutKind, even: boolean }

interface Job {
  resolve: (result: CutResult) => void
  reject: (error: Error) => void
}

export function useToyCutter() {
  /** Что идёт сейчас: качается нейросеть (один раз) или она смотрит на фото. */
  const step = ref<'model' | 'think' | null>(null)
  const loaded = ref(0)

  let worker: Worker | null = null
  let lastId = 0
  let idle: ReturnType<typeof setTimeout> | undefined
  const jobs = new Map<number, Job>()

  function onNews({ data: news }: MessageEvent<CutNews>) {
    if (news.step === 'model') {
      step.value = 'model'
      loaded.value = news.done
      return
    }
    if (news.step === 'think') {
      step.value = 'think'
      return
    }
    const job = jobs.get(news.id)
    jobs.delete(news.id)
    if (!jobs.size) {
      step.value = null
      idle = setTimeout(() => stop(), IDLE_MS)
    }
    if (news.step === 'done')
      job?.resolve(news)
    else
      job?.reject(new Error(news.message))
  }

  function stop(reason = 'вырезка остановлена') {
    clearTimeout(idle)
    worker?.terminate()
    worker = null
    step.value = null
    jobs.forEach(job => job.reject(new Error(reason)))
    jobs.clear()
  }

  function start(): Worker {
    if (!worker) {
      worker = new Worker(new URL('../../utils/studio/cut.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = onNews
      // Поток не загрузился совсем: старая вкладка после обновления сайта
      worker.onerror = () => stop('вырезка не запустилась — обновите страницу')
    }
    return worker
  }

  /** Фото → варианты вырезки. `smart` — с нейросетью. */
  function cut(bitmap: ImageBitmap, smart: boolean): Promise<CutResult> {
    clearTimeout(idle)
    return new Promise((resolve, reject) => {
      const order: CutOrder = { id: ++lastId, bitmap, smart }
      jobs.set(order.id, { resolve, reject })
      start().postMessage(order, [bitmap])
    })
  }

  onScopeDispose(() => stop())

  return { step: readonly(step), loaded: readonly(loaded), cut }
}
