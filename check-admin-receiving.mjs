/*
 * «Приёмка товаров» (28.11.2026) — только на ЛОКАЛЬНОЙ базе с миграциями
 * поставок 20261126140000 и 20261127120000; задания на телефон — с
 * 20261128120000, без неё проверяется, что страница о ней говорит.
 *
 * Владелец: «я захожу в раздел „Приёмка товаров“, далее выбираю дату по
 * календарю — на сегодня календарь ставит по умолчанию сегодня, или можно
 * выбрать любую дату, чтобы посмотреть, какие поставки ожидаются; когда
 * выбираю дату, открывается следующая страница, где уже лежит список
 * поставщиков, которые запланированы на этот день».
 *
 * Проверяет:
 *  1) дашборд «Умный закуп» — кнопка «Приёмка товаров» с иконкой;
 *  2) календарь: сегодня выбрано, у дня — сколько поставщиков ждём (как в
 *     данных /api/admin/deliveries), кнопка «Сегодня — ждём N поставщиков»;
 *     нажатие на день открывает его страницу;
 *  3) день: поставщики этого дня по одному, их заказы с номерами;
 *     опоздавшая поставка — сегодня и с пометкой; частично принятый заказ —
 *     «ждём ещё N шт.»; ссылка на заказы поставщика; «Принято в этот день»;
 *     прошедший день без опоздавших; соседние дни стрелками, «Календарь»,
 *     «Сегодня»; несуществующая дата — «Такой даты нет»; «назад» в шапке —
 *     на календарь;
 *  4) заказ без даты поставки — в сегодняшнем дне с пометкой, в кнопке
 *     «Сегодня» — «без даты N», в календаре не считается;
 *  5) без миграции 20261128120000: «Выгрузка на телефон заработает после
 *     миграции», меню и галочек нет, маршруты — 409;
 *  6) с ней — владелец: «выбираю поставщика — можно его выделить или
 *     поставить галочку, и сверху будут меню „выгрузить на телефон“ … второй
 *     пункт — „загрузить из телефона“ … и далее мы сверяем со списком»:
 *     галочка и нажатие на название, «Выбрать всех»; «Загрузить» без задания
 *     — «не выгружали»; «Выгрузить на телефон» — задание на поставщика с его
 *     заказами дня, пометка «на телефоне», «Считать», список «На телефоне» на
 *     главной; посчитанного заново не выгрузить; «Загрузить с телефона» —
 *     сверка: ждали, телефон, сходится или недостача, «закрыть заказы»;
 *     телефон прислал новый счёт, пока сверяли, — «Оприходовать» не принимает
 *     старый, сверка обновляется; поправленное число принимается, штуки
 *     раскладываются по заказам, остаток растёт, задание закрыто; «Отозвать»;
 *     по заказам приняли, пока считали, — «сверка устарела», не принимает;
 *  7) 390 и 1366 — без горизонтальной прокрутки; без ошибок консоли.
 *
 * Данные заводит сам — три поставщика, товары, заказы через API, как в
 * работе, — и в конце всё удаляет.
 *
 *   node check-admin-receiving.mjs --base=http://localhost:3142
 *
 * Стенд: сборка на локальной базе. SHOTS=<папка> — скриншоты.
 */
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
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

if (!/localhost|127\.0\.0\.1/.test(BASE))
  throw new Error('Только локальный стенд: страж заводит пользователей, товары и заказы')

const fails = []
function check(ok, text) {
  console.log(`${ok ? '  ok  ' : ' ПРОВАЛ '} ${text}`)
  if (!ok)
    fails.push(text)
}

function psql(sql, vars = {}) {
  const args = ['exec', '-i', DB_CONTAINER, 'psql', '-U', 'postgres', '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1']
  for (const [k, v] of Object.entries(vars))
    args.push('-v', `${k}=${v}`)
  return execFileSync('docker', args, { input: sql, encoding: 'utf8' }).trim()
}

const serviceHeaders = { 'apikey': SERVICE, 'Authorization': `Bearer ${SERVICE}`, 'Content-Type': 'application/json' }
async function createUser(email) {
  const res = await fetch(`${SUPA}/auth/v1/admin/users`, { method: 'POST', headers: serviceHeaders, body: JSON.stringify({ email, password: PASSWORD, email_confirm: true }) })
  const user = await res.json()
  if (!res.ok)
    throw new Error(`пользователь ${email}: ${user.msg ?? res.status}`)
  return user.id
}
async function tokenFor(email) {
  const res = await fetch(`${SUPA}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { 'apikey': ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD }) })
  return (await res.json()).access_token
}
async function api(path, token, body) {
  const res = await fetch(`${BASE}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  let json = null
  try {
    json = await res.json()
  }
  catch {}
  return { status: res.status, json }
}

async function rest(path) {
  const res = await fetch(`${SUPA}/rest/v1/${path}`, { headers: serviceHeaders })
  return res.json()
}

const sleep = ms => new Promise(r => setTimeout(r, ms))
async function until(fn, ms = 15000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const value = await fn().catch(() => false)
    if (value)
      return value
    await sleep(200)
  }
  return false
}
const flat = t => (t ?? '').replace(/\s+/g, ' ').trim()

