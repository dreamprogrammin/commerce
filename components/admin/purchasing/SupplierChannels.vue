<script setup lang="ts">
import type { OfferNarrowSummary } from '@/utils/offerQueries'
import type { OfferChannel, OfferReading } from '@/utils/supplierOfferList'
import { Lock, RefreshCw, ScanText, Search, Send } from 'lucide-vue-next'
import { DEMAND_REFRESH_COST, formatUsd } from '@/utils/marketDemand'
import { plural } from '@/utils/restockOrder'
import { collectedText, modelLabel, POSTS_DAYS } from '@/utils/supplierOfferList'

/*
 * Блок «Каналы поставщиков» на «Товарах поставщиков» — по макету
 * «SupplierChannels.dc.html» (Claude Design, 1.12.2026): у канала столбики
 * постов за 14 дней и кнопка сбора, ниже — карточки «Артикул и цена с фото»
 * и «Спрос в Google». Сами действия — на странице: блок только показывает и
 * зовёт их.
 *
 * Отступления от макета — ради правдивых цифр (владелец 30.11.2026):
 * - сбор канала идёт запросами по 30 постов, и сколько их всего, заранее не
 *   известно — вместо «Читаю фото… 3 / 12» полоса без конца и «новых: N»;
 * - у спроса кроме «Точный · Примерный · Ждут» — «Без цифр»: проверено, а
 *   Google цифр не дал. Без неё «Ждут» не дошло бы до нуля никогда;
 * - «На связи» — только у собранных каналов без ошибок, а не всегда.
 */
const props = defineProps<{
  channels: OfferChannel[]
  /** Аккаунт Telegram подключён — закрытые каналы читаются */
  account: boolean
  /** null — нет миграции чтения ИИ */
  reading: OfferReading | null
  /** null — нет миграции точного спроса */
  narrow: OfferNarrowSummary | null
  /** Какой канал собирается и сколько в нём уже новых */
  collecting: { id: string, added: number } | null
  /** Новых за сборы в этой вкладке — по каналам */
  fresh: Record<string, number>
  channelErrors: Record<string, string>
  /** Прочитано за «Прочитать»; null — не читаем */
  rereading: number | null
  /** Подобрано (разобрано) за проход; null — не подбираем */
  querying: number | null
  queryStep: 'queries' | 'guess'
  /** «Узнать спрос» ждёт ответа DataForSEO в этой вкладке */
  checking: boolean
}>()

const emit = defineEmits<{
  collect: [channelId: string]
  reread: []
  queries: []
  demand: []
}>()

const count = (n: number, one: string, few: string, many: string) => `${n} ${plural(n, one, few, many)}`
const num = (n: number) => n.toLocaleString('ru-RU')

const closedWithoutAccount = computed(() => !props.account && props.channels.some(c => c.closed))
/** Чем-то занят: второй сбор или чтение не начинаем */
const locked = computed(() => !!props.collecting || props.rereading !== null)
const live = computed(() => {
  if (props.collecting)
    return 'busy'
  const ok = props.channels.length > 0
    && !closedWithoutAccount.value
    && !Object.keys(props.channelErrors).length
    && props.channels.every(c => c.collectedAt)
  return ok ? 'ok' : null
})

/** Столбики: высота по самому людному дню, не ниже 3 px; сегодняшний — ярче */
function bars(posts: number[]) {
  const max = Math.max(1, ...posts)
  return posts.map((v, i) => ({ height: Math.max(3, Math.round(v / max * 28)), today: i === posts.length - 1 }))
}
const postsTotal = (posts: number[]) => posts.reduce((a, b) => a + b, 0)

// --- Артикул и цена с фото ---
const ocr = computed(() => {
  const r = props.reading
  if (!r)
    return null
  const done = Math.max(0, r.total - r.unread)
  return { done, total: r.total, pct: r.total ? done / r.total * 100 : 0 }
})
/** Сбор или «Прочитать» идут — ИИ читает новые фото */
const ocrBusy = computed(() => locked.value)

