/**
 * Страж столбцов товара (28.12.2026, utils/productColumns.ts): витрина и админка
 * запрашивают товар по списку, служебные поля учёта склада форма правки берёт у
 * сервера (`/api/admin/products/[id]/internal`).
 *
 * Гость: карточка товара, корзина с советами, акция, поиск — всё на месте, в
 * ответах и в сохранённой корзине только столбцы из списка. Админ: прямой заход
 * на правку показывает закупку, поставщика и остатки, сохранение их не трогает,
 * скрытый с витрины товар открывается; не пришли служебные поля — формы нет, и
 * затереть нечего.
 *
 * Работает и до второй части (миграции), и после неё — что сейчас, печатает сам.
 * Заказ не оформляется.
 *
 *   SHOTS=<папка> node check-product-columns.mjs --base=http://localhost:3142
 */
import { execFileSync } from 'node:child_process'
import process from 'node:process'
import { chromium } from 'playwright'

const BASE = process.argv.find(a => a.startsWith('--base='))?.slice(7) || 'http://localhost:3142'
const SUPA = 'http://127.0.0.1:54321'
const DB_CONTAINER = 'supabase_db_gvsdevsvzgcivpphcuai'
// Стандартный демо-ключ локального Supabase — публичный
const SERVICE = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU'
const PASSWORD = 'ProbaPassword123!'
const SHOTS = process.env.SHOTS
const STAMP = Date.now()
const COST = 123457
const SKU = `PROBE-${STAMP}`
const SUPPLIER = `Поставщик стража ${STAMP}`
const INTERNAL = /cost_price|supplier_id|min_stock_level|restock_quantity/

if (!/localhost|127\.0\.0\.1/.test(BASE))
  throw new Error('Только локальный стенд: страж заводит товары и пользователей')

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
async function until(read, ok, ms = 15000) {
  const end = Date.now() + ms
  let v = await read()
  while (!ok(v) && Date.now() < end) {
    await new Promise(r => setTimeout(r, 250))
    v = await read()
  }
  return v
}

const emails = { admin: `probe-columns-admin-${STAMP}@example.com`, buyer: `probe-columns-buyer-${STAMP}@example.com` }
const ids = {}
const errors = []
const leaks = []
const refused = []
const stock = id => psql(`SELECT cost_price::int, coalesce(supplier_id::text, '—'), min_stock_level, restock_quantity FROM public.products WHERE id = :'p';`, { p: id })
const closed = psql(`SELECT NOT has_column_privilege('anon', 'public.products', 'cost_price', 'SELECT');`) === 't'

