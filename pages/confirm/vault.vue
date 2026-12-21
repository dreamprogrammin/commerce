<script setup lang="ts">
import { KeyRound, Loader2, ShieldCheck, ShieldX } from 'lucide-vue-next'

definePageMeta({ layout: 'blank' })

/*
 * «Да, это я» для раздела «Пароли» (22.12.2026). Сюда ведёт кнопка из
 * сообщения бота. Входа не нужно: доказательство — сама ссылка, она одна,
 * на 5 минут и только в Telegram владельца. Открыть страницу ссылку не
 * тратит (Telegram открывает ссылки заранее для предпросмотра) — тратит
 * только нажатие кнопки.
 *
 * Как у входа по ссылке (pages/auth/magic.vue): без Referer, без индексации,
 * токен стирается из адреса сразу после чтения.
 */
useHead({
  title: 'Раздел «Пароли»',
  meta: [
    { name: 'referrer', content: 'no-referrer' },
    { name: 'robots', content: 'noindex, nofollow' },
  ],
})

const route = useRoute()
const link = ref('')
const state = ref<'loading' | 'ask' | 'busy' | 'approved' | 'denied' | 'gone'>('loading')
const info = ref<{ device: string, createdAt: string } | null>(null)
const errorText = (e: any) => e?.data?.message || e?.statusMessage || 'Не получилось'
const message = ref('')

const when = (iso: string) => new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Almaty', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))

onMounted(async () => {
  link.value = typeof route.query.t === 'string' ? route.query.t : ''
  history.replaceState(history.state, '', route.path)
  try {
    info.value = await $fetch('/api/vault-confirm', { query: { t: link.value } })
    state.value = 'ask'
  }
  catch (e) {
    message.value = errorText(e)
    state.value = 'gone'
  }
})

async function decide(approve: boolean) {
  state.value = 'busy'
  try {
    const r = await $fetch<{ status: 'approved' | 'denied' }>('/api/vault-confirm', { method: 'POST', body: { t: link.value, approve } })
    state.value = r.status
  }
  catch (e) {
    message.value = errorText(e)
    state.value = 'gone'
  }
}
</script>

<template>
  <main class="flex min-h-dvh items-center justify-center bg-muted/40 p-4">
    <div class="w-full max-w-sm rounded-2xl border bg-background p-6 shadow-sm" data-testid="vault-confirm" :data-state="state">
      <div class="mb-4 flex items-center gap-3">
        <span class="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <KeyRound class="size-5" />
        </span>
        <h1 class="text-lg font-semibold">
          Раздел «Пароли»
        </h1>
      </div>

      <div v-if="state === 'loading'" class="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 class="size-4 animate-spin" /> Проверяю ссылку…
      </div>

      <template v-else-if="(state === 'ask' || state === 'busy') && info">
        <p class="text-sm">
          Открыть раздел на устройстве <span class="font-medium">{{ info.device }}</span>? Запрос в {{ when(info.createdAt) }}.
        </p>
        <p class="mt-2 text-sm text-muted-foreground">
          Раздел откроется на 15 минут только там, где нажали «Открыть». Если вы ничего не открывали — нажмите «Это не я».
        </p>
        <div class="mt-5 flex flex-col gap-2">
          <Button class="h-11" :disabled="state === 'busy'" data-testid="vault-confirm-yes" @click="decide(true)">
            Да, это я
          </Button>
          <Button variant="outline" class="h-11" :disabled="state === 'busy'" data-testid="vault-confirm-no" @click="decide(false)">
            Это не я
          </Button>
        </div>
      </template>

      <p v-else-if="state === 'approved'" class="flex items-start gap-2 text-sm" data-testid="vault-confirm-done">
        <ShieldCheck class="mt-0.5 size-5 shrink-0 text-green-700" />
        Готово — раздел открылся на том устройстве. Эту страницу можно закрыть.
      </p>
      <p v-else-if="state === 'denied'" class="flex items-start gap-2 text-sm" data-testid="vault-confirm-done">
        <ShieldX class="mt-0.5 size-5 shrink-0 text-red-700" />
        Отклонено — раздел не откроется. Если это были не вы, смените пароль Google: кто-то вошёл в админку под вами.
      </p>
      <p v-else class="text-sm text-muted-foreground" data-testid="vault-confirm-gone">
        {{ message }}
      </p>
    </div>
  </main>
</template>
