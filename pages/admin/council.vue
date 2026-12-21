<script setup lang="ts">
import type { CouncilConclusion, CouncilPage, CouncilSpeaker, CouncilStatus } from '@/utils/council'
import { Play, Users } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { useInjectedAgentWork } from '@/composables/admin/useAgentWork'
import { COUNCIL_MAX_ROUNDS, COUNCIL_MAX_TURNS, COUNCIL_SEATS, COUNCIL_SPEAKER_NAME, COUNCIL_STATUS_LABEL } from '@/utils/council'

definePageMeta({ layout: 'admin' })

/*
 * «Совет» агентов (18.12.2026), шаг 1 из 5. Владелец: «штаб, где они
 * собираются каждый день и делятся данными… я должен видеть, как они
 * совещаются и приходят к выводу». Здесь пока — доклады: каждый агент
 * говорит фактами из своих таблиц за период, без ИИ. Шаг 2 — Ведущий:
 * владелец жмёт «Начать совет», и страница просит реплики по одной
 * (POST /api/admin/council/step). Ушёл со страницы или спрятал вкладку —
 * реплик никто не просит, совет на паузе; вернулся — продолжается. Шаг 3 —
 * стол с роботами (components/admin/CouncilTable.vue) над лентой. Дальше:
 * роботы уходят с мест (4), сбор в 10:00 и Telegram (5) — карточка
 * «Расписание» слева (адрес сайта, куда стучится расписание базы).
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

const gathering = ref(false)
async function gather() {
  if (gathering.value)
    return
  gathering.value = true
  try {
    const r = await adminFetch<{ id: number, created: boolean }>('/api/admin/council/gather', { method: 'POST' })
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

const talk = computed(() => current.value?.messages.filter(m => m.kind !== 'report') ?? [])
const running = computed(() => current.value?.meeting.status === 'running')
const looping = ref(false)
const stepError = ref<string | null>(null)
const alive = { on: true }

/** Кто сейчас пишет: агент из очереди вопросов, иначе Ведущий */
const writer = computed<CouncilSpeaker>(() => {
  const m = current.value?.meeting
  if (!m || m.concluding || !m.queue.length)
    return 'host'
  return m.queue[0]!.to
})

const pause = (ms: number) => new Promise(r => setTimeout(r, ms))
const visible = () => typeof document === 'undefined' || document.visibilityState === 'visible'

