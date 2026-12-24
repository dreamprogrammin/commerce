<script setup lang="ts">
import type { BatteryState } from '@/utils/usageBatteries'
import { ArrowRight, Globe } from 'lucide-vue-next'
import { useSiteHealth } from '@/composables/admin/useSiteHealth'
import { monthlyTotal, siteBattery } from '@/utils/siteHealth'

/*
 * «Состояние сайта» и платные сервисы (21 ноября 2026). Владелец после паузы
 * Vercel: «в админку нужно завести батарейку состояния сайта и все сервисы
 * платные которые имеются». Сайт проверяет сторож каждые 5 минут (эдж-функция
 * site-watchdog), он же пишет в Telegram; сервисы с ценой и датой продления
 * правит владелец здесь, бот напоминает о продлении за неделю.
 */

const errorText = (e: any, fallback: string) => e?.data?.message || e?.statusMessage || fallback
// Та же загрузка, что у строки над продажами (AdminSiteHealthStrip) — запрос один
const { data, error } = useSiteHealth()

const TILE: Record<BatteryState, string> = { ok: 'bg-green-100 text-green-700', low: 'bg-amber-100 text-amber-700', empty: 'bg-red-600/10 text-red-700', off: 'bg-neutral-100 text-neutral-500' }
const BAR: Record<BatteryState, string> = { ok: 'bg-primary', low: 'bg-amber-500', empty: 'bg-red-500', off: 'bg-muted-foreground/30' }
const CHIP = 'inline-flex items-center whitespace-nowrap rounded-full px-2 py-[3px] text-xs font-semibold'
const STATUS: Record<BatteryState, string> = { ok: 'В норме', low: 'Внимание', empty: 'Сбой', off: 'Нет данных' }

const site = computed(() => siteBattery(data.value?.site ?? null))
const total = computed(() => monthlyTotal(data.value?.services ?? []))

function when(iso: string) {
  return new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Almaty', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
}
</script>

<template>
  <ClientOnly>
    <p v-if="error" class="text-sm text-destructive">
      Состояние сайта: {{ errorText(error, 'не удалось загрузить') }}
    </p>
    <div v-else-if="data && !data.installed" class="rounded-md bg-amber-50 p-3 text-sm text-amber-900" data-testid="site-health-not-installed">
      Состояние сайта и платные сервисы появятся после миграции 20261121120000 (CI «Миграции Supabase», APPLY).
    </div>
    <div v-else-if="data" class="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <!-- Сайт -->
      <Card data-testid="site-health" :data-state="site.state">
        <CardHeader class="pb-3">
          <CardTitle class="text-base">
            Состояние сайта
          </CardTitle>
        </CardHeader>
        <CardContent class="space-y-4">
          <div class="flex items-start gap-3">
            <span class="flex size-11 shrink-0 items-center justify-center rounded-xl" :class="TILE[site.state]">
              <Globe class="size-5" />
            </span>
            <div class="flex min-w-0 flex-1 flex-col gap-1.5">
              <div class="flex items-center justify-between gap-2">
                <span class="font-semibold" data-testid="site-health-headline">{{ site.headline }}</span>
                <span :class="[CHIP, TILE[site.state]]">{{ STATUS[site.state] }}</span>
              </div>
              <span class="text-sm">
                <span class="font-medium">uhti.kz</span> — <span data-testid="site-health-value">{{ site.value }}</span>
              </span>
              <div
                v-if="site.level != null"
                class="h-2 w-full overflow-hidden rounded-full bg-primary/15"
                role="meter"
                aria-label="Доступность за 24 часа"
                aria-valuemin="0"
                aria-valuemax="100"
                :aria-valuenow="Math.round(site.level * 100)"
              >
                <div class="h-full rounded-full" :class="BAR[site.state]" :style="{ width: `${Math.max(site.level > 0 ? 3 : 0, Math.round(site.level * 100))}%` }" />
              </div>
              <p class="text-xs text-muted-foreground" data-testid="site-health-note">
                {{ site.note }}
              </p>
            </div>
          </div>
          <div v-if="data.site?.incidents.length" class="space-y-1 border-t pt-3" data-testid="site-health-incidents">
            <p class="text-xs font-medium text-muted-foreground">
              Последние сбои
            </p>
            <p v-for="i in data.site.incidents" :key="i.startedAt" class="text-xs">
              <span class="tabular-nums">{{ when(i.startedAt) }}{{ i.endedAt ? ` — ${when(i.endedAt)}` : ' — сейчас' }}</span>
              <span class="text-muted-foreground"> · {{ i.reason }}</span>
            </p>
          </div>
          <p class="text-xs text-muted-foreground">
            Проверка каждые 5 минут. Не открылся два раза подряд — бот пишет владельцу в Telegram, открылся — пишет снова.
          </p>
        </CardContent>
      </Card>

      <!-- Платные сервисы — в своём разделе (18.12.2026) -->
      <Card data-testid="paid-services-link">
        <CardHeader class="pb-3">
          <CardTitle class="text-base">
            Платные сервисы
          </CardTitle>
          <CardDescription>
            В месяц: <span class="font-medium text-foreground">{{ total.sums.length ? total.sums.join(' + ') : '0' }}</span><template v-if="total.usage.length">
              + по факту ({{ total.usage.join(', ') }})
            </template>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" size="sm" as-child>
            <NuxtLink to="/admin/services">
              Балансы, оплата и Vercel
              <ArrowRight class="ml-1 size-4" />
            </NuxtLink>
          </Button>
        </CardContent>
      </Card>
    </div>
    <div v-else class="grid grid-cols-1 gap-6 lg:grid-cols-2" aria-hidden="true" data-testid="site-health-loading">
      <Skeleton v-for="i in 2" :key="i" class="h-56 rounded-xl" />
    </div>
  </ClientOnly>
</template>
