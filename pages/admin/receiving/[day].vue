<script setup lang="ts">
import type { DaySupplier } from '@/utils/receivingDay'
import type { InvoiceLine, ReceivingData, ReceivingTask, ReconcileLine } from '@/utils/receivingTasks'
import type { Shortage } from '@/utils/supplierOrders'
import { CalendarDays, ChevronLeft, ChevronRight, Copy, Download, MessageCircle, PackageCheck, RefreshCw, Send, Smartphone, Upload } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { useReceiveSubmit } from '@/composables/admin/useReceiveSubmit'
import { useReceivingTelegram } from '@/composables/admin/useReceivingTelegram'
import { adminFetch } from '@/utils/adminFetch'
import { formatPrice } from '@/utils/formatPrice'
import { dayReceipts, daySuppliers, parseDay } from '@/utils/receivingDay'
import { invoiceLines, invoiceMoney, invoiceShortage, lineCost, mergeTaskOrders, reconcileLines, reconcileSummary, taskOrders } from '@/utils/receivingTasks'
import { plural, pluralPositions, whatsappUrl } from '@/utils/restockOrder'
import { addDays, almatyDay, deliveryDay, longDay, orderSummary, postponedText, receivePlan, salePriceOf, shortageText } from '@/utils/supplierOrders'

definePageMeta({ layout: 'admin' })

/*
 * День «Приёмки товаров» (28 ноября 2026) — поставщики, которых ждём в этот
 * день, и что за день уже принято. Сюда ведёт календарь `/admin/receiving`.
 *
 * Владелец 28.11: «я выбираю поставщика — можно его выделить или поставить
 * галочку, и сверху будут меню типа „выгрузить на телефон“, и на телефон
 * передаются данные товаров о поставке; второй пункт — „загрузить из
 * телефона“: туда загружаются товары, которые были приняты по факту, и далее
 * мы сверяем со списком». Как на ТСД: задание на поставщика уходит на
 * телефон (`receiving_tasks`), телефон считает коробки и присылает счёт,
 * здесь счёт сверяется с заказом, и «Оприходовать» прибавляет остаток. Остаток
 * прибавляет только ноутбук — решение владельца: у телефона такой кнопки нет.
 *
 * С 29.11.2026 задание приходит ещё и в Telegram: после «Выгрузить на
 * телефон» бот пишет владельцу «Приёмка: Поставщик» с кнопкой «Открыть
 * приёмку» (мини-приложение pages/tg/receiving.vue); «В Telegram» у задания —
 * прислать ещё раз. Владелец 29.11: «если всё ок — нажимаешь „товар принят“
 * и далее товар оприходовать» — одна кнопка «Оприходовать N шт.».
 *
 * День берётся из адреса один раз: страницы админки держатся в памяти
 * (keepalive), и `useRoute()` у спрятанной страницы живой — ушли на другую,
 * а день бы поменялся у неё в фоне.
 */
const day = parseDay(useRoute().params.day)

const { receiveTask } = useReceiveSubmit()
const { notifyTelegram } = useReceivingTelegram()

const data = ref<ReceivingData | null>(null)
const isLoading = ref(true)
/** Отмеченные галочкой поставщики */
const selected = ref<string[]>([])

/** Сверка, открытая «Загрузить с телефона»: что принять и с какого счёта */
interface Check {
  /** Номер счёта телефона, который сверяем */
  revision: number
  /** Товар → сколько принять; сначала — сколько посчитал телефон */
  quantities: Record<string, number>
  close: boolean
  notice: string | null
}
const checks = ref<Record<string, Check>>({})
/** Идёт: send, load, receive:<задание>, cancel:<задание>, tg:<задание> */
const busy = ref<string | null>(null)
/** Задание, у которого спросили «Отозвать?» */
const cancelAsk = ref<string | null>(null)

const today = computed(() => data.value?.today ?? almatyDay(new Date()))
const supplierName = (id: string) => data.value?.suppliers.find(s => s.id === id)?.name ?? 'Поставщик'
// Заказы без даты поставки — в сегодняшнем дне: иначе их не выгрузить на телефон
const suppliers = computed(() => day && data.value
  ? daySuppliers(data.value.orders, day, today.value, supplierName, { undated: day === today.value })
  : [])
const received = computed(() => day && data.value ? dayReceipts(data.value.receipts, data.value.orders, day, supplierName) : [])
const tasksReady = computed(() => Boolean(data.value?.tasksReady))
/** Задание поставщика на телефоне — у поставщика оно одно */
const taskOf = computed(() => new Map((data.value?.tasks ?? []).map(t => [t.supplierId, t])))
const productMap = computed(() => new Map(Object.entries(data.value?.products ?? {})))

