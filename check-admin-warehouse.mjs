/**
 * Страж «Склада Ухтышки» на «Умном закупе» (24.12.2026). Владелец на макет —
 * «да, нравится». Здесь — товары, цены и заказ; роботов на складе проверяет
 * check-admin-buy-team.mjs.
 *
 * Поставщики, товары и посты — пробные, заказ настоящий, на локальной базе; всё
 * убирается в finally. На странице — только пробные товары: ответ склада
 * настоящий, чужое из него вынуто. Роботам — подставная сводка: обхода нет.
 *
 *   SHOTS=<папка> node check-admin-warehouse.mjs --base=http://localhost:3142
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
  throw new Error('Только локальный стенд: страж заводит пользователей, товары и заказ')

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

const emails = { admin: `probe-wh-admin-${STAMP}@example.com`, buyer: `probe-wh-buyer-${STAMP}@example.com` }
const users = []
const ids = { suppliers: [], products: [] }
const errors = []
const failed = []
const NAMES = [`Пробный склад А ${STAMP}`, `Пробный склад Б ${STAMP}`]
// Кавычка, запятая и скобки в артикуле не должны ломать запрос цен
const HARD = `WH-"${STAMP}", (2) {x}`

function seed() {
  for (const [i, name] of NAMES.entries())
    ids.suppliers.push(psql(`INSERT INTO public.suppliers (name, phone) VALUES (:'n', NULLIF(:'p', '')) RETURNING id;`, { n: name, p: i ? '' : '+77010000001' }).split('\n')[0])
  const [a, b] = ids.suppliers
  ids.category = psql(`INSERT INTO public.categories (name, slug, href) VALUES ('Пробный склад', :'s', :'h') RETURNING id;`, { s: `probe-wh-${STAMP}`, h: `/catalog/probe-wh-${STAMP}` }).split('\n')[0]
  // [название, остаток, штук по правилу, закупка, поставщик, артикул]
  const goods = [
    ['Пробная машинка-перевёртыш', 0, 12, 2300, a, HARD],
    ['Пробный мишка плюшевый, 40 см, с очень длинным названием в две строки на карточке', 1, 6, 4500, b, `WH-B-${STAMP}`],
    ['Пробная пирамидка', 1, 10, 1290, a, `WH-C-${STAMP}`],
    ['Пробная юла', 2, 8, 0, b, `WH-D-${STAMP}`],
    ['Пробный барабан', 2, 6, 2700, a, `WH-E-${STAMP}`],
    ['Пробный кубик', 2, 5, 900, '', `WH-F-${STAMP}`],
    ['Пробный мяч', 2, 4, 700, a, `WH-G-${STAMP}`],
    ['Пробная скакалка', 30, 4, 700, a, `WH-H-${STAMP}`],
  ]
  for (const [i, [n, stock, take, cost, supplier, sku]] of goods.entries()) {
    ids.products.push(psql(`INSERT INTO public.products (name, slug, price, category_id, is_active, stock_quantity, min_stock_level, restock_quantity, cost_price, supplier_id, sku)
      VALUES (:'n', :'s', 3990, :'c', true, :stock, 2, :take, :cost, NULLIF(:'sup', '')::uuid, :'sku') RETURNING id;`, { n, s: `probe-wh-${i}-${STAMP}`, c: ids.category, stock, take, cost, sup: supplier, sku }).split('\n')[0])
  }
  // Посты: у второго поставщика — старая цена и новая, у первого — прежняя закупочная
  const post = (supplier, username, items) => {
    const channel = psql(`INSERT INTO public.supplier_channels (supplier_id, username, title, chat_type) VALUES (:'s', :'u', 'Пробный канал склада', 'channel') RETURNING id;`, { s: supplier, u: username }).split('\n')[0]
    for (const [k, [price, days, article]] of items.entries()) {
      psql(`INSERT INTO public.supplier_offers (channel_id, message_id, posted_at, caption, post_url, status, read_items) VALUES (:'ch', :m, now() - make_interval(days => :d), 'проба', :'url', 'new', :'items'::jsonb);`, {
        ch: channel,
        m: 700 + k,
        d: days,
        url: `https://t.me/${username}/${700 + k}`,
        items: JSON.stringify([{ name: 'Проба', article, brand: null, price_text: price, price_image: null, price_note: null, age: null, confidence: 'high', doubt: null, variants: [] }]),
      })
    }
  }
  post(b, `probe_wh_b`, [[2100, 1, HARD], [1900, 9, HARD], [5, 200, `WH-C-${STAMP}`]])
  post(a, `probe_wh_a`, [[2300, 2, HARD]])
}

async function cleanup() {
  try {
    for (const id of ids.suppliers) {
      psql(`DELETE FROM public.supplier_order_items WHERE order_id IN (SELECT id FROM public.supplier_orders WHERE supplier_id = :'s');
DELETE FROM public.supplier_orders WHERE supplier_id = :'s';
DELETE FROM public.supplier_offers WHERE channel_id IN (SELECT id FROM public.supplier_channels WHERE supplier_id = :'s');
DELETE FROM public.supplier_channels WHERE supplier_id = :'s';`, { s: id })
    }
    if (ids.category)
      psql(`DELETE FROM public.products WHERE category_id = :'c'; DELETE FROM public.categories WHERE id = :'c';`, { c: ids.category })
    for (const id of ids.suppliers)
      psql(`DELETE FROM public.suppliers WHERE id = :'s';`, { s: id })
  }
  catch (e) {
    fails.push(`уборка: ${e.message}`)
  }
  for (const id of users)
    await fetch(`${SUPA}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: serviceHeaders }).catch(() => {})
}

async function main() {
  users.push(await createUser(emails.admin), await createUser(emails.buyer))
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

  console.log('\n== данные')
  const get = async (path, token) => {
    const res = await fetch(`${BASE}${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {} })
    return { status: res.status, json: await res.json().catch(() => null) }
  }
  const [token, buyer] = await Promise.all([tokenFor(emails.admin), tokenFor(emails.buyer)])
  const URL_ = '/api/admin/purchasing/warehouse'
  const denied = await Promise.all([get(URL_), get(URL_, buyer)])
  check(denied.map(r => r.status).join() === '401,403', `без входа и покупателю закрыто: ${denied.map(r => r.status).join(', ')}`)
  const [wh, restock] = await Promise.all([get(URL_, token), get('/api/admin/restock', token)])
  const goods = wh.json?.goods ?? []
  const low = (restock.json?.products ?? []).filter(p => p.stock + p.pending + p.forming <= p.minStock)
  check(wh.status === 200 && goods.map(g => g.id).sort().join() === low.map(p => p.id).sort().join(), `список тот же, что в «К закупке»: ${goods.length} и ${low.length}`)
  const mine = goods.filter(g => ids.products.includes(g.id))
  check(mine.length === 7 && !mine.some(g => g.name === 'Пробная скакалка'), `пробных кончается 7, тридцать скакалок — нет: ${mine.length}`)
  const hard = mine.find(g => g.sku === HARD)
  check(hard?.offers.map(o => `${NAMES.indexOf(o.supplier)}:${o.price}`).sort().join() === '0:2300,1:2100', `цены из постов — последняя у каждого, артикул с кавычкой и скобками: ${JSON.stringify(hard?.offers.map(o => o.price))}`)
  check(mine.find(g => g.name === 'Пробная пирамидка')?.offers.length === 0, 'пост старше 60 дней — не цена')

  console.log('\n== страница')
  const browser = await chromium.launch()
  try {
    const facts = { channels: { total: 1, due: 0, failing: 0, failNote: null, lastAt: null }, assess: { queries: 0, guess: 0 }, demand: null, serp: null, describe: { today: 0, words: 24, pending: 0 }, key: { read: true, write: true }, money: { spentUsd: 1, budgetUsd: 10, globalOut: false }, busy: { collecting: false, assessing: false, checking: false }, failed: { reader: 0, assessor: 0, describer: 0 } }
    let storageState
    const open = async (width, height, change = d => d, state = facts) => {
      const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: width < 500 ? 2 : 1, storageState, permissions: ['clipboard-read', 'clipboard-write'] })
      await ctx.addInitScript(() => localStorage.setItem('tg_modal_dismissed_at', String(Date.now())))
      await ctx.route('**/api/admin/ai-agent/facts', r => r.fulfill({ json: { state: null } }))
      await ctx.route('**/api/admin/buy-agent/facts', r => r.fulfill({ json: { state } }))
      await ctx.route(`**${URL_}`, async (r) => {
        const real = await r.fetch()
        const d = await real.json()
        await r.fulfill({ json: change({ ...d, goods: d.goods.filter(g => ids.products.includes(g.id)).map(g => ({ ...g, imageUrl: 'probe-wh/toy' })), coming: d.coming?.filter(o => ids.suppliers.includes(o.supplierId)) ?? null }) })
      })
      await ctx.route('**/product-images/probe-wh/**', r => r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="17" fill="#e0563c"/><path d="M3 20h34" stroke="#fff" stroke-width="6"/></svg>' }))
      const page = await ctx.newPage()
      page.on('pageerror', e => errors.push(`${width}: ${e.message}`))
      page.on('console', m => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && !m.text().includes('[nuxt-gtag]') && errors.push(`${width}: ${m.text()}`))
      page.on('response', r => r.url().startsWith(`${BASE}/api/`) && r.status() >= 400 && failed.push(`${r.status()} ${r.url().replace(BASE, '').replace(/\?.*$/, '')}`))
      return { ctx, page }
    }
    const goto = async (page) => {
      await page.goto(`${BASE}/admin/purchasing`, { waitUntil: 'load', timeout: 60000 })
      await page.waitForSelector('[data-testid=buy-team]', { timeout: 30000 })
      await page.waitForSelector('[data-testid=warehouse-list], [data-testid=warehouse-calm]', { timeout: 30000 })
    }
    const text = async (page, id) => sp(await page.locator(`[data-testid=${id}]`).first().textContent({ timeout: 5000 }).catch(() => ''))

    const { ctx, page } = await open(1366, 900)
    await page.goto(`${BASE}/about`, { waitUntil: 'load', timeout: 60000 })
    await page.waitForFunction(() => document.querySelector('#__nuxt')?.__vue_app__, null, { timeout: 30000 })
    const loginError = await page.evaluate(async ({ email, password }) => {
      const nuxt = document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$nuxt
      return (await nuxt.$supabase.client.auth.signInWithPassword({ email, password })).error?.message ?? null
    }, { email: emails.admin, password: PASSWORD })
    if (loginError)
      throw new Error(`вход: ${loginError}`)
    storageState = await ctx.storageState()
    await goto(page)

    const bays = await page.locator('[data-testid=warehouse-bay]').evaluateAll(els => els.map(e => e.textContent.trim()))
    check(bays.length === 6 && bays[0] === 'закончился' && bays[1] === 'осталось 1', `на стеллаже шесть ящиков, закончившийся первым: ${bays.join(', ')}`)
    check(await text(page, 'warehouse-low') === 'Пора заказать7' && await text(page, 'warehouse-pill') === 'Пора заказать', `табличка и пилюля: ${await text(page, 'warehouse-low')} · ${await text(page, 'warehouse-line')}`)
    // Машинка 12×2300, мишка 6×4500, пирамидка 10×1290, барабан 6×2700, мяч 4×700; у юлы цены нет
    check(await text(page, 'warehouse-total') === '86 500 ₸' && await text(page, 'warehouse-total-note') === '6 товаров у 2 поставщиков, 1 без цены', `итог: ${await text(page, 'warehouse-total')}, ${await text(page, 'warehouse-total-note')}`)
    check(await page.locator('[data-testid=warehouse-row]').count() === 6 && await text(page, 'warehouse-all') === 'Показать ещё 1', 'в списке шесть, остальные — по кнопке')
    const side = await text(page, 'warehouse-side')
    check(side.startsWith('У кого дешевле') && /дешевле всех/.test(side) && /дороже на 200 ₸/.test(side) && /Заработаем с одной штуки1 690 ₸/.test(side), `цены рядом: ${side}`)
    if (SHOTS)
      await page.screenshot({ path: `${SHOTS}/warehouse-1366.png`, fullPage: true })

    await page.locator('[data-testid=warehouse-bay]').nth(1).click()
    const chosen = await page.locator('[data-testid=warehouse-row]').evaluateAll(els => els.findIndex(e => e.querySelector('[data-testid=warehouse-pick]').getAttribute('aria-pressed') === 'true'))
    check(chosen === 1 && (await text(page, 'warehouse-side')).startsWith('Цена поставщика'), `ящик на стеллаже выбирает строку: ${chosen + 1}-я, сравнивать не с чем`)
    const row = n => page.locator('[data-testid=warehouse-row]').nth(n)
    await page.locator('[data-testid=warehouse-row]', { hasText: 'мишка плюшевый' }).locator('[data-testid=warehouse-take]').uncheck()
    await row(0).locator('[data-testid=warehouse-more]').click()
    check(await text(page, 'warehouse-total') === '61 800 ₸', `мишку сняли, машинок 13: ${await text(page, 'warehouse-total')}`)
    await page.reload({ waitUntil: 'load' })
    await page.waitForSelector('[data-testid=warehouse-list]', { timeout: 30000 })
    check(await text(page, 'warehouse-total') === '61 800 ₸', 'правки пережили перезагрузку')

    await page.locator('[data-testid=warehouse-collect]').click()
    const cards = page.locator('[data-testid=warehouse-order-card]')
    check(await cards.count() === 2 && await text(page, 'warehouse-pill') === 'Ждёт вас' && await text(page, 'warehouse-order') === 'К отправке2' && (await text(page, 'warehouse-bubble')).startsWith('Заказ собран, проверьте'), `заказы по поставщикам: ${await cards.count()}, ${await text(page, 'warehouse-line')}`)
    const wa = await cards.first().locator('[data-testid=warehouse-whatsapp]').getAttribute('href')
    check(wa.startsWith('https://wa.me/77010000001?text=') && decodeURIComponent(wa).includes('Пробная машинка-перевёртыш — 13 шт.') && await cards.nth(1).locator('[data-testid=warehouse-whatsapp]').count() === 0, 'WhatsApp — с текстом заказа; без телефона кнопки нет')
    if (SHOTS)
      await page.screenshot({ path: `${SHOTS}/warehouse-order-1366.png`, fullPage: true })
    await cards.first().locator('[data-testid=warehouse-place]').click()
    await page.waitForSelector('[data-testid=warehouse-sent]', { timeout: 15000 })
    await page.waitForSelector('[data-testid=warehouse-coming-line]', { timeout: 15000 })
    const saved = psql(`SELECT o.status, count(*), sum(i.quantity) FROM public.supplier_orders o JOIN public.supplier_order_items i ON i.order_id = o.id WHERE o.supplier_id = :'s' GROUP BY o.id;`, { s: ids.suppliers[0] })
    check(saved === 'ordered|4|33', `«Заказал» — заказ в базе, четыре товара, 33 штуки: ${saved}`)
    check(await cards.count() === 1 && /33 шт\./.test(await text(page, 'warehouse-coming-line')) && await text(page, 'warehouse-road') === 'В пути1', `заказанное ушло в «Уже едет»: ${await text(page, 'warehouse-coming-line')}`)
    if (SHOTS)
      await page.screenshot({ path: `${SHOTS}/warehouse-sent-1366.png`, fullPage: true })
    await page.locator('[data-testid=warehouse-back]').click()
    check(await page.locator('[data-testid=warehouse-row]').count() === 3, `в списке осталось то, что не заказано: ${await page.locator('[data-testid=warehouse-row]').count()}`)
    await ctx.close()

    // Ширины и состояния — разом: у каждой своё окно, в базу ничего не пишут
    const calm = d => ({ ...d, goods: [] })
    const broke = { ...facts, money: { ...facts.money, globalOut: true } }
    // Заказ уже сохранён — возвращаем товары в список прежними
    const back = d => ({ ...d, goods: mine.map(g => ({ ...g, imageUrl: 'probe-wh/toy' })), coming: d.coming })
    await Promise.all([[390, 844, back, facts, ''], [800, 1024, back, facts, ''], [1100, 900, back, facts, ''], [390, 844, calm, facts, '-calm'], [1366, 900, calm, facts, '-calm'], [1366, 900, back, broke, '-broke']].map(async ([w, h, change, state, name]) => {
      const o = await open(w, h, change, state)
      await goto(o.page)
      await o.page.waitForTimeout(700)
      if (w < 1280 && !name) {
        await o.page.locator('[data-testid=warehouse-pick]').first().click()
        check((await text(o.page, 'warehouse-price')).includes('дороже на 200 ₸'), `${w}: цены открываются под строкой`)
      }
      const fit = await o.page.evaluate(() => {
        const view = document.querySelector('.wh-view').getBoundingClientRect()
        const boxes = [...document.querySelectorAll('.wh-plate, .wh-wood, .wh-sign, .wh-name, .wh-bubble')].map(e => ({ t: e.textContent.trim().slice(0, 24), r: e.getBoundingClientRect() }))
        const hits = []
        for (const [i, a] of boxes.entries()) {
          for (const b of boxes.slice(i + 1)) {
            if (a.r.left < b.r.right - 1 && b.r.left < a.r.right - 1 && a.r.top < b.r.bottom - 1 && b.r.top < a.r.bottom - 1)
              hits.push(`${a.t} × ${b.t}`)
          }
        }
        return { over: document.documentElement.scrollWidth - document.documentElement.clientWidth, out: boxes.filter(b => b.r.left < view.left - 1 || b.r.right > view.right + 1 || b.r.top < view.top - 1 || b.r.bottom > view.bottom + 1).map(b => b.t), hits }
      })
      check(fit.over <= 0 && !fit.out.length && !fit.hits.length, `${w}${name}: вбок не едет (${fit.over}), подписи в сцене (${fit.out.join('; ')}) и не налезают (${fit.hits.join('; ')})`)
      if (name) {
        const pill = await text(o.page, 'warehouse-pill')
        check(pill === (name === '-calm' ? 'Всего хватает' : 'Роботы стоят') && (name !== '-calm' || (await text(o.page, 'warehouse-calm')).startsWith('Заказывать нечего')), `${w}${name}: ${pill}`)
      }
      if (SHOTS)
        await o.page.screenshot({ path: `${SHOTS}/warehouse-${w}${name}.png`, fullPage: true })
      await o.ctx.close()
    }))
  }
  finally {
    await browser.close()
  }
  check(!errors.length, `ошибок в консоли нет: ${errors.slice(0, 3).join(' | ')}`)
  check(!failed.length, `ответов 4xx/5xx нет: ${failed.slice(0, 5).join(', ')}`)
}

try {
  await main()
}
catch (e) {
  console.error(e)
  fails.push(`упал: ${e.message}`)
}
finally {
  await cleanup()
}
console.log(fails.length ? `\nПРОВАЛЕНО: ${fails.length}\n- ${fails.join('\n- ')}` : '\nВсё зелёное')
process.exit(fails.length ? 1 : 0)
