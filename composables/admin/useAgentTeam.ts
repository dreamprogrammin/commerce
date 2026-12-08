import type { Ref } from 'vue'
import type { AgentDemandRun, AgentTeamPulse } from '@/utils/aiAgentDrafts'
import type { TeamFacts, TeamStep, TeamStepId, TeamStepStatus } from '@/utils/aiAgentTeam'
import type { AkPanel } from '@/utils/aiKnowledge'
import { useDocumentVisibility } from '@vueuse/core'
import { useAgentDrafts } from '@/composables/admin/useAgentDrafts'
import { adminFetch } from '@/utils/adminFetch'
import { DRAFT_FAILS_PER_DAY } from '@/utils/aiAgentDrafts'
import { TEAM_STEPS, teamFailures, teamSteps, teamView, teamWork } from '@/utils/aiAgentTeam'
import { plural } from '@/utils/restockOrder'

type Ok = Extract<AkPanel, { state: 'ok' }>

/** Пульс — раз в 5 с, пока страница открыта и видна */
const PULSE_MS = 5000

export interface TeamActions {
  /** Налить старое; false — не налилось (причина — в уведомлении страницы) */
  pour: (what: { gsc: boolean, merchant: boolean }) => Promise<boolean>
  /** Почистить непроверенные запросы; null — не вышло */
  clean: () => Promise<{ checked: number, hidden: number } | null>
  /** Свежий ответ страницы знаний */
  refreshPanel: () => Promise<void>
}

const errorText = (e: any) => e?.data?.message || e?.statusMessage || e?.message || 'не ответил'
const n = (v: number) => v.toLocaleString('ru-RU')

/**
 * «Прокачать ИИ», команда агентов (7.12.2026): Главный робот, пока страница
 * открыта, по очереди будит тех, у кого есть работа: налив → чистка → спрос →
 * итоги → черновики (вариант 1 плана: «по-настоящему, пока открыта админка»).
 * Лимиты прежние: 5 черновиков в день, $10 в месяц — их держит сервер.
 *
 * Пульс раз в 5 с — то, что меняется из других вкладок: пишет ли кто-то
 * черновик (аренда), сколько написано и ждёт, сбои дня. Страницы удерживаются
 * (`<NuxtPage :keepalive>` в app.vue): ушли — пульс и обход стоят; вернулись —
 * обход заново (у кого работы нет, того не будят).
 */