const chosen = computed(() => suppliers.value.filter(s => selected.value.includes(s.supplierId)))
const allChosen = computed(() => suppliers.value.length > 0 && chosen.value.length === suppliers.value.length)
function choose(id: string, on: boolean | 'indeterminate') {
  const rest = selected.value.filter(x => x !== id)
  selected.value = on === true ? [...rest, id] : rest
}
function chooseAll(on: boolean | 'indeterminate') {
  selected.value = on === true ? suppliers.value.map(s => s.supplierId) : []
}
/** Дело по поставщику сделано — его галочка снимается: следующее нажатие меню его не заденет */
function unchoose(id: string) {
  selected.value = selected.value.filter(x => x !== id)
}

/** Строки сверки задания: заказы задания одним списком и счёт телефона */
function linesOf(task: ReceivingTask): ReconcileLine[] {
  const orders = taskOrders(task, data.value?.orders ?? [])
  return orders.length ? reconcileLines(mergeTaskOrders(orders, task.id), task.counts) : []
}
function numbersOf(task: ReceivingTask): number[] {
  return taskOrders(task, data.value?.orders ?? []).map(o => o.number)
}
function openCheck(task: ReceivingTask, notice: string | null = null) {
  const quantities = Object.fromEntries(linesOf(task).map(l => [l.productId, l.counted]))
  checks.value = { ...checks.value, [task.id]: { revision: task.revision, quantities, close: false, notice } }
}
function dropCheck(taskId: string) {
  const { [taskId]: _, ...rest } = checks.value
  checks.value = rest
}
/** Свежие данные — в открытые сверки: задание приняли, отозвали или телефон прислал новый счёт */
function syncChecks() {
  for (const [taskId, check] of Object.entries(checks.value)) {
    const task = data.value?.tasks.find(t => t.id === taskId)
    if (task?.status !== 'uploaded')
      dropCheck(taskId)
    else if (task.revision !== check.revision)
      openCheck(task, `Телефон прислал новый счёт ${when(task.uploadedAt)} — сверка обновлена, проверьте ещё раз`)
  }
  const onDay = new Set(suppliers.value.map(s => s.supplierId))
  selected.value = selected.value.filter(id => onDay.has(id))
}

async function load(): Promise<boolean> {
  if (!day) {
    isLoading.value = false
    return false
  }
  isLoading.value = true
  try {
    data.value = await adminFetch<ReceivingData>('/api/admin/receiving')
    syncChecks()
    return true
  }
  catch (error: any) {
    toast.error('Не удалось загрузить поставки', { description: error.data?.message || error.message })
    return false
  }
  finally {
    isLoading.value = false
  }
}
useRefreshOnReturn(async () => {
  await load()
})

const names = (list: DaySupplier[]) => list.map(s => s.name).join(', ')

// --- «Выгрузить на телефон» ---
async function sendToPhone() {
  const list = chosen.value
  if (!day || !list.length || busy.value)
    return
  // Посчитанное ждёт сверки — выгрузка заново его бы потеряла
  const waiting = list.filter(s => taskOf.value.get(s.supplierId)?.status === 'uploaded')
  if (waiting.length) {
    // Имена — в заголовке: описание режется до двух строк (assets/css/toast.css)
    toast.error(`Счёт с телефона ждёт сверки: ${names(waiting)}`, {
      description: 'Сначала «Загрузить с телефона» и «Оприходовать» — или «Отозвать»',
    })
    return
  }
  busy.value = 'send'
  try {
    const tasks = await adminFetch<{ id: string }[]>('/api/admin/receiving/send', {
      method: 'POST',
      body: { orderIds: list.flatMap(s => s.orders.map(o => o.id)), day },
    })
    // Задания уже на телефоне; бот — вдогонку: не вышло — на телефоне есть страница счёта.
    // Почему не вышло — отдельным тостом, предупреждением (выгрузка-то прошла): в одном
    // описании (две строки) обе мысли не помещались
    const tg = await notifyTelegram((tasks ?? []).map(t => t.id))
    toast.success(`На телефоне: ${names(list)}`, {
      description: tg.ok ? tg.text : 'Откройте на телефоне «Приёмка товаров» → «На телефоне»',
    })
    if (!tg.ok && tg.text)
      toast.warning('В Telegram не отправлено', { description: tg.text })
    selected.value = []
    await load()
  }
  catch (error: any) {
    toast.error('Не удалось выгрузить на телефон', { description: error.data?.message || error.message })
  }
  finally {
    busy.value = null
  }
}

// --- «Загрузить с телефона» ---
async function loadFromPhone() {
  const list = chosen.value
  if (!list.length || busy.value)
    return
  busy.value = 'load'
  try {
    // Счёт — свежий: телефон мог прислать его только что
    if (!await load())
      return
    const opened: DaySupplier[] = []
    const counting: DaySupplier[] = []
    const none: DaySupplier[] = []
    for (const s of list) {
      const task = taskOf.value.get(s.supplierId)
      if (task?.status === 'uploaded') {
        openCheck(task)
        opened.push(s)
      }
      else {
        (task ? counting : none).push(s)
      }
    }
    const rest = [
      counting.length ? `ещё считают на телефоне: ${names(counting)}` : '',
      none.length ? `не выгружали на телефон: ${names(none)}` : '',
    ].filter(Boolean).join('; ')
    if (!opened.length) {
      toast.error('С телефона загружать нечего', { description: rest })
      return
    }
    toast.success(`Загружено с телефона: ${names(opened)}`, { description: rest || 'Сверьте со списком и нажмите «Оприходовать»' })
    // Меню своё сделало: галочки снимаются, как после «Выгрузить на телефон»
    selected.value = []
    await nextTick()
    document.querySelector(`[data-testid="receiving-check"][data-supplier="${opened[0]!.supplierId}"]`)?.scrollIntoView({ block: 'center' })
  }
  finally {
    busy.value = null
  }
}

