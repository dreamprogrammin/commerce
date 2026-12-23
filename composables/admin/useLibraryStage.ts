import type { LibraryPage, LibraryShown, LibrarySource } from '@/utils/libraryFacts'
import type { LibraryLayout, LibraryShelfId } from '@/utils/libraryScene'
import type { LibraryFacts } from '@/utils/libraryView'
import { useDocumentVisibility, useMediaQuery, useNow } from '@vueuse/core'
import { computed, onActivated, onDeactivated, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { libraryLive, libraryPage, libraryWords } from '@/utils/libraryFacts'
import { isLibraryVisit, LIBRARY_SHELF_IDS, libraryRobotOf } from '@/utils/libraryScene'
import { LibraryStage } from '@/utils/libraryStage'

/** Сколько ждать первого обхода после знаний, если он почему-то не начался */
const OPENING_MS = 6000

/**
 * Ход «Библиотеки Ухтышки» (Claude Design, 23.12.2026): что происходит на самом
 * деле — роботам (LibraryStage.follow), что сейчас на сцене — пилюле, доске и
 * облаку (libraryPage). Запросов не шлёт и работу не запускает.
 *
 * Настоящий шаг бывает короче, чем роботу дойти до полки, поэтому сцена идёт
 * чуть позади: пилюля называет того, кого видно. Числа на табличках — сразу.
 * Спрятанную вкладку браузер притормаживает — вернулись, и всё снова как есть.
 */
export function useLibraryStage(source: () => LibrarySource, layout: () => LibraryLayout) {
  const calm = useMediaQuery('(prefers-reduced-motion: reduce)')
  const visible = useDocumentVisibility()
  const now = useNow({ interval: 30_000 })

  // Знания пришли, а обход ещё только смотрит, у кого есть работа: силуэты держатся
  // эти доли секунды, чтобы не мигнуть «Ждут вас» перед «Идёт обход»
  const opened = ref(false)
  let opening: ReturnType<typeof setTimeout> | undefined
  watch(() => [!!source().panel, source().view.main.plan.some(p => p.status !== 'wait')] as const, ([panel, looked]) => {
    if (opened.value || !panel)
      return
    if (looked)
      opened.value = true
    else
      opening ??= setTimeout(() => (opened.value = true), OPENING_MS)
  }, { immediate: true })
  const seen = computed<LibrarySource>(() => opened.value ? source() : { ...source(), panel: null })

  /** Номер кадра: движок поменял числа */
  const frame = ref(0)
  const build = () => new LibraryStage(layout(), () => {
    frame.value++
  })
  const stage = shallowRef(build())
  /**
   * Облака на время дела: робот ещё несёт бумажки, а работа уже кончилась. У Чистильщика
   * и Проверяющего — первые слова: к концу «38 новых запросов» и «у 3 текстов» обнуляются
   */
  let held: LibraryFacts['words'] = {}
  let speaking: LibraryFacts['words'] = {}
  let here = true

  function sync() {
    if (!here)
      return
    const s = seen.value
    if (!s.panel) {
      stage.value.rest({ mode: 'loading', failed: null, away: [] }, calm.value)
      return
    }
    const words = libraryWords(s.view, 'work')
    held = { ...held, ...words, ...(speaking.cleaner ? { cleaner: held.cleaner } : {}), ...(speaking.checker ? { checker: held.checker } : {}) }
    speaking = words
    stage.value.follow(libraryLive(s), calm.value)
  }
  /** Показать всё сразу как есть: сменилась раскладка, вкладка проснулась */
  function again() {
    stage.value.forget()
    if (stage.value.L !== layout())
      stage.value = build()
    sync()
  }

  watch(seen, sync, { immediate: true })
  watch([layout, calm], again)
  watch(visible, (v) => {
    if (v === 'visible')
      again()
  })
  onActivated(() => {
    here = true
    again()
  })
  onDeactivated(() => {
    here = false
    stage.value.stop()
  })
  onScopeDispose(() => {
    clearTimeout(opening)
    stage.value.stop()
  })

  const shown = computed<LibraryShown & { frame: number }>(() => {
    const { job, later, byHand } = stage.value
    const robot = job && !isLibraryVisit(job) ? libraryRobotOf(job) : null
    return { frame: frame.value, job, later: [...later], byHand, words: robot && held[robot] ? { [robot]: held[robot] } : {} }
  })
  const facts = computed(() => libraryPage(seen.value, shown.value, now.value))

  /** Числа, которые только что поменялись, — «подпрыгнут» */
  const pop = shallowRef<(LibraryShelfId | 'tray')[]>([])
  watch(facts, (to, from) => {
    if (from.mode === 'loading')
      return
    const moved: (LibraryShelfId | 'tray')[] = LIBRARY_SHELF_IDS.filter(id => to.counts[id] !== from.counts[id])
    if (to.tray !== from.tray)
      moved.push('tray')
    if (moved.length)
      pop.value = moved
  })
  const page = computed<LibraryPage>(() => ({ ...facts.value, pop: pop.value }))

  return { stage, page }
}
