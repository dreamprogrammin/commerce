<script setup lang="ts">
import type { AgentDraft, DraftStatus } from '@/utils/aiAgentDrafts'
import { Bot, Check, ExternalLink, RefreshCw, Star, X } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { useAgentDrafts } from '@/composables/admin/useAgentDrafts'
import { adminFetch } from '@/utils/adminFetch'
import { DRAFT_FIELD_LABEL } from '@/utils/aiAgentDrafts'
import { VERDICT_LABEL } from '@/utils/aiAgentResults'
import { plural } from '@/utils/restockOrder'

/*
 * «На одобрение» (5 декабря 2026) — агент «Прокачать ИИ», шаг 2. План
 * владельца 4.12: каждый день агент берёт страницы на 8–25 месте в Google с
 * наибольшими показами (с 7.12 — от 30 показов, вперёд с бо́льшим спросом)
 * и пишет черновик; здесь — было / стало, по каким
 * запросам писалось, «Одобрить», «Отклонить», «Одобрить все». Без
 * одобрения сайт не меняется; черновик ждёт 2 недели.
 *
 * «В эталоны» (16.12.2026) — одобрить и положить текст в эталоны: перед
 * каждым текстом Писатель и Описатель берут два случайных эталона того же
 * вида и подражают им. Кнопка — только когда миграция эталонов есть.
 */
definePageMeta({ layout: 'admin' })

const CARD = 'rounded-[20px] bg-background shadow-sm'
const { data, state, error, writing, canWrite, write, refresh } = useAgentDrafts('admin-ai-drafts')
const errorText = (e: any, fallback: string) => e?.data?.message || e?.statusMessage || fallback

const num = (n: number) => n.toLocaleString('ru-RU')
const usd = (n: number) => `$${n.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const when = (iso: string) => new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Almaty' }).format(new Date(iso))
const dayMonth = (iso: string) => new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'Asia/Almaty' }).format(new Date(iso))
const isHtml = (key: string) => key === 'description' || key === 'seo_text'
const adminLink = (d: AgentDraft) => (d.kind === 'product' ? `/admin/products/${d.targetId}` : '/admin/categories')

const STATUS_LABEL: Record<DraftStatus, string> = {
  pending: 'ждёт',
  approved: 'одобрен — на сайте',
  rejected: 'отклонён',
  expired: 'просрочен — 2 недели без решения',
  outdated: 'не применён — страницу правили после черновика',
}

// ---------- решения ----------

const busy = ref<Set<number>>(new Set())
const OUTCOME_TEXT: Record<string, string> = {
  'outdated': 'Страницу правили после черновика — текст не тронут',
  'expired': 'Черновик просрочен — 2 недели без решения',
  'not-pending': 'Уже решено — обновите страницу',
  'not-found': 'Черновика нет — обновите страницу',
}

async function decide(d: AgentDraft, approve: boolean, gold = false) {
  busy.value = new Set([...busy.value, d.id])
  try {
    const { outcome, gold: saved } = await adminFetch<{ outcome: string, gold?: { saved: boolean, error: string | null } }>(`/api/admin/ai-agent/drafts/${d.id}`, { method: 'POST', body: gold ? { approve, gold } : { approve } })
    if (outcome === 'approved' && saved?.saved)
      toast.success(`«${d.name}» — на сайте и в эталонах`, { description: 'Писатель и Описатель будут подражать этому тексту' })
    else if (outcome === 'approved' && saved)
      toast.warning(`«${d.name}» — на сайте, но в эталоны не легло`, { description: saved.error ?? '' })
    else if (outcome === 'approved')
      toast.success(`«${d.name}» — новый текст на сайте`)
    else if (outcome === 'rejected')
      toast.success(`«${d.name}» — отклонено`, { description: 'Агент эту страницу больше не возьмёт' })
    else
      toast.warning(OUTCOME_TEXT[outcome] ?? outcome)
    await refresh()
  }
  catch (err) {
    toast.error(errorText(err, 'Не сохранилось'))
  }
  finally {
    const next = new Set(busy.value)
    next.delete(d.id)
    busy.value = next
  }
}

const confirmAll = ref(false)
const approvingAll = ref(false)
async function approveAll() {
  const ids = state.value?.pending.map(d => d.id) ?? []
  if (!ids.length)
    return
  if (!confirmAll.value) {
    confirmAll.value = true
    setTimeout(() => (confirmAll.value = false), 4000)
    return
  }
  confirmAll.value = false
  approvingAll.value = true
  try {
    const { outcomes } = await adminFetch<{ outcomes: Record<string, number> }>('/api/admin/ai-agent/approve-all', { method: 'POST', body: { ids } })
    const ok = outcomes.approved ?? 0
    const other = ids.length - ok
    toast.success(`Одобрено ${num(ok)} ${plural(ok, 'черновик', 'черновика', 'черновиков')}`, {
      description: other ? `${num(other)} не применено — страницу правили после черновика или он просрочен` : 'Новые тексты на сайте',
    })
    await refresh()
  }
  catch (err) {
    toast.error(errorText(err, 'Не сохранилось'))
  }
  finally {
    approvingAll.value = false
  }
}

const showRecent = ref(false)

// ---------- шаг 3: результат через 4 недели ----------

const VERDICT_CLASS: Record<string, string> = {
  'better': 'bg-emerald-50 text-emerald-800',
  'same': 'bg-muted text-muted-foreground',
  'worse': 'bg-red-50 text-red-800',
  'no-data': 'bg-muted text-muted-foreground',
}
const place = (p: number | null) => (p === null ? '—' : p.toLocaleString('ru-RU', { maximumFractionDigits: 1 }))
/** «×1,3» — во сколько раз изменились клики сайта: сезон */
const siteRatio = (b: number, a: number) => (b > 0 ? `×${(a / b).toLocaleString('ru-RU', { maximumFractionDigits: 1 })}` : '—')
const dayOnly = (ymd: string) => new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${ymd}T00:00:00Z`))
</script>

