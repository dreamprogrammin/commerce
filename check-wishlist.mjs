/**
 * Страж избранного (24.12.2026). Владелец: «агенты должны знать, какие товары
 * добавляются в корзину и в избранное, и я должен видеть, какие товары добавили
 * в избранное».
 *
 * Гость нажимает сердечко без входа → список в браузере и без имени в базе →
 * видит его на «Избранном» → входит, список переезжает в аккаунт. Владелец видит
 * товар на «Корзинах», роботы — числа. Администратор не считается.
 * Сам определяет, применена ли миграция `20261224130000_guest_wishlist`: без неё
 * всё, кроме подсчёта гостей, обязано работать.
 *
 *   SHOTS=<папка> node check-wishlist.mjs --base=http://localhost:3142
 */
import { execFileSync } from 'node:child_process'
import process from 'node:process'
import { chromium } from 'playwright'

const BASE = process.argv.find(a => a.startsWith('--base='))?.slice(7) || 'http://localhost:3142'
const SUPA = 'http://127.0.0.1:54321'
const DB_CONTAINER = 'supabase_db_gvsdevsvzgcivpphcuai'
// Стандартные демо-ключи локального Supabase — публичные
const SERVICE = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU'
const ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0'
const PASSWORD = 'ProbaPassword123!'
const SHOTS = process.env.SHOTS
const STAMP = Date.now()

if (!/localhost|127\.0\.0\.1/.test(BASE))
  throw new Error('Только локальный стенд: страж заводит пользователей, товары и избранное')

const fails = []
function check(ok, text) {
  console.log(`${ok ? '  ok  ' : ' ПРОВАЛ '} ${text}`)
  if (!ok)
    fails.push(text)
}
function psql(sql, vars = {}) {
  const args = ['exec', '-i', DB_CONTAINER, 'psql', '-U', 'postgres', '-X', '-q', '-At', '-F', '|', '-v', 'ON_ERROR_STOP=1']
  for (const [k, v] of Object.entries(vars))
    args.push('-v', `${k}=${v}`)
  return execFileSync('docker', args, { input: sql, encoding: 'utf8' }).trim()
}
const serviceHeaders = { 'apikey': SERVICE, 'Authorization': `Bearer ${SERVICE}`, 'Content-Type': 'application/json' }
async function createUser(email) {
  const res = await fetch(`${SUPA}/auth/v1/admin/users`, { method: 'POST', headers: serviceHeaders, body: JSON.stringify({ email, password: PASSWORD, email_confirm: true }) })
  const user = await res.json()
  if (!res.ok)
    throw new Error(`пользователь: ${user.msg ?? res.status}`)
  return user.id
}
async function tokenFor(email) {
  const res = await fetch(`${SUPA}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { 'apikey': ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD }) })
  return (await res.json()).access_token
}
const sp = t => (t ?? '').replace(/\s+/g, ' ').trim()

const emails = { admin: `probe-wish-admin-${STAMP}@example.com`, buyer: `probe-wish-buyer-${STAMP}@example.com` }
const users = []
const ids = { suppliers: [], products: [] }
const errors = []
const failed = []
const ready = psql(`SELECT to_regclass('public.guest_wishlist') IS NOT NULL;`) === 't'
const NAMES = ['Сердечкин мишка', 'Сердечкин кукла']
const guestIds = []

function seed() {
  ids.category = psql(`INSERT INTO public.categories (name, slug, href) VALUES ('Пробное избранное', :'s', :'h') RETURNING id;`, { s: `probe-wish-${STAMP}`, h: `/catalog/probe-wish-${STAMP}` }).split('\n')[0]
  for (const [i, n] of NAMES.entries())
    ids.products.push(psql(`INSERT INTO public.products (name, slug, price, category_id, is_active, stock_quantity, min_stock_level, restock_quantity, cost_price, sku) VALUES (:'n', :'s', 3990, :'c', true, :stock, 2, 6, 1500, :'sku') RETURNING id;`, { n, s: `probe-wish-${i}-${STAMP}`, c: ids.category, stock: i ? 30 : 1, sku: `WISH-${i}-${STAMP}` }).split('\n')[0])
  // Мишка: покупатель с именем и администратор (его не считаем)
  psql(`UPDATE public.profiles SET first_name = 'Пробная', last_name = 'Покупательница' WHERE id = :'b';
INSERT INTO public.wishlist (user_id, product_id) VALUES (:'b', :'p'), (:'a', :'p');
INSERT INTO public.server_carts (user_id, items, total_amount) VALUES (:'b', jsonb_build_array(jsonb_build_object('product_id', :'p', 'quantity', 2)), 7980) ON CONFLICT (user_id) DO UPDATE SET items = EXCLUDED.items;`, { a: users[0], b: users[1], p: ids.products[0] })
}

async function cleanup() {
  try {
    if (ready) {
      for (const g of guestIds)
        psql(`DELETE FROM public.guest_wishlist WHERE guest_id = :'g';`, { g })
    }
    for (const u of users)
      psql(`DELETE FROM public.server_carts WHERE user_id = :'u';`, { u })
    if (ids.category)
      psql(`DELETE FROM public.products WHERE category_id = :'c'; DELETE FROM public.categories WHERE id = :'c';`, { c: ids.category })
  }
  catch (e) {
    fails.push(`уборка: ${e.message}`)
  }
  for (const id of users)
    await fetch(`${SUPA}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: serviceHeaders }).catch(() => {})
}

