<script setup lang="ts">
import type { CouncilConclusion, CouncilPage, CouncilSpeaker, CouncilStatus } from '@/utils/council'
import { createReusableTemplate, useDocumentVisibility, useElementSize, useLocalStorage } from '@vueuse/core'
import { Play, Users } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { useInjectedAgentWork } from '@/composables/admin/useAgentWork'
import { useCouncilStage } from '@/composables/admin/useCouncilStage'
import { cn } from '@/lib/utils'
import { COUNCIL_MAX_ROUNDS, COUNCIL_MAX_TURNS, COUNCIL_SEATS, COUNCIL_SPEAKER_NAME, COUNCIL_STATUS_LABEL } from '@/utils/council'
import { COUNCIL_BUTTON } from '@/utils/councilScene'
import { COUNCIL_PILL, councilClock, councilIsToday, councilOwnerLine, councilPlanOf, councilStations } from '@/utils/councilStage'

definePageMeta({ layout: 'admin' })

/*
 * «Совет агентов» (18.12.2026). Владелец: «штаб, где они собираются каждый день
 * и делятся данными… я должен видеть, как они совещаются и приходят к выводу».
 *
 * Доклады — факты из таблиц агентов, без ИИ. Дальше владелец жмёт «Начать
 * совет», и страница просит реплики по одной (POST /api/admin/council/step).
 * Ушёл со страницы или спрятал вкладку — реплик никто не просит, совет на
 * паузе; вернулся — продолжается.
 *
 * Вид — сцена из Claude Design (22.12.2026): слева круглый стол с роботами
 * (CouncilTable), справа карточка Главного и стенограмма, ниже — итог, доклады
 * карточками сотрудников, протоколы и расписание. Что на сцене сейчас, решает
 * useCouncilStage: он показывает реплики по очереди, поэтому пилюля и карточки
 * идут за сценой, а не за базой.
 */

const errorText = (e: any, fallback: string) => e?.data?.message || e?.statusMessage || fallback
const route = useRoute()
const router = useRouter()
const selected = computed(() => (typeof route.query.id === 'string' ? route.query.id : null))

const { data, error, pending, refresh } = useAsyncData(
  'admin-council',
  () => adminFetch<CouncilPage>('/api/admin/council', { query: selected.value ? { id: selected.value } : {} }),
  { server: false, watch: [selected] },
)

const current = computed(() => data.value?.current ?? null)
const open = computed(() => data.value?.meetings.find(m => ['gathered', 'running', 'paused'].includes(m.status)) ?? null)
const reports = computed(() => {
  const msgs = current.value?.messages.filter(m => m.kind === 'report') ?? []
  return COUNCIL_SEATS.map(seat => ({ seat, msg: msgs.find(m => m.speaker === seat.id) ?? null })).filter(r => r.msg)
})

// ---------- расписание (шаг 5) ----------

const siteInput = ref('')
watch(() => data.value?.schedule.siteUrl, (v) => {
  siteInput.value = v ?? ''
}, { immediate: true })
const savingSite = ref(false)
async function saveSite() {
  if (savingSite.value)
    return
  savingSite.value = true
  try {
    const r = await adminFetch<{ url: string | null }>('/api/admin/council/site', { method: 'POST', body: { url: siteInput.value } })
    toast.success(r.url ? `Совет будет собираться в 10:00 на ${r.url.replace('https://', '')}` : 'Сбор по расписанию выключен')
    await refresh()
  }
  catch (e) {
    toast.error(errorText(e, 'Не удалось сохранить адрес'))
  }
  finally {
    savingSite.value = false
  }
}

// ---------- обсуждение (шаг 2) ----------

const running = computed(() => current.value?.meeting.status === 'running')
const looping = ref(false)
const stepError = ref<string | null>(null)
/** Страница на экране. Админка держит страницы в памяти (keepalive): уход — onDeactivated */
const here = ref(true)
const tab = useDocumentVisibility()
/** Владелец смотрит. Нет — реплик не просим и сцену не играем */
const watching = () => here.value && tab.value === 'visible'

