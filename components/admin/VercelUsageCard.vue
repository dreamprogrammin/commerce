<script setup lang="ts">
import type { VercelPanel } from '@/utils/siteHealth'
import { AlertTriangle, ExternalLink, Lightbulb, Loader2 } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { SERVICE_RU, usdText } from '@/utils/vercelUsage'

/*
 * Vercel на дашборде (21 ноября 2026). Владелец: «а ты можешь взять и в
 * версел данные и показывать в админке и давать подсказки туда». Расход по
 * услугам, прогноз, последние сборки и подсказки — что дорого и что сломалось.
 * Ключ задаёт владелец здесь; он лежит в Vault и наружу не уходит.
 *
 * С 18.12.2026 — за расчётный период Vercel, а не с 1-го числа, и подписка
 * Pro в «сверх включённого» не входит: владелец увидел «уже $11,33» сверх при
 * «On-demand $0» у Vercel — это были суточные строки самой подписки. Даты — по
 * Лос-Анджелесу, как на странице Usage у Vercel («Nov 20 – Dec 19»).
 *
 * С 19.12.2026 — «Войти через Vercel» (владелец: «давай добавим авторизацию
 * vercel cli прямо на сайт»): там, где сервер настроен (vercel.login), вместо
 * ключа — установка приватной интеграции владельца. Vercel открывается в новой
 * вкладке, а карточка ждёт: спрашивает сервер раз в 3 секунды, пока вход не
 * придёт. Ключ вручную остаётся запасным путём.
 */
const props = defineProps<{ vercel: VercelPanel }>()
const emit = defineEmits<{ changed: [] }>()

const errorText = (e: any, fallback: string) => e?.data?.message || e?.statusMessage || fallback
const token = ref('')
const saving = ref(false)
const changing = ref(false)
const confirmDelete = ref(false)

const u = computed(() => props.vercel.usage)
// Услуги с расходом (подписки среди них нет); мелочь меньше цента не показываем
const rows = computed(() => (u.value?.services ?? []).filter(s => s.effective >= 0.005).slice(0, 8))

const laDay = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'America/Los_Angeles' })
const day = (iso: string) => laDay.format(new Date(iso))
/** Конец у Vercel не включается: последний день — на миллисекунду раньше */
const lastDay = (iso: string) => laDay.format(new Date(new Date(iso).getTime() - 1))

function qty(n: number, unit: string) {
  const v = n >= 100 ? Math.round(n).toLocaleString('ru-RU') : (Math.round(n * 100) / 100).toLocaleString('ru-RU')
  const UNIT: Record<string, string> = { 'minute': 'мин', 'hour': 'ч', 'gigabyte': 'ГБ', 'gigabyte-hour': 'ГБ·ч', 'Writes': '', 'Reads': '', 'Requests': '', 'Invocations': '', 'Events': '' }
  const tail = UNIT[unit] ?? unit
  return tail ? [v, tail].join('\u00A0') : v
}

function when(iso: string) {
  return new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Almaty', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
}
const STATE: Record<string, { text: string, cls: string }> = {
  READY: { text: 'собрано', cls: 'text-green-700' },
  ERROR: { text: 'упало', cls: 'text-red-700 font-medium' },
  BUILDING: { text: 'собирается', cls: 'text-amber-700' },
  QUEUED: { text: 'в очереди', cls: 'text-amber-700' },
  INITIALIZING: { text: 'собирается', cls: 'text-amber-700' },
  CANCELED: { text: 'отменено', cls: 'text-muted-foreground' },
}

