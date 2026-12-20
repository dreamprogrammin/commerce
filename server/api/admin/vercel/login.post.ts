/**
 * «Войти через Vercel» (19.12.2026): куда отправить администратора и кука, по
 * которой сайт узнает его, когда Vercel вернёт его на возврат
 * (callback.get.ts, server/utils/vercelLoginState.ts). since — когда вход
 * сохраняли в последний раз: по нему карточка поймёт, что новый уже пришёл.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const oauth = vercelOauth()
  if (!oauth)
    throw createError({ statusCode: 409, message: 'Вход через Vercel не настроен: нужны NUXT_VERCEL_CLIENT_ID, NUXT_VERCEL_CLIENT_SECRET и NUXT_VERCEL_INTEGRATION_SLUG' })
  const here = getRequestURL(event, { xForwardedHost: true, xForwardedProto: true })
  const since = (await vercelLogin(db))?.updatedAt ?? null
  const { state, cookie } = vercelLoginTicket(event.context.adminId, here.origin, oauth.clientSecret)
  setCookie(event, VERCEL_LOGIN_COOKIE, cookie, vercelLoginCookieOptions(here))
  setHeader(event, 'cache-control', 'no-store')
  return { url: vercelInstallUrl(oauth, state), since }
})
