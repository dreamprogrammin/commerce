<script setup lang="ts">
import type { TeamMood } from '@/utils/aiAgentTeam'
import type { BuyAgentId, BuyFacts, BuyView } from '@/utils/buyTeam'
import type { WarehouseData } from '@/utils/warehouse'
import { useElementSize } from '@vueuse/core'
import { ChevronDown } from 'lucide-vue-next'
import { useAdminRobots } from '@/composables/admin/useAdminRobots'
import { useInjectedAgentWork } from '@/composables/admin/useAgentWork'
import { useSupabaseStorage } from '@/composables/menuItems/useSupabaseStorage'
import { BUCKET_NAME_PRODUCT } from '@/constants'
import { BUY_TEXTS_LINK } from '@/utils/buyTeam'
import { COUNCIL_SEAT_SET } from '@/utils/council'
import { deliveryDay } from '@/utils/supplierOrders'
import { stockLeft, wantedHint, WAREHOUSE_BAYS, warehouseSpeaker, warehouseStatus } from '@/utils/warehouse'
import { warehouseDesk, warehousePhone, warehouseToy } from '@/utils/warehouseArt'

/*
 * «Склад Ухтышки» — сцена «Умного закупа» (24.12.2026) по своему макету «Умный
 * закуп: склад Ухтышки» (Claude Design), владелец: «да, нравится». Стоит вместо
 * «Команды закупа»: тот же обход (useAgentWork) и те же облака (utils/buyTeam.ts).
 * На стеллаже — настоящие товары, которые пора заказать; в воротах фура, когда
 * что-то едет. Дом рисуется в условных пикселях и увеличивается целиком.
 *
 * Место Главного — его дом (data-robot-home): гуляет по админке он, а не рисунок
 * (Robots.vue). Ушедшие на совет — пустой стул с табличкой, как и раньше.
 */
type Who = BuyAgentId | 'main'
const props = defineProps<{
  view: BuyView
  running: boolean
  facts: BuyFacts | null
  /** null — ещё грузится */
  data: WarehouseData | null
  selected: string | null
  /** Собранный заказ показан: сколько берём каждого и сколько заказов */
  ordering: { units: Record<string, number>, orders: number } | null
  /** Новинок поставщиков не разобрано */
  fresh: number | null
}>()
const emit = defineEmits<{ select: [id: string] }>()

const { getVariantUrl } = useSupabaseStorage()
const { active } = useAdminRobots()
const { atCouncil } = useInjectedAgentWork()

const DESK = warehouseDesk()
const PHONE = warehousePhone()
const box = useTemplateRef<HTMLElement>('box')
const { width } = useElementSize(box)
/** Раскладку выбирает своё место, а не окно: слева ещё меню админки */
const wide = computed(() => width.value >= 860)
const art = computed(() => wide.value ? DESK : PHONE)
const scale = computed(() => width.value ? Math.min(width.value / art.value.w, wide.value ? 1.3 : 1.4) : 0)

const goods = computed(() => props.data?.goods ?? [])
const calm = computed(() => !!props.data && !goods.value.length)
const status = computed(() => warehouseStatus({ view: props.view, running: props.running, facts: props.facts, low: goods.value.length, ordering: !!props.ordering }))
const coming = computed(() => props.data?.coming ?? [])

// ---------- роботы ----------

const away = (id: Who) => atCouncil.value && COUNCIL_SEAT_SET.has(id)
const AWAY = { think: 'Ушёл на совет', next: 'Работа идёт без него — вернётся, когда совет закончится', label: 'на совете' }
const mounted = ref(false)
onMounted(() => (mounted.value = true))
/** Главный гуляет по админке: здесь только его место */
const roams = computed(() => mounted.value && active.value && !away('main'))

const FACE: Partial<Record<TeamMood, 'sleep' | 'think' | 'happy' | 'talk' | 'work'>> = { sleep: 'sleep', wait: 'think', happy: 'happy', wake: 'talk', read: 'work', weigh: 'work', write: 'work' }
const picked = ref<Who | null>(null)
// Разбудили другого — облако снова у него
watch(() => props.view.main.target, () => (picked.value = null))
const speaker = computed<Who>(() => picked.value ?? warehouseSpeaker(props.view))

const SPOTS = {
  desk: { w: 88, h: 126.5, at: { main: [110, 360], reader: [270, 364], assessor: [408, 364], describer: [600, 364] }, name: { main: 490, reader: 492, assessor: 492, describer: 492 } },
  phone: { w: 78, h: 112, at: { main: [99, 774], reader: [34, 532], assessor: [140, 532], describer: [246, 532] }, name: { main: 886, reader: 647, assessor: 647, describer: 647 } },
} as const
const spots = computed(() => wide.value ? SPOTS.desk : SPOTS.phone)
const mid = (id: Who) => spots.value.at[id][0] + spots.value.w / 2

