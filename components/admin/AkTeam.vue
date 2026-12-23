<script setup lang="ts">
import type { TeamMood, TeamRobotId, TeamStepStatus, TeamView } from '@/utils/aiAgentTeam'
import type { BuyAgentId } from '@/utils/buyTeam'
import { useMediaQuery, useResizeObserver } from '@vueuse/core'
import { Check, Loader2, Minus, X } from 'lucide-vue-next'
import { useAdminRobots } from '@/composables/admin/useAdminRobots'
import { useInjectedAgentWork } from '@/composables/admin/useAgentWork'
import { COUNCIL_SEAT_SET } from '@/utils/council'

/*
 * «Прокачать ИИ», команда агентов (7.12.2026). Владелец: «я там сделал робота
 * он типа главный агент оркестратор … другим агентам тоже должен быть аватар
 * робота … анимации их работ в действительности и над ними облака о чём они
 * думают и что планируют делать».
 *
 * Главный с планшетом «План на сегодня» и четверо в порядке обхода. Над каждым
 * — облако: о чём думает сейчас и что сделает дальше. Кого Главный будит — к
 * тому от него бежит искра по проводу, и Главный на него смотрит. Провод
 * прокладывается по замерам и через облака и подписи не идёт:
 * - команда справа от Главного — провод выходит из-под его ног, по зазору над
 *   планшетом уходит в промежуток между колонками; дальше на широком экране
 *   (все в ряд, на одной высоте — subgrid) — по «полу» под ногами к ногам того,
 *   кого будят, на ноутбуке поуже (столбиком) — в бок тому, кого будят;
 * - Главный сверху (телефон, планшет) — по левому краю и промежутку над тем,
 *   кого будят.
 * Двух колонок рядом с Главным нет: облака сжимались до ~100 px, а провод ко
 * второй колонке шёл бы через первую.
 *
 * С 8.12.2026 роботы ходят по всей админке (components/admin/Robots.vue), а
 * здесь их дом: места остаются (по ним идёт провод), самих роботов рисует слой
 * поверх админки — они приходят сюда и уходят отсюда на работу. Спрятаны
 * кнопкой в шапке или «Уменьшить движение» — стоят здесь, как раньше.
 */
/*
 * 11.12.2026 — и команда «Умного закупа» (utils/buyTeam.ts): Главный тот же,
 * трое своих. По админке пока ходят только Главный и четверо «Прокачать ИИ»
 * (WALKERS) — роботы закупа стоят здесь, на своих местах. Главный приходит
 * домой в сцену той страницы, где она есть: на «Умном закупе» — сюда.
 */
/*
 * 21.12.2026 — «Совет», шаг 4: пока идёт совет, места его участников пустые —
 * стул с табличкой «На совете» (ссылка на совет), в облаке «Ушёл на совет».
 * Чистильщик и Писатель в совете не сидят — остаются. Работа идёт как шла
 * (владелец выбрал так): роботы только нарисованы на совете.
 */
/*
 * 23.12.2026 — на «Прокачать ИИ» вместо этой сцены «Библиотека Ухтышки»
 * (components/admin/Library.vue, макет Claude Design). Здесь осталась только
 * «Команда закупа» на «Умном закупе».
 */
type RobotId = TeamRobotId | BuyAgentId
const props = withDefaults(defineProps<{
  view: TeamView<RobotId, string>
  running: boolean
  title?: string
  about?: string
}>(), {
  title: 'Команда агентов',
  about: 'Пока открыта админка, Главный по очереди будит тех, у кого есть работа. Над каждым — о чём думает и что сделает дальше',
})

const WORKING: TeamMood[] = ['drink', 'wake', 'clean', 'count', 'check', 'type', 'read', 'weigh', 'write']
const CHIP: Record<RobotId, string> = {
  main: 'bg-sky-100 text-sky-800',
  cleaner: 'bg-amber-100 text-amber-900',
  counter: 'bg-emerald-100 text-emerald-800',
  checker: 'bg-rose-100 text-rose-800',
  writer: 'bg-violet-100 text-violet-800',
  reader: 'bg-teal-100 text-teal-800',
  assessor: 'bg-orange-100 text-orange-900',
  describer: 'bg-fuchsia-100 text-fuchsia-800',
}
const WALKERS: RobotId[] = ['main', 'cleaner', 'counter', 'checker', 'writer']
const chip = (id: RobotId, mood: TeamMood) => WORKING.includes(mood) ? CHIP[id] : mood === 'wait' || mood === 'happy' ? 'bg-amber-50 text-amber-900' : 'bg-muted text-muted-foreground'
const ICON: Record<TeamStepStatus, string> = {
  done: 'bg-emerald-100 text-emerald-700',
  run: 'bg-sky-100 text-sky-700',
  fail: 'bg-red-100 text-red-700',
  skip: 'bg-muted text-muted-foreground',
  wait: 'border border-muted-foreground/30',
}

