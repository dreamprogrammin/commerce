<script setup lang="ts">
import type { ScDays, SearchConsolePanel } from '@/utils/searchConsole'
import { ExternalLink, FileKey, RefreshCw } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { SC_DAYS, SC_KIND_LABEL, scClicks, scImpressions, scPlace } from '@/utils/searchConsole'

/*
 * «Сайт в Google» на «Умном закупе» (2 декабря 2026). Владелец: «в серч
 * консоли если клики по страницам можно примерно по ним делать ориентир а
 * также прокачивать сео». Два списка: что из наших товаров видят в Google
 * (ориентир для закупа — рядом остаток) и страницы у порога первой страницы
 * выдачи (что прокачивать). Ключ сервисного аккаунта задаёт владелец здесь;
 * он лежит в Vault и наружу не уходит.
 */
const CARD = 'rounded-[20px] bg-background shadow-sm'
const CHIP = 'inline-flex items-center whitespace-nowrap rounded-full px-2 py-[3px] text-xs font-semibold'

const days = ref<ScDays>(28)
const { data, pending, error, refresh } = useAsyncData(
  'admin-search-console',
  () => adminFetch<SearchConsolePanel>(`/api/admin/search-console?days=${days.value}`),
  { server: false, watch: [days] },
)

const ok = computed(() => data.value?.state === 'ok' ? data.value : null)
const keyEmail = computed(() => data.value && 'email' in data.value ? data.value.email : null)
const errorText = (e: any, fallback: string) => e?.data?.message || e?.statusMessage || fallback

