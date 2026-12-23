/**
 * Страж «Роботы по всей админке» (8.12.2026). Владелец: «чтобы эти роботы могли
 * ходить передвигаться по всей странице … бегать по вкладкам … ходить в другие
 * разделы, имитировать действие какое-либо, но при этом работа должна в
 * действительности идти»; на план — «начинай».
 *
 * Что проверяется:
 * - обход Главного идёт с любой страницы админки, а не только с «Прокачать ИИ»;
 *   там — по лёгкой сводке, без тяжёлых знаний и списка черновиков;
 * - на настоящем шаге его робот идёт к месту работы и в облаке — правда: те же
 *   числа, что в базе;
 * - на «Прокачать ИИ» у роботов своя сцена — «Библиотека» (23.12.2026): гуляющих и
 *   кнопки, которая их прячет, там нет, ушли со страницы — роботы снова на полу, и
 *   начатая работа идёт дальше. Сама сцена — в check-admin-ai-team.mjs;
 * - пульс: 5 с на «Прокачать ИИ», минута на остальных;
 * - клики проходят сквозь роботов; на кассе и у покупателей их нет;
 * - «Спрятать роботов» помнится, работа при этом идёт; «Уменьшить движение» — по
 *   админке не ходят, стоят в своих сценах;
 * - 1366, 800 и 390: пол — низ экрана правее меню, на телефоне — край нижнего меню.
 *
 * Google и модель — подставные (как в check-admin-ai-team.mjs); всё убирается в finally.
 *
 *   SHOTS=<папка> node check-admin-robots.mjs --base=http://localhost:3142
 *   (сервер — с SEARCH_CONSOLE_STUB_URL=http://127.0.0.1:8792 и AI_STUB_URL=http://127.0.0.1:8788)
 */
import { Buffer } from 'node:buffer'
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import http from 'node:http'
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
  throw new Error('Только локальный стенд: страж заводит пользователей, ключи в Vault и пробный каталог')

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
function readBody(req) {
  return new Promise((resolve) => {
    const chunks = []
    req.on('data', c => chunks.push(c))
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
  })
}
const sleep = ms => new Promise(r => setTimeout(r, ms))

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
async function api(path, token, body, method = body ? 'POST' : 'GET') {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  let json = null
  try {
    json = JSON.parse(text)
  }
  catch {}
  return { status: res.status, json, text }
}
function makeAdmin(adminId) {
  psql(`
SELECT tgname AS t FROM pg_trigger
WHERE tgrelid = 'public.profiles'::regclass AND tgfoid = 'public.protect_profile_role_update()'::regprocedure \\gset
BEGIN;
ALTER TABLE public.profiles DISABLE TRIGGER :"t";
UPDATE public.profiles SET role = 'admin' WHERE id = :'admin';
ALTER TABLE public.profiles ENABLE TRIGGER :"t";
COMMIT;
`, { admin: adminId })
}

// ---------- пробный каталог ----------

const stamp = Date.now()
const ROOT = `probe-rb-${stamp}`
const CHILD = `probe-rb-child-${stamp}`
const slugOf = k => `probe-rb-${k}-${stamp}`
const pathOf = k => `/catalog/products/${slugOf(k)}`
const PRODUCTS = { a: 'Толокар проба роботов А', b: 'Толокар проба роботов Б' }
const LATE = 'зачем жирафу длинная шея'
const u = p => `https://uhti.kz${p}`
const q = (phrase, page, impressions, position) => ({ keys: [phrase, page], impressions, clicks: 0, ctr: 0, position })
// В очередь Писателю — «А», «Б» и раздел (8–25 место, от 30 показов)
const ROWS = [
  q('толокар роботы а', u(pathOf('a')), 400, 11),
  q('толокар роботы б', u(pathOf('b')), 300, 14),
  q('толокары роботы', u(`/catalog/${ROOT}/${CHILD}`), 250, 16),
  q('que marca es', u(pathOf('a')), 25, 9),
]

// ---------- подставной Google ----------

function serviceKey(email) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' })
  return { email, publicKey, file: JSON.stringify({ type: 'service_account', project_id: 'proba-123456', private_key_id: 'x', private_key: pem, client_email: email, token_uri: 'https://oauth2.googleapis.com/token' }, null, 2) }
}
const GOOD = serviceKey('uhti-rb@proba-123456.iam.gserviceaccount.com')
const SCOPES = ['https://www.googleapis.com/auth/webmasters.readonly', 'https://www.googleapis.com/auth/content']
const MC_ACCOUNT = '5757081769'
const SITE = 'sc-domain:uhti.kz'
const ids = {}
const google = { queries: 0, merchant: 0 }
/** Придержать ответ Search Console или модели на чистку, пока страж не отпустит; сами открываются раньше таймаута сервера */
const gate = { gsc: null, clean: null }
const GATE_MS = { gsc: 7500, clean: 20000 }
function hold(name) {
  let release
  let timer
  const g = {
    p: new Promise(r => (release = r)),
    arm: () => (timer ??= setTimeout(() => g.open(), GATE_MS[name])),
    open: () => {
      clearTimeout(timer)
      if (gate[name] === g)
        gate[name] = null
      release()
    },
  }
  gate[name] = g
}
async function through(name) {
  const g = gate[name]
  if (g) {
    g.arm()
    await g.p
  }
}