const main = computed(() => props.view.main)
const still = useMediaQuery('(prefers-reduced-motion: reduce)')
const { active } = useAdminRobots()
const { atCouncil } = useInjectedAgentWork()
/** Ушёл на совет: место пустое, табличка */
const away = (id: RobotId) => atCouncil.value && COUNCIL_SEAT_SET.has(id)
const AWAY = { think: 'Ушёл на совет', next: 'Работа идёт без него — вернётся, когда совет закончится', label: 'на совете' }
const mounted = ref(false)
onMounted(() => {
  mounted.value = true
})
/** Роботы ходят по админке: здесь только их места */
const roam = computed(() => mounted.value && active.value)
const roams = (id: RobotId) => roam.value && WALKERS.includes(id) && !away(id)

// ---------- провод от Главного к тому, кого будит ----------

const scene = ref<HTMLElement | null>(null)
const mainBot = ref<HTMLElement | null>(null)
const list = ref<HTMLElement | null>(null)
const bots: Partial<Record<RobotId, HTMLElement>> = {}
function setBot(id: RobotId, el: unknown) {
  if (el instanceof HTMLElement)
    bots[id] = el
}

const wire = ref<string | null>(null)
const look = ref<{ x: number, y: number } | null>(null)

function measure() {
  const target = main.value.target
  const root = scene.value
  const m = mainBot.value
  const t = target && !away(target) && !away('main') ? bots[target] : null
  if (!root || !m || !t || !list.value) {
    wire.value = null
    look.value = null
    return
  }
  const base = root.getBoundingClientRect()
  const rel = (el: Element) => {
    const r = el.getBoundingClientRect()
    return { left: r.left - base.left, top: r.top - base.top, right: r.right - base.left, bottom: r.bottom - base.top, width: r.width, height: r.height }
  }
  const mr = rel(m)
  const tr = rel(t)
  const lr = rel(list.value)
  const r1 = (v: number) => Math.round(v)
  const tx = r1(tr.left + tr.width / 2)
  if (lr.left >= mr.right) {
    // Команда справа: из-под ног Главного, по зазору над планшетом — в промежуток между колонками
    const start = `M ${r1(mr.left + mr.width / 2)} ${r1(mr.bottom - 6)} V ${r1(mr.bottom + 8)} H ${r1(lr.left - 12)}`
    const tops = Object.values(bots).map(b => b?.getBoundingClientRect().top ?? 0)
    const row = tops.length > 1 && Math.max(...tops) - Math.min(...tops) < 2
    wire.value = row
      // все в ряд — по «полу» под ногами (под роботами зазор до имён), к ногам того, кого будят
      ? `${start} V ${r1(tr.bottom + 8)} H ${tx} V ${r1(tr.bottom - 6)}`
      // столбиком — в бок корпуса тому, кого будят (корпус робота начинается с 0,29 ширины)
      : `${start} V ${r1(tr.top + tr.height * 0.6)} H ${r1(tr.left + tr.width * 0.3)}`
  }
  else {
    // Главный сверху — по левому краю и промежутку над тем, кого будят
    wire.value = `M ${r1(mr.left + 10)} ${r1(mr.top + mr.height * 0.62)} H 6 V ${r1(tr.top - 8)} H ${tx} V ${r1(tr.top + 6)}`
  }
  const dx = tr.left + tr.width / 2 - (mr.left + mr.width / 2)
  const dy = tr.top + tr.height / 2 - (mr.top + mr.height / 2)
  const k = Math.max(Math.abs(dx), Math.abs(dy)) || 1
  look.value = { x: dx / k, y: dy / k }
}

useResizeObserver(scene, () => measure())
watch(() => props.view, () => nextTick(measure))
onMounted(() => nextTick(measure))
</script>

