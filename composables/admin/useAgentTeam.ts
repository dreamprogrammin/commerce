import type { Ref } from 'vue'
import type { AgentDemandRun, AgentTeamPulse } from '@/utils/aiAgentDrafts'
import type { TeamFacts, TeamLight, TeamPour, TeamStep, TeamStepId, TeamStepStatus } from '@/utils/aiAgentTeam'
import type { AkPanel } from '@/utils/aiKnowledge'
import { useDocumentVisibility, useLocalStorage } from '@vueuse/core'
import { useAgentDrafts } from '@/composables/admin/useAgentDrafts'
import { adminFetch } from '@/utils/adminFetch'
import { DRAFT_FAILS_PER_DAY, DRAFTS_PER_DAY } from '@/utils/aiAgentDrafts'
import { TEAM_STEPS, teamFailures, teamSteps, teamView, teamWork } from '@/utils/aiAgentTeam'
import { plural } from '@/utils/restockOrder'

type Ok = Extract<AkPanel, { state: 'ok' }>

/** Пульс: на «Прокачать ИИ» — раз в 5 с, как раньше; на остальных страницах админки — раз в минуту */
const PULSE_MS = 5000
const PULSE_AWAY_MS = 60_000
/**
 * Писатель с другой страницы сказал «очередь пуста» — 6 ч не спрашивать: сервер
 * на каждый вопрос собирает очередь из всех запросов покупателей
 */
const EMPTY_QUEUE_MS = 6 * 3_600_000

export interface TeamActions {
  /** Налить старое; что вышло — TeamPour (уже идёт и уже свежее — шаг пропущен) */
  pour: (what: { gsc: boolean, merchant: boolean }) => Promise<TeamPour>
  /** Почистить непроверенные запросы; busy — чистка уже идёт; null — не вышло */
  clean: () => Promise<{ checked: number, hidden: number } | 'busy' | null>
  /** Перечитать точные знания «Прокачать ИИ», если она открыта */
  refreshPanel: () => Promise<void>
}

export interface TeamSources {
  /** Точные знания «Прокачать ИИ» — пока она открыта; иначе null */
  panel: Ref<Ok | null>
  /** Открыта ли «Прокачать ИИ»: тогда цифры точные, а пульс частый */
  exact: Ref<boolean>
}

const errorText = (e: any) => e?.data?.message || e?.statusMessage || e?.message || 'не ответил'
const n = (v: number) => v.toLocaleString('ru-RU')

/**
 * «Прокачать ИИ», команда агентов (7.12.2026): Главный робот по очереди будит
 * тех, у кого есть работа: налив → чистка → спрос → итоги → черновики.
 * Лимиты прежние: 5 черновиков в день, $10 в месяц — их держит сервер.
 *
 * С 8.12.2026 обход живёт во всей админке (layouts/Admin.vue), а не на одной
 * странице. Владелец: роботы бегают по всем разделам, «но при этом работа
 * должна в действительности идти»; на план с этим — «начинай». Обход — при
 * открытии админки и при каждом открытии «Прокачать ИИ».
 *
 * Что пора делать, обход узнаёт из лёгкой сводки (/api/admin/ai-agent/facts:
 * счётчики и время). Пока открыта «Прокачать ИИ», — из её точных знаний и
 * списка черновиков, как раньше: они тяжёлые, на остальных страницах их не читаем.
 *
 * Пульс — то, что меняется из других вкладок: пишет ли кто-то черновик,
 * наливает или чистит (аренды), сколько написано и ждёт, сбои дня.
 */
