<script setup lang="ts">
import type { TgReceiveLine, TgTaskSummary } from '@/utils/receiveTelegram'
import type { ReceivingTaskData } from '@/utils/receivingTasks'
import { Check, ChevronLeft, ChevronRight, ChevronsRight, PackageCheck, Search, Upload, X } from 'lucide-vue-next'
import { useSupabaseStorage } from '@/composables/menuItems/useSupabaseStorage'
import { BUCKET_NAME_PRODUCT } from '@/constants'
import { formatPrice } from '@/utils/formatPrice'
import { readTgReceiveDraft, searchTgReceiveLines, tgLineState, tgReceiveDraftKey, tgReceiveLines, tgReceiveSummary } from '@/utils/receiveTelegram'
import { plural } from '@/utils/restockOrder'
import { orderSummary } from '@/utils/supplierOrders'

/**
 * Приёмка в Telegram — мини-приложение бота магазина (29 ноября 2026).
 *
 * Владелец: «пишешь артикул — появляется динамический поиск с картинкой и с
 * небольшими данными о товаре; если это он — пишешь фактическое количество и
 * смахиваешь вправо, это значит товар принят… когда приёмка завершена —
 * загрузить в компьютер, и дальше сверка». Открывается кнопкой «Открыть
 * приёмку» в сообщении бота: его шлёт «Выгрузить на телефон» на ноутбуке
 * (эдж-функция receiving-telegram). Пускает только владельца — его Telegram
 * привязан к админ-аккаунту (server/utils/telegramWebApp.ts).
 *
 * Счёт уходит тем же admin_upload_receiving_count, что «На ноутбук» со
 * страницы счёта в браузере: остаток не меняется, на ноутбуке —
 * «Загрузить с телефона», сверка и «Оприходовать».
 *
 * Без SSR (routeRules '/tg/**'): данные Telegram есть только в клиенте.
 * Скрипт Telegram — не здесь, а в <head> разметки (server/plugins/telegram-web-app.ts):
 * подключённый отсюда, он грузится после роутера, а тот портит хеш адреса с
 * данными запуска.
 */
definePageMeta({ layout: 'blank' })
useHead({
  title: 'Приёмка товаров',
  meta: [{ name: 'robots', content: 'noindex, nofollow' }],
})

interface TelegramWebApp {
  initData: string
  ready: () => void
  expand: () => void
  close: () => void
  isVersionAtLeast?: (version: string) => boolean
  disableVerticalSwipes?: () => void
  setHeaderColor?: (color: string) => void
  setBackgroundColor?: (color: string) => void
  HapticFeedback?: { notificationOccurred: (type: 'success' | 'warning' | 'error') => void }
}

const route = useRoute()
const router = useRouter()
const { getVariantUrl } = useSupabaseStorage()

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const taskId = computed(() => {
  const raw = route.query.task
  return typeof raw === 'string' && UUID.test(raw) ? raw : null
})

type Screen = 'loading' | 'outside' | 'error' | 'list' | 'task' | 'closed' | 'done'
const screen = ref<Screen>('loading')
const errorText = ref('')
const notice = ref('')
const initData = ref('')
const tasks = ref<TgTaskSummary[]>([])
const doc = ref<ReceivingTaskData | null>(null)
const counts = ref<Record<string, number>>({})
const base = ref<number | null>(null)
const query = ref('')
const activeId = ref<string | null>(null)
const qtyText = ref('')
const qtyError = ref('')
const confirmOpen = ref(false)
const sending = ref(false)
const sentUnits = ref(0)
const searchInput = ref<HTMLInputElement | null>(null)

function webApp(): TelegramWebApp | null {
  return (window as unknown as { Telegram?: { WebApp?: TelegramWebApp } }).Telegram?.WebApp ?? null
}

/**
 * Данные запуска — от скрипта Telegram. Не загрузился — из исходного хеша
 * адреса (#tgWebAppData=…): его сберегла строчка в <head>, а сам адрес к этому
 * времени без хеша (server/plugins/telegram-web-app.ts).
 */