const stub = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  const send = (code, body) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  const raw = await readBody(req)
  if (url.pathname === '/token' && req.method === 'POST') {
    const [h, c, s] = (new URLSearchParams(raw).get('assertion') ?? '').split('.')
    let claims = {}
    try {
      claims = JSON.parse(Buffer.from(c ?? '', 'base64url').toString())
    }
    catch {}
    const valid = claims.iss === GOOD.email && crypto.verify('RSA-SHA256', Buffer.from(`${h}.${c}`), GOOD.publicKey, Buffer.from(s ?? '', 'base64url'))
    if (!valid || !SCOPES.includes(claims.scope))
      return send(400, { error: 'invalid_grant', error_description: 'Invalid JWT Signature.' })
    return send(200, { access_token: `tok-${claims.iss}`, expires_in: 3600, token_type: 'Bearer' })
  }
  if (req.headers.authorization !== `Bearer tok-${GOOD.email}`)
    return send(401, { error: { code: 401, message: 'Request had invalid authentication credentials.', status: 'UNAUTHENTICATED' } })
  if (url.pathname === `/merchantapi/reports/v1/accounts/${MC_ACCOUNT}/reports:search` && req.method === 'POST') {
    const body = JSON.parse(raw || '{}')
    google.merchant++
    await sleep(800)
    if (body.query?.includes('FROM product_performance_view'))
      return send(200, { results: [{ productPerformanceView: { offerId: ids.products.a, impressions: '300', clicks: '1' } }] })
    if (body.query?.endsWith('FROM product_view'))
      return send(200, { results: [{ productView: { id: `online~ru~KZ~${ids.products.a}`, offerId: ids.products.a, aggregatedReportingContextStatus: 'ELIGIBLE' } }] })
    return send(400, { error: { code: 400, message: `unexpected query: ${body.query}` } })
  }
  if (url.pathname === '/webmasters/v3/sites' && req.method === 'GET')
    return send(200, { siteEntry: [{ siteUrl: SITE, permissionLevel: 'siteRestrictedUser' }] })
  if (url.pathname === `/webmasters/v3/sites/${encodeURIComponent(SITE)}/searchAnalytics/query` && req.method === 'POST') {
    const body = JSON.parse(raw || '{}')
    if (body.dimensions?.join() === 'query,page') {
      google.queries++
      await sleep(1200)
      await through('gsc')
      const from = body.startRow ?? 0
      return send(200, { rows: ROWS.slice(from, from + (body.rowLimit ?? 1000)), responseAggregationType: 'byPage' })
    }
    return send(200, { rows: [] })
  }
  send(404, { error: { code: 404, message: 'not found' } })
})

// ---------- подставная модель: чистка и черновики ----------

const AI_KEY = `sk-ant-proba-${stamp}`
const ai = { clean: 0, drafts: 0 }
const aiStub = http.createServer(async (req, res) => {
  const send = (code, body) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  const raw = await readBody(req)
  if (req.headers['x-api-key'] !== AI_KEY)
    return send(401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } })
  const { pathname } = new URL(req.url, 'http://x')
  if (req.method === 'GET' && pathname.startsWith('/v1/models/'))
    return send(200, { type: 'model', id: pathname.slice(11), display_name: 'Claude', created_at: '2026-01-01T00:00:00Z', capabilities: { effort: { low: { supported: true } } } })
  if (req.method !== 'POST' || pathname !== '/v1/messages')
    return send(404, { type: 'error', error: { type: 'not_found_error', message: pathname } })
  const body = JSON.parse(raw || '{}')
  const user = typeof body.messages?.[0]?.content === 'string' ? body.messages[0].content : ''
  const usage = { input_tokens: 4000, output_tokens: 1000, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }
  const reply = text => send(200, { id: `msg_${ai.clean + ai.drafts}`, type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text }], stop_reason: 'end_turn', stop_sequence: null, usage })
  if (user.startsWith('Запросы:')) {
    const list = user.split('\n').slice(1).map(l => l.replace(/^\d+\. /, '').split(' → ')[0])
    ai.clean++
    await sleep(2500)
    await through('clean')
    return reply(JSON.stringify({ flags: list.flatMap((p, i) => p === 'que marca es' ? [{ i, verdict: 'offtopic', reason: 'вопрос на испанском' }] : []) }))
  }
  const system = Array.isArray(body.system) ? body.system.map(b => b.text).join('\n') : String(body.system ?? '')
  const name = /- (?:Название товара \(не менять\)|Название раздела): ([^\n]+)/.exec(user)?.[1] ?? '?'
  ai.drafts++
  await sleep(2500)
  reply(JSON.stringify(system.includes('ЗАДАНИЕ: тексты для карточки товара')
    ? { description: `<h2>${name} — новый текст</h2><p>Агент переписал описание.</p>`, seo_description: `${name}: толокар для детей от года — купить в Ухтышке с доставкой по Алматы и Казахстану` }
    : { seo_title: 'Толокары для детей в Алматы | Ухтышка', seo_text: '<h2>Толокары — новый текст</h2><p>Текст раздела.</p>' }))
})

// ---------- что видно на странице ----------

