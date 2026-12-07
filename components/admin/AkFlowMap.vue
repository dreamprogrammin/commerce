<script setup lang="ts">
import type { AkPanel } from '@/utils/aiKnowledge'
import type { AkFlowDot } from '@/utils/aiKnowledgeFlow'
import { useLocalStorage } from '@vueuse/core'
import { ChevronDown, ExternalLink, RefreshCw } from 'lucide-vue-next'
import { AK_FLOW_DOTS, akFreshLevel, akRobotMood, akRobotSay } from '@/utils/aiKnowledgeFlow'
import { plural } from '@/utils/restockOrder'

/*
 * «Прокачать ИИ», схема «Как это работает» (7.12.2026). Владелец: «не ясно как
 * работает база знаний … нарисовать типа канистры с данными», «где копится база
 * знаний тоже нужно видеть». Три канистры (Search Console, Merchant Center,
 * DataForSEO) по трубам наливают склад знаний; ниже — дорога одного текста с
 * точками: какие тексты сейчас в пути. Цифры — живые, из того же ответа страницы.
 */

type Ok = Extract<AkPanel, { state: 'ok' }>
const props = defineProps<{ panel: Ok, refreshing: boolean, merchantRefreshing?: boolean, cleaning?: boolean }>()
const emit = defineEmits<{ refresh: [], refreshMerchant: [] }>()