// --- Спрос в Google ---
const cover = computed(() => {
  const c = props.narrow?.coverage
  if (!c)
    return null
  const all = c.exact + c.approx + c.none + c.waiting
  const pct = (n: number) => all ? n / all * 100 : 0
  return { ...c, exactPct: pct(c.exact), approxPct: pct(c.approx), nonePct: pct(c.none) }
})
/** ИИ ещё не подобрал запросы или не разобрал товары */
const aiDue = computed(() => !!props.narrow && (!!props.narrow.withoutQueries || !!props.narrow.withoutGuess))
const asking = computed(() => props.checking || !!props.narrow?.pending)
const demandBusy = computed(() => props.querying !== null || asking.value)
</script>

<template>
  <!-- Вёрстка по макету «SupplierChannels.dc.html» (Claude Design, 1.12.2026) -->
  <section class="flex min-w-0 flex-[2_1_460px] flex-col gap-1.5 rounded-[20px] bg-background p-5 shadow-sm" data-testid="offers-channels">
    <div class="mb-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
      <h2 class="text-base font-semibold">
        Каналы поставщиков
      </h2>
      <span
        v-if="live"
        class="inline-flex items-center gap-1.5 rounded-full px-[9px] py-[3px] text-xs font-semibold transition-colors"
        :class="live === 'busy' ? 'bg-primary/10 text-primary' : 'bg-green-100 text-green-700'"
        :data-state="live"
        data-testid="offers-live"
      >
        <span class="size-1.5 rounded-full" :class="live === 'busy' ? 'uh-ping bg-primary' : 'bg-green-600'" />
        {{ live === 'busy' ? 'Собираю…' : 'На связи' }}
      </span>
      <span v-if="channels.length" class="ml-auto text-xs text-muted-foreground">постов за {{ POSTS_DAYS }} дней</span>
    </div>

    <div v-if="!channels.length" class="space-y-3">
      <p class="text-sm text-muted-foreground">
        Каналов нет — их добавляют поставщикам: «⋯» → «Редактировать» → «Каналы в Telegram».
      </p>
      <Button variant="outline" size="sm" as-child>
        <NuxtLink to="/admin/suppliers">
          Поставщики
        </NuxtLink>
      </Button>
    </div>
    <ul v-else>
      <li
        v-for="c in channels"
        :key="c.id"
        class="relative -mx-2.5 flex flex-wrap items-center gap-3 rounded-[14px] p-2.5 transition-colors hover:bg-gray-50"
        :data-channel="c.id"
        data-testid="offers-channel"
      >
        <span v-if="collecting?.id === c.id" class="pointer-events-none absolute inset-0 overflow-hidden rounded-[14px]" aria-hidden="true">
          <span class="uh-sweep absolute inset-0" />
        </span>
        <span class="flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-primary/10 text-primary">
          <Lock v-if="c.closed" class="size-[18px]" aria-label="Закрытый канал" />
          <Send v-else class="size-[18px]" />
        </span>
        <div class="flex min-w-0 flex-[1_1_180px] flex-col gap-[3px]">
          <div class="flex min-w-0 items-center gap-2">
            <span class="truncate text-sm font-semibold" :title="c.title">{{ c.title }}</span>
            <span
              v-if="fresh[c.id]"
              :key="fresh[c.id]"
              class="uh-pop shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-bold text-primary"
              data-testid="offers-channel-fresh"
            >+{{ num(fresh[c.id]!) }} {{ plural(fresh[c.id]!, 'новый', 'новых', 'новых') }}</span>
          </div>
          <span v-if="c.supplierName || c.closed" class="text-xs text-muted-foreground">{{ [c.supplierName, c.closed ? 'закрытый канал' : ''].filter(Boolean).join(' · ') }}</span>
        </div>
        <div
          v-if="c.posts.length"
          class="flex h-7 items-end gap-0.5"
          role="img"
          :aria-label="`${count(postsTotal(c.posts), 'пост', 'поста', 'постов')} за ${POSTS_DAYS} дней`"
          :title="`${count(postsTotal(c.posts), 'пост', 'поста', 'постов')} за ${POSTS_DAYS} дней`"
          :data-total="postsTotal(c.posts)"
          data-testid="offers-channel-posts"
        >
          <span
            v-for="(b, i) in bars(c.posts)"
            :key="i"
            class="block w-1 rounded-[2px] transition-[height] duration-400"
            :class="[b.today ? 'bg-primary' : 'bg-primary/[0.28]', { 'uh-beat': collecting?.id === c.id }]"
            :style="{ height: `${b.height}px`, animationDelay: `${i * 0.05}s` }"
          />
        </div>
        <div class="flex flex-[0_0_150px] flex-col items-end gap-[5px] text-right">
          <template v-if="collecting?.id === c.id">
            <span class="uh-in text-xs font-semibold tabular-nums text-primary">Собираю… новых: {{ num(collecting.added) }}</span>
            <span class="block h-1 w-full overflow-hidden rounded-full bg-primary/15" aria-hidden="true">
              <span class="uh-slide block h-full w-2/5 rounded-full bg-primary" />
            </span>
          </template>
          <span v-else-if="channelErrors[c.id]" class="text-xs text-destructive" data-testid="offers-channel-error">
            {{ channelErrors[c.id] }}
          </span>
          <span v-else class="uh-in text-xs text-muted-foreground">{{ collectedText(c.collectedAt) }}</span>
        </div>
        <button
          type="button"
          class="flex size-8 shrink-0 items-center justify-center rounded-[10px] border border-border bg-background text-foreground transition-colors enabled:hover:bg-primary/[0.08] enabled:hover:text-primary disabled:cursor-default"
          :class="{ 'opacity-50': locked && collecting?.id !== c.id }"
          :disabled="locked"
          title="Собрать с этого канала"
          :aria-label="`Собрать с канала «${c.title}»`"
          data-testid="offers-channel-collect"
          @click="emit('collect', c.id)"
        >
          <RefreshCw class="size-[15px]" :class="{ 'animate-spin': collecting?.id === c.id }" />
        </button>
      </li>
    </ul>

    <div v-if="closedWithoutAccount" class="mt-1 flex flex-col gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between" data-testid="offers-no-account">
      <p>Закрытые каналы читаются через аккаунт Telegram — подключите его.</p>
      <Button variant="outline" size="sm" class="shrink-0" as-child>
        <NuxtLink to="/admin/telegram">
          Аккаунт Telegram
        </NuxtLink>
      </Button>
    </div>

    <div v-if="channels.length" class="mt-2 grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-2.5">
      <!-- Артикул и цена с фото: чтение ИИ -->
      <div class="flex min-w-0 flex-col gap-2.5 rounded-[14px] bg-gray-50 p-3.5" data-testid="offers-reading">
        <div class="flex items-center gap-2">
          <ScanText class="size-4 shrink-0 text-primary" />
          <span class="text-[13px] font-semibold">Артикул и цена с фото</span>
          <span v-if="reading" class="ml-auto truncate text-xs text-muted-foreground" data-testid="offers-reading-model">{{ modelLabel(reading.model) }}</span>
        </div>
        <p v-if="!reading || !ocr" class="text-xs text-muted-foreground">
          Прочтёт ИИ — после миграции базы 20261105120000_supplier_offers_read.
        </p>
        <template v-else>
          <div class="flex items-baseline gap-1.5" data-testid="offers-ocr-count">
            <span class="text-[22px] font-bold leading-none tracking-[-0.02em] tabular-nums">{{ num(ocr.done) }}</span>
            <span class="text-[13px] text-muted-foreground">из {{ num(ocr.total) }} распознано</span>
          </div>
          <span
            class="block h-1.5 overflow-hidden rounded-full bg-primary/15"
            role="progressbar"
            :aria-valuenow="ocr.done"
            aria-valuemin="0"
            :aria-valuemax="ocr.total"
            :aria-label="`Распознано ${ocr.done} из ${ocr.total}`"
          >
            <span class="block h-full rounded-full transition-[width] duration-300" :class="ocrBusy ? 'uh-shimmer' : 'bg-primary'" :style="{ width: `${ocr.pct}%` }" />
          </span>
          <div v-if="!reading.key" class="flex flex-col gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
            <p>Читает ИИ — задайте ключ для {{ modelLabel(reading.model) }} на странице «Модели ИИ».</p>
            <Button variant="outline" size="sm" class="self-start" as-child>
              <NuxtLink to="/admin/ai">
                Модели ИИ
              </NuxtLink>
            </Button>
          </div>
          <div v-else class="flex min-h-8 items-center gap-2">
            <span v-if="reading.unread && reading.failed === reading.unread" class="min-w-0 flex-1 text-xs text-muted-foreground" data-testid="offers-unread">
              Не прочлось: {{ num(reading.unread) }} — причина на карточке.
            </span>
            <span v-else-if="reading.unread" class="min-w-0 flex-1 text-xs text-muted-foreground" data-testid="offers-unread">
              Не прочитано: {{ num(reading.unread) }}<template v-if="reading.failed">, из них не прочлось — {{ num(reading.failed) }}</template>.
            </span>
            <span v-else class="min-w-0 flex-1 text-xs text-muted-foreground" data-testid="offers-read-all">
              {{ ocr.total ? 'Всё распознано' : 'Новых постов с фото нет' }}
            </span>
            <Button
              v-if="reading.unread"
              variant="outline"
              size="sm"
              class="shrink-0 bg-background"
              :disabled="locked"
              data-testid="offers-reread"
              @click="emit('reread')"
            >
              {{ rereading !== null ? `Читаю… ${rereading}` : 'Прочитать' }}
            </Button>
          </div>
        </template>
      </div>

      <!-- Спрос в Google: запросы покупателей к товарам и ответ DataForSEO -->
      <div v-if="narrow" class="flex min-w-0 flex-col gap-2.5 rounded-[14px] bg-gray-50 p-3.5" data-testid="offers-narrow">
        <div class="flex items-center gap-2">
          <Search class="size-4 shrink-0 text-primary" />
          <span class="text-[13px] font-semibold">Спрос в Google</span>
          <span class="ml-auto text-xs text-muted-foreground">DataForSEO</span>
        </div>
        <template v-if="cover">
          <div class="flex h-2 gap-0.5 overflow-hidden rounded-full bg-neutral-200" aria-hidden="true">
            <span v-if="cover.exact" class="block h-full transition-[width] duration-150" :class="asking ? 'uh-shimmer' : 'bg-primary'" :style="{ width: `${cover.exactPct}%` }" />
            <span v-if="cover.approx" class="block h-full bg-blue-300 transition-[width] duration-150" :style="{ width: `${cover.approxPct}%` }" />
            <span v-if="cover.none" class="block h-full bg-neutral-400 transition-[width] duration-150" :style="{ width: `${cover.nonePct}%` }" />
          </div>
          <!-- Четыре доли — сеткой 2×2: в строку на карточке не влезают, а одна на второй строке висит -->
          <div class="grid grid-cols-2 gap-x-3.5 gap-y-1 text-xs text-muted-foreground">
            <span class="inline-flex items-center gap-1.5" title="Цифра есть у фразы с названием товара" data-cover="exact" data-testid="offers-cover-exact">
              <span class="size-2 shrink-0 rounded-[3px] bg-primary" />Точный · {{ num(cover.exact) }}
            </span>
            <span
              v-if="narrow.withoutGuess != null"
              class="inline-flex items-center gap-1.5"
              title="По названию не ищут — примерный: ИИ разобрал, что это за вещь и как такое ищут"
              data-cover="approx"
              data-testid="offers-guess-about"
            >
              <span class="size-2 shrink-0 rounded-[3px] bg-blue-300" />Примерный · {{ num(cover.approx) }}
            </span>
            <span class="inline-flex items-center gap-1.5" title="Проверено — Google цифр не дал: ищут слишком редко" data-cover="none" data-testid="offers-cover-none">
              <span class="size-2 shrink-0 rounded-[3px] bg-neutral-400" />Без цифр · {{ num(cover.none) }}
            </span>
            <span class="inline-flex items-center gap-1.5" title="Запросы ещё не подобраны или не проверены" data-cover="waiting" data-testid="offers-cover-waiting">
              <span class="size-2 shrink-0 rounded-[3px] bg-neutral-200" />Ждут · {{ num(cover.waiting) }}
            </span>
          </div>
        </template>
        <!-- Пробелы между соседними фразами Vue выкидывает при сборке — отступ стилем -->
        <p v-if="!demandBusy && (narrow.withoutQueries || narrow.withoutGuess || narrow.unchecked || narrow.last?.status === 'failed')" class="text-xs text-muted-foreground">
          <span class="[&>span+span]:ml-1">
            <span v-if="narrow.withoutQueries" data-testid="offers-narrow-state">Ждут подбора запросов: {{ count(narrow.withoutQueries, 'товар', 'товара', 'товаров') }}.</span>
            <span v-if="narrow.withoutGuess" data-testid="offers-guess-state">Не разобрано ИИ: {{ count(narrow.withoutGuess, 'товар', 'товара', 'товаров') }}.</span>
            <span v-if="narrow.unchecked" data-testid="offers-narrow-unchecked">Не проверено: {{ count(narrow.unchecked, 'запрос', 'запроса', 'запросов') }}.</span>
            <span v-if="narrow.last?.status === 'failed'" class="text-destructive" data-testid="offers-narrow-error">Последняя проверка: {{ narrow.last.error }}</span>
          </span>
        </p>
        <div class="flex flex-wrap gap-2">
          <Button
            v-if="aiDue && querying === null"
            :variant="narrow.unchecked || asking ? 'outline' : 'default'"
            class="h-9 flex-[1_1_auto]"
            :class="{ 'bg-background': narrow.unchecked || asking }"
            :disabled="locked"
            data-testid="offers-queries"
            @click="emit('queries')"
          >
            Подобрать запросы
          </Button>
          <Button v-if="querying !== null" disabled class="uh-shimmer h-9 flex-[1_1_auto] tabular-nums disabled:opacity-100" data-testid="offers-narrow-busy">
            {{ queryStep === 'guess' ? 'Разбираю товары…' : 'Подбираю запросы…' }} {{ querying }}
          </Button>
          <Button
            v-else-if="narrow.unchecked || asking"
            class="h-9 flex-[1_1_auto] tabular-nums"
            :class="{ 'uh-shimmer disabled:opacity-100': asking }"
            :disabled="asking || locked"
            data-testid="offers-check-demand"
            @click="emit('demand')"
          >
            {{ checking ? 'Спрашиваю…' : asking ? 'Ждём ответа DataForSEO…' : `Узнать спрос · ≈ ${formatUsd(DEMAND_REFRESH_COST / 2)}` }}
          </Button>
          <p v-else-if="!aiDue" class="flex h-9 w-full items-center justify-center rounded-md bg-green-100 text-sm font-semibold text-green-700" data-testid="offers-narrow-done">
            Спрос узнан для всех
          </p>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* Движение — по макету «SupplierChannels.dc.html»; кто просит без движения — без него */
