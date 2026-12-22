<script setup lang="ts">
import type { VaultEntry, VaultMeta, VaultPage, VaultUnlockStatus } from '@/utils/secretVault'
import { Copy, Eye, EyeOff, KeyRound, Loader2, Lock, Pencil, Plus, Search, ShieldAlert, Trash2, Wand2 } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { adminFetch } from '@/utils/adminFetch'
import { cleanEntry, createVault, generatePassword, masterPasswordProblem, openEntry, sealEntry, unlockVault, VAULT_MIN_PASSWORD } from '@/utils/secretVault'

definePageMeta({ layout: 'admin' })

/*
 * «Пароли» (22.12.2026). Владелец: «в саму админку не нужно, а вот именно в
 * этот раздел сделать нужно — там будут хранилище паролей аккаунтов и т. д.
 * секреты»; «да, делай с мастер-паролем».
 *
 * Дверь (с 23.12 — сейф, components/admin/VaultSafe.vue): «Открыть» → бот
 * присылает владельцу 6 цифр → их вводят на дверце → раздел открыт 15 минут
 * на этой вкладке (сессия — в sessionStorage вкладки). Замок: мастер-
 * пароль — ключ выводится в браузере и живёт только в памяти; сервер видит
 * шифры. Страницы админки держатся в памяти (NuxtPage keepalive), поэтому
 * ключ и расшифрованное стираются при уходе со страницы (onDeactivated), по
 * истечении 15 минут и кнопкой «Закрыть».
 */
useHead({ title: 'Пароли', meta: [{ name: 'referrer', content: 'no-referrer' }] })

const SESSION_KEY = 'uhti-vault-session'
const errorText = (e: any, fallback: string) => e?.data?.message || e?.statusMessage || fallback

type Phase = 'checking' | 'locked' | 'waiting' | 'setup' | 'master' | 'open'
const phase = ref<Phase>('checking')
const session = ref<string | null>(null)
const page = ref<VaultPage | null>(null)
const key = shallowRef<CryptoKey | null>(null)
const entries = ref<{ id: string, updatedAt: string, entry: VaultEntry | null }[]>([])
const now = ref(Date.now())
const busy = ref(false)
const code = ref('')
const codeState = ref<'code' | 'checking' | 'wrong' | 'open'>('code')
const codeError = ref('')
const requestId = ref<string | null>(null)
// Дверца захлопывается при закрытии открытого раздела, а не при первом заходе
const slam = ref(false)
const master = ref('')
const editing = ref<string | 'new' | null>(null)
const revealed = ref(new Set<string>())

let pollTimer: ReturnType<typeof setInterval> | null = null
let clockTimer: ReturnType<typeof setInterval> | null = null

/** Запрос открытого раздела; сервер сказал «закрыт» (истёк срок, закрыли в другой вкладке) — стираем сразу */
async function vaultFetch<T>(url: string, options: Record<string, any> = {}): Promise<T> {
  try {
    return await adminFetch<T>(url, { ...options, headers: { ...(options.headers ?? {}), 'x-vault-session': session.value ?? '' } })
  }
  catch (e: any) {
    if ((e?.statusCode ?? e?.status) === 423 && phase.value !== 'waiting') {
      wipe(true)
      toast.info('Раздел «Пароли» закрыт — откройте заново')
    }
    throw e
  }
}

/** Стереть всё расшифрованное и ключ; locked — забыть и сессию вкладки */
function wipe(toLocked: boolean) {
  slam.value = toLocked && ['master', 'setup', 'open'].includes(phase.value)
  key.value = null
  entries.value = []
  master.value = ''
  editing.value = null
  revealed.value = new Set()
  if (pollTimer)
    clearInterval(pollTimer)
  pollTimer = null
  if (toLocked) {
    page.value = null
    session.value = null
    requestId.value = null
    code.value = ''
    codeError.value = ''
    sessionStorage.removeItem(SESSION_KEY)
    phase.value = 'locked'
  }
}