const open = useLocalStorage('admin-ak-flow-open', true)
const num = (n: number) => n.toLocaleString('ru-RU')
const dayMonth = (ymd: string) => new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${ymd}T00:00:00Z`))
const when = (iso: string) => new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Almaty' }).format(new Date(iso))

const flow = computed(() => props.panel.flow ?? null)
const merchantInfo = computed(() => props.panel.merchant && props.panel.merchant !== 'not-installed' ? props.panel.merchant : null)

// ---------- канистры ----------

interface Can {
  id: 'gsc' | 'merchant' | 'dfs'
  title: string
  what: string
  level: number
  /** Цифра под канистрой и подпись к ней */
  value: string
  note: string
  /** Жидкость: цвет полосы; off — пустая серая */
  tone: 'blue' | 'green' | 'amber'
  off: boolean
  flowing: boolean
}

const cans = computed<Can[]>(() => {
  const p = props.panel
  const r = p.refresh
  const m = p.merchant
  const mInfo = m && m !== 'not-installed' ? m : null
  const merchantNote = m === 'not-installed' || m === undefined
    ? 'нужна миграция'
    : p.key !== 'ok' ? 'нет ключа' : mInfo ? `налито ${when(mInfo.at)}` : props.merchantRefreshing ? 'наливаю…' : 'ещё не наливали'
  const gscNote = p.key === 'no-key'
    ? 'нет ключа'
    : p.key === 'not-installed' ? 'нужна миграция ключа' : r ? `налито ${when(r.at)}` : 'ещё не наливали'
  return [
    {
      id: 'gsc',
      title: 'Search Console',
      what: 'Как Google уже показывал uhti.kz',
      level: akFreshLevel(r?.at),
      value: r ? `${num(r.phrases)} ${plural(r.phrases, 'запрос', 'запроса', 'запросов')}` : '—',
      note: gscNote,
      tone: 'blue',
      off: !r,
      flowing: props.refreshing,
    },
    {
      id: 'merchant',
      title: 'Merchant Center',
      what: 'Показы товаров во вкладке «Покупки»',
      level: akFreshLevel(mInfo?.at),
      value: mInfo ? `${num(mInfo.products)} ${plural(mInfo.products, 'товар', 'товара', 'товаров')}` : '—',
      note: merchantNote,
      tone: 'green',
      off: !mInfo,
      flowing: !!props.merchantRefreshing,
    },
    {
      id: 'dfs',
      title: 'DataForSEO',
      what: 'Сколько ищут по всему Казахстану',
      level: p.demand.phrases ? p.demand.withVolume / p.demand.phrases : 0,
      value: p.demand.withVolume ? `${num(p.demand.withVolume)} ${plural(p.demand.withVolume, 'фраза', 'фразы', 'фраз')} с цифрой` : '—',
      note: p.demand.withVolume ? `из ${num(p.demand.phrases)} на «Спросе»` : 'не оплачено — цифр нет',
      tone: 'amber',
      off: !p.demand.withVolume,
      flowing: false,
    },
  ]
})

const LIQUID: Record<Can['tone'], string> = { blue: 'bg-sky-400/80', green: 'bg-emerald-400/80', amber: 'bg-amber-400/80' }
const PIPE: Record<Can['tone'], string> = { blue: 'stroke-sky-400', green: 'stroke-emerald-400', amber: 'stroke-amber-400' }

const picked = ref<Can['id'] | Shelf['id'] | null>(null)
const pick = (id: Can['id'] | Shelf['id']) => picked.value = picked.value === id ? null : id

const CAN_TEXT: Record<Can['id'], string> = {
  gsc: 'Зеркало назад: что уже было. По каким словам люди видели наш сайт за 3 месяца, сколько раз Google показал страницу и на каком месте. Бесплатно. Наливается само, если старше суток, или кнопкой.',
  merchant: 'Сколько раз Google показал каждый товар во вкладке «Покупки» и сколько кликнули, допущен ли товар к показу. Товары, которые Google показывает, а покупатели не нажимают (от 100 показов и кликов меньше 1 %), агент ставит в очередь первыми. Бесплатно, тем же ключом, что Search Console. Наливается само, если старше суток, или кнопкой.',
  dfs: 'Зеркало вперёд: сколько раз в месяц ищут фразу по всему Казахстану, у всех магазинов, — и то, чего у нас ещё нет. По этим цифрам агент выбирает, какую страницу улучшать первой. Платно; пока цифр нет, их заменяют показы Search Console.',
}

// ---------- склад ----------

interface Shelf {
  id: 'phrases' | 'shopping' | 'demand' | 'rules' | 'stops' | 'approved' | 'examples'
  title: string
  count: number | null
  grows: boolean
  text: string
  to?: string
  anchor?: string
}

const shelves = computed<Shelf[]>(() => {
  const p = props.panel
  const f = flow.value
  return [
    { id: 'phrases', title: 'Запросы из Google', count: p.refresh?.phrases ?? 0, grows: false, text: 'Слова по каждой странице из Search Console. При каждом наливе заменяются целиком: ИИ видит только свежий налив.', anchor: 'ak-known' },
    { id: 'shopping', title: 'Товары в «Покупках»', count: merchantInfo.value?.products ?? null, grows: true, text: 'Показы и клики каждого товара во вкладке Google «Покупки» из Merchant Center. Наливы копятся, ИИ берёт последний: товары с показами без кликов — первыми в очередь.' },
    { id: 'demand', title: 'Цифры спроса', count: p.demand.withVolume, grows: true, text: 'Поиски в месяц из DataForSEO. Копятся на «Спросе» и обновляются, только когда вы нажимаете «Узнать спрос».', to: '/admin/demand' },
    { id: 'rules', title: 'Ваши правила', count: p.rules.length, grows: true, text: 'Указания как копирайтеру: «Пиши „толокар“, а не „каталка“». ИИ получает их с каждым заданием. Пишете только вы.', anchor: 'ak-rules' },
    { id: 'stops', title: 'Не использовать', count: p.stops.length, grows: true, text: 'Мусор и чужие магазины: ваши запросы и те, что спрятал агент. ИИ их не видит. Ошибочно спрятанное возвращается кнопкой.', anchor: 'ak-stops' },
    { id: 'approved', title: 'Одобренные тексты', count: f?.approved ?? null, grows: true, text: 'Всё, что вы одобрили, вместе с итогом через 4 недели: поднялась ли страница в Google.', to: '/admin/ai-drafts' },
    { id: 'examples', title: 'Образцы', count: f?.verdicts.better ?? null, grows: true, text: 'Тексты, которые подняли страницу. ИИ берёт до двух таких как пример в каждый новый черновик. Копятся сами.', to: '/admin/ai-drafts' },
  ]
})

const pickedCan = computed(() => cans.value.find(c => c.id === picked.value) ?? null)
const pickedShelf = computed(() => shelves.value.find(s => s.id === picked.value) ?? null)

function goTo(anchor: string) {
  document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

// ---------- робот (7.12.2026) ----------

const robotState = computed(() => {
  const f = flow.value
  const c = props.panel.cleanup
  return {
    pouring: props.refreshing || !!props.merchantRefreshing,
    cleaning: !!props.cleaning,
    aiKey: f?.aiKey ?? null,
    spentUsd: c?.spentUsd ?? null,
    budgetUsd: c?.budgetUsd ?? null,
    today: f?.today ?? 0,
    perDay: f?.perDay ?? 5,
    pending: f?.pending ?? 0,
    lastBetterAt: f?.lastBetterAt ?? null,
  }
})
const mood = computed(() => akRobotMood(robotState.value))
const robotTalk = ref(false)
const robotLines = computed(() => akRobotSay(robotState.value, mood.value, {
  phrases: props.panel.refresh?.phrases ?? 0,
  shopping: merchantInfo.value?.products ?? null,
  rules: props.panel.rules.length,
  examples: flow.value?.verdicts.better ?? 0,
}))
const MOOD_LABEL: Record<typeof mood.value, string> = { drink: 'пьёт данные', clean: 'чистит запросы', sleep: 'спит', happy: 'радуется', wait: 'ждёт вас', ready: 'готов писать' }

// ---------- дорога ----------

const review = computed(() => flow.value?.dots.filter(d => d.step === 'review') ?? [])
const wait = computed(() => flow.value?.dots.filter(d => d.step === 'wait') ?? [])
const dot = ref<AkFlowDot | null>(null)
function pickDot(d: AkFlowDot) {
  dot.value = dot.value?.id === d.id ? null : d
}

function dotLine(d: AkFlowDot): string {
  return d.step === 'review'
    ? `«${d.name}» — ждёт вашего одобрения`
    : `«${d.name}» — на сайте, день ${d.passed} из ${d.days}; итог ${dayMonth(d.dueDay!)}`
}

const steps = computed(() => {
  const f = flow.value
  const v = f?.verdicts
  const checked = v ? v.better + v.same + v.worse + v['no-data'] : 0
  return [
    { n: 1, title: 'Агент выбирает страницу', text: 'Где спрос большой, а место в Google плохое; первыми — товары, которые в «Покупках» показывают, но не нажимают', badge: null, you: false },
    { n: 2, title: 'Берёт со склада', text: 'Слова этой страницы, правила, образцы', badge: null, you: false },
    { n: 3, title: 'ИИ пишет черновик', text: 'Описание и SEO-заголовок', badge: f ? `сегодня ${f.today} из ${f.perDay}` : null, you: false },
    { n: 4, title: 'Вы одобряете', text: 'Только после этого текст попадает на сайт', badge: f ? (f.pending ? `ждут: ${num(f.pending)}` : 'никто не ждёт') : null, you: true },
    { n: 5, title: '4 недели на сайте', text: 'Google видит новый текст, страницу не трогаем', badge: f ? (f.waiting ? `в пути: ${num(f.waiting)}` : 'пусто') : null, you: false },
    { n: 6, title: 'Итог — обратно на склад', text: 'Место и клики до и после', badge: f ? (checked ? `поднял ${v!.better} · без изменений ${v!.same + v!['no-data']} · хуже ${v!.worse}` : f.nextDay ? `первый итог ${dayMonth(f.nextDay)}` : 'итогов ещё нет') : null, you: false },
  ]
})
</script>

<template>
  <section class="flex flex-col gap-4 rounded-[20px] bg-background p-5 shadow-sm" data-testid="ak-flow">
    <button type="button" class="flex items-center gap-2 self-start text-left" :aria-expanded="open" data-testid="ak-flow-toggle" @click="open = !open">
      <h2 class="text-base font-semibold">
        Как это работает
      </h2>
      <ChevronDown class="h-4 w-4 text-muted-foreground transition-transform" :class="{ 'rotate-180': open }" />
    </button>

    <template v-if="open">
      <!-- Канистры -->
      <div class="grid grid-cols-3 gap-2 sm:gap-6" data-testid="ak-cans">
        <button
          v-for="c in cans"
          :key="c.id"
          type="button"
          class="group flex min-w-0 flex-col items-center gap-2 rounded-2xl p-1.5 text-center outline-none focus-visible:ring-2 focus-visible:ring-ring"
          :aria-pressed="picked === c.id"
          :data-testid="`ak-can-${c.id}`"
          @click="pick(c.id)"
        >
          <span class="h-2 w-8 rounded-t-md bg-muted-foreground/30" aria-hidden="true" />
          <span
            class="relative -mt-2 block h-24 w-full max-w-[120px] overflow-hidden rounded-[18px] border-2 bg-muted/40 sm:h-32"
            :class="[picked === c.id ? 'border-primary' : 'border-muted-foreground/25 group-hover:border-muted-foreground/50']"
            aria-hidden="true"
          >
            <span
              class="ak-liquid absolute inset-x-0 bottom-0 transition-[height] duration-1000 ease-out motion-reduce:transition-none"
              :class="[c.off ? 'bg-muted-foreground/15' : LIQUID[c.tone], { 'ak-pouring': c.flowing }]"
              :style="{ height: `${Math.round((c.off ? 0.06 : Math.max(c.level, 0.08)) * 100)}%` }"
              :data-testid="`ak-can-${c.id}-level`"
              :data-level="c.off ? 0 : Math.round(c.level * 100)"
            />
          </span>
          <span class="text-[13px] font-semibold leading-tight sm:text-sm">{{ c.title }}</span>
          <span class="hidden text-xs text-muted-foreground sm:block">{{ c.what }}</span>
          <span class="text-xs font-medium tabular-nums" :data-testid="`ak-can-${c.id}-value`">{{ c.value }}</span>
          <span class="text-[11px] leading-tight" :class="c.off ? 'text-amber-800' : 'text-muted-foreground'" :data-testid="`ak-can-${c.id}-note`">{{ c.note }}</span>
        </button>
      </div>

      <!-- Трубы -->
      <svg viewBox="0 0 600 48" preserveAspectRatio="none" class="-my-2 h-8 w-full sm:h-10" aria-hidden="true">
        <path
          v-for="(c, i) in cans"
          :key="c.id"
          :d="`M ${100 + i * 200} 0 C ${100 + i * 200} 28, 300 20, 300 48`"
          fill="none"
          stroke-width="4"
          vector-effect="non-scaling-stroke"
          :class="[c.off ? 'stroke-muted-foreground/20' : PIPE[c.tone], { 'ak-pipe-flow': c.flowing }]"
          :stroke-dasharray="c.off ? '2 6' : c.flowing ? '8 8' : undefined"
          :data-testid="`ak-pipe-${c.id}`"
        />
      </svg>

      <!-- Подробно о канистре -->
      <div v-if="pickedCan" class="flex flex-col gap-2 rounded-2xl bg-muted/50 p-4 text-sm" data-testid="ak-can-detail">
        <p class="text-pretty">
          {{ CAN_TEXT[pickedCan.id] }}
        </p>
        <template v-if="pickedCan.id === 'gsc'">
          <span v-if="panel.refresh" class="text-[13px] text-muted-foreground" data-testid="ak-source-gsc-line">
            {{ num(panel.refresh.phrases) }} {{ plural(panel.refresh.phrases, 'запрос', 'запроса', 'запросов') }} по {{ num(panel.refresh.pages) }} {{ plural(panel.refresh.pages, 'странице', 'страницам', 'страницам') }} за {{ dayMonth(panel.refresh.windowStart) }} — {{ dayMonth(panel.refresh.windowEnd) }}<template v-if="!panel.refresh.first">, новых с прошлого раза — {{ num(panel.refresh.newPhrases) }}</template>
          </span>
          <Button v-if="panel.key === 'ok'" size="sm" class="self-start" :disabled="refreshing" data-testid="ak-can-pour" @click="emit('refresh')">
            <RefreshCw class="h-4 w-4" :class="{ 'animate-spin': refreshing }" />
            {{ refreshing ? 'Наливаю…' : 'Налить свежее' }}
          </Button>
        </template>
        <template v-if="pickedCan.id === 'merchant'">
          <span v-if="merchantInfo" class="text-[13px] text-muted-foreground" data-testid="ak-merchant-line">
            {{ num(merchantInfo.impressions) }} {{ plural(merchantInfo.impressions, 'показ', 'показа', 'показов') }} и {{ num(merchantInfo.clicks) }} {{ plural(merchantInfo.clicks, 'клик', 'клика', 'кликов') }} в «Покупках» за {{ dayMonth(merchantInfo.windowStart) }} — {{ dayMonth(merchantInfo.windowEnd) }}<template v-if="merchantInfo.notEligible">; не допущено к показу — {{ num(merchantInfo.notEligible) }}</template>
          </span>
          <span v-if="panel.merchant === 'not-installed'" class="text-[13px] text-amber-800" data-testid="ak-merchant-migration">
            Нужна миграция 20261207140000 (CI «Миграции Supabase», APPLY)
          </span>
          <Button v-else-if="panel.key === 'ok'" size="sm" class="self-start" :disabled="merchantRefreshing" data-testid="ak-merchant-pour" @click="emit('refreshMerchant')">
            <RefreshCw class="h-4 w-4" :class="{ 'animate-spin': merchantRefreshing }" />
            {{ merchantRefreshing ? 'Наливаю…' : 'Налить свежее' }}
          </Button>
        </template>
        <NuxtLink v-if="pickedCan.id === 'dfs'" to="/admin/demand" class="self-start text-[13px] text-primary hover:underline">
          Открыть «Спрос»
        </NuxtLink>
      </div>

      <!-- Склад -->
      <div class="flex flex-col gap-3 rounded-2xl border-2 border-emerald-600/40 bg-emerald-50/60 p-3 sm:p-4" data-testid="ak-store">
        <div class="flex items-center gap-3">
          <div class="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
            <span class="text-sm font-semibold">Склад знаний</span>
            <span class="text-xs text-muted-foreground">в базе сайта; всё, кроме запросов, копится. Робот берёт отсюда — нажмите на него</span>
          </div>
          <button
            type="button"
            class="flex shrink-0 flex-col items-center gap-0.5 rounded-2xl p-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"
            :aria-expanded="robotTalk"
            :data-mood="mood"
            data-testid="ak-robot"
            @click="robotTalk = !robotTalk"
          >
            <span class="block h-20 w-[76px] sm:h-24 sm:w-[90px]"><AdminAkRobot :mood="mood" /></span>
            <span class="rounded-full bg-background px-2 py-0.5 text-[11px] font-medium" data-testid="ak-robot-mood">{{ MOOD_LABEL[mood] }}</span>
          </button>
        </div>
        <div v-if="robotTalk" class="relative rounded-2xl bg-background p-3 text-sm shadow-sm" data-testid="ak-robot-say">
          <span class="absolute -top-2 right-10 h-4 w-4 rotate-45 bg-background" aria-hidden="true" />
          <p v-for="(l, i) in robotLines" :key="i" class="relative text-pretty" :class="i === 0 ? 'font-medium' : 'text-muted-foreground'" data-testid="ak-robot-line">
            {{ l }}
          </p>
          <NuxtLink v-if="mood === 'wait'" to="/admin/ai-drafts" class="relative mt-1 inline-block text-[13px] text-primary hover:underline">
            Открыть «На одобрение»
          </NuxtLink>
          <NuxtLink v-else-if="mood === 'sleep' && robotState.aiKey === false" to="/admin/ai" class="relative mt-1 inline-block text-[13px] text-primary hover:underline" data-testid="ak-robot-key">
            Открыть «Модели ИИ»
          </NuxtLink>
        </div>
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
          <button
            v-for="s in shelves"
            :key="s.id"
            type="button"
            class="flex min-w-0 flex-col gap-0.5 rounded-xl bg-background p-2.5 text-left outline-none ring-primary transition-shadow hover:shadow-sm focus-visible:ring-2"
            :class="{ 'ring-2': picked === s.id, 'col-span-2 sm:col-span-1': s.id === 'examples' }"
            :aria-pressed="picked === s.id"
            :data-testid="`ak-shelf-${s.id}`"
            @click="pick(s.id)"
          >
            <span class="text-[22px] font-bold leading-none tabular-nums" :data-testid="`ak-shelf-${s.id}-count`">{{ s.count === null ? '—' : num(s.count) }}</span>
            <span class="text-[13px] font-medium leading-tight">{{ s.title }}</span>
            <span class="text-[11px] text-muted-foreground">{{ s.grows ? 'копится' : 'заменяется при наливе' }}</span>
          </button>
        </div>
        <div v-if="pickedShelf" class="flex flex-col gap-2 rounded-xl bg-background p-3 text-sm" data-testid="ak-shelf-detail">
          <p class="text-pretty">
            {{ pickedShelf.text }}
          </p>
          <button v-if="pickedShelf.anchor" type="button" class="self-start text-[13px] text-primary hover:underline" data-testid="ak-shelf-go" @click="goTo(pickedShelf.anchor)">
            Показать ниже
          </button>
          <NuxtLink v-else-if="pickedShelf.to" :to="pickedShelf.to" class="flex items-center gap-1 self-start text-[13px] text-primary hover:underline" data-testid="ak-shelf-go">
            Открыть <ExternalLink class="h-3.5 w-3.5" />
          </NuxtLink>
        </div>
      </div>

      <!-- Дорога -->
      <div class="flex flex-col gap-3" data-testid="ak-road">
        <span class="text-sm font-semibold">Дорога одного текста</span>
        <ol class="grid gap-x-3 gap-y-0 lg:grid-cols-6">
          <li v-for="s in steps" :key="s.n" class="relative grid grid-cols-[32px_minmax(0,1fr)] gap-x-3 pb-4 lg:flex lg:flex-col lg:gap-2 lg:pb-0" :data-testid="`ak-step-${s.n}`">
            <!-- Линия дороги: на телефоне вниз, на широком — вправо -->
            <span v-if="s.n < 6" class="absolute left-[15px] top-8 bottom-0 w-0.5 bg-border lg:left-8 lg:right-[-12px] lg:top-[15px] lg:bottom-auto lg:h-0.5 lg:w-auto" aria-hidden="true" />
            <span
              class="relative z-[1] grid h-8 w-8 place-items-center rounded-full text-sm font-bold"
              :class="s.you ? 'bg-violet-100 text-violet-700' : s.n === 2 || s.n === 6 ? 'bg-emerald-100 text-emerald-800' : 'bg-muted text-foreground'"
            >{{ s.n }}</span>
            <span class="flex min-w-0 flex-col gap-0.5">
              <span class="text-sm font-medium leading-tight">{{ s.title }}</span>
              <span class="text-xs text-muted-foreground text-pretty">{{ s.text }}</span>
              <span v-if="s.badge" class="text-xs font-medium tabular-nums" :data-testid="`ak-step-${s.n}-badge`">{{ s.badge }}</span>
              <NuxtLink v-if="s.n === 4 && flow?.pending" to="/admin/ai-drafts" class="text-xs text-primary hover:underline">Открыть «На одобрение»</NuxtLink>
              <span v-if="s.n === 4 || s.n === 5" class="mt-1 flex flex-wrap gap-1.5" :data-testid="`ak-step-${s.n}-dots`">
                <button
                  v-for="d in (s.n === 4 ? review : wait).slice(0, AK_FLOW_DOTS)"
                  :key="d.id"
                  type="button"
                  class="ak-dot h-3.5 w-3.5 rounded-full outline-none ring-offset-2 focus-visible:ring-2 focus-visible:ring-ring"
                  :class="[s.n === 4 ? 'bg-violet-500' : 'bg-sky-500', { 'ring-2 ring-foreground': dot?.id === d.id }]"
                  :aria-label="dotLine(d)"
                  :title="dotLine(d)"
                  data-testid="ak-dot"
                  @click="pickDot(d)"
                />
                <span v-if="(s.n === 4 ? review : wait).length > AK_FLOW_DOTS" class="text-[11px] text-muted-foreground">+{{ (s.n === 4 ? review : wait).length - AK_FLOW_DOTS }}</span>
              </span>
            </span>
          </li>
        </ol>
        <p v-if="dot" class="rounded-xl bg-muted/50 px-3 py-2 text-sm" data-testid="ak-dot-line">
          {{ dotLine(dot) }}
        </p>
        <p class="rounded-xl bg-emerald-50/80 px-3 py-2 text-[13px] text-pretty" data-testid="ak-loop">
          <b>Круг замыкается.</b> Страница поднялась — текст становится образцом, страницу не трогаем 90 дней. Не поднялась — она снова в очереди, и ИИ пишет с новыми образцами.
        </p>
      </div>
    </template>
  </section>
</template>

<style scoped>
/* Поверхность жидкости — лёгкая волна; при наливе — быстрее */
.ak-liquid::before {
  content: '';
  position: absolute;
  left: -50%;
  top: -6px;
  width: 200%;
  height: 12px;
  border-radius: 45%;
  background: inherit;
  animation: ak-wave 6s linear infinite;
}
.ak-pouring::before {
  animation-duration: 1.2s;
}
.ak-pipe-flow {
  animation: ak-flow 0.6s linear infinite;
}
@keyframes ak-wave {
  to {
    transform: translateX(25%);
  }
}
@keyframes ak-flow {
  to {
    stroke-dashoffset: -16;
  }
}
@media (prefers-reduced-motion: reduce) {
  .ak-liquid::before,
  .ak-pipe-flow {
    animation: none;
  }
}
</style>