const crew = computed(() => ([...props.view.agents, props.view.main] as const).map((r) => {
  const id = r.id as Who
  const gone = away(id)
  const busy = props.view.main.target === r.id
  const collected = id === 'main' && !!props.ordering && !props.view.main.target
  const target = props.view.main.target
  // Обход идёт или что-то сломалось — Главный говорит о деле, а не о спросе
  const hint = id === 'main' && !target && !collected && !r.failed && status.value.mode === 'low' ? wantedHint(goods.value) : null
  return {
    id,
    name: r.name,
    job: r.job,
    raw: r.mood,
    failed: r.failed,
    link: 'link' in r ? r.link : undefined,
    gone,
    busy,
    face: FACE[r.mood] ?? 'calm' as const,
    look: target && target !== r.id ? { x: mid(target) > mid(id) ? 0.5 : -0.5, y: 0.3 } : null,
    label: gone ? AWAY.label : r.label,
    think: gone ? AWAY.think : collected ? 'Заказ собран, проверьте' : hint?.think ?? r.think,
    next: gone ? AWAY.next : collected ? 'Отправлять будете вы' : hint?.next ?? r.next,
    style: { left: `${spots.value.at[id][0]}px`, top: `${spots.value.at[id][1]}px`, width: `${spots.value.w}px`, height: `${spots.value.h}px` },
    nameStyle: { left: `${mid(id)}px`, top: `${spots.value.name[id]}px` },
  }
}))
const bubble = computed(() => {
  const r = crew.value.find(c => c.id === speaker.value)!
  const m = mid(r.id)
  const chief = r.id === 'main'
  const w = wide.value ? (chief ? 330 : 290) : 280
  const left = chief && wide.value ? 112 : Math.max(wide.value ? 20 : 12, Math.min((wide.value ? 860 : 346) - w, m - w * (chief ? 0.38 : 0.5)))
  // Слева от Главного — табличка «Библиотека», на телефоне и «В пути»: облако не закрывает их
  const feet = spots.value.at[r.id][1] - (chief && !wide.value ? 24 : 0)
  return { ...r, box: { left: `${left}px`, bottom: `${art.value.h - feet - 2}px`, width: `${w}px` }, tail: { left: `${m - left - 7}px` } }
})

// ---------- стеллаж, таблички, доска ----------

const bays = computed(() => {
  const d = wide.value
  const w = d ? 326 / 3 : 102
  return goods.value.slice(0, WAREHOUSE_BAYS).map((g, i) => {
    const units = props.ordering?.units[g.id]
    const text = props.ordering ? (units ? `заказ ${units}` : 'не берём') : stockLeft(g.stock)
    return {
      id: g.id,
      image: g.imageUrl ? getVariantUrl(BUCKET_NAME_PRODUCT, g.imageUrl, 'sm') : null,
      /** Три места: что лежит и чего не хватает */
      have: Math.min(Math.max(g.stock, 0), 3),
      text,
      tone: props.ordering ? (units ? 'ok' : 'off') : g.stock > 0 ? 'low' : 'out',
      label: `${g.name}: ${text}`,
      style: { left: `${(d ? 38 : 26) + (i % 3) * w}px`, top: `${(d ? [122, 202] : [116, 184])[Math.floor(i / 3)]}px`, width: `${w - 4}px`, height: d ? '64px' : '60px' },
    }
  })
})
interface Plate { key: string, x: number, y: number, text: string, n?: string | number | null, css: string, to?: string }
const plates = computed<Plate[]>(() => {
  const d = wide.value
  const orders = props.ordering?.orders
  const shelf = !props.data ? 'Смотрю остатки' : calm.value ? 'Всего хватает' : props.ordering ? 'В заказе' : 'Пора заказать'
  const count = !props.data || calm.value ? null : props.ordering ? Object.values(props.ordering.units).filter(Boolean).length : goods.value.length
  const list: Plate[] = [
    { key: 'sign', x: d ? 527 : 179, y: 14, text: 'Склад Ухтышки', css: 'wh-sign' },
    { key: 'low', x: d ? 200 : 179, y: 74, text: shelf, n: count, css: 'wh-plate' },
    { key: 'fresh', x: d ? 506 : 99, y: d ? 74 : 284, text: 'Новинки', n: props.fresh?.toLocaleString('ru-RU'), css: 'wh-plate wh-link', to: '/admin/supplier-offers' },
    { key: 'order', x: d ? 733 : 267, y: d ? 74 : 284, text: orders ? 'К отправке' : 'Заказ', n: orders || 'пока пусто', css: 'wh-plate' },
    { key: 'library', x: d ? 61 : 53, y: d ? 350 : 762, text: 'Библиотека', css: 'wh-wood wh-link', to: '/admin/ai-knowledge' },
    { key: 'road', x: d ? 951 : 267, y: d ? 340 : 758, text: 'В пути', n: coming.value.length || 'пусто', css: 'wh-wood wh-link', to: '/admin/deliveries' },
  ]
  if (!d)
    return list
  // Лоток: тексты Описателя, которые ждут решения владельца
  const texts = props.facts?.describe.pending ?? 0
  return [
    ...list,
    { key: 'posts', x: 239, y: 430, text: 'Посты', css: 'wh-plate' },
    texts
      ? { key: 'tray', x: 801, y: 438, text: 'Ждёт вас', n: texts, css: 'wh-plate wh-link', to: BUY_TEXTS_LINK.to }
      : { key: 'tray', x: 801, y: 438, text: 'Лоток пуст', css: 'wh-plate' },
  ]
})
const nameOf = (id: string) => props.data?.suppliers.find(s => s.id === id)?.name ?? 'Поставщик'
const board = computed(() => coming.value.slice(0, 2).map(o => ({ id: o.id, day: o.expectedAt ? deliveryDay(o.expectedAt) : 'без даты', who: nameOf(o.supplierId), units: o.units })))