const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Almaty' }).format(new Date())
function addDays(day, n) {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
const tomorrow = addDays(today, 1)
function word(n, one, few, many) {
  const m10 = n % 10
  const m100 = n % 100
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many
}

// --- Данные ---
const stamp = Date.now()
const tail = String(stamp).slice(-9)
function ean13(twelve) {
  const sum = [...twelve].reduce((n, ch, i) => n + Number(ch) * (i % 2 ? 3 : 1), 0)
  return twelve + String((10 - (sum % 10)) % 10)
}
// Штрихкод — у куклы: таблица сверки его показывает, у остальных — прочерк
const BARCODE_A1 = ean13(`460${tail}`)
const SUP = { a: `Приёмка А ${tail}`, b: `Приёмка Б ${tail}`, c: `Приёмка В ${tail}`, d: `Приёмка Г ${tail}` }
const emails = { admin: `receiving-admin-${stamp}@example.test` }
const users = []
let d = null

function setup(adminId) {
  const out = psql(`
SELECT tgname AS t FROM pg_trigger
WHERE tgrelid = 'public.profiles'::regclass AND tgfoid = 'public.protect_profile_role_update()'::regprocedure \\gset
BEGIN;
ALTER TABLE public.profiles DISABLE TRIGGER :"t";
UPDATE public.profiles SET role = 'admin' WHERE id = :'admin';
ALTER TABLE public.profiles ENABLE TRIGGER :"t";
COMMIT;
BEGIN;
INSERT INTO public.suppliers (name, phone) VALUES ('${SUP.a}', '+7 701 000 00 44') RETURNING id AS sa \\gset
INSERT INTO public.suppliers (name) VALUES ('${SUP.b}') RETURNING id AS sb \\gset
INSERT INTO public.suppliers (name) VALUES ('${SUP.c}') RETURNING id AS sc \\gset
INSERT INTO public.suppliers (name) VALUES ('${SUP.d}') RETURNING id AS sd \\gset
INSERT INTO public.products (name, slug, price, sku, barcode, stock_quantity, is_active, supplier_id, cost_price)
VALUES ('Кукла приёмки ${tail}', 'probe-receiving-1-${tail}', 3000, 'PRCG-1-${tail}', '${BARCODE_A1}', 2, true, :'sa', 1500) RETURNING id AS a1 \\gset
INSERT INTO public.products (name, slug, price, sku, stock_quantity, is_active, supplier_id, cost_price)
VALUES ('Мяч приёмки ${tail}', 'probe-receiving-2-${tail}', 1500, 'PRCG-2-${tail}', 0, true, :'sa', 700) RETURNING id AS a2 \\gset
INSERT INTO public.products (name, slug, price, sku, stock_quantity, is_active, supplier_id, cost_price)
VALUES ('Пазл приёмки ${tail}', 'probe-receiving-3-${tail}', 2000, 'PRCG-3-${tail}', 1, true, :'sb', 900) RETURNING id AS b1 \\gset
INSERT INTO public.products (name, slug, price, sku, stock_quantity, is_active, supplier_id, cost_price)
VALUES ('Машинка приёмки ${tail}', 'probe-receiving-4-${tail}', 5000, 'PRCG-4-${tail}', 0, true, :'sc', 2500) RETURNING id AS c1 \\gset
INSERT INTO public.products (name, slug, price, sku, stock_quantity, is_active, supplier_id, cost_price)
VALUES ('Юла приёмки ${tail}', 'probe-receiving-5-${tail}', 800, 'PRCG-5-${tail}', 1, true, :'sd', 300) RETURNING id AS d1 \\gset
COMMIT;
SELECT json_build_object('sa', :'sa', 'sb', :'sb', 'sc', :'sc', 'sd', :'sd', 'a1', :'a1', 'a2', :'a2', 'b1', :'b1', 'c1', :'c1', 'd1', :'d1');
`, { admin: adminId })
  return JSON.parse(out.split('\n').pop())
}

function cleanup() {
  if (!d)
    return
  psql(`
BEGIN;
DELETE FROM public.stock_receipts WHERE order_id IN (SELECT id FROM public.supplier_orders WHERE supplier_id IN (:'sa', :'sb', :'sc', :'sd'));
DELETE FROM public.supplier_orders WHERE supplier_id IN (:'sa', :'sb', :'sc', :'sd');
DELETE FROM public.products WHERE id IN (:'a1', :'a2', :'b1', :'c1', :'d1');
-- Задания на телефон (receiving_tasks) уходят вместе с поставщиками: ON DELETE CASCADE
DELETE FROM public.suppliers WHERE id IN (:'sa', :'sb', :'sc', :'sd');
COMMIT;
`, d)
}

const browser = await chromium.launch()
const pages = []
const errors = []
const clippedToasts = []
const failed = []
// «Оприходовать» по устаревшему счёту отвечает 409 нарочно — так страница узнаёт, что счёт сменился; ждём его только у этих заданий
const expected409 = new Set()
try {
  const adminId = await createUser(emails.admin)
  users.push(adminId)
  d = setup(adminId)
  const token = await tokenFor(emails.admin)

  console.log('\n== заказы — через API, как в работе')
  // Поставщик и день поставки: товар ложится в формирующийся заказ своего поставщика
  async function placeOrder(items, expectedAt) {
    let id = null
    for (const [productId, quantity] of items) {
      const added = await api('/api/admin/deliveries/add', token, { productId, quantity, showOnReceipt: false })
      if (added.status !== 200)
        throw new Error(`в заказ: ${added.status} ${added.json?.message}`)
      id = added.json.id
    }
    const placed = await api(`/api/admin/deliveries/${id}/place`, token, { expectedAt })
    if (placed.status !== 200)
      throw new Error(`«Заказано»: ${placed.status} ${placed.json?.message}`)
    return { id, number: placed.json.number ?? null }
  }
  const a1 = await placeOrder([[d.a1, 5], [d.a2, 3]], today)
  // Поставщик поднял цену: во втором заказе мяч по 750 — цена снимается при «Заказано»
  psql(`UPDATE public.products SET cost_price = 750 WHERE id = :'id';`, { id: d.a2 })
  const a2 = await placeOrder([[d.a2, 2]], today)
  const b1 = await placeOrder([[d.b1, 4]], today)
  const c1 = await placeOrder([[d.c1, 6]], tomorrow)
  // У Г дата поставки не назначена — её покажет сегодняшний день
  const d1 = await placeOrder([[d.d1, 2]], null)
  // Б опаздывает: ждали позавчера, ночью ещё не перенесли
  psql(`UPDATE public.supplier_orders SET expected_at = :'day' WHERE id = :'id';`, { day: addDays(today, -2), id: b1.id })
  // По первому заказу А часть уже пришла
  const got = await api(`/api/admin/restock/orders/${a1.id}/receive`, token, { items: [{ productId: d.a1, quantity: 2 }], close: false })
  check(got.status === 200 && got.json.units === 2, `часть заказа А принята: ${got.json?.units} шт.`)

  const all = await api('/api/admin/deliveries', token)
  const orders = all.json.orders
  const num = id => orders.find(o => o.id === id)?.number
  check(all.status === 200 && all.json.ready === true && all.json.today === today, `данные поставок: сегодня ${all.json.today}`)
  // Сколько поставщиков ждём в день — по данным, независимо от страницы
  const open = orders.filter(o => o.status === 'ordered' || o.status === 'in_transit')
  const dayOf = o => !o.expectedAt ? null : o.expectedAt < today ? today : o.expectedAt
  const suppliersOn = day => new Set(open.filter(o => dayOf(o) === day).map(o => o.supplierId)).size
  const nToday = suppliersOn(today)
  const nTomorrow = suppliersOn(tomorrow)
  const datedToday = new Set(open.filter(o => dayOf(o) === today).map(o => o.supplierId))
  const nUndated = new Set(open.filter(o => !o.expectedAt && !datedToday.has(o.supplierId)).map(o => o.supplierId)).size
  const todayText = [
    nToday ? `ждём ${nToday} ${word(nToday, 'поставщика', 'поставщиков', 'поставщиков')}` : '',
    nUndated ? `без даты ${nUndated}` : '',
  ].filter(Boolean).join(', ') || 'поставок не ждём'
  // Задания на телефон — только с миграцией 20261128120000
  const tasksTable = psql(`SELECT to_regclass('public.receiving_tasks') IS NOT NULL;`) === 't'
  const receiving = await api('/api/admin/receiving', token)
  check(receiving.status === 200 && receiving.json.tasksReady === tasksTable && Array.isArray(receiving.json.tasks), `данные приёмки: задания ${receiving.json?.tasksReady ? 'есть' : 'ещё не включены'}, таблица ${tasksTable ? 'есть' : 'нет'}`)
  console.log(tasksTable ? '   (миграция 20261128120000 применена — проверяем задания)' : '   (миграции 20261128120000 нет — проверяем, что страница о ней говорит)')

  async function newPage(viewport, path) {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 })
    // «Текст недовоза» копирует в буфер — страж читает его оттуда
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE })
    // Окно подписки на Telegram (app.vue) перекрывает кнопки — как будто в нём уже нажали «Не сейчас»
    await ctx.addInitScript(() => localStorage.setItem('tg_modal_dismissed_at', String(Date.now())))
    // Описание тоста режется до двух строк (assets/css/toast.css), а локатор с hasText видит и
    // срезанное. Каждый показанный тост меряется: влезло ли описание (30.11.2026 не влезала
    // подсказка «На телефоне откройте «Приёмка товаров» — задание в списке «На телефоне»»)
    await ctx.exposeBinding('__toastClipped', (_src, text) => clippedToasts.push(`${viewport.width}: ${text}`))
    await ctx.addInitScript(() => {
      new MutationObserver(() => {
        for (const t of document.querySelectorAll('[data-sonner-toast]:not([data-clip-seen])')) {
          t.setAttribute('data-clip-seen', '')
          setTimeout(() => {
            const desc = t.querySelector('[data-description]')
            if (desc && desc.scrollHeight > desc.clientHeight + 1)
              window.__toastClipped(`${t.querySelector('[data-title]')?.textContent} / ${desc.textContent}`)
          }, 300)
        }
      }).observe(document, { childList: true, subtree: true })
    })
    const page = await ctx.newPage()
    pages.push(page)
    page.on('pageerror', e => errors.push(e.message))
    page.on('console', m => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && !m.text().includes('[nuxt-gtag]')
      // Без `functions serve` функции бота нет: обёртка fetch у @nuxtjs/supabase пишет об этом в консоль
      && !m.text().includes('/functions/v1/receiving-telegram')
      && errors.push(`${m.text().slice(0, 200)} @ ${page.url().replace(BASE, '')} ${new Date().toISOString().slice(11, 23)}`))
    // «Profile loading error: Failed to fetch» плавает (30.11.2026: 2 красных прогона из 6, место не поймано) — где и когда
    page.on('requestfailed', r => r.url().includes('/rest/v1/profiles') && console.log(`   [профиль оборван: ${r.failure()?.errorText} @ ${page.url().replace(BASE, '')} ${new Date().toISOString().slice(11, 23)}]`))
    page.on('response', (r) => {
      // Известное, не отсюда: предзагрузка данных ссылок шапки на пустой локальной
      // базе (404), серверная корзина вошедшего без корзины (406), фото — бакеты пустые (400)
      if (r.status() >= 400 && !/\/_payload\.json/.test(r.url()) && !(r.status() === 406 && r.url().includes('/rest/v1/server_carts'))
        && !(r.status() === 400 && r.url().startsWith(`${SUPA}/storage/v1/object/public/`))
        && !(r.status() === 409 && [...expected409].some(id => r.url().endsWith(`/api/admin/receiving/tasks/${id}/receive`)))
        // «Выгрузить на телефон» зовёт и бот (receiving-telegram): у этого админа Telegram не
        // привязан, а без `functions serve` функции нет вовсе — бот проверяет check-tg-receiving.mjs
        && !r.url().includes('/functions/v1/receiving-telegram')) {
        failed.push(`${r.status()} ${r.url().replace(BASE, '')}`)
      }
    })
    await page.goto(`${BASE}/about`, { waitUntil: 'load', timeout: 120000 })
    await page.waitForFunction(() => document.querySelector('#__nuxt')?.__vue_app__, null, { timeout: 30000 })
    // После входа магазин грузит профиль (SIGNED_IN). Уйти раньше — запрос оборвётся, и в консоли
    // останется «Profile loading error: Failed to fetch» (как в check-admin-purchasing; 29.11.2026 так покраснел прогон)
    const profileDone = page.waitForEvent('requestfinished', { predicate: r => r.url().includes('/rest/v1/profiles'), timeout: 15000 }).catch(() => null)
    const loginError = await page.evaluate(async ({ email, password }) => {
      const nuxt = document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$nuxt
      const { error } = await nuxt.$supabase.client.auth.signInWithPassword({ email, password })
      return error?.message ?? null
    }, { email: emails.admin, password: PASSWORD })
    if (loginError)
      throw new Error(`вход: ${loginError}`)
    await profileDone
    if (path)
      await gotoLoaded(page, `${BASE}${path}`)
    return page
  }
  // Каждая полная загрузка вошедшего заново грузит профиль (INITIAL_SESSION). Уйти раньше —
  // запрос оборвётся, в консоли «Profile loading error: Failed to fetch» (30.11.2026 так
  // покраснел прогон на переходе к «30 февраля» — та страница не ждёт данных)
  async function gotoLoaded(page, url) {
    const profile = page.waitForEvent('requestfinished', { predicate: r => r.url().includes('/rest/v1/profiles'), timeout: 15000 }).catch(() => null)
    await page.goto(url, { waitUntil: 'load', timeout: 120000 })
    await profile
  }
  const noHScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
  const card = (page, supplierId) => page.locator(`[data-testid=receiving-supplier][data-supplier="${supplierId}"]`)
  const dayLoaded = (page, day) => page.locator(`[data-testid=receiving-day-page][data-day="${day}"] [data-testid=receiving-day-suppliers]`).waitFor({ timeout: 30000 })

  console.log('\n== дашборд «Умный закуп»')
  const desk = await newPage({ width: 1366, height: 900 }, '/admin/purchasing')
  const button = desk.locator('[data-testid=purchasing-pages] a[href="/admin/receiving"]')
  await button.waitFor({ timeout: 30000 })
  check(flat(await button.innerText()) === 'Приёмка товаров' && await button.locator('svg').count() === 1, 'кнопка «Приёмка товаров» с иконкой')
  await button.click()
  await desk.waitForURL(`${BASE}/admin/receiving`, { timeout: 30000 })

  console.log('\n== календарь, 1366')
  await desk.locator('[data-testid=delivery-calendar]').waitFor({ timeout: 30000 })
  const todayCell = desk.locator(`[data-testid=calendar-day][data-day="${today}"]`)
  check(await todayCell.getAttribute('aria-pressed') === 'true', 'сегодня выбрано')
  check(Number(await todayCell.getAttribute('data-count')) === nToday && nToday >= 2, `у сегодня — ${await todayCell.getAttribute('data-count')} поставщиков, по данным ${nToday}`)
  const openToday = flat(await desk.locator('[data-testid=receiving-open-today]').innerText())
  check(openToday.startsWith('Сегодня, ') && openToday.endsWith(`— ${todayText}`) && nUndated >= 1, `кнопка: «${openToday}»`)
  check(await noHScroll(desk), '1366 — без горизонтальной прокрутки')
  if (SHOTS)
    await desk.screenshot({ path: `${SHOTS}/receiving-calendar-1366.png`, fullPage: true })

  // Завтра может оказаться в следующем месяце — листнуть
  if (tomorrow.slice(0, 7) !== today.slice(0, 7) && !await desk.locator(`[data-testid=calendar-day][data-day="${tomorrow}"]`).count())
    await desk.locator('[data-testid=calendar-next]').click()
  const tomorrowCell = desk.locator(`[data-testid=calendar-day][data-day="${tomorrow}"]`)
  check(Number(await tomorrowCell.getAttribute('data-count')) === nTomorrow && nTomorrow >= 1, `у завтра — ${await tomorrowCell.getAttribute('data-count')}, по данным ${nTomorrow}`)
  await tomorrowCell.click()
  await desk.waitForURL(`${BASE}/admin/receiving/${tomorrow}`, { timeout: 30000 })
  await dayLoaded(desk, tomorrow)
  check(true, `нажатие на день открыло /admin/receiving/${tomorrow}`)

  console.log('\n== завтра')
  check(await card(desk, d.sc).count() === 1 && await card(desk, d.sa).count() === 0 && await card(desk, d.sb).count() === 0, 'завтра — только В')
  check(flat(await desk.locator('[data-testid=receiving-day-title]').innerText()).startsWith(`${Number(tomorrow.slice(8))} `), `заголовок: «${flat(await desk.locator('[data-testid=receiving-day-title]').innerText())}»`)
  check(flat(await card(desk, d.sc).locator('[data-testid=receiving-supplier-order]').innerText()).startsWith(`№${num(c1.id)} · 1 позиция, 6 шт.`), 'заказ В: номер, 1 позиция, 6 шт.')
  check(await desk.locator('[data-testid=receiving-day-today]').count() === 1, 'не сегодня — есть «Сегодня»')
  const backLabel = flat(await desk.locator('[data-testid=admin-back-label]').innerText().catch(() => ''))
  check(backLabel === 'Приёмка товаров', `«назад» в шапке — «${backLabel}»`)

  console.log('\n== стрелкой — сегодня')
  await desk.locator('[data-testid=receiving-day-prev]').click()
  await desk.waitForURL(`${BASE}/admin/receiving/${today}`, { timeout: 30000 })
  await dayLoaded(desk, today)
  check(flat(await desk.locator('[data-testid=receiving-day-title]').innerText()).startsWith('Сегодня, '), `заголовок: «${flat(await desk.locator('[data-testid=receiving-day-title]').innerText())}»`)
  check(await card(desk, d.sa).count() === 1 && await card(desk, d.sb).count() === 1 && await card(desk, d.sc).count() === 0, 'сегодня — А и Б, без В')
  check(await card(desk, d.sd).count() === 1 && flat(await card(desk, d.sd).locator('[data-testid=receiving-supplier-order]').innerText()) === `№${num(d1.id)} · 1 позиция, 2 шт. · без даты поставки`, `Г без даты — сегодня с пометкой: «${flat(await card(desk, d.sd).locator('[data-testid=receiving-supplier-order]').innerText().catch(() => ''))}»`)
  check(await card(desk, d.sa).locator('[data-testid=receiving-supplier-undated]').count() === 0, 'у А пометки «без даты» нет')
  const aOrders = await card(desk, d.sa).locator('[data-testid=receiving-supplier-order]').allInnerTexts()
  check(aOrders.length === 2 && flat(aOrders[0]).startsWith(`№${Math.min(num(a1.id), num(a2.id))} `) && flat(aOrders[1]).startsWith(`№${Math.max(num(a1.id), num(a2.id))} `), `у А два заказа по номерам: ${aOrders.map(flat).join(' | ')}`)
  check(flat(await card(desk, d.sa).locator('[data-testid=receiving-supplier-waiting]').innerText()) === 'часть уже принята — ждём ещё 8 шт.', 'А: часть принята — ждём ещё 8 шт. (10 − 2)')
  check(await card(desk, d.sb).locator('[data-testid=receiving-supplier-late]').count() === 1 && await card(desk, d.sa).locator('[data-testid=receiving-supplier-late]').count() === 0, 'Б опаздывает — пометка; А — без')
  check(await card(desk, d.sb).locator('[data-testid=receiving-supplier-waiting]').count() === 0, 'Б: ничего не принято — без «ждём ещё»')
  check(await card(desk, d.sa).locator('[data-testid=receiving-supplier-link]').getAttribute('href') === `/admin/deliveries/${d.sa}`, 'ссылка на заказы поставщика')
  const rec = desk.locator(`[data-testid=receiving-received][data-supplier="${d.sa}"]`)
  check(await rec.count() === 1 && flat(await rec.innerText()).includes(`№${num(a1.id)} · 1 позиция, 2 шт. · в `), `принято сегодня: «${flat(await rec.innerText().catch(() => ''))}»`)
  check(await desk.locator('[data-testid=receiving-day-today]').count() === 0, 'сегодня — без «Сегодня»')
  if (SHOTS)
    await desk.screenshot({ path: `${SHOTS}/receiving-day-1366.png`, fullPage: true })

  console.log('\n== назад историей — снова завтра, не сегодняшний список')
  await desk.goBack()
  await desk.waitForURL(`${BASE}/admin/receiving/${tomorrow}`, { timeout: 30000 })
  await dayLoaded(desk, tomorrow)
  await sleep(500)
  check(await card(desk, d.sc).count() === 1 && await card(desk, d.sa).count() === 0, 'после «назад» — список завтрашнего дня')

  console.log('\n== прошедший день')
  await gotoLoaded(desk, `${BASE}/admin/receiving/${addDays(today, -2)}`)
  await dayLoaded(desk, addDays(today, -2))
  check(await card(desk, d.sb).count() === 0, 'опоздавшего Б в его прошедшем дне нет — он в сегодняшнем')
  const empty = flat(await desk.locator('[data-testid=receiving-day-empty]').innerText().catch(() => ''))
  check(empty === 'На этот день поставок не ждём. Опоздавшие поставки — в сегодняшнем дне.' || (await desk.locator('[data-testid=receiving-supplier]').count()) > 0, `пусто: «${empty}»`)
  await desk.locator('[data-testid=receiving-day-calendar]').click()
  await desk.waitForURL(`${BASE}/admin/receiving`, { timeout: 30000 })
  check(true, '«Календарь» — на календарь')
  await desk.locator('[data-testid=receiving-open-today]').click()
  await desk.waitForURL(`${BASE}/admin/receiving/${today}`, { timeout: 30000 })
  await dayLoaded(desk, today)
  check(await card(desk, d.sa).count() === 1, '«Сегодня, …» — на сегодняшний день')

  console.log('\n== несуществующая дата')
  await gotoLoaded(desk, `${BASE}/admin/receiving/2026-02-30`)
  await desk.locator('[data-testid=receiving-day-invalid]').waitFor({ timeout: 30000 })
  check(flat(await desk.locator('[data-testid=receiving-day-invalid]').innerText()).startsWith('Такой даты нет.'), '30 февраля — «Такой даты нет»')

  // Тост — по заголовку с начала и с учётом регистра: hasText строкой ищет подстроку без учёта
  // регистра, и «На телефоне: Б» находился в описании старого тоста «…ещё считают на телефоне: Б»
  const esc = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const toast = (page, text) => page.locator('[data-sonner-toast]').filter({ has: page.locator('[data-title]', { hasText: new RegExp(`^${esc(text)}`) }) })
  // Галочка — поставить, если её нет; нажатие на стоящую её снимает
  async function pick(page, supplierId) {
    if (await card(page, supplierId).getAttribute('data-selected') !== 'true')
      await card(page, supplierId).locator('[data-testid=receiving-supplier-check]').click()
  }
  const selectedCount = page => page.locator('[data-testid=receiving-supplier][data-selected=true]').count()
  const chosenText = async page => flat(await page.locator('[data-testid=receiving-chosen]').innerText())
  const checkOf = (page, taskId) => page.locator(`[data-testid=receiving-check][data-task="${taskId}"]`)
  // Снимок панели сверки без тостов поверх таблицы; стиль снимается, чтобы не мешать проверкам тостов
  async function shotWithoutToasts(page, el, path) {
    const style = await page.addStyleTag({ content: '[data-sonner-toaster]{visibility:hidden!important}' })
    await el.screenshot({ path })
    await style.evaluate(node => node.remove())
  }
  // Ячейки строки таблицы сверки — текстом, пробелы схлопнуты (в ценах — неразрывные)
  const cellsOf = (el, productId) => el.locator(`[data-testid=receiving-check-line][data-product="${productId}"]`).evaluate((tr) => {
    const t = id => (tr.querySelector(`[data-testid=${id}]`)?.textContent ?? '').replace(/\s+/g, ' ').trim()
    return { sku: t('receiving-check-sku'), barcode: t('receiving-check-barcode'), price: t('receiving-check-price'), cost: t('receiving-check-cost'), ordered: t('receiving-check-ordered'), phone: t('receiving-check-phone'), state: t('receiving-check-state'), sum: t('receiving-check-sum') }
  })
  const totalsOf = el => el.locator('[data-testid=receiving-check-total]').evaluate((tr) => {
    const t = id => (tr.querySelector(`[data-testid=${id}]`)?.textContent ?? '').replace(/\s+/g, ' ').trim()
    return { ordered: t('receiving-check-total-ordered'), accepted: t('receiving-check-total-accepted'), sum: t('receiving-check-total-sum') }
  })
  const linesOf = el => el.locator('[data-testid=receiving-check-line]').evaluateAll(els => els.map(e => `${e.dataset.state}:${e.querySelector('[data-testid=receiving-check-qty]').value}`).join(','))
  const taskRow = async id => (await rest(`receiving_tasks?select=id,supplier_id,order_ids,status,day,revision,counts,base,accepted&id=eq.${id}`))[0]
  const stockOf = async id => (await rest(`products?select=stock_quantity&id=eq.${id}`))[0].stock_quantity
  async function refresh(page) {
    await page.getByRole('button', { name: 'Обновить' }).click()
    await sleep(300)
    await page.locator('[data-testid=receiving-day-page] [data-testid=receiving-day-suppliers]').waitFor({ timeout: 30000 })
    await until(async () => !(await page.getByRole('button', { name: 'Обновить' }).isDisabled()), 15000)
  }

  await gotoLoaded(desk, `${BASE}/admin/receiving/${today}`)
  await dayLoaded(desk, today)
  if (!tasksTable) {
    console.log('\n== без миграции 20261128120000')
    check(await desk.locator('[data-testid=receiving-no-tasks]').isVisible() && /после миграции базы 20261128120000/.test(flat(await desk.locator('[data-testid=receiving-no-tasks]').innerText())), 'день: «Выгрузка на телефон заработает после миграции»')
    check(await desk.locator('[data-testid=receiving-toolbar]').count() === 0 && await desk.locator('[data-testid=receiving-supplier-check]').count() === 0 && await card(desk, d.sa).count() === 1, 'меню и галочек нет, поставщики видны')
    const sendNo = await api('/api/admin/receiving/send', token, { orderIds: [a1.id], day: today })
    const docNo = await api(`/api/admin/receiving/tasks/${randomUUID()}`, token)
    const upNo = await api(`/api/admin/receiving/tasks/${randomUUID()}/upload`, token, { counts: { [d.a1]: 1 }, base: 0 })
    check(sendNo.status === 409 && docNo.status === 409 && upNo.status === 409 && /после миграции базы 20261128120000/.test(sendNo.json?.message), `маршруты заданий — 409 «${sendNo.json?.message}»`)
  }
  else {
    console.log('\n== галочки и меню')
    const sendBtn = desk.locator('[data-testid=receiving-send]')
    const loadBtn = desk.locator('[data-testid=receiving-load]')
    check(await desk.locator('[data-testid=receiving-toolbar]').isVisible() && await desk.locator('[data-testid=receiving-no-tasks]').count() === 0, 'меню над списком поставщиков')
    check(await sendBtn.isDisabled() && await loadBtn.isDisabled() && await chosenText(desk) === 'Выбрать всех', 'никто не выбран — «Выгрузить» и «Загрузить» неактивны')
    await pick(desk, d.sa)
    check(await card(desk, d.sa).getAttribute('data-selected') === 'true' && await chosenText(desk) === 'Выбрано: 1' && !(await sendBtn.isDisabled()), 'галочка у А — «Выбрано: 1», кнопки активны')
    await card(desk, d.sb).locator('[data-testid=receiving-supplier-name]').click()
    check(await card(desk, d.sb).getAttribute('data-selected') === 'true' && await chosenText(desk) === 'Выбрано: 2', 'нажатие на название Б — тоже галочка')
    const total = await desk.locator('[data-testid=receiving-supplier]').count()
    await desk.locator('[data-testid=receiving-select-all]').click()
    check(await chosenText(desk) === `Выбрано: ${total}`, `«Выбрать всех» — все ${total}`)
    await desk.locator('[data-testid=receiving-select-all]').click()
    check(await chosenText(desk) === 'Выбрать всех' && await desk.locator('[data-testid=receiving-supplier][data-selected=true]').count() === 0, 'ещё раз — никого')

    console.log('\n== «Загрузить с телефона» — пока нечего')
    await pick(desk, d.sa)
    await loadBtn.click()
    await toast(desk, 'С телефона загружать нечего').waitFor({ timeout: 15000 })
    check(flat(await toast(desk, 'С телефона загружать нечего').innerText()).includes(`не выгружали на телефон: ${SUP.a}`), `тост: «${flat(await toast(desk, 'С телефона загружать нечего').innerText())}»`)
    check(await desk.locator('[data-testid=receiving-check]').count() === 0, 'сверки нет')

    console.log('\n== «Выгрузить на телефон» — А и Б')
    await pick(desk, d.sb)
    await sendBtn.click()
    await toast(desk, `На телефоне: ${SUP.a}, ${SUP.b}`).waitFor({ timeout: 15000 })
    const sent = await rest(`receiving_tasks?select=id,supplier_id,order_ids,status,day&supplier_id=in.(${d.sa},${d.sb})`)
    const taskA = sent.find(t => t.supplier_id === d.sa)
    const taskB = sent.find(t => t.supplier_id === d.sb)
    check(sent.length === 2 && taskA?.status === 'sent' && taskB?.status === 'sent' && taskA.day === today, `по заданию на поставщика: ${sent.map(t => t.status).join(', ')}`)
    check([...taskA.order_ids].sort().join() === [a1.id, a2.id].sort().join() && taskB.order_ids.join() === b1.id, 'в задании А — оба его заказа дня, у Б — опоздавший')
    await until(async () => await card(desk, d.sa).getAttribute('data-task-status') === 'sent', 15000)
    check(flat(await card(desk, d.sa).locator('[data-testid=receiving-supplier-phone]').innerText()) === 'на телефоне' && await card(desk, d.sb).getAttribute('data-task-status') === 'sent', 'у А и Б — «на телефоне»')
    const lineA = flat(await card(desk, d.sa).locator('[data-testid=receiving-supplier-task]').innerText())
    const [n1, n2] = [num(a1.id), num(a2.id)].sort((x, y) => x - y)
    check(lineA.startsWith('Выгружено на телефон в ') && lineA.includes(`№${n1}, №${n2}`), `строка задания: «${lineA}»`)
    check(await card(desk, d.sa).locator('[data-testid=receiving-supplier-count]').getAttribute('href') === `/admin/receiving/count/${taskA.id}`, '«Считать» — на счёт задания')
    check(await desk.locator('[data-testid=receiving-supplier][data-selected=true]').count() === 0, 'после выгрузки галочки сняты')
    if (SHOTS)
      await desk.screenshot({ path: `${SHOTS}/receiving-sent-1366.png`, fullPage: true })

    console.log('\n== «На телефоне» на главной приёмки')
    const list = await newPage({ width: 390, height: 844 }, '/admin/receiving')
    await list.locator('[data-testid=receiving-phone]').waitFor({ timeout: 30000 })
    const rowA = list.locator(`[data-testid=receiving-phone-task][data-task="${taskA.id}"]`)
    check(await rowA.count() === 1 && flat(await rowA.innerText()).startsWith(`${SUP.a} №${n1}, №${n2} · считаем`), `строка А: «${flat(await rowA.innerText().catch(() => ''))}»`)
    check(await rowA.locator('[data-testid=receiving-phone-count]').getAttribute('href') === `/admin/receiving/count/${taskA.id}` && await list.locator(`[data-testid=receiving-phone-task][data-task="${taskB.id}"]`).count() === 1, '«Считать» у А, Б тоже в списке')
    check(await noHScroll(list), '«На телефоне» на 390 — без горизонтальной прокрутки')
    if (SHOTS)
      await list.screenshot({ path: `${SHOTS}/receiving-phone-list-390.png`, fullPage: true })

    console.log('\n== телефон прислал счёт А')
    // Телефон — запросом, как его страница «Отправить на ноутбук»: кукла 3 из 3, мяч 4 из 5
    const up1 = await api(`/api/admin/receiving/tasks/${taskA.id}/upload`, token, { counts: { [d.a1]: 3, [d.a2]: 4 }, base: 2 })
    check(up1.status === 200 && up1.json.revision === 1 && up1.json.units === 7, `счёт А: ${up1.status} ${up1.json?.units} шт., счёт №${up1.json?.revision}`)
    await refresh(desk)
    await until(async () => await card(desk, d.sa).getAttribute('data-task-status') === 'uploaded', 15000)
    check(flat(await card(desk, d.sa).locator('[data-testid=receiving-supplier-phone]').innerText()) === 'посчитано на телефоне', 'у А — «посчитано на телефоне»')
    check(flat(await card(desk, d.sa).locator('[data-testid=receiving-supplier-task]').innerText()).includes('— отметьте и «Загрузить с телефона»'), 'подсказка: отметьте и «Загрузить с телефона»')
    await until(async () => flat(await list.locator(`[data-testid=receiving-phone-task][data-task="${taskA.id}"]`).innerText()).includes('посчитано'), 1000)
    // Посчитанное заново не выгрузить — счёт бы пропал
    await pick(desk, d.sa)
    await sendBtn.click()
    await toast(desk, 'Счёт с телефона ждёт сверки').waitFor({ timeout: 15000 })
    check((await taskRow(taskA.id)).status === 'uploaded', 'посчитанного А заново не выгрузить — задание не тронуто')

    console.log('\n== «Загрузить с телефона» — сверка')
    await pick(desk, d.sb)
    await loadBtn.click()
    await toast(desk, `Загружено с телефона: ${SUP.a}`).waitFor({ timeout: 15000 })
    check(flat(await toast(desk, `Загружено с телефона: ${SUP.a}`).innerText()).includes(`ещё считают на телефоне: ${SUP.b}`), 'Б ещё считают — сказано')
    check(await selectedCount(desk) === 0, 'после «Загрузить с телефона» галочки сняты')
    const chk = checkOf(desk, taskA.id)
    await chk.waitFor({ timeout: 10000 })
    check(await desk.locator('[data-testid=receiving-check]').count() === 1, 'сверка — только у А')
    // Кукла: ждали 3 (5 − 2 принятых), телефон 3; мяч: ждали 5 (3 + 2 по двум заказам), телефон 4
    check(await linesOf(chk) === 'ok:3,short:4', `строки: ${await linesOf(chk)}`)
    // Таблица «как в накладной» (30.11.2026): колонки, ячейки строк, итого
    const heads = (await chk.locator('[data-testid=receiving-check-table] thead th').allInnerTexts()).map(flat)
    check(heads.join('|') === '№|Наименование|Артикул|Штрихкод|Цена на сайте|Цена закупа|Заказано|Принято|Расхождение|Сумма закупа', `колонки: ${heads.join(' | ')}`)
    const doll = await cellsOf(chk, d.a1)
    const ball = await cellsOf(chk, d.a2)
    check(JSON.stringify(doll) === JSON.stringify({ sku: `PRCG-1-${tail}`, barcode: BARCODE_A1, price: '3 000 ₸', cost: '1 500 ₸', ordered: '3 из 5', phone: '', state: 'сходится', sum: '4 500 ₸' }), `кукла: ${JSON.stringify(doll)}`)
    // Мяч — в двух заказах по 700 и 750: обе цены видны, сумма — как разложит база:
    // 3 шт. в старый по 700, 1 — в новый по 750
    check(JSON.stringify(ball) === JSON.stringify({ sku: `PRCG-2-${tail}`, barcode: '—', price: '1 500 ₸', cost: '700 / 750 ₸', ordered: '5', phone: '', state: 'не хватает 1', sum: '2 850 ₸' }), `мяч: ${JSON.stringify(ball)}`)
    check(JSON.stringify(await totalsOf(chk)) === JSON.stringify({ ordered: '8', accepted: '7', sum: '7 350 ₸' }), `итого: ${JSON.stringify(await totalsOf(chk))}`)
    check(flat(await chk.locator('[data-testid=receiving-check-money]').innerText()) === 'По закупке: заказано 8 шт. на 8 100 ₸, принято 7 шт. на 7 350 ₸. В продаже принятое — 15 000 ₸.', `деньги: «${flat(await chk.locator('[data-testid=receiving-check-money]').innerText())}»`)
    // Недовоз (30.11.2026): мяч 4 из 5 — не хватит 1 в новом заказе А, по его цене 750
    const shortBox = chk.locator('[data-testid=receiving-check-shortage]')
    const shortLine = async () => (await shortBox.count()) ? flat(await shortBox.locator('[data-testid=receiving-check-shortage-text]').innerText()) : ''
    check(await shortLine() === 'Не хватает 1 шт. на 750 ₸ по закупке', `недовоз: «${await shortLine()}»`)
    await shortBox.locator('[data-testid=receiving-check-shortage-copy]').click()
    await toast(desk, `Текст недовоза скопирован: ${SUP.a}`).waitFor({ timeout: 10000 })
    const copiedShort = (await desk.evaluate(() => navigator.clipboard.readText())).replace(/\xA0/g, ' ')
    const expectedShort = [
      `Здравствуйте! Магазин «Ухтышка», заказ №${num(a2.id)} от ${today.split('-').reverse().join('.')} — не довезли:`,
      '',
      `1. PRCG-2-${tail} — Мяч приёмки ${tail} — 1 шт. × 750 ₸ = 750 ₸`,
      '',
      'Всего: 1 позиция, 1 шт. на 750 ₸',
    ].join('\n')
    check(copiedShort === expectedShort, `текст недовоза: ${JSON.stringify(copiedShort)}`)
    const waShort = await shortBox.locator('[data-testid=receiving-check-shortage-whatsapp]').getAttribute('href')
    check(Boolean(waShort?.startsWith('https://wa.me/77010000044?text=')) && decodeURIComponent(waShort.split('?text=')[1]).replace(/\xA0/g, ' ') === expectedShort, `WhatsApp поставщику с тем же текстом: ${waShort?.slice(0, 40)}…`)
    // Телефон: блок недовоза переносится, страница вбок не ездит
    await desk.setViewportSize({ width: 390, height: 844 })
    await sleep(300)
    const shortFits = await shortBox.evaluate(el => el.getBoundingClientRect().right <= window.innerWidth + 0.5 && document.documentElement.scrollWidth <= window.innerWidth)
    check(shortFits, 'недовоз на 390 — в ширину экрана, без горизонтальной прокрутки')
    if (SHOTS)
      await shotWithoutToasts(desk, shortBox, `${SHOTS}/receiving-shortage-390.png`)
    await desk.setViewportSize({ width: 1366, height: 900 })
    await sleep(300)
    check(await chk.locator('[data-testid=receiving-check-table]').evaluate(el => el.scrollWidth <= el.clientWidth), `на 1366 таблица помещается без прокрутки: ${await chk.locator('[data-testid=receiving-check-table]').evaluate(el => `${el.scrollWidth}/${el.clientWidth}`)}`)
    check(flat(await chk.locator('[data-testid=receiving-check-summary]').innerText()) === 'Сходится 1 из 2 строк · не хватает в 1.', `итог: «${flat(await chk.locator('[data-testid=receiving-check-summary]').innerText())}»`)
    check(await chk.locator('[data-testid=receiving-check-close]').isVisible() && flat(await chk.locator('[data-testid=receiving-check-accept]').innerText()) === 'Оприходовать 7 шт.', 'недостача — «закрыть заказы»; «Оприходовать 7 шт.»')
    if (SHOTS) {
      await desk.screenshot({ path: `${SHOTS}/receiving-check-1366.png`, fullPage: true })
      await shotWithoutToasts(desk, chk, `${SHOTS}/receiving-check-table-1366.png`)
    }

    console.log('\n== пока сверяли, телефон прислал новый счёт')
    const up2 = await api(`/api/admin/receiving/tasks/${taskA.id}/upload`, token, { counts: { [d.a1]: 3, [d.a2]: 5 }, base: 2 })
    check(up2.status === 200 && up2.json.revision === 2, `второй счёт: №${up2.json?.revision}`)
    const stockBefore = [await stockOf(d.a1), await stockOf(d.a2)]
    expected409.add(taskA.id)
    await chk.locator('[data-testid=receiving-check-accept]').click()
    await chk.locator('[data-testid=receiving-check-notice]').waitFor({ timeout: 15000 })
    check(flat(await chk.locator('[data-testid=receiving-check-notice]').innerText()).startsWith('Телефон прислал новый счёт'), `плашка: «${flat(await chk.locator('[data-testid=receiving-check-notice]').innerText())}»`)
    check(JSON.stringify([await stockOf(d.a1), await stockOf(d.a2)]) === JSON.stringify(stockBefore) && (await taskRow(taskA.id)).status === 'uploaded', 'старый счёт не принят — остатки прежние')
    check(await until(async () => await linesOf(chk) === 'ok:3,ok:5', 5000) && await chk.locator('[data-testid=receiving-check-close]').count() === 0 && flat(await chk.locator('[data-testid=receiving-check-accept]').innerText()) === 'Оприходовать 8 шт.', `сверка — по новому счёту: ${await linesOf(chk)}`)

    console.log('\n== поправили число — «Оприходовать»')
    const qtyA1 = chk.locator(`[data-testid=receiving-check-line][data-product="${d.a1}"] [data-testid=receiving-check-qty]`)
    await qtyA1.fill('2')
    await qtyA1.press('Tab')
    check(await linesOf(chk) === 'short:2,ok:5' && await chk.locator('[data-testid=receiving-check-close]').isVisible() && flat(await chk.locator('[data-testid=receiving-check-accept]').innerText()) === 'Оприходовать 7 шт.', `кукла 2 — недостача: ${await linesOf(chk)}`)
    // Поправили число — счёт телефона на виду, сумма и итого пересчитаны: 2 × 1 500 + 3 × 700 + 2 × 750
    const dollEdited = await cellsOf(chk, d.a1)
    check(dollEdited.phone === 'телефон 3' && dollEdited.sum === '3 000 ₸' && JSON.stringify(await totalsOf(chk)) === JSON.stringify({ ordered: '8', accepted: '7', sum: '6 600 ₸' }), `кукла 2 — «${dollEdited.phone}», сумма ${dollEdited.sum}, итого ${JSON.stringify(await totalsOf(chk))}`)
    // Мяч теперь 5 из 5, кукла 2 из 3 — не хватит 1 по 1 500 в старом заказе
    check(await shortLine() === 'Не хватает 1 шт. на 1 500 ₸ по закупке', `недовоз после правки: «${await shortLine()}»`)
    const tableSum = Number((await totalsOf(chk)).sum.replace(/\D/g, ''))
    await chk.locator('[data-testid=receiving-check-accept]').click()
    const okToast = toast(desk, `Оприходовано 7 шт. — ${SUP.a}`)
    await okToast.waitFor({ timeout: 20000 })
    check(flat(await okToast.innerText()).includes(`Закрыт №${num(a2.id)}`) && flat(await okToast.innerText()).includes(`№${num(a1.id)} — ждём остальное`), `тост: «${flat(await okToast.innerText())}»`)
    check(await stockOf(d.a1) === stockBefore[0] + 2 && await stockOf(d.a2) === stockBefore[1] + 5, `остатки: кукла ${stockBefore[0]}→${await stockOf(d.a1)}, мяч ${stockBefore[1]}→${await stockOf(d.a2)}`)
    const doneA = await taskRow(taskA.id)
    check(doneA.status === 'done' && doneA.accepted.length === 2, `задание А — ${doneA.status}`)
    const ordersA = await rest(`supplier_orders?select=id,status,supplier_order_items(product_id,quantity,received_quantity,cost_price)&id=in.(${a1.id},${a2.id})`)
    const oA1 = ordersA.find(o => o.id === a1.id)
    const oA2 = ordersA.find(o => o.id === a2.id)
    const got1 = Object.fromEntries(oA1.supplier_order_items.map(i => [i.product_id, i.received_quantity]))
    // Мяч 5: старый заказ — до заказанного (3), остальное — новому (2)
    check(oA1.status === 'in_transit' && got1[d.a1] === 4 && got1[d.a2] === 3 && oA2.status === 'received' && oA2.supplier_order_items[0].received_quantity === 2, `по заказам: №${num(a1.id)} ${oA1.status} (кукла ${got1[d.a1]}, мяч ${got1[d.a2]}), №${num(a2.id)} ${oA2.status}`)
    // «Итого» таблицы — то, что база записала: принятое сейчас × цена закупа своего заказа
    // (кукла 2 из 4 пришли раньше, частичной приёмкой)
    const before = { [`${a1.id}:${d.a1}`]: 2 }
    const costInDb = ordersA.flatMap(o => o.supplier_order_items.map(i => (i.received_quantity - (before[`${o.id}:${i.product_id}`] ?? 0)) * Number(i.cost_price ?? 0))).reduce((a, b) => a + b, 0)
    check(tableSum === 6600 && costInDb === tableSum, `по закупке: в таблице ${tableSum} ₸, в базе ${costInDb} ₸`)
    await until(async () => await card(desk, d.sa).getAttribute('data-task-status') === '', 15000)
    check(await checkOf(desk, taskA.id).count() === 0 && await card(desk, d.sa).locator('[data-testid=receiving-supplier-order]').count() === 1, 'сверка ушла; у А остался открытый заказ')
    check(flat(await desk.locator(`[data-testid=receiving-received][data-supplier="${d.sa}"]`).innerText()).includes(`№${n1}, №${n2}`), 'А — в «Принято в этот день» с обоими заказами')

    console.log('\n== «Отозвать» задание Б')
    await pick(desk, d.sb)
    await card(desk, d.sb).locator('[data-testid=receiving-cancel]').click()
    check(flat(await card(desk, d.sb).locator('[data-testid=receiving-supplier-task]').innerText()).includes('Отозвать с телефона?'), 'спрашивает «Отозвать с телефона?»')
    await card(desk, d.sb).locator('[data-testid=receiving-cancel-yes]').click()
    await toast(desk, `Задание отозвано: ${SUP.b}`).waitFor({ timeout: 15000 })
    check((await taskRow(taskB.id)).status === 'cancelled' && await until(async () => await card(desk, d.sb).getAttribute('data-task-status') === '', 10000), 'Б отозван — пометки нет')
    check(await card(desk, d.sb).getAttribute('data-selected') === 'false', 'после «Отозвать» галочка у Б снята')

    console.log('\n== пока считали, по заказу приняли — сверка устарела')
    await pick(desk, d.sb)
    await sendBtn.click()
    await toast(desk, `На телефоне: ${SUP.b}`).waitFor({ timeout: 15000 })
    const [taskB2] = await rest(`receiving_tasks?select=id&supplier_id=eq.${d.sb}&status=eq.sent`)
    const upB = await api(`/api/admin/receiving/tasks/${taskB2.id}/upload`, token, { counts: { [d.b1]: 4 }, base: 0 })
    check(upB.status === 200, `счёт Б: ${upB.status}`)
    const meanwhile = await api(`/api/admin/restock/orders/${b1.id}/receive`, token, { items: [{ productId: d.b1, quantity: 1 }], close: false })
    check(meanwhile.status === 200, 'тем временем окном «Принять» приняли 1 пазл')
    const stockB = await stockOf(d.b1)
    await pick(desk, d.sb)
    await loadBtn.click()
    const chkB = checkOf(desk, taskB2.id)
    await chkB.waitFor({ timeout: 15000 })
    expected409.add(taskB2.id)
    await chkB.locator('[data-testid=receiving-check-accept]').click()
    await chkB.locator('[data-testid=receiving-check-notice]').waitFor({ timeout: 15000 })
    check(/сверка устарела/.test(flat(await chkB.locator('[data-testid=receiving-check-notice]').innerText())) && await stockOf(d.b1) === stockB && (await taskRow(taskB2.id)).status === 'uploaded', `не принято, плашка: «${flat(await chkB.locator('[data-testid=receiving-check-notice]').innerText())}»`)
    await card(desk, d.sb).locator('[data-testid=receiving-cancel]').click()
    await card(desk, d.sb).locator('[data-testid=receiving-cancel-yes]').click()
    check(await until(async () => (await taskRow(taskB2.id)).status === 'cancelled', 10000) && await until(async () => await chkB.count() === 0, 10000), 'устаревшее задание отозвано, сверка убрана')
  }

  console.log('\n== телефон, 390')
  const phone = await newPage({ width: 390, height: 844 }, '/admin/receiving')
  await phone.locator('[data-testid=delivery-calendar]').waitFor({ timeout: 30000 })
  await phone.locator(`[data-testid=calendar-day][data-day="${today}"][data-count="${nToday}"]`).waitFor({ timeout: 30000 })
  check(await noHScroll(phone), 'календарь на 390 — без горизонтальной прокрутки')
  if (SHOTS)
    await phone.screenshot({ path: `${SHOTS}/receiving-calendar-390.png`, fullPage: true })
  await phone.locator(`[data-testid=calendar-day][data-day="${today}"]`).click()
  await phone.waitForURL(`${BASE}/admin/receiving/${today}`, { timeout: 30000 })
  await dayLoaded(phone, today)
  check(await card(phone, d.sa).count() === 1, 'нажатие на сегодня — его страница')
  check(await noHScroll(phone), 'день на 390 — без горизонтальной прокрутки')
  if (SHOTS)
    await phone.screenshot({ path: `${SHOTS}/receiving-day-390.png`, fullPage: true })
  if (tasksTable) {
    console.log('\n== 390: Г без даты — на телефон, счёт, сверка, «Оприходовать»')
    await pick(phone, d.sd)
    await phone.locator('[data-testid=receiving-send]').click()
    await toast(phone, `На телефоне: ${SUP.d}`).waitFor({ timeout: 15000 })
    const [taskD] = await rest(`receiving_tasks?select=id,order_ids&supplier_id=eq.${d.sd}&status=eq.sent`)
    check(taskD?.order_ids.join() === d1.id, 'заказ без даты — в задании Г')
    const upD = await api(`/api/admin/receiving/tasks/${taskD.id}/upload`, token, { counts: { [d.d1]: 2 }, base: 0 })
    check(upD.status === 200, `счёт Г: ${upD.status}`)
    await pick(phone, d.sd)
    await phone.locator('[data-testid=receiving-load]').click()
    const chkD = checkOf(phone, taskD.id)
    await chkD.waitFor({ timeout: 15000 })
    await sleep(500)
    check(await chkD.locator('[data-testid=receiving-check-shortage]').count() === 0, 'сходится — недовоза нет')
    check(await linesOf(chkD) === 'ok:2' && await noHScroll(phone), `сверка на 390 — сходится, без горизонтальной прокрутки: ${await linesOf(chkD)}`)
    const toolbarBox = await phone.locator('[data-testid=receiving-toolbar]').boundingBox()
    check(toolbarBox && toolbarBox.width <= 390 - 32 + 1, `меню на 390 помещается: ${toolbarBox?.width} px`)
    if (SHOTS) {
      await phone.screenshot({ path: `${SHOTS}/receiving-check-390.png`, fullPage: true })
      await shotWithoutToasts(phone, chkD, `${SHOTS}/receiving-check-table-390.png`)
    }
    const stockD = await stockOf(d.d1)
    await chkD.locator('[data-testid=receiving-check-accept]').click()
    await toast(phone, `Оприходовано 2 шт. — ${SUP.d}`).waitFor({ timeout: 20000 })
    const [oD] = await rest(`supplier_orders?select=status&id=eq.${d1.id}`)
    check(await stockOf(d.d1) === stockD + 2 && oD.status === 'received', `Г: юла ${stockD}→${await stockOf(d.d1)}, заказ ${oD.status}`)
  }

  check(errors.length === 0, `без ошибок консоли${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`)
  check(failed.length === 0, `без неудачных запросов${failed.length ? `: ${failed.slice(0, 5).join(' | ')}` : ''}`)
  check(clippedToasts.length === 0, `описания тостов не срезаны${clippedToasts.length ? `: ${[...new Set(clippedToasts)].join(' | ')}` : ''}`)
}
catch (error) {
  for (const [i, p] of pages.entries())
    console.error(`страница ${i}: ${p.url()}`)
  fails.push(error.message)
  console.error(error)
}
finally {
  await browser.close().catch(() => {})
  try {
    cleanup()
  }
  catch (error) {
    console.error(`данные проверки не удалились — уберите руками: ${error.message}`)
  }
  for (const id of users)
    await fetch(`${SUPA}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: serviceHeaders })
}
console.log(fails.length ? `\nКРАСНЫЙ: ${fails.length} провал(ов)` : '\nвсё зелено')
process.exit(fails.length ? 1 : 0)
