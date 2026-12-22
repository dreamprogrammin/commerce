/**
 * Страж «Команда агентов» на «Прокачать ИИ» (7.12.2026). Владелец: «я там
 * сделал робота он типа главный агент оркестратор и должен пинать других
 * агентов … другим агентам тоже должен быть аватар робота … анимации их работ
 * в действительности и над ними облака о чём они думают и что планируют
 * делать»; на план — «начинай» (вариант 1: по-настоящему, пока открыта страница).
 *
 * Пока страница открыта, Главный по очереди будит тех, у кого есть работа:
 * налив → чистка → спрос → итоги → черновики. Google (Search Console и
 * Merchant Center) — подставной (127.0.0.1:8792), модель — подставная
 * Anthropic (127.0.0.1:8788): отвечает и на чистку, и на черновики, с
 * задержкой — чтобы успеть увидеть, кто чем занят. Раздел, товары и
 * одобренный 40 дней назад черновик — пробные; всё убирается в finally.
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
 * Провод не должен перечёркивать текст, облака и планшет (7.12: на 1366 он шёл по подписи
 * Главного и по имени Проверяющего). Каждый отрезок пути — с подложкой 6 px — против строк
 * текста секции и рамок облаков; роботы не в счёт — провод от ног одного к ногам другого.
 */
