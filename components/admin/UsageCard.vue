<script setup lang="ts">
import type { Component } from 'vue'
import type { PurchasingStatus } from '@/utils/smartPurchasing'
import type { Battery, BatteryState } from '@/utils/usageBatteries'
import { ArrowRight, Bot, Gauge, Search, Send, Sparkles } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { DEMAND_REFRESH_COST, formatUsd } from '@/utils/marketDemand'
import { plural } from '@/utils/restockOrder'
import { nextAutoRefresh, refreshesLeft } from '@/utils/smartPurchasing'
import { visionCost } from '@/utils/supplierOfferList'
import { usageBatteries } from '@/utils/usageBatteries'

/*
 * «Батарейки» (6.11.2026): бюджет ИИ, лимиты, баланс DataForSEO, сбор Telegram
 * и модель ИИ. Жили на «Умном закупе»; 18.12.2026 переехали в «Платные
 * сервисы» — владелец: «собрать все платные сервисы в один раздел, чтобы я не
 * бегал и не искал». Данные — та же сводка `/api/admin/purchasing`.
 */
const props = defineProps<{ data: PurchasingStatus }>()
const emit = defineEmits<{ refresh: [] }>()

// Через :is — Nuxt на сервере выбрасывает импорт компонента, стоящего только внутри ClientOnly
const AI_ICON: Component = Bot
const CHIP = 'inline-flex items-center whitespace-nowrap rounded-full px-2 py-[3px] text-xs font-semibold'
const NO_MIGRATION = 'после миграции базы'
const count = (n: number, one: string, few: string, many: string) => `${n} ${plural(n, one, few, many)}`
const dayMonth = (iso: string) => new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'Asia/Almaty' })

const demand = computed(() => props.data.demand ?? null)
const batteries = computed(() => props.data.meters ? usageBatteries(props.data.meters) : [])
const BATTERY_ICON: Record<Battery['id'], Component> = { ai_budget: Sparkles, ai_limits: Gauge, dataforseo: Search, telegram: Send }
const BATTERY_TILE: Record<BatteryState, string> = { ok: 'bg-green-100 text-green-700', low: 'bg-amber-100 text-amber-700', empty: 'bg-red-600/10 text-red-700', off: 'bg-neutral-100 text-neutral-500' }
const BATTERY_BAR: Record<BatteryState, string> = { ok: 'bg-primary', low: 'bg-amber-500', empty: 'bg-red-500', off: 'bg-muted-foreground/30' }
function batteryStatus(b: Battery) {
  if (b.id === 'telegram' && b.state === 'low')
    return 'Не собрано'
  if (b.id === 'telegram' && b.state === 'empty')
    return 'Ждём Telegram'
  return { ok: 'В норме', low: 'Мало', empty: 'Пусто', off: 'Нет данных' }[b.state]
}

/** Ключ провайдера выбранной модели: есть / ключи есть, но не того провайдера / ключей нет */
const aiKeyState = computed(() => {
  const ai = props.data.ai
  if (!ai?.providers.length)
    return 'none'
  return ai.providers.some(p => p.id === ai.model.slice(0, ai.model.indexOf('/'))) ? 'ok' : 'other'
})

/** Чтение ИИ за 30 дней: сколько товаров и во что обошлось */
const aiSpend = computed(() => {
  const reading = props.data.ai?.reading
  if (!reading)
    return null
  const cost = visionCost(reading)
  return {
    posts: reading.reduce((n, m) => n + m.posts, 0),
    cost: cost == null ? 'цена модели неизвестна' : cost > 0 && cost < 0.01 ? 'меньше $0,01' : `≈ ${formatUsd(cost)}`,
  }
})

const budgetOpen = ref(false)
const budgetUsd = ref('')
const budgetReset = ref('')
const budgetSaving = ref(false)
function openBudget() {
  const b = props.data.meters.aiBudget
  budgetUsd.value = b ? String(b.usd) : ''
  budgetReset.value = b?.resetDay ? String(b.resetDay) : ''
  budgetOpen.value = true
}
async function saveBudget(remove = false) {
  budgetSaving.value = true
  try {
    await adminFetch('/api/admin/ai-settings/budget', { method: 'PUT', body: { usd: remove ? 0 : Number(String(budgetUsd.value).replace(',', '.')), resetDay: budgetReset.value || null } })
    budgetOpen.value = false
    toast.success(remove ? 'Бюджет ИИ убран' : 'Бюджет ИИ сохранён')
    emit('refresh')
  }
  catch (e: any) {
    toast.error(e?.data?.message || 'Не удалось сохранить бюджет')
  }
  finally {
    budgetSaving.value = false
  }
}