/** Кто сейчас пишет: агент из очереди вопросов, иначе Главный */
const writer = computed<CouncilSpeaker>(() => {
  const m = current.value?.meeting
  if (!m || m.concluding || !m.queue.length)
    return 'host'
  return m.queue[0]!.to
})

const pause = (ms: number) => new Promise(r => setTimeout(r, ms))

/** Реплики по одной, пока совет идёт, страница открыта и вкладка видна */
async function talkLoop() {
  if (looping.value || !current.value)
    return
  const id = current.value.meeting.id
  looping.value = true
  stepError.value = null
  try {
    while (watching() && current.value?.meeting.id === id && current.value.meeting.status === 'running') {
      try {
        const r = await adminFetch<{ done: boolean }>('/api/admin/council/step', { method: 'POST', body: { id } })
        await refresh()
        if (r.done)
          break
      }
      catch (e: any) {
        // Реплику пишет вторая вкладка — ждём её и перечитываем
        if (e?.statusCode === 409 && errorText(e, '') === 'busy') {
          await pause(3000)
          await refresh()
          continue
        }
        stepError.value = errorText(e, 'Реплика не получилась')
        break
      }
    }
  }
  finally {
    looping.value = false
  }
}

const starting = ref(false)
async function start() {
  if (!current.value || starting.value)
    return
  starting.value = true
  try {
    await adminFetch('/api/admin/council/start', { method: 'POST', body: { id: current.value.meeting.id } })
    await refresh()
    talkLoop()
  }
  catch (e) {
    toast.error(errorText(e, 'Не удалось начать совет'))
  }
  finally {
    starting.value = false
  }
}

// Вернулся на страницу или во вкладку — совет продолжается
function goOn() {
  if (watching() && running.value && !stepError.value)
    talkLoop()
}
watch(() => [current.value?.meeting.id, current.value?.meeting.status, watching()], goOn)
onDeactivated(() => {
  here.value = false
})
useRefreshOnReturn((isReturn) => {
  if (!isReturn)
    return
  here.value = true
  goOn()
  // Не идёт — перечитать: за это время могли собрать новый совет или закрыть этот
  if (!looping.value)
    refresh()
})
onBeforeUnmount(() => {
  here.value = false
})

function resume() {
  stepError.value = null
  talkLoop()
}

// ---------- сцена ----------

const latest = computed(() => !!current.value && current.value.meeting.id === data.value?.meetings[0]?.id)
const stage = reactive(useCouncilStage(() => (current.value && data.value?.talk
  ? { ...current.value, latest: latest.value, next: writer.value, typing: looping.value, away: !watching() }
  : null)))
/** Разговор показан до конца — можно открывать итог */
const settled = computed(() => !stage.phase || ['idle', 'ask', 'work', 'closed', 'postponed'].includes(stage.phase))
/** Совета нет — ни разу не собирали или последний не состоялся: роботы ждут за столом */
const never = computed(() => !!data.value?.installed && !current.value)
const gathering = ref(false)
/** Нажали «Собрать совет» — роботы встали и ушли за докладами, вернутся по одному */
const fetching = computed(() => gathering.value && (never.value || stage.phase === 'idle'))
const phase = computed(() => (fetching.value ? 'gather' : never.value ? 'idle' : stage.phase))
const pill = computed(() => (phase.value ? COUNCIL_PILL[stage.paused ? 'paused' : phase.value] : null))

async function gather() {
  if (gathering.value)
    return
  gathering.value = true
  try {
    // Роботы успевают уйти за докладами, даже если доклады готовы сразу
    const [r] = await Promise.all([adminFetch<{ id: number, created: boolean }>('/api/admin/council/gather', { method: 'POST' }), fetching.value && pause(1200)])
    toast.success(r.created ? 'Совет собран — доклады готовы' : 'Совет уже собран сегодня')
    if (selected.value)
      await router.replace({ query: {} })
    await refresh()
  }
  catch (e) {
    toast.error(errorText(e, 'Не удалось собрать совет'))
  }
  finally {
    gathering.value = false
  }
}

/** Две колонки — от 860 px под страницу (сбоку меню админки), иначе одна, как на телефоне */
const page = shallowRef<HTMLElement | null>(null)
const { width } = useElementSize(page)
const wide = computed(() => width.value >= 860)