/** Коробки едут по ленте, пока идёт обход: новый шаг — новый рывок */
const PARCELS = [{ color: '#BFE0B4', art: warehouseToy('bear') }, { color: '#A9CDEB', art: warehouseToy('top') }, { color: '#F7B6A6', art: warehouseToy('drum') }]
const parcels = computed(() => status.value.mode === 'work' ? PARCELS.map((p, i) => ({ ...p, x: (wide.value ? [366, 566, 690] : [112, 218, 300])[i]!, y: (wide.value ? 476 : 634) - 34 })) : [])
const plan = computed(() => props.view.main.plan)
const planDone = computed(() => plan.value.filter(p => p.status === 'done' || p.status === 'skip').length)
const MARK = { done: 'готово', run: 'идёт', fail: 'сбой', skip: 'нечего делать', wait: 'ждёт' }
</script>

<template>
  <section class="wh" aria-label="Склад Ухтышки" data-testid="buy-team" :data-mode="status.mode">
    <div class="wh-top" role="status">
      <span class="wh-pill" :class="`wh-${status.tone}`" data-testid="warehouse-pill"><i />{{ status.pill }}</span>
      <span class="min-w-0 flex-[1_1_260px]" data-testid="warehouse-line">{{ status.line }}</span>
      <NuxtLink v-if="status.link" :to="status.link.to" class="font-semibold text-primary hover:underline">
        {{ status.link.text }}
      </NuxtLink>
    </div>

    <div ref="box" class="wh-view" :style="scale ? { height: `${Math.ceil(art.h * scale)}px` } : undefined">
      <div v-if="scale" class="wh-scene" :style="{ width: `${art.w}px`, height: `${art.h}px`, marginLeft: `${-art.w * scale / 2}px`, transform: `scale(${scale})` }">
        <AdminWarehouseLayer :art="art.bg" :w="art.w" :h="art.h" />
        <AdminWarehouseLayer v-if="coming.length" :art="art.van" :w="art.w" :h="art.h" />
        <AdminWarehouseLayer v-if="calm" :art="art.full" :w="art.w" :h="art.h" />
        <AdminWarehouseLayer v-if="ordering?.orders" :art="art.ord" :w="art.w" :h="art.h" />

        <button
          v-for="b in bays"
          :key="b.id"
          type="button"
          class="wh-bay"
          :class="{ 'wh-on': b.id === selected }"
          :style="b.style"
          :aria-label="b.label"
          :aria-pressed="b.id === selected"
          data-testid="warehouse-bay"
          @click="emit('select', b.id)"
        >
          <span class="wh-goods">
            <span v-for="k in 3" :key="k" :class="k <= b.have ? 'wh-thing' : 'wh-gap'">
              <img v-if="k <= b.have && b.image" :src="b.image" alt="" width="28" height="28" loading="lazy">
            </span>
          </span>
          <span class="wh-tag" :class="`wh-tag-${b.tone}`">{{ b.text }}</span>
        </button>

        <!-- Роботы за лентой: лента и стойка — слоем поверх ног -->
        <div
          v-for="r in crew"
          :key="r.id"
          class="wh-bot"
          :style="r.style"
          :title="r.job"
          :data-testid="r.id === 'main' ? 'ak-team-main' : 'ak-team-robot'"
          :data-robot="r.id === 'main' ? undefined : r.id"
          :data-target="r.id === 'main' ? view.main.target ?? '' : undefined"
          :data-mood="r.raw"
          :data-failed="r.failed"
          :data-away="r.gone ? '' : undefined"
        >
          <AdminCouncilAwaySeat v-if="r.gone" :robot="r.id" />
          <div v-else class="h-full w-full" :data-robot-home="r.id === 'main' && roams ? 'main' : undefined" :data-robot-mood="r.id === 'main' && roams ? r.raw : undefined">
            <AdminCouncilRobot :role="r.id" :mood="r.face" :failed="r.failed" :look="r.look" :pose="r.busy ? 'open' : 'rest'" :move="r.busy ? 'rock' : null" detail="mini" blink :class="{ invisible: r.id === 'main' && roams }" />
          </div>
          <span class="sr-only"><span data-testid="ak-team-label">{{ r.label }}</span>. <span data-testid="ak-team-think">{{ r.think }}</span>. <span data-testid="ak-team-next">{{ r.next }}</span></span>
        </div>
        <AdminWarehouseLayer :art="art.front" :w="art.w" :h="art.h" class="pointer-events-none" />

        <span v-for="(p, i) in parcels" :key="`${view.main.target}-${i}`" class="wh-parcel" :style="{ left: `${p.x}px`, top: `${p.y}px`, background: p.color }" aria-hidden="true"><AdminWarehouseLayer :art="p.art" :w="22" :h="22" /></span>

        <template v-for="p in plates" :key="p.key">
          <NuxtLink v-if="p.to" :to="p.to" :class="p.css" :style="{ left: `${p.x}px`, top: `${p.y}px` }" :data-testid="`warehouse-${p.key}`">
            {{ p.text }}<b v-if="p.n != null">{{ p.n }}</b>
          </NuxtLink>
          <span v-else :class="p.css" :style="{ left: `${p.x}px`, top: `${p.y}px` }" :data-testid="`warehouse-${p.key}`">{{ p.text }}<b v-if="p.n != null">{{ p.n }}</b></span>
        </template>
        <button v-for="r in crew" :key="`name-${r.id}`" type="button" class="wh-name" :class="{ 'wh-lit': r.busy }" :style="r.nameStyle" :aria-pressed="speaker === r.id" data-testid="warehouse-name" @click="picked = r.id">
          {{ r.name }}
        </button>

        <div class="wh-bubble" :style="bubble.box" data-testid="warehouse-bubble" :data-robot="bubble.id">
          <b>{{ bubble.think }}</b>
          <span>{{ bubble.next }}</span>
          <NuxtLink v-if="bubble.gone" to="/admin/council" data-testid="ak-team-council-link">
            Смотреть совет
          </NuxtLink>
          <NuxtLink v-else-if="bubble.link" :to="bubble.link.to" data-testid="ak-team-link">
            {{ bubble.link.text }}
          </NuxtLink>
          <i :style="bubble.tail" />
        </div>

        <div v-if="wide" class="wh-board" data-testid="warehouse-board">
          <b>Ждём поставки</b>
          <span v-for="o in board" :key="o.id"><b>{{ o.day }}</b> · {{ o.who }}<small>{{ o.units }} шт.</small></span>
          <span v-if="!board.length" class="text-center">{{ data?.coming === null ? 'Заработает после миграции базы' : 'Сейчас ничего не едет' }}</span>
        </div>
      </div>
    </div>

    <details class="wh-plan" data-testid="ak-team-plan">
      <summary>
        <ChevronDown class="size-4" />
        План роботов на сегодня: {{ planDone }} из {{ plan.length }}
        <span v-if="running" class="sr-only" data-testid="ak-team-running">идёт обход</span>
      </summary>
      <ol>
        <li v-for="p in plan" :key="p.id" data-testid="ak-team-step" :data-step="p.id" :data-status="p.status">
          <span class="wh-mark" :class="`wh-mark-${p.status}`">{{ MARK[p.status] }}</span>
          <span class="min-w-0">{{ p.title }}<small v-if="p.note" data-testid="ak-team-step-note">{{ p.note }}</small></span>
        </li>
      </ol>
      <p v-if="view.main.money" data-testid="ak-team-money">
        {{ view.main.money }}
      </p>
    </details>
  </section>
</template>

<style src="../../assets/css/warehouse.css" />
