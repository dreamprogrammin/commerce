<script setup lang="ts">
/**
 * «Вход» (29.12.2026). Сюда уводит замок админки (utils/adminAccess.ts), и
 * сюда же приходят по набранному `/login`. Сам вход — прежнее окно с Google.
 */
import type { AdminVerdict } from '@/composables/admin/adminVerdict'
import { pageShell } from '@/lib/shell'
import { useModalStore } from '@/stores/modal/useModalStore'

definePageMeta({ layout: 'shell', shell: pageShell })
useSeoMeta({ title: 'Вход — Ухтышка' })

const nuxtApp = useNuxtApp()
const route = useRoute()
const supabase = useSupabaseClient()
const user = useSupabaseUser()
const modalStore = useModalStore()

const next = computed(() => adminReturnPath(route.query.next))

// Кук входа нет — сервер сразу рисует кнопку, а не «Проверяем вход»
const guest = useState('login-guest', () => import.meta.server && !hasSessionCookie(useRequestHeaders(['cookie']).cookie))
const state = ref<AdminVerdict | 'checking'>(guest.value && (import.meta.server || nuxtApp.isHydrating) ? 'guest' : 'checking')

const view = computed(() => {
  switch (state.value) {
    case 'checking':
      return { icon: 'lucide:loader-circle', title: 'Проверяем вход…', text: 'Это займёт секунду.' }
    case 'unknown':
      return { icon: 'lucide:wifi-off', title: 'Не получилось проверить вход', text: 'Похоже, пропала связь. Проверьте интернет и попробуйте ещё раз.', button: 'Повторить' }
    case 'customer':
      return { icon: 'lucide:lock', title: 'Сюда можно только администратору', text: `${user.value?.email ? `Вы вошли как ${user.value.email}. ` : ''}Этому аккаунту админка не открывается.`, button: 'Войти под другим аккаунтом' }
    default:
      return next.value
        ? { icon: 'lucide:lock', title: 'Вход в админку', text: 'Она открывается только администратору магазина.', button: 'Войти' }
        : { icon: 'lucide:circle-user-round', title: 'Вход', text: 'Откроются ваши заказы и бонусы.', button: 'Войти' }
  }
})

// Страницы удерживаются и в фоне продолжают следить за входом: увести с чужой
// страницы «Вход» не должен
let open = false

async function check() {
  const { adminVerdict } = await import('@/composables/admin/adminVerdict')
  const verdict = await adminVerdict()
  if (!open)
    return
  // Часть адреса после «#» (закладка Kaspi) сервер в `next` не видит — её
  // переносит сюда сам браузер
  const tail = next.value?.includes('#') || route.hash.includes('access_token=') ? '' : route.hash
  const to = next.value && next.value + tail
  if (verdict === 'admin')
    return navigateTo(to ?? '/', { replace: true })
  if (verdict === 'customer' && !to)
    return navigateTo('/', { replace: true })
  // Только гостю: вошедшего покупателя иначе вернуло бы сюда с любой страницы
  keepAdminReturn(verdict === 'guest' ? to : null)
  state.value = verdict
}

function enter() {
  if (open)
    return
  open = true
  void check()
}
function leave() {
  open = false
  keepAdminReturn(null)
}
onMounted(enter)
onActivated(enter)
onDeactivated(leave)
onBeforeUnmount(leave)
watch(() => user.value?.id, () => open && check())

async function act() {
  if (state.value === 'unknown') {
    state.value = 'checking'
    return check()
  }
  // Выйти только в этом браузере: на других устройствах вход остаётся
  if (state.value === 'customer')
    await supabase.auth.signOut({ scope: 'local' })
  modalStore.openLoginModal()
}
</script>

<template>
  <AuthInvite v-bind="view" testid="login-button" @act="act" />
</template>