const sp = t => (t ?? '').replace(/\s+/g, ' ').trim()
const emails = { admin: `rb-admin-${stamp}@probe.local` }
const users = []
const errors = []
const failedResponses = []
let started = false

/** Роботы слоя: где ноги (центр низа), размер, режим, место */
function robots(pg) {
  return pg.evaluate(() => [...document.querySelectorAll('[data-testid=robots-bot]')].map((e) => {
    const r = e.getBoundingClientRect()
    return { id: e.dataset.robot, mode: e.dataset.mode, task: e.dataset.task, spot: e.dataset.spot, mood: e.dataset.mood, x: r.left + r.width / 2, y: r.bottom, left: r.left, right: r.right, top: r.top, w: r.width, h: r.height }
  }))
}
const robotOf = async (pg, id) => (await robots(pg)).find(r => r.id === id)
/** Стоит на месте: два замера через 300 мс совпали */
async function settledRobot(pg, id, want, ms = 15000) {
  for (const t0 = Date.now(); Date.now() - t0 < ms;) {
    const a = await robotOf(pg, id)
    await pg.waitForTimeout(300)
    const b = await robotOf(pg, id)
    if (a && b && want(b) && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.w - b.w) < 0.5)
      return b
  }
  return null
}
function watchPage(pg, label, log) {
  pg.on('pageerror', e => errors.push(`${label}: ${e.message}`))
  pg.on('console', m => m.type() === 'error' && pg.url().startsWith(BASE) && !m.text().startsWith('Failed to load resource') && !m.text().includes('[nuxt-gtag]') && errors.push(`${label}: ${m.text()}`))
  pg.on('response', (r) => {
    if (r.url().startsWith(`${BASE}/api/`) && r.status() >= 400)
      failedResponses.push(`${label} ${r.status()} ${r.url().replace(BASE, '').replace(/\?.*$/, '')}`)
  })
  if (log) {
    pg.on('request', (r) => {
      const path = r.url().replace(BASE, '').replace(/\?.*$/, '')
      log.push({ at: Date.now(), method: r.method(), path, page: new URL(pg.url()).pathname })
    })
  }
}
const POSTS = { '/api/admin/ai-knowledge/refresh': 'refresh', '/api/admin/ai-knowledge/merchant': 'merchant', '/api/admin/ai-knowledge/cleanup': 'cleanup', '/api/admin/ai-agent/demand': 'demand', '/api/admin/ai-agent/results': 'results', '/api/admin/ai-agent/run': 'run' }

