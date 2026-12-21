<script setup lang="ts">
import type { Component } from 'vue'
import type { Gauge, PaidService, ServiceCurrency, ServiceMeter, ServicePeriod } from '@/utils/siteHealth'
import type { BatteryState } from '@/utils/usageBatteries'
import { CreditCard, Database, ExternalLink, Pencil, Plus, Search, Server, Sparkles, Trash2 } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { useSiteHealth } from '@/composables/admin/useSiteHealth'
import { monthlyTotal, priceLine, renewLine } from '@/utils/siteHealth'

/*
 * Платные сервисы и Vercel (21 ноября 2026, с дашборда переехали 18.12.2026 в
 * «Платные сервисы»). Сервисы с ценой, датой продления и ссылкой на оплату
 * правит владелец; бот напоминает о продлении за неделю. Оплатить с сайта
 * нельзя — «Пополнить» ведёт на страницу оплаты самого сервиса.
 */

const errorText = (e: any, fallback: string) => e?.data?.message || e?.statusMessage || fallback
// Та же загрузка, что у строки над продажами (AdminSiteHealthStrip) — запрос один
const { data, error, refresh } = useSiteHealth()

const TILE: Record<BatteryState, string> = { ok: 'bg-green-100 text-green-700', low: 'bg-amber-100 text-amber-700', empty: 'bg-red-600/10 text-red-700', off: 'bg-neutral-100 text-neutral-500' }
const BAR: Record<BatteryState, string> = { ok: 'bg-primary', low: 'bg-amber-500', empty: 'bg-red-500', off: 'bg-muted-foreground/30' }
const METER_ICON: Record<ServiceMeter, Component> = { vercel: Server, supabase: Database, dataforseo: Search, ai: Sparkles }

const total = computed(() => monthlyTotal(data.value?.services ?? []))
const reading = (s: PaidService): Gauge | null => (s.meter ? data.value?.readings[s.meter] ?? null : null)

// --- правка сервиса ---
const editing = ref<string | 'new' | null>(null)
const form = reactive({ name: '', plan: '', cost: '', currency: 'USD' as ServiceCurrency, period: 'month' as ServicePeriod, renewsOn: '', url: '', note: '' })
const saving = ref(false)
const confirmDelete = ref<string | null>(null)

function edit(s: PaidService | null) {
  Object.assign(form, s
    ? { name: s.name, plan: s.plan, cost: s.cost == null ? '' : String(s.cost).replace('.', ','), currency: s.currency, period: s.period, renewsOn: s.renewsOn ?? '', url: s.url ?? '', note: s.note }
    : { name: '', plan: '', cost: '', currency: 'USD', period: 'month', renewsOn: '', url: '', note: '' })
  editing.value = s ? s.id : 'new'
}

async function save() {
  if (saving.value)
    return
  saving.value = true
  try {
    await adminFetch('/api/admin/paid-services', { method: 'POST', body: { ...form, id: editing.value === 'new' ? undefined : editing.value } })
    toast.success('Сервис сохранён')
    editing.value = null
    await refresh()
  }
  catch (e) {
    toast.error(errorText(e, 'Не удалось сохранить'))
  }
  finally {
    saving.value = false
  }
}

async function remove(s: PaidService) {
  if (confirmDelete.value !== s.id) {
    confirmDelete.value = s.id
    return
  }
  confirmDelete.value = null
  try {
    await adminFetch(`/api/admin/paid-services/${s.id}`, { method: 'DELETE' })
    editing.value = null
    await refresh()
  }
  catch (e) {
    toast.error(errorText(e, 'Не удалось удалить'))
  }
}
</script>

