import type { CouncilConclusion, CouncilMeeting, CouncilMessage, CouncilSeatId, CouncilSpeaker } from '@/utils/council'
import type { CouncilPhase } from '@/utils/councilStage'
import { computed, onScopeDispose, ref, watch } from 'vue'
import { COUNCIL_SEATS, councilSceneDwell, councilScenePlan } from '@/utils/council'
import { COUNCIL_MOTION, councilIdeas, councilIdeaSteps, councilSeatOf, councilStageLine } from '@/utils/councilStage'

/**
 * Ход сцены «Совета» (22.12.2026): какой сейчас кадр, кто говорит, что уже
 * прозвучало. Только показывает то, что пришло с сервера, — запросов не шлёт.
 *
 * Реплики приходят быстрее, чем их успеваешь прочесть (Главный пишет все
 * вопросы круга разом), поэтому каждая держится councilSceneDwell и следующие
 * ждут очереди; стенограмма идёт за сценой и вперёд не забегает. Итог на
 * глазах — идеи ложатся стикерами, складываются в план, потом Главный говорит
 * владельцу. Открыл страницу посреди совета — сразу последняя реплика, открыл
 * законченный — сразу последний кадр: прошлое не проигрывается. Ушёл на другую
 * страницу или вкладку — сцена ждёт: вернётся и досмотрит с того же места.
 */
export interface CouncilStageSource {
  meeting: CouncilMeeting
  messages: CouncilMessage[]
  conclusions: CouncilConclusion[]
  /** Самый свежий совет: у прошлых кадра «Главный говорит вам» нет */
  latest: boolean
  /** Кто пишет следующую реплику */
  next: CouncilSpeaker
  /** Реплика пишется прямо сейчас */
  typing: boolean
  /** Владелец не смотрит: ушёл со страницы или на другую вкладку */
  away: boolean
}

