<script setup lang="ts">
import type { TeamPour } from '@/utils/aiAgentTeam'
import type { AkEntity, AkPanel, AkPhrase, AkRule, AkScope } from '@/utils/aiKnowledge'
import type { AkCleanupResult } from '@/utils/aiKnowledgeCleanup'
import { Ban, Bot, ExternalLink, Pencil, Plus, RefreshCw, Trash2, Undo2, X } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { useAgentTeam } from '@/composables/admin/useAgentTeam'
import { adminFetch } from '@/utils/adminFetch'
import { teamPourOf } from '@/utils/aiAgentTeam'
import { AK_RULE_MAX, AK_RULES_LIMIT, AK_SCOPE_LABEL } from '@/utils/aiKnowledge'
import { plural } from '@/utils/restockOrder'
import { scImpressions, scPlace } from '@/utils/searchConsole'

/*
 * «Прокачать ИИ» (3 декабря 2026). Владелец: «отдельный раздел — прокачать
 * ИИ, где можно вгрузить ему данные и там же видеть, чему научился ИИ, чтобы
 * он писал то, что хотят найти клиенты». Модель не переучивается: её знания —
 * запросы покупателей и правила, которые уходят ей с каждым заданием. Здесь
 * они видны целиком и правятся.
 */
definePageMeta({ layout: 'admin' })

const CARD = 'rounded-[20px] bg-background shadow-sm'
const SCOPES: AkScope[] = ['category', 'brand', 'product']
const LIST_LIMIT = 30
const PHRASES_LIMIT = 40

const { data, pending, error, refresh } = useAsyncData(
  'admin-ai-knowledge',
  () => adminFetch<AkPanel>('/api/admin/ai-knowledge'),
  { server: false },
)
const ok = computed(() => data.value?.state === 'ok' ? data.value : null)
const errorText = (e: any, fallback: string) => e?.data?.message || e?.statusMessage || fallback

const num = (n: number) => n.toLocaleString('ru-RU')
const when = (iso: string) => new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Almaty' }).format(new Date(iso))
const phrasesWord = (n: number) => `${num(n)} ${plural(n, 'запрос', 'запроса', 'запросов')}`

// ---------- обновление из Search Console ----------

/*
 * Налив и чистка — одни на все вкладки (8.12.2026): сервер держит аренду, и
 * вторая вкладка или перезагрузка посреди налива получают «уже идёт», а не
 * наливают Search Console и Merchant ещё раз. Когда первая закончит, пульс
 * команды перечитает знания и здесь.
 */
/** Описание тоста — не длиннее двух строк на телефоне */
const STARTED_ELSEWHERE = 'Начат в другой вкладке или до перезагрузки — данные придут сами'

const refreshing = ref(false)
/**
 * manual — кнопкой: налить в любом случае и сразу почистить новые запросы.
 * Обход Главного (manual = false) наливает, только если всё ещё старое, а чистит следующим шагом
 */
async function refreshFromGoogle(manual = true): Promise<TeamPour> {
  if (refreshing.value)
    return 'busy'
  refreshing.value = true
  try {
    const r = await adminFetch<{ phrases: number, pages: number, newPhrases: number } | { off: 'busy' | 'fresh' }>('/api/admin/ai-knowledge/refresh', { method: 'POST', body: { auto: !manual } })
    if ('off' in r) {
      if (r.off === 'busy' && manual)
        toast.info('Search Console уже наливается', { description: STARTED_ELSEWHERE })
      // Пока страница была открыта, налила другая вкладка — перечитать знания
      if (r.off === 'fresh')
        await refresh()
      return r.off
    }
    toast.success('Знания обновлены из Search Console', {
      description: `${phrasesWord(r.phrases)} по ${num(r.pages)} ${plural(r.pages, 'странице', 'страницам', 'страницам')}, новых — ${num(r.newPhrases)}`,
    })
    await refresh()
    // Новые запросы — агенту на чистку, без владельца
    if (manual)
      runCleanup()
    return 'done'
  }
  catch (err) {
    toast.error('Не обновилось', { description: errorText(err, 'Search Console не ответил') })
    return 'fail'
  }
  finally {
    refreshing.value = false
  }
}