/** Реплики по одной, пока совет идёт, страница открыта и вкладка видна */
async function talkLoop() {
  if (looping.value || !current.value)
    return
  const id = current.value.meeting.id
  looping.value = true
  stepError.value = null
  try {
    while (alive.on && visible() && current.value?.meeting.id === id && current.value.meeting.status === 'running') {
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
watch(() => [current.value?.meeting.id, current.value?.meeting.status], () => {
  if (running.value && !looping.value && !stepError.value)
    talkLoop()
})
function onVisible() {
  if (visible() && running.value && !stepError.value)
    talkLoop()
}
onMounted(() => document.addEventListener('visibilitychange', onVisible))
onBeforeUnmount(() => {
  alive.on = false
  document.removeEventListener('visibilitychange', onVisible)
})

// Роботы на «Прокачать ИИ» и «Умном закупе» уходят на совет, пока он идёт (шаг 4)
const work = useInjectedAgentWork()
// Открыт свежий совет — страница знает точно; старый протокол — пусть решает пульс
watch(() => [running.value, current.value?.meeting.id === data.value?.meetings[0]?.id], ([on, latest]) => {
  work.councilHere.value = on ? true : latest && current.value ? false : null
}, { immediate: true })
onBeforeUnmount(() => {
  work.councilHere.value = null
})

function resume() {
  stepError.value = null
  talkLoop()
}

const conclusions = computed(() => current.value?.conclusions ?? [])
const KIND_TITLE: Record<CouncilConclusion['kind'], string> = { action: 'Что сделать', postponed: 'Перенесено: не хватило данных', owner: 'Решите вы' }
const conclusionGroups = computed(() => (['action', 'owner', 'postponed'] as const)
  .map(kind => ({ kind, title: KIND_TITLE[kind], items: conclusions.value.filter(c => c.kind === kind) }))
  .filter(g => g.items.length))
const CONCL_STATUS: Record<CouncilConclusion['status'], string> = { open: '', done: 'Сделано', rejected: 'Не то' }
const usd = (n: number) => `$${n.toFixed(2)}`

const CARD = 'rounded-[20px] bg-background shadow-sm'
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
  <div class="mx-auto max-w-[1400px] space-y-4 p-4">
    <div class="flex flex-wrap items-center gap-3 px-1 pt-1.5">
      <div class="flex min-w-0 flex-[1_1_280px] flex-col gap-1">
        <h1 class="text-[26px] font-bold leading-tight tracking-[-0.02em]">
          Совет
        </h1>
        <p class="text-sm text-muted-foreground text-pretty">
          Агенты обеих команд собираются, докладывают, что узнали, и решают, что делать
        </p>
      </div>
      <Button :disabled="gathering || pending || !data?.installed || !!open" data-testid="council-gather" @click="gather()">
        <Users class="h-4 w-4" />
        {{ gathering ? 'Собираю…' : open ? 'Совет уже собран' : 'Собрать совет' }}
      </Button>
    </div>

    <ClientOnly>
      <p v-if="error" class="text-sm text-destructive">
        {{ errorText(error, 'Не удалось загрузить') }}
      </p>
      <div v-else-if="data && !data.installed" class="rounded-md bg-amber-50 p-3 text-sm text-amber-900" data-testid="council-not-installed">
        «Совет» появится после миграции 20261218120000_ai_council (CI «Миграции Supabase», APPLY).
      </div>
      <div v-else-if="data" class="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div class="flex flex-col gap-4 lg:w-64 lg:shrink-0">
          <!-- Протоколы -->
          <nav class="flex flex-col gap-1 p-3" :class="CARD" aria-label="Советы" data-testid="council-list">
            <span class="px-2 pb-1 text-xs font-medium text-muted-foreground">Протоколы</span>
            <p v-if="!data.meetings.length" class="px-2 py-1 text-sm text-muted-foreground" data-testid="council-list-empty">
              Советов ещё не было
            </p>
            <NuxtLink
              v-for="m in data.meetings"
              :key="m.id"
              :to="{ query: { id: m.id } }"
              class="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-muted"
              :class="{ 'bg-muted font-medium': current?.meeting.id === m.id }"
              data-testid="council-meeting"
              :data-status="m.status"
            >
              <span class="min-w-0 truncate">{{ day(m.gatheredAt) }}</span>
              <span :class="[CHIP, STATUS_TONE[m.status]]">{{ COUNCIL_STATUS_LABEL[m.status] }}</span>
            </NuxtLink>
          </nav>

          <!-- Расписание (шаг 5): сбор в 10:00, ждёт до 20:00, сообщение в Telegram -->
          <section class="flex flex-col gap-2 p-4" :class="CARD" data-testid="council-schedule">
            <span class="text-xs font-medium text-muted-foreground">Расписание</span>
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
                  {{ savingSite ? 'Сохраняю…' : siteInput.trim() ? 'Сохранить' : 'Выключить' }}
                </Button>
              </form>
            </template>
          </section>
        </div>

        <!-- Совет -->
        <div class="flex min-w-0 flex-1 flex-col gap-4">
          <div v-if="!current" class="flex flex-col items-start gap-2 p-5" :class="CARD" data-testid="council-empty">
            <h2 class="text-base font-semibold">
              Совета ещё не было
            </h2>
            <p class="text-sm text-muted-foreground">
              Нажмите «Собрать совет» — агенты подготовят доклады за последние сутки. Это бесплатно: доклады — цифры из базы, без ИИ.
            </p>
          </div>
          <template v-else>
            <section class="flex flex-col gap-2 p-5" :class="CARD" data-testid="council-head" :data-status="current.meeting.status">
              <div class="flex flex-wrap items-center gap-2">
                <h2 class="text-lg font-semibold">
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
              <template v-if="current.meeting.status === 'gathered'">
                <p class="text-sm text-muted-foreground" data-testid="council-next">
                  Доклады готовы. Совет начнётся, когда вы нажмёте «Начать совет»: Ведущий спросит агентов и подведёт итог —
                  не больше {{ COUNCIL_MAX_ROUNDS }} кругов и {{ COUNCIL_MAX_TURNS }} реплик. Уйдёте со страницы — совет встанет на паузу.
                </p>
                <div>
                  <Button :disabled="starting || !data.talk" data-testid="council-start" @click="start()">
                    <Play class="h-4 w-4" />
                    {{ starting ? 'Начинаю…' : 'Начать совет' }}
                  </Button>
                </div>
                <p v-if="!data.talk" class="rounded-md bg-amber-50 p-3 text-sm text-amber-900" data-testid="council-talk-not-installed">
                  Обсуждение появится после миграции 20261218140000_ai_council_talk (CI «Миграции Supabase», APPLY).
                </p>
              </template>
              <p v-if="running || current.meeting.turns" class="text-xs text-muted-foreground" data-testid="council-progress">
                Круг {{ current.meeting.round }} из {{ COUNCIL_MAX_ROUNDS }} · реплик {{ current.meeting.turns }} из {{ COUNCIL_MAX_TURNS }} · потрачено {{ usd(current.meeting.costUsd) }}
                · за месяц {{ usd(data.budget.spentUsd) }} из {{ usd(data.budget.budgetUsd) }}
              </p>
            </section>

            <!-- Стол с роботами (шаг 3) -->
            <section v-if="data.talk && current.meeting.status !== 'cancelled'" class="overflow-hidden px-5 pb-3 pt-2" :class="CARD">
              <AdminCouncilTable
                :meeting-id="current.meeting.id"
                :status="current.meeting.status"
                :messages="current.messages"
                :next="writer"
                :typing="looping"
              />
            </section>

            <!-- Итог -->
            <section v-if="conclusionGroups.length" class="flex flex-col gap-3 p-5" :class="CARD" data-testid="council-conclusions">
              <h3 class="text-base font-semibold">
                Итог
              </h3>
              <div v-for="g in conclusionGroups" :key="g.kind" class="flex flex-col gap-1.5" data-testid="council-conclusion-group" :data-kind="g.kind">
                <span class="text-xs font-medium text-muted-foreground">{{ g.title }}</span>
                <div v-for="c in g.items" :key="c.id" class="rounded-xl bg-muted/50 px-3 py-2 text-sm" data-testid="council-conclusion" :data-status="c.status">
                  <div class="flex flex-wrap items-start gap-2">
                    <span class="min-w-0 flex-1">{{ c.text }}</span>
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
              <NuxtLink v-if="conclusions.some(c => c.kind !== 'postponed' && c.status === 'open')" to="/admin/purchasing" class="text-sm font-medium text-primary hover:underline" data-testid="council-to-purchasing">
                Отметить в «Умном закупе» →
              </NuxtLink>
            </section>

            <!-- Обсуждение -->
            <section v-if="talk.length || running" class="flex flex-col gap-3 p-5" :class="CARD" data-testid="council-talk">
              <h3 class="text-base font-semibold">
                Обсуждение
              </h3>
              <div v-for="m in talk" :key="m.id" class="flex gap-3" data-testid="council-line" :data-speaker="m.speaker" :data-kind="m.kind">
                <div class="size-9 shrink-0">
                  <AdminAkRobot :role="m.speaker" mood="ready" class="size-full" />
                </div>
                <div class="flex min-w-0 flex-1 flex-col gap-1">
                  <span class="text-xs font-semibold">
                    {{ COUNCIL_SPEAKER_NAME[m.speaker] }}<span v-if="m.addressee" class="font-normal text-muted-foreground"> → {{ COUNCIL_SPEAKER_NAME[m.addressee] }}</span>
                  </span>
                  <p class="text-sm text-pretty" :class="{ 'font-medium': m.kind === 'conclusion' }" data-testid="council-line-body">
                    {{ m.body }}
                  </p>
                  <div v-if="m.refs.length" class="flex flex-wrap gap-1">
                    <span v-for="(r, i) in m.refs" :key="i" class="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{{ r.label }}</span>
                  </div>
                </div>
              </div>
              <p v-if="running && looping" class="text-sm text-muted-foreground" data-testid="council-typing" :data-speaker="writer">
                {{ COUNCIL_SPEAKER_NAME[writer] }} пишет…
              </p>
              <div v-else-if="running" class="flex flex-wrap items-center gap-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900" data-testid="council-paused">
                <span class="min-w-0 flex-1">{{ stepError ?? 'Совет на паузе — продолжится, пока вы на этой странице.' }}</span>
                <Button size="sm" data-testid="council-resume" @click="resume()">
                  Продолжить
                </Button>
              </div>
            </section>

            <div class="grid grid-cols-1 gap-4 xl:grid-cols-2" data-testid="council-reports">
              <section
                v-for="r in reports"
                :key="r.seat.id"
                class="flex gap-3 p-5"
                :class="CARD"
                data-testid="council-report"
                :data-speaker="r.seat.id"
              >
                <div class="size-14 shrink-0">
                  <AdminAkRobot :role="r.seat.id" mood="ready" class="size-full" />
                </div>
                <div class="flex min-w-0 flex-1 flex-col gap-2">
                  <div class="flex flex-wrap items-baseline gap-x-2">
                    <span class="font-semibold">{{ COUNCIL_SPEAKER_NAME[r.seat.id] }}</span>
                    <span class="text-xs text-muted-foreground">{{ r.seat.team }} · {{ r.seat.about }}</span>
                  </div>
                  <ul v-if="r.msg!.facts.length" class="flex flex-col gap-1.5 text-sm" data-testid="council-facts">
                    <li v-for="(f, i) in r.msg!.facts" :key="i" data-testid="council-fact">
                      <span class="text-muted-foreground">{{ f.label }}:</span>&#32;<span class="font-medium">{{ f.value }}</span>
                      <span v-if="f.hint" class="block text-xs text-muted-foreground">{{ f.hint }}</span>
                    </li>
                  </ul>
                  <p v-else class="text-sm text-muted-foreground" data-testid="council-quiet">
                    {{ r.msg!.body }}
                  </p>
                </div>
              </section>
            </div>
          </template>
        </div>
      </div>
      <div v-else class="flex flex-col gap-4" aria-hidden="true">
        <Skeleton class="h-24 w-full rounded-[20px]" />
        <Skeleton class="h-80 w-full rounded-[20px]" />
      </div>
    </ClientOnly>
  </div>
</template>