/** Кнопка страницы одна. Открыт старый протокол — к последнему совету; последний доигран — собрать новый */
const toLatest = computed(() => !!current.value && !latest.value)
const canGather = computed(() => latest.value && settled.value && phase.value !== 'idle' && !open.value && !fetching.value)
/** Стоит в шапке сцены, а на телефоне — под карточкой. Имя страницы — в строке админки (layouts/Admin.vue) */
const [DefineAction, Action] = createReusableTemplate<{ look: string }>()

// На телефоне Главный говорит нижним листом: сам — один раз за совет, дальше карточка ждёт под сценой
const sheet = ref(false)
const sheetSeen = useLocalStorage('admin-council-sheet', 0)
watch(() => (stage.phase === 'ask' && width.value && !wide.value ? current.value?.meeting.id : null), (id) => {
  sheet.value = !!id && sheetSeen.value !== id
  if (id)
    sheetSeen.value = id
}, { immediate: true })

/** Протоколы — внизу страницы, а сцена выбранного совета — вверху */
const toScene = () => page.value?.scrollIntoView({ block: 'start' })

// Роботы на «Прокачать ИИ» и «Умном закупе» уходят на совет, пока он идёт (шаг 4)
const work = useInjectedAgentWork()
// Открыт свежий совет — страница знает точно; старый протокол — пусть решает пульс
watch([running, latest, here], ([on, fresh, shown]) => {
  work.councilHere.value = !shown ? null : on ? true : fresh ? false : null
}, { immediate: true })
onBeforeUnmount(() => {
  work.councilHere.value = null
})

// ---------- итог ----------

const conclusions = computed(() => current.value?.conclusions ?? [])
const waits = (kind: CouncilConclusion['kind']) => conclusions.value.filter(c => c.kind === kind && c.status === 'open')
/** Ответ на план уходит на сервер */
const planning = ref(false)
const today = computed(() => !!current.value && councilIsToday(current.value.meeting.gatheredAt))
/** Можно одобрить прямо здесь; до миграции плана — отмечают в «Умном закупе», как раньше */
const canPlan = computed(() => !!data.value?.plan)
const ask = computed(() => ({
  // Снятые раньше в «Умном закупе» — в списке, но без галочки: их можно вернуть
  actions: canPlan.value ? conclusions.value.filter(c => c.kind === 'action' && c.status !== 'done') : waits('action'),
  owner: waits('owner'),
  today: today.value,
  plan: canPlan.value,
  busy: planning.value,
}))

// ---------- план: «Одобрить», «Изменить», «Не делать» ----------

const planEdit = ref(false)
/** Снятые дела: сначала — те, что уже отклонены */
const planOff = ref<number[]>([])
watch(() => [current.value?.meeting.id, conclusions.value.map(c => `${c.id}${c.status}`).join()], () => {
  planOff.value = conclusions.value.filter(c => c.kind === 'action' && c.status === 'rejected').map(c => c.id)
  planEdit.value = false
}, { immediate: true })

async function answer(reject: number[], approve: boolean) {
  if (planning.value || !current.value)
    return
  planning.value = true
  try {
    await adminFetch('/api/admin/council/plan', { method: 'POST', body: { id: current.value.meeting.id, reject, approve } })
  }
  catch (e) {
    toast.error(errorText(e, 'План не сохранился'))
  }
  finally {
    // И после отказа: план могли поменять в другой вкладке
    await refresh()
    planning.value = false
  }
}
const planItems = computed(() => councilPlanOf(conclusions.value))
/** Владелец что-то снял; refused — снял всё */
const dropped = computed(() => canPlan.value && conclusions.value.some(c => c.kind === 'action' && c.status === 'rejected'))
const refused = computed(() => dropped.value && !planItems.value.length)
/** Карточка плана вместо обращения Главного — у свежего совета, на который ответили здесь */
const planShown = computed(() => latest.value && (stage.phase === 'work' || (stage.phase === 'closed' && (dropped.value || !!current.value?.meeting.approvedAt))))
/** Роботы за своими столами: план одобрен и что-то в нём осталось */
const atWork = computed(() => (planShown.value && !refused.value && current.value?.meeting.approvedAt
  ? { stations: councilStations([...work.view.value.agents, ...(work.buy.view.value?.agents ?? [])]), plan: planItems.value.map(c => c.status === 'done') }
  : null))