// ---------- канистра Merchant Center (7.12.2026) ----------

const merchantRefreshing = ref(false)
async function refreshMerchant(manual = true): Promise<TeamPour> {
  if (merchantRefreshing.value)
    return 'busy'
  merchantRefreshing.value = true
  try {
    const r = await adminFetch<{ products: number, impressions: number, clicks: number, notEligible: number } | { off: 'busy' | 'fresh' }>('/api/admin/ai-knowledge/merchant', { method: 'POST', body: { auto: !manual } })
    if ('off' in r) {
      if (r.off === 'busy' && manual)
        toast.info('Merchant Center уже наливается', { description: STARTED_ELSEWHERE })
      if (r.off === 'fresh')
        await refresh()
      return r.off
    }
    if (manual) {
      toast.success('Налито из Merchant Center', {
        description: `${num(r.products)} ${plural(r.products, 'товар', 'товара', 'товаров')}: ${num(r.impressions)} ${plural(r.impressions, 'показ', 'показа', 'показов')}, ${num(r.clicks)} ${plural(r.clicks, 'клик', 'клика', 'кликов')} в «Покупках»`,
      })
    }
    await refresh()
    return 'done'
  }
  catch (err) {
    // Сам при открытии — молча: причина видна в канистре по кнопке
    if (manual)
      toast.error('Не налилось', { description: errorText(err, 'Merchant Center не ответил') })
    return 'fail'
  }
  finally {
    merchantRefreshing.value = false
  }
}

// ---------- агент: чистка запросов (4.12.2026) ----------
// План владельца 4.12: новые запросы после обновления проходят правила и
// дешёвую модель; мусор — сразу в «Не использовать» с пометкой, вернуть — кнопкой

