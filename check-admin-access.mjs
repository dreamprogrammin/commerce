/**
 * Страж замка админки (29.12.2026). Владелец: «админка только для пользователя
 * у которой роль админ».
 *
 *  1) сервер: каждую страницу из pages/admin отдаёт только браузеру с
 *     подтверждённым администратором, остальным — «Вход»;
 *  2) гость: «Вход в админку», заготовка не мелькает, ни одного запроса к
 *     /api/admin; чужой адрес в `next` никуда не уводит;
 *  3) покупатель: «Сюда можно только администратору» — и по адресу, и переходом
 *     внутри сайта; с других страниц его туда не затягивает;
 *  4) администратор: первый раз — через проверку на «Входе», дальше сразу;
 *     касса тоже; после входа — возврат туда, куда шёл, вместе с тем, что
 *     после «#»;
 *  5) вышел — на главную, а во второй вкладке — «Вход»; сняли роль — закрылась
 *     после перезагрузки; вернули — открылась;
 *  6) нет связи: незнакомому — «Повторить», открытую админку не закрывает;
 *  7) личный кабинет: гостю — «Войти» вместо вечной «Проверки авторизации»,
 *     «Избранное» открыто и ему;
 *  8) 390: «Вход» не шире экрана.
 *
 * Правит только местную базу и убирает за собой.
 *
 *   node check-admin-access.mjs --base=http://localhost:3142 [--shots=<папка>]
 */
import { readdirSync } from 'node:fs'
import process from 'node:process'
import { createServerClient } from '@supabase/ssr'
import { chromium } from 'playwright'

const arg = name => process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3)
const BASE = arg('base') || 'http://localhost:3142'
const SHOTS = arg('shots')
const SUPA = 'http://127.0.0.1:54321'
// Стандартные демо-ключи локального Supabase — публичные
const SERVICE = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU'
const ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0'
const H = { 'apikey': SERVICE, 'Authorization': `Bearer ${SERVICE}`, 'Content-Type': 'application/json' }
const PASSWORD = 'ProbaPassword123!'

if (!/localhost|127\.0\.0\.1/.test(BASE))
  throw new Error('Только локальный стенд: страж правит базу')

const fails = []
function check(ok, text) {
  console.log(`${ok ? '  ok  ' : ' ПРОВАЛ '} ${text}`)
  if (!ok)
    fails.push(text)
}
async function api(path, method = 'GET', body, as) {
  const res = await fetch(`${SUPA}${path}`, { method, headers: { ...H, ...(as ? { apikey: ANON, Authorization: `Bearer ${as}` } : {}), Prefer: 'return=representation' }, body: body && JSON.stringify(body) })
  const text = await res.text()
  if (!res.ok)
    throw new Error(`${method} ${path.split('?')[0]}: ${res.status} ${text.slice(0, 160)}`)
  return text ? JSON.parse(text) : null
}

/** Все страницы админки — из папки, чтобы новая не осталась без проверки. */
function adminPages(dir = 'pages/admin', path = '/admin') {
  return readdirSync(dir, { withFileTypes: true }).flatMap((f) => {
    if (f.isDirectory())
      return adminPages(`${dir}/${f.name}`, `${path}/${f.name}`)
    const name = f.name.replace(/\.vue$/, '')
    return [(name === 'index' ? path : `${path}/${name}`).replace(/\[[^\]]+\]/g, '1')]
  })
}

let count = 0
async function person(role) {
  const email = `proba-zamok-${role}-${Date.now()}-${++count}@example.com`
  const user = await api('/auth/v1/admin/users', 'POST', { email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: `Проба ${role}` } })
  // Профиль заводит триггер
  for (let i = 0; i < 20 && !(await api(`/rest/v1/profiles?id=eq.${user.id}&select=id`)).length; i++)
    await new Promise(r => setTimeout(r, 100))
  await setRole(user.id, role)
  const jar = []
  const ssr = createServerClient(SUPA, ANON, { cookieOptions: { name: 'sb-127-auth-token' }, cookies: { getAll: () => [], setAll: l => jar.push(...l) } })
  const { error } = await ssr.auth.signInWithPassword({ email, password: PASSWORD })
  if (error)
    throw error
  return { id: user.id, email, cookies: jar.map(c => ({ name: c.name, value: c.value, domain: 'localhost', path: '/' })) }
}
/**
 * Роль меняет только администратор: триггер базы не пускает и служебный ключ.
 * Входим за него по ссылке, а не паролем: смена пароля гасит его входы, и
 * стражи, идущие рядом, падают.
 */