async function main() {
  console.log(`стенд ${BASE}, миграция ${ready ? 'применена' : 'НЕ применена'}`)
  for (const e of [emails.admin, emails.buyer, `probe-wish-guest-${STAMP}@example.com`])
    users.push(await createUser(e))
  psql(`
SELECT tgname AS t FROM pg_trigger
WHERE tgrelid = 'public.profiles'::regclass AND tgfoid = 'public.protect_profile_role_update()'::regprocedure \\gset
BEGIN;
ALTER TABLE public.profiles DISABLE TRIGGER :"t";
UPDATE public.profiles SET role = 'admin' WHERE id = :'admin';
ALTER TABLE public.profiles ENABLE TRIGGER :"t";
COMMIT;
`, { admin: users[0] })
  seed()
  const [bear, doll] = ids.products
  const get = async (path, token, body) => {
    const res = await fetch(`${BASE}${path}`, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) })
    return { status: res.status, json: await res.json().catch(() => null) }
  }
  const [token, buyer] = await Promise.all([tokenFor(emails.admin), tokenFor(emails.buyer)])

  const browser = await chromium.launch()
  try {
    const open = async (width, height, storageState) => {
      const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: width < 500 ? 2 : 1, storageState })
      await ctx.addInitScript(() => localStorage.setItem('tg_modal_dismissed_at', String(Date.now())))
      const page = await ctx.newPage()
      page.on('pageerror', e => errors.push(`${width}: ${e.message}`))
      page.on('console', m => (m.type() === 'error' || /hydration/i.test(m.text())) && !m.text().startsWith('Failed to load resource') && !m.text().includes('[nuxt-gtag]') && errors.push(`${width}: ${m.text()}`))
      page.on('response', r => r.url().startsWith(`${BASE}/api/`) && r.status() >= 400 && failed.push(`${r.status()} ${r.url().replace(BASE, '').replace(/\?.*$/, '')}`))
      return { ctx, page }
    }
    const goto = async (page, path) => {
      await page.goto(`${BASE}${path}`, { waitUntil: 'load', timeout: 60000 })
      await page.waitForFunction(() => document.querySelector('#__nuxt')?.__vue_app__, null, { timeout: 30000 })
    }
    const login = (page, email) => page.evaluate(async ({ email, password }) => {
      const nuxt = document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$nuxt
      return (await nuxt.$supabase.client.auth.signInWithPassword({ email, password })).error?.message ?? null
    }, { email, password: PASSWORD })
    const stored = page => page.evaluate(() => JSON.parse(localStorage.getItem('uhti-wishlist-v1') ?? '{}'))
    const until = async (read, ok, ms = 12000) => {
      const end = Date.now() + ms
      let v = await read()
      while (!ok(v) && Date.now() < end) {
        await new Promise(r => setTimeout(r, 250))
        v = await read()
      }
      return v
    }
    const guestRows = id => ready && id ? psql(`SELECT product_id FROM public.guest_wishlist WHERE guest_id = :'g' ORDER BY product_id;`, { g: id }).split('\n').filter(Boolean) : []
    const noScroll = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

    console.log('\n== гость')
    const { ctx, page } = await open(390, 844)
    // Поиск, а не раздел: список разделов сервер держит в кеше, пробного там нет
    await goto(page, `/search?q=${encodeURIComponent('Сердечкин')}`)
    // Нажатие до гидратации пропало бы: ждём гостевую сессию
    const hearts = page.locator('button.pc-wish')
    await hearts.first().waitFor({ timeout: 30000 })
    await page.waitForLoadState('networkidle').catch(() => {})
    for (const n of NAMES)
      await page.locator('div', { has: page.locator('button.pc-wish'), hasText: n }).last().locator('button.pc-wish').click()
    const red = p => p.locator('button.pc-wish .text-red-500').count()
    check(await until(() => red(page), n => n === 2) === 2, `сердечки горят без входа: ${await red(page)}`)
    check(await page.getByText('Добавили в избранное').count() > 0, 'есть сообщение «Добавили в избранное»')
    check(await page.getByRole('dialog').count() === 0, 'окно входа не открылось')
    const local = await until(() => stored(page), s => !ready || s.guestSynced)
    if (local.guestWishlistId)
      guestIds.push(local.guestWishlistId)
    check(local.guestProductIds?.length === 2, `в браузере два товара: ${local.guestProductIds?.length}`)
    if (ready)
      check(guestRows(local.guestWishlistId).join() === [...ids.products].sort().join(), 'в базе те же два товара, без имени')

    await page.reload({ waitUntil: 'load' })
    check(await until(() => red(page), n => n === 2) === 2, 'после перезагрузки сердечки на месте')
    await page.locator('a[href="/profile/wishlist"]').locator('visible=true').last().click()
    await page.waitForURL('**/profile/wishlist')
    // Название есть и на прежней странице: ждём своё
    await page.getByText('Список хранится в этом браузере').waitFor({ timeout: 15000 }).catch(() => {})
    check(await hearts.count() === 2 && await page.getByText('Список хранится в этом браузере').isVisible(), `«Избранное» открыто гостю: товаров ${await hearts.count()}`)
    check(await noScroll(page) <= 0, '390: вбок не прокручивается')
    if (SHOTS)
      await page.screenshot({ path: `${SHOTS}/wish-guest-390.png` })
    await page.setViewportSize({ width: 1366, height: 900 })
    if (SHOTS)
      await page.screenshot({ path: `${SHOTS}/wish-guest-1366.png` })
    await page.setViewportSize({ width: 390, height: 844 })

    console.log('\n== владелец')
    const denied = await Promise.all([get('/api/admin/wishlist-demand'), get('/api/admin/wishlist-demand', buyer)])
    check(denied.map(r => r.status).join() === '401,403', `без входа и покупателю закрыто: ${denied.map(r => r.status).join(', ')}`)
    const wish = (await get('/api/admin/wishlist-demand', token)).json
    const mine = wish?.products.find(p => p.id === bear)
    check(wish?.guests === ready && mine?.customers.length === 1 && mine.customers[0].name === 'Пробная Покупательница' && mine.guests === (ready ? 1 : 0), `мишка: покупательница по имени, гостей ${mine?.guests}, администратора нет`)
    check(Boolean(wish?.products.find(p => p.id === doll)) === ready, `кукла — только у гостя: ${ready ? 'видна' : 'без миграции не видна'}`)
    const good = (await get('/api/admin/purchasing/warehouse', token)).json?.goods.find(g => g.id === bear)
    check(good?.carts === 1 && good.wishes === (ready ? 2 : 1), `склад: в корзинах ${good?.carts}, в избранном ${good?.wishes}`)
    const product = { name: NAMES[0], brand: null, article: null, age: null, notes: null }
    const brief = await get('/api/admin/content-writer/form-brief', token, { product: { ...product, id: bear } })
    check(brief.json?.interest?.carts === 1 && brief.json.interest.wishes === (ready ? 2 : 1), `Описатель: ${JSON.stringify(brief.json?.interest)}`)
    check((await get('/api/admin/content-writer/form-brief', token, { product })).json?.interest === null, 'товар ещё не заведён — строки Продавца нет')

    const admin = await open(1366, 900)
    await goto(admin.page, '/about')
    const adminError = await login(admin.page, emails.admin)
    if (adminError)
      throw new Error(`вход: ${adminError}`)
    const state = await admin.ctx.storageState()
    const phone = await open(390, 844, state)
    await Promise.all([[admin.page, 1366], [phone.page, 390]].map(async ([p, w]) => {
      await goto(p, '/admin/carts')
      const row = p.locator(`[data-testid=wish-row][data-product="${bear}"]`)
      await row.waitFor({ timeout: 30000 })
      const text = sp(await row.textContent())
      check(text.includes('Пробная Покупательница') && text.includes('на складе 1') && text.includes(ready ? '2 человека' : '1 человек') && text.includes('Гость') === ready, `«Корзины» ${w}: ${text}`)
      check(await p.getByText('Гости появятся здесь после миграции').count() === (ready ? 0 : 1), `${w}: про миграцию сказано только без неё`)
      check(await noScroll(p) <= 0, `${w}: вбок не прокручивается`)
      if (SHOTS)
        await p.locator('[data-testid=wish-demand]').screenshot({ path: `${SHOTS}/wish-admin-${w}.png` })
    }))
    await phone.ctx.close()
    await goto(admin.page, '/admin/purchasing')
    await admin.page.waitForSelector('[data-testid=warehouse-list]', { timeout: 30000 })
    const more = admin.page.locator('[data-testid=warehouse-all]')
    if (await more.count())
      await more.click()
    const line = sp(await admin.page.locator(`[data-testid=warehouse-row][data-good="${bear}"] [data-testid=warehouse-interest]`).textContent())
    check(line === `в корзинах 1, в избранном ${ready ? 2 : 1}`, `строка склада: ${line}`)
    const bubble = sp(await admin.page.locator('[data-testid=warehouse-bubble]').textContent())
    check(/то, что хотят покупатели.*в (?:корзинах|избранном) \d/.test(bubble), `Главный: ${bubble}`)
    if (SHOTS)
      await admin.page.screenshot({ path: `${SHOTS}/wish-warehouse-1366.png`, fullPage: true })
    await goto(admin.page, `/admin/products/${bear}`)
    await admin.page.locator('[data-testid=describer-card]').waitFor({ timeout: 30000 })
    await admin.page.locator('[data-testid=describer-card]').getByRole('button', { name: /передали/ }).click()
    const seller = admin.page.locator('[data-testid=describer-brief-line][data-who=seller]')
    await seller.waitFor({ timeout: 30000 })
    check(sp(await seller.textContent()).includes(`В корзине у 1 человека, в избранном у ${ready ? '2 человек' : '1 человека'}`), `форма товара: ${sp(await seller.textContent())}`)
    if (SHOTS)
      await admin.page.locator('[data-testid=describer-card]').screenshot({ path: `${SHOTS}/wish-describer-1366.png` })
    await admin.ctx.close()

    console.log('\n== гость вошёл')
    const failedLogin = await login(page, `probe-wish-guest-${STAMP}@example.com`)
    if (failedLogin)
      throw new Error(`вход гостя: ${failedLogin}`)
    const moved = await until(() => psql(`SELECT count(*) FROM public.wishlist WHERE user_id = :'u';`, { u: users[2] }), v => v === '2')
    check(moved === '2', `избранное переехало в аккаунт: ${moved}`)
    const after = await until(() => stored(page), s => !s.guestProductIds?.length && !s.guestWishlistId)
    check(!after.guestProductIds?.length && !after.guestWishlistId && !guestRows(local.guestWishlistId).length, 'гостевой список убран и в браузере, и в базе')
    await page.getByText('Список хранится в этом браузере').waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {})
    check(await until(() => hearts.count(), n => n === 2) === 2 && !await page.getByText('Список хранится в этом браузере').isVisible(), 'на странице те же товары, просьбы войти нет')
    await hearts.first().click()
    check(await until(() => psql(`SELECT count(*) FROM public.wishlist WHERE user_id = :'u';`, { u: users[2] }), v => v === '1') === '1', 'вошедший убрал товар — из аккаунта он ушёл')
    await ctx.close()
  }
  finally {
    await browser.close()
  }
  check(!errors.length, `ошибок в консоли нет${errors.length ? `: ${errors.slice(0, 3).join(' | ').slice(0, 500)}` : ''}`)
  check(!failed.length, `ручки не падали${failed.length ? `: ${[...new Set(failed)].join(', ')}` : ''}`)
}

try {
  await main()
}
catch (e) {
  fails.push(e.message)
  console.error(e)
}
finally {
  await cleanup()
}
console.log(fails.length ? `\nПРОВАЛОВ: ${fails.length}` : '\nвсё зелёное')
process.exit(fails.length ? 1 : 0)