const ownerLine = computed(() => (current.value && settled.value ? councilOwnerLine(current.value.meeting, conclusions.value) : null))
const KIND_TITLE: Record<CouncilConclusion['kind'], string> = { action: 'Что сделать', postponed: 'Перенесено: не хватило данных', owner: 'Решите вы' }
const conclusionGroups = computed(() => (['action', 'owner', 'postponed'] as const)
  .map(kind => ({ kind, title: KIND_TITLE[kind], items: conclusions.value.filter(c => c.kind === kind) }))
  .filter(g => g.items.length))
const CONCL_STATUS: Record<CouncilConclusion['status'], string> = { open: '', done: 'Сделано', rejected: 'Не то' }
const usd = (n: number) => `$${n.toFixed(2)}`

const CARD = 'rounded-2xl bg-background shadow-[0_1px_3px_rgba(28,39,64,.1),0_6px_18px_rgba(28,39,64,.05)]'
const CHIP = 'inline-flex items-center whitespace-nowrap rounded-full px-2 py-[3px] text-xs font-semibold'
const STATUS_TONE: Record<CouncilStatus, string> = {
  gathered: 'bg-sky-100 text-sky-800',
  running: 'bg-green-100 text-green-700',
  paused: 'bg-amber-100 text-amber-800',
  done: 'bg-green-100 text-green-700',
  postponed: 'bg-amber-100 text-amber-800',
  cancelled: 'bg-neutral-100 text-neutral-500',
}
const when = (iso: string) => new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Almaty', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
const day = (iso: string) => new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Almaty', day: 'numeric', month: 'long' }).format(new Date(iso))
</script>