let chief
async function setRole(id, role) {
  chief ??= (async () => {
    const [boss] = await api('/rest/v1/profiles?select=id&role=eq.admin&limit=1')
    const { email } = await api(`/auth/v1/admin/users/${boss.id}`)
    const { hashed_token } = await api('/auth/v1/admin/generate_link', 'POST', { type: 'magiclink', email })
    return (await api('/auth/v1/verify', 'POST', { type: 'magiclink', token_hash: hashed_token })).access_token
  })()
  if (role !== 'user' || (await api(`/rest/v1/profiles?id=eq.${id}&select=role`))[0].role !== 'user')
    await api(`/rest/v1/profiles?id=eq.${id}`, 'PATCH', { role }, await chief)
}

const browser = await chromium.launch()
/** Окно с дозором: заготовка админки не должна появиться в разметке ни на миг. */
async function open(who, [width, height] = [1366, 900]) {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' })
  if (who)
    await ctx.addCookies(who.cookies)
  ctx.setDefaultTimeout(15000)
  await ctx.addInitScript(() => {
    const look = () => {
      if (document.querySelector('[data-testid=admin-sidebar], [data-testid=admin-bottom-bar]'))
        window.sawAdmin = true
    }
    new MutationObserver(look).observe(document, { childList: true, subtree: true })
    document.addEventListener('DOMContentLoaded', look)
  })
  return ctx
}
async function visit(ctx, path) {
  const page = await ctx.newPage()
  page.errors = []
  page.adminCalls = []
  page.on('pageerror', e => page.errors.push(e.message))
  page.on('console', m => /hydrat/i.test(m.text()) && page.errors.push(m.text().slice(0, 200)))
  page.on('request', r => new URL(r.url()).pathname.startsWith('/api/admin') && page.adminCalls.push(new URL(r.url()).pathname))
  await go(page, path)
  return page
}
async function go(page, path) {
  await page.goto(`${BASE}${path}`, { waitUntil: 'load' })
  await page.waitForFunction(() => document.querySelector('#__nuxt')?.__vue_app__?.config.globalProperties.$nuxt?.isHydrating === false)
}
const where = page => decodeURIComponent(new URL(page.url()).pathname + new URL(page.url()).search + new URL(page.url()).hash)
const until = (page, fn, arg, timeout = 8000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false)
const at = (page, path, timeout) => until(page, p => location.pathname === p, path, timeout)
const sees = (page, text, timeout = 8000) => page.getByText(text).first().waitFor({ timeout }).then(() => true, () => false)
/**
 * Вход кнопкой Google. Своё — всё настоящее: кнопка, уход со страницы, возврат
 * на главную с кодом, обмен кода на сессию. Google и обмен отвечают заглушкой:
 * сессия берётся по паролю.
 */