function readInitData(): string {
  const fromScript = webApp()?.initData
  if (fromScript)
    return fromScript
  try {
    const hash = sessionStorage.getItem('tg-launch-hash')
    return hash ? new URLSearchParams(hash.slice(1)).get('tgWebAppData') ?? '' : ''
  }
  catch {
    return ''
  }
}

/** Скрипт Telegram в <head> блокирующий — обычно он уже здесь; ждать недолго, на случай другого порядка */
async function waitForTelegram(ms = 500) {
  const end = Date.now() + ms
  while (!webApp() && Date.now() < end)
    await new Promise(r => setTimeout(r, 50))
}

function haptic(type: 'success' | 'warning' | 'error') {
  try {
    webApp()?.HapticFeedback?.notificationOccurred(type)
  }
  catch {}
}

function errorMessage(e: unknown): string {
  const err = e as { data?: { message?: string }, message?: string }
  return err?.data?.message || err?.message || 'Не получилось — попробуйте ещё раз'
}

async function tgFetch<T>(path: string, body?: unknown): Promise<T> {
  return await $fetch<T>(path, {
    method: body === undefined ? 'GET' : 'POST',
    body: body as Record<string, unknown> | undefined,
    headers: { 'X-Telegram-Init-Data': initData.value },
  })
}

// --- Задание: строки, поиск, счёт ---
const lines = computed<TgReceiveLine[]>(() => {
  if (!doc.value)
    return []
  const all = tgReceiveLines(doc.value)
  return [...all.filter(l => l.waiting > 0), ...all.filter(l => l.waiting === 0)]
})
const receivedNow = computed(() => doc.value ? orderSummary(doc.value.order).receivedUnits : 0)
const found = computed(() => searchTgReceiveLines(lines.value, query.value))
const pendingFound = computed(() => found.value.filter(l => counts.value[l.productId] === undefined))
const acceptedFound = computed(() => found.value.filter(l => counts.value[l.productId] !== undefined))
const summary = computed(() => tgReceiveSummary(lines.value, counts.value))
const draftKey = computed(() => taskId.value ? tgReceiveDraftKey(taskId.value) : '')
/** Под итогом: что осталось и где расхождения — только то, что есть */
const summaryNote = computed(() => {
  const s = summary.value
  return [
    s.pending ? `осталось ${s.pending} ${plural(s.pending, 'позиция', 'позиции', 'позиций')}` : '',
    s.short ? `не хватает в ${s.short}` : '',
    s.extra ? `лишнее в ${s.extra}` : '',
  ].filter(Boolean).join(' · ') || 'всё сходится'
})
const subtitle = computed(() => {
  if (!doc.value)
    return ''
  const numbers = doc.value.numbers.map(n => `№${n}`).join(', ')
  const s = summary.value
  const open = lines.value.filter(l => l.waiting > 0).length
  return `${doc.value.numbers.length === 1 ? 'Заказ' : 'Заказы'} ${numbers} · ждём ${s.waiting} шт. по ${open} ${plural(open, 'позиции', 'позициям', 'позициям')}`
})

function photo(line: TgReceiveLine): string | null {
  return line.imageUrl ? getVariantUrl(BUCKET_NAME_PRODUCT, line.imageUrl, 'sm') || null : null
}

function saveDraft() {
  if (!draftKey.value)
    return
  try {
    if (Object.keys(counts.value).length && base.value !== null)
      localStorage.setItem(draftKey.value, JSON.stringify({ counts: counts.value, base: base.value, savedAt: new Date().toISOString() }))
    else
      localStorage.removeItem(draftKey.value)
  }
  catch {}
}

const STATE_TEXT: Record<string, (diff: number) => string> = {
  match: () => 'сходится',
  short: diff => `не хватает ${diff}`,
  extra: diff => `лишнее ${diff}`,
}
const STATE_CLASS: Record<string, string> = {
  match: 'text-emerald-700',
  short: 'text-amber-700',
  extra: 'text-sky-700',
}