export function useAgentTeam(sources: TeamSources, busy: { pouring: Ref<boolean>, cleaning: Ref<boolean> }, actions: TeamActions) {
  const drafts = useAgentDrafts('admin-ai-team-drafts', { auto: false, lazy: true })
  const light = ref<TeamLight | null>(null)
  const pulse = ref<AgentTeamPulse | null>(null)
  const steps = ref<TeamStep[]>(teamSteps())
  const running = ref(false)
  const counting = ref(false)
  const checking = ref(false)
  const emptyAt = useLocalStorage('admin-agent-queue-empty-at', 0)
  let away = false

  const facts = computed<TeamFacts>(() => {
    const exact = sources.exact.value
    const p = exact ? sources.panel.value : null
    const s = exact ? drafts.state.value : null
    const l = light.value
    const pl = pulse.value
    const failed = teamFailures(pl?.log ?? s?.log ?? [])
    const better = s?.results?.checked.find(r => r.verdict === 'better') ?? null
    const merchant = p?.merchant && p.merchant !== 'not-installed' ? p.merchant : null
    return {
      gsc: p ? { key: p.key === 'ok', stale: !!p.stale, at: p.refresh?.at ?? null } : l?.gsc ?? { key: false, stale: false, at: null },
      merchantStale: p ? !!p.merchantStale : !!l?.merchantStale,
      cleanup: p
        ? p.cleanup ? { total: p.cleanup.total, left: p.cleanup.left, hidden: p.cleanup.hiddenAuto + p.cleanup.hiddenAi } : null
        : l?.cleanup ?? null,
      demand: s
        ? s.demand ? { due: pl?.demandDue ?? false, products: s.demand.products, withVolume: s.demand.withVolume } : null
        : l?.demand ? { due: pl?.demandDue ?? false, ...l.demand } : null,
      results: s
        ? s.results ? { due: pl?.resultsDue ?? 0, waiting: s.results.waiting, nextDay: s.results.nextDay, key: s.results.key, lastBetter: better ? { name: better.name, at: better.checkedAt } : null } : null
        : l?.results ? { due: pl?.resultsDue ?? 0, ...l.results } : null,
      writer: s
        ? { key: s.key, spentUsd: s.spentUsd, budgetUsd: s.budgetUsd, globalOut: s.globalOut, today: pl?.today ?? s.today, perDay: s.perDay, pending: pl?.pending ?? s.pending.length, queue: s.queue, next: s.next ?? null, failing: failed.writer >= DRAFT_FAILS_PER_DAY }
        : l?.writer
          ? { ...l.writer, today: pl?.today ?? 0, pending: pl?.pending ?? 0, queue: Date.now() - emptyAt.value < EMPTY_QUEUE_MS ? 0 : null, next: null, failing: failed.writer >= DRAFT_FAILS_PER_DAY }
          : null,
      know: p
        ? { phrases: p.refresh?.phrases ?? 0, shopping: merchant?.products ?? null, rules: p.rules.length, examples: p.flow?.verdicts.better ?? 0 }
        : l?.know ?? { phrases: 0, shopping: null, rules: 0, examples: 0 },
      failed,
      busy: { pouring: busy.pouring.value || !!pl?.pouring, cleaning: busy.cleaning.value || !!pl?.cleaning, counting: counting.value, checking: checking.value, writing: !!pl?.writing || drafts.writing.value },
    }
  })
  const view = computed(() => teamView(facts.value, steps.value))
  /** Факты уже прочитаны: до этого облака говорили бы по пустым цифрам («нет ключа» и т. п.) */
  const known = computed(() => sources.exact.value ? !!sources.panel.value : !!light.value)

  async function loadLight() {
    try {
      const r = await adminFetch<{ state: TeamLight | null }>('/api/admin/ai-agent/facts')
      light.value = r.state
      if (r.state?.pulse)
        pulse.value = r.state.pulse
    }
    catch {
      // Сводка — не главное: обход без неё просто не начнётся, а пульс попробует снова
    }
  }

  // Одно перечитывание за раз. На бою знания отвечают 3–6 с, а пульс — каждые 5 с:
  // новый запрос отменял недошедший (useAsyncData, dedupe 'cancel'), знания так и не
  // обновлялись, и пульс снова видел «отстали» — страница крутилась без конца (9.12.2026)
  let reloading: Promise<void> | null = null
  /** Перечитать, что видит обход: сводку, а на «Прокачать ИИ» — и точные знания со списком черновиков */
  function reload(): Promise<void> {
    reloading ??= Promise.all([loadLight(), sources.exact.value ? Promise.all([actions.refreshPanel(), drafts.refresh()]) : null])
      .then(() => {})
      .finally(() => {
        reloading = null
      })
    return reloading
  }

  /**
   * После шага — перечитать то, что он поменял. На «Прокачать ИИ» — как до 8.12:
   * пульс и нужное из тяжёлого (знания ~660 КБ на бою — только если шаг их менял).
   * На остальных страницах — одну лёгкую сводку
   */
  async function after(what: { drafts?: boolean, panel?: boolean }) {
    if (!sources.exact.value)
      return loadLight()
    await Promise.all([loadPulse(), what.drafts ? drafts.refresh() : null, what.panel ? actions.refreshPanel() : null])
  }

  async function loadPulse() {
    try {
      const r = await adminFetch<{ state: AgentTeamPulse | null }>('/api/admin/ai-agent/team')
      const before = pulse.value
      pulse.value = r.state
      // Перечитывание ещё идёт — его итог и рассудит, отстали ли знания
      if (!r.state || running.value || reloading)
        return
      // Другая вкладка дописала черновик или его решили — облака по свежим цифрам
      const drafted = before && (before.today !== r.state.today || before.pending !== r.state.pending)
      // Черновик отклонили — его страница могла вернуться в очередь Писателя: память «пусто» — прочь
      if (before && r.state.pending < before.pending)
        emptyAt.value = 0
      // Налив или чистка кончились позже, чем обход прочёл знания: налила или почистила
      // другая вкладка. Свой обход перечитывает сам сразу после работы — у него время совпадает
      const seen = sources.exact.value ? sources.panel.value?.doneAt : light.value?.pulse?.doneAt
      // Страница ещё грузит знания — сравнивать не с чем: придут свежие сами
      const loading = sources.exact.value && !sources.panel.value
      const behind = !loading && !!r.state.doneAt && r.state.doneAt > (seen ?? '')
      if (drafted || behind)
        await reload()
    }
    catch {
      // Пульс — не главное: следующая попытка по таймеру
    }
  }

  function set(id: TeamStepId, status: TeamStepStatus, note: string | null) {
    steps.value = steps.value.map(s => s.id === id ? { id, status, note } : s)
  }

  /** skip — работу делает другая вкладка или её уже сделали: шаг пропущен, а не провален */
  async function step(id: TeamStepId): Promise<{ ok: boolean, note: string, skip?: boolean }> {
    const f = facts.value
    switch (id) {
      case 'pour': {
        const r = await actions.pour({ gsc: f.gsc.stale, merchant: f.merchantStale })
        if (r === 'busy')
          return { ok: true, skip: true, note: 'налив уже идёт' }
        if (r === 'fresh') {
          // Знания уже перечитаны — «свежее — налито …» по ним
          const w = teamWork(facts.value, 'pour')
          return { ok: true, skip: true, note: w.has ? 'уже налито' : w.why }
        }
        if (r === 'done')
          // Свежие запросы — у Писателя может появиться очередь
          emptyAt.value = 0
        return r === 'done' ? { ok: true, note: 'налито' } : { ok: false, note: 'не налилось — причина в уведомлении' }
      }
      case 'clean': {
        const r = await actions.clean()
        if (r === 'busy')
          return { ok: true, skip: true, note: 'чистка уже идёт' }
        return r ? { ok: true, note: `проверено ${n(r.checked)}, убрано ${n(r.hidden)}` } : { ok: false, note: 'не вышло — причина в уведомлении' }
      }
      case 'demand': {
        counting.value = true
        try {
          const r = await adminFetch<AgentDemandRun>('/api/admin/ai-agent/demand', { method: 'POST' })
          await after({ drafts: true })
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
          await after({ drafts: true, panel: true })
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
        // Не на «Прокачать ИИ» — писать вслепую: без тяжёлого списка и без ожидания чужой записи
        const r = await drafts.write(false, { light: !sources.exact.value })
        await after({ panel: true })
        if (!r)
          return { ok: false, note: 'агент не ответил' }
        if (r.made) {
          // Дописал очередь до конца, а не упёрся в дневной лимит, — значит, она пуста
          // (сервер: more = до лимита далеко и в очереди есть ещё страницы). Пульс уже
          // свежий — after выше перечитал его вместе со сводкой
          const ended = !!r.last && !r.last.more && !r.last.off && (pulse.value?.today ?? 0) < DRAFTS_PER_DAY
          emptyAt.value = ended ? Date.now() : 0
          return { ok: true, note: `готово: ${r.made} ${plural(r.made, 'черновик', 'черновика', 'черновиков')}` }
        }
        if (r.last?.error)
          return { ok: false, note: r.last.error }
        if (r.last?.off === 'empty')
          emptyAt.value = Date.now()
        const why: Record<string, string> = { busy: 'уже пишет другая вкладка или дашборд', limit: 'на сегодня всё', empty: 'очередь пуста', failing: 'модель сегодня сбоила', budget: 'бюджет ИИ кончился', key: 'нет ключа ИИ', migration: 'нужна миграция' }
        return { ok: r.last?.off !== 'failing', note: r.stopped ? 'остановлен: вы ушли из админки' : why[r.last?.off ?? ''] ?? 'не написал' }
      }
    }
  }

  /**
   * Обход: по порядку, будит только тех, у кого есть работа; ушли из админки — дальше не идёт.
   * fresh — знания только что прочитаны (страница открылась): не перечитывать их ещё раз
   */
  async function run(opts: { fresh?: boolean } = {}) {
    if (running.value || away)
      return
    running.value = true
    steps.value = teamSteps()
    try {
      await (opts.fresh ? loadLight() : reload())
      let worked = false
      for (const { id } of TEAM_STEPS) {
        if (away)
          break
        // Налив и чистка меняют очередь Писателя — перед его шагом она должна быть свежей
        if (id === 'drafts' && worked && sources.exact.value)
          await drafts.refresh()
        const w = teamWork(facts.value, id)
        if (!w.has) {
          set(id, 'skip', w.why)
          continue
        }
        set(id, 'run', w.why)
        worked = true
        const r = await step(id)
        set(id, r.skip ? 'skip' : r.ok ? 'done' : 'fail', r.note)
      }
    }
    finally {
      running.value = false
    }
  }

  const visible = useDocumentVisibility()
  let timer: ReturnType<typeof setInterval> | null = null
  const beat = () => {
    if (!away && visible.value === 'visible')
      loadPulse()
  }
  function startPulse() {
    if (timer)
      clearInterval(timer)
    timer = setInterval(beat, sources.exact.value ? PULSE_MS : PULSE_AWAY_MS)
  }
  // Открыли «Прокачать ИИ» или ушли с неё — другой шаг пульса. Ушли — облака снова
  // по сводке: она могла устареть, пока обход видел точные знания страницы
  watch(sources.exact, (v) => {
    if (timer)
      startPulse()
    if (!v && !away)
      loadLight()
  })
  // Точный список знает очередь Писателя: в ней снова есть страницы — память «пусто» не нужна
  watch(() => drafts.state.value?.queue, (q) => {
    if (q)
      emptyAt.value = 0
  })
  // Вернулись на вкладку браузера — пульс сразу, не ждать таймера
  watch(visible, (v) => {
    if (v === 'visible')
      beat()
  })

  onMounted(startPulse)
  onScopeDispose(() => {
    away = true
    if (timer)
      clearInterval(timer)
    timer = null
  })

  return { view, known, steps, running, pulse, light, drafts, run, reload, loadLight }
}