const dayMonth = (day: string) => new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`))
const WINDOW: Record<ScDays, string> = { 28: '4 недели', 90: '3 месяца' }

const summary = computed(() => {
  const r = ok.value
  if (!r)
    return 'Search Console: что из наших товаров видят в выдаче и какие страницы ближе всего к кликам'
  return `${dayMonth(r.period.start)} — ${dayMonth(r.period.end)}: ${scClicks(r.totals.clicks)}, ${scImpressions(r.totals.impressions)}`
})
const prevLine = computed(() => {
  const r = ok.value
  return r ? `${WINDOW[r.days]} до этого — ${scClicks(r.prev.clicks)}, ${scImpressions(r.prev.impressions)}` : ''
})

function stockChip(p: { stock: number, low: boolean }) {
  if (p.stock <= 0)
    return { text: 'нет на складе', cls: 'bg-red-50 text-red-700' }
  if (p.low)
    return { text: 'у порога', cls: 'bg-amber-50 text-amber-800' }
  return null
}

// ---------- ключ ----------

const fileInput = ref<HTMLInputElement | null>(null)
const saving = ref(false)
const changing = ref(false)
const confirmDelete = ref(false)
const showForm = computed(() => data.value?.state === 'no-key' || changing.value)

async function onFile(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || saving.value)
    return
  saving.value = true
  try {
    const text = file.size > 20_000 ? '' : await file.text()
    const r = await adminFetch<{ email: string, access: boolean, message: string | null }>('/api/admin/search-console/key', { method: 'POST', body: { file: text } })
    changing.value = false
    if (r.access)
      toast.success('Ключ принят', { description: `Search Console на ${r.email}` })
    else
      toast.warning('Ключ принят, но Google пока не пускает к сайту', { description: 'Что сделать — в карточке «Сайт в Google»' })
    await refresh()
  }
  catch (err) {
    toast.error(errorText(err, 'Ключ не сохранён'))
  }
  finally {
    saving.value = false
  }
}

async function removeKey() {
  if (!confirmDelete.value) {
    confirmDelete.value = true
    return
  }
  confirmDelete.value = false
  try {
    await adminFetch('/api/admin/search-console/key', { method: 'DELETE' })
    changing.value = false
    await refresh()
  }
  catch (err) {
    toast.error(errorText(err, 'Не удалось убрать ключ'))
  }
}
</script>

<template>
  <section class="flex min-w-0 flex-col gap-4 p-5" :class="CARD" data-testid="sc-card">
    <div class="flex flex-wrap items-center gap-2">
      <div class="flex min-w-0 flex-[1_1_240px] flex-col gap-1">
        <h2 class="text-base font-semibold">
          Сайт в Google
        </h2>
        <span class="text-[13px] text-muted-foreground" data-testid="sc-summary">{{ summary }}</span>
        <span v-if="ok" class="text-xs text-muted-foreground" data-testid="sc-prev">{{ prevLine }}</span>
      </div>
      <div v-if="ok" class="flex rounded-full bg-muted p-0.5 text-[13px]" role="group" aria-label="Окно" data-testid="sc-days">
        <button
          v-for="d in SC_DAYS"
          :key="d"
          type="button"
          class="rounded-full px-3 py-1 font-medium transition-colors"
          :class="days === d ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'"
          :aria-pressed="days === d"
          :disabled="pending"
          @click="days = d"
        >
          {{ WINDOW[d] }}
        </button>
      </div>
    </div>

    <Skeleton v-if="pending && !data" class="h-40 w-full rounded-xl" />
    <p v-else-if="error" class="text-sm text-destructive" data-testid="sc-load-error">
      Не удалось загрузить: {{ errorText(error, error.message) }}
    </p>
    <template v-else-if="data">
      <p v-if="data.state === 'not-installed'" class="rounded-md bg-amber-50 p-3 text-sm text-amber-900" data-testid="sc-not-installed">
        Появится после миграции 20261202120000 (CI «Миграции Supabase», APPLY).
      </p>

      <!-- Нет доступа: ключ есть, Google не пускает -->
      <div v-else-if="data.state === 'no-access' && !changing" class="space-y-2 rounded-md bg-amber-50 p-3 text-sm text-amber-900" data-testid="sc-no-access">
        <p class="font-medium" data-testid="sc-no-access-message">
          {{ data.message }}
        </p>
        <p v-if="data.message.includes('нет доступа')" class="text-[13px]">
          В Search Console: Настройки → Пользователи и разрешения → Добавить пользователя →
          <span class="break-all font-mono text-xs" data-testid="sc-email">{{ data.email }}</span>, разрешение «Ограниченный». Потом нажмите «Проверить снова».
        </p>
        <div class="flex flex-wrap gap-2 pt-1">
          <Button size="sm" variant="outline" :disabled="pending" data-testid="sc-recheck" @click="refresh()">
            <RefreshCw class="size-3.5" :class="{ 'animate-spin': pending }" />
            Проверить снова
          </Button>
        </div>
      </div>

      <!-- Ключ -->
      <div v-if="showForm" class="space-y-2 text-sm" data-testid="sc-key-form">
        <p>Чтобы сайт видел Search Console, нужен ключ сервисного аккаунта Google. Создаёте его вы, сайту он даёт только чтение:</p>
        <ol class="list-decimal space-y-1 pl-5 text-[13px] text-muted-foreground">
          <li>
            <a href="https://console.cloud.google.com/iam-admin/serviceaccounts" target="_blank" rel="noopener" class="text-primary underline">Google Cloud → IAM &amp; Admin → Service Accounts</a>: выберите аккаунт или создайте новый (роли не нужны).
          </li>
          <li>Вкладка Keys → Add key → Create new key → JSON — скачается файл.</li>
          <li>Выберите этот файл здесь. Сайт проверит ключ у Google и сохранит в зашифрованное хранилище.</li>
          <li>В Search Console: Настройки → Пользователи и разрешения → Добавить пользователя → адрес аккаунта из файла, разрешение «Ограниченный».</li>
        </ol>
        <input ref="fileInput" type="file" accept=".json,application/json" class="sr-only" data-testid="sc-key-file" @change="onFile">
        <div class="flex flex-wrap gap-2">
          <Button size="sm" :disabled="saving" data-testid="sc-key-pick" @click="fileInput?.click()">
            <FileKey class="size-4" />
            {{ saving ? 'Проверяю…' : 'Выбрать файл ключа' }}
          </Button>
          <Button v-if="changing" size="sm" variant="ghost" @click="changing = false">
            Отмена
          </Button>
        </div>
      </div>

      <div v-else-if="data.state === 'error'" class="space-y-2 text-sm" data-testid="sc-error">
        <p class="text-destructive">
          {{ data.message }}
        </p>
        <Button size="sm" variant="outline" :disabled="pending" @click="refresh()">
          <RefreshCw class="size-3.5" :class="{ 'animate-spin': pending }" />
          Повторить
        </Button>
      </div>

      <!-- Данные -->
      <template v-else-if="ok">
        <div class="flex flex-col gap-2" data-testid="sc-products">
          <div class="flex flex-col gap-0.5">
            <h3 class="text-sm font-semibold">
              Что из наших товаров видят в Google
            </h3>
            <p class="text-xs text-muted-foreground text-pretty">
              Показы — сколько раз товар был в выдаче, клики — сколько перешли. Ориентир для закупа: товар ищут, а на складе мало. Новых товаров поставщиков здесь нет — у них ещё нет страницы.
            </p>
          </div>
          <p v-if="!ok.products.length" class="text-sm text-muted-foreground" data-testid="sc-products-empty">
            За {{ WINDOW[ok.days] }} товары в выдаче не появлялись.
          </p>
          <ul v-else class="flex flex-col divide-y">
            <li
              v-for="p in ok.products"
              :key="p.id"
              class="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-0.5 py-2 sm:grid-cols-[minmax(0,1fr)_104px_76px_auto]"
              data-testid="sc-product"
            >
              <NuxtLink :to="`/admin/products/${p.id}`" class="min-w-0 truncate text-sm font-medium hover:text-primary" :title="p.name" data-testid="sc-product-name">
                {{ p.name }}
              </NuxtLink>
              <span class="col-start-1 text-xs text-muted-foreground tabular-nums sm:col-start-auto sm:text-right sm:text-sm sm:text-foreground" data-testid="sc-product-impressions">
                {{ scImpressions(p.impressions) }}<span class="sm:hidden"> · {{ scClicks(p.clicks) }}</span>
              </span>
              <span class="hidden text-right text-sm tabular-nums sm:block" data-testid="sc-product-clicks">{{ scClicks(p.clicks) }}</span>
              <span class="col-start-2 row-span-2 row-start-1 flex flex-col items-end gap-1 sm:col-start-auto sm:row-span-1 sm:row-start-auto sm:flex-row sm:items-baseline sm:gap-2">
                <span class="whitespace-nowrap text-xs text-muted-foreground tabular-nums" data-testid="sc-product-stock">{{ p.stock > 0 ? `${p.stock} шт.` : '0 шт.' }}</span>
                <span v-if="stockChip(p)" :class="[CHIP, stockChip(p)!.cls]" data-testid="sc-product-chip">{{ stockChip(p)!.text }}</span>
              </span>
            </li>
          </ul>
        </div>

        <div class="flex flex-col gap-2 border-t pt-4" data-testid="sc-pages">
          <div class="flex flex-col gap-0.5">
            <h3 class="text-sm font-semibold">
              Ближе всего к кликам
            </h3>
            <p class="text-xs text-muted-foreground text-pretty">
              Страницы с 4-го по 20-е место: Google их уже показывает, но клики забирают первые три места. Подъём здесь даёт больше всего.
            </p>
          </div>
          <p v-if="!ok.pages.length" class="text-sm text-muted-foreground" data-testid="sc-pages-empty">
            Таких страниц за {{ WINDOW[ok.days] }} нет.
          </p>
          <ul v-else class="flex flex-col divide-y">
            <li v-for="pg in ok.pages" :key="pg.path" class="flex flex-col gap-0.5 py-2" data-testid="sc-page">
              <div class="flex min-w-0 items-baseline gap-2">
                <a :href="`https://uhti.kz${pg.path === '/' ? '' : pg.path}`" target="_blank" rel="noopener" class="min-w-0 truncate text-sm font-medium hover:text-primary" :title="pg.path" data-testid="sc-page-title">
                  {{ pg.title }}
                </a>
                <span class="shrink-0 text-xs text-muted-foreground" data-testid="sc-page-kind">{{ SC_KIND_LABEL[pg.kind] }}</span>
                <NuxtLink v-if="pg.admin" :to="pg.admin" class="ml-auto shrink-0 text-xs text-primary hover:underline" data-testid="sc-page-admin">
                  Править
                </NuxtLink>
              </div>
              <span class="text-xs text-muted-foreground tabular-nums" data-testid="sc-page-meta">
                {{ scPlace(pg.position!) }} · {{ scImpressions(pg.impressions) }} · {{ scClicks(pg.clicks) }}
              </span>
            </li>
          </ul>
        </div>
      </template>

      <!-- Чей ключ -->
      <div v-if="keyEmail && !showForm" class="flex flex-wrap items-center gap-x-3 gap-y-1 border-t pt-3 text-xs text-muted-foreground" data-testid="sc-key">
        <span class="min-w-0 break-all">Ключ: {{ keyEmail }}</span>
        <a href="https://search.google.com/search-console?resource_id=sc-domain%3Auhti.kz" target="_blank" rel="noopener" class="flex items-center gap-1 hover:text-foreground">
          Search Console <ExternalLink class="size-3" />
        </a>
        <button type="button" class="hover:text-foreground" data-testid="sc-key-change" @click="changing = true">
          Другой ключ
        </button>
        <button type="button" :class="confirmDelete ? 'font-medium text-red-700' : 'hover:text-foreground'" data-testid="sc-key-remove" @click="removeKey">
          {{ confirmDelete ? 'Точно убрать?' : 'Убрать ключ' }}
        </button>
      </div>
    </template>
  </section>
</template>
