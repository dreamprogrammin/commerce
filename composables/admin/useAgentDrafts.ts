import type { AgentDraftsState, AgentRunResult } from '@/utils/aiAgentDrafts'
import { toast } from 'vue-sonner'
import { adminFetch } from '@/utils/adminFetch'
import { plural } from '@/utils/restockOrder'

/** «Занято» — пишет другая вкладка или дашборд: ждём и обновляем список, до 3 минут (черновик — около минуты) */
const BUSY_WAIT_MS = 4000
const BUSY_WAITS = 45
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

/** Чем кончилась запись: сколько написано, последний ответ агента; stopped — ушли со страницы */
export interface AgentWriteOutcome {
  made: number
  last: AgentRunResult | null
  stopped: boolean
}

/**
 * Агент «Прокачать ИИ», шаг 2 (5.12.2026): черновики «На одобрение» — общее
 * для страницы /admin/ai-drafts и карточки на дашборде. Агент пишет, когда
 * админку открывают: по одному черновику на запрос, не больше 5 в день.
 *
 * auto: false (7.12.2026) — для «Прокачать ИИ»: сам не пишет и читает тихо
 * (без проверки итогов и пересчёта спроса) — все шаги там по очереди будит
 * Главный робот, write() зовёт он.
 *
 * lazy (8.12.2026) — список не читать сразу: обход Главного живёт во всей
 * админке, а список тяжёлый (очередь Писателя — все запросы покупателей). Его
 * читает «Прокачать ИИ», когда открыта; на остальных страницах обход пишет вслепую
 * (write с light) — что написано и почему нет, скажет сервер.
 */
export function useAgentDrafts(key: string, opts: { auto?: boolean, lazy?: boolean } = {}) {
  const auto = opts.auto !== false
  const { data, error, refresh, status } = useAsyncData(
    key,
    () => adminFetch<{ state: AgentDraftsState | null }>('/api/admin/ai-agent/drafts', auto ? {} : { query: { quiet: '1' } }),
    { server: false, immediate: !opts.lazy },
  )
  const state = computed(() => data.value?.state ?? null)
  /** Первый ответ ещё не пришёл (19.12.2026): карточка дашборда держит под себя место, пока его ждёт. У lazy — и до первого чтения */
  const loading = computed(() => !data.value && (status.value === 'idle' || status.value === 'pending'))
  const writing = ref(false)

  /** Можно писать сейчас: ключ есть, деньги есть, сегодня не все 5, очередь не пуста */
  const canWrite = computed(() => {
    const s = state.value
    return Boolean(s && s.key && s.today < s.perDay && s.queue > 0 && s.spentUsd < s.budgetUsd)
  })

  // Ушли со страницы — следующий черновик не начинаем. 6.12.2026: цикл карточки дашборда писал в фоне
  // после перехода по её же ссылке, а «На одобрение» получала «занято» и показывала 0 черновиков.
  // Страницы удерживаются (`<NuxtPage :keepalive>` в app.vue): уход — это onDeactivated, а не размонтирование
  let away = false

  /**
   * light (8.12.2026) — обход с другой страницы админки: тяжёлый список не
   * перечитывать, а «занято» (пишет дашборд или другая вкладка) не ждать —
   * тот и допишет; ожидание перечитывало бы список каждые 4 с
   */
  async function write(manual = false, opts: { light?: boolean } = {}): Promise<AgentWriteOutcome | null> {
    if (writing.value)
      return null
    const reread = opts.light ? async () => {} : refresh
    writing.value = true
    let made = 0
    let last: AgentRunResult | null = null
    try {
      // До 5 черновиков за раз; «занято» не в счёт — ждём, пока другой допишет, и показываем написанное
      let runs = 0
      let waits = 0
      while (runs < 5) {
        if (away)
          break
        last = await adminFetch<AgentRunResult>('/api/admin/ai-agent/run', { method: 'POST' })
        if (last.off === 'busy' && waits < BUSY_WAITS && !opts.light) {
          waits++
          await reread()
          await sleep(BUSY_WAIT_MS)
          continue
        }
        runs++
        made += last.made
        if (last.made)
          await reread()
        if (!last.more)
          break
      }
      if (away && !made)
        return { made, last, stopped: true }
      if (made)
        toast.success(`Агент написал ${made} ${plural(made, 'черновик', 'черновика', 'черновиков')}`, { description: 'Ждут вашего решения в «На одобрение»' })
      else if (manual && last?.off === 'limit')
        toast.info('На сегодня уже написано 5 черновиков', { description: 'Следующие — завтра' })
      else if (manual && last?.off === 'busy')
        toast.info('Агент уже пишет черновик', { description: 'В другой вкладке или на дашборде — появится здесь, когда допишет' })
      else if (manual && last?.off === 'empty')
        toast.info('Очередь пуста', { description: 'Нет страниц на 8–25 месте с 30 показами и больше, которые можно переписать' })
      else if (manual && last?.off === 'failing')
        toast.warning('Сегодня модель сбоила', { description: 'Агент продолжит завтра — что случилось, видно в журнале «Агент сегодня»' })
      if (last?.off === 'budget') {
        if (state.value?.globalOut)
          toast.warning('Общий бюджет ИИ кончился', { description: 'Черновики не пишутся. Пополнить — «Платные сервисы»' })
        else
          toast.warning('Бюджет агента на месяц кончился', { description: 'Черновики не пишутся до следующего месяца' })
      }
      if (last?.off === 'key')
        toast.warning('Нет ключа Anthropic', { description: 'Задайте его на странице «Модели ИИ»' })
      if (last?.error)
        toast.error('Черновик не написался', { description: last.error })
      await reread()
      return { made, last, stopped: away }
    }
    catch (err: any) {
      toast.error('Агент не ответил', { description: err?.data?.message || err?.statusMessage || '' })
      return null
    }
    finally {
      writing.value = false
    }
  }

  // Открыли админку — дописать сегодняшние, один раз за открытие
  let tried = false
  const start = () => {
    if (canWrite.value && !tried) {
      tried = true
      write()
    }
  }
  if (auto)
    watch(canWrite, start, { immediate: true })

  // Вернулись на удержанную страницу — это снова открытие: свежий список (его могли дописать дашборд
  // или другая вкладка) и, если можно, дописать сегодняшние. Включение без ухода (первое, при
  // открытии) пропускаем: список грузит useAsyncData, запуск — watch выше
  onActivated(() => {
    if (!away)
      return
    away = false
    // Без auto обход заново начинает Главный робот — он же и обновит список
    if (!auto)
      return
    tried = false
    refresh().then(start)
  })
  onDeactivated(() => {
    away = true
  })
  onScopeDispose(() => {
    away = true
  })

  return { data, state, loading, error, refresh, writing, canWrite, write }
}
