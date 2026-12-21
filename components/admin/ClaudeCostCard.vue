<script setup lang="ts">
import type { ClaudeCostPanel } from '@/utils/claudeCost'
import { AlertTriangle, ExternalLink } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { claudeModelLabel } from '@/utils/claudeCost'
import { usdText } from '@/utils/vercelUsage'

/*
 * «Claude» в «Платных сервисах» (21.12.2026). Владелец: «есть такое платформа
 * (platform.claude.com, Billing) — мы можем так же сделать, чтобы я реально
 * мог отслеживать, как на Vercel». Расход за месяц по данным самого Anthropic,
 * по моделям и по дням, и рядом — сколько насчитал сам сайт. Ключ
 * администратора задаёт владелец здесь; он лежит в Vault и наружу не уходит.
 * Загрузка своя, не в общей сводке: Anthropic отвечает дольше, а сводку ждёт
 * весь дашборд.
 */
const BILLING = 'https://platform.claude.com/spending/billing'
const errorText = (e: any, fallback: string) => e?.data?.message || e?.statusMessage || fallback

const panel = ref<ClaudeCostPanel | null>(null)
const loadError = ref<string | null>(null)
const key = ref('')
const saving = ref(false)
const changing = ref(false)
const confirmDelete = ref(false)

async function load() {
  try {
    panel.value = await adminFetch<ClaudeCostPanel>('/api/admin/claude-cost')
    loadError.value = null
  }
  catch (e) {
    loadError.value = errorText(e, 'не удалось загрузить')
  }
}
onMounted(load)

const c = computed(() => panel.value?.cost ?? null)
const maxModel = computed(() => Math.max(...(c.value?.models.map(m => m.usd) ?? [0]), 0.01))
const maxDay = computed(() => Math.max(...(c.value?.days.map(d => d.usd) ?? [0]), 0.01))

