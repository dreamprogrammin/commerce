import type { AgentDraftsState, AgentRunResult } from '@/utils/aiAgentDrafts'
import { toast } from 'vue-sonner'
import { adminFetch } from '@/utils/adminFetch'
import { plural } from '@/utils/restockOrder'

/**
 * Агент «Прокачать ИИ», шаг 2 (5.12.2026): черновики «На одобрение» — общее
 * для страницы /admin/ai-drafts и карточки на дашборде. Агент пишет, когда
 * админку открывают: по одному черновику на запрос, не больше 5 в день.
 */
export function useAgentDrafts(key: string) {
  const { data, error, refresh } = useAsyncData(
    key,
    () => adminFetch<{ state: AgentDraftsState | null }>('/api/admin/ai-agent/drafts'),
    { server: false },
  )
  const state = computed(() => data.value?.state ?? null)
  const writing = ref(false)

  /** Можно писать сейчас: ключ есть, деньги есть, сегодня не все 5, очередь не пуста */
  const canWrite = computed(() => {
    const s = state.value
    return Boolean(s && s.key && s.today < s.perDay && s.queue > 0 && s.spentUsd < s.budgetUsd)
  })

  async function write(manual = false) {
    if (writing.value)
      return
    writing.value = true
    let made = 0
    let last: AgentRunResult | null = null
    try {
      for (let i = 0; i < 5; i++) {
        last = await adminFetch<AgentRunResult>('/api/admin/ai-agent/run', { method: 'POST' })
        made += last.made
        if (last.made)
          await refresh()
        if (!last.more)
          break
      }
      if (made)
        toast.success(`Агент написал ${made} ${plural(made, 'черновик', 'черновика', 'черновиков')}`, { description: 'Ждут вашего решения в «На одобрение»' })
      else if (manual && last?.off === 'limit')
        toast.info('На сегодня уже написано 5 черновиков', { description: 'Следующие — завтра' })
      else if (manual && last?.off === 'busy')
        toast.info('Агент уже пишет черновик', { description: 'В другой вкладке или на дашборде — появится здесь, когда допишет' })
      else if (manual && last?.off === 'empty')
        toast.info('Очередь пуста', { description: 'Нет страниц на 8–25 месте, которые можно переписать' })
      else if (manual && last?.off === 'failing')
        toast.warning('Сегодня модель сбоила', { description: 'Агент продолжит завтра — что случилось, видно в журнале «Агент сегодня»' })
      if (last?.off === 'budget')
        toast.warning('Бюджет агента на месяц кончился', { description: 'Черновики не пишутся до следующего месяца' })
      if (last?.off === 'key')
        toast.warning('Нет ключа Anthropic', { description: 'Задайте его на странице «Модели ИИ»' })
      if (last?.error)
        toast.error('Черновик не написался', { description: last.error })
      await refresh()
    }
    catch (err: any) {
      toast.error('Агент не ответил', { description: err?.data?.message || err?.statusMessage || '' })
    }
    finally {
      writing.value = false
    }
  }

  // Открыли админку — дописать сегодняшние, один раз за открытие
  let tried = false
  watch(canWrite, (v) => {
    if (v && !tried) {
      tried = true
      write()
    }
  }, { immediate: true })

  return { data, state, error, refresh, writing, canWrite, write }
}