<template>
  <section class="flex flex-col gap-4 rounded-[20px] bg-background p-5 shadow-sm" data-testid="ak-team">
    <div class="flex flex-col gap-0.5">
      <h2 class="text-base font-semibold">
        {{ title }}
      </h2>
      <p class="text-xs text-muted-foreground text-pretty">
        {{ about }}
      </p>
    </div>

    <div ref="scene" class="relative grid gap-5 pl-4 lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-6 lg:pl-0">
      <!-- Провод и искра — под облаками и подписями -->
      <svg v-if="wire" class="pointer-events-none absolute inset-0 z-0 h-full w-full overflow-visible" aria-hidden="true">
        <path :d="wire" fill="none" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" class="stroke-sky-100" />
        <path :d="wire" fill="none" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="ak-wire stroke-sky-400" data-testid="ak-team-wire" />
        <circle v-if="!still" :key="wire" r="5" class="fill-amber-400 stroke-amber-200" stroke-width="3" data-testid="ak-team-spark">
          <animateMotion :path="wire" dur="1.6s" repeatCount="indefinite" />
        </circle>
      </svg>

      <!-- Главный: облако, робот, план на сегодня -->
      <div class="relative z-[1] flex min-w-0 flex-col gap-3" data-testid="ak-team-main" :data-mood="main.mood" :data-target="main.target ?? ''" :data-failed="main.failed" :data-away="away('main') ? '' : undefined">
        <div class="ak-cloud ak-cloud--main relative rounded-2xl border bg-background px-3 py-2 shadow-sm" data-testid="ak-team-cloud">
          <p :key="away('main') ? AWAY.think : main.think" class="ak-fade text-[13px] font-medium leading-snug text-pretty" data-testid="ak-team-think">
            {{ away('main') ? AWAY.think : main.think }}
          </p>
          <p :key="away('main') ? AWAY.next : main.next" class="ak-fade mt-1 text-xs leading-snug text-muted-foreground text-pretty" data-testid="ak-team-next">
            {{ away('main') ? AWAY.next : main.next }}
          </p>
          <NuxtLink v-if="away('main')" to="/admin/council" class="mt-1 inline-block text-xs text-primary hover:underline" data-testid="ak-team-council-link">
            Смотреть совет →
          </NuxtLink>
        </div>
        <!-- pb-1 — зазор над планшетом: по нему провод уходит из-под ног Главного -->
        <div class="flex items-center gap-3 pb-1">
          <div ref="mainBot" class="h-[138px] w-[96px] shrink-0" :title="main.job" :data-robot-home="roams('main') ? 'main' : undefined" :data-robot-mood="roams('main') ? main.mood : undefined">
            <AdminCouncilAwaySeat v-if="away('main')" robot="main" />
            <AdminAkRobot v-else role="main" :mood="main.mood" :failed="main.failed" :look="look" :class="{ invisible: roams('main') }" />
          </div>
          <div class="flex min-w-0 flex-col items-start gap-1">
            <span class="text-sm font-semibold">{{ main.name }}</span>
            <span class="rounded-full px-2 py-0.5 text-[11px] font-medium" :class="away('main') ? 'bg-amber-50 text-amber-900' : chip('main', main.mood)" data-testid="ak-team-label">{{ away('main') ? AWAY.label : main.label }}</span>
            <span class="text-[11px] leading-tight text-muted-foreground">{{ main.job }}</span>
          </div>
        </div>
        <div class="rounded-2xl border bg-muted/40 p-3" data-testid="ak-team-plan">
          <div class="mb-2 flex items-baseline justify-between gap-2">
            <span class="text-[13px] font-semibold">План на сегодня</span>
            <span v-if="running" class="text-[11px] text-muted-foreground" data-testid="ak-team-running">идёт обход</span>
          </div>
          <ol class="flex flex-col gap-1.5">
            <li
              v-for="p in main.plan"
              :key="p.id"
              class="flex items-start gap-2 text-[13px] leading-snug"
              data-testid="ak-team-step"
              :data-step="p.id"
              :data-status="p.status"
            >
              <span class="mt-px grid h-4 w-4 shrink-0 place-items-center rounded-full" :class="ICON[p.status]" aria-hidden="true">
                <Check v-if="p.status === 'done'" class="h-3 w-3" />
                <Loader2 v-else-if="p.status === 'run'" class="h-3 w-3 animate-spin motion-reduce:animate-none" />
                <X v-else-if="p.status === 'fail'" class="h-3 w-3" />
                <Minus v-else-if="p.status === 'skip'" class="h-3 w-3" />
              </span>
              <span class="flex min-w-0 flex-col">
                <span :class="{ 'font-medium': p.status === 'run', 'text-muted-foreground': p.status === 'skip' || p.status === 'wait', 'text-red-700': p.status === 'fail' }">{{ p.title }}</span>
                <span v-if="p.note" class="text-xs text-muted-foreground" data-testid="ak-team-step-note">{{ p.note }}</span>
              </span>
            </li>
          </ol>
          <p v-if="main.money" class="mt-2 border-t pt-2 text-xs text-muted-foreground" data-testid="ak-team-money">
            {{ main.money }}
          </p>
        </div>
      </div>

      <!-- Команда — в порядке обхода. Две колонки — только на телефоне пошире: с md рядом боковое меню,
           с lg — Главный. На xl все в ряд: облака — одной строкой сетки, роботы — другой (subgrid), на одной высоте -->
      <ol ref="list" class="relative z-[1] grid content-start gap-4 sm:grid-cols-2 md:grid-cols-1 xl:gap-y-3" :class="view.agents.length === 3 ? 'xl:grid-cols-3' : 'xl:grid-cols-4'">
        <li
          v-for="a in view.agents"
          :key="a.id"
          class="flex min-w-0 items-start gap-3 xl:row-span-2 xl:grid xl:grid-rows-subgrid"
          data-testid="ak-team-robot"
          :data-robot="a.id"
          :data-mood="a.mood"
          :data-failed="a.failed"
          :data-away="away(a.id) ? '' : undefined"
        >
          <div class="flex w-[88px] shrink-0 flex-col items-center gap-1 text-center xl:row-start-2 xl:w-auto">
            <!-- xl:mb-3 — «пол» под ногами: по нему провод идёт к дальним, не задевая имён -->
            <div :ref="el => setBot(a.id, el)" class="h-[104px] w-[72px] xl:mb-3" :title="a.job" :data-robot-home="roams(a.id) ? a.id : undefined" :data-robot-mood="roams(a.id) ? a.mood : undefined">
              <AdminCouncilAwaySeat v-if="away(a.id)" :robot="a.id" />
              <AdminAkRobot v-else :role="a.id" :mood="a.mood" :failed="a.failed" :class="{ invisible: roams(a.id) }" />
            </div>
            <span class="text-[13px] font-semibold leading-tight">{{ a.name }}</span>
            <span class="rounded-full px-2 py-0.5 text-[11px] font-medium" :class="away(a.id) ? 'bg-amber-50 text-amber-900' : chip(a.id, a.mood)" data-testid="ak-team-label">{{ away(a.id) ? AWAY.label : a.label }}</span>
            <span v-if="a.failed" class="text-[11px] leading-tight text-red-700" data-testid="ak-team-failed">сбой сегодня</span>
            <span class="hidden text-[11px] leading-tight text-muted-foreground xl:block">{{ a.job }}</span>
          </div>
          <div class="ak-cloud ak-cloud--agent relative min-w-0 flex-1 rounded-2xl border bg-background px-3 py-2 shadow-sm xl:row-start-1 xl:self-end" data-testid="ak-team-cloud">
            <p :key="away(a.id) ? AWAY.think : a.think" class="ak-fade text-[13px] font-medium leading-snug text-pretty" data-testid="ak-team-think">
              {{ away(a.id) ? AWAY.think : a.think }}
            </p>
            <p :key="away(a.id) ? AWAY.next : a.next" class="ak-fade mt-1 text-xs leading-snug text-muted-foreground text-pretty" data-testid="ak-team-next">
              {{ away(a.id) ? AWAY.next : a.next }}
            </p>
            <NuxtLink v-if="away(a.id)" to="/admin/council" class="mt-1 inline-block text-xs text-primary hover:underline" data-testid="ak-team-council-link">
              Смотреть совет →
            </NuxtLink>
            <NuxtLink v-else-if="a.link" :to="a.link.to" class="mt-1 inline-block text-xs text-primary hover:underline" data-testid="ak-team-link">
              {{ a.link.text }}
            </NuxtLink>
          </div>
        </li>
      </ol>
    </div>
  </section>