async function main() {
  await new Promise(r => stub.listen(8792, '127.0.0.1', r))
  await new Promise(r => aiStub.listen(8788, '127.0.0.1', r))
  if (psql(`SELECT (SELECT count(*) FROM public.ai_agent_drafts) + (SELECT count(*) FROM public.ai_agent_log) + (SELECT count(*) FROM public.ai_knowledge_refreshes) + (SELECT count(*) FROM public.ai_knowledge_rules)
    + (SELECT count(*) FROM public.ai_knowledge_checks) + (SELECT count(*) FROM public.product_search_volume) + (SELECT count(*) FROM public.ai_usage_daily)
    + (SELECT count(*) FROM vault.secrets WHERE name = 'search_console_key' OR name LIKE 'ai\\_key\\_%') + (SELECT count(*) FROM public.ai_settings WHERE key NOT LIKE '%\\_lease');`) !== '0') {
    throw new Error('На локальной базе уже есть черновики, журнал агента, знания ИИ, спрос товаров, ключи или настройки ИИ — страж их не трогает')
  }
  const mcInstalled = psql(`SELECT to_regclass('public.ai_merchant_refreshes') IS NOT NULL;`) === 't'
  if (mcInstalled && psql(`SELECT count(*) FROM public.ai_merchant_refreshes;`) !== '0')
    throw new Error('На локальной базе уже есть наливы Merchant Center — страж их не трогает')
  started = true

  ids.root = psql(`INSERT INTO public.categories (name, slug, href) VALUES ('Проба роботов', :'s', :'h') RETURNING id;`, { s: ROOT, h: `/catalog/${ROOT}` }).split('\n')[0]
  ids.child = psql(`INSERT INTO public.categories (name, slug, href, parent_id, seo_text) VALUES ('Толокары (проба роботов)', :'s', :'h', :'p', '<p>Старый текст раздела</p>') RETURNING id;`, { s: CHILD, h: `/catalog/${ROOT}/${CHILD}`, p: ids.root }).split('\n')[0]
  ids.products = {}
  for (const [k, name] of Object.entries(PRODUCTS))
    ids.products[k] = psql(`INSERT INTO public.products (name, slug, price, category_id, is_active, stock_quantity, description) VALUES (:'n', :'s', 15990, :'c', true, 3, :'d') RETURNING id;`, { n: name, s: slugOf(k), c: ids.child, d: '<p>Старое описание</p>' }).split('\n')[0]

  const adminId = await createUser(emails.admin)
  users.push(adminId)
  makeAdmin(adminId)
  const adminToken = await tokenFor(emails.admin)
  const key = await api('/api/admin/search-console/key', adminToken, { file: GOOD.file })
  check(key.status === 200 && key.json?.access === true, `ключ Search Console принят: ${key.status}`)
  psql(`SELECT vault.create_secret(:'k', 'ai_key_anthropic');`, { k: AI_KEY })

  // Лёгкая сводка: только админу, без тяжёлых таблиц
  check((await api('/api/admin/ai-agent/facts', null)).status === 401, 'сводка без входа — 401')
  const facts = await api('/api/admin/ai-agent/facts', adminToken)
  const f = facts.json?.state
  check(
    facts.status === 200 && f?.gsc?.key === true && f.gsc.stale === true && f.cleanup?.left === 0 && f.writer?.key === true && f.pulse?.demandDue === true && facts.text.length < 3000,
    `сводка до обхода: ключ ${f?.gsc?.key}, налив старый ${f?.gsc?.stale}, чистить ${f?.cleanup?.left}, ${facts.text.length} байт`,
  )

  const browser = await chromium.launch()
  try {
    // 0) у покупателя роботов нет
    {
      const guest = await browser.newContext({ viewport: { width: 1366, height: 900 } })
      const gp = await guest.newPage()
      await gp.goto(`${BASE}/about`, { waitUntil: 'load', timeout: 120000 })
      await gp.waitForTimeout(1500)
      check(await gp.locator('[data-testid=admin-robots]').count() === 0, 'на сайте у покупателя роботов нет')
      await guest.close()
    }

    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 })
    await ctx.addInitScript(() => localStorage.setItem('tg_modal_dismissed_at', String(Date.now())))
    const log = []
    const page = await ctx.newPage()
    watchPage(page, '1366', log)
    await page.goto(`${BASE}/about`, { waitUntil: 'load', timeout: 120000 })
    await page.waitForFunction(() => document.querySelector('#__nuxt')?.__vue_app__, null, { timeout: 30000 })
    const loginError = await page.evaluate(async ({ email, password }) => {
      const nuxt = document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$nuxt
      const { error } = await nuxt.$supabase.client.auth.signInWithPassword({ email, password })
      return error?.message ?? null
    }, { email: emails.admin, password: PASSWORD })
    if (loginError)
      throw new Error(`вход: ${loginError}`)
    const posts = () => log.filter(r => r.method === 'POST' && POSTS[r.path]).map(r => POSTS[r.path])
    const waitTrue = async (fn, ms) => {
      for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(200)) {
        if (await fn())
          return true
      }
      return false
    }

    // 1) обход — с «Продаж», не с «Прокачать ИИ»: налив придержан, Главный работает
    hold('gsc')
    const t1 = log.length
    await page.goto(`${BASE}/admin/sales`, { waitUntil: 'load' })
    await page.locator('[data-testid=admin-robots]').waitFor({ timeout: 20000 })
    check(await page.locator('[data-testid=robots-bot]').count() === 5, 'на «Продажах» — пять роботов')
    const z = await page.evaluate(() => ({ robots: getComputedStyle(document.querySelector('[data-testid=admin-robots]')).zIndex, events: getComputedStyle(document.querySelector('[data-testid=admin-robots]')).pointerEvents }))
    check(z.robots === '40' && z.events === 'none', `слой роботов под окнами (z-index ${z.robots} < 50) и пропускает клики (${z.events})`)
    check(await waitTrue(() => posts().includes('refresh'), 20000), `с «Продаж» обход наливает Search Console: ${posts().join(', ')}`)
    const mainAtWork = await settledRobot(page, 'main', r => r.mode === 'work' && r.task === 'pour')
    const navItem = await page.evaluate(() => {
      const card = document.querySelector('[data-testid=admin-sidebar]').getBoundingClientRect()
      const r = document.querySelector('[data-testid=admin-sidebar] a[href="/admin/ai-knowledge"]').getBoundingClientRect()
      return { r: r.toJSON(), whole: r.top >= Math.max(card.top, 0) + 2 && r.bottom <= Math.min(card.bottom, innerHeight) - 2, vh: innerHeight }
    })
    if (navItem.whole) {
      const ok = mainAtWork?.spot === 'nav' && Math.abs(mainAtWork.y - (navItem.r.bottom - 1)) < 2 && mainAtWork.x < navItem.r.right && mainAtWork.x > navItem.r.left
      check(ok, `Главный пьёт у пункта «Прокачать ИИ» в меню: ${JSON.stringify(mainAtWork)} / пункт ${Math.round(navItem.r.left)}…${Math.round(navItem.r.right)}, низ ${Math.round(navItem.r.bottom)}`)
    }
    else {
      check(mainAtWork?.spot === 'floor' && Math.abs(mainAtWork.y - (navItem.vh - 2)) < 2, `пункта «Прокачать ИИ» не видно в меню — Главный пьёт на полу: ${JSON.stringify(mainAtWork)}`)
    }
    const mainCloud = sp(await page.locator('[data-testid=robots-cloud][data-robot=main]').textContent().catch(() => ''))
    check(await page.locator('[data-testid=robots-cloud][data-robot=main]').isVisible() && mainCloud.startsWith('Главный: Пью свежее: Search Console'), `облако Главного — правда: «${mainCloud}»`)
    if (SHOTS)
      await page.screenshot({ path: `${SHOTS}/robots-pour-1366.png` })
    // Клики проходят сквозь: под каждым роботом — страница, а не робот
    const through1 = await page.evaluate(() => [...document.querySelectorAll('[data-testid=robots-bot]')].map((e) => {
      const r = e.getBoundingClientRect()
      const x = r.left + r.width / 2
      const y = r.top + r.height / 2
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight)
        return null
      const hit = document.elementFromPoint(x, y)
      return hit ? !hit.closest('[data-testid=admin-robots]') : true
    }).filter(v => v !== null))
    check(through1.length > 0 && through1.every(Boolean), `под роботами — страница, клики проходят: ${through1.join(',')}`)
    gate.gsc?.open()

    // Чистка, спрос, черновики — с той же страницы; облака по ходу — правда
    const cleaner = await settledRobot(page, 'cleaner', r => r.mode === 'work' && r.task === 'clean', 30000)
    check(!!cleaner, `Чистильщик пошёл чистить: ${JSON.stringify(cleaner)}`)
    const cleanCloud = sp(await page.locator('[data-testid=robots-cloud][data-robot=cleaner]').textContent().catch(() => ''))
    check(cleanCloud.startsWith('Чистильщик: Разбираю '), `облако Чистильщика: «${cleanCloud}»`)
    const writer = await settledRobot(page, 'writer', r => r.mode === 'work' && r.task === 'drafts', 60000)
    check(!!writer, `Писатель пишет: ${JSON.stringify(writer)}`)
    const writerCloud = sp(await page.locator('[data-testid=robots-cloud][data-robot=writer]').textContent().catch(() => ''))
    check(/^Писатель: Пишу \d-й черновик из 5 за сегодня$/.test(writerCloud), `облако Писателя: «${writerCloud}»`)
    if (SHOTS)
      await page.screenshot({ path: `${SHOTS}/robots-writer-1366.png` })
    const sheet = await page.locator('[data-testid=robots-sheet]').waitFor({ timeout: 60000 }).then(() => true, () => false)
    check(sheet, 'черновики готовы — лист летит к «На одобрение»')
    check(await waitTrue(async () => (await robotOf(page, 'writer'))?.task === '' && psql(`SELECT count(*) FROM public.ai_agent_drafts WHERE status = 'pending';`) === '3', 30000), `обход с «Продаж» дошёл до конца: черновиков ${psql(`SELECT count(*) FROM public.ai_agent_drafts WHERE status = 'pending';`)}`)
    const order = posts().filter((p, i, a) => a.indexOf(p) === i).filter(p => p !== 'merchant')
    check(order.join() === 'refresh,cleanup,demand,run' && psql(`SELECT count(*) FROM public.ai_knowledge_checks;`) !== '0', `по порядку: налив → чистка → спрос → черновики (${posts().join(', ')})`)
    const heavy = log.slice(t1).filter(r => r.method === 'GET' && (r.path === '/api/admin/ai-knowledge' || r.path === '/api/admin/ai-agent/drafts'))
    const light = log.slice(t1).filter(r => r.method === 'GET' && r.path === '/api/admin/ai-agent/facts')
    check(heavy.length === 0 && light.length > 0, `на «Продажах» — лёгкая сводка (${light.length}), тяжёлых знаний и списка черновиков нет (${heavy.map(r => r.path).join(', ')})`)

    // 2) облака после обхода — правда: те же числа, что в базе. До 23.12 их сверяли с «Командой агентов»
    // на «Прокачать ИИ»; теперь там «Библиотека», и что робот думает сам по себе, видно только здесь.
    // Пока идёт обход, Главный говорит о нём — ждать, пока замолчит
    check(await waitTrue(() => page.locator('[data-testid=robots-cloud][data-robot=main]').isHidden(), 15000), 'обход кончился — Главный замолчал')
    const num = sql => Number(psql(sql))
    const ru = n => n.toLocaleString('ru-RU').replace(/\s/g, ' ')
    const known = num(`SELECT count(DISTINCT phrase) FROM public.ai_knowledge_phrases WHERE refresh_id = (SELECT max(id) FROM public.ai_knowledge_refreshes);`)
    const hiddenStops = num(`SELECT count(*) FROM public.ai_knowledge_rules WHERE kind = 'stop' AND source <> 'owner';`)
    const pending = num(`SELECT count(*) FROM public.ai_agent_drafts WHERE status = 'pending';`)
    const [withVolume, counted] = psql(`SELECT count(*) FILTER (WHERE search_volume IS NOT NULL) || '|' || count(*) FROM public.product_search_volume;`).split('|').map(Number)
    check(known === 4 && hiddenStops === 1 && pending === 3, `в базе после обхода: запросов ${known}, спрятано ${hiddenStops}, черновиков ${pending}`)
    const TRUTH = {
      main: `Главный: Я знаю ${known} запроса из Google, ${mcInstalled ? '1 товар из «Покупок», ' : ''}0 ваших правил, 0 образцов.`,
      cleaner: `Чистильщик: Проверены все запросы: ${known}, в «Не использовать» убрал ${hiddenStops}`,
      counter: `Счётчик спроса: ${withVolume ? `У ${ru(withVolume)} из ${ru(counted)} товаров есть цифра спроса` : 'Цифр спроса нет — Писатель смотрит на показы в Google'}`,
      checker: 'Проверяющий: Проверять нечего — жду одобренных текстов',
      writer: `Писатель: Жду вас: ${pending} черновика на одобрении`,
    }
    const said = new Map()
    /** Слушать, что роботы говорят сами по себе (раз в 6–10 с — кто-то один) */
    const listen = async (ms, enough = 5) => {
      for (const t0 = Date.now(); Date.now() - t0 < ms && said.size < enough; await sleep(250)) {
        for (const c of await page.locator('[data-testid=robots-cloud]').evaluateAll(els => els.filter(e => e.offsetParent !== null || getComputedStyle(e).display !== 'none').map(e => [e.dataset.robot, e.textContent.replace(/\s+/g, ' ').trim()])))
          said.set(c[0], c[1])
      }
    }
    const lies = () => [...said].filter(([id, text]) => text !== TRUTH[id]).map(([id, text]) => `${text} ≠ ${TRUTH[id]}`)
    await listen(22000, 2)
    check(said.size > 0 && lies().length === 0, `сами по себе роботы говорят правду — числа из базы: ${lies().join(' | ') || [...said.values()].join(' | ')}`)
    // Ходят: за 3 с кто-то сдвинулся; бывают на полу, в меню, в разделах
    const seen = { spots: new Set(), modes: new Set(), moved: 0 }
    {
      const before = await robots(page)
      for (let i = 0; i < 30; i++) {
        for (const r of await robots(page)) {
          seen.spots.add(r.spot)
          seen.modes.add(r.mode)
        }
        await sleep(400)
      }
      const after = await robots(page)
      seen.moved = after.filter(a => before.some(b => b.id === a.id && Math.hypot(a.x - b.x, a.y - b.y) > 5)).length
    }
    check(seen.moved >= 2, `роботы ходят: за 12 с сдвинулись ${seen.moved}`)
    check(seen.spots.has('floor') && (seen.spots.has('nav') || seen.modes.has('inside')), `гуляют по полу и прыгают по меню: места ${[...seen.spots].join(', ')}, режимы ${[...seen.modes].join(', ')}`)

    // 3) «Прокачать ИИ» — переход по меню: там у роботов своя сцена, «Библиотека»
    const pulsesFrom = () => log.filter(r => r.path === '/api/admin/ai-agent/team')
    const goMenu = async (path) => {
      await page.evaluate(() => scrollTo(0, 0))
      await page.locator(`[data-testid=admin-sidebar] a[href="${path}"]`).click()
      await page.waitForURL(`${BASE}${path}`)
    }
    /** Роботы «Библиотеки», которые сейчас в зале; гости с закупа спрятаны (disabled) */
    const inLibrary = pg => pg.locator('[data-testid=library-robot]').evaluateAll(els => els.filter(e => !e.disabled).map(e => `${e.dataset.robot}:${e.dataset.mood}`).join(' '))
    const FIVE = 'main:calm cleaner:sleep counter:sleep checker:sleep writer:happy'
    // «Уменьшить движение» — по макету стоят у своих полок, а не спят
    const FIVE_STILL = 'main:calm cleaner:calm counter:calm checker:calm writer:happy'
    const walkers = pg => pg.locator('[data-testid=admin-robots], [data-testid=admin-robots-toggle]').count()
    await goMenu('/admin/ai-knowledge')
    await page.locator('[data-testid=library]').waitFor({ timeout: 30000 })
    check(await waitTrue(async () => await inLibrary(page) === FIVE, 20000), `на «Прокачать ИИ» пятеро — в «Библиотеке»: ${await inLibrary(page)}`)
    check(await walkers(page) === 0, `гуляющих роботов и кнопки, которая их прячет, на странице нет: ${await walkers(page)}`)
    if (SHOTS)
      await page.locator('[data-testid=library]').screenshot({ path: `${SHOTS}/robots-library-1366.png` })
    const p0 = pulsesFrom().length
    await page.waitForTimeout(12000)
    check(pulsesFrom().length - p0 >= 2, `на «Прокачать ИИ» пульс частый: за 12 с — ${pulsesFrom().length - p0}`)

    // 4) ушли со страницы посреди настоящей работы: Чистильщик в «Библиотеке» работал — на «Товарах»
    // он за тем же делом, у пункта меню или на полу, а закончил — гуляет
    psql(`INSERT INTO public.ai_knowledge_phrases (source, phrase, page, page_kind, product_id, impressions, clicks, position, refresh_id)
      SELECT 'search_console', :'ph', :'pg', 'product', :'p', 40, 0, 12, max(id) FROM public.ai_knowledge_refreshes;`, { ph: LATE, pg: pathOf('a'), p: ids.products.a })
    hold('clean')
    try {
      await page.reload({ waitUntil: 'load' })
      check(await waitTrue(async () => (await inLibrary(page)).includes('cleaner:work'), 20000), `новый запрос — Чистильщик в «Библиотеке» взялся за дело: ${await inLibrary(page)}`)
      await goMenu('/admin/products')
      const busy = await settledRobot(page, 'cleaner', r => r.mode === 'work' && r.task === 'clean', 15000)
      check(!!busy && ['nav', 'floor'].includes(busy.spot) && busy.top >= 0 && busy.y <= 900, `ушли на «Товары» — Чистильщик и там за делом, виден: ${JSON.stringify(busy)}`)
      const cloud = sp(await page.locator('[data-testid=robots-cloud][data-robot=cleaner]').textContent().catch(() => ''))
      check(cloud.startsWith('Чистильщик: Разбираю '), `облако — про ту же чистку: «${cloud}»`)
      check(await waitTrue(async () => await walkers(page) === 2, 5000), 'на «Товарах» гуляющие роботы и кнопка вернулись')
      if (SHOTS)
        await page.screenshot({ path: `${SHOTS}/robots-clean-1366.png` })
    }
    finally {
      gate.clean?.open()
    }
    const rested = await waitTrue(async () => (await robotOf(page, 'cleaner'))?.task === '', 40000)
    check(rested && psql(`SELECT verdict FROM public.ai_knowledge_checks WHERE phrase = :'p';`, { p: LATE }) === 'ok', 'почистил — снова гуляет, запрос проверен')
    await goMenu('/admin/ai-knowledge')
    check(await waitTrue(async () => await inLibrary(page) === FIVE && await walkers(page) === 0, 30000), `вернулись — пятеро снова в «Библиотеке», гуляющих нет: ${await inLibrary(page)}`)

    // 5) ушли с «Прокачать ИИ» — роботы на полу, пульс — раз в минуту
    await goMenu('/admin/products')
    const tLeft = Date.now()
    const p1 = pulsesFrom().length
    const left = await waitTrue(async () => {
      const rs = await robots(page)
      return rs.length === 5 && rs.every(r => r.mode !== 'home' && r.task === '')
    }, 8000)
    check(left, `ушли — все пятеро гуляют: ${(await robots(page)).map(r => `${r.id}:${r.mode}`).join(', ')}`)
    // Поздний запрос положен мимо почты: сводка берёт число запросов из записи о наливе — оно прежнее
    const before5 = [...said.keys()]
    said.clear()
    await listen(25000 - (Date.now() - tLeft), 6)
    check(pulsesFrom().length === p1, `на «Товарах» пульс редкий: за 25 с — ${pulsesFrom().length - p1}`)
    await listen(66000 - (Date.now() - tLeft), 6)
    check(said.size >= 2 && lies().length === 0, `минута на «Товарах» — облака по-прежнему правда: ${lies().join(' | ') || [...said.values()].join(' | ')}`)
    check(new Set([...before5, ...said.keys()]).size >= 3, `за всё время говорили разные роботы: ${[...new Set([...before5, ...said.keys()])].join(', ')}`)
    const minute = pulsesFrom().length - p1
    check(minute >= 1 && minute <= 2, `…и раз в минуту идёт: за 66 с — ${minute}`)
    if (SHOTS)
      await page.screenshot({ path: `${SHOTS}/robots-products-1366.png` })

    // 6) «Спрятать роботов»: помнится, а работа идёт
    const toggle = page.locator('[data-testid=admin-robots-toggle]')
    check(await toggle.getAttribute('aria-label') === 'Спрятать роботов', 'в шапке — «Спрятать роботов»')
    await toggle.click()
    check(await page.locator('[data-testid=admin-robots]').count() === 0 && await toggle.getAttribute('aria-label') === 'Показать роботов', 'спрятаны — слоя нет, кнопка «Показать роботов»')
    psql(`UPDATE public.ai_knowledge_refreshes SET created_at = created_at - interval '2 days';`)
    if (mcInstalled)
      psql(`UPDATE public.ai_merchant_refreshes SET at = at - interval '2 days';`)
    const t6 = log.length
    await page.reload({ waitUntil: 'load' })
    await page.waitForTimeout(1500)
    check(await page.locator('[data-testid=admin-robots]').count() === 0 && await toggle.getAttribute('aria-label') === 'Показать роботов', 'после перезагрузки — всё ещё спрятаны')
    const pouredHidden = await waitTrue(() => log.slice(t6).some(r => r.method === 'POST' && r.path === '/api/admin/ai-knowledge/refresh'), 20000)
    check(pouredHidden, 'роботов не видно, а обход идёт: налив с «Товаров»')
    await toggle.click()
    check(await page.locator('[data-testid=admin-robots]').waitFor({ timeout: 10000 }).then(() => true, () => false), 'показали — роботы вернулись')

    // 7) на кассе роботов нет
    await page.goto(`${BASE}/admin/pos`, { waitUntil: 'load' })
    await page.waitForTimeout(2500)
    check(await page.locator('[data-testid=admin-robots]').count() === 0 && await page.locator('[data-testid=admin-robots-toggle]').count() === 0, 'на «Оффлайн кассе» роботов нет')

    // 8) «Уменьшить движение» — по админке не ходят, стоят в своих сценах
    {
      const still = await browser.newContext({ viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce', storageState: await ctx.storageState() })
      const sp1 = await still.newPage()
      watchPage(sp1, 'reduce')
      await sp1.goto(`${BASE}/admin/products`, { waitUntil: 'load' })
      await sp1.waitForTimeout(2500)
      check(await walkers(sp1) === 0, '«уменьшить движение»: по админке роботы не ходят, кнопки нет')
      await sp1.goto(`${BASE}/admin/ai-knowledge`, { waitUntil: 'load' })
      check(await waitTrue(async () => await inLibrary(sp1) === FIVE_STILL, 30000) && await walkers(sp1) === 0, `…а в «Библиотеке» все пятеро: ${await inLibrary(sp1)}`)
      await sp1.goto(`${BASE}/admin/purchasing`, { waitUntil: 'load' })
      const crew = sp1.locator('[data-testid=buy-team] svg.ak-robot')
      await crew.first().waitFor({ timeout: 30000 })
      const vis = await crew.evaluateAll(els => els.map(e => getComputedStyle(e).visibility))
      check(vis.length === 4 && vis.every(v => v === 'visible') && await sp1.locator('[data-robot-home]').count() === 0, `…и в «Команде закупа» стоят все четверо, Главный — свой: ${vis.join(',')}`)
      await still.close()
    }

    // 9) 800 и 390: пол правее меню; на телефоне — край нижнего меню, роботы меньше
    for (const [w, h, mobile] of [[800, 1024, false], [390, 844, true]]) {
      const c = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: mobile, hasTouch: true, storageState: await ctx.storageState() })
      const pg = await c.newPage()
      watchPage(pg, String(w))
      await pg.goto(`${BASE}/admin/products`, { waitUntil: 'load' })
      await pg.locator('[data-testid=admin-robots]').waitFor({ timeout: 20000 })
      await pg.waitForTimeout(5000)
      const floor = h - (mobile ? 64 : 2)
      const side = mobile ? 0 : await pg.locator('[data-testid=admin-sidebar]').evaluate(e => e.getBoundingClientRect().right)
      let onFloor = []
      const modes = new Set()
      // 12 с смотреть пол; на телефоне — дольше, пока кто-нибудь не нырнёт в кнопку (до 30 с)
      const looking = t => t < 12000 || (mobile && !modes.has('inside') && t < 30000)
      for (const t0 = Date.now(); looking(Date.now() - t0);) {
        const rs = await robots(pg)
        rs.forEach(r => modes.add(r.mode))
        const now = rs.filter(r => r.mode === 'idle' && r.spot === 'floor' && Math.abs(r.y - floor) < 1.5)
        if (now.length > onFloor.length)
          onFloor = now
        await sleep(300)
      }
      check(onFloor.length >= 2 && onFloor.every(r => r.left >= side - 1 && r.right <= w + 1), `${w}: на полу (${floor}) стоят ${onFloor.length}, все правее меню (${Math.round(side)}) и в пределах экрана: ${onFloor.map(r => `${r.id}@${Math.round(r.left)}…${Math.round(r.right)}`).join(', ')}`)
      check(onFloor.every(r => Math.round(r.w) === (mobile ? 44 : 60)), `${w}: роботы на полу — ${mobile ? 44 : 60} px: ${onFloor.map(r => Math.round(r.w)).join(', ')}`)
      if (mobile)
        check(modes.has('inside'), `390: ныряют в кнопки нижнего меню: режимы ${[...modes].join(', ')}`)
      const overflow = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      check(overflow <= 0, `${w}: без горизонтальной прокрутки (${overflow})`)
      if (SHOTS)
        await pg.screenshot({ path: `${SHOTS}/robots-products-${w}.png` })
      await pg.goto(`${BASE}/admin/ai-knowledge`, { waitUntil: 'load' })
      check(await waitTrue(async () => await inLibrary(pg) === FIVE, 30000) && await walkers(pg) === 0, `${w}: на «Прокачать ИИ» пятеро — в «Библиотеке», гуляющих нет: ${await inLibrary(pg)}`)
      if (SHOTS)
        await pg.locator('[data-testid=library]').screenshot({ path: `${SHOTS}/robots-library-${w}.png` })
      await c.close()
    }
    await ctx.close()
  }
  finally {
    await browser.close()
  }
  check(!errors.length, `ошибок консоли нет${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`)
  check(!failedResponses.length, `неудачных ответов API нет${failedResponses.length ? `: ${failedResponses.slice(0, 3).join(', ')}` : ''}`)
}

