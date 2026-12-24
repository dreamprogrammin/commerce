<script setup lang="ts">
import type { PurchasingStatus } from '@/utils/smartPurchasing'
import { ArrowRight, RefreshCw } from 'lucide-vue-next'
import { useSiteHealth } from '@/composables/admin/useSiteHealth'
import { formatUsd } from '@/utils/marketDemand'
import { siteHealthLine } from '@/utils/siteHealth'

definePageMeta({ layout: 'admin' })

/*
 * «Платные сервисы» (18.12.2026). Владелец: «нужно собрать все платные
 * сервисы включая ИИ в один раздел, чтобы я не бегал и не искал». Сюда
 * переехали список сервисов и Vercel с дашборда и «батарейки» с «Умного
 * закупа»; там остались короткие строки со ссылкой сюда. Оплатить с сайта
 * нельзя — сервисы списывают деньги только у себя, под входом владельца;
 * «Пополнить» и «Оплата» открывают их страницу оплаты.
 */

const errorText = (e: any, fallback: string) => e?.data?.message || e?.statusMessage || fallback

const site = useSiteHealth()
const usage = useAsyncData('admin-purchasing', () => adminFetch<PurchasingStatus>('/api/admin/purchasing'), { server: false })
const budgets = useAsyncData('admin-services-budgets', () => adminFetch<{ teams: { id: string, title: string, spentUsd: number, budgetUsd: number }[] }>('/api/admin/services/budgets'), { server: false })

const pending = computed(() => site.pending.value || usage.pending.value || budgets.pending.value)
function refreshAll() {
  site.refresh()
  usage.refresh()
  budgets.refresh()
}

/** Что требует внимания: продление на неделе, доплата Vercel, пустой счётчик — та же строка, что на дашборде */
const alerts = computed(() => (site.data.value?.installed ? siteHealthLine(site.data.value).alerts : []))

const CARD = 'rounded-[20px] bg-background shadow-sm'
const ALERT = { warn: 'bg-amber-100 text-amber-800', bad: 'bg-red-600/10 text-red-700' }
const CHIP = 'inline-flex items-center rounded-full px-2 py-[3px] text-xs font-semibold'
const level = (t: { spentUsd: number, budgetUsd: number }) => Math.max(0, 1 - t.spentUsd / t.budgetUsd)
const monthName = new Intl.DateTimeFormat('ru-RU', { month: 'long', timeZone: 'Asia/Almaty' }).format(new Date())
</script>

<template>
  <div class="mx-auto max-w-[1400px] space-y-4 p-4">
    <div class="flex flex-wrap items-center gap-3 px-1 pt-1.5">
      <div class="flex min-w-0 flex-[1_1_280px] flex-col gap-1">
        <h1 class="text-[26px] font-bold leading-tight tracking-[-0.02em]">
          Платные сервисы
        </h1>
        <p class="text-sm text-muted-foreground text-pretty">
          Сколько стоит, сколько осталось и где пополнить — всё в одном месте
        </p>
      </div>
      <Button :disabled="pending" @click="refreshAll()">
        <RefreshCw class="h-4 w-4" :class="{ 'animate-spin': pending }" />
        Обновить
      </Button>
    </div>

    <ClientOnly>
      <!-- Что требует внимания; итог в месяц — в карточке сервисов -->
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-5 py-3 text-sm" :class="CARD" data-testid="services-summary">
        <span class="font-semibold">Что требует внимания:</span>
        <span v-for="a in alerts" :key="a.text" :class="[CHIP, ALERT[a.level]]" data-testid="services-alert" :data-level="a.level">{{ a.text }}</span>
        <span v-if="site.data.value?.installed && !alerts.length" class="text-muted-foreground" data-testid="services-ok">ничего, всё в порядке</span>
      </div>

      <div class="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div class="flex min-w-0 flex-col gap-4 lg:flex-[1_1_0%]">
          <AdminPaidServicesPanel />
        </div>
        <div class="flex min-w-0 flex-col gap-4 lg:flex-[1_1_0%]">
          <!-- Бюджеты команд агентов -->
          <section class="flex flex-col gap-3 p-5" :class="CARD" data-testid="services-budgets">
            <h2 class="text-base font-semibold">
              Бюджеты агентов за {{ monthName }}
            </h2>
            <p v-if="budgets.error.value" class="text-sm text-destructive">
              {{ errorText(budgets.error.value, 'Не удалось загрузить') }}
            </p>
            <template v-else-if="budgets.data.value">
              <div v-for="t in budgets.data.value.teams" :key="t.id" class="flex flex-col gap-1.5" :data-testid="`budget-team-${t.id}`">
                <div class="flex items-center justify-between gap-2 text-sm">
                  <span class="min-w-0 font-medium">{{ t.title }}</span>
                  <span class="shrink-0 tabular-nums" data-testid="budget-team-value">{{ formatUsd(t.spentUsd) }} из {{ formatUsd(t.budgetUsd) }}</span>
                </div>
                <div class="h-2 w-full overflow-hidden rounded-full bg-primary/15" role="meter" :aria-label="t.title" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="Math.round(level(t) * 100)">
                  <div class="h-full rounded-full" :class="level(t) <= 0 ? 'bg-red-500' : level(t) < 0.2 ? 'bg-amber-500' : 'bg-primary'" :style="{ width: `${Math.max(level(t) > 0 ? 3 : 0, Math.round(level(t) * 100))}%` }" />
                </div>
              </div>
              <p class="text-xs text-muted-foreground">
                Сбрасываются 1-го числа. Платит за всё один счёт провайдера ИИ — его остаток в «Бюджете ИИ» ниже.
              </p>
            </template>
            <Skeleton v-else class="h-20 w-full" />
          </section>

          <p v-if="usage.error.value" class="text-sm text-destructive">
            {{ errorText(usage.error.value, 'Расход и балансы не загрузились') }}
          </p>
          <AdminUsageCard v-else-if="usage.data.value" :data="usage.data.value" @refresh="usage.refresh()" />
          <Skeleton v-else class="h-80 w-full rounded-[20px]" />

          <Button variant="outline" size="sm" class="self-start" as-child>
            <NuxtLink to="/admin/ai">
              Ключи и модели ИИ
              <ArrowRight class="h-3.5 w-3.5" />
            </NuxtLink>
          </Button>
        </div>
      </div>
    </ClientOnly>
  </div>
</template>