const left = computed(() => demand.value?.balance != null ? refreshesLeft(demand.value.balance) : null)
/** На сколько обновлений спроса хватит остатка DataForSEO — под его «батарейкой» */
const balanceLine = computed(() => {
  const n = left.value
  if (n == null)
    return null
  if (!n)
    return { text: 'не хватит ни на одно обновление — пополните баланс', warn: true }
  return { text: `хватит на ${count(n, 'обновление', 'обновления', 'обновлений')}${n < 2 ? ' — пора пополнить' : ''}`, warn: n < 2 }
})
const nextAuto = computed(() => demand.value?.hasKey ? dayMonth(nextAutoRefresh(demand.value.lastDoneAt)) : null)
</script>

<template>
  <!-- Сервисы -->
  <section class="flex flex-col gap-4 rounded-[20px] bg-background p-5 shadow-sm" data-testid="usage-card">
    <h2 class="text-base font-semibold">
      Расход и балансы
    </h2>
    <p v-if="data.meters && !data.meters.installed" class="text-xs text-muted-foreground" data-testid="batteries-no-migration">
      Расход и лимиты ИИ появятся после миграции базы 20261106120000_usage_meters.
    </p>
    <div
      v-for="b in batteries"
      :key="b.id"
      class="flex items-start gap-3"
      :data-testid="`battery-${b.id}`"
      :data-state="b.state"
    >
      <span class="flex size-9 shrink-0 items-center justify-center rounded-xl" :class="BATTERY_TILE[b.state]">
        <component :is="BATTERY_ICON[b.id]" class="size-[18px]" />
      </span>
      <div class="flex min-w-0 flex-1 flex-col gap-1.5">
        <div class="flex items-center justify-between gap-2">
          <span class="text-sm font-medium">{{ b.title }}</span>
          <span :class="[CHIP, BATTERY_TILE[b.state]]" data-testid="battery-status">{{ batteryStatus(b) }}</span>
        </div>
        <span class="text-[13px] text-muted-foreground">
          <span class="font-medium text-foreground tabular-nums" data-testid="battery-value">{{ b.value }}</span><template v-if="b.reset">
            · <span data-testid="battery-reset">{{ b.reset }}</span>
          </template>
        </span>
        <div
          v-if="b.level != null"
          class="h-2 w-full overflow-hidden rounded-full bg-primary/15"
          role="meter"
          :aria-label="b.title"
          aria-valuemin="0"
          aria-valuemax="100"
          :aria-valuenow="Math.round(b.level * 100)"
        >
          <div class="h-full rounded-full transition-[width]" :class="BATTERY_BAR[b.state]" :style="{ width: `${Math.max(b.level > 0 ? 3 : 0, Math.round(b.level * 100))}%` }" data-testid="battery-bar" />
        </div>
        <p v-if="b.note" class="text-xs text-muted-foreground" data-testid="battery-note">
          {{ b.note }}
        </p>

        <!-- DataForSEO: на сколько обновлений хватит, последнее и следующее -->
        <div v-if="b.id === 'dataforseo' && demand" class="space-y-1 text-xs text-muted-foreground" data-testid="usage-dataforseo">
          <p v-if="balanceLine" :class="balanceLine.warn ? 'font-medium text-amber-700' : ''" data-testid="usage-balance">
            {{ balanceLine.text }}
          </p>
          <p>
            Обновление — около {{ formatUsd(DEMAND_REFRESH_COST) }}. Последнее:
            <span data-testid="usage-last">{{ demand.lastDoneAt ? `${dayMonth(demand.lastDoneAt)}${demand.lastCost != null ? ` · ${formatUsd(demand.lastCost)}` : ''}` : 'ещё не было' }}</span>.
            Само:
            <span data-testid="usage-next">{{ nextAuto ? `${nextAuto} — каждое 5-е число` : 'не будет, пока не задан ключ' }}</span>.
          </p>
          <p v-if="demand.running">
            Обновление идёт — DataForSEO ещё не ответил.
          </p>
          <p v-if="demand.lastFailed" class="text-destructive">
            Последнее обновление не удалось — подробности на «Спросе на рынке».
          </p>
          <Button v-if="!demand.hasKey" variant="outline" size="sm" class="mt-1" as-child>
            <NuxtLink to="/admin/demand">
              Задать ключ
              <ArrowRight class="h-3.5 w-3.5" />
            </NuxtLink>
          </Button>
        </div>

        <template v-if="b.id === 'ai_budget' && data.meters.installed">
          <form v-if="budgetOpen" class="space-y-2 border-t pt-2" data-testid="budget-form" @submit.prevent="saveBudget()">
            <label class="block text-xs">
              На счёте провайдера, $
              <Input v-model="budgetUsd" inputmode="decimal" class="mt-1 h-8" placeholder="5" data-testid="budget-usd" required />
            </label>
            <label class="block text-xs">
              День сброса (1–28), пусто — без сброса
              <Input v-model="budgetReset" inputmode="numeric" class="mt-1 h-8" placeholder="без сброса" data-testid="budget-reset" />
            </label>
            <p class="text-xs text-muted-foreground">
              Расход считаем с сегодняшнего дня.
            </p>
            <div class="flex flex-wrap gap-1.5">
              <Button type="submit" size="sm" :disabled="budgetSaving" data-testid="budget-save">
                Сохранить
              </Button>
              <Button v-if="data.meters.aiBudget" type="button" size="sm" variant="ghost" :disabled="budgetSaving" data-testid="budget-remove" @click="saveBudget(true)">
                Убрать
              </Button>
              <Button type="button" size="sm" variant="ghost" :disabled="budgetSaving" @click="budgetOpen = false">
                Отмена
              </Button>
            </div>
          </form>
          <Button v-else size="sm" variant="outline" class="self-start" data-testid="budget-edit" @click="openBudget">
            {{ data.meters.aiBudget ? 'Изменить' : 'Задать бюджет' }}
          </Button>
        </template>
      </div>
    </div>

    <!-- Модель ИИ: ключи, выбранная модель, расход на чтение -->
    <div class="flex items-start gap-3" data-testid="usage-ai">
      <span class="flex size-9 shrink-0 items-center justify-center rounded-xl" :class="!data.ai ? BATTERY_TILE.off : aiKeyState === 'ok' ? BATTERY_TILE.ok : BATTERY_TILE.empty">
        <component :is="AI_ICON" class="size-[18px]" />
      </span>
      <div class="flex min-w-0 flex-1 flex-col gap-1.5">
        <div class="flex items-center justify-between gap-2">
          <span class="text-sm font-medium">Модель ИИ</span>
          <span :class="[CHIP, !data.ai ? BATTERY_TILE.off : aiKeyState === 'ok' ? BATTERY_TILE.ok : BATTERY_TILE.empty]">
            {{ !data.ai ? 'Нет данных' : aiKeyState === 'ok' ? 'Ключ есть' : aiKeyState === 'other' ? 'Нет ключа модели' : 'Нет ключа' }}
          </span>
        </div>
        <p v-if="!data.ai" class="text-[13px] text-muted-foreground">
          Заработает после миграции базы.
        </p>
        <template v-else>
          <p class="text-[13px] text-muted-foreground">
            Ключи: <span class="text-foreground" data-testid="usage-ai-keys">{{ data.ai.providers.length ? data.ai.providers.map(p => p.label).join(', ') : 'не заданы' }}</span>
          </p>
          <p class="break-all font-mono text-xs leading-5">
            {{ data.ai.model }}
          </p>
          <p class="text-xs text-muted-foreground" data-testid="usage-ai-spend">
            <template v-if="!aiSpend">
              появится {{ NO_MIGRATION }}
            </template>
            <template v-else-if="!aiSpend.posts">
              за 30 дней чтений не было
            </template>
            <template v-else>
              за 30 дней — {{ count(aiSpend.posts, 'товар', 'товара', 'товаров') }}, {{ aiSpend.cost }}
            </template>
          </p>
          <Button v-if="!data.ai.providers.length" variant="outline" size="sm" class="mt-1 self-start" as-child>
            <NuxtLink to="/admin/ai">
              Добавить ключ
              <ArrowRight class="h-3.5 w-3.5" />
            </NuxtLink>
          </Button>
        </template>
      </div>
    </div>
  </section>
</template>
