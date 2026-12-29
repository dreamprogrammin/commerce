/** Замок админки — utils/adminAccess.ts. */
export default defineNuxtRouteMiddleware(async (to) => {
  if (!isAdminRoute(to))
    return

  if (import.meta.server) {
    if (!adminOpenByCookies(useRequestHeaders(['cookie']).cookie))
      return navigateTo(adminLoginPath(to.fullPath))
    return
  }

  // Страница пришла с сервера: уводить до гидратации нельзя, разметка не
  // совпадёт. Сразу после неё проверит plugins/admin-access.client.ts
  const nuxtApp = useNuxtApp()
  if (nuxtApp.isHydrating && nuxtApp.payload.serverRendered)
    return

  const { adminVerdict } = await import('@/composables/admin/adminVerdict')
  if (await adminVerdict() !== 'admin')
    return navigateTo(adminLoginPath(to.fullPath))
})