const SEATS = COUNCIL_SEATS.length
const still = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export function useCouncilStage(source: () => CouncilStageSource | null) {
  const src = computed(source)
  const status = computed(() => src.value?.meeting.status ?? null)
  const over = computed(() => status.value === 'done' || status.value === 'postponed')
  /** Вопросы круга написаны разом, а звучат по одному: время реплики — не раньше предыдущей */
  const plan = computed(() => {
    let at = ''
    return src.value
      ? councilScenePlan(src.value.messages, over.value ? null : src.value.next).map(m => ({ ...m, at: at = m.at > at ? m.at : at }))
      : []
  })
  const ideas = computed(() => councilIdeas(src.value?.conclusions ?? []))

  /** Сколько уже сидит; следующий по COUNCIL_ENTER_ORDER как раз идёт к столу */
  const seated = ref(0)
  const shownId = ref<number | null>(null)
  /** Дошли до итога: идеи на столе или уже план, и шаг внутри кадра */
  const finale = ref<{ phase: 'ideas' | 'agree', step: number } | null>(null)
  /** Всё показано — последний кадр */
  const settled = ref(false)
  let entered = false
  let shownAt = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  const index = computed(() => plan.value.findIndex(m => m.id === shownId.value))
  const shown = computed(() => plan.value[index.value] ?? null)
  const caughtUp = computed(() => index.value === plan.value.length - 1)

  function show(id: number) {
    shownId.value = id
    shownAt = Date.now()
  }
  function later(ms: number, step: () => void) {
    timer = setTimeout(() => {
      step()
      play()
    }, Math.max(0, ms))
  }

  function playFinale({ phase, step }: { phase: 'ideas' | 'agree', step: number }) {
    if (phase === 'ideas' && step < councilIdeaSteps(ideas.value))
      later(step < ideas.value.length ? COUNCIL_MOTION.sticker : COUNCIL_MOTION.vote, () => (finale.value = { phase, step: step + 1 }))
    else if (phase === 'ideas')
      later(COUNCIL_MOTION.ideasHold, () => (finale.value = { phase: 'agree', step: 0 }))
    else if (!step)
      later(COUNCIL_MOTION.agree, () => (finale.value = { phase, step: 1 }))
    else
      later(COUNCIL_MOTION.agreed, () => (settled.value = true))
  }

  /** Следующий шаг сцены */
  function play() {
    clearTimeout(timer)
    if (!src.value || src.value.away || settled.value || status.value === 'cancelled')
      return
    if (status.value === 'gathered') {
      if (seated.value < SEATS)
        later(COUNCIL_MOTION.enter, () => seated.value++)
      return
    }
    // Начали, пока рассаживались, — остальные занимают места разом
    seated.value = SEATS
    if (finale.value)
      return playFinale(finale.value)
    const items = plan.value
    if (!items.length) {
      // Реплик ещё нет — ждём; закрыт без единой — кончился бюджет
      settled.value = over.value
      return
    }
    // Начался при открытой странице — с первой реплики; показанная пропала — к последней
    if (shownId.value === null)
      show(items[0]!.id)
    else if (index.value < 0)
      show(items.at(-1)!.id)
    const item = shown.value!
    const rest = councilSceneDwell(item.body) - (Date.now() - shownAt)
    const next = items[index.value + 1]
    if (next) {
      later(rest, () => show(next.id))
    }
    else if (status.value === 'done' && item.kind === 'conclusion' && ideas.value.length) {
      finale.value = { phase: 'ideas', step: 0 }
      playFinale(finale.value)
    }
    else if (over.value) {
      later(rest, () => (settled.value = true))
    }
  }

  /** Другой совет или первый показ: сразу последнее, что было */
  function reset() {
    finale.value = null
    settled.value = over.value
    shownId.value = plan.value.at(-1)?.id ?? null
    shownAt = Date.now()
    // Входят и садятся один раз за открытие страницы. Ждали совета за столом — ходили за докладами
    const enter = status.value === 'gathered' && !entered
    seated.value = enter && !still() ? 0 : SEATS
    entered ||= enter
  }

  watch(() => [src.value?.meeting.id, status.value, plan.value.map(m => m.id).join(), ideas.value.length, src.value?.away] as const, ([id], before) => {
    if (id !== before?.[0])
      reset()
    play()
  }, { immediate: true })
  onScopeDispose(() => clearTimeout(timer))

  const phase = computed<CouncilPhase | null>(() => {
    if (!src.value)
      return null
    // Последний не состоялся — роботы ждут за столом; старый такой протокол — без сцены
    if (status.value === 'cancelled')
      return src.value.latest ? 'idle' : null
    if (status.value === 'gathered')
      return 'gather'
    if (!settled.value)
      return finale.value?.phase ?? 'talk'
    if (status.value === 'postponed')
      return 'postponed'
    if (!src.value.latest)
      return 'closed'
    const actions = src.value.conclusions.filter(c => c.kind === 'action')
    if (actions.some(c => c.status === 'open'))
      return src.value.meeting.approvedAt ? 'work' : 'ask'
    // Дела решены — вопрос владельцу ждёт его в «Умном закупе», а не держит совет открытым
    return !actions.length && src.value.conclusions.some(c => c.kind === 'owner' && c.status === 'open') ? 'ask' : 'closed'
  })

  /** Идеи ещё ложатся на стол — слово Главного с итогом впереди */
  const concluded = computed(() => !finale.value || (finale.value.phase === 'agree' && finale.value.step > 0))
  /** Стенограмма: что уже прозвучало за столом */
  const lines = computed(() => {
    const said = settled.value ? plan.value : plan.value.slice(0, index.value + 1)
    return concluded.value ? said : said.filter(m => m.kind !== 'conclusion')
  })

  return {
    phase,
    seated,
    ideas,
    lines,
    /** Шаг кадра: сколько стикеров и «за» уже на столе; у вывода 1 — «Договорились» сказано */
    step: computed(() => finale.value?.step ?? 0),
    /** Реплика в облачке; у итога облачка нет — вместо него стикеры и план */
    shown: computed(() => (phase.value === 'talk' ? shown.value : null)),
    /** Строка стенограммы, которая звучит сейчас */
    currentId: computed(() => (!settled.value && concluded.value ? shownId.value : null)),
    /** Кто пишет: точки в его табличке, когда сцена догнала разговор */
    writing: computed(() => (src.value?.typing && status.value === 'running' && caughtUp.value ? src.value.next : null)),
    /** Совет начат, но реплик никто не просит: сбой модели или вкладку прятали */
    paused: computed(() => status.value === 'running' && !src.value?.typing),
    /** Время показанного момента */
    at: computed(() => {
      const m = src.value?.meeting
      if (!m || phase.value === 'idle')
        return null
      if (phase.value === 'work')
        return m.approvedAt
      // Закрыт — когда владелец решил последнее дело
      const decided = src.value!.conclusions.filter(c => c.kind === 'action')
      if (phase.value === 'closed' && decided.length && decided.every(c => c.status !== 'open' && c.decidedAt))
        return decided.map(c => c.decidedAt!).sort().at(-1)!
      return (phase.value === 'gather' ? null : settled.value ? m.finishedAt : shown.value?.at ?? m.startedAt) ?? m.gatheredAt
    }),
    /** Строка рядом с пилюлей */
    line: computed(() => (src.value && phase.value
      ? councilStageLine({
          phase: phase.value,
          seated: seated.value,
          note: lines.value.filter(m => m.speaker === 'host' && m.kind === 'note').at(-1)?.body ?? null,
          conclusions: src.value.conclusions,
          meeting: src.value.meeting,
        })
      : '')),
    /** Кто говорит: в разговоре — чья реплика, итог и слово владельцу — за Главным */
    speaker: computed<CouncilSeatId | null>(() => {
      if (phase.value === 'talk')
        return shown.value ? councilSeatOf(shown.value.speaker) : null
      return phase.value === 'ask' || (phase.value === 'agree' && concluded.value) ? 'main' : null
    }),
  }
}
