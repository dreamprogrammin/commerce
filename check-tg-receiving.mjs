/*
 * Приёмка в Telegram (29.11.2026) — только на ЛОКАЛЬНОЙ базе с миграцией
 * 20261128120000 (задания на телефон).
 *
 * Владелец: «может тг бота создать, который будет удобно принимать товары
 * через него: пишешь артикул — появляется динамический поиск с картинкой и с
 * небольшими данными о товаре; если это он — пишешь фактическое количество
 * товара и смахиваешь вправо, это означает товар принят. Это когда нажимаешь
 * „выгрузить на телефон“, и когда приёмка завершена — в боте кнопка „товар
 * принят“ и „загрузить в компьютер“, и дальше уже делаешь сверку… если всё ок —
 * нажимаешь „товар принят“ и далее товар оприходовать». Ответы: считать в боте
 * может только владелец (его Telegram привязан к админ-аккаунту); на ноутбуке
 * после сверки — одна кнопка «Оприходовать N шт.».
 *
 * Проверяет:
 *  1) эдж-функция receiving-telegram: verify — подпись данных запуска
 *     (свой токен — 200 и id, чужой — 401 signature, старые — 401 expired);
 *     notify — без входа 401, покупателю 403, чужой адрес сайта — origin;
 *  2) ноутбук, «Выгрузить на телефон»: бот пишет владельцу «Приёмка:
 *     Поставщик / Заказ №… · ждём N шт. по M позициям» с кнопкой «Открыть
 *     приёмку» → <сайт>/tg/receiving?task=<id>; тост говорит, что прислал;
 *     «В Telegram» у задания — ещё раз; Telegram не подключён / бот
 *     остановлен / функции нет — тост объясняет, и описание не срезано;
 *     выгрузка без Telegram — тост и отдельное предупреждение;
 *  3) сервер /api/tg/receiving/**: без данных Telegram — 401, подделка —
 *     401, Telegram покупателя или ничей — 403;
 *  4) мини-приложение (390, касания): вне Telegram — «откройте кнопкой в
 *     сообщении бота»; ничей Telegram — «не привязан к администратору»;
 *     список заданий; задание: фото, артикул, штрихкод, «ждём», цена и
 *     остаток; поиск по мере набора — начало артикула, штрихкод, название;
 *     нет такого — «нет в поставке»; количество и смахнуть вправо — строка в
 *     «Принято» с итогом (не хватает / сходится / лишнее), поиск пуст и в
 *     фокусе; короткое смахивание не принимает; пустое количество — ошибка;
 *     мышью (Telegram на компьютере) — тоже; поправить принятое, вернуть в
 *     непосчитанные; перезагрузка — счёт на месте; без скрипта Telegram —
 *     данные из адреса (#tgWebAppData);
 *  5) «Приёмка завершена» — подтверждение с расхождениями, «Загрузить в
 *     компьютер» — задание посчитано, счёт в базе тот же; «Готово» закрывает
 *     мини-приложение;
 *  6) ноутбук: «Загрузить с телефона» — сверка со счётом из Telegram,
 *     «Оприходовать N шт.» — остаток вырос, задание закрыто; мини-приложение
 *     после этого — «уже оприходована»;
 *  7) по заказу приняли на ноутбуке, пока считали в Telegram, — загрузка не
 *     проходит, счёт сброшен с объяснением;
 *  8) 390 — без горизонтальной прокрутки, без нижней панели витрины; без
 *     ошибок консоли.
 *
 * Данные заводит сам (поставщики, товары, заказы через API, как в работе) и
 * в конце всё удаляет.
 *
 * Стенд (рецепт — docs/HANDOFF.md, «Приёмка в Telegram»):
 *   docker run -d --name tg-mock --network supabase_network_gvsdevsvzgcivpphcuai \
 *     -v <scratchpad>:/app -w /app node:22 node tg-mock.mjs
 *   tg.env: TELEGRAM_BOT_TOKEN=test, TELEGRAM_API_BASE=http://tg-mock:8790,
 *           RECEIVING_APP_ORIGINS=http://localhost:3142
 *   supabase functions serve --env-file tg.env --no-verify-jwt
 *   сборка на локальной базе на :3142
 *
 *   TG_CALLS=<scratchpad>/tg-calls.jsonl node check-tg-receiving.mjs --base=http://localhost:3142
 *
 * SHOTS=<папка> — скриншоты.
 */
import { Buffer } from 'node:buffer'
import { execFileSync } from 'node:child_process'
import { createHmac } from 'node:crypto'
import fs from 'node:fs'
import process from 'node:process'
import { chromium } from 'playwright'

const BASE = process.argv.find(a => a.startsWith('--base='))?.slice(7) || 'http://localhost:3142'
const SUPA = 'http://127.0.0.1:54321'
const DB_CONTAINER = 'supabase_db_gvsdevsvzgcivpphcuai'
// Стандартные демо-ключи локального Supabase — публичные
const SERVICE = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU'
const ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0'
const PASSWORD = 'ProbaPassword123!'
// Токен бота стенда — из tg.env
const BOT_TOKEN = 'test'
const SHOTS = process.env.SHOTS
const TG_CALLS = process.env.TG_CALLS
// Чат, на который заглушка Telegram отвечает 403 «bot was blocked by the user» (tg-mock.mjs)
const BLOCKED_CHAT = 403000403
// Картинка 1×1: бакеты локальной базы пустые
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

if (!/localhost|127\.0\.0\.1/.test(BASE))
  throw new Error('Только локальный стенд: страж заводит пользователей, товары и заказы')