async function google(ctx, page, who) {
  await ctx.route(/\/auth\/v1\/authorize/, (route) => {
    const back = new URL(new URL(route.request().url()).searchParams.get('redirect_to'))
    back.searchParams.set('code', 'proba')
    return route.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(back.href)})</script>` })
  })
  await ctx.route(/\/auth\/v1\/token\?grant_type=pkce/, async route => route.fulfill({
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify(await api('/auth/v1/token?grant_type=password', 'POST', { email: who.email, password: PASSWORD })),
  }))
  await page.getByTestId('login-button').click()
  await page.getByRole('button', { name: /Google/ }).first().click()
}
/** Вход, не уходя со страницы. Не setSession: он ждёт сам себя 5 секунд. */
const signIn = (page, who) => page.evaluate(async ([email, password]) => (await document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$nuxt.$supabase.client.auth.signInWithPassword({ email, password })).error?.message, [who.email, PASSWORD])
const marked = page => page.evaluate(() => document.cookie.includes('uhti-admin=1'))
/** Переход внутри сайта, как по ссылке. */
const push = (page, path) => page.evaluate(p => void document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$router.push(p), path)
async function shot(page, name) {
  if (SHOTS)
    await page.screenshot({ path: `${SHOTS}/zamok-${name}.png` })
}

/* У каждой части свои люди и свои окна, поэтому идут все вместе */
async function server() {
  const admin = await person('admin')
  const pages = adminPages()
  const head = (path, cookie) => fetch(`${BASE}${path}`, { redirect: 'manual', headers: cookie ? { cookie } : {} }).then(async r => ({ path, status: r.status, to: decodeURIComponent(r.headers.get('location') ?? ''), html: r.status === 200 ? await r.text() : '' }))
  const session = admin.cookies.map(c => `${c.name}=${c.value}`).join('; ')
  const closed = r => r.status === 302 && r.to.startsWith('/login?next=/admin')
  const [guest, signed, verifier, confirmed] = await Promise.all([
    Promise.all(pages.map(p => head(p))),
    Promise.all(pages.map(p => head(p, session))),
    head('/admin', 'sb-127-auth-token-code-verifier=1; uhti-admin=1'),
    Promise.all(['/admin', '/admin/pos', '/admin/banners', '/admin/sales'].map(p => head(p, `${session}; uhti-admin=1`))),
  ])
  const open = guest.filter(r => !closed(r)).map(r => `${r.path} ${r.status}`)
  check(pages.length > 45 && !open.length, `гостю сервер не отдаёт ни одной из ${pages.length} страниц админки${open.length ? ` — открыты: ${open.length}, ${open.slice(0, 4).join(', ')}` : ''}`)
  const openSigned = signed.filter(r => !closed(r)).map(r => r.path)
  check(!openSigned.length, `вошедшему без подтверждения — тоже ни одной${openSigned.length ? ` — открыты: ${openSigned.length}` : ''}`)
  check(closed(verifier), 'начатый, но не законченный вход — это ещё не вход')
  check(confirmed.every(r => r.status === 200), `подтверждённому администратору — сразу, без лишнего круга: ${confirmed.map(r => r.status).join(', ')}`)
  const upper = await head('/ADMIN/banners?tab=1')
  check(closed({ ...upper, to: upper.to.toLowerCase() }), `«/ADMIN» большими буквами — та же дверь (${upper.status})`)
}

async function guest() {
  const admin = await person('admin')
  const ctx = await open(null)
  const page = await visit(ctx, '/admin/banners?tab=old')
  check(where(page) === '/login?next=/admin/banners?tab=old', `гость на «Входе»: ${where(page)}`)
  check(await sees(page, 'Вход в админку'), 'написано «Вход в админку»')
  await page.waitForTimeout(700)
  check(!await page.evaluate(() => window.sawAdmin) && !page.adminCalls.length, `заготовка не мелькнула, запросов к админке ${page.adminCalls.length}`)
  await shot(page, 'gost')
  await page.getByTestId('login-button').click().catch(() => {})
  check(await sees(page, 'Мы не получаем доступ к вашему паролю'), '«Войти» открывает окно входа')
  check(!page.errors.length, `без ошибок${page.errors.length ? ` — ${page.errors[0]}` : ''}`)

  await push(page, '/')
  await at(page, '/')
  await push(page, '/admin/sales')
  check(await at(page, '/login') && where(page) === '/login?next=/admin/sales', `переходом внутри сайта — туда же: ${where(page)}`)

  // Чужой адрес в ссылке: после входа — не на него
  await go(page, `/login?next=${encodeURIComponent('https://example.com/admin')}`)
  await signIn(page, admin)
  check(await at(page, '/') && page.url().startsWith(BASE), `чужой адрес после входа не открылся: ${page.url().slice(0, 60)}`)
  await ctx.close()
}

async function customer() {
  const buyer = await person('user')
  const ctx = await open(buyer)
  const page = await visit(ctx, '/admin')
  check(await sees(page, 'Сюда можно только администратору'), 'покупатель: «Сюда можно только администратору»')
  check(await sees(page, buyer.email), 'подписано, под каким аккаунтом вошли')
  check(!await page.evaluate(() => window.sawAdmin) && !page.adminCalls.length, 'заготовка не мелькнула и покупателю')
  await shot(page, 'pokupatel')
  await go(page, '/terms')
  await page.waitForTimeout(1200)
  check(where(page) === '/terms' && !await marked(page), `набрал другую страницу — там и остался: ${where(page)}`)
  await push(page, '/admin/users')
  check(await at(page, '/login') && await sees(page, 'Сюда можно только администратору'), 'переходом внутри сайта — тоже')
  await page.getByTestId('login-button').click().catch(() => {})
  check(await sees(page, 'Вход в админку') && await sees(page, 'Мы не получаем доступ к вашему паролю'), '«Войти под другим аккаунтом» выходит и открывает вход')
  check(!page.errors.length, `без ошибок${page.errors.length ? ` — ${page.errors[0]}` : ''}`)
  await ctx.close()
}

async function owner() {
  const admin = await person('admin')
  const ctx = await open(admin)
  const page = await visit(ctx, '/admin/banners')
  check(await sees(page, 'Баннеры на главной') && where(page) === '/admin/banners', `администратор, первый раз в этом браузере: страница открылась (${where(page)})`)
  await until(page, () => document.cookie.includes('uhti-admin=1'))
  const straight = await page.goto(`${BASE}/admin/banners`, { waitUntil: 'load' })
  check(!straight.request().redirectedFrom() && await sees(page, 'Баннеры на главной'), 'второй раз — сразу, без «Входа»')
  await page.waitForTimeout(1500)
  check(where(page) === '/admin/banners' && !page.errors.length, `и осталась открытой: ${where(page)}${page.errors.length ? ` — ${page.errors[0]}` : ''}`)
  await push(page, '/admin/pos')
  check(await at(page, '/admin/pos'), 'касса открывается')
  await push(page, '/')
  await at(page, '/')
  await push(page, '/admin')
  check(await at(page, '/admin') && await sees(page, 'Панель администратора'), 'с главной — внутрь, без остановки на «Входе»')

  const back = await open(null)
  const tab = await visit(back, '/admin/kaspi?topic=1#kaspi=proba')
  check(await sees(tab, 'Вход в админку'), 'без входа с «#» в адресе — «Вход»')
  await google(back, tab, admin)
  check(await at(tab, '/admin/kaspi', 15000) && where(tab).startsWith('/admin/kaspi?topic=1'), `после входа через Google — туда, куда шёл: ${where(tab)}`)
  await go(tab, '/')
  await tab.waitForTimeout(1200)
  check(await at(tab, '/', 100), 'второй раз с главной никуда не уводит')

  // Вход в этой же вкладке, без ухода на Google
  const same = await open(null)
  const here = await visit(same, '/admin/promotions')
  await signIn(here, admin)
  check(await at(here, '/admin/promotions'), 'вошёл, не уходя с «Входа», — страница открылась')
  await Promise.all([ctx.close(), back.close(), same.close()])
}

async function leaving() {
  const boss = await person('admin')
  const ctx = await open(boss)
  const [one, two] = await Promise.all([visit(ctx, '/admin/sales'), visit(ctx, '/admin/reviews')])
  await Promise.all([sees(one, 'Продажи'), sees(two, 'Отзывы')])
  await one.getByRole('button', { name: 'Выйти' }).first().click()
  check(await at(one, '/'), `вышел — на главную: ${where(one)}`)
  check(await at(two, '/login') && await sees(two, 'Вход в админку') && where(two) === '/login?next=/admin/reviews', `и во второй вкладке админка закрылась: ${where(two)}`)
  await one.waitForTimeout(800)
  check(await at(one, '/', 100) && !await marked(one), 'на «Вход» после выхода не уводит, отметка снята')
  await go(one, '/admin/sales')
  check(await at(one, '/login') && await sees(one, 'Вход в админку'), 'снова в админку — только через вход')
  await ctx.close()

  // Роль сняли и вернули
  const was = await person('admin')
  const role = await open(was)
  const page = await visit(role, '/admin/sales')
  await until(page, () => JSON.parse(localStorage.getItem('profile-store') ?? '{}').profile?.role === 'admin')
  await setRole(was.id, 'user')
  await go(page, '/admin/sales')
  check(await at(page, '/login') && await sees(page, 'Сюда можно только администратору'), 'роль сняли — после перезагрузки закрыто')
  await setRole(was.id, 'admin')
  await go(page, '/admin/sales')
  check(await at(page, '/admin/sales') && await sees(page, 'Список всех продаж'), 'роль вернули — снова открыто')
  await role.close()
}

async function offline() {
  const admin = await person('admin')
  const ctx = await open(admin)
  let down = true
  await ctx.route(/\/rest\/v1\/profiles/, route => down ? route.abort() : route.continue())
  const page = await visit(ctx, '/')
  await push(page, '/admin/sales')
  check(await sees(page, 'Не получилось проверить вход', 25000), 'нет связи — так и сказано')
  await shot(page, 'svyaz')
  down = false
  await page.getByTestId('login-button').click().catch(() => {})
  check(await at(page, '/admin/sales'), '«Повторить» — открылось')
  await until(page, () => JSON.parse(localStorage.getItem('profile-store') ?? '{}').profile?.role === 'admin')
  down = true
  await push(page, '/admin/reviews')
  check(await at(page, '/admin/reviews'), 'связь пропала посреди работы — админку не закрывает')
  await ctx.close()
}

async function cabinet() {
  const ctx = await open(null, [390, 844])
  const page = await visit(ctx, '/profile')
  check(await sees(page, 'Войдите, чтобы открыть профиль'), 'кабинет гостю: «Войдите», а не вечная проверка')
  check(await page.getByText('Проверка авторизации').count() === 0, 'крутилки больше нет')
  await shot(page, 'kabinet-390')
  await page.getByTestId('profile-login').click().catch(() => {})
  check(await sees(page, 'Мы не получаем доступ к вашему паролю'), 'кнопка открывает окно входа')
  await go(page, '/profile/wishlist')
  check(await page.getByRole('heading', { name: 'Избранное' }).isVisible() && await page.getByText('Войдите, чтобы открыть профиль').count() === 0, '«Избранное» открыто и гостю')

  await go(page, '/admin')
  await sees(page, 'Вход в админку')
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '390: «Вход» не шире экрана')
  await shot(page, 'gost-390')
  check(!page.errors.length, `без ошибок${page.errors.length ? ` — ${page.errors[0]}` : ''}`)
  await ctx.close()

  const own = await open(await person('user'))
  const mine = await visit(own, '/profile')
  await until(mine, () => !document.body.textContent.includes('Проверка авторизации'))
  check(await mine.getByText('Войдите, чтобы открыть профиль').count() === 0 && await mine.locator('aside').first().isVisible(), 'вошедшему кабинет открывается как раньше')
  await own.close()
}

try {
  const parts = [server, guest, customer, owner, leaving, offline, cabinet]
  const done = await Promise.allSettled(parts.map(fn => fn()))
  done.forEach((r, i) => r.status === 'rejected' && check(false, `${parts[i].name}: ${String(r.reason?.message ?? r.reason).slice(0, 300)}`))
}
finally {
  await browser.close()
  const left = (await api('/auth/v1/admin/users?per_page=1000')).users.filter(u => u.email?.startsWith('proba-zamok-'))
  await Promise.all(left.map(u => api(`/auth/v1/admin/users/${u.id}`, 'DELETE')))
}
console.log(fails.length ? `\n${fails.length} провалов` : '\nвсё зелёное')
process.exit(fails.length ? 1 : 0)