<template>
  <div class="mx-auto max-w-[1400px] px-3 pb-4 md:p-4" :class="{ 'pt-4': error || (data && !phase) }">
    <div ref="page" class="scroll-mt-20 text-[#1C2740]">
      <div class="mx-auto flex flex-col gap-4" :class="{ 'max-w-[620px]': width && !wide }">
        <ClientOnly>
          <p v-if="error" class="text-sm text-destructive">
            {{ errorText(error, 'Не удалось загрузить') }}
          </p>
          <div v-else-if="data && !data.installed" class="rounded-md bg-amber-50 p-3 text-sm text-amber-900" data-testid="council-not-installed">
            «Совет» появится после миграции 20261218120000_ai_council (CI «Миграции Supabase», APPLY).
          </div>
          <template v-else-if="data && width">
            <DefineAction v-slot="{ look }">
              <Button v-if="toLatest" as-child variant="outline" :class="look">
                <NuxtLink :to="{ query: {} }" data-testid="council-latest">
                  К последнему совету
                </NuxtLink>
              </Button>
              <Button v-else-if="canGather" variant="outline" :class="look" :disabled="gathering || pending" data-testid="council-gather" @click="gather()">
                <Users class="size-4" />
                {{ gathering ? 'Собираю…' : 'Собрать совет' }}
              </Button>
            </DefineAction>
            <!-- Старый несостоявшийся совет: сцены нет, кнопка — сразу под строкой админки -->
            <div v-if="!phase && toLatest" class="order-first" :class="wide ? 'flex' : 'grid'">
              <Action :look="wide ? '' : COUNCIL_BUTTON.second" />
            </div>

            <!-- Сцена и что рядом: справа, на телефоне — под ней -->
            <div v-if="phase && pill" class="flex" :class="wide ? 'h-[max(680px,calc(100dvh-172px))] gap-4' : 'flex-col gap-2.5'">
              <section
                :class="cn('flex min-w-0 flex-col overflow-hidden', CARD, wide ? 'flex-[3]' : width < 620 && '-mx-3 rounded-none md:-mx-4')"
                aria-label="Сцена совета"
              >
                <div
                  role="status"
                  class="flex shrink-0 text-[15px] font-semibold leading-5 text-[#3C4860]"
                  :class="wide ? 'h-[60px] items-center gap-3 px-4 pt-1.5' : 'flex-col items-start gap-1 px-3 pb-1 pt-2.5'"
                  data-testid="council-strip"
                  :data-phase="stage.paused ? 'paused' : phase"
                >
                  <span
                    class="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full font-extrabold tabular-nums"
                    :class="wide ? 'h-[34px] pl-3 pr-[15px] text-base' : 'h-[30px] pl-[11px] pr-[13px]'"
                    :style="{ background: pill.bg, color: pill.ink }"
                    data-testid="council-pill"
                  >
                    <span class="size-[9px] rounded-full" :class="{ 'council-ping': !['idle', 'closed', 'postponed'].includes(phase) }" :style="{ 'background': pill.dot, '--ping': `${pill.dot}88` }" />
                    {{ pill.text }}{{ stage.at ? ` · ${councilClock(stage.at)}` : '' }}
                  </span>
                  <span class="min-w-0 text-pretty" :class="wide ? 'line-clamp-2' : 'line-clamp-1'" data-testid="council-strip-line">{{ fetching ? 'Роботы пошли за докладами' : never ? 'Советов ещё не было' : stage.line }}</span>
                  <Action v-if="wide" look="ml-auto" />
                </div>
                <AdminCouncilTable
                  :wide="wide"
                  :phase="phase"
                  :seated="fetching ? 0 : stage.seated"
                  :shown="stage.shown"
                  :speaker="stage.speaker"
                  :step="stage.step"
                  :ideas="stage.ideas"
                  :actions="conclusions.filter(c => c.kind === 'action').length"
                  :writing="stage.writing"
                  :away="sheet"
                  :refused="refused"
                  :work="atWork"
                />
              </section>

              <div class="flex min-w-0 flex-col" :class="wide ? 'flex-[2] gap-4' : 'gap-2.5'">
                <!-- Совета нет: собирает владелец -->
                <section v-if="phase === 'idle' || fetching" class="flex shrink-0 flex-col gap-3.5 p-4 md:p-5" :class="CARD" data-testid="council-empty">
                  <h2 class="text-xl font-extrabold leading-[26px] tracking-[-0.01em]">
                    Соберём совет?
                  </h2>
                  <p class="text-[15px] font-medium leading-[21px] text-pretty text-[#3C4860] max-md:order-last">
                    Роботы принесут доклады — цифры из базы, бесплатно и без ИИ. Разговор начнёте вы.
                  </p>
                  <Button :class="COUNCIL_BUTTON.main" :disabled="gathering || pending" data-testid="council-gather" @click="gather()">
                    <Users class="size-5" />
                    {{ gathering ? 'Собираю…' : 'Собрать совет' }}
                  </Button>
                </section>

                <!-- Собрались: разговор начинает владелец -->
                <section v-else-if="phase === 'gather'" class="flex shrink-0 flex-col gap-3.5 p-4 md:p-5" :class="CARD">
                  <h2 class="text-xl font-extrabold leading-[26px] tracking-[-0.01em]">
                    Доклады готовы
                  </h2>
                  <p class="text-[15px] font-medium leading-[21px] text-pretty text-[#3C4860] max-md:order-last" data-testid="council-next">
                    Главный спросит агентов и подведёт итог — до {{ COUNCIL_MAX_ROUNDS }} кругов и {{ COUNCIL_MAX_TURNS }} реплик.
                    Уйдёте со страницы — будет пауза.
                  </p>
                  <Button :class="COUNCIL_BUTTON.main" :disabled="starting" data-testid="council-start" @click="start()">
                    <Play class="size-5" />
                    {{ starting ? 'Начинаю…' : 'Начать совет' }}
                  </Button>
                </section>

                <!-- Пауза или сбой модели -->
                <section v-else-if="stage.paused" class="flex shrink-0 flex-col gap-3 rounded-2xl bg-[#FFF1D2] p-4 text-[#7A4A00] md:p-5" data-testid="council-paused">
                  <p class="text-base font-bold leading-[22px] text-pretty [overflow-wrap:anywhere]">
                    {{ stepError ?? 'Совет на паузе — продолжится, пока вы на этой странице.' }}
                  </p>
                  <Button :class="COUNCIL_BUTTON.main" data-testid="council-resume" @click="resume()">
                    Продолжить
                  </Button>
                </section>

                <!-- Главный говорит владельцу -->
                <section
                  v-else-if="phase === 'ask'"
                  :class="cn('relative flex flex-col p-4 md:p-5', CARD, wide && 'council-up max-h-[calc(100%-184px)] shadow-[0_0_0_2.5px_#2F80ED,0_18px_40px_rgba(31,72,150,.2)]')"
                  aria-label="Главный обращается к вам"
                >
                  <svg v-if="wide" class="absolute -left-6 top-32" width="26" height="44" viewBox="0 0 26 44" aria-hidden="true">
                    <path d="M26 2 L2.5 22 L26 42" fill="#fff" stroke="#2F80ED" stroke-width="2.5" stroke-linejoin="round" />
                  </svg>
                  <AdminCouncilAsk v-bind="ask" v-model:off="planOff" v-model:edit="planEdit" @approve="answer(planOff, true)" @refuse="answer(ask.actions.map(c => c.id), false)" />
                </section>

                <!-- Ответ владельца: план в деле или «ничего не меняем» -->
                <AdminCouncilPlan
                  v-else-if="planShown"
                  class="council-in shrink-0 p-3.5 md:p-[18px]" :class="[CARD, { 'max-h-[calc(100%-184px)]': wide }]"
                  :items="planItems"
                  :owner="ask.owner"
                  :today="today"
                  :busy="planning"
                  :can-return="phase === 'closed' && (refused || (dropped && !current?.meeting.approvedAt))"
                  @back="answer([], false)"
                />

                <div v-if="!wide && (toLatest || canGather)" class="grid">
                  <Action :look="COUNCIL_BUTTON.second" />
                </div>

                <!-- Телефон: сцена и стенограмма — на одном экране, над нижней панелью -->
                <AdminCouncilTranscript
                  :class="[CARD, wide ? 'min-h-[168px] flex-1' : { 'h-[max(230px,calc(100dvh-210px-96.4vw))] md:h-80': !settled && phase !== 'gather' }]"
                  :lines="stage.lines"
                  :current-id="stage.currentId"
                  :writing="stage.writing"
                  :free="!wide && settled"
                  :owner="ownerLine"
                  :note="phase === 'idle' ? 'Здесь будет разговор роботов' : phase === 'gather' ? 'Разговор начнётся, когда вы нажмёте «Начать совет»' : settled ? 'Разговора не было' : 'Разговор ещё не начался'"
                />
              </div>
            </div>

            <!-- Итог -->
            <section v-if="settled && conclusionGroups.length" class="flex flex-col gap-3 p-4 md:p-5" :class="CARD" data-testid="council-conclusions">
              <h2 class="text-base font-extrabold">
                Итог
              </h2>
              <div v-for="g in conclusionGroups" :key="g.kind" class="flex flex-col gap-1.5" data-testid="council-conclusion-group" :data-kind="g.kind">
                <span class="text-xs font-medium text-muted-foreground">{{ g.title }}</span>
                <div v-for="c in g.items" :key="c.id" class="rounded-xl bg-muted/50 px-3 py-2 text-sm" data-testid="council-conclusion" :data-status="c.status">
                  <div class="flex flex-wrap items-start gap-2">
                    <span class="min-w-0 flex-1 [overflow-wrap:anywhere]">{{ c.text }}</span>
                    <span v-if="CONCL_STATUS[c.status]" :class="[CHIP, c.status === 'done' ? 'bg-green-100 text-green-700' : 'bg-neutral-100 text-neutral-500']">{{ CONCL_STATUS[c.status] }}</span>
                  </div>
                  <p v-if="c.why" class="mt-0.5 text-xs text-muted-foreground">
                    {{ c.why }}
                  </p>
                  <div v-if="c.refs.length" class="mt-1 flex flex-wrap gap-1" data-testid="council-refs">
                    <span v-for="(r, i) in c.refs" :key="i" class="rounded-full bg-background px-2 py-0.5 text-xs text-muted-foreground">{{ COUNCIL_SPEAKER_NAME[r.speaker] }}: {{ r.label }}</span>
                  </div>
                </div>
              </div>
              <NuxtLink v-if="phase !== 'ask' && !planShown && conclusions.some(c => c.kind !== 'postponed' && c.status === 'open')" to="/admin/purchasing" class="text-sm font-medium text-primary hover:underline" data-testid="council-to-purchasing">
                Отметить в «Умном закупе» →
              </NuxtLink>
            </section>

            <!-- Доклады: карточки сотрудников -->
            <section v-if="reports.length" class="@container" aria-label="Доклады">
              <ul class="grid gap-3 @min-[560px]:grid-cols-2 @min-[1000px]:grid-cols-4 @min-[1000px]:gap-4" data-testid="council-reports">
                <AdminCouncilReportCard v-for="r in reports" :key="r.seat.id" :seat="r.seat" :report="r.msg!" />
              </ul>
            </section>

            <!-- Сцены нет (старый несостоявшийся совет) — сведения о нём сразу сверху -->
            <div class="grid items-start gap-4" :class="{ 'grid-cols-3': wide && current, 'grid-cols-2': wide && !current, 'order-first': current && !phase }">
              <section v-if="current" class="flex flex-col gap-2 p-4" :class="CARD" data-testid="council-head" :data-status="current.meeting.status">
                <div class="flex flex-wrap items-center gap-2">
                  <h2 class="text-base font-extrabold">
                    Совет {{ day(current.meeting.gatheredAt) }}
                  </h2>
                  <span :class="[CHIP, STATUS_TONE[current.meeting.status]]" data-testid="council-status">{{ COUNCIL_STATUS_LABEL[current.meeting.status] }}</span>
                </div>
                <p class="text-sm text-muted-foreground" data-testid="council-period">
                  Доклады за {{ when(current.meeting.periodFrom) }} — {{ when(current.meeting.periodTo) }}
                </p>
                <p v-if="current.meeting.summary" class="text-sm" data-testid="council-summary">
                  {{ current.meeting.summary }}
                </p>
                <p v-if="!data.talk" class="rounded-md bg-amber-50 p-3 text-sm text-amber-900" data-testid="council-talk-not-installed">
                  Обсуждение появится после миграции 20261218140000_ai_council_talk (CI «Миграции Supabase», APPLY).
                </p>
                <p v-if="running || current.meeting.turns" class="text-xs text-muted-foreground" data-testid="council-progress">
                  Круг {{ current.meeting.round }} из {{ COUNCIL_MAX_ROUNDS }} · реплик {{ current.meeting.turns }} из {{ COUNCIL_MAX_TURNS }} · потрачено {{ usd(current.meeting.costUsd) }}
                  · за месяц {{ usd(data.budget.spentUsd) }} из {{ usd(data.budget.budgetUsd) }}
                </p>
              </section>

              <!-- Сбор в 10:00, ждёт до 20:00, сообщение в Telegram -->
              <section class="flex flex-col gap-2 p-4" :class="CARD" data-testid="council-schedule">
                <h2 class="text-base font-extrabold">
                  Расписание
                </h2>
                <p v-if="!data.schedule.installed" class="rounded-md bg-amber-50 p-2 text-sm text-amber-900" data-testid="council-schedule-not-installed">
                  Сбор в 10:00 появится после миграции 20261221120000_ai_council_schedule (CI «Миграции Supabase», APPLY).
                </p>
                <template v-else>
                  <p class="text-sm text-pretty" data-testid="council-schedule-state" :data-on="data.schedule.siteUrl ? '' : undefined">
                    {{ data.schedule.siteUrl
                      ? 'Каждый день в 10:00 совет собирается сам и пишет вам в Telegram. Ждёт вас до 20:00.'
                      : 'Выключено. Задайте адрес сайта — и совет будет собираться сам в 10:00.' }}
                  </p>
                  <form class="flex flex-col gap-2" @submit.prevent="saveSite()">
                    <label class="text-xs text-muted-foreground" for="council-site">Адрес сайта, где есть «Совет»</label>
                    <Input id="council-site" v-model="siteInput" placeholder="dev.uhti.kz" autocomplete="off" data-testid="council-site-input" />
                    <Button type="submit" size="sm" variant="outline" :disabled="savingSite || siteInput.trim() === (data.schedule.siteUrl ?? '')" data-testid="council-site-save">
                      {{ savingSite ? 'Сохраняю…' : siteInput.trim() || !data.schedule.siteUrl ? 'Сохранить' : 'Выключить' }}
                    </Button>
                  </form>
                </template>
              </section>

              <!-- Протоколы -->
              <nav class="flex flex-col gap-1 p-4" :class="CARD" aria-label="Советы" data-testid="council-list">
                <h2 class="pb-1 text-base font-extrabold">
                  Протоколы
                </h2>
                <p v-if="!data.meetings.length" class="text-sm text-muted-foreground" data-testid="council-list-empty">
                  Советов ещё не было
                </p>
                <div v-else class="-mx-2 flex max-h-72 flex-col gap-1 overflow-y-auto">
                  <NuxtLink
                    v-for="m in data.meetings"
                    :key="m.id"
                    :to="{ query: { id: m.id } }"
                    class="flex items-center justify-between gap-2 rounded-lg px-2 py-2 text-sm hover:bg-muted"
                    :class="{ 'bg-muted font-medium': current?.meeting.id === m.id }"
                    data-testid="council-meeting"
                    :data-status="m.status"
                    @click="toScene()"
                  >
                    <span class="min-w-0 truncate">{{ day(m.gatheredAt) }}</span>
                    <span :class="[CHIP, STATUS_TONE[m.status]]">{{ COUNCIL_STATUS_LABEL[m.status] }}</span>
                  </NuxtLink>
                </div>
              </nav>
            </div>

            <!-- Телефон: Главный встал перед владельцем, карточка — нижним листом -->
            <Drawer v-if="!wide" v-model:open="sheet">
              <DrawerContent
                class="mx-auto max-w-[620px] data-[vaul-drawer-direction=bottom]:max-h-[calc(100dvh-210px)]"
                overlay-class="bg-[rgba(23,34,64,.34)] backdrop-blur-none"
                :aria-describedby="undefined"
              >
                <DrawerTitle class="sr-only">
                  Главный обращается к вам
                </DrawerTitle>
                <div class="pointer-events-none absolute bottom-full left-1/2 -mb-2.5 h-[198px] w-[138px] -translate-x-1/2 [clip-path:inset(-20px_-60px_10px)]" aria-hidden="true">
                  <AdminCouncilRobot role="main" mood="talk" pose="open" move="rock" :look="{ x: 0, y: 0.3 }" />
                </div>
                <AdminCouncilAsk v-bind="ask" v-model:off="planOff" v-model:edit="planEdit" class="px-4 pb-4 pt-1.5" @approve="answer(planOff, true)" @refuse="answer(ask.actions.map(c => c.id), false)" />
              </DrawerContent>
            </Drawer>
          </template>
          <div v-else class="flex flex-col gap-4 md:flex-row" aria-hidden="true">
            <Skeleton class="h-[calc(68px+96.4vw)] w-full rounded-2xl max-md:-mx-3 max-md:w-auto max-md:rounded-none md:h-[max(680px,calc(100dvh-172px))] md:flex-[3]" />
            <Skeleton class="h-80 w-full rounded-2xl md:h-[max(680px,calc(100dvh-172px))] md:flex-[2]" />
          </div>
        </ClientOnly>
      </div>
    </div>
  </div>
</template>

<style scoped>
.council-ping {
  animation: council-ping 1.4s ease-out infinite;
}
@keyframes council-ping {
  from {
    box-shadow: 0 0 0 0 var(--ping);
  }
  to {
    box-shadow: 0 0 0 8px transparent;
  }
}
.council-in {
  animation: council-in 0.4s cubic-bezier(0.3, 1.3, 0.5, 1) both;
}
@keyframes council-in {
  from {
    opacity: 0;
    transform: translateY(8px) scale(0.96);
  }
}
.council-up {
  animation: council-up 0.5s cubic-bezier(0.3, 1.1, 0.5, 1) both;
}
@keyframes council-up {
  from {
    opacity: 0;
    transform: translateY(40px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .council-ping,
  .council-in,
  .council-up {
    animation: none;
  }
}
</style>
