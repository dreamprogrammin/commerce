/** Замок админки — utils/adminAccess.ts. */
export default defineNuxtRouteMiddleware(async (to, from) => {
  if (!isAdminRoute(to))
    return

  if (import.meta.server) {
    if (!adminOpenByCookies(useRequestHeaders(['cookie']).cookie))
      return navigateTo(adminLoginPath(to.fullPath))
    return
  }

  // Дальше проверит plugins/admin-access.client.ts, задерживать переход нельзя:
  //  — внутри админки: пока он ждёт, его отменяет закладка Kaspi;
  //  — страница пришла с сервера: до гидратации разметка не совпадёт
  const nuxtApp = useNuxtApp()
  if (isAdminRoute(from) || (nuxtApp.isHydrating && nuxtApp.payload.serverRendered))
    return

  const { adminVerdict } = await import('@/composables/admin/adminVerdict')
  if (await adminVerdict() !== 'admin')
    return navigateTo(adminLoginPath(to.fullPath))
})