async function cleanup() {
  const steps = [
    ids.promo && [`DELETE FROM public.promo_campaigns WHERE id = :'i';`, { i: ids.promo }],
    ids.category && [`DELETE FROM public.products WHERE category_id = :'c'; DELETE FROM public.categories WHERE id = :'c';`, { c: ids.category }],
    ids.supplier && [`DELETE FROM public.suppliers WHERE id = :'s';`, { s: ids.supplier }],
  ]
  for (const step of steps.filter(Boolean)) {
    try {
      psql(...step)
    }
    catch (e) {
      fails.push(`уборка: ${e.message.slice(0, 300)}`)
    }
  }
  for (const id of [ids.admin, ids.buyer].filter(Boolean))
    await fetch(`${SUPA}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: serviceHeaders }).catch(() => {})
}

function seed() {
  psql(`
SELECT tgname AS t FROM pg_trigger
WHERE tgrelid = 'public.profiles'::regclass AND tgfoid = 'public.protect_profile_role_update()'::regprocedure \\gset
BEGIN;
ALTER TABLE public.profiles DISABLE TRIGGER :"t";
UPDATE public.profiles SET role = 'admin' WHERE id = :'admin';
ALTER TABLE public.profiles ENABLE TRIGGER :"t";
COMMIT;`, { admin: ids.admin })
  ids.supplier = psql(`INSERT INTO public.suppliers (name) VALUES (:'n') RETURNING id;`, { n: SUPPLIER }).split('\n')[0]
  ids.category = psql(`INSERT INTO public.categories (name, slug, href) VALUES ('Пробные столбцы', :'s', :'h') RETURNING id;`, { s: `probe-columns-${STAMP}`, h: `/catalog/probe-columns-${STAMP}` }).split('\n')[0]
  const product = (name, slug, active, sku) => psql(`
INSERT INTO public.products (name, slug, price, category_id, is_active, stock_quantity, sku, cost_price, supplier_id, min_stock_level, restock_quantity)
VALUES (:'n', :'g', 3990, :'c', :'a', 5, :'k', ${COST}, :'s', 4, 9) RETURNING id;`, { n: name, g: slug, c: ids.category, a: active, k: sku, s: ids.supplier }).split('\n')[0]
  ids.extra = product(`Батарейки стража ${STAMP}`, `probe-columns-extra-${STAMP}`, true, `${SKU}-E`)
  ids.near = product(`Сосед стража ${STAMP}`, `probe-columns-near-${STAMP}`, true, `${SKU}-N`)
  ids.hidden = product(`Скрытый стража ${STAMP}`, `probe-columns-hidden-${STAMP}`, false, `${SKU}-H`)
  ids.product = product(`Мишка стража ${STAMP}`, `probe-columns-${STAMP}`, true, SKU)
  psql(`UPDATE public.products SET accessory_ids = ARRAY[:'e']::uuid[] WHERE id = :'p';`, { e: ids.extra, p: ids.product })
  ids.promo = psql(`INSERT INTO public.promo_campaigns (title, slug, source_type, discount_percentage, is_active) VALUES (:'t', :'s', 'category', 10, true) RETURNING id;`, { t: `Акция стража ${STAMP}`, s: `probe-columns-${STAMP}` }).split('\n')[0]
  psql(`INSERT INTO public.promo_campaign_products (campaign_id, product_id) VALUES (:'c', :'p'), (:'c', :'n');`, { c: ids.promo, p: ids.product, n: ids.near })
}

async function main() {
  console.log(`стенд ${BASE}, миграция ${closed ? 'применена' : 'НЕ применена'}`)
  ids.admin = await createUser(emails.admin)
  ids.buyer = await createUser(emails.buyer)
  seed()
  const before = stock(ids.product)

  console.log('\n== ручка служебных полей')
  const page0 = await fetch(`${BASE}/admin/products/${ids.product}`).then(r => r.text())
  check(!page0.includes(String(COST)) && !page0.includes('"cost_price"'), 'страница правки приходит без товара: его грузит браузер')
  const inner = `${BASE}/api/admin/products/${ids.product}/internal`
  check((await fetch(inner)).status === 401, 'служебные поля без входа — 401')
  const tokenOf = email => fetch(`${SUPA}/auth/v1/token?grant_type=password`, { method: 'POST', headers: serviceHeaders, body: JSON.stringify({ email, password: PASSWORD }) }).then(r => r.json()).then(r => r.access_token)
  const [buyerToken, adminToken] = await Promise.all([tokenOf(emails.buyer), tokenOf(emails.admin)])
  check((await fetch(inner, { headers: { Authorization: `Bearer ${buyerToken}` } })).status === 403, 'покупателю — 403')
  const own = await fetch(inner, { headers: { Authorization: `Bearer ${adminToken}` } }).then(r => r.json())
  check(own.cost_price === COST && own.supplier_id === ids.supplier && own.min_stock_level === 4 && own.restock_quantity === 9 && Object.keys(own).length === 4, 'админу — четыре поля')
  check((await fetch(`${BASE}/api/admin/products/${crypto.randomUUID()}/internal`, { headers: { Authorization: `Bearer ${adminToken}` } })).status === 404, 'нет такого товара — 404')

  const browser = await chromium.launch()
  try {
    const open = async (width, height, who) => {
      const ctx = await browser.newContext({ viewport: { width, height } })
      await ctx.addInitScript(() => localStorage.setItem('tg_modal_dismissed_at', String(Date.now())))
      const page = await ctx.newPage()
      page.setDefaultTimeout(15000)
      page.on('pageerror', e => errors.push(`${who}: ${e.message}`))
      page.on('response', async (r) => {
        const { origin, pathname, searchParams } = new URL(r.url())
        if (origin === SUPA && pathname.startsWith('/rest/v1/') && r.status() >= 400)
          refused.push(`${who}: ${r.status()} ${pathname} ${(await r.text().catch(() => '')).slice(0, 120)}`)
        if (who === 'гость' && (origin === SUPA || origin === BASE) && !/\.(?:js|css|webp|png|jpg|svg|woff2?|json)$/.test(pathname)) {
          const body = await r.text().catch(() => '')
          if (/"(?:cost_price|supplier_id|min_stock_level|restock_quantity)"/.test(body) || INTERNAL.test(searchParams.get('select') ?? ''))
            leaks.push(`${pathname}`)
        }
      })
      return { ctx, page }
    }
    const goto = async (page, path) => {
      await page.goto(`${BASE}${path}`, { waitUntil: 'load', timeout: 60000 })
      await page.waitForFunction(() => document.querySelector('#__nuxt')?.__vue_app__, null, { timeout: 30000 })
    }
    const push = (page, path) => page.evaluate(p => document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$router.push(p), path)
    const login = (page, email) => page.evaluate(async ({ email, password }) => {
      const nuxt = document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$nuxt
      return (await nuxt.$supabase.client.auth.signInWithPassword({ email, password })).error?.message ?? null
    }, { email, password: PASSWORD })
    const seen = (page, text) => page.getByText(text).filter({ visible: true }).first().waitFor({ timeout: 15000 }).then(() => true, () => false)
    // Дополнения на карточке — плитка раздела, сам список за нею
    const extras = async (page) => {
      await page.getByRole('button', { name: /Аксессуары/ }).filter({ visible: true }).first().click()
      const found = await seen(page, `Батарейки стража ${STAMP}`)
      await page.keyboard.press('Escape')
      return found
    }

    console.log('\n== гость')
    const guest = await open(390, 844, 'гость')
    const g = guest.page
    await goto(g, `/catalog/products/probe-columns-${STAMP}`)
    check(await seen(g, `Мишка стража ${STAMP}`), 'карточка товара открылась с сервера')
    check(await extras(g), 'на ней — дополнение к товару')
    await goto(g, `/promo/probe-columns-${STAMP}`)
    check(await seen(g, `Мишка стража ${STAMP}`) && await seen(g, `Сосед стража ${STAMP}`), 'акция: оба товара')
    await push(g, `/catalog/products/probe-columns-${STAMP}`)
    await g.waitForURL(`**/catalog/products/probe-columns-${STAMP}`)
    check(await extras(g), 'карточка открылась и переходом внутри сайта')
    await push(g, `/promo/probe-columns-${STAMP}`)
    await g.waitForURL(`**/promo/**`)
    await g.locator('button.pc-add').filter({ visible: true }).first().click()
    const inCart = await until(() => g.evaluate(() => JSON.parse(localStorage.getItem('uhti-cart-v1') ?? '{}').items ?? []), v => v.length > 0)
    check(inCart.length === 1 && inCart[0].product.price === 3990 && inCart[0].product.category_id === ids.category, 'товар лёг в корзину со своими полями')
    check(!INTERNAL.test(JSON.stringify(inCart)), 'служебных полей в сохранённой корзине нет')
    await goto(g, '/cart')
    check(await seen(g, inCart[0].product.name), 'корзина: товар на месте')
    check(await seen(g, inCart[0].product.name.startsWith('Мишка') ? `Сосед стража ${STAMP}` : `Мишка стража ${STAMP}`), 'корзина: советы из того же раздела')
    if (SHOTS)
      await g.screenshot({ path: `${SHOTS}/columns-cart.png` })
    await goto(g, `/search?q=${encodeURIComponent(`стража ${STAMP}`)}`)
    check(await seen(g, `Мишка стража ${STAMP}`), 'поиск находит товар')
    await goto(g, '/')
    await g.waitForTimeout(1500)
    check(await g.locator('button.pc-add').count() > 0, 'главная: карточки есть')
    await guest.ctx.close()
    check(!leaks.length, `в ответах гостю служебных полей нет${leaks.length ? `: ${[...new Set(leaks)].slice(0, 4).join(', ')}` : ''}`)

    console.log('\n== админ')
    const admin = await open(1366, 900, 'админ')
    const a = admin.page
    await goto(a, '/')
    if (await login(a, emails.admin))
      throw new Error('вход админа')
    const formReady = () => a.locator('#cost_price').waitFor({ timeout: 20000 }).then(() => true, () => false)
    await goto(a, `/admin/products/${ids.product}`)
    check(await formReady(), 'прямой заход на правку: форма открылась')
    check(await a.locator('#cost_price').inputValue() === String(COST), 'закупка в форме — из базы')
    // Список поставщиков форма догружает сама — имя появляется вслед за ней
    check(await seen(a, SUPPLIER), 'поставщик выбран')
    check(await a.locator('#min_stock_level').inputValue() === '4' && await a.locator('#restock_quantity').inputValue() === '9', 'минимальный остаток и дозаказ на месте')
    if (SHOTS) {
      await a.locator('#cost_price').scrollIntoViewIfNeeded()
      await a.screenshot({ path: `${SHOTS}/columns-form.png` })
    }
    const nameField = a.locator('#name')
    await nameField.fill(`Мишка стража ${STAMP} правленый`)
    await a.getByRole('button', { name: 'Сохранить изменения' }).click()
    const renamed = await until(() => psql(`SELECT name FROM public.products WHERE id = :'p';`, { p: ids.product }), v => v.endsWith('правленый'))
    check(renamed.endsWith('правленый'), 'правка названия сохранилась')
    check(stock(ids.product) === before, `служебные поля после неё прежние (${stock(ids.product) === before ? 'да' : stock(ids.product)})`)
    // После сохранения форма перечитывает товар — дождаться её заново
    await a.waitForTimeout(1500)
    await formReady()
    await until(() => a.locator('#cost_price').inputValue(), v => v === String(COST))
    await a.locator('#cost_price').fill(String(COST + 1))
    await a.getByRole('button', { name: 'Сохранить изменения' }).click()
    const cost = await until(() => stock(ids.product), v => v.startsWith(String(COST + 1)))
    check(cost === before.replace(String(COST), String(COST + 1)), 'новая закупка записалась, остальное прежнее')

    await goto(a, `/admin/products/${ids.hidden}`)
    check(await formReady() && await a.locator('#cost_price').inputValue() === String(COST), 'скрытый с витрины товар: прямой заход открывает форму')

    await a.route('**/api/admin/products/*/internal', r => r.fulfill({ status: 500, json: { message: 'Проверка: сервер не ответил' } }))
    await goto(a, `/admin/products/${ids.near}`)
    check(await seen(a, /Не удалось загрузить товар/) && !await a.locator('#cost_price').count(), 'служебные поля не пришли — формы нет, есть сообщение')
    check(stock(ids.near) === before, 'и товар не тронут')
    await a.unroute('**/api/admin/products/*/internal')

    await goto(a, '/admin/products')
    check(await seen(a, `Мишка стража ${STAMP}`) && await seen(a, `Скрытый стража ${STAMP}`), 'список товаров: и открытые, и скрытые')
    await goto(a, '/admin/products/new')
    const sku = a.locator('#sku-search')
    await sku.fill(SKU)
    await sku.press('Enter')
    check(await a.waitForURL(`**/admin/products/${ids.product}`, { timeout: 15000 }).then(() => true, () => false), 'поиск по артикулу ведёт на правку товара')
    // У страницы «Новый товар» такая же форма, и она стоит, пока не готова следующая
    const opened = await until(() => a.locator('#cost_price').last().inputValue(), v => v === String(COST + 1))
    check(opened === String(COST + 1), `и форма там с закупкой (${opened === String(COST + 1) ? 'да' : opened || 'пусто'})`)
    await admin.ctx.close()
  }
  finally {
    await browser.close()
  }
  check(!refused.length, `база никому не отказала${refused.length ? `: ${refused.slice(0, 4).join(' | ')}` : ''}`)
  check(!errors.length, `ошибок на страницах нет${errors.length ? `: ${errors.slice(0, 3).join(' | ').slice(0, 500)}` : ''}`)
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