<template>
  <div class="mx-auto max-w-[1400px] space-y-4 p-4">
    <div class="flex flex-wrap items-center gap-3 px-1 pt-1.5">
      <div class="flex min-w-0 flex-[1_1_280px] flex-col gap-1">
        <h1 class="text-[26px] font-bold leading-tight tracking-[-0.02em]">
          На одобрение
        </h1>
        <p class="text-sm text-muted-foreground text-pretty">
          Черновики агента для страниц, которые Google показывает на 8–25 месте (от 30 показов за 3 месяца), — сначала с бо́льшим спросом. Пока вы не одобрили, сайт не меняется
        </p>
      </div>
      <Button v-if="state" variant="outline" :disabled="writing || !canWrite" data-testid="ad-write" @click="write(true)">
        <RefreshCw class="h-4 w-4" :class="{ 'animate-spin': writing }" />
        {{ writing ? 'Агент пишет…' : 'Написать ещё' }}
      </Button>
    </div>

    <Skeleton v-if="!data && !error" class="h-60 w-full rounded-[20px]" />
    <p v-else-if="error" class="px-1 text-sm text-destructive" data-testid="ad-load-error">
      Не удалось загрузить: {{ errorText(error, error.message) }}
    </p>
    <p v-else-if="!state" class="rounded-[20px] bg-amber-50 p-5 text-sm text-amber-900" data-testid="ad-not-installed">
      Появится после миграции 20261205120000 (CI «Миграции Supabase», APPLY).
    </p>

    <template v-else>
      <!-- Агент сегодня -->
      <section class="flex flex-col gap-2 p-5" :class="CARD" data-testid="ad-status">
        <div class="flex items-center gap-2">
          <Bot class="size-4 shrink-0 text-primary" />
          <h2 class="text-base font-semibold">
            Агент сегодня
          </h2>
        </div>
        <ul class="flex flex-col gap-1 text-sm">
          <li data-testid="ad-today">
            Написано черновиков: <span class="font-medium tabular-nums">{{ state.today }} из {{ state.perDay }}</span>
            <span class="text-muted-foreground"> · в очереди {{ num(state.queue) }} {{ plural(state.queue, 'страница', 'страницы', 'страниц') }}</span>
          </li>
          <li v-if="state.demand" class="text-muted-foreground" data-testid="ad-demand">
            <template v-if="state.demand.withVolume">
              Спрос в Google известен у {{ num(state.demand.withVolume) }} {{ plural(state.demand.withVolume, 'товара', 'товаров', 'товаров') }} — очередь берёт их первыми
            </template>
            <template v-else>
              Спрос в Google пока не известен ни у одного товара — очередь по показам
            </template><template v-if="state.demand.refreshedAt">
              · пересчитан {{ when(state.demand.refreshedAt) }}
            </template>
          </li>
          <li class="text-muted-foreground" data-testid="ad-budget">
            Расход агента за месяц — {{ usd(state.spentUsd) }} из {{ usd(state.budgetUsd) }}
          </li>
          <li v-if="state.gold" class="text-muted-foreground" data-testid="ad-gold-count">
            <template v-if="state.gold.product + state.gold.category + state.gold.brand">
              Эталонов: {{ state.gold.product + state.gold.category + state.gold.brand }} (товары {{ state.gold.product }}, разделы {{ state.gold.category }}) — Писатель и Описатель подражают им
            </template>
            <template v-else>
              Эталонов пока нет — отметьте лучший черновик «В эталоны», и агенты будут писать как он
            </template>
          </li>
          <li v-if="!state.key" class="text-amber-800" data-testid="ad-no-key">
            Нет ключа Anthropic — агент не пишет.
            <NuxtLink to="/admin/ai" class="text-primary underline">
              Модели ИИ
            </NuxtLink>
          </li>
        </ul>
        <ul v-if="state.log.length" class="flex flex-col gap-1 border-t pt-2" data-testid="ad-log">
          <li v-for="(l, i) in state.log.slice(0, 8)" :key="i" class="text-xs" :class="l.status === 'failed' ? 'text-red-700' : l.status === 'skipped' ? 'text-amber-800' : 'text-muted-foreground'" data-testid="ad-log-entry">
            <span class="tabular-nums">{{ when(l.at) }}</span> — {{ l.summary }}<template v-if="l.costUsd">
              · {{ usd(l.costUsd) }}
            </template>
          </li>
        </ul>
      </section>

      <!-- Ждут решения -->
      <div class="flex flex-wrap items-center gap-3 px-1">
        <h2 class="flex-1 text-lg font-semibold" data-testid="ad-pending-title">
          Ждут решения: {{ num(state.pending.length) }}
        </h2>
        <Button v-if="state.pending.length > 1" :variant="confirmAll ? 'destructive' : 'default'" :disabled="approvingAll" data-testid="ad-approve-all" @click="approveAll">
          <Check class="size-4" />
          {{ confirmAll ? `Точно одобрить все ${state.pending.length}?` : `Одобрить все (${state.pending.length})` }}
        </Button>
      </div>
      <p v-if="!state.pending.length" class="px-1 text-sm text-muted-foreground" data-testid="ad-empty">
        Черновиков нет.<template v-if="canWrite">
          Агент напишет их сам — до {{ state.perDay }} в день.
        </template>
      </p>

      <article v-for="d in state.pending" :key="d.id" class="flex flex-col gap-4 p-5" :class="CARD" data-testid="ad-draft">
        <header class="flex flex-wrap items-start gap-x-3 gap-y-1">
          <div class="flex min-w-0 flex-[1_1_260px] flex-col gap-0.5">
            <div class="flex flex-wrap items-center gap-2">
              <span class="rounded-full bg-muted px-2 py-0.5 text-xs" data-testid="ad-draft-kind">{{ d.kind === 'product' ? 'Товар' : 'Раздел' }}</span>
              <NuxtLink :to="adminLink(d)" class="min-w-0 break-words font-semibold hover:underline" data-testid="ad-draft-name">
                {{ d.name }}
              </NuxtLink>
              <a :href="d.page" target="_blank" rel="noopener" class="text-muted-foreground hover:text-foreground" :aria-label="`Открыть «${d.name}» на сайте`">
                <ExternalLink class="size-3.5" />
              </a>
            </div>
            <span class="text-[13px] text-muted-foreground" data-testid="ad-draft-meta">
              {{ Math.round(d.position) }}-е место в Google · {{ num(d.impressions) }} {{ plural(d.impressions, 'показ', 'показа', 'показов') }} за 3 месяца<template v-if="d.searchVolume != null">
                · спрос {{ num(d.searchVolume) }} в месяц
              </template> · ждёт до {{ dayMonth(d.expiresAt) }}
            </span>
          </div>
          <div class="flex flex-wrap gap-2">
            <Button size="sm" :disabled="busy.has(d.id)" data-testid="ad-approve" @click="decide(d, true)">
              <Check class="size-4" />
              Одобрить
            </Button>
            <Button size="sm" variant="outline" :disabled="busy.has(d.id)" data-testid="ad-reject" @click="decide(d, false)">
              <X class="size-4" />
              Отклонить
            </Button>
            <Button v-if="state.gold" size="sm" variant="outline" :disabled="busy.has(d.id)" title="Одобрить и положить в эталоны: агенты будут писать как этот текст" data-testid="ad-gold" @click="decide(d, true, true)">
              <Star class="size-4 fill-amber-400 text-amber-500" />
              В эталоны
            </Button>
          </div>
        </header>

        <div class="flex flex-col gap-1.5">
          <span class="text-xs font-medium text-muted-foreground">По каким запросам писалось</span>
          <ul class="flex flex-wrap gap-1.5" data-testid="ad-draft-queries">
            <li v-for="q in d.queries" :key="q.phrase" class="rounded-full bg-muted px-2.5 py-0.5 text-[13px]">
              {{ q.phrase }} <span class="text-muted-foreground">· {{ num(q.impressions) }}</span>
            </li>
          </ul>
        </div>

        <ul v-if="d.warnings.length" class="flex flex-col gap-0.5 rounded-xl bg-amber-50 p-3 text-[13px] text-amber-900" data-testid="ad-draft-warnings">
          <li v-for="w in d.warnings" :key="w">
            {{ w }}
          </li>
        </ul>

        <div v-for="(value, field) in d.after" :key="field" class="flex flex-col gap-1.5" data-testid="ad-draft-field">
          <span class="text-sm font-medium" data-testid="ad-draft-field-label">{{ DRAFT_FIELD_LABEL[field] ?? field }}</span>
          <div class="grid gap-3 md:grid-cols-2">
            <div class="flex min-w-0 flex-col gap-1 rounded-xl border border-dashed p-3">
              <span class="text-xs text-muted-foreground">Было</span>
              <!-- eslint-disable-next-line vue/no-v-html -- текст страницы из базы, только для администратора -->
              <div v-if="isHtml(field) && d.before[field]" class="ad-html text-sm text-muted-foreground" data-testid="ad-draft-before" v-html="d.before[field]" />
              <p v-else class="break-words text-sm text-muted-foreground" data-testid="ad-draft-before">
                {{ d.before[field] || '— пусто —' }}
              </p>
            </div>
            <div class="flex min-w-0 flex-col gap-1 rounded-xl border border-primary/30 bg-primary/5 p-3">
              <span class="text-xs text-primary">Стало</span>
              <!-- eslint-disable-next-line vue/no-v-html -- разметка проверена на сервере (sanitizeBrandHtml) -->
              <div v-if="isHtml(field)" class="ad-html text-sm" data-testid="ad-draft-after" v-html="value" />
              <p v-else class="break-words text-sm" data-testid="ad-draft-after">
                {{ value }}
              </p>
            </div>
          </div>
        </div>
        <span class="text-xs text-muted-foreground">Написан {{ when(d.createdAt) }} · {{ usd(d.costUsd) }}</span>
      </article>

      <!-- Тексты новинкам от Описателя «Умного закупа» (11.12.2026) -->
      <AdminBuyTexts />

      <!-- Шаг 3: результат через 4 недели -->
      <section v-if="state.results && (state.results.checked.length || state.results.waiting)" class="flex flex-col gap-2 p-5" :class="CARD" data-testid="ad-results">
        <h2 class="text-base font-semibold">
          Результат через 4 недели
        </h2>
        <p class="text-xs text-muted-foreground">
          Место и клики страницы в Google за 28 дней до одобрения и 28 дней после. Тексты, которые подняли страницу, агент берёт образцами для новых; не помогшие — страница снова в очереди.
        </p>
        <p v-if="state.results.waiting" class="text-sm" data-testid="ad-results-waiting">
          Ждут проверки: {{ num(state.results.waiting) }}<template v-if="state.results.nextDay">
            · ближайшая — {{ dayOnly(state.results.nextDay) }}
          </template>
        </p>
        <p v-if="!state.results.key && state.results.waiting" class="text-sm text-amber-800" data-testid="ad-results-nokey">
          Нет ключа Search Console — проверять нечем. Ключ задаётся в карточке «Сайт в Google» на «Умном закупе».
        </p>
        <ul v-if="state.results.checked.length" class="flex flex-col divide-y">
          <li v-for="r in state.results.checked" :key="r.draftId" class="flex flex-col gap-1 py-2 text-sm" data-testid="ad-result">
            <div class="flex flex-wrap items-baseline gap-x-2">
              <span class="min-w-0 flex-[1_1_12rem] break-words">{{ r.name }}</span>
              <span class="rounded-full px-2 py-0.5 text-xs font-medium" :class="VERDICT_CLASS[r.verdict]" data-testid="ad-result-verdict">{{ VERDICT_LABEL[r.verdict] }}</span>
            </div>
            <span class="text-xs text-muted-foreground tabular-nums" data-testid="ad-result-line">
              место {{ place(r.result.before.position) }} → {{ place(r.result.after.position) }} · клики {{ num(r.result.before.clicks) }} → {{ num(r.result.after.clicks) }} · показы {{ num(r.result.before.impressions) }} → {{ num(r.result.after.impressions) }} · клики сайта {{ siteRatio(r.result.site.before.clicks, r.result.site.after.clicks) }}
            </span>
          </li>
        </ul>
      </section>

      <!-- Решённые -->
      <section v-if="state.recent.length" class="flex flex-col gap-2 p-5" :class="CARD" data-testid="ad-recent">
        <button type="button" class="self-start text-sm font-medium" :aria-expanded="showRecent" data-testid="ad-recent-toggle" @click="showRecent = !showRecent">
          Решённые за 2 недели: {{ num(state.recent.length) }}
          <span class="font-normal text-primary">{{ showRecent ? 'свернуть' : 'показать' }}</span>
        </button>
        <ul v-if="showRecent" class="flex flex-col divide-y">
          <li v-for="d in state.recent" :key="d.id" class="flex flex-wrap items-baseline gap-x-2 py-1.5 text-sm" data-testid="ad-recent-item">
            <span class="min-w-0 flex-[1_1_12rem] break-words">{{ d.name }}</span>
            <span class="text-xs text-muted-foreground" data-testid="ad-recent-status">{{ STATUS_LABEL[d.status] }}<template v-if="d.decidedAt">, {{ dayMonth(d.decidedAt) }}</template></span>
          </li>
        </ul>
      </section>
    </template>
  </div>
</template>

<style scoped>
.ad-html :deep(h2),
.ad-html :deep(h3) {
  font-weight: 600;
  margin: 0.5rem 0 0.25rem;
}
.ad-html :deep(p) {
  margin: 0.25rem 0;
}
.ad-html :deep(ul) {
  list-style: disc;
  padding-left: 1.25rem;
  margin: 0.25rem 0;
}
.ad-html :deep(a) {
  text-decoration: underline;
}
</style>