/** Раздел открыт? — загрузить шифры; закрыт — на замок */
async function loadPage() {
  if (!session.value) {
    phase.value = 'locked'
    return
  }
  try {
    page.value = await vaultFetch<VaultPage>('/api/admin/vault')
    phase.value = page.value.meta ? (key.value ? 'open' : 'master') : 'setup'
    if (key.value)
      await decryptAll()
  }
  catch (e: any) {
    if (e?.statusCode === 423 || e?.status === 423) {
      wipe(true)
      return
    }
    toast.error(errorText(e, 'Раздел не загрузился'))
    phase.value = 'locked'
  }
}

function startClock() {
  if (clockTimer)
    return
  clockTimer = setInterval(() => {
    now.value = Date.now()
    if (page.value && Date.parse(page.value.openUntil) <= now.value) {
      wipe(true)
      toast.info('Раздел «Пароли» закрылся: прошло 15 минут')
    }
  }, 1000)
}

onActivated(() => {
  session.value = sessionStorage.getItem(SESSION_KEY)
  startClock()
  loadPage()
})
onMounted(() => {
  session.value = sessionStorage.getItem(SESSION_KEY)
  startClock()
  loadPage()
})
function leave() {
  // Ключ и расшифрованное — только пока страница на экране
  wipe(false)
  page.value = null
  phase.value = 'checking'
  if (clockTimer)
    clearInterval(clockTimer)
  clockTimer = null
}
onDeactivated(leave)
onBeforeUnmount(leave)