@keyframes uh-sweep {
  from {
    transform: translateX(-100%);
  }
  to {
    transform: translateX(100%);
  }
}
@keyframes uh-slide {
  from {
    transform: translateX(-100%);
  }
  to {
    transform: translateX(250%);
  }
}
@keyframes uh-shimmer {
  from {
    background-position: 200% 0;
  }
  to {
    background-position: -200% 0;
  }
}
@keyframes uh-ping {
  0% {
    box-shadow: 0 0 0 0 color-mix(in oklab, var(--primary) 55%, transparent);
  }
  100% {
    box-shadow: 0 0 0 7px transparent;
  }
}
@keyframes uh-pop {
  0% {
    transform: scale(0.4);
    opacity: 0;
  }
  60% {
    transform: scale(1.15);
    opacity: 1;
  }
  100% {
    transform: scale(1);
  }
}
@keyframes uh-beat {
  0%,
  100% {
    transform: scaleY(1);
  }
  50% {
    transform: scaleY(0.45);
  }
}
@keyframes uh-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
.uh-sweep {
  background: linear-gradient(90deg, transparent, color-mix(in oklab, var(--primary) 9%, transparent), transparent);
  animation: uh-sweep 1.4s ease-in-out infinite;
}
.uh-slide {
  animation: uh-slide 1.2s ease-in-out infinite;
}
.uh-shimmer {
  /* blue-400 дизайн-системы между кусками основного синего */
  background: linear-gradient(
    90deg,
    var(--primary) 0%,
    oklch(0.707 0.165 254.624) 25%,
    var(--primary) 50%,
    oklch(0.707 0.165 254.624) 75%,
    var(--primary) 100%
  );
  background-size: 200% 100%;
  animation: uh-shimmer 1.6s linear infinite;
}
.uh-ping {
  animation: uh-ping 1s ease-out infinite;
}
.uh-pop {
  animation: uh-pop 0.45s cubic-bezier(0.34, 1.4, 0.5, 1) both;
}
.uh-beat {
  transform-origin: bottom;
  animation: uh-beat 0.9s ease-in-out infinite;
}
.uh-in {
  animation: uh-in 0.3s ease both;
}
@media (prefers-reduced-motion: reduce) {
  .uh-sweep,
  .uh-slide,
  .uh-shimmer,
  .uh-ping,
  .uh-pop,
  .uh-beat,
  .uh-in {
    animation: none;
  }
}
</style>
