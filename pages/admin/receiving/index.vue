<script setup lang="ts">
import type { ReceivingData, ReceivingTask } from '@/utils/receivingTasks'
import { ChevronRight, RefreshCw, Smartphone } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import DeliveryCalendar from '@/components/admin/deliveries/DeliveryCalendar.vue'
import { adminFetch } from '@/utils/adminFetch'
import { dayMarks, daySuppliers } from '@/utils/receivingDay'
import { taskOrders } from '@/utils/receivingTasks'
import { plural } from '@/utils/restockOrder'
import { almatyDay, longDay } from '@/utils/supplierOrders'

definePageMeta({ layout: 'admin' })

/*
 * «Приёмка товаров» (28 ноября 2026). Владелец: «я захожу в раздел „Приёмка
 * товаров“, далее выбираю дату по календарю — на сегодня календарь ставит по
 * умолчанию сегодня, или можно выбрать любую дату, чтобы посмотреть, какие
 * поставки ожидаются; когда выбираю дату, открывается следующая страница, где
 * уже лежит список поставщиков». Здесь — календарь: сегодня выбрано, нажатие
 * на день открывает его страницу `/admin/receiving/[day]`.
 *
 * Над календарём — «На телефоне»: задания, выгруженные с дня на телефон
 * (28.11.2026). Телефон заходит сюда же и открывает задание — как документ
 * на ТСД.
 */
const data = ref<ReceivingData | null>(null)
const isLoading = ref(true)

async function load() {
  isLoading.value = true
  try {
    data.value = await adminFetch<ReceivingData>('/api/admin/receiving')
  }
  catch (error: any) {
    toast.error('Не удалось загрузить поставки', { description: error.data?.message || error.message })
  }
  finally {
    isLoading.value = false
  }
}
// Страницы админки держатся в памяти (keepalive): вернулись — свежие данные
useRefreshOnReturn(load)

const today = computed(() => data.value?.today ?? almatyDay(new Date()))
const supplierName = (id: string) => data.value?.suppliers.find(s => s.id === id)?.name ?? 'Поставщик'
const marks = computed(() => dayMarks(data.value?.orders ?? [], today.value, supplierName))
const todayCount = computed(() => marks.value.get(today.value)?.count ?? 0)
/** Поставщики, у которых сегодня только заказы без даты: в календаре их нет, в дне — есть */
const undatedCount = computed(() => {
  const orders = data.value?.orders ?? []
  const dated = new Set(daySuppliers(orders, today.value, today.value, supplierName).map(s => s.supplierId))
  return daySuppliers(orders, today.value, today.value, supplierName, { undated: true })
    .filter(s => !dated.has(s.supplierId))
    .length
})
const todayText = computed(() => {
  const parts = [
    todayCount.value ? `ждём ${todayCount.value} ${plural(todayCount.value, 'поставщика', 'поставщиков', 'поставщиков')}` : '',
    undatedCount.value ? `без даты ${undatedCount.value}` : '',
  ].filter(Boolean)
  return parts.length ? parts.join(', ') : 'поставок не ждём'
})

/** Задания на телефоне — посчитанные внизу: их очередь уже на ноутбуке */
const tasks = computed(() => [...(data.value?.tasks ?? [])].sort((a, b) =>
  Number(a.status === 'uploaded') - Number(b.status === 'uploaded') || supplierName(a.supplierId).localeCompare(supplierName(b.supplierId), 'ru')))
function taskNumbers(task: ReceivingTask): string {
  return taskOrders(task, data.value?.orders ?? []).map(o => `№${o.number}`).join(', ')
}
/** День задания на ноутбуке: прошедший — уже сегодня, опоздавшие там */
const taskDay = (task: ReceivingTask) => task.day < today.value ? today.value : task.day

function open(day: string) {
  void navigateTo(`/admin/receiving/${day}`)
}
</script>

<template>
  <div class="container mx-auto max-w-3xl space-y-6 p-4 md:p-8" data-testid="receiving-page">
    <div class="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
      <div>
        <h1 class="text-2xl font-bold tracking-tight md:text-3xl">
          Приёмка товаров
        </h1>
        <p class="mt-1 max-w-2xl text-sm text-muted-foreground">
          Выберите день — откроется список поставщиков, которых ждём. Сегодня уже выбрано.
        </p>
      </div>
      <Button variant="outline" size="sm" :disabled="isLoading" @click="load">
        <RefreshCw class="mr-2 h-4 w-4" :class="{ 'animate-spin': isLoading }" />
        Обновить
      </Button>
    </div>

    <p v-if="data && !data.ordersReady" class="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200" data-testid="receiving-no-orders">
      Заказов поставщикам на базе ещё нет — раздел заработает после миграции заказов.
    </p>
    <p v-else-if="data && !data.ready" class="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200" data-testid="receiving-no-dates">
      Даты поставок заработают после миграции базы — пока в календаре пусто.
    </p>

    <section v-if="tasks.length" class="space-y-2" data-testid="receiving-phone">
      <h2 class="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        <Smartphone class="h-4 w-4" />
        На телефоне
      </h2>
      <div
        v-for="task in tasks"
        :key="task.id"
        class="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border bg-card p-3"
        data-testid="receiving-phone-task"
        :data-task="task.id"
        :data-status="task.status"
      >
        <div class="min-w-0 flex-1 basis-48">
          <div class="font-medium">
            {{ supplierName(task.supplierId) }}
          </div>
          <div class="text-sm text-muted-foreground tabular-nums">
            {{ taskNumbers(task) }} · {{ task.status === 'sent' ? 'считаем' : 'посчитано — сверка на ноутбуке' }}
          </div>
        </div>
        <Button v-if="task.status === 'sent'" size="sm" as-child>
          <NuxtLink :to="`/admin/receiving/count/${task.id}`" data-testid="receiving-phone-count">
            Считать
          </NuxtLink>
        </Button>
        <template v-else>
          <Button size="sm" variant="outline" as-child>
            <NuxtLink :to="`/admin/receiving/count/${task.id}`" data-testid="receiving-phone-count">
              Изменить счёт
            </NuxtLink>
          </Button>
          <Button size="sm" variant="ghost" as-child>
            <NuxtLink :to="`/admin/receiving/${taskDay(task)}`" data-testid="receiving-phone-day">
              К сверке
            </NuxtLink>
          </Button>
        </template>
      </div>
    </section>

    <Card data-testid="receiving-calendar-card">
      <CardContent class="space-y-4 px-4">
        <Skeleton v-if="isLoading && !data" class="h-80 w-full rounded-lg" />
        <DeliveryCalendar v-else :today="today" :selected="today" :marks="marks" labels @select="open" />
        <Button class="w-full justify-between" size="lg" data-testid="receiving-open-today" @click="open(today)">
          <span class="truncate">
            Сегодня, {{ longDay(today) }}<template v-if="data">
              — {{ todayText }}
            </template>
          </span>
          <ChevronRight class="h-5 w-5 shrink-0" />
        </Button>
      </CardContent>
    </Card>
  </div>
</template>
