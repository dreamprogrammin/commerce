/**
 * Страж «Обход Главного в библиотеке» на «Прокачать ИИ» (7.12.2026; с 23.12.2026
 * роботов показывает «Библиотека Ухтышки» вместо «Команды агентов»). Владелец: «я там
 * сделал робота он типа главный агент оркестратор и должен пинать других
 * агентов … анимации их работ в действительности»; на план — «начинай»
 * (вариант 1: по-настоящему, пока открыта страница).
 *
 * Пока страница открыта, Главный по очереди будит тех, у кого есть работа:
 * налив → чистка → спрос → итоги → черновики. Google (Search Console и
 * Merchant Center) — подставной (127.0.0.1:8792), модель — подставная
 * Anthropic (127.0.0.1:8788): отвечает и на чистку, и на черновики, с
 * задержкой — чтобы успеть увидеть, кто чем занят. Раздел, товары и
 * одобренный 40 дней назад черновик — пробные; всё убирается в finally.
 *
 * Роботы в библиотеке идут чуть позади настоящей работы, поэтому страж не ловит
 * кадры, а читает запись всего, что страница показала (WATCH). Провод Главного к
 * тому, кого он будит, остался только на «Умном закупе» — check-admin-buy-team.mjs.
 *
 *   SHOTS=<папка> node check-admin-ai-team.mjs --base=http://localhost:3142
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

// ---------- даты ----------

const DAY = 86_400_000
const almatyDay = at => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Almaty' }).format(at)
const shift = (ymd, n) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10)
// Одобрен 40 дней назад: окно «после» уже есть в Search Console — итог пора проверить
const DECIDED = new Date(Date.now() - 40 * DAY)
const DECIDED_DAY = almatyDay(DECIDED)
function daysBetween(start, end) {
  const out = []
  for (let d = start; d <= end; d = shift(d, 1))
    out.push(d)
  return out
}

// ---------- пробный каталог ----------

const stamp = Date.now()
const ROOT = `probe-at-${stamp}`
const CHILD = `probe-at-child-${stamp}`
const ROOT_NAME = 'Проба команды'
const CHILD_NAME = 'Толокары (проба команды)'
const slugOf = k => `probe-at-${k}-${stamp}`
const pathOf = k => `/catalog/products/${slugOf(k)}`
const PRODUCTS = { a: 'Толокар проба команды А', b: 'Толокар проба команды Б', r: 'Толокар проба команды Итог' }
const JUNK_AUTO = 'на каспи найди'
const JUNK_AI = 'que marca es'
const LATE = 'зачем жирафу длинная шея'
const LATE_LG = 'почему зебра полосатая'
const LATE_MD = 'почему у слона хобот'
const LATE_STILL = 'зачем зайцу длинные уши'
// Две вкладки разом (8.12.2026): новые запросы следующего налива — их разбирает только модель
const NEW_A = 'подарок на годик'
const NEW_B = 'что подарить на год'
const NEW_C = 'машинка каталка для малыша'
const u = p => `https://uhti.kz${p}`
const q = (phrase, page, impressions, position) => ({ keys: [phrase, page], impressions, clicks: 0, ctr: 0, position })
// В очередь Писателю — «А», «Б» и раздел (8–25 место, от 30 показов); «Итог» одобрен — его проверяет Проверяющий
const ROWS = [
  q('толокар команда а', u(pathOf('a')), 400, 11),
  q('толокар команда б', u(pathOf('b')), 300, 14),
  q('толокары команда', u(`/catalog/${ROOT}/${CHILD}`), 250, 16),
  q('толокар итог', u(pathOf('r')), 200, 12),
  q(JUNK_AUTO, u(`/catalog/${ROOT}`), 20, 30),
  q(JUNK_AI, u(pathOf('a')), 25, 9),
]

// ---------- подставной Google ----------

function serviceKey(email) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' })
  return { email, publicKey, file: JSON.stringify({ type: 'service_account', project_id: 'proba-123456', private_key_id: 'x', private_key: pem, client_email: email, token_uri: 'https://oauth2.googleapis.com/token' }, null, 2) }
}
const GOOD = serviceKey('uhti-at@proba-123456.iam.gserviceaccount.com')
const SCOPES = ['https://www.googleapis.com/auth/webmasters.readonly', 'https://www.googleapis.com/auth/content']
const MC_ACCOUNT = '5757081769'
const SITE = 'sc-domain:uhti.kz'
const ids = {}
const gsc = { queries: 0, results: 0, merchant: 0 }
/** Запросы, которые Google вернёт в следующих наливах сверх ROWS */
const extraRows = []
/**
 * Придержать ответ Search Console, Merchant или модели на чистку, пока страж не
 * отпустит (8.12.2026): так вторая вкладка открывается ровно посреди налива или чистки
 */
const gate = { gsc: null, mc: null, clean: null }
/**
 * Ворота открываются сами раньше, чем сервер бросит ждать ответа: Search Console — 10 с,
 * Merchant — 15, модель — 45. Иначе налив падает по таймауту, и страж видит сбой вместо двойного налива
 */
const GATE_MS = { gsc: 7500, mc: 12000, clean: 20000 }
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
/** Ждать ворота; отсчёт до самооткрытия — с прихода первого запроса, а не с hold() */
async function through(name) {
  const g = gate[name]
  if (g) {
    g.arm()
    await g.p
  }
}

/* «Итог» до одобрения — 14-е место, после — 9-е: поднялся */
function pageRows(path, start, end) {
  if (path !== pathOf('r'))
    return []
  const rows = []
  for (const date of daysBetween(start, end)) {
    const before = date < DECIDED_DAY
    const idx = before ? (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${shift(DECIDED_DAY, -28)}T00:00:00Z`)) / DAY : (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${shift(DECIDED_DAY, 3)}T00:00:00Z`)) / DAY
    if (!before && idx < 0)
      continue
    const [impressions, position, every] = before ? [10, 14, 7] : [12, 9, 3]
    rows.push({ keys: [date, u(pathOf('r'))], clicks: idx % every === 0 ? 1 : 0, impressions, ctr: 0, position })
  }
  return rows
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
    gsc.merchant++
    // Налив не мгновенный — Главный успевает «пить»
    await new Promise(r => setTimeout(r, 1200))
    await through('mc')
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
    const dims = body.dimensions?.join()
    if (dims === 'query,page') {
      gsc.queries++
      // Налив не мгновенный — Главный успевает «пить»
      await new Promise(r => setTimeout(r, 1200))
      await through('gsc')
      const from = body.startRow ?? 0
      return send(200, { rows: [...ROWS, ...extraRows].slice(from, from + (body.rowLimit ?? 1000)), responseAggregationType: 'byPage' })
    }
    if (dims === 'date') {
      gsc.results++
      return send(200, { rows: daysBetween(body.startDate, body.endDate).map(date => ({ keys: [date], clicks: 20, impressions: 1000, ctr: 0.02, position: 20 })) })
    }
    if (dims === 'date,page') {
      gsc.results++
      return send(200, { rows: pageRows(body.dimensionFilterGroups?.[0]?.filters?.[0]?.expression, body.startDate, body.endDate) })
    }
    return send(400, { error: { code: 400, message: `unexpected dimensions ${dims}` } })
  }
  send(404, { error: { code: 404, message: 'not found' } })
})

// ---------- подставная модель: чистка и черновики ----------

