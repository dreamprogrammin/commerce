import { useProfileStore } from '@/stores/core/profileStore'
import { useAuthStore } from '@/stores/core/useAuthStore'

/** Замок админки у открытой страницы — utils/adminAccess.ts. */
export default defineNuxtPlugin((nuxtApp) => {
  const router = useRouter()
  const user = useSupabaseUser()
  const authStore = useAuthStore()
  const profileStore = useProfileStore()

  // После монтирования вход уже известен: auth-init.client.ts дождался сессии
  nuxtApp.hook('app:mounted', () => {
    // Отметка для сервера. Профиль ещё не пришёл — роль неизвестна, не трогаем
    watch([user, () => profileStore.profile], ([who, profile]) => {
      if (who && profile?.id !== who.id)
        return
      const admin = !!who && profile?.role === 'admin'
      if (admin || document.cookie.includes(ADMIN_COOKIE))
        document.cookie = `${ADMIN_COOKIE}=1; path=/; samesite=lax; max-age=${admin ? 31536000 : 0}`
    }, { immediate: true })

    // Шёл в админку, вошёл через Google и вернулся на главную — ведём дальше.
    // Не администратора туда не пустит middleware
    if (router.currentRoute.value.path !== '/login') {
      const back = takeAdminReturn()
      if (back && user.value)
        void router.replace(back)
    }

    // Вход пропал или роль сняли, пока админка открыта, — на «Вход»
    watch([router.currentRoute, user, () => profileStore.profile?.role, () => authStore.signingOut], async () => {
      const open = () => isAdminRoute(router.currentRoute.value) && !authStore.signingOut
      if (!open())
        return
      const { adminVerdict } = await import('@/composables/admin/adminVerdict')
      const verdict = await adminVerdict()
      if ((verdict === 'guest' || verdict === 'customer') && open())
        await router.replace(adminLoginPath(router.currentRoute.value.fullPath))
    }, { immediate: true })
  })
})