</template>

<style scoped>
/* Облако мыслей: два пузырька к голове робота */
.ak-cloud::before,
.ak-cloud::after {
  content: '';
  position: absolute;
  border-radius: 9999px;
  border: 1px solid var(--color-border, #e5e7eb);
  background: var(--color-background, #fff);
}
.ak-cloud::before {
  width: 10px;
  height: 10px;
}
.ak-cloud::after {
  width: 6px;
  height: 6px;
}
/* Главный: облако над ним — пузырьки вниз, к голове */
.ak-cloud--main::before {
  left: 46px;
  bottom: -9px;
}
.ak-cloud--main::after {
  left: 40px;
  bottom: -17px;
}
/* Остальные: облако справа от робота — пузырьки влево; на широком — над роботом */
.ak-cloud--agent::before {
  left: -9px;
  top: 22px;
}
.ak-cloud--agent::after {
  left: -17px;
  top: 32px;
}
@media (min-width: 1280px) {
  .ak-cloud--agent::before {
    left: calc(50% - 5px);
    top: auto;
    bottom: -9px;
  }
  .ak-cloud--agent::after {
    left: calc(50% - 9px);
    top: auto;
    bottom: -17px;
  }
}
.ak-wire {
  stroke-dasharray: 7 7;
  animation: ak-flow 0.7s linear infinite;
}
.ak-fade {
  animation: ak-fade 0.35s ease-out;
}
@keyframes ak-flow {
  to {
    stroke-dashoffset: -14;
  }
}
@keyframes ak-fade {
  from {
    opacity: 0;
    transform: translateY(2px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .ak-wire,
  .ak-fade {
    animation: none;
  }
}
</style>