const monthName = (iso: string) => new Intl.DateTimeFormat('ru-RU', { month: 'long', timeZone: 'UTC' }).format(new Date(iso))
const dayText = (day: string) => new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`))
const when = (iso: string) => new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Almaty', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))

async function saveKey() {
  if (saving.value || !key.value.trim())
    return
  saving.value = true
  try {
    await adminFetch('/api/admin/claude-cost/key', { method: 'POST', body: { key: key.value } })
    key.value = ''
    changing.value = false
    toast.success('Ключ принят: Anthropic отдаёт расход')
    await load()
  }
  catch (e) {
    toast.error(errorText(e, 'Ключ не сохранён'))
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
    await adminFetch('/api/admin/claude-cost/key', { method: 'DELETE' })
    await load()
  }
  catch (e) {
    toast.error(errorText(e, 'Не удалось убрать ключ'))
  }
}
</script>

<template>
  <Card data-testid="claude-cost">
    <CardHeader class="pb-3">
      <div class="flex items-center justify-between gap-2">
        <CardTitle class="text-base">
          Claude
        </CardTitle>
        <a :href="BILLING" target="_blank" rel="noopener" class="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          Billing Anthropic <ExternalLink class="size-3.5" />
        </a>
      </div>
      <CardDescription v-if="c" data-testid="claude-cost-total">
        За {{ monthName(c.periodStart) }} по данным Anthropic: <span class="font-medium text-foreground">{{ usdText(c.totalUsd) }}</span><template v-if="c.dataUntil">
          · данные на {{ when(c.dataUntil) }}
        </template><template v-else>
          · за этот месяц данных у Anthropic ещё нет
        </template>
      </CardDescription>
    </CardHeader>
    <CardContent class="space-y-4">
      <p v-if="loadError" class="text-sm text-destructive">
        Claude: {{ loadError }}
      </p>
      <Skeleton v-else-if="!panel" class="h-24 rounded-lg" />
      <p v-else-if="!panel.installed" class="rounded-md bg-amber-50 p-3 text-sm text-amber-900" data-testid="claude-cost-not-installed">
        Появится после миграции 20261221140000 (CI «Миграции Supabase», APPLY).
      </p>

      <!-- Ключ -->
      <div v-else-if="!panel.key || changing" class="space-y-2 text-sm" data-testid="claude-cost-connect">
        <p>Чтобы сайт видел расход Claude, нужен ключ администратора Anthropic. Обычный ключ, на котором работают роботы, расход не отдаёт. Ключ создаёте вы, у сайта он — только на чтение отчётов:</p>
        <ol class="list-decimal space-y-1 pl-5 text-[13px] text-muted-foreground">
          <li>Откройте <a href="https://platform.claude.com/settings" target="_blank" rel="noopener" class="text-primary underline">platform.claude.com → Settings</a> → Admin keys. Нет такого пункта — аккаунт личный: сначала Settings → Organization, создать организацию.</li>
          <li>Create Admin Key: имя «uhti-admin».</li>
          <li>Скопируйте ключ (начинается с sk-ant-admin) и вставьте сюда. Сайт проверит его у Anthropic и сохранит в зашифрованное хранилище.</li>
        </ol>
        <form class="flex flex-wrap gap-2" @submit.prevent="saveKey">
          <Input v-model="key" type="password" autocomplete="off" class="h-9 min-w-0 flex-1" placeholder="sk-ant-admin…" data-testid="claude-cost-key" />
          <Button type="submit" size="sm" class="h-9" :disabled="saving || !key.trim()" data-testid="claude-cost-save">
            {{ saving ? 'Проверяю…' : 'Сохранить' }}
          </Button>
          <Button v-if="changing" type="button" size="sm" variant="ghost" class="h-9" @click="changing = false">
            Отмена
          </Button>
        </form>
      </div>

      <template v-else>
        <p v-if="panel.error" class="flex items-start gap-2 rounded-md bg-amber-50 p-3 text-sm text-amber-900" data-testid="claude-cost-error">
          <AlertTriangle class="mt-0.5 size-4 shrink-0" /> {{ panel.error }}
        </p>

        <template v-if="c">
          <!-- По моделям -->
          <div v-if="c.models.length" class="space-y-2" data-testid="claude-cost-models">
            <div v-for="m in c.models" :key="m.model" class="space-y-1" data-testid="claude-cost-model" :data-model="m.model">
              <div class="flex items-center justify-between gap-2 text-sm">
                <span>{{ claudeModelLabel(m.model) }}</span>
                <span class="font-medium tabular-nums">{{ usdText(m.usd) }}</span>
              </div>
              <div class="h-1.5 w-full overflow-hidden rounded-full bg-primary/15">
                <div class="h-full rounded-full bg-primary" :style="{ width: `${Math.max(3, Math.round(m.usd / maxModel * 100))}%` }" />
              </div>
            </div>
          </div>

          <!-- По дням -->
          <div v-if="c.days.length" class="space-y-1" data-testid="claude-cost-days">
            <p class="text-xs text-muted-foreground">
              По дням (UTC)
            </p>
            <div class="flex h-16 items-end gap-0.5">
              <div
                v-for="d in c.days"
                :key="d.day"
                class="min-w-0 flex-1 rounded-t bg-primary/70"
                :style="{ height: `${Math.max(4, Math.round(d.usd / maxDay * 100))}%` }"
                :title="`${dayText(d.day)}: ${usdText(d.usd)}`"
                data-testid="claude-cost-day"
              />
            </div>
            <div class="flex justify-between text-[11px] text-muted-foreground">
              <span>{{ dayText(c.days[0]!.day) }}</span>
              <span v-if="c.days.length > 1">{{ dayText(c.days[c.days.length - 1]!.day) }}</span>
            </div>
          </div>

          <p v-if="c.siteUsd != null" class="text-sm" data-testid="claude-cost-site">
            Сайт по своему журналу насчитал за месяц <span class="font-medium tabular-nums">{{ usdText(c.siteUsd) }}</span>{{ ' ' }}<span class="text-muted-foreground">— без кеша и поиска, поэтому может расходиться с Anthropic.</span>
          </p>
        </template>

        <div class="flex flex-wrap items-center gap-2 text-xs text-muted-foreground" data-testid="claude-cost-key-line">
          <span>Ключ администратора ••••{{ panel.key.last4 }}</span>
          <button type="button" class="underline hover:text-foreground" data-testid="claude-cost-change" @click="changing = true">
            Сменить
          </button>
          <button type="button" class="underline hover:text-destructive" data-testid="claude-cost-remove" @click="removeKey">
            {{ confirmDelete ? 'Точно убрать?' : 'Убрать' }}
          </button>
        </div>
      </template>

      <p class="text-xs text-muted-foreground">
        Данные у Anthropic доходят за 4–24 часа, сегодняшний расход появится позже. Остатка на счету в этих отчётах нет — его смотрите в Billing.
      </p>
    </CardContent>
  </Card>
</template>