if (!TG_CALLS || !fs.existsSync(TG_CALLS))
  throw new Error('TG_CALLS — файл вызовов заглушки Telegram (<scratchpad>/tg-calls.jsonl); стенд — в шапке файла')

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
async function call(url, { method = 'GET', headers = {}, body } = {}) {
  const res = await fetch(url, {
    method,
    headers: { ...headers, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  let json = null
  try {
    json = await res.json()
  }
  catch {}
  return { status: res.status, json }
}
const api = (path, token, body) => call(`${BASE}${path}`, { method: body ? 'POST' : 'GET', headers: token ? { authorization: `Bearer ${token}` } : {}, body })
const tgApi = (path, initData, body) => call(`${BASE}${path}`, { method: body ? 'POST' : 'GET', headers: initData ? { 'x-telegram-init-data': initData } : {}, body })
const fn = (body, token) => call(`${SUPA}/functions/v1/receiving-telegram`, { method: 'POST', headers: token ? { authorization: `Bearer ${token}` } : {}, body })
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
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Вызовы Bot API из заглушки: sendMessage в чат */
function sentTo(chatId) {
  const calls = fs.readFileSync(TG_CALLS, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))
  return calls.filter(c => c.method === 'sendMessage' && c.body?.chat_id === chatId).map(c => c.body)
}

/** Данные запуска мини-приложения — подписаны так, как подписывает Telegram */
function initDataFor(userId, { token = BOT_TOKEN, authDate = Math.floor(Date.now() / 1000) } = {}) {
  const fields = [
    ['auth_date', String(authDate)],
    ['query_id', `AAH${userId}`],
    ['signature', 'c2lnbmF0dXJlLWZvci10aGlyZC1wYXJ0aWVz'],
    ['user', JSON.stringify({ id: userId, first_name: 'Проверка', language_code: 'ru' })],
  ]
  const secret = createHmac('sha256', 'WebAppData').update(token).digest()
  const check = [...fields].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k}=${v}`).join('\n')
  return new URLSearchParams([...fields, ['hash', createHmac('sha256', secret).update(check).digest('hex')]]).toString()
}

/**
 * Скрипт telegram-web-app.js, каким его видит страница внутри Telegram; вызовы — в window.__tg.
 * Данные запуска — как у настоящего (telegram.org/js/telegram-web-app.js?65, начало файла):
 * из хеша адреса В МОМЕНТ ЗАГРУЗКИ, с запасом в sessionStorage `__telegram__initParams`,
 * где адрес главнее сохранённого. Поэтому заглушка ловит то же, что ловил бы бой:
 * скрипт, загруженный после роутера, видит испорченный хеш.
 */
function telegramScript() {
  return `(() => {
  const log = window.__tg = []
  const fromHash = {}
  for (const part of location.hash.replace(/^#/, '').split('&').filter(Boolean)) {
    const i = part.indexOf('=')
    if (i > 0)
      fromHash[decodeURIComponent(part.slice(0, i))] = decodeURIComponent(part.slice(i + 1).replace(/\\+/g, '%20'))
  }
  let stored = null
  try { stored = JSON.parse(sessionStorage.getItem('__telegram__initParams')) } catch {}
  const params = { ...(stored || {}), ...fromHash }
  try { sessionStorage.setItem('__telegram__initParams', JSON.stringify(params)) } catch {}
  window.Telegram = { WebApp: {
    initData: params.tgWebAppData || '',
    ready: () => log.push('ready'),
    expand: () => log.push('expand'),
    close: () => log.push('close'),
    isVersionAtLeast: () => true,
    disableVerticalSwipes: () => log.push('noswipe'),
    setHeaderColor: () => {},
    setBackgroundColor: () => {},
    HapticFeedback: { notificationOccurred: t => log.push('haptic:' + t) },
  } }
})()`
}

function ean13(twelve) {
  const sum = [...twelve].reduce((s, ch, i) => s + Number(ch) * (i % 2 ? 3 : 1), 0)
  return twelve + String((10 - (sum % 10)) % 10)
}

const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Almaty' }).format(new Date())

// --- Данные ---
const stamp = Date.now()
const tail = String(stamp).slice(-9)
const SUP = { a: `Телеграм А ${tail}`, b: `Телеграм Б ${tail}` }
const emails = { admin: `tg-receiving-admin-${stamp}@example.test`, buyer: `tg-receiving-buyer-${stamp}@example.test` }
// Telegram владельца, покупателя и ничей
const TG = { admin: Number(`6${tail.slice(-8)}`), buyer: Number(`6${tail.slice(-8)}`) + 1, stranger: Number(`6${tail.slice(-8)}`) + 2 }
const SKU = { a1: `TGR-1-${tail}`, a2: `TGR-2-${tail}`, a3: `TGR-3-${tail}`, b1: `TGR-4-${tail}` }
const BARCODE = { a1: ean13(`200${tail}`), a2: ean13(`201${tail}`) }
const users = []
let d = null

function setup(adminId, buyerId) {
  const out = psql(`
SELECT tgname AS t FROM pg_trigger
WHERE tgrelid = 'public.profiles'::regclass AND tgfoid = 'public.protect_profile_role_update()'::regprocedure \\gset
BEGIN;
ALTER TABLE public.profiles DISABLE TRIGGER :"t";
UPDATE public.profiles SET role = 'admin', telegram_chat_id = :tgadmin WHERE id = :'admin';
UPDATE public.profiles SET telegram_chat_id = :tgbuyer WHERE id = :'buyer';
ALTER TABLE public.profiles ENABLE TRIGGER :"t";
COMMIT;
BEGIN;
INSERT INTO public.suppliers (name) VALUES ('${SUP.a}') RETURNING id AS sa \\gset
INSERT INTO public.suppliers (name) VALUES ('${SUP.b}') RETURNING id AS sb \\gset
INSERT INTO public.products (name, slug, price, sku, barcode, stock_quantity, is_active, supplier_id, cost_price)
VALUES ('Кукла Телеграм ${tail}', 'probe-tg-1-${tail}', 3000, '${SKU.a1}', '${BARCODE.a1}', 2, true, :'sa', 1500) RETURNING id AS a1 \\gset
INSERT INTO public.products (name, slug, price, sku, barcode, stock_quantity, is_active, supplier_id, cost_price)
VALUES ('Мяч Телеграм ${tail}', 'probe-tg-2-${tail}', 1500, '${SKU.a2}', '${BARCODE.a2}', 0, true, :'sa', 700) RETURNING id AS a2 \\gset
INSERT INTO public.products (name, slug, price, sku, stock_quantity, is_active, supplier_id, cost_price)
VALUES ('Юла Телеграм ${tail}', 'probe-tg-3-${tail}', 800, '${SKU.a3}', 1, true, :'sa', 300) RETURNING id AS a3 \\gset
INSERT INTO public.products (name, slug, price, sku, stock_quantity, is_active, supplier_id, cost_price)
VALUES ('Пазл Телеграм ${tail}', 'probe-tg-4-${tail}', 2000, '${SKU.b1}', 1, true, :'sb', 900) RETURNING id AS b1 \\gset
INSERT INTO public.product_images (product_id, image_url, display_order) VALUES (:'a1', 'probe-tg-${tail}.png', 0);
COMMIT;
SELECT json_build_object('sa', :'sa', 'sb', :'sb', 'a1', :'a1', 'a2', :'a2', 'a3', :'a3', 'b1', :'b1');
`, { admin: adminId, buyer: buyerId, tgadmin: TG.admin, tgbuyer: TG.buyer })
  return JSON.parse(out.split('\n').pop())
}

function setAdminTelegram(adminId, chatId) {
  psql(`
SELECT tgname AS t FROM pg_trigger
WHERE tgrelid = 'public.profiles'::regclass AND tgfoid = 'public.protect_profile_role_update()'::regprocedure \\gset
BEGIN;
ALTER TABLE public.profiles DISABLE TRIGGER :"t";
UPDATE public.profiles SET telegram_chat_id = ${chatId === null ? 'NULL' : ':chat'} WHERE id = :'admin';
ALTER TABLE public.profiles ENABLE TRIGGER :"t";
COMMIT;
`, { admin: adminId, ...(chatId === null ? {} : { chat: chatId }) })
}

function cleanup() {
  if (!d)
    return
  psql(`
BEGIN;
DELETE FROM public.stock_receipts WHERE order_id IN (SELECT id FROM public.supplier_orders WHERE supplier_id IN (:'sa', :'sb'));
DELETE FROM public.supplier_orders WHERE supplier_id IN (:'sa', :'sb');
DELETE FROM public.product_images WHERE product_id IN (:'a1', :'a2', :'a3', :'b1');
DELETE FROM public.products WHERE id IN (:'a1', :'a2', :'a3', :'b1');
-- Задания (receiving_tasks) уходят вместе с поставщиками: ON DELETE CASCADE
DELETE FROM public.suppliers WHERE id IN (:'sa', :'sb');
COMMIT;
`, d)
}

const browser = await chromium.launch()
const errors = []
const failed = []
// Ответы 4xx, которые страж вызывает нарочно: адрес → коды
const expected = new Map()
// Пока страж нарочно «выключил» функцию: обёртка fetch у @nuxtjs/supabase после трёх попыток
// пишет «Error fetching request …/functions/v1/receiving-telegram» — так и будет до выкатки
let fnDown = false
function watch(page) {
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && !m.text().includes('[nuxt-gtag]')
    && !(fnDown && m.text().includes('/functions/v1/receiving-telegram')) && errors.push(m.text()))
  page.on('response', (r) => {
    const url = r.url()
    const path = url.replace(BASE, '').split('?')[0]
    // Известное, не отсюда: предзагрузка данных ссылок (404), серверная корзина вошедшего без
    // корзины (406), фото админки — бакеты локальной базы пустые (400)
    if (r.status() >= 400 && !/\/_payload\.json/.test(url) && !(r.status() === 406 && url.includes('/rest/v1/server_carts'))
      && !(r.status() === 400 && url.startsWith(`${SUPA}/storage/v1/object/public/`))
      && !(expected.get(path) ?? []).includes(r.status())) {
      failed.push(`${r.status()} ${url.replace(BASE, '')}`)
    }
  })
}

try {
  const adminId = await createUser(emails.admin)
  users.push(adminId)
  const buyerId = await createUser(emails.buyer)
  users.push(buyerId)
  d = setup(adminId, buyerId)
  const token = await tokenFor(emails.admin)
  const buyerToken = await tokenFor(emails.buyer)
  const tasksTable = psql(`SELECT to_regclass('public.receiving_tasks') IS NOT NULL;`) === 't'
  if (!tasksTable)
    throw new Error('нет миграции 20261128120000 (receiving_tasks) — приёмку в Telegram проверять не на чем')

  console.log('\n== заказы — через API, как в работе')
  async function placeOrder(items) {
    let id = null
    for (const [productId, quantity] of items) {
      const added = await api('/api/admin/deliveries/add', token, { productId, quantity, showOnReceipt: false })
      if (added.status !== 200)
        throw new Error(`в заказ: ${added.status} ${added.json?.message}`)
      id = added.json.id
    }
    const placed = await api(`/api/admin/deliveries/${id}/place`, token, { expectedAt: today })
    if (placed.status !== 200)
      throw new Error(`«Заказано»: ${placed.status} ${placed.json?.message}`)
    return id
  }
  const orderA = await placeOrder([[d.a1, 5], [d.a2, 3], [d.a3, 2]])
  const orderB = await placeOrder([[d.b1, 4]])
  const orders = (await api('/api/admin/deliveries', token)).json.orders
  const num = id => orders.find(o => o.id === id)?.number
  check(Boolean(num(orderA) && num(orderB)), `заказы А №${num(orderA)} и Б №${num(orderB)}`)

  console.log('\n== эдж-функция receiving-telegram')
  const own = await fn({ action: 'verify', initData: initDataFor(TG.admin) })
  check(own.status === 200 && own.json?.ok === true && own.json?.userId === TG.admin, `verify: свой токен — 200, человек ${own.json?.userId}`)
  const forged = await fn({ action: 'verify', initData: initDataFor(TG.admin, { token: '123:forged' }) })
  check(forged.status === 401 && forged.json?.reason === 'signature', `verify: чужой токен — ${forged.status} ${forged.json?.reason}`)
  const old = await fn({ action: 'verify', initData: initDataFor(TG.admin, { authDate: Math.floor(Date.now() / 1000) - 2 * 86400 }) })
  check(old.status === 401 && old.json?.reason === 'expired', `verify: двухдневные — ${old.status} ${old.json?.reason}`)
  const anon = await fn({ action: 'notify', taskIds: [d.sa] })
  const buyerNotify = await fn({ action: 'notify', taskIds: [d.sa], appUrl: BASE }, buyerToken)
  check(anon.status === 401 && buyerNotify.status === 403, `notify: без входа — ${anon.status}, покупателю — ${buyerNotify.status}`)

  console.log('\n== ноутбук: «Выгрузить на телефон» — задание и в Telegram (1366)')
  const deskCtx = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 })
  const desk = await deskCtx.newPage()
  watch(desk)
  await desk.goto(`${BASE}/about`, { waitUntil: 'load', timeout: 120000 })
  await desk.waitForFunction(() => document.querySelector('#__nuxt')?.__vue_app__, null, { timeout: 30000 })
  const profileDone = desk.waitForEvent('requestfinished', { predicate: r => r.url().includes('/rest/v1/profiles'), timeout: 15000 }).catch(() => null)
  const loginError = await desk.evaluate(async ({ email, password }) => {
    const nuxt = document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$nuxt
    const { error } = await nuxt.$supabase.client.auth.signInWithPassword({ email, password })
    return error?.message ?? null
  }, { email: emails.admin, password: PASSWORD })
  if (loginError)
    throw new Error(`вход: ${loginError}`)
  await profileDone
  // Полная загрузка вошедшего заново грузит профиль; уйти раньше — «Profile loading error: Failed to fetch»
  async function settled(page, go) {
    const profile = page.waitForEvent('requestfinished', { predicate: r => r.url().includes('/rest/v1/profiles'), timeout: 15000 }).catch(() => null)
    await go()
    await profile
  }
  await settled(desk, () => desk.goto(`${BASE}/admin/receiving/${today}`, { waitUntil: 'load', timeout: 120000 }))
  const card = supplierId => desk.locator(`[data-testid=receiving-supplier][data-supplier="${supplierId}"]`)
  await card(d.sa).waitFor({ timeout: 30000 })
  const toastWith = text => desk.locator('[data-sonner-toast]').filter({ hasText: new RegExp(esc(text)) })
  // Описание тоста режется до двух строк (assets/css/toast.css), а hasText видит и срезанное.
  // Подсказка «что делать» стоит в конце — проверять, что она влезла
  async function toastShown(text, timeout = 15000) {
    const t = toastWith(text).last()
    await t.waitFor({ timeout })
    return {
      text: flat(await t.innerText()),
      type: await t.getAttribute('data-type'),
      clipped: await t.locator('[data-description]').evaluate(el => el.scrollHeight > el.clientHeight + 1),
    }
  }
  const whole = t => t.clipped ? ' — ОПИСАНИЕ ОБРЕЗАНО' : ''
  const before = sentTo(TG.admin).length
  await card(d.sa).locator('[data-testid=receiving-supplier-check]').click()
  await desk.locator('[data-testid=receiving-send]').click()
  const sendToast = await toastShown('Бот прислал в Telegram 1 задание', 20000)
  check(sendToast.text.includes(`На телефоне: ${SUP.a}`) && sendToast.text.includes('в сообщении «Открыть приёмку»') && !sendToast.clipped, `тост: «${sendToast.text}»${whole(sendToast)}`)
  const taskA = (await rest(`receiving_tasks?select=id,status&supplier_id=eq.${d.sa}`))[0]
  const msgs = sentTo(TG.admin)
  const msg = msgs.at(-1)
  const buttonA = msg?.reply_markup?.inline_keyboard?.[0]?.[0]
  check(msgs.length === before + 1 && msg.text === `Приёмка: ${SUP.a}\nЗаказ №${num(orderA)} · ждём 10 шт. по 3 позициям`, `сообщение бота: «${msg?.text?.replace('\n', ' / ')}»`)
  check(buttonA?.text === 'Открыть приёмку' && buttonA?.web_app?.url === `${BASE}/tg/receiving?task=${taskA?.id}`, `кнопка: «${buttonA?.text}» → ${buttonA?.web_app?.url?.replace(BASE, '')}`)
  const evil = await fn({ action: 'notify', taskIds: [taskA.id], appUrl: 'https://evil.example' }, token)
  check(evil.status === 200 && evil.json?.sent === 0 && evil.json?.reason === 'origin' && sentTo(TG.admin).length === before + 1, `чужой адрес сайта — не отправлено (${evil.json?.reason})`)

  console.log('\n== «В Telegram» у задания')
  await until(async () => await card(d.sa).locator('[data-testid=receiving-supplier-tg]').count() === 1, 15000)
  await card(d.sa).locator('[data-testid=receiving-supplier-tg]').click()
  await until(async () => sentTo(TG.admin).length === before + 2, 15000)
  await toastWith(`В Telegram: ${SUP.a}`).first().waitFor({ timeout: 15000 })
  check(sentTo(TG.admin).length === before + 2 && sentTo(TG.admin).at(-1).reply_markup.inline_keyboard[0][0].web_app.url === buttonA.web_app.url, 'бот прислал задание ещё раз — та же кнопка')
  setAdminTelegram(adminId, null)
  await card(d.sa).locator('[data-testid=receiving-supplier-tg]').click()
  const unlinked = await toastShown('Telegram не подключён')
  check(unlinked.text.includes(`Не отправлено в Telegram: ${SUP.a}`) && unlinked.text.includes('«Профиль → Настройки → Telegram»') && !unlinked.clipped, `Telegram не привязан — «${unlinked.text}»${whole(unlinked)}`)
  setAdminTelegram(adminId, BLOCKED_CHAT)
  await card(d.sa).locator('[data-testid=receiving-supplier-tg]').click()
  const stopped = await toastShown('Бот остановлен')
  check(stopped.text.includes('нажмите «Начать»') && !stopped.clipped, `бот остановлен — «${stopped.text}»${whole(stopped)}`)
  setAdminTelegram(adminId, TG.admin)
  // Функции на бою нет: шлюз Supabase отвечает 404 уже на предварительный запрос CORS,
  // и браузер видит сетевую ошибку, а не ответ (проверено на бою 29.11.2026)
  fnDown = true
  await desk.route('**/functions/v1/receiving-telegram', route => route.abort('failed'))
  await card(d.sa).locator('[data-testid=receiving-supplier-tg]').click()
  const missing = await toastShown('не выкачена или нет сети')
  check(missing.text.includes(`Не отправлено в Telegram: ${SUP.a}`) && !missing.clipped, `функции нет — «${missing.text}»${whole(missing)}`)
  await desk.unroute('**/functions/v1/receiving-telegram')
  fnDown = false
  if (SHOTS)
    await desk.screenshot({ path: `${SHOTS}/tg-day-1366.png`, fullPage: true })

  // Б — кнопкой, но Telegram не привязан: выгрузка проходит, бот молчит, почему — отдельным
  // предупреждением. В списке мини-приложения всё равно два задания
  setAdminTelegram(adminId, null)
  const beforeB = sentTo(TG.admin).length
  await card(d.sb).locator('[data-testid=receiving-supplier-check]').click()
  await desk.locator('[data-testid=receiving-send]').click()
  const sendB = await toastShown(`На телефоне: ${SUP.b}`, 20000)
  const warnB = await toastShown('В Telegram не отправлено')
  setAdminTelegram(adminId, TG.admin)
  check(sendB.text.includes('Откройте на телефоне «Приёмка товаров» → «На телефоне»') && !sendB.clipped, `тост выгрузки — «${sendB.text}»${whole(sendB)}`)
  check(warnB.type === 'warning' && warnB.text.includes('«Профиль → Настройки → Telegram»') && !warnB.clipped, `предупреждение (${warnB.type}) — «${warnB.text}»${whole(warnB)}`)
  const taskB = (await rest(`receiving_tasks?select=id,status&supplier_id=eq.${d.sb}`))[0]
  check(taskB?.status === 'sent' && sentTo(TG.admin).length === beforeB, `Б выгружен на телефон (${taskB?.status}), бот не писал`)

  console.log('\n== сервер мини-приложения: кого пускает')
  expected.set('/api/tg/receiving', [401, 403])
  const noHeader = await tgApi('/api/tg/receiving')
  const fake = await tgApi('/api/tg/receiving', initDataFor(TG.admin, { token: '123:forged' }))
  const buyerTg = await tgApi('/api/tg/receiving', initDataFor(TG.buyer))
  const strangerTg = await tgApi('/api/tg/receiving', initDataFor(TG.stranger))
  check(noHeader.status === 401 && fake.status === 401, `без данных Telegram — ${noHeader.status}, подделка — ${fake.status} «${fake.json?.message}»`)
  check(buyerTg.status === 403 && strangerTg.status === 403 && buyerTg.json?.message === 'Этот Telegram не привязан к администратору магазина', `Telegram покупателя — ${buyerTg.status}, ничей — ${strangerTg.status}`)
  const listApi = await tgApi('/api/tg/receiving', initDataFor(TG.admin))
  check(listApi.status === 200 && listApi.json.tasks.some(t => t.id === taskA.id) && listApi.json.tasks.some(t => t.id === taskB.id), 'владельцу — список заданий с А и Б')
  const upFake = await tgApi(`/api/tg/receiving/tasks/${taskA.id}/upload`, initDataFor(TG.stranger), { counts: { [d.a1]: 1 }, base: 0 })
  check(upFake.status === 403 && (await rest(`receiving_tasks?select=status&id=eq.${taskA.id}`))[0].status === 'sent', `счёт от ничьего Telegram — ${upFake.status}, задание не тронуто`)

  // --- Мини-приложение ---
  // Telegram открывает мини-приложение с данными запуска в хеше адреса
  async function tgPage(initData, { path = '/tg/receiving', script = true } = {}) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
    await ctx.route('https://telegram.org/**', route => script ? route.fulfill({ contentType: 'application/javascript', body: telegramScript() }) : route.abort())
    await ctx.route(`${SUPA}/storage/v1/object/public/**`, route => route.fulfill({ contentType: 'image/png', body: PNG }))
    const page = await ctx.newPage()
    watch(page)
    const hash = initData ? `#tgWebAppData=${encodeURIComponent(initData)}&tgWebAppVersion=8.0&tgWebAppPlatform=android` : ''
    await page.goto(`${BASE}${path}${hash}`, { waitUntil: 'load', timeout: 120000 })
    return page
  }
  const noHScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

  console.log('\n== мини-приложение вне Telegram и чужой Telegram (390)')
  const outside = await tgPage('')
  await outside.locator('[data-testid=tg-outside]').waitFor({ timeout: 30000 })
  check(flat(await outside.locator('[data-testid=tg-outside]').innerText()).includes('Откройте её кнопкой «Открыть приёмку» в сообщении бота магазина'), 'вне Telegram — «откройте кнопкой в сообщении бота»')
  await outside.context().close()
  const stranger = await tgPage(initDataFor(TG.stranger))
  await stranger.locator('[data-testid=tg-error]').waitFor({ timeout: 30000 })
  check(flat(await stranger.locator('[data-testid=tg-error]').innerText()).startsWith('Этот Telegram не привязан к администратору магазина'), 'ничей Telegram — «не привязан к администратору магазина»')
  await stranger.context().close()

  console.log('\n== список заданий')
  const ADMIN_INIT = initDataFor(TG.admin)
  const phone = await tgPage(ADMIN_INIT)
  await phone.locator('[data-testid=tg-list]').waitFor({ timeout: 30000 })
  const itemA = phone.locator(`[data-testid=tg-task-item][data-task="${taskA.id}"]`)
  check(await itemA.count() === 1 && await phone.locator(`[data-testid=tg-task-item][data-task="${taskB.id}"]`).count() === 1, 'в списке — А и Б')
  check(flat(await itemA.innerText()) === `${SUP.a} №${num(orderA)} · ждём 10 шт. по 3 позициям`, `строка А: «${flat(await itemA.innerText())}»`)
  const calls = await phone.evaluate(() => window.__tg)
  check(['ready', 'expand', 'noswipe'].every(c => calls.includes(c)), `Telegram: ${calls.join(', ')}`)
  // Хеш с данными запуска убран из адреса раньше роутера — тот бы его раскодировал и испортил
  check(phone.url() === `${BASE}/tg/receiving`, `адрес без хеша: ${phone.url().replace(BASE, '')}`)
  check(await phone.locator('.mbn-bar').count() === 0 && await noHScroll(phone), 'без нижней панели витрины и горизонтальной прокрутки')
  if (SHOTS)
    await phone.screenshot({ path: `${SHOTS}/tg-list-390.png` })
  await itemA.click()
  await phone.waitForURL(`${BASE}/tg/receiving?task=${taskA.id}`, { timeout: 15000 })
  await phone.locator('[data-testid=tg-task]').waitFor({ timeout: 30000 })

  console.log('\n== задание А: строки, фото, поиск')
  const line = id => phone.locator(`[data-testid=tg-line][data-product="${id}"]`)
  const visibleLines = () => phone.locator('[data-testid=tg-line]').evaluateAll(els => els.map(e => e.dataset.product))
  check(flat(await phone.locator('[data-testid=tg-task] h1').innerText()) === SUP.a, 'заголовок — поставщик')
  check(flat(await phone.locator('[data-testid=tg-task] h1 + p').innerText()) === `Заказ №${num(orderA)} · ждём 10 шт. по 3 позициям`, `подзаголовок: «${flat(await phone.locator('[data-testid=tg-task] h1 + p').innerText())}»`)
  const textA1 = flat(await line(d.a1).innerText())
  check(textA1.includes(`Кукла Телеграм ${tail}`) && textA1.includes(`арт. ${SKU.a1} · ${BARCODE.a1}`) && textA1.includes('ждём 5 шт.') && textA1.includes('на сайте 2 шт.') && /3\s000\s₸/.test(textA1), `строка куклы: «${textA1}»`)
  const img = line(d.a1).locator('img')
  check(await img.count() === 1 && (await img.getAttribute('src')).includes('product-images') && await until(() => img.evaluate(el => el.complete && el.naturalWidth > 0), 10000), 'фото куклы — из бакета товаров, загрузилось')
  const search = phone.locator('[data-testid=tg-search]')
  await search.fill(SKU.a2.slice(0, 6).toLowerCase())
  check(JSON.stringify(await visibleLines()) === JSON.stringify([d.a2]), `начало артикула «${SKU.a2.slice(0, 6).toLowerCase()}» — только мяч`)
  await search.fill(BARCODE.a1)
  check(JSON.stringify(await visibleLines()) === JSON.stringify([d.a1]), 'штрихкод — кукла')
  await search.fill('юла')
  check(JSON.stringify(await visibleLines()) === JSON.stringify([d.a3]), 'название «юла» — юла')
  await search.fill('самокат')
  check(flat(await phone.locator('[data-testid=tg-empty]').innerText()) === 'В этой поставке такого товара нет.' && (await visibleLines()).length === 0, 'нет такого — «В этой поставке такого товара нет.»')

  // Смахнуть: касанием, как на телефоне (CDP) — или мышью, как в Telegram на компьютере
  const cdp = await phone.context().newCDPSession(phone)
  async function swipe(share, how = 'touch') {
    const box = await phone.locator('[data-testid=tg-swipe]').boundingBox()
    const y = Math.round(box.y + box.height / 2)
    const x0 = Math.round(box.x + 20)
    const x1 = Math.round(box.x + box.width * share)
    const steps = 10
    if (how === 'touch') {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] })
      for (let i = 1; i <= steps; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: Math.round(x0 + (x1 - x0) * i / steps), y }] })
        await sleep(16)
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
    else {
      await phone.mouse.move(x0, y)
      await phone.mouse.down()
      for (let i = 1; i <= steps; i++)
        await phone.mouse.move(x0 + (x1 - x0) * i / steps, y)
      await phone.mouse.up()
    }
    await sleep(150)
  }
  const tgLog = () => phone.evaluate(() => window.__tg.filter(c => c.startsWith('haptic:')))

  console.log('\n== артикул, количество, смахнуть вправо — принято')
  await search.fill(SKU.a1)
  await line(d.a1).locator('button').first().click()
  const qty = phone.locator('[data-testid=tg-qty]')
  await qty.waitFor({ timeout: 5000 })
  check(await qty.evaluate(el => el === document.activeElement), 'поле количества — в фокусе')
  await qty.fill('4')
  await swipe(0.92)
  await until(async () => await line(d.a1).getAttribute('data-state') === 'short', 5000)
  check(await line(d.a1).getAttribute('data-state') === 'short' && flat(await line(d.a1).locator('[data-testid=tg-line-result]').innerText()) === '4 шт. · не хватает 1', `кукла — в «Принято»: «${flat(await line(d.a1).locator('[data-testid=tg-line-result]').innerText().catch(() => ''))}»`)
  check(await search.inputValue() === '' && await search.evaluate(el => el === document.activeElement), 'поиск очищен и в фокусе — следующий артикул')
  check((await tgLog()).at(-1) === 'haptic:success', 'отклик вибрацией — успех')
  if (SHOTS)
    await phone.screenshot({ path: `${SHOTS}/tg-task-390.png` })

  console.log('\n== короткое смахивание и пустое количество — не принято')
  await search.fill('мяч')
  await line(d.a2).locator('button').first().click()
  await qty.fill('3')
  await swipe(0.4)
  check(await line(d.a2).getAttribute('data-state') === 'pending' && await phone.locator('[data-testid=tg-line-active]').count() === 1, 'смахнули на 40% — не принято, поле на месте')
  await qty.fill('')
  await swipe(0.92)
  check(flat(await phone.locator('[data-testid=tg-qty-error]').innerText()) === 'Введите, сколько пришло: от 0 до 9999' && await line(d.a2).getAttribute('data-state') === 'pending', 'пустое количество — «Введите, сколько пришло»')
  check((await tgLog()).at(-1) === 'haptic:error', 'отклик вибрацией — ошибка')
  if (SHOTS)
    await phone.screenshot({ path: `${SHOTS}/tg-line-active-390.png` })
  await phone.locator('[data-testid=tg-fill]').click()
  check(await qty.inputValue() === '3', '«3 — как ждём» подставляет 3')
  await swipe(0.92, 'mouse')
  await until(async () => await line(d.a2).getAttribute('data-state') === 'match', 5000)
  check(await line(d.a2).getAttribute('data-state') === 'match' && flat(await line(d.a2).locator('[data-testid=tg-line-result]').innerText()) === '3 шт. · сходится', 'мышью (Telegram на компьютере) — мяч принят, сходится')

  console.log('\n== поправить принятое, вернуть, перезагрузка')
  await line(d.a1).locator('button').first().click()
  check(await qty.inputValue() === '4', 'у принятой куклы в поле — 4')
  await qty.fill('6')
  await phone.locator('[data-testid=tg-save]').click()
  check(await line(d.a1).getAttribute('data-state') === 'extra' && flat(await line(d.a1).locator('[data-testid=tg-line-result]').innerText()) === '6 шт. · лишнее 1', 'кукла поправлена: 6 — лишнее 1')
  await line(d.a2).locator('button').first().click()
  await phone.locator('[data-testid=tg-line-undo]').click()
  check(await line(d.a2).getAttribute('data-state') === 'pending', '«Вернуть в непосчитанные» — мяч снова не принят')
  await search.fill('мяч')
  await line(d.a2).locator('button').first().click()
  await phone.locator('[data-testid=tg-fill]').click()
  await swipe(0.92)
  await until(async () => await line(d.a2).getAttribute('data-state') === 'match', 5000)
  check(flat(await phone.locator('[data-testid=tg-summary]').innerText()) === 'Принято 2 из 3 · 9 шт. осталось 1 позиция · лишнее в 1', `итог: «${flat(await phone.locator('[data-testid=tg-summary]').innerText())}»`)
  await phone.reload({ waitUntil: 'load' })
  await phone.locator('[data-testid=tg-task]').waitFor({ timeout: 30000 })
  check(await line(d.a1).getAttribute('data-state') === 'extra' && await line(d.a2).getAttribute('data-state') === 'match' && await line(d.a3).getAttribute('data-state') === 'pending', 'после перезагрузки счёт на месте')
  check(await noHScroll(phone), '390 — без горизонтальной прокрутки')

  console.log('\n== «Приёмка завершена» — загрузить в компьютер')
  await phone.locator('[data-testid=tg-finish]').click()
  const confirm = phone.locator('[data-testid=tg-confirm]')
  await confirm.waitFor({ timeout: 5000 })
  const issues = flat(await confirm.locator('[data-testid=tg-confirm-issues]').innerText())
  check(issues === `Не посчитаны — уйдут как «не пришло»: Юла Телеграм ${tail} Кукла Телеграм ${tail} — лишнее 1`, `подтверждение: «${issues}»`)
  check(flat(await confirm.locator('h2').innerText()) === 'Загрузить в компьютер 9 шт.?', `«${flat(await confirm.locator('h2').innerText())}»`)
  if (SHOTS)
    await phone.screenshot({ path: `${SHOTS}/tg-confirm-390.png` })
  await confirm.locator('[data-testid=tg-upload]').click()
  await phone.locator('[data-testid=tg-done]').waitFor({ timeout: 20000 })
  check(flat(await phone.locator('[data-testid=tg-done] h1').innerText()) === 'Счёт на компьютере: 9 шт.', 'готово — «Счёт на компьютере: 9 шт.»')
  const uploaded = (await rest(`receiving_tasks?select=status,counts,base,uploaded_by&id=eq.${taskA.id}`))[0]
  check(uploaded.status === 'uploaded' && uploaded.counts?.[d.a1] === 6 && uploaded.counts?.[d.a2] === 3 && !uploaded.counts?.[d.a3] && uploaded.base === 0 && uploaded.uploaded_by === adminId, `в базе: ${uploaded.status}, кукла ${uploaded.counts?.[d.a1]}, мяч ${uploaded.counts?.[d.a2]}, прислал владелец`)
  await phone.locator('[data-testid=tg-close]').click()
  check((await phone.evaluate(() => window.__tg)).includes('close'), '«Готово» закрывает мини-приложение')

  console.log('\n== ноутбук: сверка и «Оприходовать»')
  await settled(desk, () => desk.reload({ waitUntil: 'load' }))
  await card(d.sa).waitFor({ timeout: 30000 })
  await until(async () => await card(d.sa).getAttribute('data-task-status') === 'uploaded', 15000)
  if (await card(d.sa).getAttribute('data-selected') !== 'true')
    await card(d.sa).locator('[data-testid=receiving-supplier-check]').click()
  await desk.locator('[data-testid=receiving-load]').click()
  const chk = desk.locator(`[data-testid=receiving-check][data-task="${taskA.id}"]`)
  await chk.waitFor({ timeout: 15000 })
  const states = await chk.locator('[data-testid=receiving-check-line]').evaluateAll(els => els.map(e => `${e.dataset.product}:${e.dataset.state}`).sort())
  check(JSON.stringify(states) === JSON.stringify([`${d.a1}:over`, `${d.a2}:ok`, `${d.a3}:short`].sort()), `сверка со счётом из Telegram: ${states.map(s => s.split(':')[1]).join(', ')}`)
  const accept = chk.locator('[data-testid=receiving-check-accept]')
  check(flat(await accept.innerText()) === 'Оприходовать 9 шт.', `кнопка — «${flat(await accept.innerText())}»`)
  if (SHOTS)
    await desk.screenshot({ path: `${SHOTS}/tg-check-1366.png`, fullPage: true })
  const stockBefore = (await rest(`products?select=id,stock_quantity&id=in.(${d.a1},${d.a2})`)).reduce((m, p) => ({ ...m, [p.id]: p.stock_quantity }), {})
  await accept.click()
  await toastWith(`Оприходовано 9 шт. — ${SUP.a}`).waitFor({ timeout: 20000 })
  const stockAfter = (await rest(`products?select=id,stock_quantity&id=in.(${d.a1},${d.a2})`)).reduce((m, p) => ({ ...m, [p.id]: p.stock_quantity }), {})
  check(stockAfter[d.a1] === stockBefore[d.a1] + 6 && stockAfter[d.a2] === stockBefore[d.a2] + 3, `остаток: кукла ${stockBefore[d.a1]}→${stockAfter[d.a1]}, мяч ${stockBefore[d.a2]}→${stockAfter[d.a2]}`)
  check((await rest(`receiving_tasks?select=status&id=eq.${taskA.id}`))[0].status === 'done', 'задание закрыто')

  const reopened = await tgPage(ADMIN_INIT, { path: `/tg/receiving?task=${taskA.id}` })
  await reopened.locator('[data-testid=tg-closed]').waitFor({ timeout: 30000 })
  check(flat(await reopened.locator('[data-testid=tg-closed]').innerText()).startsWith('Эта поставка уже оприходована на ноутбуке.'), 'мини-приложение после — «уже оприходована на ноутбуке»')
  await reopened.context().close()

  console.log('\n== без скрипта Telegram — данные из адреса; пока считали, по заказу приняли')
  const viaHash = await tgPage(ADMIN_INIT, { path: `/tg/receiving?task=${taskB.id}`, script: false })
  await viaHash.locator('[data-testid=tg-task]').waitFor({ timeout: 30000 })
  check(flat(await viaHash.locator('[data-testid=tg-task] h1').innerText()) === SUP.b, 'скрипт не загрузился — задание Б открылось по #tgWebAppData')
  const lineB = viaHash.locator(`[data-testid=tg-line][data-product="${d.b1}"]`)
  await lineB.locator('button').first().click()
  await viaHash.locator('[data-testid=tg-fill]').click()
  await viaHash.locator('[data-testid=tg-qty]').press('Enter')
  check(await lineB.getAttribute('data-state') === 'match', 'Enter в поле количества — тоже «принято»')
  // Тем временем на ноутбуке приняли 1 пазл окном «Принять» — счёт телефона устарел
  const meanwhile = await api(`/api/admin/restock/orders/${orderB}/receive`, token, { items: [{ productId: d.b1, quantity: 1 }], close: false })
  check(meanwhile.status === 200, 'тем временем на ноутбуке приняли 1 пазл')
  expected.set(`/api/tg/receiving/tasks/${taskB.id}/upload`, [409])
  await viaHash.locator('[data-testid=tg-finish]').click()
  await viaHash.locator('[data-testid=tg-upload]').click()
  await viaHash.locator('[data-testid=tg-notice]').waitFor({ timeout: 20000 })
  check(flat(await viaHash.locator('[data-testid=tg-notice]').innerText()) === 'По заказу приняли на ноутбуке, пока шёл счёт, — счёт устарел, считайте заново.' && await lineB.getAttribute('data-state') === 'pending', 'загрузка не прошла: «счёт устарел, считайте заново», счёт сброшен')
  check(flat(await viaHash.locator('[data-testid=tg-task] h1 + p').innerText()).endsWith('ждём 3 шт. по 1 позиции'), `теперь ждём 3: «${flat(await viaHash.locator('[data-testid=tg-task] h1 + p').innerText())}»`)
  check((await rest(`receiving_tasks?select=status&id=eq.${taskB.id}`))[0].status === 'sent', 'задание Б не посчитано')
  if (SHOTS)
    await viaHash.screenshot({ path: `${SHOTS}/tg-stale-390.png` })

  check(errors.length === 0, `ошибок в консоли нет${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`)
  check(failed.length === 0, `неожиданных ответов 4xx/5xx нет${failed.length ? `: ${[...new Set(failed)].slice(0, 5).join(', ')}` : ''}`)
}
catch (error) {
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
