<script setup lang="ts">
import type { BatteryState } from '@/utils/usageBatteries'
import { useResizeObserver } from '@vueuse/core'
import { ChevronDown } from 'lucide-vue-next'
import { useSiteHealth } from '@/composables/admin/useSiteHealth'
import { siteHealthLine } from '@/utils/siteHealth'

/*
 * Строка над продажами (21.11.2026, владелец: «дашборд какой-то неудобный,
 * я жду когда он прогрузится»). Раньше карточки сайта и сервисов стояли над
 * продажами, появлялись последними и сдвигали их вниз — на телефоне на
 * несколько экранов. Теперь наверху одна строка: работает ли сайт и что
 * требует внимания; карточки — внизу страницы. Место под строку занято
 * заранее, чтобы продажи не съезжали, когда она догрузится.
 *
 * Высота строки не зависит от содержимого (19.12.2026). Раньше она
 * переносилась по нему: на телефоне скелет 60 px, а готовая с тремя
 * тревогами — 148, и продажи съезжали на 88 px; на 1024 и даже на 1366
 * с тремя тревогами — тоже. Теперь ряды фиксированы: с xl — один ряд
 * (46 px), уже — два (72 px): сверху «как сайт» и ссылка, снизу тревоги и
 * цифры. Не влезают — лента листается вбок, а не переносится; у правого
 * края она гаснет, пока есть что листать. Тревоги идут красными вперёд, а
 * до xl — ещё и раньше цифр: в ленте видно начало.
 */

const { data, error } = useSiteHealth()
const line = computed(() => (data.value?.installed ? siteHealthLine(data.value) : null))
const alerts = computed(() => [...(line.value?.alerts ?? [])].sort((a, b) => Number(b.level === 'bad') - Number(a.level === 'bad')))

// Лента не влезла и прокручена не до конца — край гаснет: обрезанная тревога у ссылки иначе выглядит поломкой
const lane = ref<HTMLElement | null>(null)
const more = ref(false)
function measureLane() {
  const el = lane.value
  more.value = !!el && el.scrollWidth - el.clientWidth - el.scrollLeft > 1
}
useResizeObserver(lane, measureLane)
watch(line, () => nextTick(measureLane))

const DOT: Record<BatteryState, string> = { ok: 'bg-green-500', low: 'bg-amber-500', empty: 'bg-red-500', off: 'bg-neutral-400' }
const ALERT = { warn: 'bg-amber-100 text-amber-800', bad: 'bg-red-600/10 text-red-700' }
const CHIP = 'inline-flex items-center rounded-full px-2 py-[3px] text-xs font-semibold'
</script>

<template>
  <!-- До xl: ряд 20 px (как сайт + ссылка) и ряд 24 px (лента); с xl — один ряд 24 px -->
  <div
    class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 rounded-xl border bg-card px-4 py-2.5 text-sm xl:grid-cols-[auto_minmax(0,1fr)_auto]"
    data-testid="site-health-strip"
    :data-state="line?.state ?? (error ? 'error' : 'loading')"
  >
    <div class="col-start-1 row-start-1 flex h-5 min-w-0 items-center gap-2">
      <template v-if="line">
        <span class="size-2.5 shrink-0 rounded-full" :class="DOT[line.state]" />
        <span class="truncate font-semibold" data-testid="strip-headline">{{ line.headline }}</span>
      </template>
      <template v-else-if="!error && !data">
        <Skeleton class="size-2.5 shrink-0 rounded-full" aria-hidden="true" />
        <Skeleton class="h-4 w-28" aria-hidden="true" />
      </template>
    </div>
    <div
      ref="lane"
      class="col-span-2 col-start-1 row-start-2 flex h-6 min-w-0 items-center gap-x-3 overflow-x-auto overflow-y-hidden whitespace-nowrap [scrollbar-width:none] xl:col-span-1 xl:col-start-2 xl:row-start-1 [&::-webkit-scrollbar]:hidden"
      :class="more && '[mask-image:linear-gradient(to_right,#000_calc(100%-2rem),transparent)]'"
      data-testid="strip-info"
      :data-more="more ? '' : undefined"
      @scroll.passive="measureLane"
    >
      <template v-if="line">
        <span v-if="line.facts.length" class="shrink-0 text-muted-foreground tabular-nums max-xl:order-last" data-testid="strip-facts">{{ line.facts.join(' · ') }}</span>
        <span v-for="a in alerts" :key="a.text" class="shrink-0" :class="[CHIP, ALERT[a.level]]" data-testid="strip-alert" :data-level="a.level">{{ a.text }}</span>
      </template>
      <span v-else-if="error" class="truncate text-destructive">Состояние сайта не загрузилось</span>
      <span v-else-if="data" class="truncate text-muted-foreground">Состояние сайта появится после миграции 20261121120000</span>
      <Skeleton v-else class="h-4 w-48 max-w-full" aria-hidden="true" />
    </div>
    <a href="#site-health-details" class="col-start-2 row-start-1 inline-flex items-center gap-1 justify-self-end whitespace-nowrap text-xs font-medium text-primary hover:underline xl:col-start-3" data-testid="strip-more">
      Сайт и сервисы
      <ChevronDown class="size-3.5" />
    </a>
  </div>
</template>