const AI_KEY = `sk-ant-proba-${stamp}`
const ai = { calls: [], cleanDelay: 2500, draftDelay: 3000 }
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
  const reply = text => send(200, { id: `msg_${ai.calls.length}`, type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text }], stop_reason: 'end_turn', stop_sequence: null, usage })
  if (user.startsWith('Запросы:')) {
    const list = user.split('\n').slice(1).map(l => l.replace(/^\d+\. /, '').split(' → ')[0])
    ai.calls.push({ kind: 'clean', at: Date.now(), list })
    await new Promise(r => setTimeout(r, ai.cleanDelay))
    await through('clean')
    return reply(JSON.stringify({ flags: list.flatMap((p, i) => p === JUNK_AI ? [{ i, verdict: 'offtopic', reason: 'вопрос на испанском' }] : []) }))
  }
  const system = Array.isArray(body.system) ? body.system.map(b => b.text).join('\n') : String(body.system ?? '')
  const name = /- (?:Название товара \(не менять\)|Название раздела): ([^\n]+)/.exec(user)?.[1] ?? '?'
  ai.calls.push({ kind: 'draft', at: Date.now(), name })
  await new Promise(r => setTimeout(r, ai.draftDelay))
  reply(JSON.stringify(system.includes('ЗАДАНИЕ: тексты для карточки товара')
    ? { description: `<h2>${name} — новый текст</h2><p>Агент переписал описание.</p>`, seo_description: `${name}: толокар для детей от года — купить в Ухтышке с доставкой по Алматы и Казахстану` }
    : { seo_title: 'Толокары для детей в Алматы | Ухтышка', seo_text: '<h2>Толокары — новый текст</h2><p>Текст раздела.</p>' }))
})

// ---------- ожидания ----------

const sp = t => (t ?? '').replace(/\s+/g, ' ').trim()
const ru = n => n.toLocaleString('ru-RU')
function plural(n, one, few, many) {
  const a = n % 10
  const b = n % 100
  return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many
}
const MONTH = new Intl.DateTimeFormat('ru-RU', { month: 'long', timeZone: 'Asia/Almaty' }).format(new Date())
const emails = { admin: `at-admin-${stamp}@probe.local`, buyer: `at-buyer-${stamp}@probe.local` }
const users = []
const errors = []
const failedResponses = []
// Тело и время отказа — рядом, по записи «код путь»
const failedDetails = new Map()
let started = false
let mcInstalled = false

const AGENT_POSTS = [
  ['refresh', '/api/admin/ai-knowledge/refresh'],
  ['merchant', '/api/admin/ai-knowledge/merchant'],
  ['cleanup', '/api/admin/ai-knowledge/cleanup'],
  ['demand', '/api/admin/ai-agent/demand'],
  ['results', '/api/admin/ai-agent/results'],
  ['run', '/api/admin/ai-agent/run'],
]

/**
 * Записывает на странице всё, что показывает библиотека: пилюлю, строку, доску и кто работает.
 * Роботы проходят шаг за секунды, и поймать нужный кадр ожиданием нельзя, а в записи видно
 * и порядок, и мигание, и лишнего работника. Уходит в страницу целиком — снаружи ничего не берёт
 */
function WATCH() {
  const rows = window.__library = []
  let last = ''
  const look = () => {
    const board = document.querySelector('[data-testid=library-board]')
    if (!board)
      return
    const text = id => (board.querySelector(`[data-testid=${id}]`)?.textContent ?? '').replace(/\s+/g, ' ').trim()
    const row = {
      mode: board.dataset.mode,
      pill: text('library-pill'),
      line: text('library-line'),
      plan: [...board.querySelectorAll('[data-testid=library-plan] li')].map(e => `${e.dataset.step}:${e.dataset.status}`).join(' '),
      work: [...board.querySelectorAll('[data-testid=library-robot][data-mood=work]')].map(e => e.dataset.robot).join(),
    }
    const key = JSON.stringify(row)
    if (key !== last)
      rows.push(row)
    last = key
  }
  new MutationObserver(look).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['data-mode', 'data-mood', 'data-status'] })
}