function openLine(line: TgReceiveLine) {
  activeId.value = line.productId
  qtyError.value = ''
  const counted = counts.value[line.productId]
  qtyText.value = counted === undefined ? '' : String(counted)
  nextTick(() => document.querySelector<HTMLInputElement>('[data-testid=tg-qty]')?.focus())
}

function closeLine() {
  activeId.value = null
  qtyError.value = ''
}

/** Принять строку: введённое количество — в счёт, поиск — заново для следующего артикула */
function accept(productId: string) {
  const text = qtyText.value.trim()
  const n = Number(text)
  if (!text || !Number.isInteger(n) || n < 0 || n > 9999) {
    qtyError.value = 'Введите, сколько пришло: от 0 до 9999'
    haptic('error')
    return
  }
  if (base.value === null)
    base.value = receivedNow.value
  counts.value = { ...counts.value, [productId]: n }
  saveDraft()
  haptic('success')
  activeId.value = null
  query.value = ''
  nextTick(() => searchInput.value?.focus())
}

function unaccept(productId: string) {
  const next = { ...counts.value }
  delete next[productId]
  counts.value = next
  if (!Object.keys(next).length)
    base.value = null
  saveDraft()
  activeId.value = null
}

// --- Смахнуть вправо: дорожка под полем количества ---
const drag = reactive({ id: '', startX: 0, startY: 0, dx: 0, width: 1, on: false, horizontal: null as boolean | null })
const SWIPE_SHARE = 0.55

function swipeDown(e: PointerEvent, productId: string) {
  if (e.button !== 0)
    return
  drag.id = productId
  drag.startX = e.clientX
  drag.startY = e.clientY
  drag.dx = 0
  drag.width = (e.currentTarget as HTMLElement).offsetWidth || 1
  drag.on = true
  drag.horizontal = null
}

function swipeMove(e: PointerEvent) {
  if (!drag.on)
    return
  const dx = e.clientX - drag.startX
  const dy = e.clientY - drag.startY
  if (drag.horizontal === null && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
    drag.horizontal = Math.abs(dx) >= Math.abs(dy)
    // Мышь — захватить, чтобы курсор, ушедший с дорожки, не обрывал жест.
    // Касание браузер захватывает сам; повторный захват шлёт lostpointercapture
    // посреди жеста (проверено касаниями в Chromium 30.11.2026) — его не трогать
    const el = e.currentTarget as HTMLElement
    if (drag.horizontal && !el.hasPointerCapture?.(e.pointerId))
      el.setPointerCapture?.(e.pointerId)
    else if (!drag.horizontal)
      drag.on = false
  }
  if (drag.horizontal)
    drag.dx = Math.max(0, Math.min(dx, drag.width))
}

function swipeUp() {
  if (!drag.on)
    return
  const done = drag.horizontal === true && drag.dx >= drag.width * SWIPE_SHARE
  const id = drag.id
  drag.on = false
  drag.dx = 0
  if (done)
    accept(id)
}

function swipeCancel() {
  drag.on = false
  drag.dx = 0
}

// --- Загрузка ---
async function loadList() {
  screen.value = 'loading'
  try {
    tasks.value = (await tgFetch<{ tasks: TgTaskSummary[] }>('/api/tg/receiving')).tasks
    screen.value = 'list'
  }
  catch (e) {
    errorText.value = errorMessage(e)
    screen.value = 'error'
  }
}

