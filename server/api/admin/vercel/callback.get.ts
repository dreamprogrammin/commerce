/**
 * Возврат от Vercel после «Войти через Vercel» (19.12.2026) — Redirect URL
 * интеграции. Приходит переходом браузера, без Authorization: кто начал вход,
 * сайт узнаёт по своей подписанной куке (server/utils/vercelLoginState.ts), и
 * без неё к Vercel даже не идёт — код остаётся неистраченным.
 *
 * Удачно — человек уходит туда, куда просит Vercel (`next`: так Vercel
 * закрывает окно установки), а если адреса нет — в админку. Неудачно — в
 * админку с кодом ошибки, карточка Vercel его расшифрует.
 */
export default defineEventHandler(async (event) => {
  const q = getQuery(event)
  const here = getRequestURL(event, { xForwardedHost: true, xForwardedProto: true })
  setHeader(event, 'cache-control', 'no-store')
  const oauth = vercelOauth()
  const ticket = oauth ? openVercelLoginTicket(getCookie(event, VERCEL_LOGIN_COOKIE), oauth.clientSecret) : null
  const { maxAge: _, ...cookieOptions } = vercelLoginCookieOptions(here)
  deleteCookie(event, VERCEL_LOGIN_COOKIE, cookieOptions)
  const back = `${ticket?.back ?? here.origin}/admin/services`
  const fail = (code: string) => sendRedirect(event, `${back}?vercel_error=${code}`, 302)
  if (!oauth)
    return fail('config')
  if (q.error)
    return fail('denied')
  // Без куки к Vercel не идём. Пришедший state обязан совпасть; не пришёл — решает кука
  if (!ticket || !vercelStateOk(ticket.state, q.state))
    return fail('state')
  if (typeof q.code !== 'string' || !q.code)
    return fail('exchange')
  const db = serviceSupabase()
  // Кто начинал, должен быть администратором и сейчас
  const { data: profile } = await db.from('profiles').select('role').eq('id', ticket.admin).maybeSingle()
  if (profile?.role !== 'admin')
    return fail('state')
  try {
    const login = await vercelConnect(q.code, `${here.origin}${here.pathname}`)
    await vercelLoginSave(db, login, ticket.admin)
  }
  catch (e: any) {
    console.error('[vercel-login]', e?.message ?? e)
    return fail(e instanceof VercelLoginError ? e.code : 'save')
  }
  forgetVercelUsage()
  return sendRedirect(event, vercelNextUrl(q.next, vercelStubOrigin()) ?? `${back}?vercel=ok`, 302)
})