// --- Сверка ---
// Таблицей «как в накладной» (30.11.2026): наименование, артикул, штрихкод,
// цена на сайте, цена закупа, заказано, принято, расхождение, сумма закупа
interface CheckView {
  lines: InvoiceLine[]
  summary: ReturnType<typeof reconcileSummary>
  money: ReturnType<typeof invoiceMoney>
  /** Чего не хватит при этих числах — сумма и сообщение поставщику (30.11.2026) */
  shortage: Shortage
  notified: number
  short: boolean
}
const views = computed(() => {
  const map = new Map<string, CheckView>()
  for (const task of data.value?.tasks ?? []) {
    const check = checks.value[task.id]
    if (!check || task.status !== 'uploaded')
      continue
    const orders = taskOrders(task, data.value?.orders ?? [])
    const merged = orders.length ? mergeTaskOrders(orders, task.id) : null
    const lines = merged ? invoiceLines(orders, merged, task.counts) : []
    const plan = merged ? receivePlan(merged, check.quantities, productMap.value) : null
    map.set(task.id, {
      lines,
      summary: reconcileSummary(lines, check.quantities),
      money: invoiceMoney(lines, check.quantities, productMap.value),
      shortage: invoiceShortage(lines, check.quantities),
      notified: plan?.notified ?? 0,
      short: Boolean(plan?.short),
    })
  }
  return map
})
const money = (n: number) => `${formatPrice(n)}\u00A0₸`
const priceOrDash = (n: number | null) => n == null ? '—' : money(n)
/** Сумма закупа строки — по ценам заказов, куда лягут штуки; цены закупа нет — прочерк */
function lineSum(line: InvoiceLine, check: Check): string {
  const sum = lineCost(line, check.quantities[line.productId] ?? 0)
  return sum == null ? '—' : money(sum)
}
/*
 * Недовоз (30.11.2026). Владелец: «бывает так, что товара отправили меньше,
 * чем я заказал». Сумма недостачи по закупке и готовое сообщение поставщику —
 * по текущим числам «Принято», до «Оприходовать» и после правки чисел.
 */
function shortageLine(shortage: Shortage): string {
  const units = `Не хватает ${shortage.units} шт.`
  if (!shortage.cost)
    return units
  return `${units} на ${money(shortage.cost)} по закупке${shortage.withoutCost ? `; без цены закупа — ${shortage.withoutCost} ${pluralPositions(shortage.withoutCost)}` : ''}`
}
function shortageMessage(task: ReceivingTask): string {
  const view = views.value.get(task.id)
  return view ? shortageText(view.shortage, taskOrders(task, data.value?.orders ?? [])) : ''
}
async function copyShortage(task: ReceivingTask) {
  try {
    await navigator.clipboard.writeText(shortageMessage(task))
    toast.success(`Текст недовоза скопирован: ${supplierName(task.supplierId)}`)
  }
  catch {
    toast.error('Не удалось скопировать')
  }
}
const shortageWhatsapp = (task: ReceivingTask) => whatsappUrl(data.value?.suppliers.find(s => s.id === task.supplierId)?.phone, shortageMessage(task))
/** Подсказка у разных цен закупа: цена и сколько ждём по каждому заказу */
function costTitle(line: InvoiceLine): string {
  const parts = line.parts.map(p => `№${p.number} — ${priceOrDash(p.costPrice)}, ждём ${p.rest} шт.`).join('; ')
  return `Цена закупа по заказам: ${parts}. Штуки ложатся сначала в старый заказ, лишнее — в последний`
}
/** Итого деньгами: по закупке — заказано и принято (это сверяют с накладной), в продаже — принятое */
function moneyText(view: CheckView): string {
  const { ordered, accepted } = view.money
  const noCost = view.lines.filter(l => l.costPrice == null).length
  return [
    `По закупке: заказано ${ordered.units} шт. на ${money(ordered.cost)}, принято ${accepted.units} шт. на ${money(accepted.cost)}.`,
    `В продаже принятое — ${money(accepted.sale)}.`,
    noCost ? `Без цены закупа — ${noCost} ${pluralPositions(noCost)}, в суммы не ${plural(noCost, 'вошла', 'вошли', 'вошли')}.` : '',
  ].filter(Boolean).join(' ')
}
function setQuantity(taskId: string, productId: string, event: Event) {
  const input = event.target as HTMLInputElement
  const check = checks.value[taskId]
  if (!check)
    return
  const n = Math.min(Math.max(Math.trunc(Number.parseInt(input.value, 10) || 0), 0), 9999)
  check.quantities = { ...check.quantities, [productId]: n }
  input.value = String(n)
}
function setClose(taskId: string, on: boolean | 'indeterminate') {
  const check = checks.value[taskId]
  if (check)
    check.close = on === true
}
type LineState = 'ok' | 'short' | 'over'
function lineState(line: ReconcileLine, check: Check): LineState {
  const got = check.quantities[line.productId] ?? 0
  return got === line.waiting ? 'ok' : got < line.waiting ? 'short' : 'over'
}
function lineText(line: ReconcileLine, check: Check): string {
  const got = check.quantities[line.productId] ?? 0
  if (got === line.waiting)
    return 'сходится'
  return got < line.waiting ? `не хватает ${line.waiting - got}` : `лишнее ${got - line.waiting}`
}
const STATE_CLASS: Record<LineState, string> = {
  ok: 'text-emerald-700 dark:text-emerald-400',
  short: 'text-amber-700 dark:text-amber-400',
  over: 'text-orange-700 dark:text-orange-400',
}
function summaryText(view: CheckView): string {
  const { match, short, extra } = view.summary
  return [
    `Сходится ${match} из ${view.lines.length} ${plural(view.lines.length, 'строки', 'строк', 'строк')}`,
    short ? `не хватает в ${short}` : '',
    extra ? `лишнее в ${extra}` : '',
  ].filter(Boolean).join(' · ')
}