async function loadTask(id: string) {
  screen.value = 'loading'
  notice.value = ''
  closeLine()
  query.value = ''
  try {
    doc.value = await tgFetch<ReceivingTaskData>(`/api/tg/receiving/tasks/${id}`)
  }
  catch (e) {
    errorText.value = errorMessage(e)
    screen.value = 'error'
    return
  }
  const task = doc.value.task
  if (task.status === 'done' || task.status === 'cancelled') {
    screen.value = 'closed'
    try {
      localStorage.removeItem(tgReceiveDraftKey(id))
    }
    catch {}
    return
  }
  const ids = lines.value.map(l => l.productId)
  let raw: string | null = null
  try {
    raw = localStorage.getItem(tgReceiveDraftKey(id))
  }
  catch {}
  const draft = readTgReceiveDraft(raw, ids)
  counts.value = {}
  base.value = null
  if (draft && draft.base === receivedNow.value) {
    counts.value = draft.counts
    base.value = draft.base
  }
  else if (draft) {
    notice.value = 'По заказу приняли на ноутбуке, пока шёл счёт, — прежний счёт устарел, считайте заново.'
    saveDraft()
  }
  else if (task.status === 'uploaded' && task.counts && task.base === receivedNow.value) {
    // Счёт уже на компьютере (с этого или другого телефона) — показать его, чтобы поправить
    const known = new Set(ids)
    counts.value = Object.fromEntries(Object.entries(task.counts).filter(([pid]) => known.has(pid)))
    base.value = task.base
    saveDraft()
  }
  if (task.status === 'uploaded' && !notice.value)
    notice.value = `Счёт уже на компьютере${task.uploadedAt ? ` — отправлен ${when(task.uploadedAt)}` : ''}. Можно поправить и загрузить заново.`
  screen.value = 'task'
  nextTick(() => searchInput.value?.focus())
}

function when(iso: string): string {
  return `в ${new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Almaty', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))}`
}

async function upload() {
  if (!taskId.value || sending.value)
    return
  sending.value = true
  try {
    const res = await tgFetch<{ units: number }>(`/api/tg/receiving/tasks/${taskId.value}/upload`, {
      counts: { ...counts.value },
      base: base.value ?? receivedNow.value,
    })
    sentUnits.value = res.units
    confirmOpen.value = false
    haptic('success')
    screen.value = 'done'
  }
  catch (e) {
    const err = e as { data?: { data?: { reason?: string } } }
    haptic('error')
    if (err?.data?.data?.reason === 'stale') {
      confirmOpen.value = false
      try {
        localStorage.removeItem(draftKey.value)
      }
      catch {}
      await loadTask(taskId.value)
      notice.value = 'По заказу приняли на ноутбуке, пока шёл счёт, — счёт устарел, считайте заново.'
      return
    }
    errorText.value = errorMessage(e)
    confirmOpen.value = false
    screen.value = 'error'
  }
  finally {
    sending.value = false
  }
}

/** Что уйдёт на компьютер с расхождениями: не посчитаны, не хватает, лишнее */
const issues = computed(() => {
  const pending: string[] = []
  const short: string[] = []
  const extra: string[] = []
  for (const line of lines.value) {
    const { state, diff } = tgLineState(line, counts.value)
    if (state === 'pending' && line.waiting > 0)
      pending.push(line.name)
    else if (state === 'short')
      short.push(`${line.name} — не хватает ${diff}`)
    else if (state === 'extra')
      extra.push(`${line.name} — лишнее ${diff}`)
  }
  return { pending, short, extra }
})

function openTask(id: string) {
  router.push({ query: { task: id } })
}

function toList() {
  router.push({ query: {} })
}

function closeApp() {
  const tg = webApp()
  if (tg)
    tg.close()
  else
    toList()
}

// Страницы держатся в памяти (keepalive у NuxtPage), а route у спрятанной — живой:
// ушли со страницы — задание в фоне не грузить
watch(taskId, (id) => {
  if (route.path !== '/tg/receiving' || screen.value === 'outside' || !initData.value)
    return
  if (id)
    loadTask(id)
  else
    loadList()
})