async function crossings(pg) {
  return pg.evaluate(() => {
    const path = document.querySelector('[data-testid=ak-team-wire]')
    if (!path)
      return null
    const box = path.ownerSVGElement.getBoundingClientRect()
    const tokens = path.getAttribute('d').match(/[MHV]|-?\d+(?:\.\d+)?/g) ?? []
    const segs = []
    let x = 0
    let y = 0
    for (let i = 0; i < tokens.length;) {
      const cmd = tokens[i++]
      if (cmd === 'M') {
        x = Number(tokens[i++])
        y = Number(tokens[i++])
      }
      else if (cmd === 'H') {
        const nx = Number(tokens[i++])
        segs.push([x, y, nx, y])
        x = nx
      }
      else if (cmd === 'V') {
        const ny = Number(tokens[i++])
        segs.push([x, y, x, ny])
        y = ny
      }
    }
    const pad = 3
    const rects = segs.map(([x1, y1, x2, y2]) => ({ l: box.left + Math.min(x1, x2) - pad, r: box.left + Math.max(x1, x2) + pad, t: box.top + Math.min(y1, y2) - pad, b: box.top + Math.max(y1, y2) + pad }))
    const hit = b => rects.some(r => r.l < b.right && r.r > b.left && r.t < b.bottom && r.b > b.top)
    const out = []
    const team = document.querySelector('[data-testid=ak-team]')
    const walker = document.createTreeWalker(team, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = n.textContent.replace(/\s+/g, ' ').trim()
      if (!text || n.parentElement.closest('svg'))
        continue
      const range = document.createRange()
      range.selectNodeContents(n)
      if ([...range.getClientRects()].some(hit))
        out.push(`«${text.slice(0, 40)}»`)
    }
    for (const el of team.querySelectorAll('[data-testid=ak-team-cloud], [data-testid=ak-team-plan]')) {
      if (hit(el.getBoundingClientRect()))
        out.push(el.dataset.testid)
    }
    return out
  })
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

    const MAIN = '[data-testid=ak-team-main]'
    const BOT = id => `[data-testid=ak-team-robot][data-robot=${id}]`
    const STEP = id => `[data-testid=ak-team-step][data-step=${id}]`
    const textOf = async loc => sp(await loc.textContent())
    const think = id => textOf(page.locator(`${id === 'main' ? MAIN : BOT(id)} [data-testid=ak-team-think]`))
    const next = id => textOf(page.locator(`${id === 'main' ? MAIN : BOT(id)} [data-testid=ak-team-next]`))
    const attr = (sel, a) => page.locator(sel).first().getAttribute(a)
    const until = (fn, arg, timeout = 30000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false)
    const plan = () => page.locator('[data-testid=ak-team-step]').evaluateAll(els => els.map(e => `${e.dataset.step}:${e.dataset.status}:${(e.querySelector('[data-testid=ak-team-step-note]')?.textContent ?? '').replace(/\s+/g, ' ').trim()}`))
    const planSettled = () => until(() => {
      const s = [...document.querySelectorAll('[data-testid=ak-team-step]')]
      return s.length === 5 && s.every(e => ['done', 'skip', 'fail'].includes(e.dataset.status)) && !document.querySelector('[data-testid=ak-team-running]')
    }, null, 120000)

    // 3) открыли «Прокачать ИИ» — Главный по очереди будит тех, у кого есть работа
    await page.goto(`${BASE}/admin/ai-knowledge`, { waitUntil: 'load' })
    check(await until(sel => document.querySelector(sel)?.dataset.mood === 'drink', MAIN), 'налив: Главный пьёт данные')
    check(await attr(STEP('pour'), 'data-status') === 'run' && (await textOf(page.locator(`${MAIN} [data-testid=ak-team-label]`))) === 'пьёт данные', `в плане налив идёт: ${await attr(STEP('pour'), 'data-status')}`)
    if (SHOTS)
      await page.locator('[data-testid=ak-team]').screenshot({ path: `${SHOTS}/ak-team-drink-1366.png` })

    check(await until(([m, c]) => document.querySelector(m)?.dataset.target === 'cleaner' && document.querySelector(c)?.dataset.mood === 'clean', [MAIN, BOT('cleaner')]), 'чистка: Главный будит Чистильщика, тот метёт')
    check((await think('main')).startsWith('Бужу Чистильщика: ') && (await textOf(page.locator(`${MAIN} [data-testid=ak-team-label]`))) === 'будит Чистильщика', `облако Главного: «${await think('main')}»`)
    check((await think('cleaner')).startsWith('Разбираю ') && (await think('cleaner')).endsWith('мусор и чужие магазины — в «Не использовать»'), `облако Чистильщика: «${await think('cleaner')}»`)
    const wireClean = await attr('[data-testid=ak-team-wire]', 'd')
    check(/^M \d+ \d+ V \d+ H \d+ V \d+ H \d+ V \d+$/.test(wireClean ?? '') && await page.locator('[data-testid=ak-team-spark]').count() === 1, `к Чистильщику — провод из-под ног Главного, по полу, и искра: ${wireClean}`)
    const hitsClean = await crossings(page)
    check(hitsClean?.length === 0, `провод к Чистильщику ничего не перечёркивает: ${hitsClean?.join(', ')}`)
    // Четверо — в ряд, на одной высоте: под их ногами идёт «пол» провода (7.12 Проверяющий стоял выше остальных)
    const tops = await page.locator('[data-testid=ak-team-robot] svg.ak-robot').evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().top)))
    check(tops.length === 4 && Math.max(...tops) - Math.min(...tops) <= 1, `роботы команды стоят в ряд на одной высоте: ${tops.join(', ')}`)
    // Провод кончается у ног того, кого будят
    const cleanerFeet = await page.locator(`${BOT('cleaner')} svg.ak-robot`).boundingBox()
    const sceneBox = await page.locator('[data-testid=ak-team-wire]').evaluate(e => e.ownerSVGElement.getBoundingClientRect().toJSON())
    const wire = (wireClean ?? '').match(/\d+/g)?.map(Number) ?? []
    const ex = sceneBox.x + wire.at(-2)
    const ey = sceneBox.y + wire.at(-1)
    check(Math.abs(ex - (cleanerFeet.x + cleanerFeet.width / 2)) < 3 && ey > cleanerFeet.y + cleanerFeet.height * 0.8 && ey <= cleanerFeet.y + cleanerFeet.height, `конец провода — у ног Чистильщика (${Math.round(ex)},${Math.round(ey)}; робот ${Math.round(cleanerFeet.x)}…${Math.round(cleanerFeet.x + cleanerFeet.width)}, низ ${Math.round(cleanerFeet.y + cleanerFeet.height)})`)
    if (SHOTS)
      await page.locator('[data-testid=ak-team]').screenshot({ path: `${SHOTS}/ak-team-clean-1366.png` })

    check(await until(([m, w]) => document.querySelector(m)?.dataset.target === 'writer' && document.querySelector(w)?.dataset.mood === 'type', [MAIN, BOT('writer')], 60000), 'черновики: Главный будит Писателя, тот печатает')
    check((await think('writer')).startsWith('Пишу ') && (await think('writer')).endsWith('-й черновик из 5 за сегодня'), `облако Писателя: «${await think('writer')}»`)
    const hitsWriter = await crossings(page)
    check(hitsWriter?.length === 0, `провод к Писателю — под ногами всех, ничего не перечёркивает: ${hitsWriter?.join(', ')}`)
    // «Печатает» загорается, как только вкладка позвала агента; аренду сервер берёт чуть позже — и держит, пока пишет модель (3 с)
    let leaseNow = null
    for (const t0 = Date.now(); Date.now() - t0 < 6000 && !leaseNow?.writing; await page.waitForTimeout(200))
      leaseNow = (await api('/api/admin/ai-agent/team', adminToken)).json?.state
    check(leaseNow?.writing === true, `пульс видит аренду черновика: пишет ${leaseNow?.writing}`)
    if (SHOTS)
      await page.locator('[data-testid=ak-team]').screenshot({ path: `${SHOTS}/ak-team-1366.png` })

    check(await planSettled(), `обход закончен: ${(await plan()).join(' · ')}`)
    const steps = await plan()
    const volume = psql(`SELECT count(*) FILTER (WHERE search_volume IS NOT NULL) || '|' || count(*) FROM public.product_search_volume;`).split('|').map(Number)
    const demandNote = volume[0] ? `у ${ru(volume[0])} из ${ru(volume[1])} товаров есть цифра` : `товаров ${ru(volume[1])}, цифр спроса нет`
    check(steps.join(' · ') === sp(['pour:done:налито', 'clean:done:проверено 6, убрано 2', `demand:done:${demandNote}`, 'results:done:проверено 1', 'drafts:done:готово: 3 черновика'].join(' · ')), `план дня с отметками: ${steps.join(' · ')}`)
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

    // Облака после обхода — по живым цифрам
    const known = Number(psql(`SELECT phrases FROM public.ai_knowledge_refreshes ORDER BY id DESC LIMIT 1;`))
    const goods = mcInstalled ? Number(psql(`SELECT products FROM public.ai_merchant_refreshes ORDER BY id DESC LIMIT 1;`)) : null
    const shopping = goods === null ? '' : `, ${goods} ${plural(goods, 'товар', 'товара', 'товаров')} из «Покупок»`
    const knowLine = `Я знаю ${known} ${plural(known, 'запрос', 'запроса', 'запросов')} из Google${shopping}, 0 ваших правил, 1 образец.`
    check(await attr(MAIN, 'data-mood') === 'ready' && await textOf(page.locator(`${MAIN} [data-testid=ak-team-label]`)) === 'план выполнен' && await think('main') === knowLine
      && await next('main') === 'Завтра обойду всех снова — когда откроете админку', `Главный: «${await think('main')}» (ждали «${knowLine}») / «${await next('main')}»`)
    check(await attr(BOT('cleaner'), 'data-mood') === 'sleep' && await think('cleaner') === 'Проверены все запросы: 6, в «Не использовать» убрал 2', `Чистильщик: «${await think('cleaner')}»`)
    const counterThink = volume[0] ? `У ${ru(volume[0])} из ${ru(volume[1])} товаров есть цифра спроса` : 'Цифр спроса нет — Писатель смотрит на показы в Google'
    check(await attr(BOT('counter'), 'data-mood') === 'sleep' && await think('counter') === sp(counterThink) && await next('counter') === 'Пересчитаю завтра', `Счётчик спроса: «${await think('counter')}»`)
    check(await attr(BOT('checker'), 'data-mood') === 'happy' && await think('checker') === `Ура! Страница «${PRODUCTS.r}» поднялась в Google — текст в образцы`, `Проверяющий: «${await think('checker')}»`)
    check(await attr(BOT('writer'), 'data-mood') === 'wait' && await think('writer') === 'Жду вас: 3 черновика на одобрении' && await page.locator(`${BOT('writer')} [data-testid=ak-team-link]`).getAttribute('href') === '/admin/ai-drafts', `Писатель: «${await think('writer')}» и ссылка на «На одобрение»`)
    const money = await textOf(page.locator('[data-testid=ak-team-money]'))
    check(money === `Расход агента за ${MONTH}: $${(Number(psql(`SELECT sum(cost_usd) FROM public.ai_agent_log;`))).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} из $10,00`, `на планшете — расход: «${money}»`)
    // На складе робота больше нет — он Главный в команде
    check(await page.locator('[data-testid=ak-robot]').count() === 0 && await page.locator('[data-testid=ak-team] svg.ak-robot').count() === 5, 'роботов пять, все в команде; на складе отдельного нет')

    // 4) второе открытие — работы ни у кого нет: никого не будят, каждый говорит почему
    posts.length = 0
    await page.reload({ waitUntil: 'load' })
    check(await planSettled(), 'второй обход закончился')
    const again = await plan()
    check(again[0].startsWith('pour:skip:свежее — налито ') && again.slice(1).join(' · ') === ['clean:skip:нечего — все запросы проверены', 'demand:skip:сегодня уже посчитан', 'results:skip:проверять нечего', 'drafts:skip:очередь пуста'].join(' · ') && posts.length === 0, `второе открытие — все пропущены, запросов агенту нет: ${again.join(' · ')} (${posts.join(', ')})`)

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
      const stepOf = (pg, id) => pg.locator(STEP(id)).evaluate(e => `${e.dataset.status}:${(e.querySelector('[data-testid=ak-team-step-note]')?.textContent ?? '').replace(/\s+/g, ' ').trim()}`).catch(() => null)
      const stepIs = (pg, id, status, ms = 20000) => pg.waitForFunction(([sel, st]) => document.querySelector(sel)?.dataset.status === st, [STEP(id), status], { timeout: ms }).then(() => true, () => false)
      const settled = pg => pg.waitForFunction(() => {
        const s = [...document.querySelectorAll('[data-testid=ak-team-step]')]
        return s.length === 5 && s.every(e => ['done', 'skip', 'fail'].includes(e.dataset.status)) && !document.querySelector('[data-testid=ak-team-running]')
      }, null, { timeout: 120000 }).then(() => true, () => false)
      const waitTrue = async (fn, ms) => {
        for (const t0 = Date.now(); Date.now() - t0 < ms; await page.waitForTimeout(200)) {
          if (fn())
            return true
        }
        return false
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
          await tab2.goto(`${BASE}/admin/ai-knowledge`, { waitUntil: 'load' })
          const skipped = await stepIs(tab2, 'pour', 'skip')
          check(skipped && await stepOf(tab2, 'pour') === 'skip:налив уже идёт' && gsc.queries === was.gsc + 1 && (!mcInstalled || gsc.merchant === was.mc + 2), `вторая вкладка налив пропускает — наливает первая: «${await stepOf(tab2, 'pour')}», Search Console ${gsc.queries - was.gsc}, Merchant ${gsc.merchant - was.mc}`)
          check(await tab2.waitForFunction(sel => document.querySelector(sel)?.dataset.mood === 'drink', MAIN, { timeout: 12000 }).then(() => true, () => false), 'Главный второй вкладки пьёт вместе с первой — по пульсу')
          // Кнопкой во второй вкладке, пока наливает первая, — уведомление, а не второй налив
          if (mcInstalled) {
            await tab2.locator('[data-testid=ak-can-merchant]').click()
            await tab2.locator('[data-testid=ak-merchant-pour]').click()
            const busyToast = tab2.locator('[data-sonner-toast]').filter({ has: tab2.locator('[data-title]', { hasText: /^Merchant Center уже наливается$/ }) })
            const shown = await busyToast.waitFor({ timeout: 8000 }).then(() => true, () => false)
            const desc = shown ? await busyToast.locator('[data-description]').evaluate(e => ({ text: e.textContent.replace(/\s+/g, ' ').trim(), cut: e.scrollHeight > e.clientHeight + 1 })) : null
            check(shown && desc?.text === 'Начат в другой вкладке или до перезагрузки — данные придут сами' && !desc.cut && gsc.merchant === was.mc + 2, `кнопка во второй вкладке — «Merchant Center уже наливается»: «${desc?.text}»${desc?.cut ? ' (обрезано)' : ''}, к Merchant ${gsc.merchant - was.mc}`)
          }
        }
        finally {
          gate.gsc?.open()
          gate.mc?.open()
        }
        check(await settled(tab1) && await settled(tab2), `обе вкладки закончили обход: ${await stepOf(tab1, 'clean')} / ${await stepOf(tab2, 'clean')}`)
        const got = count()
        check(got.refreshes === was.refreshes + 1 && got.pours === was.pours + (mcInstalled ? 1 : 0) && got.clean === was.clean + 1 && got.cleanups === was.cleanups + 1, `налито и почищено по разу: Search Console ${got.refreshes - was.refreshes}, Merchant ${got.pours - was.pours}, модель на чистку ${got.clean - was.clean}, в журнале чисток ${got.cleanups - was.cleanups}`)
        check(psql(`SELECT count(*) FROM public.ai_knowledge_checks WHERE phrase IN (:'a', :'b');`, { a: NEW_A, b: NEW_B }) === '2', 'новые запросы проверены')
        // Вторая вкладка увидела свежий налив сама, без перезагрузки: пульс сказал, что налив кончился
        const known = `${Number(psql(`SELECT phrases FROM public.ai_knowledge_refreshes ORDER BY id DESC LIMIT 1;`))} запросов`
        check(await tab2.waitForFunction(v => document.querySelector('[data-testid=ak-can-gsc-value]')?.textContent.replace(/\s+/g, ' ').trim() === v, known, { timeout: 15000 }).then(() => true, () => false), `вторая вкладка показывает свежий налив: «${sp(await tab2.locator('[data-testid=ak-can-gsc-value]').textContent().catch(() => ''))}», ждали «${known}»`)

        // Чистит первая — вторая не зовёт модель на те же запросы
        psql(`INSERT INTO public.ai_knowledge_phrases (source, phrase, page, page_kind, product_id, impressions, clicks, position, refresh_id)
          SELECT 'search_console', :'ph', :'pg', 'product', :'p', 30, 0, 14, max(id) FROM public.ai_knowledge_refreshes;`, { ph: NEW_C, pg: pathOf('a'), p: ids.products.a })
        const was2 = count()
        hold('clean')
        try {
          await tab1.reload({ waitUntil: 'load' })
          check(await waitTrue(() => cleanCalls() === was2.clean + 1, 30000), 'первая вкладка чистит — модель думает')
          await tab2.reload({ waitUntil: 'load' })
          const skippedClean = await stepIs(tab2, 'clean', 'skip')
          check(skippedClean && await stepOf(tab2, 'clean') === 'skip:чистка уже идёт' && cleanCalls() === was2.clean + 1, `вторая вкладка чистку пропускает: «${await stepOf(tab2, 'clean')}», модель на чистку ${cleanCalls() - was2.clean}`)
          check(await tab2.waitForFunction(sel => document.querySelector(sel)?.dataset.mood === 'clean', BOT('cleaner'), { timeout: 12000 }).then(() => true, () => false), 'Чистильщик второй вкладки метёт вместе с первой — по пульсу')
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
            await tab1.reload({ waitUntil: 'load' })
            const skippedMc = await stepIs(tab1, 'pour', 'skip')
            check(skippedMc && await stepOf(tab1, 'pour') === 'skip:налив уже идёт' && gsc.merchant === was3.mc + 2, `после перезагрузки налив не повторяется: «${await stepOf(tab1, 'pour')}», к Merchant ${gsc.merchant - was3.mc}`)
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

    // 5) пишет другая вкладка — у Писателя печатает и здесь: аренда на сервере, пульс раз в 5 с
    psql(`UPDATE public.ai_settings SET value = '{"token": "proba"}', updated_at = now() WHERE key = 'ai_agent_draft_lease';`)
    check(await until(w => document.querySelector(w)?.dataset.mood === 'type', BOT('writer'), 12000), 'аренду держит другая вкладка — Писатель печатает')
    psql(`UPDATE public.ai_settings SET value = '{"token": null}', updated_at = '1970-01-01T00:00:00Z' WHERE key = 'ai_agent_draft_lease';`)
    check(await until(w => document.querySelector(w)?.dataset.mood === 'wait', BOT('writer'), 12000), 'аренду отпустили — снова ждёт вас')

    // 6) сбой сегодня — красная лампа у того, чей шаг сбоил
    psql(`INSERT INTO public.ai_agent_log (task, status, summary) VALUES ('cleanup', 'failed', 'Проба стража: модель не ответила');`)
    check(await until(c => document.querySelector(c)?.dataset.failed === 'true', BOT('cleaner'), 12000), 'сбой чистки сегодня — у Чистильщика красная лампа')
    // Новый робот (22.12.2026): красная лампочка на ухе есть только при сбое — нет сбоя, нет и лампочки
    check(await page.locator(`${BOT('cleaner')} [data-testid=ak-team-failed]`).count() === 1 && await page.locator(`${BOT('cleaner')} [data-testid=ak-bulb]`).count() === 1
      && await page.locator(`${BOT('writer')} [data-testid=ak-bulb]`).count() === 0
      && await attr(BOT('writer'), 'data-failed') === 'false', 'подпись «сбой сегодня», красная лампочка — только у него')
    psql(`DELETE FROM public.ai_agent_log WHERE summary = 'Проба стража: модель не ответила';`)

    // 7) ушли со страницы — пульс редкий (с 8.12.2026 обход живёт во всей админке: раз в минуту, а
    // не раз в 5 с); вернулись — пульс частый и обход заново
    await page.locator(`${BOT('writer')} [data-testid=ak-team-link]`).click()
    await page.waitForURL(`${BASE}/admin/ai-drafts`, { timeout: 20000 })
    await page.waitForTimeout(1000)
    pulses.length = 0
    await page.waitForTimeout(11000)
    check(pulses.length === 0, `на «На одобрение» пульс редкий — за 11 с ни одного: ${pulses.length}`)
    reads.length = 0
    await page.goBack({ waitUntil: 'load' })
    await page.locator('[data-testid=ak-team]').waitFor({ timeout: 20000 })
    const waitFor = async (fn, ms) => {
      for (const t0 = Date.now(); Date.now() - t0 < ms; await page.waitForTimeout(200)) {
        if (fn())
          return true
      }
      return false
    }
    check(await waitFor(() => pulses.length > 0, 8000), `вернулись — пульс снова идёт (${pulses.length})`)
    const reread = await waitFor(() => reads.some(r => r.startsWith('/api/admin/ai-agent/drafts?quiet=1')) && reads.includes('/api/admin/ai-knowledge'), 15000)
    check(reread && await planSettled(), `вернулись — обход заново, со свежими знаниями и черновиками (${reads.join(', ')})`)

    // 8) телефон: роботы столбиком, облако справа; провод — по левому краю
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, storageState: await ctx.storageState() })
    const p2 = await phone.newPage()
    p2.on('pageerror', e => errors.push(`390: ${e.message}`))
    p2.on('console', m => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && !m.text().includes('[nuxt-gtag]') && errors.push(`390: ${m.text()}`))
    // Новый запрос в последнем наливе — у Чистильщика снова работа: видно провод на телефоне
    psql(`INSERT INTO public.ai_knowledge_phrases (source, phrase, page, page_kind, product_id, impressions, clicks, position, refresh_id)
      SELECT 'search_console', :'ph', :'pg', 'product', :'p', 40, 0, 12, max(id) FROM public.ai_knowledge_refreshes;`, { ph: LATE, pg: pathOf('a'), p: ids.products.a })
    await p2.goto(`${BASE}/admin/ai-knowledge`, { waitUntil: 'load' })
    const woke = await p2.waitForFunction(([m, c]) => document.querySelector(m)?.dataset.target === 'cleaner' && document.querySelector(c)?.dataset.mood === 'clean', [MAIN, BOT('cleaner')], { timeout: 30000 }).then(() => true, () => false)
    const wirePhone = await p2.locator('[data-testid=ak-team-wire]').first().getAttribute('d').catch(() => null)
    check(woke && /^M \d+ \d+ H 6 V \d+ H \d+ V \d+$/.test(wirePhone ?? ''), `телефон: Главный будит Чистильщика, провод — по левому краю: ${wirePhone}`)
    const hitsPhone = await crossings(p2)
    check(hitsPhone?.length === 0, `телефон: провод ничего не перечёркивает: ${hitsPhone?.join(', ')}`)
    const layout = await p2.evaluate(() => {
      const li = [...document.querySelectorAll('[data-testid=ak-team-robot]')]
      return {
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        side: li.every((r) => {
          const bot = r.querySelector('svg.ak-robot').getBoundingClientRect()
          const cloud = r.querySelector('[data-testid=ak-team-cloud]').getBoundingClientRect()
          return bot.right <= cloud.left + 1 && cloud.right <= window.innerWidth
        }),
        column: li.every((r, i) => i === 0 || r.getBoundingClientRect().top >= li[i - 1].getBoundingClientRect().bottom),
        mainAbove: document.querySelector('[data-testid=ak-team-main]').getBoundingClientRect().bottom <= li[0].getBoundingClientRect().top,
      }
    })
    check(layout.overflow <= 0 && layout.side && layout.column && layout.mainAbove, `телефон: без горизонтальной прокрутки (${layout.overflow}), Главный сверху, роботы столбиком, облако справа от робота: ${JSON.stringify(layout)}`)
    if (SHOTS)
      await p2.locator('[data-testid=ak-team]').screenshot({ path: `${SHOTS}/ak-team-390.png` })
    const phoneDone = await p2.waitForFunction(() => document.querySelector('[data-testid=ak-team-step][data-step=clean]')?.dataset.status === 'done', null, { timeout: 30000 }).then(() => true, () => false)
    check(phoneDone && psql(`SELECT verdict FROM public.ai_knowledge_checks WHERE phrase = :'p';`, { p: LATE }) === 'ok', 'новый запрос проверен — годный')
    await phone.close()

    // 8б) ноутбук поуже (1100, lg): Главный слева, команда столбиком справа — две колонки сжимали облака
    // и ломали провод; провод — из-под ног Главного, по зазору между колонками, в бок тому, кого будят
    const narrow = await browser.newContext({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 1, storageState: await ctx.storageState() })
    const p4 = await narrow.newPage()
    p4.on('pageerror', e => errors.push(`1100: ${e.message}`))
    p4.on('console', m => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && !m.text().includes('[nuxt-gtag]') && errors.push(`1100: ${m.text()}`))
    psql(`INSERT INTO public.ai_knowledge_phrases (source, phrase, page, page_kind, product_id, impressions, clicks, position, refresh_id)
      SELECT 'search_console', :'ph', :'pg', 'product', :'p', 40, 0, 12, max(id) FROM public.ai_knowledge_refreshes;`, { ph: LATE_LG, pg: pathOf('b'), p: ids.products.b })
    await p4.goto(`${BASE}/admin/ai-knowledge`, { waitUntil: 'load' })
    const wokeLg = await p4.waitForFunction(([m, c]) => document.querySelector(m)?.dataset.target === 'cleaner' && document.querySelector(c)?.dataset.mood === 'clean', [MAIN, BOT('cleaner')], { timeout: 30000 }).then(() => true, () => false)
    const wireLg = await p4.locator('[data-testid=ak-team-wire]').first().getAttribute('d').catch(() => null)
    check(wokeLg && /^M \d+ \d+ V \d+ H \d+ V \d+ H \d+$/.test(wireLg ?? ''), `1100: Главный будит Чистильщика, провод — из-под ног, по зазору между колонками, в бок роботу: ${wireLg}`)
    const hitsLg = await crossings(p4)
    check(hitsLg?.length === 0, `1100: провод ничего не перечёркивает: ${hitsLg?.join(', ')}`)
    const lg = await p4.evaluate(() => {
      const li = [...document.querySelectorAll('[data-testid=ak-team-robot]')]
      const path = document.querySelector('[data-testid=ak-team-wire]')
      const box = path?.ownerSVGElement.getBoundingClientRect()
      // Конец пути — проходом по командам: у «… V y H x» два последних числа — это y и x, а не x и y
      const tokens = path?.getAttribute('d').match(/[MHV]|-?\d+(?:\.\d+)?/g) ?? []
      let x = 0
      let y = 0
      for (let i = 0; i < tokens.length;) {
        const cmd = tokens[i++]
        if (cmd === 'M') {
          x = Number(tokens[i++])
          y = Number(tokens[i++])
        }
        else if (cmd === 'H') {
          x = Number(tokens[i++])
        }
        else if (cmd === 'V') {
          y = Number(tokens[i++])
        }
      }
      const bot = li[0].querySelector('svg.ak-robot').getBoundingClientRect()
      const end = box ? { x: box.left + x, y: box.top + y } : null
      return {
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        side: li.every(r => r.querySelector('svg.ak-robot').getBoundingClientRect().right <= r.querySelector('[data-testid=ak-team-cloud]').getBoundingClientRect().left + 1),
        column: li.every((r, i) => i === 0 || r.getBoundingClientRect().top >= li[i - 1].getBoundingClientRect().bottom),
        mainLeft: document.querySelector('[data-testid=ak-team-main]').getBoundingClientRect().right <= li[0].getBoundingClientRect().left,
        end: !!end && end.x >= bot.left && end.x <= bot.left + bot.width / 2 && end.y >= bot.top + bot.height * 0.3 && end.y <= bot.top + bot.height * 0.8,
        // конец провода относительно робота Чистильщика и размер робота
        endAt: end && [Math.round(end.x - bot.left), Math.round(end.y - bot.top), Math.round(bot.width), Math.round(bot.height)].join(','),
      }
    })
    check(lg.overflow <= 0 && lg.side && lg.column && lg.mainLeft && lg.end, `1100: без горизонтальной прокрутки (${lg.overflow}), Главный слева, роботы столбиком, облако справа от робота, провод — в бок Чистильщику: ${JSON.stringify(lg)}`)
    if (SHOTS)
      await p4.locator('[data-testid=ak-team]').screenshot({ path: `${SHOTS}/ak-team-1100.png` })
    const lgDone = await p4.waitForFunction(() => document.querySelector('[data-testid=ak-team-step][data-step=clean]')?.dataset.status === 'done', null, { timeout: 30000 }).then(() => true, () => false)
    check(lgDone && psql(`SELECT verdict FROM public.ai_knowledge_checks WHERE phrase = :'p';`, { p: LATE_LG }) === 'ok', '1100: новый запрос проверен — годный')
    await narrow.close()

    // 8в) планшет и узкое окно (800, md: 768–1023, 8.12.2026): Главный сверху, роботы столбиком,
    // облако справа; провод — по левому краю, как на телефоне. До этого раскладка проверялась только расчётом
    const tablet = await browser.newContext({ viewport: { width: 800, height: 1024 }, deviceScaleFactor: 2, hasTouch: true, storageState: await ctx.storageState() })
    const p5 = await tablet.newPage()
    p5.on('pageerror', e => errors.push(`800: ${e.message}`))
    p5.on('console', m => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && !m.text().includes('[nuxt-gtag]') && errors.push(`800: ${m.text()}`))
    psql(`INSERT INTO public.ai_knowledge_phrases (source, phrase, page, page_kind, product_id, impressions, clicks, position, refresh_id)
      SELECT 'search_console', :'ph', :'pg', 'product', :'p', 40, 0, 12, max(id) FROM public.ai_knowledge_refreshes;`, { ph: LATE_MD, pg: pathOf('a'), p: ids.products.a })
    await p5.goto(`${BASE}/admin/ai-knowledge`, { waitUntil: 'load' })
    const wokeMd = await p5.waitForFunction(([m, c]) => document.querySelector(m)?.dataset.target === 'cleaner' && document.querySelector(c)?.dataset.mood === 'clean', [MAIN, BOT('cleaner')], { timeout: 30000 }).then(() => true, () => false)
    const wireMd = await p5.locator('[data-testid=ak-team-wire]').first().getAttribute('d').catch(() => null)
    check(wokeMd && /^M \d+ \d+ H 6 V \d+ H \d+ V \d+$/.test(wireMd ?? ''), `800: Главный будит Чистильщика, провод — по левому краю: ${wireMd}`)
    const hitsMd = await crossings(p5)
    check(hitsMd?.length === 0, `800: провод ничего не перечёркивает: ${hitsMd?.join(', ')}`)
    const md = await p5.evaluate(() => {
      const li = [...document.querySelectorAll('[data-testid=ak-team-robot]')]
      const main = document.querySelector('[data-testid=ak-team-main]').getBoundingClientRect()
      return {
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        side: li.every((r) => {
          const bot = r.querySelector('svg.ak-robot').getBoundingClientRect()
          const cloud = r.querySelector('[data-testid=ak-team-cloud]').getBoundingClientRect()
          return bot.right <= cloud.left + 1 && cloud.right <= window.innerWidth
        }),
        column: li.every((r, i) => i === 0 || r.getBoundingClientRect().top >= li[i - 1].getBoundingClientRect().bottom),
        mainAbove: main.bottom <= li[0].getBoundingClientRect().top,
        // Облака роботов — не уже облака на телефоне: место у столбика есть
        cloudMin: Math.round(Math.min(...li.map(r => r.querySelector('[data-testid=ak-team-cloud]').getBoundingClientRect().width))),
      }
    })
    check(md.overflow <= 0 && md.side && md.column && md.mainAbove && md.cloudMin >= 250, `800: без горизонтальной прокрутки (${md.overflow}), Главный сверху, роботы столбиком, облако справа от робота: ${JSON.stringify(md)}`)
    if (SHOTS)
      await p5.locator('[data-testid=ak-team]').screenshot({ path: `${SHOTS}/ak-team-800.png` })
    const mdDone = await p5.waitForFunction(() => document.querySelector('[data-testid=ak-team-step][data-step=clean]')?.dataset.status === 'done', null, { timeout: 30000 }).then(() => true, () => false)
    check(mdDone && psql(`SELECT verdict FROM public.ai_knowledge_checks WHERE phrase = :'p';`, { p: LATE_MD }) === 'ok', '800: новый запрос проверен — годный')
    await tablet.close()

    // 9) «уменьшить движение» — роботы стоят, искры нет
    const still = await browser.newContext({ viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce', storageState: await ctx.storageState() })
    const p3 = await still.newPage()
    await p3.goto(`${BASE}/admin/ai-knowledge`, { waitUntil: 'load' })
    await p3.locator('[data-testid=ak-team] svg.ak-robot').first().waitFor({ timeout: 30000 })
    const moving = () => [...document.querySelectorAll('[data-testid=ak-team] *')].map(e => getComputedStyle(e).animationName).filter(n => n !== 'none')
    const animOn = await page.evaluate(moving)
    const anim = await p3.evaluate(moving)
    check(animOn.length > 0 && anim.length === 0 && await p3.locator('[data-testid=ak-team-spark]').count() === 0, `при «уменьшить движение» анимаций нет (${anim.slice(0, 5).join(', ')}); обычно — есть (${animOn.length})`)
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