export function useAgentTeam(panel: Ref<Ok | null>, busy: { pouring: Ref<boolean>, cleaning: Ref<boolean> }, actions: TeamActions) {
  const drafts = useAgentDrafts('admin-ai-team-drafts', { auto: false })
  const pulse = ref<AgentTeamPulse | null>(null)
  const steps = ref<TeamStep[]>(teamSteps())
  const running = ref(false)
  const counting = ref(false)
  const checking = ref(false)
  let away = false

  const facts = computed<TeamFacts>(() => {
    const p = panel.value
    const s = drafts.state.value
    const pl = pulse.value
    const failed = teamFailures(pl?.log ?? s?.log ?? [])
    const better = s?.results?.checked.find(r => r.verdict === 'better') ?? null
    const merchant = p?.merchant && p.merchant !== 'not-installed' ? p.merchant : null
    return {
      gsc: { key: p?.key === 'ok', stale: !!p?.stale, at: p?.refresh?.at ?? null },
      merchantStale: !!p?.merchantStale,
      cleanup: p?.cleanup ? { total: p.cleanup.total, left: p.cleanup.left, hidden: p.cleanup.hiddenAuto + p.cleanup.hiddenAi } : null,
      demand: s?.demand ? { due: pl?.demandDue ?? false, products: s.demand.products, withVolume: s.demand.withVolume } : null,
      results: s?.results ? { due: pl?.resultsDue ?? 0, waiting: s.results.waiting, nextDay: s.results.nextDay, key: s.results.key, lastBetter: better ? { name: better.name, at: better.checkedAt } : null } : null,
      writer: s
        ? { key: s.key, spentUsd: s.spentUsd, budgetUsd: s.budgetUsd, today: pl?.today ?? s.today, perDay: s.perDay, pending: pl?.pending ?? s.pending.length, queue: s.queue, next: s.next ?? null, failing: failed.writer >= DRAFT_FAILS_PER_DAY }
        : null,
      know: { phrases: p?.refresh?.phrases ?? 0, shopping: merchant?.products ?? null, rules: p?.rules.length ?? 0, examples: p?.flow?.verdicts.better ?? 0 },
      failed,
      busy: { pouring: busy.pouring.value, cleaning: busy.cleaning.value, counting: counting.value, checking: checking.value, writing: !!pl?.writing || drafts.writing.value },
    }
  })
  const view = computed(() => teamView(facts.value, steps.value))

  async function loadPulse() {
    try {
      const r = await adminFetch<{ state: AgentTeamPulse | null }>('/api/admin/ai-agent/team')
      const before = pulse.value
      pulse.value = r.state
      // Другая вкладка дописала черновик или его решили — облака по свежим цифрам
      if (before && r.state && !running.value && (before.today !== r.state.today || before.pending !== r.state.pending))
        await Promise.all([drafts.refresh(), actions.refreshPanel()])
    }
    catch {
      // Пульс — не главное: следующая попытка через 5 с
    }
  }

  function set(id: TeamStepId, status: TeamStepStatus, note: string | null) {
    steps.value = steps.value.map(s => s.id === id ? { id, status, note } : s)
  }

  async function step(id: TeamStepId): Promise<{ ok: boolean, note: string }> {
    const f = facts.value
    switch (id) {
      case 'pour': {
        const ok = await actions.pour({ gsc: f.gsc.stale, merchant: f.merchantStale })
        return ok ? { ok, note: 'налито' } : { ok, note: 'не налилось — причина в уведомлении' }
      }
      case 'clean': {
        const r = await actions.clean()
        return r ? { ok: true, note: `проверено ${n(r.checked)}, убрано ${n(r.hidden)}` } : { ok: false, note: 'не вышло — причина в уведомлении' }
      }
      case 'demand': {
        counting.value = true
        try {
          const r = await adminFetch<AgentDemandRun>('/api/admin/ai-agent/demand', { method: 'POST' })
          await Promise.all([drafts.refresh(), loadPulse()])
          return { ok: true, note: r.withVolume ? `у ${n(r.withVolume)} из ${n(r.products)} товаров есть цифра` : `товаров ${n(r.products)}, цифр спроса нет` }
        }
        catch (e) {
          return { ok: false, note: errorText(e) }
        }
        finally {
          counting.value = false
        }
      }
      case 'results': {
        checking.value = true
        try {
          const r = await adminFetch<{ installed: boolean, checked: number, key: boolean }>('/api/admin/ai-agent/results', { method: 'POST' })
          await Promise.all([drafts.refresh(), loadPulse(), actions.refreshPanel()])
          if (!r.key)
            return { ok: false, note: 'нет ключа Search Console' }
          return r.checked ? { ok: true, note: `проверено ${n(r.checked)}` } : { ok: false, note: 'Search Console не ответил — причина в журнале' }
        }
        catch (e) {
          return { ok: false, note: errorText(e) }
        }
        finally {
          checking.value = false
        }
      }
      case 'drafts': {
        const r = await drafts.write()
        await Promise.all([loadPulse(), actions.refreshPanel()])
        if (!r)
          return { ok: false, note: 'агент не ответил' }
        if (r.made)
          return { ok: true, note: `готово: ${r.made} ${plural(r.made, 'черновик', 'черновика', 'черновиков')}` }
        if (r.last?.error)
          return { ok: false, note: r.last.error }
        const why: Record<string, string> = { busy: 'пишет другая вкладка', limit: 'на сегодня всё', empty: 'очередь пуста', failing: 'модель сегодня сбоила', budget: 'бюджет на месяц кончился', key: 'нет ключа ИИ', migration: 'нужна миграция' }
        return { ok: r.last?.off !== 'failing', note: r.stopped ? 'остановлен: вы ушли со страницы' : why[r.last?.off ?? ''] ?? 'не написал' }
      }
    }
  }

  /** Обход: по порядку, будит только тех, у кого есть работа; ушли со страницы — дальше не идёт */
  async function run() {
    if (running.value || away)
      return
    running.value = true
    steps.value = teamSteps()
    try {
      await Promise.all([actions.refreshPanel(), drafts.refresh(), loadPulse()])
      let worked = false
      for (const { id } of TEAM_STEPS) {
        if (away)
          break
        // Налив и чистка меняют очередь Писателя — перед его шагом она должна быть свежей
        if (id === 'drafts' && worked)
          await drafts.refresh()
        const w = teamWork(facts.value, id)
        if (!w.has) {
          set(id, 'skip', w.why)
          continue
        }
        set(id, 'run', w.why)
        worked = true
        const r = await step(id)
        set(id, r.ok ? 'done' : 'fail', r.note)
      }
    }
    finally {
      running.value = false
    }
  }

  // Первый обход — как только есть и знания, и черновики (или их ответ с ошибкой)
  let started = false
  watch([panel, () => drafts.data.value, () => drafts.error.value], ([p, d, e]) => {
    if (p && (d != null || e != null) && !started && !away) {
      started = true
      run()
    }
  }, { immediate: true })

  const visible = useDocumentVisibility()
  let timer: ReturnType<typeof setInterval> | null = null
  const beat = () => {
    if (!away && visible.value === 'visible')
      loadPulse()
  }
  function startPulse() {
    timer ??= setInterval(beat, PULSE_MS)
  }
  function stopPulse() {
    if (timer)
      clearInterval(timer)
    timer = null
  }
  // Вернулись на вкладку браузера — пульс сразу, не ждать 5 с
  watch(visible, (v) => {
    if (v === 'visible')
      beat()
  })

  onMounted(startPulse)
  // Первое включение удержанной страницы — то же открытие: его ведёт watch выше
  onActivated(() => {
    if (!away)
      return
    away = false
    startPulse()
    run()
  })
  onDeactivated(() => {
    away = true
    stopPulse()
  })
  onScopeDispose(() => {
    away = true
    stopPulse()
  })

  return { view, steps, running, pulse, drafts, run }
}