async function saveKey() {
  if (saving.value || !token.value.trim())
    return
  saving.value = true
  try {
    const r = await adminFetch<{ last4: string, teamName: string }>('/api/admin/vercel/key', { method: 'POST', body: { token: token.value } })
    token.value = ''
    changing.value = false
    toast.success(`Ключ принят: команда ${r.teamName}`)
    emit('changed')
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
  const viaVercel = props.vercel.key?.via === 'vercel'
  try {
    await adminFetch(viaVercel ? '/api/admin/vercel/login' : '/api/admin/vercel/key', { method: 'DELETE' })
    emit('changed')
  }
  catch (e) {
    toast.error(errorText(e, viaVercel ? 'Не удалось отключить вход' : 'Не удалось убрать ключ'))
  }
}

// ── Вход через Vercel ────────────────────────────────────────────────────────
const manual = ref(false)
const waiting = ref(false)
const loginError = ref<string | null>(null)
let since: string | null = null
let until = 0
let timer: ReturnType<typeof setInterval> | null = null
let asking = false

const LOGIN_ERRORS: Record<string, string> = {
  state: 'Vercel вернул на сайт, но вход не подтверждён: начните его кнопкой «Войти через Vercel» и закончите в этом же браузере за 15 минут.',
  denied: 'Вход отменён в Vercel.',
  exchange: 'Vercel не выдал доступ. Попробуйте ещё раз; если повторится — сверьте Redirect URL интеграции с адресом возврата сайта.',
  personal: 'Интеграцию поставили на личный аккаунт Vercel — при установке выберите команду, где лежит сайт.',
  project: 'В выбранной команде Vercel не видно проекта commerce — выберите команду сайта и дайте доступ к проекту.',
  token: 'Vercel не выдал ключ по интеграции — проверьте NUXT_VERCEL_CLIENT_ID и NUXT_VERCEL_CLIENT_SECRET.',
  config: 'Вход через Vercel на сервере не настроен.',
  save: 'Vercel пустил, но сайт не сохранил вход — попробуйте ещё раз.',
}

function stopWaiting() {
  if (timer)
    clearInterval(timer)
  timer = null
  waiting.value = false
  if (import.meta.client)
    window.removeEventListener('focus', askLogin)
}

async function askLogin() {
  if (asking)
    return
  if (Date.now() > until) {
    stopWaiting()
    return
  }
  asking = true
  try {
    const s = await adminFetch<{ connected: boolean, teamName: string | null, updatedAt: string | null }>('/api/admin/vercel/login')
    if (waiting.value && s.connected && s.updatedAt !== since) {
      stopWaiting()
      changing.value = false
      manual.value = false
      loginError.value = null
      toast.success(s.teamName ? `Vercel подключён: команда ${s.teamName}` : 'Vercel подключён')
      emit('changed')
    }
  }
  catch {}
  finally {
    asking = false
  }
}

async function loginWithVercel() {
  if (waiting.value)
    return
  loginError.value = null
  // Вкладку — сразу, в самом нажатии: открытую позже браузер примет за всплывающее окно
  const tab = window.open('', '_blank')
  try {
    const r = await adminFetch<{ url: string, since: string | null }>('/api/admin/vercel/login', { method: 'POST' })
    since = r.since
    if (!tab) {
      window.location.assign(r.url)
      return
    }
    tab.opener = null
    tab.location.href = r.url
    waiting.value = true
    until = Date.now() + 15 * 60_000
    timer = setInterval(askLogin, 3000)
    window.addEventListener('focus', askLogin)
  }
  catch (e) {
    tab?.close()
    loginError.value = errorText(e, 'Не удалось начать вход через Vercel')
  }
}

// Возврат от Vercel с ошибкой (или без адреса next) приходит сюда же: ?vercel_error=…|?vercel=ok
const route = useRoute()
const router = useRouter()
onMounted(() => {
  const err = route.query.vercel_error
  const ok = route.query.vercel === 'ok'
  if (typeof err !== 'string' && !ok)
    return
  if (typeof err === 'string')
    loginError.value = LOGIN_ERRORS[err] ?? 'Вход через Vercel не удался.'
  else
    toast.success('Vercel подключён')
  const { vercel_error: _e, vercel: _v, ...rest } = route.query
  router.replace({ query: rest })
})
onBeforeUnmount(stopWaiting)
</script>

<template>
  <Card data-testid="vercel" class="lg:col-span-2">
    <CardHeader class="pb-3">
      <div class="flex items-center justify-between gap-2">
        <CardTitle class="text-base">
          Vercel — расход и сборки
        </CardTitle>
        <a href="https://vercel.com/dashboard" target="_blank" rel="noopener" class="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          Панель Vercel <ExternalLink class="size-3.5" />
        </a>
      </div>
      <CardDescription v-if="u" data-testid="vercel-total">
        Период Vercel {{ day(u.periodStart) }}<template v-if="u.periodEnd">
          – {{ lastDay(u.periodEnd) }}
        </template>.
        Услуги<template v-if="u.dataUntil">
          по {{ lastDay(u.dataUntil) }}
        </template>: <span class="font-medium text-foreground">{{ usdText(u.effective) }}</span><template v-if="u.included != null">
          из {{ usdText(u.included) }}, включённых в Pro
        </template><template v-if="u.forecast != null">
          · к концу периода ≈ <span class="font-medium text-foreground">{{ usdText(u.forecast) }}</span>
        </template>
        · сверх включённого: <span :class="u.billed >= 0.01 ? 'font-medium text-red-700' : 'font-medium text-foreground'">{{ usdText(u.billed) }}</span>
      </CardDescription>
    </CardHeader>
    <CardContent class="space-y-4">
      <!-- Возврат от Vercel с ошибкой — виден и там, где вход или ключ уже есть -->
      <p v-if="loginError" class="flex items-start gap-2 rounded-md bg-red-600/10 p-3 text-sm text-red-800" data-testid="vercel-login-error">
        <AlertTriangle class="mt-0.5 size-4 shrink-0" /> {{ loginError }}
      </p>
      <p v-if="!vercel.installed" class="rounded-md bg-amber-50 p-3 text-sm text-amber-900" data-testid="vercel-not-installed">
        Появится после миграции 20261121140000 (CI «Миграции Supabase», APPLY).
      </p>

      <!-- Вход через Vercel или ключ -->
      <template v-else-if="!vercel.key || changing">
        <div class="space-y-3 text-sm" data-testid="vercel-connect">
          <template v-if="vercel.login">
            <p>Чтобы сайт видел расход Vercel, войдите через Vercel: откроется страница интеграции сайта в вашей команде Vercel, там нажмите «Connect Account» и дайте доступ к проекту commerce. Доступ у сайта — только на чтение расхода и сборок.</p>
            <div v-if="waiting" class="flex flex-wrap items-center gap-2 rounded-md bg-primary/10 p-3" data-testid="vercel-login-wait">
              <Loader2 class="size-4 shrink-0 animate-spin" />
              <span class="min-w-0 flex-1">Жду Vercel — во вкладке Vercel нажмите «Connect Account», здесь всё обновится само.</span>
              <Button type="button" size="sm" variant="ghost" class="h-8" @click="stopWaiting">
                Отмена
              </Button>
            </div>
            <div v-else class="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" class="h-9" data-testid="vercel-login" @click="loginWithVercel">
                Войти через Vercel
              </Button>
              <Button v-if="changing" type="button" size="sm" variant="ghost" class="h-9" @click="changing = false">
                Отмена
              </Button>
              <button v-if="!manual" type="button" class="text-xs text-muted-foreground underline hover:text-foreground" data-testid="vercel-manual" @click="manual = true">
                или вставить ключ вручную
              </button>
            </div>
          </template>
          <div v-if="!vercel.login || manual" class="space-y-2" data-testid="vercel-key-form">
            <p>{{ vercel.login ? 'Ключ вместо входа — его создаёте вы, у сайта он только на чтение расхода и сборок:' : 'Чтобы сайт видел расход Vercel, нужен ключ — его создаёте вы, у сайта он только на чтение расхода и сборок:' }}</p>
            <ol class="list-decimal space-y-1 pl-5 text-[13px] text-muted-foreground">
              <li>Откройте <a href="https://vercel.com/account/settings/tokens" target="_blank" rel="noopener" class="text-primary underline">vercel.com → Account Settings → Tokens</a>.</li>
              <li>Create Token: имя «uhti-admin», Scope — команда, где лежит сайт, срок — No Expiration или год.</li>
              <li>Скопируйте ключ и вставьте сюда. Сайт проверит его у Vercel и сохранит в зашифрованное хранилище.</li>
            </ol>
            <form class="flex flex-wrap gap-2" @submit.prevent="saveKey">
              <Input v-model="token" type="password" autocomplete="off" class="h-9 min-w-0 flex-1" placeholder="Ключ Vercel" data-testid="vercel-token" />
              <Button type="submit" size="sm" class="h-9" :disabled="saving || !token.trim()" data-testid="vercel-save">
                {{ saving ? 'Проверяю…' : 'Сохранить' }}
              </Button>
              <Button v-if="changing && !vercel.login" type="button" size="sm" variant="ghost" class="h-9" @click="changing = false">
                Отмена
              </Button>
            </form>
          </div>
        </div>
      </template>

      <template v-else>
        <p v-if="vercel.error" class="flex items-start gap-2 rounded-md bg-amber-50 p-3 text-sm text-amber-900" data-testid="vercel-error">
          <AlertTriangle class="mt-0.5 size-4 shrink-0" /> {{ vercel.error }}
        </p>

        <!-- Подсказки -->
        <div v-if="vercel.hints.length" class="space-y-2" data-testid="vercel-hints">
          <p
            v-for="h in vercel.hints"
            :key="h.text"
            class="flex items-start gap-2 rounded-md p-3 text-sm"
            :class="h.level === 'warn' ? 'bg-red-600/10 text-red-800' : 'bg-primary/10 text-foreground'"
            data-testid="vercel-hint"
            :data-level="h.level"
          >
            <component :is="h.level === 'warn' ? AlertTriangle : Lightbulb" class="mt-0.5 size-4 shrink-0" />
            <span>{{ h.text }}</span>
          </p>
        </div>
        <p v-else-if="u" class="text-sm text-muted-foreground" data-testid="vercel-no-hints">
          Подсказок нет: расход в пределах тарифа, сборки собираются.
        </p>

        <div v-if="u" class="grid grid-cols-1 gap-6 md:grid-cols-2">
          <!-- Услуги -->
          <div>
            <p class="mb-1 text-xs font-medium text-muted-foreground">
              На что ушло за период
            </p>
            <table class="w-full text-sm" data-testid="vercel-services">
              <tbody>
                <tr v-for="s in rows" :key="s.name" class="border-b last:border-0" data-testid="vercel-service" :data-name="s.name">
                  <td class="py-1.5 pr-2">
                    {{ SERVICE_RU[s.name] ?? s.name }}
                  </td>
                  <td class="whitespace-nowrap py-1.5 pr-2 text-right text-xs text-muted-foreground tabular-nums">
                    {{ qty(s.quantity, s.unit) }}
                  </td>
                  <td class="whitespace-nowrap py-1.5 text-right font-medium tabular-nums">
                    {{ usdText(s.effective) }}
                  </td>
                </tr>
                <tr v-if="!rows.length">
                  <td class="py-1.5 text-muted-foreground">
                    Расхода пока нет
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <!-- Сборки -->
          <div>
            <p class="mb-1 text-xs font-medium text-muted-foreground">
              Последние сборки
            </p>
            <ul class="space-y-1.5 text-sm" data-testid="vercel-deploys">
              <li v-for="d in u.deploys" :key="d.createdAt + d.target" class="flex flex-col" data-testid="vercel-deploy" :data-state="d.state">
                <span>
                  <span class="font-medium">{{ d.target === 'production' ? 'uhti.kz' : `превью${d.branch ? ` · ${d.branch}` : ''}` }}</span>
                  — <span :class="STATE[d.state]?.cls ?? ''">{{ STATE[d.state]?.text ?? d.state.toLowerCase() }}</span>
                  <span class="text-xs text-muted-foreground tabular-nums"> · {{ when(d.createdAt) }}</span>
                </span>
                <span v-if="d.message" class="truncate text-xs text-muted-foreground">{{ d.message }}</span>
              </li>
              <li v-if="!u.deploys.length" class="text-muted-foreground">
                Сборок не видно
              </li>
            </ul>
          </div>
        </div>

        <p class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span data-testid="vercel-key" :data-via="vercel.key.via"><template v-if="vercel.key.via === 'vercel'">Вход через Vercel</template><template v-else>Ключ …{{ vercel.key.last4 }}</template><template v-if="vercel.key.teamName">, команда {{ vercel.key.teamName }}</template></span>
          <button type="button" class="underline hover:text-foreground" data-testid="vercel-change" @click="changing = true">
            Заменить
          </button>
          <button type="button" class="text-destructive underline" data-testid="vercel-delete" @click="removeKey">
            <template v-if="vercel.key.via === 'vercel'">
              {{ confirmDelete ? 'Точно отключить?' : 'Отключить' }}
            </template>
            <template v-else>
              {{ confirmDelete ? 'Точно убрать?' : 'Убрать' }}
            </template>
          </button>
          <span>Данные обновляются раз в 10 минут.</span>
        </p>
      </template>
    </CardContent>
  </Card>
</template>