<template>
  <ClientOnly>
    <p v-if="error" class="text-sm text-destructive">
      Платные сервисы: {{ errorText(error, 'не удалось загрузить') }}
    </p>
    <div v-else-if="data && !data.installed" class="rounded-md bg-amber-50 p-3 text-sm text-amber-900" data-testid="site-health-not-installed">
      Платные сервисы появятся после миграции 20261121120000 (CI «Миграции Supabase», APPLY).
    </div>
    <div v-else-if="data" class="flex flex-col gap-4">
      <!-- Платные сервисы -->
      <Card data-testid="paid-services">
        <CardHeader class="pb-3">
          <div class="flex items-center justify-between gap-2">
            <CardTitle class="text-base">
              Платные сервисы
            </CardTitle>
            <Button v-if="editing !== 'new'" size="sm" variant="outline" data-testid="paid-add" @click="edit(null)">
              <Plus class="mr-1 size-4" /> Добавить
            </Button>
          </div>
          <CardDescription data-testid="paid-total">
            В месяц: <span class="font-medium text-foreground">{{ total.sums.length ? total.sums.join(' + ') : '0' }}</span><template v-if="total.usage.length">
              + по факту ({{ total.usage.join(', ') }})
            </template><template v-if="total.unknown.length">
              · без цены: {{ total.unknown.join(', ') }}
            </template>
          </CardDescription>
        </CardHeader>
        <CardContent class="space-y-1">
          <template v-for="s in [...data.services, ...(editing === 'new' ? [null] : [])]" :key="s?.id ?? 'new'">
            <!-- форма -->
            <form v-if="(s && editing === s.id) || (!s && editing === 'new')" class="grid grid-cols-2 gap-2 rounded-lg border p-3" data-testid="paid-form" @submit.prevent="save">
              <label class="col-span-2 text-xs">Название
                <Input v-model="form.name" class="mt-1 h-8" required maxlength="80" data-testid="paid-name" />
              </label>
              <label class="text-xs">Тариф
                <Input v-model="form.plan" class="mt-1 h-8" maxlength="80" placeholder="Pro" data-testid="paid-plan" />
              </label>
              <label class="text-xs">Период
                <select v-model="form.period" class="mt-1 h-8 w-full rounded-md border bg-background px-2 text-sm" data-testid="paid-period">
                  <option value="month">в месяц</option>
                  <option value="year">в год</option>
                  <option value="usage">по факту</option>
                </select>
              </label>
              <label class="text-xs">Цена
                <Input v-model="form.cost" class="mt-1 h-8" inputmode="decimal" placeholder="20" data-testid="paid-cost" />
              </label>
              <label class="text-xs">Валюта
                <select v-model="form.currency" class="mt-1 h-8 w-full rounded-md border bg-background px-2 text-sm" data-testid="paid-currency">
                  <option value="USD">$</option>
                  <option value="KZT">₸</option>
                  <option value="EUR">€</option>
                  <option value="RUB">₽</option>
                </select>
              </label>
              <label class="text-xs">Продление
                <Input v-model="form.renewsOn" type="date" class="mt-1 h-8" data-testid="paid-renews" />
              </label>
              <label class="text-xs">Страница оплаты
                <Input v-model="form.url" class="mt-1 h-8" placeholder="https://" data-testid="paid-url" />
              </label>
              <label class="col-span-2 text-xs">Заметка
                <Input v-model="form.note" class="mt-1 h-8" maxlength="500" data-testid="paid-note" />
              </label>
              <div class="col-span-2 flex flex-wrap gap-2 pt-1">
                <Button type="submit" size="sm" :disabled="saving" data-testid="paid-save">
                  Сохранить
                </Button>
                <Button type="button" size="sm" variant="ghost" @click="editing = null">
                  Отмена
                </Button>
                <Button v-if="s" type="button" size="sm" variant="ghost" class="ml-auto text-destructive" data-testid="paid-delete" @click="remove(s)">
                  <Trash2 class="mr-1 size-4" /> {{ confirmDelete === s.id ? 'Точно удалить?' : 'Удалить' }}
                </Button>
              </div>
            </form>

            <!-- строка -->
            <div v-else-if="s" class="flex items-start gap-3 rounded-lg px-1 py-2" data-testid="paid-row" :data-name="s.name">
              <span class="flex size-9 shrink-0 items-center justify-center rounded-xl" :class="TILE[reading(s)?.state ?? 'off']">
                <component :is="s.meter ? METER_ICON[s.meter] : CreditCard" class="size-[18px]" />
              </span>
              <div class="flex min-w-0 flex-1 flex-col gap-1">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-sm font-medium">
                    {{ s.name }}<span v-if="s.plan" class="font-normal text-muted-foreground"> · {{ s.plan }}</span>
                  </span>
                  <span class="flex shrink-0 items-center gap-1">
                    <Button v-if="s.url" size="sm" variant="outline" class="h-7 px-2.5" as-child>
                      <a :href="s.url" target="_blank" rel="noopener" data-testid="paid-pay" :aria-label="`${s.period === 'usage' ? 'Пополнить' : 'Оплата'}: ${s.name}`">
                        {{ s.period === 'usage' ? 'Пополнить' : 'Оплата' }}
                        <ExternalLink class="size-3.5" />
                      </a>
                    </Button>
                    <button type="button" class="rounded p-1 text-muted-foreground hover:text-foreground" :aria-label="`Изменить ${s.name}`" data-testid="paid-edit" @click="edit(s)">
                      <Pencil class="size-4" />
                    </button>
                  </span>
                </div>
                <span class="text-[13px] text-muted-foreground">
                  <span class="font-medium text-foreground tabular-nums" data-testid="paid-price">{{ priceLine(s) }}</span><template v-if="renewLine(s.renewsOn)">
                    · <span :class="renewLine(s.renewsOn)!.soon ? 'font-medium text-amber-700' : ''" data-testid="paid-renew">{{ renewLine(s.renewsOn)!.text }}</span>
                  </template>
                </span>
                <template v-if="reading(s)">
                  <span class="text-xs" data-testid="paid-reading">{{ reading(s)!.value }}</span>
                  <div v-if="reading(s)!.level != null" class="h-1.5 w-full overflow-hidden rounded-full bg-primary/15">
                    <div class="h-full rounded-full" :class="BAR[reading(s)!.state]" :style="{ width: `${Math.max(reading(s)!.level! > 0 ? 3 : 0, Math.round(reading(s)!.level! * 100))}%` }" />
                  </div>
                  <span v-if="reading(s)!.note" class="text-xs text-muted-foreground">{{ reading(s)!.note }}</span>
                </template>
                <span v-else-if="s.note" class="text-xs text-muted-foreground">{{ s.note }}</span>
              </div>
            </div>
          </template>
          <p class="pt-2 text-xs text-muted-foreground">
            С сайта оплатить нельзя: «Пополнить» и «Оплата» открывают страницу оплаты самого сервиса — вставьте её адрес в «Страница оплаты» через карандаш. Трафик Supabase сайт сам не видит. За неделю до даты продления бот напомнит в Telegram.
          </p>
        </CardContent>
      </Card>

      <AdminVercelUsageCard :vercel="data.vercel" @changed="refresh()" />
      <AdminClaudeCostCard />
    </div>
    <div v-else class="flex flex-col gap-4" aria-hidden="true">
      <Skeleton v-for="i in 2" :key="i" class="h-56 rounded-xl" />
    </div>
  </ClientOnly>
</template>