const cleanup = computed(() => ok.value?.cleanup ?? null)
const cleaning = ref(false)
const usd = (n: number) => `$${n.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const monthName = new Intl.DateTimeFormat('ru-RU', { month: 'long', timeZone: 'Asia/Almaty' }).format(new Date())

async function runCleanup(manual = false): Promise<{ checked: number, hidden: number } | 'busy' | null> {
  if (cleaning.value)
    return 'busy'
  cleaning.value = true
  const total = { checked: 0, hiddenAuto: 0, hiddenAi: 0 }
  let last: AkCleanupResult | null = null
  try {
    // Проход — до 750 запросов; дальше ещё, пока есть непроверенные (не больше 10 раз за раз)
    for (let i = 0; i < 10; i++) {
      last = await adminFetch<AkCleanupResult>('/api/admin/ai-knowledge/cleanup', { method: 'POST' })
      // Чистит другая вкладка или проход до перезагрузки — его итог придёт сам, по пульсу команды
      if (last.off === 'busy')
        break
      total.checked += last.checked
      total.hiddenAuto += last.hiddenAuto
      total.hiddenAi += last.hiddenAi
      if (!last.more)
        break
    }
    if (last?.off === 'busy' && !total.checked) {
      if (manual)
        toast.info('Чистка уже идёт', { description: 'Начата в другой вкладке или до перезагрузки — итог придёт сам' })
      return 'busy'
    }
    if (total.checked || manual) {
      const hidden = total.hiddenAuto + total.hiddenAi
      toast.success(`Агент проверил ${phrasesWord(total.checked)}`, {
        description: hidden ? `Спрятал ${num(hidden)} — они в «Не использовать», вернуть можно кнопкой` : 'Мусора не нашёл',
      })
    }
    if (last?.off === 'key' && manual)
      toast.warning('ИИ не спрашивали — нет ключа модели', { description: 'Правила сработали; ключ — на странице «Модели ИИ»' })
    if (last?.off === 'budget')
      toast.warning('ИИ не спрашивали — бюджет агента на месяц кончился', { description: 'Правила сработали; остальное проверится в следующем месяце' })
    if (last?.error)
      toast.error('ИИ не ответил', { description: last.error })
    await refresh()
    return { checked: total.checked, hidden: total.hiddenAuto + total.hiddenAi }
  }
  catch (err) {
    toast.error('Чистка не прошла', { description: errorText(err, '') })
    return null
  }
  finally {
    cleaning.value = false
  }
}

// ---------- команда агентов (7.12.2026) ----------
// Прежде здесь были три самостоятельных запуска при открытии: налив Search Console,
// налив Merchant Center и дочистка. Теперь их по очереди будит Главный робот — вместе
// со спросом, итогами и черновиками (composables/admin/useAgentTeam.ts)

const { view: team, running: teamRunning } = useAgentTeam(ok, { pouring: computed(() => refreshing.value || merchantRefreshing.value), cleaning }, {
  pour: async ({ gsc, merchant }) => teamPourOf(await Promise.all([gsc ? refreshFromGoogle(false) : null, merchant ? refreshMerchant(false) : null])),
  clean: () => runCleanup(),
  refreshPanel: () => refresh(),
})

const ownerStops = computed(() => ok.value?.stops.filter(s => (s.source ?? 'owner') === 'owner') ?? [])
const agentStops = computed(() => ok.value?.stops.filter(s => s.source === 'auto' || s.source === 'ai').reverse() ?? [])
const showAgentStops = ref(false)
const AGENT_STOPS_LIMIT = 50
const agentStopsAll = ref(false)

// ---------- что ИИ знает ----------

const scope = ref<AkScope>('category')
const showAll = ref(false)
const list = computed(() => ok.value?.lists[scope.value] ?? [])
const shown = computed(() => showAll.value ? list.value : list.value.slice(0, LIST_LIMIT))

const open = ref<string | null>(null)
const openPhrases = ref<AkPhrase[] | null>(null)
const openTotal = ref(0)
const openAll = ref(false)
watch(scope, () => {
  showAll.value = false
  open.value = null
})

async function toggle(e: AkEntity) {
  if (open.value === e.id) {
    open.value = null
    return
  }
  const id = e.id
  open.value = id
  openPhrases.value = null
  openAll.value = false
  try {
    const r = await adminFetch<{ phrases: AkPhrase[], total: number }>('/api/admin/ai-knowledge/scope', { query: { scope: scope.value, id } })
    if (open.value === id) {
      openPhrases.value = r.phrases
      openTotal.value = r.total
    }
  }
  catch (err) {
    if (open.value === id)
      open.value = null
    toast.error('Не удалось загрузить запросы', { description: errorText(err, '') })
  }
}

const ADMIN_LINK: Partial<Record<AkScope, (id: string) => string>> = {
  brand: id => `/admin/brands/${id}`,
  product: id => `/admin/products/${id}`,
}

// ---------- правила и «Не использовать» ----------

const newRule = ref('')
const newStop = ref('')
const saving = ref(false)
const editing = ref<number | null>(null)
const editText = ref('')
const confirmRemove = ref<number | null>(null)

async function add(kind: 'rule' | 'stop', text: string): Promise<AkRule | null> {
  if (saving.value)
    return null
  saving.value = true
  try {
    const r = await adminFetch<AkRule>('/api/admin/ai-knowledge/rules', { method: 'POST', body: { kind, text } })
    await refresh()
    return r
  }
  catch (err) {
    toast.error(errorText(err, 'Не сохранилось'))
    return null
  }
  finally {
    saving.value = false
  }
}

async function addRule() {
  if (await add('rule', newRule.value))
    newRule.value = ''
}

async function addStop(text: string, fromList = false) {
  const r = await add('stop', text)
  if (!r)
    return
  if (fromList) {
    openPhrases.value = openPhrases.value?.filter(p => p.phrase !== r.text) ?? null
    toast.success(`«${r.text}» — ИИ больше не увидит`)
  }
  else {
    newStop.value = ''
  }
}

function startEdit(r: AkRule) {
  editing.value = r.id
  editText.value = r.text
  confirmRemove.value = null
}

async function saveEdit(id: number) {
  if (saving.value)
    return
  saving.value = true
  try {
    await adminFetch(`/api/admin/ai-knowledge/rules/${id}`, { method: 'PUT', body: { text: editText.value } })
    editing.value = null
    await refresh()
  }
  catch (err) {
    toast.error(errorText(err, 'Не сохранилось'))
  }
  finally {
    saving.value = false
  }
}

async function returnStop(r: AkRule) {
  try {
    await adminFetch(`/api/admin/ai-knowledge/rules/${r.id}`, { method: 'DELETE' })
    toast.success(`«${r.text}» вернули — ИИ снова его видит`, { description: 'Агент его больше не спрячет' })
    await refresh()
  }
  catch (err) {
    toast.error(errorText(err, 'Не удалось вернуть'))
  }
}

async function remove(r: AkRule, kind: 'rule' | 'stop') {
  // Правило — с подтверждением: его писали руками; запрос из «Не использовать» вернуть не жалко
  if (kind === 'rule' && confirmRemove.value !== r.id) {
    confirmRemove.value = r.id
    return
  }
  confirmRemove.value = null
  try {
    await adminFetch(`/api/admin/ai-knowledge/rules/${r.id}`, { method: 'DELETE' })
    await refresh()
  }
  catch (err) {
    toast.error(errorText(err, 'Не удалось убрать'))
  }
}
</script>

<template>
  <div class="mx-auto max-w-[1400px] space-y-4 p-4">
    <div class="flex flex-wrap items-center gap-3 px-1 pt-1.5">
      <div class="flex min-w-0 flex-[1_1_280px] flex-col gap-1">
        <h1 class="text-[26px] font-bold leading-tight tracking-[-0.02em]">
          Прокачать ИИ
        </h1>
        <p class="text-sm text-muted-foreground text-pretty">
          Как покупатели ищут наши товары в Google — и ваши правила для текстов. ИИ получает это с каждым заданием; сама модель не переучивается
        </p>
      </div>
      <span v-if="ok?.refresh" class="text-[13px] text-muted-foreground" data-testid="ak-updated">
        Обновлено {{ when(ok.refresh.at) }}
      </span>
      <Button :disabled="refreshing || pending || ok?.key !== 'ok'" data-testid="ak-refresh" @click="refreshFromGoogle()">
        <RefreshCw class="h-4 w-4" :class="{ 'animate-spin': refreshing }" />
        {{ refreshing ? 'Обновляю…' : 'Обновить' }}
      </Button>
    </div>

    <!-- Не pending: при server: false на сервере он false, в браузере при гидратации — true, и разметки расходятся -->
    <Skeleton v-if="!data && !error" class="h-60 w-full rounded-[20px]" />
    <p v-else-if="error" class="px-1 text-sm text-destructive" data-testid="ak-load-error">
      Не удалось загрузить: {{ errorText(error, error.message) }}
    </p>
    <p v-else-if="data?.state === 'not-installed'" class="rounded-[20px] bg-amber-50 p-5 text-sm text-amber-900" data-testid="ak-not-installed">
      Появится после миграции 20261203120000 (CI «Миграции Supabase», APPLY).
    </p>

    <template v-else-if="ok">
      <!-- Ключа нет — знаний не будет, сказать сразу -->
      <p v-if="ok.key === 'no-key'" class="rounded-[20px] bg-amber-50 px-5 py-3 text-sm text-amber-900" data-testid="ak-no-key">
        Нужен ключ Search Console —
        <NuxtLink to="/admin/purchasing" class="text-primary underline">
          карточка «Сайт в Google» на «Умном закупе»
        </NuxtLink>
      </p>
      <p v-else-if="ok.key === 'not-installed'" class="rounded-[20px] bg-amber-50 px-5 py-3 text-sm text-amber-900" data-testid="ak-no-key">
        Нужна миграция 20261202120000 — ключ Search Console
      </p>

      <!-- Команда агентов: Главный будит остальных, над каждым — облако (7.12.2026) -->
      <AdminAkTeam :view="team" :running="teamRunning" />

      <!-- Как это работает: канистры, склад, дорога (7.12.2026); заменила «Откуда знания» -->
      <AdminAkFlowMap :panel="ok" :refreshing="refreshing" :merchant-refreshing="merchantRefreshing" @refresh="refreshFromGoogle()" @refresh-merchant="refreshMerchant()" />

      <div class="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
        <!-- Что ИИ знает -->
        <section id="ak-known" class="scroll-mt-20 flex min-w-0 flex-col gap-3 p-5" :class="CARD" data-testid="ak-known">
          <div class="flex flex-wrap items-center gap-2">
            <div class="flex min-w-0 flex-[1_1_220px] flex-col gap-0.5">
              <h2 class="text-base font-semibold">
                Что ИИ знает о запросах
              </h2>
              <p class="text-xs text-muted-foreground text-pretty">
                Показы за 3 месяца — сколько раз страница была в выдаче по этим запросам. Раздел — вместе с подразделами и товарами в них.
              </p>
            </div>
            <div class="flex rounded-full bg-muted p-0.5 text-[13px]" role="group" aria-label="Что показать" data-testid="ak-scope">
              <button
                v-for="s in SCOPES"
                :key="s"
                type="button"
                class="whitespace-nowrap rounded-full px-3 py-1 font-medium transition-colors"
                :class="scope === s ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'"
                :aria-pressed="scope === s"
                @click="scope = s"
              >
                {{ AK_SCOPE_LABEL[s] }} <span class="tabular-nums text-muted-foreground">{{ ok.lists[s].length }}</span>
              </button>
            </div>
          </div>

          <p v-if="!list.length" class="text-sm text-muted-foreground" data-testid="ak-list-empty">
            {{ ok.refresh ? 'Запросов пока нет.' : 'Появится после первого обновления.' }}
          </p>
          <ul v-else class="flex flex-col divide-y" data-testid="ak-list">
            <li v-for="e in shown" :key="e.id" class="py-2" data-testid="ak-entity">
              <button
                type="button"
                class="flex w-full min-w-0 flex-col gap-1 text-left"
                :aria-expanded="open === e.id"
                data-testid="ak-entity-toggle"
                @click="toggle(e)"
              >
                <span class="flex w-full min-w-0 items-baseline gap-2">
                  <span class="min-w-0 truncate text-sm font-medium" :title="e.name" data-testid="ak-entity-name">{{ e.name }}</span>
                  <span class="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums" data-testid="ak-entity-meta">{{ scImpressions(e.impressions) }} · {{ phrasesWord(e.phrases) }}</span>
                </span>
                <span class="flex flex-wrap gap-1" data-testid="ak-entity-top">
                  <span v-for="t in e.top" :key="t" class="max-w-full truncate rounded-full bg-muted px-2 py-0.5 text-xs">{{ t }}</span>
                </span>
              </button>

              <div v-if="open === e.id" class="mt-2 flex flex-col gap-1 rounded-xl bg-muted/50 p-3" data-testid="ak-phrases">
                <Skeleton v-if="!openPhrases" class="h-20 w-full" />
                <template v-else>
                  <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span>Все запросы — частые первыми. «Не использовать» — ИИ этот запрос больше не увидит.</span>
                    <NuxtLink v-if="ADMIN_LINK[scope]" :to="ADMIN_LINK[scope]!(e.id)" class="ml-auto text-primary hover:underline">
                      Править {{ scope === 'brand' ? 'бренд' : 'товар' }}
                    </NuxtLink>
                  </div>
                  <ul class="flex flex-col">
                    <li
                      v-for="p in openAll ? openPhrases : openPhrases.slice(0, PHRASES_LIMIT)"
                      :key="p.phrase"
                      class="flex flex-wrap items-center gap-x-2 py-1"
                      data-testid="ak-phrase"
                    >
                      <span class="min-w-0 flex-[1_1_10rem] break-words text-sm" data-testid="ak-phrase-text">{{ p.phrase }}</span>
                      <span class="ml-auto flex items-center gap-2">
                        <span class="whitespace-nowrap text-xs text-muted-foreground tabular-nums" data-testid="ak-phrase-meta">{{ scImpressions(p.impressions) }}<template v-if="p.position"> · {{ scPlace(p.position) }}</template></span>
                        <button
                          type="button"
                          class="rounded p-1 text-muted-foreground hover:bg-background hover:text-red-700"
                          :disabled="saving"
                          :title="`Не использовать «${p.phrase}»`"
                          :aria-label="`Не использовать «${p.phrase}»`"
                          data-testid="ak-phrase-stop"
                          @click="addStop(p.phrase, true)"
                        >
                          <Ban class="size-3.5" />
                        </button>
                      </span>
                    </li>
                  </ul>
                  <button v-if="!openAll && openPhrases.length > PHRASES_LIMIT" type="button" class="self-start text-xs text-primary hover:underline" data-testid="ak-phrases-all" @click="openAll = true">
                    Показать {{ openTotal > openPhrases.length ? `первые ${num(openPhrases.length)} из ${num(openTotal)}` : `все ${num(openPhrases.length)}` }}
                  </button>
                </template>
              </div>
            </li>
          </ul>
          <button v-if="!showAll && list.length > LIST_LIMIT" type="button" class="self-start text-sm text-primary hover:underline" data-testid="ak-show-all" @click="showAll = true">
            Показать все {{ num(list.length) }}
          </button>
        </section>

        <div class="flex min-w-0 flex-col gap-4">
          <!-- Агент: чистка запросов -->
          <section v-if="cleanup" class="flex flex-col gap-3 p-5" :class="CARD" data-testid="ak-agent">
            <div class="flex items-start gap-2">
              <Bot class="mt-0.5 size-4 shrink-0 text-primary" />
              <div class="flex min-w-0 flex-1 flex-col gap-0.5">
                <h2 class="text-base font-semibold">
                  Агент: чистка запросов
                </h2>
                <p class="text-xs text-muted-foreground text-pretty">
                  После каждого обновления из Google убирает мусор — чужие магазины, опечатки, вопросы не про нас — в «Не использовать». Сомневается — оставляет.
                </p>
              </div>
            </div>
            <ul class="flex flex-col gap-1 text-sm">
              <li data-testid="ak-agent-checked">
                <template v-if="cleanup.left">
                  Ждут проверки: <span class="font-medium tabular-nums">{{ num(cleanup.left) }}</span> из {{ num(cleanup.total) }}
                </template>
                <template v-else>
                  Все {{ phrasesWord(cleanup.total) }} проверены
                </template>
              </li>
              <li class="text-muted-foreground" data-testid="ak-agent-hidden">
                Спрятано правилами — {{ num(cleanup.hiddenAuto) }}, ИИ — {{ num(cleanup.hiddenAi) }}
              </li>
              <li class="text-muted-foreground" data-testid="ak-agent-budget">
                Расход агента за {{ monthName }} — {{ usd(cleanup.spentUsd) }} из {{ usd(cleanup.budgetUsd) }}
              </li>
            </ul>
            <Button v-if="cleanup.left" size="sm" variant="outline" class="self-start" :disabled="cleaning || refreshing" data-testid="ak-agent-run" @click="runCleanup(true)">
              <RefreshCw class="size-4" :class="{ 'animate-spin': cleaning }" />
              {{ cleaning ? 'Проверяю…' : 'Проверить сейчас' }}
            </Button>
            <div v-if="cleanup.log.length" class="flex flex-col gap-1 border-t pt-2" data-testid="ak-agent-log">
              <span class="text-xs font-medium text-muted-foreground">Что делал агент</span>
              <ul class="flex flex-col gap-1">
                <li v-for="(l, i) in cleanup.log.slice(0, 5)" :key="i" class="text-xs" :class="l.status === 'failed' ? 'text-red-700' : l.status === 'skipped' ? 'text-amber-800' : 'text-muted-foreground'" data-testid="ak-agent-log-entry">
                  <span class="tabular-nums">{{ when(l.at) }}</span> — {{ l.summary }}<template v-if="l.costUsd">
                    · {{ usd(l.costUsd) }}
                  </template>
                </li>
              </ul>
            </div>
          </section>

          <!-- Правила -->
          <section id="ak-rules" class="scroll-mt-20 flex flex-col gap-3 p-5" :class="CARD" data-testid="ak-rules">
            <div class="flex flex-col gap-0.5">
              <h2 class="text-base font-semibold">
                Правила для текстов
              </h2>
              <p class="text-xs text-muted-foreground text-pretty">
                Как сказали бы копирайтеру: «Пиши „толокар“, а не „каталка“». Одно правило — одна мысль; ИИ выполняет их во всех текстах.
              </p>
            </div>
            <ul v-if="ok.rules.length" class="flex flex-col divide-y">
              <li v-for="r in ok.rules" :key="r.id" class="flex flex-col gap-1.5 py-2" data-testid="ak-rule">
                <template v-if="editing === r.id">
                  <Textarea v-model="editText" rows="2" :maxlength="AK_RULE_MAX" class="text-sm" data-testid="ak-rule-edit" />
                  <div class="flex gap-2">
                    <Button size="sm" :disabled="saving" data-testid="ak-rule-save" @click="saveEdit(r.id)">
                      Сохранить
                    </Button>
                    <Button size="sm" variant="ghost" @click="editing = null">
                      Отмена
                    </Button>
                  </div>
                </template>
                <div v-else class="flex items-start gap-2">
                  <span class="min-w-0 flex-1 break-words text-sm" data-testid="ak-rule-text">{{ r.text }}</span>
                  <button type="button" class="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground" :aria-label="`Поправить правило «${r.text}»`" data-testid="ak-rule-edit-start" @click="startEdit(r)">
                    <Pencil class="size-3.5" />
                  </button>
                  <button
                    type="button"
                    class="rounded px-1 py-0.5 text-xs"
                    :class="confirmRemove === r.id ? 'font-medium text-red-700' : 'text-muted-foreground hover:bg-muted hover:text-foreground'"
                    :aria-label="confirmRemove === r.id ? 'Точно убрать?' : `Убрать правило «${r.text}»`"
                    data-testid="ak-rule-remove"
                    @click="remove(r, 'rule')"
                  >
                    <template v-if="confirmRemove === r.id">
                      Точно убрать?
                    </template>
                    <Trash2 v-else class="size-3.5" />
                  </button>
                </div>
              </li>
            </ul>
            <form v-if="ok.rules.length < AK_RULES_LIMIT" class="flex flex-col gap-2" @submit.prevent="addRule">
              <Textarea v-model="newRule" rows="2" :maxlength="AK_RULE_MAX" placeholder="Новое правило" class="text-sm" data-testid="ak-rule-new" />
              <Button type="submit" size="sm" class="self-start" :disabled="saving || !newRule.trim()" data-testid="ak-rule-add">
                <Plus class="size-4" />
                Добавить правило
              </Button>
            </form>
            <p v-else class="text-xs text-muted-foreground">
              Правил уже {{ AK_RULES_LIMIT }} — длинный список ИИ читает хуже. Уберите лишнее, чтобы добавить новое.
            </p>
          </section>

          <!-- Не использовать -->
          <section id="ak-stops" class="scroll-mt-20 flex flex-col gap-3 p-5" :class="CARD" data-testid="ak-stops">
            <div class="flex flex-col gap-0.5">
              <h2 class="text-base font-semibold">
                Не использовать
              </h2>
              <p class="text-xs text-muted-foreground text-pretty">
                Запросы, которые ИИ не увидит: чужие магазины, не про нас, ошибочные. Добавляются и из списка запросов слева.
              </p>
            </div>
            <ul v-if="ownerStops.length" class="flex flex-wrap gap-1.5">
              <li v-for="s in ownerStops" :key="s.id" class="flex max-w-full items-center gap-1 rounded-full bg-muted py-0.5 pl-2.5 pr-1 text-xs" data-testid="ak-stop">
                <span class="min-w-0 truncate" :title="s.text">{{ s.text }}</span>
                <button type="button" class="rounded-full p-0.5 text-muted-foreground hover:bg-background hover:text-foreground" :aria-label="`Вернуть «${s.text}»`" data-testid="ak-stop-remove" @click="remove(s, 'stop')">
                  <X class="size-3" />
                </button>
              </li>
            </ul>
            <div v-if="agentStops.length" class="flex flex-col gap-2 rounded-xl bg-muted/50 p-3" data-testid="ak-agent-stops">
              <button type="button" class="flex items-center gap-1.5 self-start text-[13px] font-medium" :aria-expanded="showAgentStops" data-testid="ak-agent-stops-toggle" @click="showAgentStops = !showAgentStops">
                <Bot class="size-3.5 text-primary" />
                Убрал агент: {{ num(agentStops.length) }}
                <span class="font-normal text-primary">{{ showAgentStops ? 'свернуть' : 'показать' }}</span>
              </button>
              <ul v-if="showAgentStops" class="flex flex-col divide-y">
                <li v-for="s in agentStopsAll ? agentStops : agentStops.slice(0, AGENT_STOPS_LIMIT)" :key="s.id" class="flex flex-wrap items-center gap-x-2 gap-y-0.5 py-1.5" data-testid="ak-agent-stop">
                  <span class="min-w-0 flex-[1_1_8rem] break-words text-sm" data-testid="ak-agent-stop-text">{{ s.text }}</span>
                  <span class="text-xs text-muted-foreground" data-testid="ak-agent-stop-reason">{{ s.source === 'ai' ? 'убрал ИИ' : 'правило' }}<template v-if="s.reason">: {{ s.reason }}</template></span>
                  <button type="button" class="ml-auto flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-primary hover:bg-background" :aria-label="`Вернуть «${s.text}»`" data-testid="ak-agent-stop-return" @click="returnStop(s)">
                    <Undo2 class="size-3" />
                    Вернуть
                  </button>
                </li>
              </ul>
              <button v-if="showAgentStops && !agentStopsAll && agentStops.length > AGENT_STOPS_LIMIT" type="button" class="self-start text-xs text-primary hover:underline" @click="agentStopsAll = true">
                Показать все {{ num(agentStops.length) }}
              </button>
            </div>
            <form class="flex gap-2" @submit.prevent="addStop(newStop)">
              <Input v-model="newStop" placeholder="Запрос" class="h-9 text-sm" data-testid="ak-stop-new" />
              <Button type="submit" size="sm" variant="outline" :disabled="saving || !newStop.trim()" data-testid="ak-stop-add">
                Добавить
              </Button>
            </form>
          </section>

          <a href="https://search.google.com/search-console?resource_id=sc-domain%3Auhti.kz" target="_blank" rel="noopener" class="flex items-center gap-1 self-start px-1 text-xs text-muted-foreground hover:text-foreground">
            Search Console <ExternalLink class="size-3" />
          </a>
        </div>
      </div>
    </template>
  </div>
</template>