async function accept(s: DaySupplier, task: ReceivingTask) {
  const check = checks.value[task.id]
  const view = views.value.get(task.id)
  if (!check || !view || busy.value)
    return
  busy.value = `receive:${task.id}`
  try {
    await receiveTask({ id: task.id, revision: check.revision }, s.name, check.quantities, view.short && check.close)
    dropCheck(task.id)
    unchoose(s.supplierId)
    await load()
  }
  catch (error: any) {
    const message = error.data?.message || error.message
    const reason = error.data?.data?.reason
    if (reason === 'recount') {
      // Телефон прислал счёт заново — сверка с новым
      await load()
      const fresh = data.value?.tasks.find(t => t.id === task.id)
      if (fresh?.status === 'uploaded')
        openCheck(fresh, `Телефон прислал новый счёт ${when(fresh.uploadedAt)} — сверка обновлена, проверьте ещё раз`)
    }
    else {
      // Причина целиком — в сверке: описание тоста режется до двух строк (assets/css/toast.css),
      // а «сверка устарела» из базы — три с лишним
      check.notice = message
    }
    toast.error('Не удалось оприходовать', {
      description: reason === 'stale' ? 'Сверка устарела — отзовите задание и посчитайте заново' : message,
    })
  }
  finally {
    busy.value = null
  }
}

/** «В Telegram» у задания — бот пришлёт его ещё раз: сообщение потерялось или открыть со второго телефона */
async function resendTelegram(task: ReceivingTask) {
  if (busy.value)
    return
  busy.value = `tg:${task.id}`
  try {
    const tg = await notifyTelegram([task.id])
    if (tg.ok)
      toast.success(`В Telegram: ${supplierName(task.supplierId)}`, { description: tg.text })
    else
      toast.error(`Не отправлено в Telegram: ${supplierName(task.supplierId)}`, { description: tg.text })
  }
  finally {
    busy.value = null
  }
}

async function cancelTask(task: ReceivingTask) {
  if (busy.value)
    return
  busy.value = `cancel:${task.id}`
  try {
    await adminFetch(`/api/admin/receiving/tasks/${task.id}/cancel`, { method: 'POST' })
    toast.success(`Задание отозвано: ${supplierName(task.supplierId)}`, { description: 'Счёт телефона не принят; остаток не менялся' })
    cancelAsk.value = null
    dropCheck(task.id)
    unchoose(task.supplierId)
    await load()
  }
  catch (error: any) {
    toast.error('Не удалось отозвать', { description: error.data?.message || error.message })
  }
  finally {
    busy.value = null
  }
}

const time = (iso: string) => new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Almaty' })
/** «в 10:15», не сегодня — «27.11 в 10:15» */
function when(iso: string | null): string {
  if (!iso)
    return ''
  const at = new Date(iso)
  const date = almatyDay(at) === today.value ? '' : `${new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Almaty', day: '2-digit', month: '2-digit' }).format(at)} `
  return `${date}в ${time(iso)}`
}
const numbers = (list: number[]) => list.map(n => `№${n}`).join(', ')
</script>