try {
  await main()
}
catch (e) {
  fails.push(String(e?.stack ?? e))
  console.error(e)
}
finally {
  if (started) {
    psql(`DELETE FROM public.ai_agent_drafts; DELETE FROM public.ai_agent_log; DELETE FROM public.ai_usage_daily;
DELETE FROM public.ai_knowledge_phrases; DELETE FROM public.ai_knowledge_refreshes; DELETE FROM public.ai_knowledge_rules; DELETE FROM public.ai_knowledge_checks;
DELETE FROM vault.secrets WHERE name IN ('search_console_key', 'ai_key_anthropic'); DELETE FROM public.product_search_volume; DELETE FROM public.ai_settings WHERE key LIKE '%\\_lease';
DO $$ BEGIN IF to_regclass('public.ai_merchant_refreshes') IS NOT NULL THEN DELETE FROM public.ai_merchant_refreshes WHERE true; END IF; END $$;
DELETE FROM public.products WHERE slug LIKE :'p';
DELETE FROM public.categories WHERE slug IN (:'c', :'r');`, { p: `probe-rb-%-${stamp}`, c: CHILD, r: ROOT })
  }
  for (const id of users)
    await fetch(`${SUPA}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: serviceHeaders })
  stub.close()
  for (const g of Object.values(gate))
    g?.open()
  aiStub.close()
}
console.log(fails.length ? `\nПРОВАЛОВ: ${fails.length}` : '\nВсё зелёное')
process.exit(fails.length ? 1 : 0)
