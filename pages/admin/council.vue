<script setup lang="ts">
import type { CouncilPage, CouncilSpeaker, CouncilStatus } from '@/utils/council'
import { Store, Users } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { COUNCIL_SEATS, COUNCIL_SPEAKER_NAME, COUNCIL_STATUS_LABEL } from '@/utils/council'

definePageMeta({ layout: 'admin' })

/*
 * «Совет» агентов (18.12.2026), шаг 1 из 5. Владелец: «штаб, где они
 * собираются каждый день и делятся данными… я должен видеть, как они
 * совещаются и приходят к выводу». Здесь пока — доклады: каждый агент
 * говорит фактами из своих таблиц за период, без ИИ. Дальше: Ведущий и
 * выводы в «Умный закуп» (шаг 2), стол с роботами (3), роботы уходят с мест
 * (4), сбор в 10:00 и уведомление в Telegram (5).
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
const ROBOT: Partial<Record<CouncilSpeaker, 'main' | 'counter' | 'checker' | 'reader' | 'assessor' | 'describer'>> = {
  main: 'main',
  counter: 'counter',
  checker: 'checker',
  reader: 'reader',
  assessor: 'assessor',
  describer: 'describer',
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
        <!-- Протоколы -->
        <nav class="flex flex-col gap-1 p-3 lg:w-64 lg:shrink-0" :class="CARD" aria-label="Советы" data-testid="council-list">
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
              <p v-if="current.meeting.status === 'gathered'" class="text-sm text-muted-foreground" data-testid="council-next">
                Доклады готовы. Обсуждение с Ведущим и выводы в «Умный закуп» появятся следующим шагом.
              </p>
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
                  <AdminAkRobot v-if="ROBOT[r.seat.id]" :role="ROBOT[r.seat.id]" mood="ready" class="size-full" />
                  <span v-else class="flex size-full items-center justify-center rounded-2xl bg-primary/10 text-primary">
                    <Store class="size-7" />
                  </span>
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