<template>
  <!-- Пока открыта сверка, страница шире: таблице «как в накладной» в 768px тесно -->
  <div class="container mx-auto space-y-6 p-4 md:p-8" :class="views.size ? 'max-w-6xl' : 'max-w-3xl'" data-testid="receiving-day-page" :data-day="day ?? ''">
    <p v-if="!day" class="text-sm text-muted-foreground" data-testid="receiving-day-invalid">
      Такой даты нет.
      <NuxtLink to="/admin/receiving" class="underline">
        К календарю
      </NuxtLink>
    </p>

    <template v-else>
      <div class="space-y-3">
        <div class="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h1 class="text-2xl font-bold tracking-tight md:text-3xl" data-testid="receiving-day-title">
              {{ day === today ? 'Сегодня, ' : '' }}{{ longDay(day) }}
            </h1>
          </div>
          <Button variant="outline" size="sm" :disabled="isLoading" @click="load">
            <RefreshCw class="mr-2 h-4 w-4" :class="{ 'animate-spin': isLoading }" />
            Обновить
          </Button>
        </div>
        <nav class="flex flex-wrap items-center gap-2" aria-label="Другой день" data-testid="receiving-day-nav">
          <Button variant="outline" size="sm" as-child>
            <NuxtLink :to="`/admin/receiving/${addDays(day, -1)}`" data-testid="receiving-day-prev">
              <ChevronLeft class="mr-1 h-4 w-4" />
              {{ deliveryDay(addDays(day, -1)) }}
            </NuxtLink>
          </Button>
          <Button variant="outline" size="sm" as-child>
            <NuxtLink to="/admin/receiving" data-testid="receiving-day-calendar">
              <CalendarDays class="mr-1 h-4 w-4" />
              Календарь
            </NuxtLink>
          </Button>
          <Button variant="outline" size="sm" as-child>
            <NuxtLink :to="`/admin/receiving/${addDays(day, 1)}`" data-testid="receiving-day-next">
              {{ deliveryDay(addDays(day, 1)) }}
              <ChevronRight class="ml-1 h-4 w-4" />
            </NuxtLink>
          </Button>
          <Button v-if="data && day !== today" variant="ghost" size="sm" as-child>
            <NuxtLink :to="`/admin/receiving/${today}`" data-testid="receiving-day-today">
              Сегодня
            </NuxtLink>
          </Button>
        </nav>
      </div>

      <div v-if="isLoading && !data" class="space-y-3">
        <Skeleton v-for="i in 3" :key="i" class="h-24 w-full rounded-xl" />
      </div>

      <template v-else-if="data">
        <p v-if="!data.ordersReady" class="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200" data-testid="receiving-no-orders">
          Заказов поставщикам на базе ещё нет — раздел заработает после миграции заказов.
        </p>
        <p v-else-if="!data.ready" class="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200" data-testid="receiving-no-dates">
          Даты поставок заработают после миграции базы — пока ни на один день поставок нет.
        </p>
        <p v-else-if="!data.tasksReady && suppliers.length" class="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200" data-testid="receiving-no-tasks">
          Выгрузка на телефон заработает после миграции базы 20261128120000 — пока поставщиков можно только посмотреть.
        </p>

        <section class="space-y-2" data-testid="receiving-day-suppliers">
          <h2 class="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Ждём
          </h2>
          <!-- Меню над списком — владелец: «сверху будут меню» -->
          <div
            v-if="tasksReady && suppliers.length"
            class="flex flex-wrap items-center gap-2 rounded-xl border bg-muted/40 p-2"
            data-testid="receiving-toolbar"
          >
            <label class="flex min-h-9 cursor-pointer items-center gap-2 px-2 text-sm">
              <Checkbox :model-value="allChosen" class="size-5" data-testid="receiving-select-all" @update:model-value="chooseAll" />
              <span data-testid="receiving-chosen">{{ chosen.length ? `Выбрано: ${chosen.length}` : 'Выбрать всех' }}</span>
            </label>
            <!-- На телефоне — во всю ширину одна под другой, на компьютере — справа в строку -->
            <div class="grid w-full gap-2 sm:ml-auto sm:flex sm:w-auto">
              <Button size="sm" :disabled="!chosen.length || busy !== null" data-testid="receiving-send" @click="sendToPhone">
                <Upload class="mr-1.5 h-4 w-4" />
                {{ busy === 'send' ? 'Выгружаю…' : 'Выгрузить на телефон' }}
              </Button>
              <Button size="sm" variant="outline" :disabled="!chosen.length || busy !== null" data-testid="receiving-load" @click="loadFromPhone">
                <Download class="mr-1.5 h-4 w-4" />
                {{ busy === 'load' ? 'Загружаю…' : 'Загрузить с телефона' }}
              </Button>
            </div>
          </div>

          <p v-if="!suppliers.length" class="text-sm text-muted-foreground" data-testid="receiving-day-empty">
            На этот день поставок не ждём.<template v-if="day < today">
              Опоздавшие поставки — в сегодняшнем дне.
            </template>
          </p>
          <div
            v-for="s in suppliers"
            :key="s.supplierId"
            class="space-y-2 rounded-xl border bg-card p-3 transition-colors md:p-4"
            :class="selected.includes(s.supplierId) ? 'border-primary ring-1 ring-primary' : ''"
            data-testid="receiving-supplier"
            :data-supplier="s.supplierId"
            :data-selected="selected.includes(s.supplierId)"
            :data-task-status="taskOf.get(s.supplierId)?.status ?? ''"
          >
            <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
              <label v-if="tasksReady" class="flex min-w-0 cursor-pointer items-center gap-2">
                <Checkbox
                  :model-value="selected.includes(s.supplierId)"
                  class="size-5"
                  :aria-label="`Выбрать: ${s.name}`"
                  data-testid="receiving-supplier-check"
                  @update:model-value="(on: boolean | 'indeterminate') => choose(s.supplierId, on)"
                />
                <span class="font-medium" data-testid="receiving-supplier-name">{{ s.name }}</span>
              </label>
              <span v-else class="font-medium" data-testid="receiving-supplier-name">{{ s.name }}</span>
              <span v-if="s.late" class="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900 dark:bg-amber-900 dark:text-amber-100" data-testid="receiving-supplier-late">
                опаздывает
              </span>
              <span
                v-if="taskOf.get(s.supplierId)?.status === 'sent'"
                class="rounded-full bg-sky-100 px-2 py-0.5 text-xs text-sky-900 dark:bg-sky-900 dark:text-sky-100"
                data-testid="receiving-supplier-phone"
              >
                на телефоне
              </span>
              <span
                v-else-if="taskOf.get(s.supplierId)?.status === 'uploaded'"
                class="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-900 dark:bg-emerald-900 dark:text-emerald-100"
                data-testid="receiving-supplier-phone"
              >
                посчитано на телефоне
              </span>
            </div>
            <ul class="space-y-0.5 text-sm text-muted-foreground tabular-nums">
              <li v-for="o in s.orders" :key="o.id" data-testid="receiving-supplier-order" :data-order="o.id">
                №{{ o.number }} · {{ orderSummary(o).positions }} {{ pluralPositions(orderSummary(o).positions) }}, {{ orderSummary(o).units }} шт.
                <span v-if="!o.expectedAt" data-testid="receiving-supplier-undated"> · без даты поставки</span>
                <span v-if="postponedText(o)" class="text-amber-700 dark:text-amber-400"> · {{ postponedText(o) }}</span>
              </li>
            </ul>

            <template v-for="task in [taskOf.get(s.supplierId)]" :key="task?.id ?? 'none'">
              <div
                v-if="task"
                class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm"
                data-testid="receiving-supplier-task"
                :data-task="task.id"
                :data-status="task.status"
              >
                <Smartphone class="h-4 w-4 shrink-0 text-muted-foreground" />
                <span class="min-w-0 text-muted-foreground">
                  <template v-if="task.status === 'sent'">Выгружено на телефон {{ when(task.sentAt) }}</template>
                  <template v-else>Телефон прислал счёт {{ when(task.uploadedAt) }}<template v-if="!checks[task.id]"> — отметьте и «Загрузить с телефона»</template></template>
                  · {{ numbers(numbersOf(task)) }}
                </span>
                <NuxtLink :to="`/admin/receiving/count/${task.id}`" class="text-primary hover:underline" data-testid="receiving-supplier-count">
                  Считать
                </NuxtLink>
                <button
                  type="button"
                  class="inline-flex items-center gap-1 text-primary hover:underline disabled:opacity-50"
                  :disabled="busy !== null"
                  data-testid="receiving-supplier-tg"
                  @click="resendTelegram(task)"
                >
                  <Send class="h-3.5 w-3.5" />
                  {{ busy === `tg:${task.id}` ? 'Отправляю…' : 'В Telegram' }}
                </button>
                <template v-if="cancelAsk === task.id">
                  <span class="text-muted-foreground">Отозвать с телефона?</span>
                  <Button size="sm" variant="destructive" :disabled="busy !== null" data-testid="receiving-cancel-yes" @click="cancelTask(task)">
                    Отозвать
                  </Button>
                  <Button size="sm" variant="ghost" @click="cancelAsk = null">
                    Нет
                  </Button>
                </template>
                <button v-else type="button" class="text-muted-foreground underline-offset-2 hover:underline" data-testid="receiving-cancel" @click="cancelAsk = task.id">
                  Отозвать
                </button>
              </div>

              <div
                v-if="task && checks[task.id] && views.get(task.id)"
                class="space-y-3 rounded-lg border bg-background p-3"
                data-testid="receiving-check"
                :data-task="task.id"
                :data-supplier="s.supplierId"
              >
                <div class="font-medium">
                  Сверка: счёт телефона и заказ
                </div>
                <p
                  v-if="checks[task.id]!.notice"
                  class="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100"
                  data-testid="receiving-check-notice"
                >
                  {{ checks[task.id]!.notice }}
                </p>
                <!-- Как в накладной: на ноутбуке помещается целиком, на телефоне листается вбок -->
                <div class="overflow-x-auto rounded-md border" data-testid="receiving-check-table">
                  <table class="w-full min-w-[860px] text-sm">
                    <thead class="bg-muted/50 text-xs text-muted-foreground">
                      <tr class="text-left align-bottom">
                        <th class="w-8 px-2 py-2 text-right font-medium">
                          №
                        </th>
                        <th class="px-2 py-2 font-medium">
                          Наименование
                        </th>
                        <th class="px-2 py-2 font-medium">
                          Артикул
                        </th>
                        <th class="px-2 py-2 font-medium">
                          Штрихкод
                        </th>
                        <th class="px-2 py-2 text-right font-medium">
                          Цена на сайте
                        </th>
                        <th class="px-2 py-2 text-right font-medium">
                          Цена закупа
                        </th>
                        <th class="px-2 py-2 text-right font-medium">
                          Заказано
                        </th>
                        <th class="px-2 py-2 text-center font-medium">
                          Принято
                        </th>
                        <th class="px-2 py-2 font-medium">
                          Расхождение
                        </th>
                        <th class="px-2 py-2 text-right font-medium">
                          Сумма закупа
                        </th>
                      </tr>
                    </thead>
                    <tbody class="divide-y">
                      <tr
                        v-for="(line, i) in views.get(task.id)!.lines"
                        :key="line.productId"
                        class="align-top"
                        data-testid="receiving-check-line"
                        :data-product="line.productId"
                        :data-state="lineState(line, checks[task.id]!)"
                      >
                        <td class="px-2 py-2.5 text-right tabular-nums text-muted-foreground">
                          {{ i + 1 }}
                        </td>
                        <td class="min-w-40 px-2 py-2.5">
                          <!-- Название целиком: по нему сверяют с бумажной накладной (на бою — до 121 знака) -->
                          <div class="break-words">
                            {{ line.name }}
                          </div>
                        </td>
                        <td class="whitespace-nowrap px-2 py-2.5 tabular-nums" data-testid="receiving-check-sku">
                          {{ line.sku || '—' }}
                        </td>
                        <td class="whitespace-nowrap px-2 py-2.5 tabular-nums" data-testid="receiving-check-barcode">
                          {{ productMap.get(line.productId)?.barcode || '—' }}
                        </td>
                        <td class="whitespace-nowrap px-2 py-2.5 text-right tabular-nums" data-testid="receiving-check-price">
                          {{ priceOrDash(salePriceOf(line, productMap)) }}
                        </td>
                        <td class="whitespace-nowrap px-2 py-2.5 text-right tabular-nums" data-testid="receiving-check-cost">
                          <!-- Один товар в заказах по разной цене: обе видны, сумма — по раскладке, как у «Оприходовать» -->
                          <span
                            v-if="line.costPrices.length"
                            class="text-amber-700 dark:text-amber-400"
                            :title="costTitle(line)"
                            data-testid="receiving-check-cost-differs"
                          >{{ line.costPrices.map(formatPrice).join(' / ') }}&nbsp;₸</span>
                          <template v-else>
                            {{ priceOrDash(line.costPrice) }}
                          </template>
                        </td>
                        <td class="whitespace-nowrap px-2 py-2.5 text-right tabular-nums" data-testid="receiving-check-ordered">
                          {{ line.waiting }}
                          <div v-if="line.receivedBefore" class="text-xs text-muted-foreground">
                            из {{ line.ordered }}
                          </div>
                        </td>
                        <td class="px-2 py-1.5 text-center">
                          <Input
                            type="number"
                            inputmode="numeric"
                            min="0"
                            max="9999"
                            class="mx-auto h-9 w-20 text-center tabular-nums"
                            :model-value="checks[task.id]!.quantities[line.productId] ?? 0"
                            :aria-label="`Оприходовать, шт.: ${line.name}`"
                            data-testid="receiving-check-qty"
                            @change="(e: Event) => setQuantity(task.id, line.productId, e)"
                          />
                          <!-- Число поправили — счёт телефона остаётся на виду -->
                          <div
                            v-if="(checks[task.id]!.quantities[line.productId] ?? 0) !== line.counted"
                            class="mt-0.5 text-xs text-muted-foreground tabular-nums"
                            data-testid="receiving-check-phone"
                          >
                            телефон {{ line.counted }}
                          </div>
                        </td>
                        <td class="whitespace-nowrap px-2 py-2.5">
                          <span class="text-xs font-medium" :class="STATE_CLASS[lineState(line, checks[task.id]!)]" data-testid="receiving-check-state">
                            {{ lineText(line, checks[task.id]!) }}
                          </span>
                        </td>
                        <td class="whitespace-nowrap px-2 py-2.5 text-right tabular-nums" data-testid="receiving-check-sum">
                          {{ lineSum(line, checks[task.id]!) }}
                        </td>
                      </tr>
                    </tbody>
                    <tfoot class="border-t bg-muted/30 font-medium">
                      <tr data-testid="receiving-check-total">
                        <td colspan="6" class="px-2 py-2 text-right">
                          Итого
                        </td>
                        <td class="whitespace-nowrap px-2 py-2 text-right tabular-nums" data-testid="receiving-check-total-ordered">
                          {{ views.get(task.id)!.money.ordered.units }}
                        </td>
                        <td class="whitespace-nowrap px-2 py-2 text-center tabular-nums" data-testid="receiving-check-total-accepted">
                          {{ views.get(task.id)!.summary.units }}
                        </td>
                        <td />
                        <td class="whitespace-nowrap px-2 py-2 text-right tabular-nums" data-testid="receiving-check-total-sum">
                          {{ money(views.get(task.id)!.money.accepted.cost) }}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
                <p class="text-sm" data-testid="receiving-check-money">
                  {{ moneyText(views.get(task.id)!) }}
                </p>
                <p class="text-sm" data-testid="receiving-check-summary">
                  {{ summaryText(views.get(task.id)!) }}.<template v-if="views.get(task.id)!.notified">
                    «Товар снова в наличии» уйдёт <span class="font-medium tabular-nums">{{ views.get(task.id)!.notified }}</span>
                    {{ plural(views.get(task.id)!.notified, 'покупателю', 'покупателям', 'покупателям') }}.
                  </template>
                </p>
                <!-- Недовоз: сколько не хватит в деньгах и сообщение поставщику -->
                <div
                  v-if="views.get(task.id)!.shortage.units"
                  class="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100"
                  data-testid="receiving-check-shortage"
                >
                  <span class="font-medium tabular-nums" data-testid="receiving-check-shortage-text">{{ shortageLine(views.get(task.id)!.shortage) }}</span>
                  <div class="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" class="bg-background" data-testid="receiving-check-shortage-copy" @click="copyShortage(task)">
                      <Copy class="mr-1.5 h-4 w-4" />
                      Текст недовоза
                    </Button>
                    <Button
                      v-if="shortageWhatsapp(task)"
                      as="a"
                      variant="outline"
                      size="sm"
                      class="bg-background"
                      :href="shortageWhatsapp(task)!"
                      target="_blank"
                      rel="noopener"
                      data-testid="receiving-check-shortage-whatsapp"
                    >
                      <MessageCircle class="mr-1.5 h-4 w-4" />
                      Недовоз в WhatsApp
                    </Button>
                  </div>
                </div>
                <label v-if="views.get(task.id)!.short" class="flex items-start gap-2 text-sm">
                  <Checkbox
                    :model-value="checks[task.id]!.close"
                    class="mt-0.5"
                    data-testid="receiving-check-close"
                    @update:model-value="(on: boolean | 'indeterminate') => setClose(task.id, on)"
                  />
                  <span>
                    Остального не будет — закрыть {{ numbersOf(task).length > 1 ? 'заказы' : 'заказ' }}
                    <span class="block text-xs text-muted-foreground">Иначе недостающее будем ждать — заказ останется открытым.</span>
                  </span>
                </label>
                <div class="flex flex-wrap gap-2">
                  <Button
                    :disabled="busy !== null || !views.get(task.id)!.summary.units"
                    data-testid="receiving-check-accept"
                    @click="accept(s, task)"
                  >
                    <PackageCheck class="mr-1.5 h-4 w-4" />
                    {{ busy === `receive:${task.id}` ? 'Оприходую…' : `Оприходовать ${views.get(task.id)!.summary.units} шт.` }}
                  </Button>
                  <Button variant="ghost" data-testid="receiving-check-hide" @click="dropCheck(task.id)">
                    Скрыть
                  </Button>
                </div>
              </div>
            </template>

            <div class="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span v-if="s.waiting < s.units" class="text-muted-foreground tabular-nums" data-testid="receiving-supplier-waiting">
                часть уже принята — ждём ещё {{ s.waiting }} шт.
              </span>
              <NuxtLink :to="`/admin/deliveries/${s.supplierId}`" class="ml-auto inline-flex items-center gap-1 text-primary hover:underline" data-testid="receiving-supplier-link">
                Заказы поставщика
                <ChevronRight class="h-4 w-4" />
              </NuxtLink>
            </div>
          </div>
        </section>

        <section v-if="received.length" class="space-y-2" data-testid="receiving-day-received">
          <h2 class="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Принято в этот день
          </h2>
          <div
            v-for="r in received"
            :key="r.supplierId"
            class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-xl border bg-card p-3 text-sm md:p-4"
            data-testid="receiving-received"
            :data-supplier="r.supplierId"
          >
            <span class="font-medium">{{ r.name }}</span>
            <span class="text-muted-foreground tabular-nums">
              {{ numbers(r.numbers) }} · {{ r.positions }} {{ pluralPositions(r.positions) }}, {{ r.units }} шт. · в {{ time(r.lastAt) }}
            </span>
          </div>
        </section>
      </template>
    </template>
  </div>
</template>