onMounted(async () => {
  await waitForTelegram()
  const tg = webApp()
  initData.value = readInitData()
  if (!initData.value) {
    screen.value = 'outside'
    return
  }
  try {
    tg?.ready()
    tg?.expand()
    if (tg?.isVersionAtLeast?.('7.7'))
      tg.disableVerticalSwipes?.()
    if (tg?.isVersionAtLeast?.('6.1')) {
      tg.setHeaderColor?.('#ffffff')
      tg.setBackgroundColor?.('#ffffff')
    }
  }
  catch {}
  if (taskId.value)
    await loadTask(taskId.value)
  else
    await loadList()
})
</script>

<template>
  <div class="min-h-dvh bg-white text-foreground">
    <div class="mx-auto max-w-xl px-4 pb-40 pt-4">
      <div v-if="screen === 'loading'" class="py-16 text-center text-muted-foreground" data-testid="tg-loading">
        Загружаем…
      </div>

      <div v-else-if="screen === 'outside'" class="space-y-3 py-10 text-center" data-testid="tg-outside">
        <PackageCheck class="mx-auto size-10 text-muted-foreground" />
        <h1 class="text-xl font-semibold">
          Приёмка — в Telegram
        </h1>
        <p class="text-muted-foreground">
          Откройте её кнопкой «Открыть приёмку» в сообщении бота магазина. Бот присылает его, когда на ноутбуке нажимают «Выгрузить на телефон».
        </p>
        <NuxtLink to="/admin/receiving" class="inline-block text-primary underline-offset-4 hover:underline">
          «Приёмка товаров» в админке
        </NuxtLink>
      </div>

      <div v-else-if="screen === 'error'" class="space-y-4 py-10 text-center" data-testid="tg-error">
        <p class="text-base">
          {{ errorText }}
        </p>
        <div class="flex justify-center gap-2">
          <Button variant="outline" @click="taskId ? loadTask(taskId) : loadList()">
            Ещё раз
          </Button>
          <Button v-if="taskId" variant="ghost" @click="toList">
            Все задания
          </Button>
        </div>
      </div>

      <!-- Список заданий -->
      <div v-else-if="screen === 'list'" class="space-y-4" data-testid="tg-list">
        <h1 class="text-2xl font-semibold">
          Приёмка товаров
        </h1>
        <p v-if="!tasks.length" class="text-muted-foreground" data-testid="tg-list-empty">
          Заданий нет. На ноутбуке: «Приёмка товаров» → отметьте поставщика → «Выгрузить на телефон».
        </p>
        <button
          v-for="t in tasks"
          :key="t.id"
          type="button"
          class="flex w-full items-center gap-3 rounded-xl border bg-card p-4 text-left transition-colors active:bg-muted"
          data-testid="tg-task-item"
          :data-task="t.id"
          :data-status="t.status"
          @click="openTask(t.id)"
        >
          <div class="min-w-0 flex-1">
            <div class="font-medium">
              {{ t.supplier }}
            </div>
            <div class="mt-0.5 text-sm text-muted-foreground">
              {{ t.numbers.map(n => `№${n}`).join(', ') }} ·
              <template v-if="t.status === 'uploaded'">
                счёт на компьютере
              </template>
              <template v-else>
                ждём {{ t.waiting }} шт. по {{ t.positions }} {{ plural(t.positions, 'позиции', 'позициям', 'позициям') }}
              </template>
            </div>
          </div>
          <ChevronRight class="size-5 shrink-0 text-muted-foreground" />
        </button>
      </div>

      <!-- Задание закрыто на ноутбуке -->
      <div v-else-if="screen === 'closed'" class="space-y-4 py-10 text-center" data-testid="tg-closed" :data-status="doc?.task.status">
        <p class="text-base">
          {{ doc?.task.status === 'done' ? 'Эта поставка уже оприходована на ноутбуке.' : 'Задание отозвано с ноутбука — считать его больше не нужно.' }}
        </p>
        <Button variant="outline" data-testid="tg-back" @click="toList">
          Все задания
        </Button>
      </div>

      <!-- Счёт отправлен -->
      <div v-else-if="screen === 'done'" class="space-y-4 py-8 text-center" data-testid="tg-done">
        <Check class="mx-auto size-12 rounded-full bg-emerald-100 p-2 text-emerald-700" />
        <h1 class="text-xl font-semibold">
          Счёт на компьютере: {{ sentUnits }} шт.
        </h1>
        <p class="text-muted-foreground">
          На ноутбуке: «Приёмка товаров» → отметьте поставщика → «Загрузить с телефона», сверьте и нажмите «Оприходовать».
        </p>
        <div class="flex flex-col gap-2">
          <Button variant="outline" data-testid="tg-edit" @click="screen = 'task'">
            Изменить счёт
          </Button>
          <Button data-testid="tg-close" @click="closeApp">
            Готово
          </Button>
        </div>
      </div>

      <!-- Счёт задания -->
      <div v-else-if="screen === 'task' && doc" data-testid="tg-task">
        <button type="button" class="-ml-1 mb-2 inline-flex items-center text-sm text-primary" data-testid="tg-back" @click="toList">
          <ChevronLeft class="size-4" /> Все задания
        </button>
        <h1 class="text-xl font-semibold leading-tight">
          {{ doc.supplier?.name ?? 'Поставщик' }}
        </h1>
        <p class="mt-1 text-sm text-muted-foreground">
          {{ subtitle }}
        </p>
        <p v-if="notice" class="mt-3 rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-900" data-testid="tg-notice">
          {{ notice }}
        </p>

        <div class="sticky top-0 z-10 -mx-4 mt-3 bg-white px-4 pb-2 pt-1">
          <div class="relative">
            <Search class="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
            <input
              ref="searchInput"
              v-model="query"
              type="search"
              inputmode="search"
              enterkeyhint="search"
              autocomplete="off"
              placeholder="Артикул, штрихкод или название"
              class="h-12 w-full rounded-xl border bg-background pl-10 pr-10 text-base outline-none focus:border-primary"
              data-testid="tg-search"
              @input="closeLine"
            >
            <button v-if="query" type="button" class="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-muted-foreground" aria-label="Очистить поиск" @click="query = ''">
              <X class="size-5" />
            </button>
          </div>
        </div>

        <p v-if="query && !found.length" class="py-6 text-center text-muted-foreground" data-testid="tg-empty">
          В этой поставке такого товара нет.
        </p>

        <div class="mt-1 space-y-2">
          <div
            v-for="line in pendingFound"
            :key="line.productId"
            class="rounded-xl border bg-card"
            :class="activeId === line.productId ? 'border-primary ring-1 ring-primary' : ''"
            data-testid="tg-line"
            :data-product="line.productId"
            data-state="pending"
          >
            <button type="button" class="flex w-full gap-3 p-3 text-left" @click="activeId === line.productId ? closeLine() : openLine(line)">
              <img v-if="photo(line)" :src="photo(line)!" alt="" class="size-16 shrink-0 rounded-lg bg-muted object-cover" loading="lazy">
              <div v-else class="size-16 shrink-0 rounded-lg bg-muted" />
              <div class="min-w-0 flex-1">
                <div class="line-clamp-2 font-medium leading-snug">
                  {{ line.name }}
                </div>
                <div class="mt-0.5 truncate text-xs text-muted-foreground">
                  <template v-if="line.sku">
                    арт. {{ line.sku }}
                  </template><template v-if="line.sku && line.barcode">
                    ·
                  </template><template v-if="line.barcode">
                    {{ line.barcode }}
                  </template>
                </div>
                <div class="mt-1 text-sm">
                  <span class="font-semibold" data-testid="tg-line-waiting">{{ line.waiting ? `ждём ${line.waiting} шт.` : 'уже принято полностью' }}</span>
                  <span v-if="line.received" class="text-muted-foreground"> · принято раньше {{ line.received }}</span>
                </div>
                <div class="text-xs text-muted-foreground">
                  <template v-if="line.stock !== null">
                    на сайте {{ line.stock }} шт.
                  </template><template v-if="line.price">
                    · {{ formatPrice(line.price) }} ₸
                  </template>
                </div>
              </div>
            </button>
            <div v-if="activeId === line.productId" class="space-y-2 border-t px-3 pb-3 pt-3" data-testid="tg-line-active">
              <div class="flex items-center gap-2">
                <input
                  v-model="qtyText"
                  type="text"
                  inputmode="numeric"
                  pattern="[0-9]*"
                  enterkeyhint="done"
                  autocomplete="off"
                  placeholder="Пришло, шт."
                  class="h-12 min-w-0 flex-1 rounded-xl border bg-background px-3 text-lg tabular-nums outline-none focus:border-primary"
                  :aria-label="`Сколько пришло: ${line.name}`"
                  data-testid="tg-qty"
                  @keydown.enter.prevent="accept(line.productId)"
                >
                <button
                  v-if="line.waiting"
                  type="button"
                  class="h-12 shrink-0 rounded-xl border px-3 text-sm"
                  data-testid="tg-fill"
                  @click="qtyText = String(line.waiting)"
                >
                  {{ line.waiting }} — как ждём
                </button>
              </div>
              <p v-if="qtyError" class="text-sm text-destructive" data-testid="tg-qty-error">
                {{ qtyError }}
              </p>
              <div
                class="relative h-12 touch-pan-y select-none overflow-hidden rounded-xl bg-emerald-50"
                data-testid="tg-swipe"
                @pointerdown="swipeDown($event, line.productId)"
                @pointermove="swipeMove"
                @pointerup="swipeUp"
                @pointercancel="swipeCancel"
              >
                <div class="absolute inset-y-0 left-0 bg-emerald-500/25" :style="{ width: `${drag.on && drag.id === line.productId ? drag.dx + 48 : 48}px` }" />
                <div
                  class="absolute inset-y-1 left-1 flex w-10 items-center justify-center rounded-lg bg-emerald-600 text-white shadow"
                  :class="drag.on ? '' : 'transition-transform duration-200'"
                  :style="{ transform: `translateX(${drag.on && drag.id === line.productId ? drag.dx : 0}px)` }"
                >
                  <ChevronsRight class="size-5" />
                </div>
                <div class="flex h-full items-center justify-center pl-10 text-sm font-medium text-emerald-800">
                  Смахните вправо — принято
                </div>
              </div>
            </div>
          </div>
        </div>

        <div v-if="acceptedFound.length" class="mt-6" data-testid="tg-accepted">
          <h2 class="mb-2 text-sm font-medium uppercase tracking-wide text-muted-foreground">
            Принято · {{ summary.accepted }}
          </h2>
          <div class="space-y-2">
            <div
              v-for="line in acceptedFound"
              :key="line.productId"
              class="rounded-xl border bg-emerald-50/60"
              data-testid="tg-line"
              :data-product="line.productId"
              :data-state="tgLineState(line, counts).state"
            >
              <button type="button" class="flex w-full items-center gap-3 p-3 text-left" @click="activeId === line.productId ? closeLine() : openLine(line)">
                <img v-if="photo(line)" :src="photo(line)!" alt="" class="size-10 shrink-0 rounded-md bg-muted object-cover" loading="lazy">
                <div v-else class="size-10 shrink-0 rounded-md bg-muted" />
                <div class="min-w-0 flex-1">
                  <div class="truncate text-sm font-medium">
                    {{ line.name }}
                  </div>
                  <div class="text-xs" :class="STATE_CLASS[tgLineState(line, counts).state]" data-testid="tg-line-result">
                    {{ counts[line.productId] }} шт. · {{ STATE_TEXT[tgLineState(line, counts).state]!(tgLineState(line, counts).diff) }}
                  </div>
                </div>
                <Check class="size-5 shrink-0 text-emerald-700" />
              </button>
              <div v-if="activeId === line.productId" class="space-y-2 border-t px-3 pb-3 pt-3" data-testid="tg-line-active">
                <div class="flex items-center gap-2">
                  <input
                    v-model="qtyText"
                    type="text"
                    inputmode="numeric"
                    pattern="[0-9]*"
                    enterkeyhint="done"
                    autocomplete="off"
                    class="h-12 min-w-0 flex-1 rounded-xl border bg-background px-3 text-lg tabular-nums outline-none focus:border-primary"
                    :aria-label="`Сколько пришло: ${line.name}`"
                    data-testid="tg-qty"
                    @keydown.enter.prevent="accept(line.productId)"
                  >
                  <Button class="h-12" data-testid="tg-save" @click="accept(line.productId)">
                    Сохранить
                  </Button>
                </div>
                <p v-if="qtyError" class="text-sm text-destructive" data-testid="tg-qty-error">
                  {{ qtyError }}
                </p>
                <button type="button" class="text-sm text-muted-foreground underline-offset-4 hover:underline" data-testid="tg-line-undo" @click="unaccept(line.productId)">
                  Вернуть в непосчитанные
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Итог и «Приёмка завершена» -->
    <div v-if="screen === 'task' && doc" class="fixed inset-x-0 bottom-0 z-20 border-t bg-white/95 px-4 pb-[max(env(safe-area-inset-bottom),12px)] pt-3 backdrop-blur" data-testid="tg-bar">
      <!-- Итог над кнопкой, а не рядом: на 390 кнопка сжимала его до «осталось 2 позиции · не х…» -->
      <div class="mx-auto max-w-xl space-y-2">
        <div class="flex flex-wrap items-baseline justify-between gap-x-3 text-sm" data-testid="tg-summary">
          <span class="font-medium">Принято {{ summary.accepted }} из {{ summary.lines }} · {{ summary.units }} шт.</span>
          <span class="text-xs text-muted-foreground" data-testid="tg-summary-note">{{ summaryNote }}</span>
        </div>
        <Button class="h-12 w-full" :disabled="!summary.accepted" data-testid="tg-finish" @click="confirmOpen = true">
          <Upload class="mr-1.5 size-4" /> Приёмка завершена
        </Button>
      </div>
    </div>

    <!-- Подтверждение: что уйдёт на компьютер -->
    <div v-if="confirmOpen && screen === 'task'" class="fixed inset-0 z-30 flex items-end bg-black/40" data-testid="tg-confirm" @click.self="confirmOpen = false">
      <div class="w-full rounded-t-2xl bg-white px-4 pb-[max(env(safe-area-inset-bottom),16px)] pt-5">
        <div class="mx-auto max-w-xl space-y-3">
          <h2 class="text-lg font-semibold">
            Загрузить в компьютер {{ summary.units }} шт.?
          </h2>
          <p class="text-sm text-muted-foreground">
            Остаток на сайте не меняется: на ноутбуке — «Загрузить с телефона», сверка и «Оприходовать».
          </p>
          <ul class="max-h-60 space-y-1 overflow-y-auto text-sm" data-testid="tg-confirm-issues">
            <li v-if="issues.pending.length" class="text-amber-800">
              Не посчитаны — уйдут как «не пришло»: {{ issues.pending.slice(0, 5).join(', ') }}<template v-if="issues.pending.length > 5">
                и ещё {{ issues.pending.length - 5 }}
              </template>
            </li>
            <li v-for="text in issues.short" :key="text" class="text-amber-800">
              {{ text }}
            </li>
            <li v-for="text in issues.extra" :key="text" class="text-sky-800">
              {{ text }}
            </li>
            <li v-if="!issues.pending.length && !issues.short.length && !issues.extra.length" class="text-emerald-700">
              Всё сходится с заказом.
            </li>
          </ul>
          <Button class="h-12 w-full" :disabled="sending" data-testid="tg-upload" @click="upload">
            Загрузить в компьютер
          </Button>
          <Button variant="outline" class="h-12 w-full" @click="confirmOpen = false">
            Вернуться к счёту
          </Button>
        </div>
      </div>
    </div>
  </div>
</template>