const left = computed(() => {
  if (!page.value)
    return ''
  const s = Math.max(0, Math.round((Date.parse(page.value.openUntil) - now.value) / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
})

// ── дверь: «Открыть» → код из Telegram на дверце сейфа ───────────────────────

const GONE: Partial<Record<VaultUnlockStatus, string>> = {
  denied: 'Код погашен кнопкой «Это не я» в Telegram',
  expired: 'Код устарел — попросите новый',
  burned: 'Код сгорел: 5 неверных попыток — попросите новый',
  closed: 'Код больше не действует — попросите новый',
}

async function askOpen() {
  if (busy.value)
    return
  busy.value = true
  try {
    const r = await adminFetch<{ id: string, session: string, expiresAt: string }>('/api/admin/vault/unlock', { method: 'POST' })
    if (pollTimer)
      clearInterval(pollTimer)
    session.value = r.session
    requestId.value = r.id
    code.value = ''
    codeError.value = ''
    codeState.value = 'code'
    slam.value = false
    phase.value = 'waiting'
    const until = Date.parse(r.expiresAt)
    // Следим только за тем, что код погасили («Это не я») или он истёк
    pollTimer = setInterval(async () => {
      if (codeState.value !== 'code')
        return
      try {
        const s = await adminFetch<{ status: VaultUnlockStatus }>(`/api/admin/vault/unlock/${r.id}`, { headers: { 'x-vault-session': r.session } })
        if (s.status !== 'pending' && s.status !== 'approved' && GONE[s.status]) {
          wipe(true)
          toast.error(GONE[s.status]!)
        }
        else if (s.status === 'pending' && Date.now() > until + 5000) {
          wipe(true)
          toast.error(GONE.expired!)
        }
      }
      catch {}
    }, 3000)
  }
  catch (e) {
    toast.error(errorText(e, 'Не удалось попросить код'))
  }
  finally {
    busy.value = false
  }
}

async function submitCode(value: string) {
  if (!requestId.value || !session.value || codeState.value !== 'code')
    return
  codeState.value = 'checking'
  codeError.value = ''
  try {
    await adminFetch(`/api/admin/vault/unlock/${requestId.value}`, { method: 'POST', body: { code: value }, headers: { 'x-vault-session': session.value } })
    if (pollTimer)
      clearInterval(pollTimer)
    pollTimer = null
    sessionStorage.setItem(SESSION_KEY, session.value)
    codeState.value = 'open'
  }
  catch (e: any) {
    const status = e?.statusCode ?? e?.status
    if (status === 400 || status === 409) {
      codeError.value = errorText(e, 'Неверный код')
      codeState.value = 'wrong'
      setTimeout(() => {
        if (codeState.value === 'wrong') {
          code.value = ''
          codeState.value = 'code'
        }
      }, 650)
      return
    }
    if (status === 410 || status === 404) {
      wipe(true)
      toast.error(errorText(e, GONE.closed!))
      return
    }
    codeError.value = errorText(e, 'Не удалось проверить код')
    codeState.value = 'code'
  }
}

/** Дверца открылась — дальше мастер-пароль */
async function safeOpened() {
  await loadPage()
}

function cancelWait() {
  wipe(true)
}

async function closeVault() {
  try {
    await vaultFetch('/api/admin/vault/lock', { method: 'POST' })
  }
  catch {}
  wipe(true)
}

// ── замок: мастер-пароль ─────────────────────────────────────────────────────

const masterRepeat = ref('')
const masterUnderstood = ref(false)
const masterError = ref('')
const showMaster = ref(false)

async function setupMaster() {
  masterError.value = masterPasswordProblem(master.value, masterRepeat.value) ?? ''
  if (masterError.value || !masterUnderstood.value || busy.value)
    return
  busy.value = true
  try {
    const v = await createVault(master.value)
    await vaultFetch('/api/admin/vault/setup', { method: 'POST', body: v.meta })
    key.value = v.key
    masterRepeat.value = ''
    master.value = ''
    await loadPage()
    toast.success('Мастер-пароль задан. Запишите его на бумаге — восстановить нельзя')
  }
  catch (e) {
    toast.error(errorText(e, 'Мастер-пароль не сохранён'))
  }
  finally {
    busy.value = false
  }
}

async function enterMaster() {
  if (!page.value?.meta || !master.value || busy.value)
    return
  busy.value = true
  masterError.value = ''
  try {
    const k = await unlockVault(master.value, page.value.meta as VaultMeta)
    if (!k) {
      masterError.value = 'Неверный мастер-пароль'
      return
    }
    key.value = k
    master.value = ''
    await decryptAll()
    phase.value = 'open'
  }
  finally {
    busy.value = false
  }
}

async function decryptAll() {
  const k = key.value
  if (!k || !page.value)
    return
  entries.value = await Promise.all(page.value.items.map(async it => ({ id: it.id, updatedAt: it.updatedAt, entry: await openEntry(k, it) })))
}

// ── записи ───────────────────────────────────────────────────────────────────

const query = ref('')
const shown = computed(() => {
  const q = query.value.trim().toLowerCase()
  const list = entries.value.filter(e => !q || (e.entry && [e.entry.name, e.entry.url, e.entry.login].some(v => v.toLowerCase().includes(q))))
  return list.sort((a, b) => (a.entry?.name ?? '').localeCompare(b.entry?.name ?? '', 'ru'))
})
function toggleReveal(id: string) {
  const s = new Set(revealed.value)
  if (s.has(id))
    s.delete(id)
  else
    s.add(id)
  revealed.value = s
}

const form = reactive<VaultEntry>({ name: '', url: '', login: '', password: '', note: '' })
const showFormPassword = ref(false)
const confirmDelete = ref<string | null>(null)

function edit(id: string | null) {
  const e = id ? entries.value.find(x => x.id === id)?.entry : null
  Object.assign(form, e ?? { name: '', url: '', login: '', password: '', note: '' })
  showFormPassword.value = false
  editing.value = id ?? 'new'
}

async function saveEntry() {
  const k = key.value
  if (!k || busy.value)
    return
  const e = cleanEntry(form)
  if (!e.name) {
    toast.error('Укажите название')
    return
  }
  busy.value = true
  try {
    const c = await sealEntry(k, e)
    await vaultFetch('/api/admin/vault/items', { method: 'POST', body: { ...c, ...(editing.value !== 'new' ? { id: editing.value } : {}) } })
    editing.value = null
    await loadPage()
    toast.success('Сохранено')
  }
  catch (err) {
    toast.error(errorText(err, 'Не сохранилось'))
  }
  finally {
    busy.value = false
  }
}

async function removeEntry(id: string) {
  if (confirmDelete.value !== id) {
    confirmDelete.value = id
    return
  }
  confirmDelete.value = null
  try {
    await vaultFetch(`/api/admin/vault/items/${id}`, { method: 'DELETE' })
    editing.value = null
    await loadPage()
  }
  catch (e) {
    toast.error(errorText(e, 'Не удалилось'))
  }
}

async function copy(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(`${what} скопирован`)
  }
  catch {
    toast.error('Браузер не дал скопировать')
  }
}

const safeUrl = (u: string) => (/^https?:\/\//i.test(u) ? u : null)
</script>

<template>
  <div class="mx-auto flex w-full max-w-3xl flex-col gap-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h1 class="flex items-center gap-2 text-2xl font-semibold">
        <KeyRound class="size-6" /> Пароли
      </h1>
      <div v-if="page" class="flex items-center gap-2 text-sm text-muted-foreground">
        <span data-testid="vault-left">Закроется через {{ left }}</span>
        <Button size="sm" variant="outline" data-testid="vault-close" @click="closeVault">
          <Lock class="mr-1 size-4" /> Закрыть
        </Button>
      </div>
    </div>

    <Card class="py-0" data-testid="vault" :data-phase="phase">
      <CardContent class="p-5">
        <div v-if="phase === 'checking'" class="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 class="size-4 animate-spin" /> Проверяю…
        </div>

        <!-- Дверь: сейф -->
        <div v-else-if="phase === 'locked'" class="flex flex-col items-center gap-4 text-sm" data-testid="vault-locked">
          <AdminVaultSafe state="locked" model-value="" :slam="slam" />
          <div class="w-full max-w-md space-y-3">
            <p>Здесь хранятся пароли аккаунтов и секреты. Сейф открывается в два шага:</p>
            <ol class="list-decimal space-y-1 pl-5 text-muted-foreground">
              <li>Нажмите «Открыть» — бот пришлёт вам в Telegram код из 6 цифр. Введите его на дверце сейфа.</li>
              <li>Введите мастер-пароль. Пароли расшифровываются только в этом браузере.</li>
            </ol>
            <Button class="w-full sm:w-auto" :disabled="busy" data-testid="vault-open" @click="askOpen">
              {{ busy ? 'Прошу код…' : 'Открыть' }}
            </Button>
          </div>
        </div>

        <div v-else-if="phase === 'waiting'" class="flex flex-col items-center gap-4 text-sm" data-testid="vault-waiting">
          <AdminVaultSafe v-model="code" :state="codeState" @submit="submitCode" @opened="safeOpened" />
          <div class="w-full max-w-md space-y-3 text-center">
            <p v-if="codeState === 'open'" class="font-medium text-green-700" data-testid="vault-code-ok">
              Код верный — открываю…
            </p>
            <template v-else>
              <p>Бот прислал в Telegram код из 6 цифр — введите его на табло. Код действует 5 минут и подходит один раз.</p>
              <p v-if="codeError" class="text-destructive" data-testid="vault-code-error">
                {{ codeError }}
              </p>
              <div class="flex flex-wrap justify-center gap-2">
                <Button variant="outline" size="sm" :disabled="busy || codeState === 'checking'" data-testid="vault-code-again" @click="askOpen">
                  Прислать новый код
                </Button>
                <Button variant="ghost" size="sm" data-testid="vault-code-cancel" @click="cancelWait">
                  Отмена
                </Button>
              </div>
            </template>
          </div>
        </div>

        <!-- Мастер-пароль: первый раз -->
        <form v-else-if="phase === 'setup'" class="space-y-3 text-sm" data-testid="vault-setup" @submit.prevent="setupMaster">
          <p class="flex items-start gap-2 rounded-md bg-red-600/10 p-3 text-red-800">
            <ShieldAlert class="mt-0.5 size-4 shrink-0" />
            <span>Придумайте мастер-пароль. <b>Если его забыть, пароли не восстановить никак</b> — ни вам, ни разработчику. Запишите его на бумаге и храните дома.</span>
          </p>
          <Input v-model="master" :type="showMaster ? 'text' : 'password'" autocomplete="new-password" :placeholder="`Мастер-пароль, не короче ${VAULT_MIN_PASSWORD} символов`" data-testid="vault-master" />
          <Input v-model="masterRepeat" :type="showMaster ? 'text' : 'password'" autocomplete="new-password" placeholder="Ещё раз" data-testid="vault-master-repeat" />
          <label class="flex items-center gap-2 text-xs text-muted-foreground">
            <input v-model="showMaster" type="checkbox"> показать
          </label>
          <label class="flex items-start gap-2">
            <input v-model="masterUnderstood" type="checkbox" class="mt-1" data-testid="vault-master-understood">
            <span>Я записал мастер-пароль и понимаю, что без него пароли не восстановить</span>
          </label>
          <p v-if="masterError" class="text-destructive" data-testid="vault-master-error">
            {{ masterError }}
          </p>
          <Button type="submit" :disabled="busy || !masterUnderstood" data-testid="vault-master-save">
            {{ busy ? 'Шифрую…' : 'Задать мастер-пароль' }}
          </Button>
        </form>

        <!-- Мастер-пароль: вход -->
        <form v-else-if="phase === 'master'" class="space-y-3 text-sm" data-testid="vault-master-form" @submit.prevent="enterMaster">
          <p>Раздел открыт. Введите мастер-пароль:</p>
          <div class="flex flex-wrap gap-2">
            <Input v-model="master" type="password" autocomplete="current-password" class="min-w-0 flex-1" placeholder="Мастер-пароль" data-testid="vault-master" />
            <Button type="submit" :disabled="busy || !master" data-testid="vault-master-enter">
              {{ busy ? 'Проверяю…' : 'Войти' }}
            </Button>
          </div>
          <p v-if="masterError" class="text-destructive" data-testid="vault-master-error">
            {{ masterError }}
          </p>
        </form>

        <!-- Записи -->
        <div v-else-if="phase === 'open'" class="space-y-3" data-testid="vault-open-list">
          <div class="flex flex-wrap gap-2">
            <div class="relative min-w-0 flex-1">
              <Search class="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input v-model="query" class="pl-8" placeholder="Поиск по названию, сайту, логину" data-testid="vault-search" />
            </div>
            <Button v-if="editing !== 'new'" data-testid="vault-add" @click="edit(null)">
              <Plus class="mr-1 size-4" /> Добавить
            </Button>
          </div>

          <template v-for="row in [...(editing === 'new' ? [null] : []), ...shown]" :key="row?.id ?? 'new'">
            <!-- форма -->
            <form v-if="(!row && editing === 'new') || (row && editing === row.id)" class="grid gap-2 rounded-lg border p-3 text-sm sm:grid-cols-2" data-testid="vault-form" @submit.prevent="saveEntry">
              <label class="text-xs sm:col-span-2">Название
                <Input v-model="form.name" class="mt-1 h-9" maxlength="200" placeholder="Google, GitHub, Vercel…" data-testid="vault-f-name" />
              </label>
              <label class="text-xs">Сайт
                <Input v-model="form.url" class="mt-1 h-9" maxlength="500" placeholder="https://" data-testid="vault-f-url" />
              </label>
              <label class="text-xs">Логин
                <Input v-model="form.login" class="mt-1 h-9" maxlength="300" autocomplete="off" data-testid="vault-f-login" />
              </label>
              <label class="text-xs sm:col-span-2">Пароль
                <div class="mt-1 flex gap-1">
                  <Input v-model="form.password" :type="showFormPassword ? 'text' : 'password'" class="h-9 min-w-0 flex-1" autocomplete="new-password" data-testid="vault-f-password" />
                  <Button type="button" size="icon" variant="outline" class="size-9 shrink-0" :aria-label="showFormPassword ? 'Скрыть пароль' : 'Показать пароль'" @click="showFormPassword = !showFormPassword">
                    <component :is="showFormPassword ? EyeOff : Eye" class="size-4" />
                  </Button>
                  <Button type="button" size="icon" variant="outline" class="size-9 shrink-0" aria-label="Придумать пароль" title="Придумать надёжный пароль" data-testid="vault-f-generate" @click="form.password = generatePassword(); showFormPassword = true">
                    <Wand2 class="size-4" />
                  </Button>
                </div>
              </label>
              <label class="text-xs sm:col-span-2">Заметка — резервные коды, секретные вопросы, ключи API
                <Textarea v-model="form.note" class="mt-1 min-h-20 font-mono text-xs" maxlength="20000" data-testid="vault-f-note" />
              </label>
              <div class="flex flex-wrap gap-2 sm:col-span-2">
                <Button type="submit" size="sm" :disabled="busy" data-testid="vault-f-save">
                  {{ busy ? 'Шифрую…' : 'Сохранить' }}
                </Button>
                <Button type="button" size="sm" variant="ghost" @click="editing = null">
                  Отмена
                </Button>
                <Button v-if="row" type="button" size="sm" variant="ghost" class="ml-auto text-destructive" data-testid="vault-f-delete" @click="removeEntry(row.id)">
                  <Trash2 class="mr-1 size-4" /> {{ confirmDelete === row.id ? 'Точно удалить?' : 'Удалить' }}
                </Button>
              </div>
            </form>

            <!-- запись -->
            <div v-else-if="row" class="rounded-lg border p-3 text-sm" data-testid="vault-item" :data-name="row.entry?.name">
              <template v-if="row.entry">
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0">
                    <p class="font-medium break-words">
                      {{ row.entry.name }}
                    </p>
                    <a v-if="safeUrl(row.entry.url)" :href="safeUrl(row.entry.url)!" target="_blank" rel="noopener noreferrer" class="text-xs break-all text-primary underline">{{ row.entry.url }}</a>
                    <span v-else-if="row.entry.url" class="text-xs break-all text-muted-foreground">{{ row.entry.url }}</span>
                  </div>
                  <button type="button" class="shrink-0 rounded p-1 text-muted-foreground hover:text-foreground" :aria-label="`Изменить ${row.entry.name}`" data-testid="vault-edit" @click="edit(row.id)">
                    <Pencil class="size-4" />
                  </button>
                </div>
                <div class="mt-2 flex min-w-0 flex-col gap-1">
                  <div v-if="row.entry.login" class="flex items-center gap-2">
                    <span class="w-14 shrink-0 text-xs text-muted-foreground">Логин</span>
                    <span class="min-w-0 flex-1 truncate" data-testid="vault-login">{{ row.entry.login }}</span>
                    <button type="button" class="rounded p-1 text-muted-foreground hover:text-foreground" aria-label="Скопировать логин" @click="copy(row.entry.login, 'Логин')">
                      <Copy class="size-4" />
                    </button>
                  </div>
                  <div v-if="row.entry.password" class="flex items-center gap-2">
                    <span class="w-14 shrink-0 text-xs text-muted-foreground">Пароль</span>
                    <span class="min-w-0 flex-1 font-mono" :class="revealed.has(row.id) ? 'break-all' : 'truncate'" data-testid="vault-password">{{ revealed.has(row.id) ? row.entry.password : '••••••••••' }}</span>
                    <button type="button" class="rounded p-1 text-muted-foreground hover:text-foreground" :aria-label="revealed.has(row.id) ? 'Скрыть пароль' : 'Показать пароль'" data-testid="vault-reveal" @click="toggleReveal(row.id)">
                      <component :is="revealed.has(row.id) ? EyeOff : Eye" class="size-4" />
                    </button>
                    <button type="button" class="rounded p-1 text-muted-foreground hover:text-foreground" aria-label="Скопировать пароль" data-testid="vault-copy-password" @click="copy(row.entry.password, 'Пароль')">
                      <Copy class="size-4" />
                    </button>
                  </div>
                  <p v-if="row.entry.note && revealed.has(row.id)" class="mt-1 rounded bg-muted p-2 font-mono text-xs break-words whitespace-pre-wrap" data-testid="vault-note">
                    {{ row.entry.note }}
                  </p>
                  <p v-else-if="row.entry.note" class="text-xs text-muted-foreground">
                    Есть заметка — откройте глазом
                  </p>
                </div>
              </template>
              <p v-else class="text-destructive" data-testid="vault-broken">
                Запись не расшифровалась — она испорчена или сохранена другим мастер-паролем.
              </p>
            </div>
          </template>

          <p v-if="!entries.length && editing !== 'new'" class="text-sm text-muted-foreground" data-testid="vault-empty">
            Пока пусто. Нажмите «Добавить».
          </p>
          <p v-else-if="!shown.length && query" class="text-sm text-muted-foreground">
            Ничего не нашлось.
          </p>
        </div>
      </CardContent>
    </Card>

    <p class="text-xs text-muted-foreground">
      Пароли шифруются в браузере мастер-паролем, на сервер уходит только шифр. Раздел закрывается сам через 15 минут и когда вы уходите со страницы.
    </p>
  </div>
</template>