async function main() {
  await new Promise(r => stub.listen(8792, '127.0.0.1', r))
  await new Promise(r => aiStub.listen(8788, '127.0.0.1', r))
  if (psql(`SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ai_agent_drafts' AND column_name = 'result_verdict';`) !== '1')
    throw new Error('На локальной базе нет миграции 20261207120000_ai_agent_results')
  if (psql(`SELECT to_regprocedure('public.product_search_volume_refresh()') IS NOT NULL;`) !== 't')
    throw new Error('На локальной базе нет миграции 20261206120000_product_search_volume')
  if (psql(`SELECT (SELECT count(*) FROM public.ai_agent_drafts) + (SELECT count(*) FROM public.ai_agent_log) + (SELECT count(*) FROM public.ai_knowledge_refreshes) + (SELECT count(*) FROM public.ai_knowledge_rules)
    + (SELECT count(*) FROM public.ai_knowledge_checks) + (SELECT count(*) FROM public.product_search_volume) + (SELECT count(*) FROM public.ai_usage_daily)
    + (SELECT count(*) FROM vault.secrets WHERE name = 'search_console_key' OR name LIKE 'ai\\_key\\_%') + (SELECT count(*) FROM public.ai_settings WHERE key NOT LIKE '%\\_lease');`) !== '0') {
    throw new Error('На локальной базе уже есть черновики, журнал агента, знания ИИ, спрос товаров, ключи или настройки ИИ — страж их не трогает')
  }
  mcInstalled = psql(`SELECT to_regclass('public.ai_merchant_refreshes') IS NOT NULL;`) === 't'
  if (mcInstalled && psql(`SELECT count(*) FROM public.ai_merchant_refreshes;`) !== '0')
    throw new Error('На локальной базе уже есть наливы Merchant Center — страж их не трогает')
  started = true

  ids.root = psql(`INSERT INTO public.categories (name, slug, href) VALUES (:'n', :'s', :'h') RETURNING id;`, { n: ROOT_NAME, s: ROOT, h: `/catalog/${ROOT}` }).split('\n')[0]
  ids.child = psql(`INSERT INTO public.categories (name, slug, href, parent_id, seo_text) VALUES (:'n', :'s', :'h', :'p', '<p>Старый текст раздела</p>') RETURNING id;`, { n: CHILD_NAME, s: CHILD, h: `/catalog/${ROOT}/${CHILD}`, p: ids.root }).split('\n')[0]
  ids.products = {}
  for (const [k, name] of Object.entries(PRODUCTS))
    ids.products[k] = psql(`INSERT INTO public.products (name, slug, price, category_id, is_active, stock_quantity, description) VALUES (:'n', :'s', 15990, :'c', true, 3, :'d') RETURNING id;`, { n: name, s: slugOf(k), c: ids.child, d: `<p>Старое описание ${name}</p>` }).split('\n')[0]
  // «Итог» одобрен 40 дней назад: у Проверяющего есть работа
  ids.result = psql(`INSERT INTO public.ai_agent_drafts (page_kind, product_id, page, status, before, after, queries, impressions, position, model, created_at, decided_at, expires_at)
    VALUES ('product', :'p', :'pg', 'approved', '{"description": "<p>Старый текст</p>"}', '{"description": "<p>Сработавший текст: толокар для малыша</p>"}', '[{"phrase": "толокар итог", "impressions": 200, "position": 14}]', 300, 14, 'anthropic/claude-sonnet-5-5', :'at'::timestamptz - interval '1 hour', :'at', :'at'::timestamptz + interval '14 days') RETURNING id;`, { p: ids.products.r, pg: pathOf('r'), at: DECIDED.toISOString() }).split('\n')[0]

  const adminId = await createUser(emails.admin)
  const buyerId = await createUser(emails.buyer)
  users.push(adminId, buyerId)
  makeAdmin(adminId)
  const adminToken = await tokenFor(emails.admin)
  const buyerToken = await tokenFor(emails.buyer)

  // 1) доступ
  const denied = [
    await api('/api/admin/ai-agent/team', buyerToken),
    await api('/api/admin/ai-agent/demand', buyerToken, {}),
    await api('/api/admin/ai-agent/results', buyerToken, {}),
  ]
  check(denied.every(r => r.status === 403), `покупателю — 403: ${denied.map(r => r.status).join(', ')}`)
  check((await api('/api/admin/ai-agent/team', null)).status === 401, 'без входа — 401')

  // 2) ключи; пульс до обхода; тихое чтение черновиков не делает работу за Главного
  const key = await api('/api/admin/search-console/key', adminToken, { file: GOOD.file })
  check(key.status === 200 && key.json?.access === true, `ключ Search Console принят: ${key.status}`)
  psql(`SELECT vault.create_secret(:'k', 'ai_key_anthropic');`, { k: AI_KEY })
  const p0 = (await api('/api/admin/ai-agent/team', adminToken)).json?.state
  check(p0?.writing === false && p0.today === 0 && p0.pending === 0 && p0.demandDue === true && p0.resultsDue === 1 && p0.log.length === 0, `пульс до обхода: пишет ${p0?.writing}, сегодня ${p0?.today}, ждут ${p0?.pending}, спрос пора ${p0?.demandDue}, итогов пора ${p0?.resultsDue}, журнал ${p0?.log?.length}`)
  const quiet = await api('/api/admin/ai-agent/drafts?quiet=1', adminToken)
  check(quiet.status === 200 && quiet.json?.state?.next === null && psql(`SELECT count(*) FROM public.product_search_volume;`) === '0'
    && psql(`SELECT count(*) FROM public.ai_agent_log;`) === '0' && psql(`SELECT result_at IS NULL FROM public.ai_agent_drafts WHERE id = :'id';`, { id: ids.result }) === 't', `?quiet=1 — только посмотреть: спрос не пересчитан, итог не проверен, журнал пуст (${quiet.status})`)

  const browser = await chromium.launch()
  try {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 })
    await ctx.addInitScript(() => localStorage.setItem('tg_modal_dismissed_at', String(Date.now())))
    await ctx.addInitScript(WATCH)
    const posts = []
    const pulses = []
    const reads = []
    ctx.on('page', (page) => {
      page.on('pageerror', e => page.url().startsWith(BASE) && errors.push(e.message))
      page.on('console', m => m.type() === 'error' && page.url().startsWith(BASE) && !m.text().startsWith('Failed to load resource') && !m.text().includes('[nuxt-gtag]') && errors.push(`${new URL(page.url()).pathname}: ${m.text()}`))
      page.on('request', (r) => {
        const path = r.url().replace(BASE, '').replace(/\?.*$/, '')
        const hit = AGENT_POSTS.find(([, p]) => p === path)
        if (hit && r.method() === 'POST')
          posts.push(hit[0])
        if (path === '/api/admin/ai-agent/team')
          pulses.push(Date.now())
        if (r.method() === 'GET' && (path === '/api/admin/ai-knowledge' || path === '/api/admin/ai-agent/drafts'))
          reads.push(r.url().replace(BASE, ''))
      })
      page.on('response', async (r) => {
        if (!r.url().startsWith(`${BASE}/api/`) || r.status() < 400)
          return
        const key = `${r.status()} ${r.url().replace(BASE, '').replace(/\?.*$/, '')}`
        failedResponses.push(key)
        // 500 бывают не каждый прогон — по одному коду причину не найти (12.12.2026)
        failedDetails.set(key, `в ${new Date().toISOString().slice(11, 19)}: ${sp(await r.text().catch(() => '')).slice(0, 300)}`)
      })
    })
    const page = await ctx.newPage()
    await page.goto(`${BASE}/about`, { waitUntil: 'load', timeout: 120000 })
    await page.waitForFunction(() => document.querySelector('#__nuxt')?.__vue_app__, null, { timeout: 30000 })
    const loginError = await page.evaluate(async ({ email, password }) => {
      const nuxt = document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$nuxt
      const { error } = await nuxt.$supabase.client.auth.signInWithPassword({ email, password })
      return error?.message ?? null
    }, { email: emails.admin, password: PASSWORD })
    if (loginError)
      throw new Error(`вход: ${loginError}`)

    const TEAM = '[data-testid=library]'
    const BOT = id => `[data-testid=library-robot][data-robot=${id}]`
    const STEP = id => `[data-testid=library-plan] li[data-step=${id}]`
    const PLATE = id => `[data-testid=library-plate][data-shelf=${id}]`
    const textOf = async loc => sp(await loc.textContent())
    const attr = (sel, a) => page.locator(sel).first().getAttribute(a)
    const until = (fn, arg, timeout = 30000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false)
    /** Ждать, что библиотека покажет: строка у пилюли, по регэкспу */
    const lineIs = (pg, re, ms = 30000) => pg.waitForFunction(([src]) => new RegExp(src).test((document.querySelector('[data-testid=library-line]')?.textContent ?? '').replace(/\s+/g, ' ').trim()), [re.source], { timeout: ms }).then(() => true, () => false)
    const plan = (pg = page) => pg.locator('[data-testid=library-plan] li').evaluateAll(els => els.map(e => `${e.dataset.step}:${e.dataset.status}`).join(' '))
    /** Обход кончился и на сцене: шаги с итогом, никто не работает, библиотека ждёт или спит */
    const settled = (pg = page) => pg.waitForFunction(() => {
      const s = [...document.querySelectorAll('[data-testid=library-plan] li')]
      return s.length === 5 && s.every(e => ['done', 'skip', 'fail'].includes(e.dataset.status)) && ['waiting', 'done', 'failed'].includes(document.querySelector('[data-testid=library-board]')?.dataset.mode)
        && !document.querySelector('[data-testid=library-robot][data-mood=work]')
    }, null, { timeout: 120000 }).then(() => true, () => false)
    const waitTrue = async (fn, ms) => {
      for (const t0 = Date.now(); Date.now() - t0 < ms; await page.waitForTimeout(200)) {
        if (await fn())
          return true
      }
      return false
    }
    /** Что библиотека показывала с прошлого раза, без повторов подряд */
    const seen = (pg = page) => pg.evaluate(() => window.__library.splice(0))
    const chain = (rows, key) => rows.map(r => r[key]).filter(Boolean).filter((v, i, a) => v !== a[i - 1])
    const shot = (pg, name) => SHOTS && pg.locator('[data-testid=library-board]').screenshot({ path: `${SHOTS}/${name}.png` })
    const DONE = 'pour:done clean:done demand:done results:done drafts:done'

    // 3) открыли «Прокачать ИИ» — Главный по очереди будит тех, у кого есть работа
    await page.goto(`${BASE}/admin/ai-knowledge`, { waitUntil: 'load' })
    // Аренду черновика сервер держит, пока пишет модель (3 с на черновик); сцена к этому времени ещё в пути — следим сразу
    const leased = waitTrue(async () => posts.includes('run') && (await api('/api/admin/ai-agent/team', adminToken)).json?.state?.writing === true, 60000)
    check(await lineIs(page, /^Главный принимает почту из Google$/) && await attr(BOT('main'), 'data-mood') === 'work', 'налив: Главный принимает почту')
    check(await plan() === 'pour:run clean:wait demand:wait results:wait drafts:wait' && await textOf(page.locator('[data-testid=library-pill]')) === 'Идёт обход · 1 из 5', `на доске идёт почта, остальное ждёт: ${await plan()}`)
    check((await textOf(page.locator('[data-testid=library-say]'))).startsWith('Принимаю почту: Search Console'), `облако Главного: «${await textOf(page.locator('[data-testid=library-say]'))}»`)
    await shot(page, 'library-pour-1366')

    // Чистильщик: робот идёт к полке чуть позже настоящей чистки, но слова и число — её
    check(await lineIs(page, /^Чистильщик разбирает 6 новых запросов$/), `чистка: «${await textOf(page.locator('[data-testid=library-line]'))}»`)
    const swept = await until(([c, s]) => document.querySelector(c)?.dataset.mood === 'work' && document.querySelector(s), [BOT('cleaner'), '[data-testid=library-say]'])
    const cleanerSays = await textOf(page.locator('[data-testid=library-say]'))
    check(swept && cleanerSays.startsWith('Разбираю 6 новых запросов: мусор и чужие магазины — в «Не использовать»'), `облако Чистильщика: «${cleanerSays}»`)
    // Метёт у своей полки: ноги — под «Запросами из Google», а не где попало
    const place = await page.evaluate(([bot, shelf]) => {
      const b = document.querySelector(bot).getBoundingClientRect()
      const s = document.querySelector(shelf).getBoundingClientRect()
      return { x: Math.round(b.left + b.width / 2), y: Math.round(b.bottom), shelf: [Math.round(s.left), Math.round(s.right), Math.round(s.top), Math.round(s.bottom)] }
    }, [BOT('cleaner'), '[data-testid=library-shelf][data-shelf=phrases]'])
    check(place.x >= place.shelf[0] && place.x <= place.shelf[1] && place.y > place.shelf[2] && place.y <= place.shelf[3] + 4, `Чистильщик — у полки «Запросы из Google»: ${JSON.stringify(place)}`)
    await shot(page, 'library-clean-1366')

    check(await leased, 'пульс видит аренду черновика, пока пишет модель')
    check(await lineIs(page, /^Писатель пишет [1-3]-й черновик из 5$/, 90000), `черновики: «${await textOf(page.locator('[data-testid=library-line]'))}»`)
    const typed = await until(sel => /^Пишу [1-3]-й черновик из 5 за сегодня/.test(document.querySelector(sel)?.textContent.replace(/\s+/g, ' ').trim() ?? ''), '[data-testid=library-say]', 45000)
    check(typed && await attr(BOT('writer'), 'data-mood') === 'work', `Писатель за столом печатает: «${await textOf(page.locator('[data-testid=library-say]')).catch(() => '')}»`)
    await shot(page, 'library-type-1366')

    check(await settled(), `обход закончен: ${await plan()}`)
    const shown = await seen()
    const lines = chain(shown, 'line').filter(l => l !== 'Главный смотрит, у кого есть работа').map(l => l.replace(/Писатель пишет [1-3]-й/, 'Писатель пишет N-й')).filter((v, i, a) => v !== a[i - 1])
    check(lines.join(' → ') === ['Главный принимает почту из Google', 'Чистильщик разбирает 6 новых запросов', 'Счётчик пересчитывает спрос товаров', 'Проверяющий сравнивает место у 1 текста', 'Писатель пишет N-й черновик из 5', '3 черновика ждут вас'].join(' → '), `библиотека показала обход по порядку: ${lines.join(' → ')}`)
    const pills = chain(shown, 'pill')
    check(pills.join() === ['Открываем библиотеку', ...[1, 2, 3, 4, 5].map(i => `Идёт обход · ${i} из 5`), 'Ждут вас'].join(), `пилюля — без миганий: ${pills.join(' → ')}`)
    // Доска: каждый шаг ждал, шёл и кончился; сбоев и прочерков не было
    const boards = chain(shown, 'plan').map(p => Object.fromEntries(p.split(' ').map(x => x.split(':'))))
    const ways = ['pour', 'clean', 'demand', 'results', 'drafts'].map(id => `${id}: ${boards.map(b => b[id]).filter((v, i, a) => v !== a[i - 1]).join('→')}`)
    check(ways.every(w => /: (?:wait→)?run→done$/.test(w)) && await plan() === DONE, `доска: ${ways.join(', ')}`)
    // Работает на сцене всегда один, и именно тот, о ком строка
    const NAMES = { main: 'Главный', cleaner: 'Чистильщик', counter: 'Счётчик', checker: 'Проверяющий', writer: 'Писатель' }
    const crowd = shown.filter(r => r.mode === 'tour' && r.work && (r.work.includes(',') || !(r.line.startsWith(NAMES[r.work]) || r.line === 'Главный смотрит, у кого есть работа')))
    check(!crowd.length, `на сцене работает один — тот, о ком строка: ${crowd.slice(0, 3).map(r => `${r.work} / ${r.line}`).join(' | ')}`)

    const volume = psql(`SELECT count(*) FILTER (WHERE search_volume IS NOT NULL) || '|' || count(*) FROM public.product_search_volume;`).split('|').map(Number)
    const order = posts.filter((p, i) => posts.indexOf(p) === i)
    const expected = mcInstalled ? ['refresh', 'merchant', 'cleanup', 'demand', 'results', 'run'] : ['refresh', 'cleanup', 'demand', 'results', 'run']
    const pourEnds = Math.max(posts.indexOf('refresh'), mcInstalled ? posts.indexOf('merchant') : -1)
    check(order.filter(p => p !== 'merchant').join() === expected.filter(p => p !== 'merchant').join() && pourEnds < posts.indexOf('cleanup') && posts.filter(p => p === 'run').length >= 3, `по порядку: налив → чистка → спрос → итоги → черновики (${posts.join(', ')})`)
    const firstDraft = ai.calls.findIndex(c => c.kind === 'draft')
    check(firstDraft > 0 && ai.calls.slice(0, firstDraft).every(c => c.kind === 'clean') && ai.calls.slice(firstDraft).every(c => c.kind === 'draft') && ai.calls.filter(c => c.kind === 'draft').length === 3, `модель: сначала чистка, потом три черновика (${ai.calls.map(c => c.kind === 'draft' ? c.name : 'чистка').join(', ')})`)
    check(gsc.queries === 1 && gsc.results >= 2 && (!mcInstalled || gsc.merchant === 2), `Google: налив запросов 1, итог — сайт и страница (${gsc.results}), Merchant ${gsc.merchant}`)
    const log = psql(`SELECT task || ':' || status FROM public.ai_agent_log ORDER BY id;`).split('\n')
    check(['cleanup:done', 'demand:done', 'result:done', 'draft:done'].every(t => log.includes(t)) && log.filter(t => t === 'draft:done').length === 3 && !log.some(t => t.endsWith(':failed')), `журнал агента: ${log.join(', ')}`)
    check(psql(`SELECT string_agg(coalesce(p.name, c.name), ' | ' ORDER BY d.id) FROM public.ai_agent_drafts d LEFT JOIN public.products p ON p.id = d.product_id LEFT JOIN public.categories c ON c.id = d.category_id WHERE d.status = 'pending';`)
      === `${PRODUCTS.a} | ${PRODUCTS.b} | ${CHILD_NAME}`, 'черновики — «А», «Б» и раздел; «Итог» одобрен и поднялся — не трогаем')
    check(psql(`SELECT result_verdict FROM public.ai_agent_drafts WHERE id = :'id';`, { id: ids.result }) === 'better', 'итог «Итога» — поднял страницу')

    // Таблички после обхода — живые числа базы
    const known = Number(psql(`SELECT phrases FROM public.ai_knowledge_refreshes ORDER BY id DESC LIMIT 1;`))
    const goods = mcInstalled ? Number(psql(`SELECT products FROM public.ai_merchant_refreshes ORDER BY id DESC LIMIT 1;`)) : 0
    const plates = await page.locator('[data-testid=library-plate]').evaluateAll(els => els.map(e => `${e.dataset.shelf}:${e.querySelector('b')?.textContent.replace(/\s+/g, ' ') ?? 0}`).join(' '))
    const want = { phrases: known, shopping: goods, demand: volume[0], words: 0, rules: 0, stops: 2, gold: 0, examples: 1, approved: 1, banners: 0 }
    check(plates === Object.entries(want).map(([k, v]) => `${k}:${v ? ru(v) : 0}`).join(' '), `числа на табличках — из базы: ${plates}`)
    check(await textOf(page.locator('[data-testid=library-tray] b')) === '3' && await attr('[data-testid=library-tray]', 'href') === '/admin/ai-drafts', 'в лотке — 3 черновика, ведёт в «На одобрение»')
    check(await textOf(page.locator('[data-testid=library-main]')) === 'Открыть «На одобрение»' && await attr('[data-testid=library-main]', 'href') === '/admin/ai-drafts', 'главная кнопка — «Открыть «На одобрение»»')
    // Домой роботы идут спокойным шагом, уже после обхода
    const home = await until(() => [...document.querySelectorAll('[data-testid=library-robot]')].filter(e => !e.disabled).map(e => `${e.dataset.robot}:${e.dataset.mood}`).join(' ') === 'main:calm cleaner:sleep counter:sleep checker:sleep writer:happy')
    check(home, `роботов дома пять: Писатель ждёт вас, остальные спят: ${await page.locator('[data-testid=library-robot]').evaluateAll(els => els.filter(e => !e.disabled).map(e => `${e.dataset.robot}:${e.dataset.mood}`).join(' '))}`)
    const road = await page.locator('[data-testid=library-road] small').evaluateAll(els => els.map(e => e.textContent.replace(/\s+/g, ' ').trim()).join(' | '))
    check(road === 'сегодня 3 из 5 | ждут: 3 | в пути: 0 | поднял 1 · без изменений 0 · хуже 0', `дорога одного текста: ${road}`)
    const money = await textOf(page.locator('[data-testid=library-money]'))
    check(money === `Расход агента за ${MONTH}$${(Number(psql(`SELECT sum(cost_usd) FROM public.ai_agent_log;`))).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} из $10,00`, `расход: «${money}»`)

    // Журнал: пять последних записей базы; почту Главный в журнал агента не пишет — она в его карточке
    const rows = psql(`SELECT summary FROM public.ai_agent_log ORDER BY id DESC LIMIT 5;`).split('\n').map(sp)
    const entries = await page.locator('[data-testid=library-log-entry] > span:not(.lb-head)').evaluateAll(els => els.map(e => e.textContent.replace(/\s+/g, ' ').trim()))
    check(entries.length === 5 && entries.join(' | ') === rows.join(' | '), `журнал — пять последних записей: ${entries.join(' | ')}`)
    const deeds = async (id) => {
      await page.locator(BOT(id)).click({ force: true })
      const card = page.locator('[data-testid=library-card]')
      await card.waitFor({ timeout: 5000 })
      const list = await card.locator('li').evaluateAll(els => els.map(e => e.textContent.replace(/\s+/g, ' ').trim().replace(/^сегодня, \d\d:\d\d/, '')))
      await page.keyboard.press('Escape')
      await card.waitFor({ state: 'detached', timeout: 5000 })
      return list
    }
    const mainDeeds = (await deeds('main')).sort()
    const pages = psql(`SELECT pages FROM public.ai_knowledge_refreshes ORDER BY id DESC LIMIT 1;`)
    const mail = [`Почта из Google: ${known} ${plural(known, 'запрос', 'запроса', 'запросов')} по ${pages} ${plural(Number(pages), 'странице', 'страницам', 'страницам')}, новых — ${known}`, ...(mcInstalled ? [`Почта Merchant Center: ${goods} ${plural(goods, 'товар', 'товара', 'товаров')}, 300 показов в «Покупках»`] : [])].sort()
    check(mainDeeds.join(' | ') === mail.join(' | '), `карточка Главного — обе почты: ${mainDeeds.join(' | ')}`)
    const writerDeeds = await deeds('writer')
    check(writerDeeds.length === 3 && writerDeeds.every(d => d.startsWith('Черновик «')), `карточка Писателя — три последних дела: ${writerDeeds.join(' | ')}`)
    // Прежней сцены с канистрами и второй команды роботов на странице нет
    check(await page.locator('[data-testid=ak-team], [data-testid=ak-flow], [data-testid=admin-robots]').count() === 0, 'прежней «Команды агентов» и ходячих роботов на странице нет')

    // 4) второе открытие — работы ни у кого нет: никого не будят, на доске — сделанное сегодня
    posts.length = 0
    await page.reload({ waitUntil: 'load' })
    check(await settled(), 'второй обход закончился')
    await page.waitForTimeout(1500)
    const again = await seen()
    check(posts.length === 0 && await plan() === DONE, `второе открытие — запросов агенту нет (${posts.join(', ')}), сделанное сегодня — с галочками: ${await plan()}`)
    check(chain(again, 'pill').join() === 'Открываем библиотеку,Ждут вас' && !again.some(r => r.work), `никого не будили: ${chain(again, 'pill').join(' → ')}`)

    // 4б) две вкладки разом и перезагрузка посреди налива (8.12.2026). Налив и чистку делает одна
    // вкладка, вторая пропускает — а не делает то же самое ещё раз. Без аренды на сервере обе наливали
    // Search Console и Merchant и обе звали модель чистить одни и те же запросы — это деньги
    {
      const cleanCalls = () => ai.calls.filter(c => c.kind === 'clean').length
      const count = () => ({
        gsc: gsc.queries,
        mc: gsc.merchant,
        clean: cleanCalls(),
        refreshes: Number(psql(`SELECT count(*) FROM public.ai_knowledge_refreshes;`)),
        pours: mcInstalled ? Number(psql(`SELECT count(*) FROM public.ai_merchant_refreshes;`)) : 0,
        cleanups: Number(psql(`SELECT count(*) FROM public.ai_agent_log WHERE task = 'cleanup';`)),
      })
      /** Что ответил сервер вкладке на её просьбу: busy — уже делает другая */
      const offOf = (pg, name) => {
        const path = AGENT_POSTS.find(([k]) => k === name)[1]
        return pg.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname === path, { timeout: 30000 }).then(async r => (await r.json()).off ?? 'делает сама', () => 'не просила')
      }
      /** Дождаться пульса, в котором работа (pouring, cleaning) и правда идёт на сервере, — и дать сцене её показать */
      const pulseSays = async (pg, what) => {
        const heard = await pg.waitForResponse(async r => new URL(r.url()).pathname === '/api/admin/ai-agent/team' && (await r.text().catch(() => '')).includes(`"${what}":true`), { timeout: 9000 }).then(() => true, () => false)
        await pg.waitForTimeout(700)
        return heard
      }
      const tab1 = await ctx.newPage()
      const tab2 = await ctx.newPage()
      try {
        // Налив устарел, у Google — два новых запроса, разобрать их может только модель
        psql(`UPDATE public.ai_knowledge_refreshes SET created_at = created_at - interval '2 days';`)
        if (mcInstalled)
          psql(`UPDATE public.ai_merchant_refreshes SET at = at - interval '2 days';`)
        extraRows.push(q(NEW_A, u(pathOf('a')), 60, 12), q(NEW_B, u(pathOf('b')), 50, 13))
        const was = count()
        hold('gsc')
        if (mcInstalled)
          hold('mc')
        try {
          await tab1.goto(`${BASE}/admin/ai-knowledge`, { waitUntil: 'load' })
          check(await waitTrue(() => gsc.queries === was.gsc + 1 && (!mcInstalled || gsc.merchant === was.mc + 2), 30000), `первая вкладка наливает: Search Console ${gsc.queries - was.gsc}, Merchant ${gsc.merchant - was.mc}`)
          const answers = Promise.all([offOf(tab2, 'refresh'), mcInstalled ? offOf(tab2, 'merchant') : 'busy'])
          await tab2.goto(`${BASE}/admin/ai-knowledge`, { waitUntil: 'load' })
          const off = await answers
          check(off.join() === 'busy,busy' && gsc.queries === was.gsc + 1 && (!mcInstalled || gsc.merchant === was.mc + 2), `вторая вкладка налив пропускает — наливает первая: сервер ответил ${off.join(', ')}; Search Console ${gsc.queries - was.gsc}, Merchant ${gsc.merchant - was.mc}`)
          // Своя просьба вкладки кончилась ответом «busy», а почта идёт: это видно только по пульсу. Обход мог
          // начаться и здесь — тогда пилюля «Идёт обход · 1 из 5», начали по пульсу — «Идёт почта»
          const heard = await pulseSays(tab2, 'pouring')
          const joined = heard && await tab2.waitForFunction(([bot, step]) => document.querySelector(step)?.dataset.status === 'run' && document.querySelector(bot)?.dataset.mood === 'work', [BOT('main'), STEP('pour')], { timeout: 8000 }).then(() => true, () => false)
          const pill2 = await textOf(tab2.locator('[data-testid=library-pill]'))
          check(joined && ['Идёт обход · 1 из 5', 'Идёт почта'].includes(pill2) && await textOf(tab2.locator('[data-testid=library-line]')) === 'Главный принимает почту из Google', `Главный второй вкладки принимает почту вместе с первой — по пульсу: «${pill2}», ${await plan(tab2)}`)
          // Кнопкой во второй вкладке, пока наливает первая, — уведомление, а не второй налив
          if (mcInstalled) {
            await tab2.locator('[data-testid=library-tube][data-tube=merchant]').click()
            await tab2.locator('[data-testid=library-pour]').click()
            const busyToast = tab2.locator('[data-sonner-toast]').filter({ has: tab2.locator('[data-title]', { hasText: /^Merchant Center уже наливается$/ }) })
            const appeared = await busyToast.waitFor({ timeout: 8000 }).then(() => true, () => false)
            const desc = appeared ? await busyToast.locator('[data-description]').evaluate(e => ({ text: e.textContent.replace(/\s+/g, ' ').trim(), cut: e.scrollHeight > e.clientHeight + 1 })) : null
            check(appeared && desc?.text === 'Начат в другой вкладке или до перезагрузки — данные придут сами' && !desc.cut && gsc.merchant === was.mc + 2, `кнопка во второй вкладке — «Merchant Center уже наливается»: «${desc?.text}»${desc?.cut ? ' (обрезано)' : ''}, к Merchant ${gsc.merchant - was.mc}`)
            await tab2.keyboard.press('Escape')
          }
        }
        finally {
          gate.gsc?.open()
          gate.mc?.open()
        }
        // Вторая вкладка увидела свежий налив сама, без перезагрузки: пульс сказал, что налив кончился
        const fresh = () => String(psql(`SELECT phrases FROM public.ai_knowledge_refreshes ORDER BY id DESC LIMIT 1;`))
        const caught = await waitTrue(async () => count().refreshes === was.refreshes + 1 && await textOf(tab2.locator(`${PLATE('phrases')} b`)) === fresh(), 30000)
        check(caught, `вторая вкладка показывает свежий налив: ${await textOf(tab2.locator(PLATE('phrases')))}, ждали ${fresh()}`)
        check(await settled(tab1) && await settled(tab2), `обе вкладки закончили обход: ${await plan(tab1)} / ${await plan(tab2)}`)
        const got = count()
        check(got.refreshes === was.refreshes + 1 && got.pours === was.pours + (mcInstalled ? 1 : 0) && got.clean === was.clean + 1 && got.cleanups === was.cleanups + 1, `налито и почищено по разу: Search Console ${got.refreshes - was.refreshes}, Merchant ${got.pours - was.pours}, модель на чистку ${got.clean - was.clean}, в журнале чисток ${got.cleanups - was.cleanups}`)
        check(psql(`SELECT count(*) FROM public.ai_knowledge_checks WHERE phrase IN (:'a', :'b');`, { a: NEW_A, b: NEW_B }) === '2', 'новые запросы проверены')
        const failedPlans = [...await seen(tab1), ...await seen(tab2)].filter(r => r.plan.includes(':fail') || r.mode === 'failed')
        check(!failedPlans.length, `сбоя ни одна вкладка не показала: ${failedPlans.slice(0, 2).map(r => `${r.pill} ${r.plan}`).join(' | ')}`)

        // Чистит первая — вторая не зовёт модель на те же запросы
        psql(`INSERT INTO public.ai_knowledge_phrases (source, phrase, page, page_kind, product_id, impressions, clicks, position, refresh_id)
          SELECT 'search_console', :'ph', :'pg', 'product', :'p', 30, 0, 14, max(id) FROM public.ai_knowledge_refreshes;`, { ph: NEW_C, pg: pathOf('a'), p: ids.products.a })
        const was2 = count()
        hold('clean')
        try {
          await tab1.reload({ waitUntil: 'load' })
          check(await waitTrue(() => cleanCalls() === was2.clean + 1, 30000), 'первая вкладка чистит — модель думает')
          const answer = offOf(tab2, 'cleanup')
          await tab2.reload({ waitUntil: 'load' })
          const off = await answer
          check(off === 'busy' && cleanCalls() === was2.clean + 1, `вторая вкладка чистку пропускает: сервер ответил ${off}, модель на чистку ${cleanCalls() - was2.clean}`)
          const heard = await pulseSays(tab2, 'cleaning')
          const joined = heard && await tab2.waitForFunction(([bot, step]) => document.querySelector(step)?.dataset.status === 'run' && document.querySelector(bot)?.dataset.mood === 'work', [BOT('cleaner'), STEP('clean')], { timeout: 12000 }).then(() => true, () => false)
          const pill2 = await textOf(tab2.locator('[data-testid=library-pill]'))
          check(joined && ['Идёт обход · 2 из 5', 'Идёт чистка'].includes(pill2) && await textOf(tab2.locator('[data-testid=library-line]')) === 'Чистильщик разбирает 1 новый запрос', `Чистильщик второй вкладки метёт вместе с первой — по пульсу: «${pill2}», «${await textOf(tab2.locator('[data-testid=library-line]'))}»`)
        }
        finally {
          gate.clean?.open()
        }
        check(await settled(tab1) && await settled(tab2), 'обе вкладки закончили обход после чистки')
        const got2 = count()
        check(got2.clean === was2.clean + 1 && got2.cleanups === was2.cleanups + 1 && psql(`SELECT verdict FROM public.ai_knowledge_checks WHERE phrase = :'p';`, { p: NEW_C }) === 'ok', `модель на чистку — один раз: ${got2.clean - was2.clean}, в журнале ${got2.cleanups - was2.cleanups}`)

        // Перезагрузка посреди налива Merchant: первый налив ещё идёт на сервере — второй не начинается
        if (mcInstalled) {
          psql(`UPDATE public.ai_merchant_refreshes SET at = at - interval '2 days';`)
          const was3 = count()
          hold('mc')
          try {
            await tab1.reload({ waitUntil: 'load' })
            check(await waitTrue(() => gsc.merchant === was3.mc + 2, 30000), 'налив Merchant идёт — Google держит ответ')
            const answer = offOf(tab1, 'merchant')
            await tab1.reload({ waitUntil: 'load' })
            const off = await answer
            check(off === 'busy' && gsc.merchant === was3.mc + 2, `после перезагрузки налив не повторяется: сервер ответил ${off}, к Merchant ${gsc.merchant - was3.mc}`)
          }
          finally {
            gate.mc?.open()
          }
          check(await waitTrue(() => Number(psql(`SELECT count(*) FROM public.ai_merchant_refreshes;`)) === was3.pours + 1, 20000), 'первый налив дошёл до базы, хотя страницу перезагрузили')
          check(await settled(tab1), 'после перезагрузки обход закончен')
          await page.waitForTimeout(1500)
          check(count().pours === was3.pours + 1 && gsc.merchant === was3.mc + 2, `Merchant налит один раз: ${count().pours - was3.pours}, запросов к Google ${gsc.merchant - was3.mc}`)
        }
      }
      finally {
        await tab1.close()
        await tab2.close()
      }
    }

    // 5) пишет другая вкладка — Писатель печатает и здесь: аренда на сервере, пульс раз в 5 с
    await settled()
    psql(`UPDATE public.ai_settings SET value = '{"token": "proba"}', updated_at = now() WHERE key = 'ai_agent_draft_lease';`)
    check(await until(() => document.querySelector('[data-testid=library-pill]')?.textContent.trim() === 'Идёт работа' && /^Писатель пишет 4-й черновик из 5$/.test(document.querySelector('[data-testid=library-line]')?.textContent.replace(/\s+/g, ' ').trim() ?? ''), null, 12000), `аренду держит другая вкладка — Писатель пошёл писать: «${await textOf(page.locator('[data-testid=library-line]'))}»`)
    psql(`UPDATE public.ai_settings SET value = '{"token": null}', updated_at = '1970-01-01T00:00:00Z' WHERE key = 'ai_agent_draft_lease';`)
    check(await until(w => document.querySelector('[data-testid=library-pill]')?.textContent.trim() === 'Ждут вас' && document.querySelector(w)?.dataset.mood === 'happy', BOT('writer'), 60000) && await textOf(page.locator('[data-testid=library-tray] b')) === '3', 'аренду отпустили — снова ждёт вас, лишних листов в лотке нет')

    // 6) сбой сегодня — красная лампа у того, чей шаг сбоил
    psql(`INSERT INTO public.ai_agent_log (task, status, summary) VALUES ('cleanup', 'failed', 'Проба стража: модель не ответила');`)
    // Новый робот (22.12.2026): красная лампочка на ухе есть только при сбое — нет сбоя, нет и лампочки
    check(await until(c => !!document.querySelector(`${c} [data-testid=ak-bulb]`), BOT('cleaner'), 12000), 'сбой чистки сегодня — у Чистильщика красная лампа')
    check(await page.locator(`${TEAM} [data-testid=library-robot] [data-testid=ak-bulb]`).count() === 1 && await attr('[data-testid=library-board]', 'data-mode') === 'waiting', 'лампа — только у него, а библиотека по-прежнему ждёт вас: шаг уже прошёл')
    psql(`DELETE FROM public.ai_agent_log WHERE summary = 'Проба стража: модель не ответила';`)

    // 7) ушли со страницы — пульс редкий (с 8.12.2026 обход живёт во всей админке: раз в минуту, а
    // не раз в 5 с); вернулись — пульс частый и обход заново
    await page.locator('[data-testid=library-tray]').click()
    await page.waitForURL(`${BASE}/admin/ai-drafts`, { timeout: 20000 })
    await page.waitForTimeout(1000)
    pulses.length = 0
    await page.waitForTimeout(11000)
    check(pulses.length === 0, `на «На одобрение» пульс редкий — за 11 с ни одного: ${pulses.length}`)
    reads.length = 0
    posts.length = 0
    await page.goBack({ waitUntil: 'load' })
    await page.locator(TEAM).waitFor({ timeout: 20000 })
    check(await waitTrue(() => pulses.length > 0, 8000), `вернулись — пульс снова идёт (${pulses.length})`)
    const reread = await waitTrue(() => reads.some(r => r.startsWith('/api/admin/ai-agent/drafts?quiet=1')) && reads.includes('/api/admin/ai-knowledge'), 15000)
    check(reread && await settled() && await plan() === DONE && !posts.length, `вернулись — обход заново, со свежими знаниями и черновиками (${reads.join(', ')}); делать нечего (${posts.join(', ')})`)

    // Прокрутили — пилюля и строка библиотеки уходят под липкую шапку админки, а не ложатся поверх неё
    const underHeader = pg => pg.evaluate(async () => {
      const box = e => e.getBoundingClientRect()
      const head = [...document.querySelectorAll('header')].find(e => getComputedStyle(e).position === 'sticky')
      const pill = document.querySelector('[data-testid=library-pill]')
      const middle = box(head).height / 2
      window.scrollBy({ top: box(pill).top + box(pill).height / 2 - middle, behavior: 'instant' })
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
      const p = box(pill)
      const at = document.elementFromPoint(p.left + p.width / 2, p.top + p.height / 2)
      const res = { off: Math.round(p.top + p.height / 2 - middle), top: Math.round(box(head).top), over: !!at?.closest('header') }
      window.scrollTo({ top: 0, behavior: 'instant' })
      return res
    })
    const head = await underHeader(page)
    check(Math.abs(head.off) <= 2 && head.top === 0 && head.over, `прокрутили — шапка админки поверх библиотеки: ${JSON.stringify(head)}`)

    // 8) телефон, планшет и ноутбук поуже (390, 800, 1100): рядом меню админки, широкому дому тесно —
    // стоит узкое здание, под ним «Сейчас: …» и доска. Новый запрос в последнем наливе — у Чистильщика снова работа
    const tidy = pg => pg.evaluate(() => {
      const box = e => e.getBoundingClientRect()
      const plates = [...document.querySelectorAll('[data-testid=library-plate], [data-testid=library-tray]')]
      const touch = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1
      const over = plates.flatMap((a, i) => plates.slice(i + 1).filter(b => touch(box(a), box(b))).map(b => `${a.dataset.shelf ?? 'лоток'}×${b.dataset.shelf ?? 'лоток'}`))
      // Окно на рисунок (.lb-view) режет только тень под домом и облачко у трубы; что подписи в нём целы — ниже, в out
      const cut = [...document.querySelectorAll('[data-testid=library] *:not(.lb-view)')].filter(e => getComputedStyle(e).overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1).map(e => e.className)
      const board = box(document.querySelector('[data-testid=library-board]'))
      const plan = document.querySelector('[data-testid=library-plan]')
      const now = document.querySelector('[data-testid=library-now]')
      return {
        side: document.documentElement.scrollWidth - innerWidth,
        over,
        cut: cut.slice(0, 3),
        out: [...plates, ...document.querySelectorAll('[data-testid=library] :is(.lb-tag, .lb-sign, .lb-note, .lb-name-on)')].filter(p => box(p).left < board.left - 1 || box(p).right > board.right + 1).map(p => p.textContent.trim()),
        // Доска — под зданием, а не на его стене
        under: !!plan && box(plan).top >= box(document.querySelector('.lb-scene')).bottom - 1,
        now: now && box(now).bottom <= box(plan).top + 1 ? now.querySelector('b').textContent.replace(/\s+/g, ' ').trim() : '',
        minFont: Math.min(...plates.map(p => Number.parseFloat(getComputedStyle(p).fontSize) * box(p).width / p.offsetWidth)),
      }
    })
    for (const [w, h, phrase, product, view] of [
      [390, 844, LATE, 'a', { deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
      [1100, 900, LATE_LG, 'b', { deviceScaleFactor: 1 }],
      [800, 1024, LATE_MD, 'a', { deviceScaleFactor: 2, hasTouch: true }],
    ]) {
      const narrow = await browser.newContext({ viewport: { width: w, height: h }, ...view, storageState: await ctx.storageState() })
      await narrow.addInitScript(WATCH)
      const pg = await narrow.newPage()
      pg.on('pageerror', e => errors.push(`${w}: ${e.message}`))
      pg.on('console', m => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && !m.text().includes('[nuxt-gtag]') && errors.push(`${w}: ${m.text()}`))
      psql(`INSERT INTO public.ai_knowledge_phrases (source, phrase, page, page_kind, product_id, impressions, clicks, position, refresh_id)
        SELECT 'search_console', :'ph', :'pg', 'product', :'p', 40, 0, 12, max(id) FROM public.ai_knowledge_refreshes;`, { ph: phrase, pg: pathOf(product), p: ids.products[product] })
      await pg.goto(`${BASE}/admin/ai-knowledge`, { waitUntil: 'load' })
      check(await lineIs(pg, /^Чистильщик разбирает 1 новый запрос$/), `${w}: Главный будит Чистильщика: «${await textOf(pg.locator('[data-testid=library-line]'))}»`)
      await pg.waitForFunction(sel => document.querySelector(sel)?.dataset.mood === 'work', BOT('cleaner'), { timeout: 15000 }).catch(() => {})
      const look = await tidy(pg)
      check(look.side <= 0 && !look.over.length && !look.cut.length && !look.out.length, `${w}: без горизонтальной прокрутки (${look.side}), таблички не налезают (${look.over.join(', ')}), ничего не обрезано (${[...look.cut, ...look.out].join(', ')})`)
      check(look.under && look.now === 'Сейчас: Чистильщик разбирает 1 новый запрос', `${w}: под зданием — «${look.now}» и доска`)
      check(look.minFont >= 11.5, `${w}: подписи полок читаются: ${look.minFont.toFixed(1)} px`)
      const above = await underHeader(pg)
      check(Math.abs(above.off) <= 2 && above.over, `${w}: прокрутили — шапка поверх библиотеки: ${JSON.stringify(above)}`)
      await shot(pg, `library-${w}`)
      check(await settled(pg) && psql(`SELECT verdict FROM public.ai_knowledge_checks WHERE phrase = :'p';`, { p: phrase }) === 'ok' && await plan(pg) === DONE, `${w}: новый запрос проверен — годный: ${await plan(pg)}`)
      await narrow.close()
    }

    // 9) «уменьшить движение» — роботы стоят, ничего не бежит; работа при этом идёт и видна
    const moving = () => [...document.querySelectorAll('[data-testid=library] *')].map(e => getComputedStyle(e).animationName).filter(n => n !== 'none')
    const animOn = await page.evaluate(moving)
    psql(`INSERT INTO public.ai_knowledge_phrases (source, phrase, page, page_kind, product_id, impressions, clicks, position, refresh_id)
      SELECT 'search_console', :'ph', :'pg', 'product', :'p', 40, 0, 12, max(id) FROM public.ai_knowledge_refreshes;`, { ph: LATE_STILL, pg: pathOf('a'), p: ids.products.a })
    const still = await browser.newContext({ viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce', storageState: await ctx.storageState() })
    await still.addInitScript(WATCH)
    const p3 = await still.newPage()
    hold('clean')
    try {
      await p3.goto(`${BASE}/admin/ai-knowledge`, { waitUntil: 'load' })
      const at = () => p3.locator(BOT('cleaner')).evaluate(e => ({ mood: e.dataset.mood, ...e.getBoundingClientRect().toJSON() }))
      check(await lineIs(p3, /^Чистильщик разбирает 1 новый запрос$/) && await p3.waitForFunction(sel => document.querySelector(sel)?.dataset.mood === 'work', BOT('cleaner'), { timeout: 5000 }).then(() => true, () => false), '«уменьшить движение»: чистка идёт — Чистильщик у полки')
      const a = await at()
      await p3.waitForTimeout(700)
      const b = await at()
      const anim = await p3.evaluate(moving)
      check(animOn.length > 0 && anim.length === 0 && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5, `…и ничего не бежит: анимаций ${anim.length} (${anim.slice(0, 5).join(', ')}); обычно — ${animOn.length}`)
      await shot(p3, 'library-still-1366')
    }
    finally {
      gate.clean?.open()
    }
    check(await settled(p3), '«уменьшить движение»: обход закончен')
    await still.close()
    await ctx.close()
  }
  finally {
    await browser.close()
  }
  check(!errors.length, `ошибок консоли нет${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`)
  check(!failedResponses.length, `неудачных ответов API нет${failedResponses.length ? `: ${failedResponses.slice(0, 3).map(r => `${r} ${failedDetails.get(r)}`).join(', ')}` : ''}`)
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
DELETE FROM public.categories WHERE slug IN (:'c', :'r');`, { p: `probe-at-%-${stamp}`, c: CHILD, r: ROOT })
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
