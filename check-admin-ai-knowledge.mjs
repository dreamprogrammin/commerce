/**
 * Страж «Прокачать ИИ» (3.12.2026) — хранилище знаний для текстов ИИ.
 * Владелец: «отдельный раздел — прокачать ИИ, где можно вгрузить ему данные
 * и там же видеть, чему научился ИИ, чтобы он писал то, что хотят найти
 * клиенты». Google — подставной (127.0.0.1:8792), как у стража «Сайт в
 * Google»: ключ сервисного аккаунта страж создаёт сам. Раздел, подраздел,
 * бренд и товар — пробные, со своими слагами: ожидания не зависят от данных
 * локальной базы. «Без миграции» — таблицы и функция хранилища на время
 * прячутся переименованием и возвращаются в finally.
 *
 * Тексты для сайта с запросами сайта и правилами — в check-admin-supplier-offers.mjs.
 *
 * «Библиотека» (23.12.2026) — вместо канистр, склада и «Команды агентов»: здесь трубы,
 * таблички, дорога и панели полок сверяются с базой, кнопки на полках жмутся на
 * настоящем сервере. Сам обход, роботы и узкие экраны — в check-admin-ai-team.mjs.
 *
 * Агент, шаг 1 (4.12.2026) — чистка запросов после обновления: правила без ИИ
 * и подставная модель Anthropic (127.0.0.1:8788, сервер — с
 * AI_STUB_URL=http://127.0.0.1:8788). Ключ ИИ страж кладёт в Vault сам.
 *
 *   sg docker -c "SHOTS=<папка> node check-admin-ai-knowledge.mjs --base=http://localhost:3142"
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
  throw new Error('Только локальный стенд: страж заводит пользователей, ключ в Vault и пробный каталог')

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

/* Без миграции 20261203120000 — как превью на боевой базе до APPLY: таблицы и
   функция хранилища прячутся переименованием; возврат — по суффиксу */
function hideKnowledge() {
  psql(`DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname IN ('ai_knowledge_refreshes', 'ai_knowledge_phrases', 'ai_knowledge_rules') LOOP
    EXECUTE format('ALTER TABLE public.%I RENAME TO %I', r.relname, r.relname || '__ak_hidden');
  END LOOP;
  FOR r IN SELECT p.oid::regprocedure AS f, p.proname AS name FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'ai_knowledge_save_search_console' LOOP
    EXECUTE format('ALTER FUNCTION %s RENAME TO %I', r.f, r.name || '__ak_hidden');
  END LOOP; END $$;
NOTIFY pgrst, 'reload schema';`)
}
function restoreKnowledge() {
  psql(`DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname LIKE 'ai\\_knowledge\\_%\\_\\_ak\\_hidden' LOOP
    EXECUTE format('ALTER TABLE public.%I RENAME TO %I', r.relname, regexp_replace(r.relname, '__ak_hidden$', ''));
  END LOOP;
  FOR r IN SELECT p.oid::regprocedure AS f, p.proname AS name FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'ai_knowledge_save_search_console__ak_hidden' LOOP
    EXECUTE format('ALTER FUNCTION %s RENAME TO %I', r.f, regexp_replace(r.name, '__ak_hidden$', ''));
  END LOOP; END $$;
NOTIFY pgrst, 'reload schema';`)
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
const bodies = []
async function api(path, token, body, method = body ? 'POST' : 'GET') {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  bodies.push(text)
  let json = null
  try {
    json = JSON.parse(text)
  }
  catch {}
  return { status: res.status, json, text }
}
/* PostgREST перечитывает схему не сразу */
async function waitState(token, state) {
  for (let i = 0; i < 40; i++) {
    if ((await api('/api/admin/ai-knowledge', token)).json?.state === state)
      return true
    await new Promise(r => setTimeout(r, 250))
  }
  return false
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

// ---------- подставной Google ----------

function serviceKey(email) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' })
  return { email, publicKey, file: JSON.stringify({ type: 'service_account', project_id: 'proba-123456', private_key_id: 'x', private_key: pem, client_email: email, token_uri: 'https://oauth2.googleapis.com/token' }, null, 2) }
}
const GOOD = serviceKey('uhti-ak@proba-123456.iam.gserviceaccount.com')
const SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly'
const MC_SCOPE = 'https://www.googleapis.com/auth/content'
const MC_ACCOUNT = '5757081769'
const SITE = 'sc-domain:uhti.kz'
const PAGE_ROWS = 25_000

const stamp = Date.now()
const ROOT = `probe-ak-${stamp}`
const CHILD = `probe-ak-child-${stamp}`
const BRAND = `probe-ak-brand-${stamp}`
const PRODUCT = `probe-ak-tovar-${stamp}`
const ROOT_NAME = 'Проба знаний ИИ'
const CHILD_NAME = 'Толокары (проба знаний)'
const BRAND_NAME = `Проба бренд ${stamp}`
const PRODUCT_NAME = 'Толокар проба знаний ИИ'
// 6.12.2026: на бою агент прятал свои товары — код модели правилом «набор букв», «кейкап антистресс» моделью («не игрушка»)
const KEYCAP = `probe-ak-keycap-${stamp}`
const KEYCAP_NAME = 'Антистресс-брелок Кейкап HZJJ-9 проба'
const OWN_CODE = 'hzjj'
const OWN_AI = 'кейкап антистресс'
const GIFT = 'подарок мальчику 5 лет'

const u = p => `https://uhti.kz${p}`
const q = (phrase, page, impressions, clicks, position) => ({ keys: [phrase, page], impressions, clicks, ctr: 0, position })
const ROWS_1 = [
  q('Толокар', u(`/catalog/${ROOT}/${CHILD}`), 300, 4, 7),
  q('толокар', `http://www.uhti.kz/catalog/${ROOT}/${CHILD}/?utm_source=x`, 23, 0, 11),
  q('толкалки', u(`/catalog/${ROOT}/${CHILD}`), 141, 1, 9.2),
  q('толокар машинка', u(`/catalog/products/${PRODUCT}`), 47, 0, 12),
  q('толокар', u(`/catalog/products/${PRODUCT}`), 17, 0, 14),
  q('конструктор проба', u(`/brand/${BRAND}`), 125, 2, 16),
  q('проба линейка', u(`/brand/${BRAND}/line-x`), 40, 0, 8),
  q('проба для мальчиков', u(`/catalog/${ROOT}/${CHILD}/brand/${BRAND}`), 76, 0, 11.9),
  q('игрушки алматы', u('/'), 348, 4, 16.3),
  q('игрушки оптом', u(`/catalog/${ROOT}`), 30, 0, 40),
  q('чужой сайт', 'https://example.com/catalog/x', 5000, 50, 5),
  q('я'.repeat(201), u('/'), 5, 0, 3),
]
// Второе обновление: «толкалки» пропали, «толокар детский» — новый, у «толокар» больше показов
const ROWS_2 = [
  q('толокар', u(`/catalog/${ROOT}/${CHILD}`), 400, 6, 6),
  q('толокар детский', u(`/catalog/${ROOT}/${CHILD}`), 55, 0, 18),
  ...ROWS_1.filter(r => !['толкалки', 'Толокар', 'толокар'].includes(r.keys[0]) || r.keys[1].includes('/products/')),
]
const BIG = 25_001
// Агент (4.12.2026): мусор — правилами («на каспи найди», «njkjrfh», «да») и моделью («que marca es»)
const JUNK_AUTO = ['на каспи найди', 'njkjrfh', 'да']
const JUNK_AI = 'que marca es'
const ROWS_3 = [
  ...ROWS_2,
  ...JUNK_AUTO.map(p => q(p, u(`/catalog/${ROOT}`), 20, 0, 30)),
  q(JUNK_AI, u(`/catalog/products/${PRODUCT}`), 25, 0, 9),
  q('толокар 76287', u(`/catalog/products/${PRODUCT}`), 15, 0, 9),
  q(OWN_CODE, u(`/catalog/products/${KEYCAP}`), 12, 0, 10),
  q(OWN_AI, u(`/catalog/products/${KEYCAP}`), 9, 0, 14),
  q(GIFT, u('/'), 60, 1, 12),
]

// ---------- подставная модель ИИ ----------
const AI_KEY = `sk-ant-proba-${Date.now()}`
const aiLog = { calls: [], drafts: [] }
const aiStub = http.createServer(async (req, res) => {
  const send = (code, body) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  const raw = await readBody(req)
  if (req.headers['x-api-key'] !== AI_KEY)
    return send(401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } })
  const { pathname } = new URL(req.url, 'http://x')
  if (req.method === 'GET' && pathname.startsWith('/v1/models/'))
    return send(200, { type: 'model', id: pathname.slice(11), display_name: 'Claude', created_at: '2026-01-01T00:00:00Z', capabilities: { effort: { low: { supported: true } } } })
  if (req.method !== 'POST' || pathname !== '/v1/messages')
    return send(404, { type: 'error', error: { type: 'not_found_error', message: req.url } })
  const body = JSON.parse(raw || '{}')
  const text = typeof body.messages?.[0]?.content === 'string' ? body.messages[0].content : ''
  // Команда агентов (7.12.2026): с ключом ИИ страница будит и Писателя. Его черновики — отдельно от
  // чистки и без токенов: счёт вызовов модели и расход агента ниже — только про чистку
  if (!text.startsWith('Запросы:')) {
    const system = Array.isArray(body.system) ? body.system.map(b => b.text).join('\n') : String(body.system ?? '')
    aiLog.drafts.push(text.slice(0, 80))
    const reply = system.includes('ЗАДАНИЕ: тексты для карточки товара')
      ? { description: '<p>Черновик Писателя</p>', seo_description: 'Толокар для детей от года — купить в Ухтышке с доставкой по Алматы и Казахстану, самовывоз бесплатно' }
      : { seo_title: 'Толокары для детей в Алматы | Ухтышка', seo_text: '<p>Черновик Писателя для раздела</p>' }
    return send(200, { id: `msg_d${aiLog.drafts.length}`, type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: JSON.stringify(reply) }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 0, output_tokens: 0 } })
  }
  // «0. запрос → страница» — страница, куда привёл запрос (6.12)
  const lines = text.split('\n').slice(1).map(l => l.replace(/^\d+\. /, '').split(' → '))
  const list = lines.map(([p]) => p)
  aiLog.calls.push({ model: body.model, system: String(body.system ?? '').slice(0, 40), format: body.output_config?.format?.type, list, pages: lines.map(([, t]) => t ?? '') })
  // Прячет, как модель на бою: чужой язык — верно, кейкап «не игрушка» — зря (его модели слать не должны)
  const FLAGS = { [JUNK_AI]: 'вопрос на испанском', [OWN_AI]: 'кейкап для клавиатуры, не игрушка' }
  const flags = list.flatMap((p, i) => FLAGS[p] ? [{ i, verdict: 'offtopic', reason: FLAGS[p] }] : [])
  send(200, { id: `msg_${aiLog.calls.length}`, type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: JSON.stringify({ flags }) }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1_000_000, output_tokens: 100_000 } })
})

const ids = {}
let mcInstalled = false
const stubState = { access: true, rows: ROWS_1, failQueries: false, mcAccess: true }
const stubLog = { queries: [], merchant: [] }

function readBody(req) {
  return new Promise((resolve) => {
    let b = ''
    req.on('data', c => b += c)
    req.on('end', () => resolve(b))
  })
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
    if (!valid || ![SCOPE, MC_SCOPE].includes(claims.scope))
      return send(400, { error: 'invalid_grant', error_description: 'Invalid JWT Signature.' })
    return send(200, { access_token: `tok-${claims.iss}`, expires_in: 3600, token_type: 'Bearer' })
  }
  if (req.headers.authorization !== `Bearer tok-${GOOD.email}`)
    return send(401, { error: { code: 401, message: 'Request had invalid authentication credentials.', status: 'UNAUTHENTICATED' } })
  // Merchant API (7.12.2026): отчёты MerchantQL — показы «Покупок» и статусы товаров
  if (url.pathname === `/merchantapi/reports/v1/accounts/${MC_ACCOUNT}/reports:search` && req.method === 'POST') {
    const body = JSON.parse(raw || '{}')
    stubLog.merchant.push(body.query)
    // Налив не мгновенный — робот успевает «пить»
    await new Promise(r => setTimeout(r, 700))
    if (!stubState.mcAccess)
      return send(403, { error: { code: 403, message: 'The caller does not have access to the accounts: [5757081769]', status: 'PERMISSION_DENIED' } })
    if (/FROM product_performance_view WHERE date BETWEEN '\d{4}-\d\d-\d\d' AND '\d{4}-\d\d-\d\d'$/.test(body.query)) {
      return send(200, { results: [
        { productPerformanceView: { offerId: ids.product, impressions: '300', clicks: '1' } },
        { productPerformanceView: { offerId: ids.product, impressions: '100', clicks: '0' } },
        { productPerformanceView: { offerId: ids.keycap, impressions: '50', clicks: '2' } },
        { productPerformanceView: { offerId: 'sku-chuzhoy', impressions: '999', clicks: '9' } },
      ] })
    }
    if (body.query?.endsWith('FROM product_view')) {
      return send(200, { results: [
        { productView: { id: `online~ru~KZ~${ids.product}`, offerId: ids.product, aggregatedReportingContextStatus: 'ELIGIBLE' } },
        { productView: { id: `online~ru~KZ~${ids.keycap}`, offerId: ids.keycap, aggregatedReportingContextStatus: 'NOT_ELIGIBLE_OR_DISAPPROVED' } },
      ] })
    }
    return send(400, { error: { code: 400, message: `unexpected query: ${body.query}` } })
  }
  if (url.pathname === '/webmasters/v3/sites' && req.method === 'GET')
    return send(200, { siteEntry: stubState.access ? [{ siteUrl: SITE, permissionLevel: 'siteRestrictedUser' }] : [] })
  if (url.pathname === `/webmasters/v3/sites/${encodeURIComponent(SITE)}/searchAnalytics/query` && req.method === 'POST') {
    const body = JSON.parse(raw || '{}')
    stubLog.queries.push(body)
    if (stubState.failQueries)
      return send(500, { error: { code: 500, message: 'Backend Error', status: 'INTERNAL' } })
    if (body.dimensions?.join() !== 'query,page')
      return send(400, { error: { code: 400, message: 'unexpected dimensions' } })
    const all = stubState.rows === 'big'
      ? Array.from({ length: BIG }, (_, i) => q(`проба запрос ${i}`, u(`/catalog/products/${PRODUCT}`), 1 + (i % 7), 0, 20))
      : stubState.rows
    const from = body.startRow ?? 0
    return send(200, { rows: all.slice(from, from + Math.min(body.rowLimit ?? 1000, PAGE_ROWS)), responseAggregationType: 'byPage' })
  }
  send(404, { error: { code: 404, message: 'not found' } })
})

// ---------- ожидания ----------

const sp = t => (t ?? '').replace(/\s+/g, ' ').trim()
const ru = n => n.toLocaleString('ru-RU')
function plural(n, one, few, many) {
  const a = Math.abs(n) % 100
  const l = a % 10
  return a > 10 && a < 20 ? many : l > 1 && l < 5 ? few : l === 1 ? one : many
}
const shows = n => `${ru(n)} ${plural(n, 'показ', 'показа', 'показов')}`
const phrases = n => `${ru(n)} ${plural(n, 'запрос', 'запроса', 'запросов')}`
function day(d, n) {
  const x = new Date(`${d}T00:00:00Z`)
  x.setUTCDate(x.getUTCDate() + n)
  return x.toISOString().slice(0, 10)
}
const TAIL = ' — запросы из Google Search Console, в скобках показов за 3 месяца'

const emails = { admin: `ak-admin-${stamp}@probe.local`, buyer: `ak-buyer-${stamp}@probe.local` }
const users = []
const errors = []
const failedResponses = []
// Тело и время отказа — рядом, по записи «код путь»: по ней сценарии убирают свои ожидаемые отказы
const failedDetails = new Map()
const apiBodies = []
let started = false

async function main() {
  await new Promise(r => stub.listen(8792, '127.0.0.1', r))
  await new Promise(r => aiStub.listen(8788, '127.0.0.1', r))
  restoreKnowledge() // прошлый прогон, убитый посередине, мог оставить их спрятанными
  if (psql(`SELECT to_regclass('public.ai_knowledge_phrases') IS NOT NULL AND to_regprocedure('public.ai_knowledge_save_search_console(date, date, jsonb, uuid)') IS NOT NULL;`) !== 't')
    throw new Error('На локальной базе нет миграции 20261203120000_ai_knowledge')
  if (psql(`SELECT (SELECT count(*) FROM public.ai_knowledge_refreshes) + (SELECT count(*) FROM public.ai_knowledge_phrases) + (SELECT count(*) FROM public.ai_knowledge_rules);`) !== '0')
    throw new Error('На локальной базе уже есть знания ИИ — страж их не трогает')
  if (psql(`SELECT count(*) FROM vault.secrets WHERE name = 'search_console_key';`) !== '0')
    throw new Error('На локальной базе уже есть ключ Search Console — страж его не трогает')
  if (psql(`SELECT to_regclass('public.ai_agent_log') IS NOT NULL;`) !== 't')
    throw new Error('На локальной базе нет миграции 20261204120000_ai_knowledge_cleanup')
  if (psql(`SELECT (SELECT count(*) FROM public.ai_knowledge_checks) + (SELECT count(*) FROM public.ai_agent_log) + (SELECT count(*) FROM vault.secrets WHERE name LIKE 'ai\\_key\\_%') + (SELECT count(*) FROM public.ai_settings WHERE key IN ('ai_budget', 'supplier_vision_model')) + (SELECT count(*) FROM public.ai_usage_daily);`) !== '0')
    throw new Error('На локальной базе уже есть журнал агента, ключ ИИ или его настройки — страж их не трогает')
  // С ключом ИИ «Прокачать ИИ» будит команду: Счётчик пересчитывает спрос, Писатель пишет черновики
  if (psql(`SELECT (SELECT count(*) FROM public.ai_agent_drafts) + (SELECT count(*) FROM public.product_search_volume);`) !== '0')
    throw new Error('На локальной базе уже есть черновики агента или спрос товаров — страж их не трогает')
  started = true
  mcInstalled = psql(`SELECT to_regclass('public.ai_merchant_refreshes') IS NOT NULL;`) === 't'
  if (mcInstalled)
    psql(`DELETE FROM public.ai_merchant_refreshes WHERE true;`)

  ids.root = psql(`INSERT INTO public.categories (name, slug, href) VALUES (:'n', :'s', :'h') RETURNING id;`, { n: ROOT_NAME, s: ROOT, h: `/catalog/${ROOT}` }).split('\n')[0]
  ids.child = psql(`INSERT INTO public.categories (name, slug, href, parent_id) VALUES (:'n', :'s', :'h', :'p') RETURNING id;`, { n: CHILD_NAME, s: CHILD, h: `/catalog/${ROOT}/${CHILD}`, p: ids.root }).split('\n')[0]
  ids.brand = psql(`INSERT INTO public.brands (name, slug) VALUES (:'n', :'s') RETURNING id;`, { n: BRAND_NAME, s: BRAND }).split('\n')[0]
  ids.product = psql(`INSERT INTO public.products (name, slug, price, category_id, brand_id, is_active, stock_quantity) VALUES (:'n', :'s', 15990, :'c', :'b', true, 3) RETURNING id;`, { n: PRODUCT_NAME, s: PRODUCT, c: ids.child, b: ids.brand }).split('\n')[0]
  ids.keycap = psql(`INSERT INTO public.products (name, slug, price, category_id, is_active, stock_quantity) VALUES (:'n', :'s', 2990, :'c', true, 5) RETURNING id;`, { n: KEYCAP_NAME, s: KEYCAP, c: ids.child }).split('\n')[0]

  const adminId = await createUser(emails.admin)
  const buyerId = await createUser(emails.buyer)
  users.push(adminId, buyerId)
  makeAdmin(adminId)
  const adminToken = await tokenFor(emails.admin)
  const buyerToken = await tokenFor(emails.buyer)

  // 1) доступ
  const denied = [
    await api('/api/admin/ai-knowledge', buyerToken),
    await api('/api/admin/ai-knowledge/refresh', buyerToken, {}),
    await api('/api/admin/ai-knowledge/rules', buyerToken, { kind: 'rule', text: 'Пиши проще' }),
    await api(`/api/admin/ai-knowledge/scope?scope=category&id=${ids.root}`, buyerToken),
    await api('/api/admin/ai-knowledge/prompt?kind=category', buyerToken),
    await api('/api/admin/ai-knowledge/rules/1', buyerToken, undefined, 'DELETE'),
  ]
  check(denied.every(r => r.status === 403), `покупателю — 403: ${denied.map(r => r.status).join(', ')}`)
  check((await api('/api/admin/ai-knowledge', null)).status === 401, 'без входа — 401')

  // 2) проверка ввода — до похода куда-либо
  const bad = [
    await api('/api/admin/ai-knowledge/rules', adminToken, { kind: 'x', text: 'Пиши проще' }),
    await api('/api/admin/ai-knowledge/rules', adminToken, { kind: 'rule', text: 'да' }),
    await api('/api/admin/ai-knowledge/rules', adminToken, { kind: 'rule', text: 'я'.repeat(301) }),
    await api('/api/admin/ai-knowledge/rules', adminToken, { kind: 'stop', text: '   ' }),
    await api('/api/admin/ai-knowledge/scope?scope=category&id=не-uuid', adminToken),
    await api(`/api/admin/ai-knowledge/scope?scope=page&id=${ids.root}`, adminToken),
    await api('/api/admin/ai-knowledge/prompt?kind=page', adminToken),
    await api('/api/admin/ai-knowledge/rules/abc', adminToken, { text: 'Пиши проще' }, 'PUT'),
  ]
  check(bad.every(r => r.status === 400), `негодный ввод — 400: ${bad.map(r => `${r.status} «${r.json?.message}»`).join(', ')}`)
  check(bad[1].json?.message === 'Напишите правило — хотя бы несколько слов' && bad[2].json?.message === 'Правило длиннее 300 знаков — разбейте на несколько', `тексты отказов: «${bad[1].json?.message}», «${bad[2].json?.message}»`)

  const browser = await chromium.launch()
  try {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1, permissions: ['clipboard-read', 'clipboard-write'] })
    await ctx.addInitScript(() => localStorage.setItem('tg_modal_dismissed_at', String(Date.now())))
    // Перехват выключает кеш браузера (8.12.2026). /api/categories отдаётся со
    // stale-while-revalidate: устаревший ответ Chromium берёт из кеша и
    // перепроверяет фоном, а фоновый запрос в headless не завершается —
    // networkidle не наступал 30 с (на WSL 4 прогона из 20, проба
    // воспроизводит всегда). Покупателю это не мешает: тишины сети он не ждёт.
    await ctx.route('**/api/categories', r => r.continue())
    ctx.on('page', (page) => {
      page.on('pageerror', e => page.url().startsWith(BASE) && errors.push(e.message))
      page.on('console', m => m.type() === 'error' && page.url().startsWith(BASE) && !m.text().startsWith('Failed to load resource') && !m.text().includes('[nuxt-gtag]') && errors.push(`${new URL(page.url()).pathname}: ${m.text()}`))
      page.on('response', async (r) => {
        if (!r.url().startsWith(`${BASE}/api/`))
          return
        const body = await r.text().catch(() => '')
        if (r.status() >= 400) {
          const key = `${r.status()} ${r.url().replace(BASE, '').replace(/\?.*$/, '')}`
          failedResponses.push(key)
          // 500 бывают не каждый прогон — по одному коду причину не найти (12.12.2026)
          failedDetails.set(key, `в ${new Date().toISOString().slice(11, 19)}: ${sp(body).slice(0, 300)}`)
        }
        apiBodies.push(body)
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
    const toast = title => page.locator('[data-sonner-toast] [data-title]').filter({ hasText: new RegExp(`^${title}$`) })
    const textOf = async loc => sp(await loc.textContent())
    // Обход в «Библиотеке» закончен: все пять строк доски отмечены, никто не работает
    const teamSettled = () => page.waitForFunction(() => {
      const s = [...document.querySelectorAll('[data-testid=library-plan] li[data-step]')]
      return s.length === 5 && s.every(e => ['done', 'skip', 'fail'].includes(e.dataset.status))
        && ['waiting', 'done', 'failed'].includes(document.querySelector('[data-testid=library-board]')?.dataset.mode)
        && !document.querySelector('[data-testid=library-robot][data-mood=work]')
    }, null, { timeout: 60000 }).then(() => true, () => false)
    const lib = name => page.locator(`[data-testid=library-${name}]`)
    const says = async () => `«${await textOf(lib('pill'))}», «${await textOf(lib('line'))}»`
    const plan = () => lib('plan').locator('li[data-step]').evaluateAll(els => els.map(e => `${e.dataset.step}:${e.dataset.status}`).join(' '))
    const tube = id => page.locator(`[data-testid=library-tube][data-tube=${id}]`)
    /** Горит ли лампа свежести у трубы: 1 — только что налили, 0 — почты не было */
    const lamp = id => tube(id).locator('.lb-lamp').evaluate(e => Number(e.style.getPropertyValue('--lit')))
    /** Число на табличке полки */
    const plate = async id => textOf(page.locator(`[data-testid=library-plate][data-shelf=${id}] b`))
    const road = () => lib('road').locator('small').evaluateAll(els => els.map(e => e.textContent.replace(/\s+/g, ' ').trim()))
    /** Карточка трубы или робота: открыть, прочитать, закрыть */
    const cardOf = async (target) => {
      await target.click()
      await lib('card').waitFor({ timeout: 5000 })
      return {
        text: await textOf(lib('card')),
        came: await lib('card').locator('.lb-came').count() ? await textOf(lib('card').locator('.lb-came')) : '',
        deeds: await lib('card').locator('li').evaluateAll(els => els.map(e => e.textContent.replace(/\s+/g, ' ').trim())),
        pour: await lib('pour').count() ? await lib('pour').isEnabled() : null,
      }
    }
    const shut = async () => {
      await page.keyboard.press('Escape')
      await lib('card').waitFor({ state: 'detached', timeout: 5000 })
    }
    // Уведомления sonner (правый нижний угол) на ~4 с закрывают кнопки колонки правил — ждать, пока уйдут
    // Под курсором sonner ставит таймер на паузу — мышь увести
    const toastsGone = async () => {
      await page.mouse.move(5, 5)
      await page.waitForFunction(() => !document.querySelector('[data-sonner-toast]'), null, { timeout: 20000 })
    }

    // 3) миграции ещё нет — так превью на боевой базе до APPLY
    hideKnowledge()
    try {
      if (psql(`SELECT to_regclass('public.ai_knowledge_rules') IS NULL AND to_regprocedure('public.ai_knowledge_save_search_console(date, date, jsonb, uuid)') IS NULL;`) !== 't')
        throw new Error('хранилище не спряталось — API не зову')
      check(await waitState(adminToken, 'not-installed'), 'без миграции — not-installed')
      const early = [
        await api('/api/admin/ai-knowledge/rules', adminToken, { kind: 'rule', text: 'Пиши проще' }),
        await api('/api/admin/ai-knowledge/rules/1', adminToken, { text: 'Пиши проще' }, 'PUT'),
        await api('/api/admin/ai-knowledge/rules/1', adminToken, undefined, 'DELETE'),
      ]
      check(early.every(r => r.status === 409 && (r.json?.message ?? '').startsWith('Сначала миграция 20261203120000')), `правила без миграции — 409: ${early.map(r => `${r.status} «${r.json?.message}»`).join(', ')}`)
      const promptEarly = await api(`/api/admin/ai-knowledge/prompt?kind=category&id=${ids.root}`, adminToken)
      check(promptEarly.status === 200 && promptEarly.json?.queries === '' && promptEarly.json?.rules?.length === 0, `кнопке промпта без миграции — пусто, не ошибка: ${promptEarly.status} ${promptEarly.text.slice(0, 80)}`)
      const scopeEarly = await api(`/api/admin/ai-knowledge/scope?scope=category&id=${ids.root}`, adminToken)
      check(scopeEarly.status === 200 && scopeEarly.json?.phrases?.length === 0, `запросы раздела без миграции — пусто: ${scopeEarly.status}`)
      await page.goto(`${BASE}/admin/ai-knowledge`, { waitUntil: 'networkidle' })
      const note = page.locator('[data-testid=ak-not-installed]')
      await note.waitFor({ timeout: 30000 })
      check((await textOf(note)).startsWith('Появится после миграции 20261203120000'), `страница без миграции: «${await textOf(note)}»`)
      check(await page.locator('[data-testid=ak-refresh]').isDisabled(), 'без миграции «Обновить» не нажать')
    }
    finally {
      restoreKnowledge()
    }
    check(await waitState(adminToken, 'ok'), 'хранилище вернулось — ok')

    // 4) без ключа Search Console — куда за ним идти
    const noKey = (await api('/api/admin/ai-knowledge', adminToken)).json
    check(noKey?.key === 'no-key' && noKey.refresh === null && noKey.stale === false, `без ключа: key ${noKey?.key}, refresh ${noKey?.refresh}, stale ${noKey?.stale}`)
    const refreshNoKey = await api('/api/admin/ai-knowledge/refresh', adminToken, {})
    check(refreshNoKey.status === 409 && (refreshNoKey.json?.message ?? '').startsWith('Сначала ключ Search Console'), `обновить без ключа — 409 «${refreshNoKey.json?.message}»`)
    await page.goto(`${BASE}/admin/ai-knowledge`, { waitUntil: 'networkidle' })
    await page.locator('[data-testid=ak-no-key]').waitFor({ timeout: 30000 })
    check(await page.locator('[data-testid=ak-no-key] a[href="/admin/purchasing"]').count() === 1, 'без ключа — ссылка на «Умный закуп», где его задать')
    check(await page.locator('[data-testid=ak-refresh]').isDisabled(), 'без ключа «Обновить» не нажать')
    check(stubLog.queries.length === 0, 'без ключа к Google не ходили')
    if (mcInstalled) {
      check(stubLog.merchant.length === 0, 'без ключа к Merchant не ходили')
      const mcNoKey = await api('/api/admin/ai-knowledge/merchant', adminToken, {})
      check(mcNoKey.status === 409 && (mcNoKey.json?.message ?? '').includes('тем же ключом'), `налить Merchant без ключа — 409 «${mcNoKey.json?.message}»`)
    }

    // «Библиотека» без ключа: почты нет и не будет — труба закрыта, это сбой, а не «Первый день»
    check(await teamSettled(), 'без ключа обход закончен')
    check(await says() === '«Сбой», «Почта не приходит: нужен ключ Search Console»' && (await plan()).startsWith('pour:fail '), `библиотека без ключа: ${await says()}; ${await plan()}`)
    check((await textOf(tube('gsc'))).endsWith('Нужен ключ Search Console') && await textOf(tube('merchant')) === 'Merchant Centerпочты ещё не было' && await lamp('merchant') === 0, `трубы без ключа: «${await textOf(tube('gsc'))}», «${await textOf(tube('merchant'))}»`)
    for (const id of ['gsc', 'merchant']) {
      const c = await cardOf(tube(id))
      check(c.came === 'Нужен ключ Search Console' && c.pour === false, `карточка трубы ${id}: «${c.came}», «Налить свежее» не нажать (${c.pour})`)
      await shut()
    }
    check(await lib('main').count() === 0 && await plate('phrases') === '0', 'полки пустые, главной кнопки у библиотеки нет: наливать нечем')

    // 5) ключ — через карточку «Сайт в Google»; открытие раздела обновляет знания само
    const key = await api('/api/admin/search-console/key', adminToken, { file: GOOD.file })
    check(key.status === 200 && key.json?.access === true, `ключ принят: ${key.status}`)
    check((await api('/api/admin/ai-knowledge', adminToken)).json?.stale === true, 'ключ есть, обновлений нет — stale')
    const today = new Date().toISOString().slice(0, 10)
    const end = day(today, -3)
    const start = day(end, -89)
    await page.goto(`${BASE}/admin/ai-knowledge`, { waitUntil: 'load' })
    await toast('Знания обновлены из Search Console').waitFor({ timeout: 30000 })
    const toastDesc = sp(await page.locator('[data-sonner-toast]').filter({ hasText: 'Знания обновлены' }).locator('[data-description]').textContent())
    check(toastDesc === '8 запросов по 7 страницам, новых — 8', `открыли раздел — обновилось само: «${toastDesc}»`)
    const q1 = stubLog.queries.at(-1)
    check(stubLog.queries.length === 1 && q1?.dimensions?.join() === 'query,page' && q1.startDate === start && q1.endDate === end && q1.rowLimit === 25000 && q1.startRow === 0 && q1.type === 'web', `запрос к Google — запросы по страницам за 3 месяца по ${end}: ${JSON.stringify(q1)}`)
    await page.locator('[data-testid=ak-list]').waitFor({ timeout: 20000 })
    check((await textOf(page.locator('[data-testid=ak-updated]'))).startsWith('Обновлено '), 'над разделом — когда обновлено')

    // 5а) «Библиотека» на настоящих ответах: трубы, таблички, дорога — цифры те же, что в базе
    {
      const flowSeed = psql(`INSERT INTO public.ai_agent_drafts (page_kind, product_id, page, status, before, after, impressions, position, model, decided_at)
        VALUES ('product', :'p', '/catalog/products/flow-a', 'pending', '{}', '{"description": "<p>Черновик схемы</p>"}', 10, 12, 'anthropic/claude-sonnet-5-5', NULL),
               ('product', :'p', '/catalog/products/flow-b', 'approved', '{}', '{"description": "<p>Одобренный схемы</p>"}', 10, 12, 'anthropic/claude-sonnet-5-5', now() - interval '10 days')
        RETURNING id;`, { p: ids.product }).split('\n').filter(Boolean)
      try {
        await page.reload({ waitUntil: 'networkidle' })
        check(await teamSettled(), 'обход закончен')
        const panel = (await api('/api/admin/ai-knowledge', adminToken)).json
        check(panel?.flow && panel.flow.pending === Number(psql(`SELECT count(*) FROM public.ai_agent_drafts WHERE status = 'pending';`)) && panel.flow.approved === Number(psql(`SELECT count(*) FROM public.ai_agent_drafts WHERE status = 'approved';`)), `в ответе — тексты в пути, как в базе: ${JSON.stringify(panel?.flow && { pending: panel.flow.pending, approved: panel.flow.approved, waiting: panel.flow.waiting })}`)
        check(/^Search Consoleсегодня, \d\d:\d\d$/.test(await textOf(tube('gsc'))) && await lamp('gsc') > 0.95, `труба Search Console — когда пришла почта, лампа горит: «${await textOf(tube('gsc'))}», ${await lamp('gsc')}`)
        if (!mcInstalled)
          check(await textOf(tube('merchant')) === 'Merchant Centerпочты ещё не было' && await lamp('merchant') === 0, 'Merchant Center без миграции — почты не было, лампа погасла')
        const dfsText = await textOf(tube('dfs'))
        check(dfsText === `DataForSEO${panel.demand.withVolume ? `${panel.demand.withVolume} из ${panel.demand.phrases} фраз с цифрой` : 'цифр ещё нет'}`, `DataForSEO — по цифрам «Спроса» (${panel.demand.withVolume} с числом): «${dfsText}»`)
        check(panel.demand.top.length === Math.min(22, panel.demand.withVolume) && panel.demand.top.every((v, i, a) => !i || a[i - 1] >= v), `на корешках «Цифр спроса» — самые большие числа, до 22: ${panel.demand.top.length}`)
        const plates = Object.fromEntries(await Promise.all(['phrases', 'shopping', 'demand', 'rules', 'stops', 'examples', 'approved'].map(async id => [id, await plate(id)])))
        const want = { phrases: '8', shopping: mcInstalled ? '2' : '0', demand: ru(panel.demand.withVolume), rules: String(panel.rules.length), stops: String(panel.stops.length), examples: String(panel.flow.verdicts.better), approved: String(panel.flow.approved) }
        check(JSON.stringify(plates) === JSON.stringify(want), `таблички полок — как в базе: ${JSON.stringify(plates)}`)
        const steps = await road()
        check(steps.includes(`ждут: ${panel.flow.pending}`) && steps.includes(`в пути: ${panel.flow.waiting}`) && await textOf(lib('tray').locator('b')) === String(panel.flow.pending), `дорога и лоток — сколько ждёт одобрения и сколько на сайте: ${steps.join(' | ')}`)
        // Закладка на книге — день, когда текст одобрили: 10 дней назад
        const [y, m, d] = day(new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10), -10).split('-').map(Number)
        const ribbon = `${d} ${['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'][m - 1]}`
        const book = await textOf(page.locator('[data-key=shelf-approved]'))
        check(book.includes(ribbon), `на закладке одобренного текста — день одобрения (${ribbon} ${y}): «${book}»`)

        // Ключа ИИ ещё нет — писать некому: сбой у Писателя и куда за ключом; Чистильщик ждёт модель — в карточке ниже
        check(await says() === '«Сбой», «Писатель не пишет: нужен ключ модели»' && (await plan()).endsWith('drafts:fail'), `без ключа ИИ: ${await says()}; ${await plan()}`)
        check(await lib('board').locator('a[href="/admin/ai"]').count() === 1, 'рядом — ссылка на «Модели ИИ»')
        check((await textOf(lib('say'))).startsWith('Нет ключа ИИ — без него не пишу'), `облако Писателя: «${await textOf(lib('say'))}»`)
        const mainCard = await cardOf(page.locator('[data-testid=library-robot][data-robot=main]'))
        check(mainCard.deeds.some(t => t.endsWith('Почта из Google: 8 запросов по 7 страницам, новых — 8')), `карточка Главного — что пришло из Google: ${mainCard.deeds.join(' | ')}`)
        await shut()
        const gscCard = await cardOf(tube('gsc'))
        check(/^Почта пришла: сегодня, \d\d:\d\d$/.test(gscCard.came) && gscCard.pour === true, `карточка трубы — когда пришла почта и «Налить свежее»: «${gscCard.came}»`)
        await shut()
        const dfsCard = await cardOf(tube('dfs'))
        check(dfsCard.pour === null && await lib('card').locator('a[href="/admin/demand"]').count() === 1, 'у платной трубы кнопки налива нет — ссылка на «Спрос»')
        await shut()
        if (SHOTS)
          await page.locator('[data-testid=library]').screenshot({ path: `${SHOTS}/library-1366.png` })
      }
      finally {
        psql(`DELETE FROM public.ai_agent_drafts WHERE id = ANY(string_to_array(:'ids', ',')::bigint[]);`, { ids: flowSeed.join(',') })
      }
    }

    // 5б) труба Merchant Center: налилась сама при открытии, кнопкой — ещё раз, отказ Google — причина
    if (mcInstalled) {
      const m1 = (await api('/api/admin/ai-knowledge', adminToken)).json?.merchant
      check(m1?.products === 2 && m1.impressions === 450 && m1.clicks === 3 && m1.notEligible === 1, `налилось само при открытии: чужой товар мимо, показы сложены, недопущенный посчитан: ${JSON.stringify(m1 && { products: m1.products, impressions: m1.impressions, clicks: m1.clicks, notEligible: m1.notEligible })}`)
      const perfQuery = stubLog.merchant.find(qy => qy.includes('product_performance_view')) ?? ''
      const mcEnd = day(new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10), -2)
      check(perfQuery.endsWith(`BETWEEN '${day(mcEnd, -90)}' AND '${mcEnd}'`), `окно Merchant — 91 день по позавчера: «${perfQuery}»`)
      check(psql(`SELECT string_agg(impressions || '/' || clicks || '/' || coalesce(status, '-'), ',' ORDER BY impressions DESC) FROM public.ai_merchant_products WHERE refresh_id = (SELECT max(id) FROM public.ai_merchant_refreshes);`) === '400/1/ELIGIBLE,50/2/NOT_ELIGIBLE_OR_DISAPPROVED', 'в базе — товар × показы, клики, статус')
      check(/^Merchant Centerсегодня, \d\d:\d\d$/.test(await textOf(tube('merchant'))) && await lamp('merchant') > 0.95 && await plate('shopping') === '2', `труба Merchant — когда пришла почта, лампа горит, на полке — 2: «${await textOf(tube('merchant'))}», ${await lamp('merchant')}`)
      const mainCard = await cardOf(page.locator('[data-testid=library-robot][data-robot=main]'))
      check(mainCard.deeds.some(t => t.endsWith('Почта Merchant Center: 2 товара, 450 показов в «Покупках», не допущено к показу — 1')), `карточка Главного — что пришло из Merchant Center: ${mainCard.deeds.join(' | ')}`)
      await shut()
      const card = await cardOf(tube('merchant'))
      check(/^Почта пришла: сегодня, \d\d:\d\d\. Не допущено к показу — 1$/.test(card.came), `карточка трубы — когда пришла и сколько не допущено: «${card.came}»`)
      const calls = stubLog.merchant.length
      const pours = Number(psql(`SELECT count(*) FROM public.ai_merchant_refreshes;`))
      await lib('pour').click()
      check(await page.waitForFunction(() => document.querySelector('[data-testid=library-robot][data-robot=main]')?.dataset.mood === 'work' && document.querySelector('[data-testid=library-pill]')?.textContent.trim() === 'Идёт почта', null, { timeout: 5000 }).then(() => true, () => false), `наливают кнопкой — Главный принимает почту: ${await says()}`)
      await toast('Налито из Merchant Center').waitFor({ timeout: 30000 })
      check(stubLog.merchant.length === calls + 2 && Number(psql(`SELECT count(*) FROM public.ai_merchant_refreshes;`)) === pours + 1, 'кнопка — ещё один налив, отдельной строкой')
      stubState.mcAccess = false
      await toastsGone()
      await lib('pour').click()
      await toast('Не налилось').waitFor({ timeout: 30000 })
      const deny = sp(await page.locator('[data-sonner-toast]').filter({ hasText: 'Не налилось' }).locator('[data-description]').textContent())
      check(deny.includes('нет доступа к Merchant Center') && deny.includes('Люди и доступ') && Number(psql(`SELECT count(*) FROM public.ai_merchant_refreshes;`)) === pours + 1, `Google не пускает — что сделать, полка прежняя: «${deny}»`)
      check(await plate('shopping') === '2', 'на табличке — прежние 2 товара')
      stubState.mcAccess = true
      // Отказ — нарочно
      failedResponses.splice(0, failedResponses.length, ...failedResponses.filter(r => r !== '400 /api/admin/ai-knowledge/merchant'))
      await toastsGone()
      await shut()
      check((await api('/api/admin/ai-knowledge/merchant', buyerToken, {})).status === 403, 'налить Merchant покупателю — 403')
    }

    const dbRows = psql(`SELECT page || '|' || phrase || '|' || page_kind || '|' || coalesce(category_id::text, '-') || '|' || coalesce(brand_id::text, '-') || '|' || coalesce(product_id::text, '-') || '|' || impressions || '|' || clicks || '|' || coalesce(position::text, '-') FROM public.ai_knowledge_phrases ORDER BY page, phrase;`).split('\n')
    const rowOf = (page, phrase) => dbRows.find(r => r.startsWith(`${page}|${phrase}|`))
    check(dbRows.length === 9, `в хранилище 9 строк «запрос × страница» — чужой сайт и запрос длиннее 200 знаков мимо, http, www, «/» и ?… сложены: ${dbRows.length}`)
    check(rowOf(`/catalog/${ROOT}/${CHILD}`, 'толокар') === `/catalog/${ROOT}/${CHILD}|толокар|category|${ids.child}|-|-|323|4|7.28`, `сложенная строка — показы суммой, место по показам: ${rowOf(`/catalog/${ROOT}/${CHILD}`, 'толокар')}`)
    check(rowOf(`/catalog/products/${PRODUCT}`, 'толокар машинка') === `/catalog/products/${PRODUCT}|толокар машинка|product|${ids.child}|${ids.brand}|${ids.product}|47|0|12.00`, `товар — со своим разделом и брендом: ${rowOf(`/catalog/products/${PRODUCT}`, 'толокар машинка')}`)
    check(rowOf(`/brand/${BRAND}/line-x`, 'проба линейка')?.split('|').slice(2, 5).join('|') === `brand|-|${ids.brand}`, `линейка бренда — бренд: ${rowOf(`/brand/${BRAND}/line-x`, 'проба линейка')}`)
    check(rowOf(`/catalog/${ROOT}/${CHILD}/brand/${BRAND}`, 'проба для мальчиков')?.split('|').slice(2, 5).join('|') === `category-brand|${ids.child}|${ids.brand}`, `раздел · бренд — оба: ${rowOf(`/catalog/${ROOT}/${CHILD}/brand/${BRAND}`, 'проба для мальчиков')}`)
    check(psql(`SELECT phrases || '/' || pages || '/' || new_phrases || '/' || (requested_by = :'a') || '/' || window_start || '/' || window_end FROM public.ai_knowledge_refreshes;`, { a: adminId }) === `8/7/8/true/${start}/${end}`, 'обновление в журнале — счёт, кто и окно')
    // Агент без ключа ИИ: мусора правилами нет, модель не спрашивали. Запрос со словом из названия
    // своей страницы (6.12) — правило, как прочие: проверен и без модели; «толкалки», главная и раздел-корень ждут её
    // Ждём проход чистки без обрыва прогона: на сборке без правки здесь «8 из 8», а дальше — главное
    let waiting = ''
    for (const end = Date.now() + 20000; Date.now() < end && waiting !== 'Ждут проверки: 3 из 8'; await page.waitForTimeout(250))
      waiting = await textOf(page.locator('[data-testid=ak-agent-checked]'))
    check(waiting === 'Ждут проверки: 3 из 8', `без ключа — ждут модели только запросы без слова из названия своей страницы: «${waiting}»`)
    const agentNoKey = psql(`SELECT (SELECT string_agg(phrase || ':' || verdict || ':' || checked_by, ', ' ORDER BY phrase COLLATE "C") FROM public.ai_knowledge_checks) || ' / ' || (SELECT count(*) FROM public.ai_knowledge_rules) || ' / ' || (SELECT string_agg(summary, ' | ') FROM public.ai_agent_log WHERE task = 'cleanup');`)
    check(agentNoKey === 'конструктор проба:ok:auto, проба для мальчиков:ok:auto, проба линейка:ok:auto, толокар:ok:auto, толокар машинка:ok:auto / 0 / Чистка запросов: проверено 5 запросов, оставлено по названию страницы 5, ИИ не спрашивали — нет ключа модели' && aiLog.calls.length === 0, `агент без ключа ИИ: годное правилами не прячет, модель не спрашивал, запросы про свою страницу проверил сам: ${agentNoKey}`)

    // 6) что ИИ знает: разделы (со всеми подразделами и товарами в них), бренды, товары
    const entities = () => page.locator('[data-testid=ak-entity]').evaluateAll(els => els.map(e => ({
      name: e.querySelector('[data-testid=ak-entity-name]').textContent.trim(),
      meta: e.querySelector('[data-testid=ak-entity-meta]').textContent.replace(/\s+/g, ' ').trim(),
      top: [...e.querySelectorAll('[data-testid=ak-entity-top] > span')].map(s => s.textContent.trim()),
    })))
    const cats = await entities()
    check(JSON.stringify(cats) === JSON.stringify([
      { name: ROOT_NAME, meta: `${shows(634)} · ${phrases(5)}`, top: ['толокар', 'толкалки', 'проба для мальчиков', 'толокар машинка', 'игрушки оптом'] },
      { name: CHILD_NAME, meta: `${shows(604)} · ${phrases(4)}`, top: ['толокар', 'толкалки', 'проба для мальчиков', 'толокар машинка'] },
    ]), `разделы — с подразделами и товарами, по показам: ${JSON.stringify(cats)}`)
    await page.locator('[data-testid=ak-scope] button', { hasText: 'Бренды' }).click()
    await page.locator('[data-testid=ak-entity-name]', { hasText: BRAND_NAME }).waitFor({ timeout: 10000 })
    const brands = await entities()
    check(JSON.stringify(brands) === JSON.stringify([{ name: BRAND_NAME, meta: `${shows(305)} · ${phrases(5)}`, top: ['конструктор проба', 'проба для мальчиков', 'толокар машинка', 'проба линейка', 'толокар'] }]), `бренд — его страница, линейка, раздел · бренд и товары: ${JSON.stringify(brands)}`)
    await page.locator('[data-testid=ak-scope] button', { hasText: 'Товары' }).click()
    await page.locator('[data-testid=ak-entity-name]', { hasText: PRODUCT_NAME }).waitFor({ timeout: 10000 })
    const products = await entities()
    check(JSON.stringify(products) === JSON.stringify([{ name: PRODUCT_NAME, meta: `${shows(64)} · ${phrases(2)}`, top: ['толокар машинка', 'толокар'] }]), `товар — запросы его страницы: ${JSON.stringify(products)}`)
    if (SHOTS)
      await page.screenshot({ path: `${SHOTS}/ak-1366.png`, fullPage: true })

    // 7) все запросы раздела и «не использовать» из списка
    await page.locator('[data-testid=ak-scope] button', { hasText: 'Разделы' }).click()
    const rootEntity = page.locator('[data-testid=ak-entity]').filter({ has: page.locator('[data-testid=ak-entity-name]', { hasText: ROOT_NAME }) })
    await rootEntity.locator('[data-testid=ak-entity-toggle]').click()
    await rootEntity.locator('[data-testid=ak-phrase]').first().waitFor({ timeout: 10000 })
    const rootPhrases = await rootEntity.locator('[data-testid=ak-phrase]').evaluateAll(els => els.map(e => `${e.querySelector('[data-testid=ak-phrase-text]').textContent.trim()}: ${e.querySelector('[data-testid=ak-phrase-meta]').textContent.replace(/\s+/g, ' ').trim()}`))
    // «толокар»: 323 показа на 7,28 месте у раздела и 17 на 14-м у товара — 7,6 по показам, 8-е место
    check(rootPhrases.join(' | ') === 'толокар: 340 показов · 8-е место | толкалки: 141 показ · 9-е место | проба для мальчиков: 76 показов · 12-е место, 2-я страница | толокар машинка: 47 показов · 12-е место, 2-я страница | игрушки оптом: 30 показов · 40-е место, 4-я страница', `все запросы раздела — с показами и местом: ${rootPhrases.join(' | ')}`)
    await rootEntity.locator('[data-testid=ak-phrase]').filter({ hasText: 'игрушки оптом' }).locator('[data-testid=ak-phrase-stop]').click()
    await toast('«игрушки оптом» — ИИ больше не увидит').waitFor({ timeout: 10000 })
    await page.locator('[data-testid=ak-stop]', { hasText: 'игрушки оптом' }).waitFor({ timeout: 10000 })
    check(await rootEntity.locator('[data-testid=ak-phrase]').filter({ hasText: 'игрушки оптом' }).count() === 0, '«не использовать» из списка — запрос из него ушёл')
    check(psql(`SELECT kind || '|' || text || '|' || (created_by = :'a') FROM public.ai_knowledge_rules;`, { a: adminId }) === 'stop|игрушки оптом|true', 'в базе — запрос «не использовать» и кто его добавил')
    check((await entities())[0]?.meta === `${shows(604)} · ${phrases(4)}`, `раздел пересчитан без него: ${(await entities())[0]?.meta}`)

    // 8) правила: добавить, повтор, поправить, убрать со вторым нажатием
    const rules = page.locator('[data-testid=ak-rules]')
    await rules.locator('[data-testid=ak-rule-new]').fill('  Пиши «толокар»,\nа не «каталка»  ')
    await toastsGone()
    await rules.locator('[data-testid=ak-rule-add]').click()
    await rules.locator('[data-testid=ak-rule-text]').first().waitFor({ timeout: 10000 })
    check(await textOf(rules.locator('[data-testid=ak-rule-text]').first()) === 'Пиши «толокар», а не «каталка»' && await rules.locator('[data-testid=ak-rule-new]').inputValue() === '', 'правило добавлено одной строкой, поле очистилось')
    await rules.locator('[data-testid=ak-rule-new]').fill('Пиши «толокар», а не «каталка»')
    await toastsGone()
    await rules.locator('[data-testid=ak-rule-add]').click()
    await toast('Такое правило уже есть').waitFor({ timeout: 10000 })
    check(await rules.locator('[data-testid=ak-rule]').count() === 1, 'повтор правила — «Такое правило уже есть», второго нет')
    failedResponses.splice(0, failedResponses.length, ...failedResponses.filter(r => r !== '409 /api/admin/ai-knowledge/rules'))
    await rules.locator('[data-testid=ak-rule-new]').fill('')
    await rules.locator('[data-testid=ak-rule-new]').fill('Возраст пиши цифрами: «от 3 лет»')
    await toastsGone()
    await rules.locator('[data-testid=ak-rule-add]').click()
    await rules.locator('[data-testid=ak-rule]').nth(1).waitFor({ timeout: 10000 })
    await toastsGone()
    await rules.locator('[data-testid=ak-rule]').nth(1).locator('[data-testid=ak-rule-edit-start]').click()
    await rules.locator('[data-testid=ak-rule-edit]').fill('Возраст пиши цифрами: «от 3 лет», «3+»')
    await toastsGone()
    await rules.locator('[data-testid=ak-rule-save]').click()
    await rules.locator('[data-testid=ak-rule-text]', { hasText: '«3+»' }).waitFor({ timeout: 10000 })
    check(psql(`SELECT text || '|' || (updated_at > created_at) FROM public.ai_knowledge_rules WHERE kind = 'rule' ORDER BY id DESC LIMIT 1;`) === 'Возраст пиши цифрами: «от 3 лет», «3+»|true', 'правило поправлено, время правки — своё')
    const removeBtn = rules.locator('[data-testid=ak-rule]').nth(1).locator('[data-testid=ak-rule-remove]')
    await toastsGone()
    await removeBtn.click()
    check(await textOf(removeBtn) === 'Точно убрать?', 'убрать правило — со вторым нажатием')
    await toastsGone()
    await removeBtn.click()
    await page.waitForFunction(() => document.querySelectorAll('[data-testid=ak-rule]').length === 1, null, { timeout: 10000 })
    check(psql(`SELECT count(*) FROM public.ai_knowledge_rules WHERE kind = 'rule';`) === '1', 'правило убрано из базы')

    // 9) «Не использовать» руками: нижний регистр, одиночные пробелы; вернуть
    const stops = page.locator('[data-testid=ak-stops]')
    await stops.locator('[data-testid=ak-stop-new]').fill('  Детский   МИР ')
    await toastsGone()
    await stops.locator('[data-testid=ak-stop-add]').click()
    await stops.locator('[data-testid=ak-stop]', { hasText: 'детский мир' }).waitFor({ timeout: 10000 })
    check(await stops.locator('[data-testid=ak-stop-new]').inputValue() === '', '«не использовать» — запрос в нижнем регистре, поле очистилось')
    await toastsGone()
    await stops.locator('[data-testid=ak-stop]', { hasText: 'детский мир' }).locator('[data-testid=ak-stop-remove]').click()
    await page.waitForFunction(() => ![...document.querySelectorAll('[data-testid=ak-stop]')].some(e => e.textContent.includes('детский мир')), null, { timeout: 10000 })
    check(psql(`SELECT string_agg(text, ',') FROM public.ai_knowledge_rules WHERE kind = 'stop';`) === 'игрушки оптом', '«вернуть» — запрос убран из «не использовать»')

    // 10) кнопка «Промпт для нейросети»: запросы страницы и правила
    const prompt = async query => (await api(`/api/admin/ai-knowledge/prompt?${query}`, adminToken)).json
    const pRoot = await prompt(`kind=category&id=${ids.root}`)
    check(pRoot?.queries === `толокар (340), толкалки (141), проба для мальчиков (76), толокар машинка (47)${TAIL}` && JSON.stringify(pRoot.rules) === '["Пиши «толокар», а не «каталка»"]', `раздел — его запросы без «не использовать», правила: ${JSON.stringify(pRoot)}`)
    const pProduct = await prompt(`kind=product&id=${ids.product}&category=${ids.child}`)
    check(pProduct?.queries === `толокар машинка (47), толокар (17), толкалки (141), проба для мальчиков (76)${TAIL}`, `товар — свои запросы, не хватило — его раздела: ${pProduct?.queries}`)
    const pNew = await prompt(`kind=product&category=${ids.child}`)
    check(pNew?.queries === `толокар (340), толкалки (141), проба для мальчиков (76), толокар машинка (47)${TAIL}`, `новый товар — запросы выбранного раздела: ${pNew?.queries}`)
    const pBare = await prompt('kind=brand')
    check(pBare?.queries === '' && pBare.rules?.length === 1, `новый бренд — только правила: ${JSON.stringify(pBare)}`)

    const knowledgeLoaded = page.waitForResponse(r => r.url().includes('/api/admin/ai-knowledge/prompt') && r.url().includes(ids.brand), { timeout: 30000 })
    await page.goto(`${BASE}/admin/brands/${ids.brand}`, { waitUntil: 'load' })
    await knowledgeLoaded
    await page.getByRole('button', { name: 'Промпт для нейросети' }).click()
    await toast('Промпт скопирован').waitFor({ timeout: 10000 })
    const clip = await page.evaluate(() => navigator.clipboard.readText())
    check(clip.includes(`- Как люди ищут (подходящие запросы — в текст, словами покупателя; неподходящие пропусти): конструктор проба (125), проба для мальчиков (76), толокар машинка (47), проба линейка (40), толокар (17)${TAIL}`), `в буфере — запросы бренда: ${/- Как люди ищут[^\n]*/.exec(clip)?.[0]}`)
    check(clip.includes('ПРАВИЛА ВЛАДЕЛЬЦА МАГАЗИНА (выполняй их; если правило спорит с правдой о товаре — правда важнее):\n- Пиши «толокар», а не «каталка»') && clip.indexOf('ПРАВИЛА ВЛАДЕЛЬЦА') < clip.indexOf('ДАННЫЕ:'), 'в буфере — правила владельца, до данных')
    const clipToast = sp(await page.locator('[data-sonner-toast]').filter({ hasText: 'Промпт скопирован' }).locator('[data-description]').textContent())
    check(clipToast.endsWith('Из «Прокачать ИИ» добавлены запросы из Google и правила.'), `подсказка о том, что добавлено: «${clipToast}»`)

    // 11) второе обновление кнопкой: новые запросы, пропавшие — не в знаниях, первое знакомство — прежнее
    psql(`UPDATE public.ai_knowledge_phrases SET first_seen = current_date - 30;`)
    stubState.rows = ROWS_2
    await page.goto(`${BASE}/admin/ai-knowledge`, { waitUntil: 'networkidle' })
    await page.locator('[data-testid=ak-list]').waitFor({ timeout: 20000 })
    check(stubLog.queries.length === 1, 'обновлено меньше суток назад — само не обновляется')
    await page.locator('[data-testid=ak-refresh]').click()
    await toast('Знания обновлены из Search Console').waitFor({ timeout: 30000 })
    check(await teamSettled(), 'после обновления обход закончен')
    const fresh = await cardOf(page.locator('[data-testid=library-robot][data-robot=main]'))
    check(/Почта из Google: \d+ запрос\S* по \d+ страниц\S*, новых — 1$/.test(fresh.deeds[0] ?? ''), `второе обновление — один новый запрос: «${fresh.deeds[0]}»`)
    await shut()
    const kept = psql(`SELECT (first_seen = current_date - 30) || '|' || (last_seen = current_date) || '|' || impressions FROM public.ai_knowledge_phrases WHERE page = :'p' AND phrase = 'толокар';`, { p: `/catalog/${ROOT}/${CHILD}` })
    check(kept === 'true|true|400', `знакомый запрос — первое знакомство прежнее, показы новые: ${kept}`)
    check(psql(`SELECT (refresh_id < (SELECT max(id) FROM public.ai_knowledge_refreshes))::text FROM public.ai_knowledge_phrases WHERE phrase = 'толкалки';`) === 'true', 'пропавший запрос остался в базе со старым обновлением')
    const cats2 = await entities()
    check(cats2[0]?.name === ROOT_NAME && !cats2[0].top.includes('толкалки') && cats2[0].top.includes('толокар детский'), `в знаниях — только последнее обновление: ${JSON.stringify(cats2[0])}`)

    // 12) Google сбоит — причина в уведомлении, знания прежние
    stubState.failQueries = true
    await page.locator('[data-testid=ak-refresh]').click()
    await toast('Не обновилось').waitFor({ timeout: 30000 })
    const failDesc = sp(await page.locator('[data-sonner-toast]').filter({ hasText: 'Не обновилось' }).locator('[data-description]').textContent())
    check(failDesc.startsWith('Search Console ответил 500: Backend Error'), `сбой Google: «${failDesc}»`)
    check(psql(`SELECT count(*) FROM public.ai_knowledge_refreshes;`) === '2' && await page.locator('[data-testid=ak-entity]').count() === 2, 'сбой — обновления нет, знания на месте')
    stubState.failQueries = false
    // Google ответил, но пусто: пустое обновление стало бы последним, и ИИ остался бы без знаний
    stubState.rows = []
    await page.locator('[data-testid=ak-refresh]').click()
    await page.locator('[data-sonner-toast]').filter({ hasText: 'не вернул ни одного запроса' }).waitFor({ timeout: 30000 })
    const emptyDesc = sp(await page.locator('[data-sonner-toast]').filter({ hasText: 'не вернул ни одного запроса' }).locator('[data-description]').textContent())
    check(emptyDesc === 'Search Console не вернул ни одного запроса по сайту за 3 месяца — знания оставлены прежними', `пустой ответ Google: «${emptyDesc}»`)
    check(psql(`SELECT count(*) FROM public.ai_knowledge_refreshes;`) === '2' && await page.locator('[data-testid=ak-entity]').count() === 2, 'пустой ответ — обновления нет, знания на месте')
    failedResponses.splice(0, failedResponses.length, ...failedResponses.filter(r => r !== '502 /api/admin/ai-knowledge/refresh'))

    // 13) телефон
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, storageState: await ctx.storageState() })
    const p2 = await phone.newPage()
    p2.on('console', m => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && !m.text().includes('[nuxt-gtag]') && errors.push(`390: ${m.text()}`))
    await p2.goto(`${BASE}/admin/ai-knowledge`, { waitUntil: 'networkidle' })
    await p2.locator('[data-testid=ak-list]').waitFor({ timeout: 30000 })
    await p2.locator('[data-testid=ak-entity-toggle]').first().click()
    await p2.locator('[data-testid=ak-phrase]').first().waitFor({ timeout: 10000 })
    const overflow = await p2.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    check(overflow <= 0, `телефон: без горизонтальной прокрутки (${overflow})`)
    const scopeFits = await p2.locator('[data-testid=ak-scope]').evaluate((el) => {
      const r = el.getBoundingClientRect()
      return r.right <= window.innerWidth && el.scrollWidth <= el.clientWidth + 1
    })
    check(scopeFits, 'телефон: переключатель «Разделы / Бренды / Товары» целиком на экране')
    // 3.12: подпись «N показов · место» не переносилась и сжимала запрос в столбик по 4–5 букв
    const narrowest = await p2.locator('[data-testid=ak-phrase-text]').evaluateAll(els => Math.min(...els.map(e => e.getBoundingClientRect().width)))
    check(narrowest >= 150, `телефон: запрос в строке не сжат в столбик (самый узкий — ${Math.round(narrowest)} px)`)
    if (SHOTS)
      await p2.screenshot({ path: `${SHOTS}/ak-390.png`, fullPage: true })
    await phone.close()

    // 13б) агент: чистка запросов после обновления — правила и модель, вернуть одной кнопкой
    psql(`SELECT vault.create_secret(:'k', 'ai_key_anthropic');`, { k: AI_KEY })
    // Ключ появился — открытие страницы дочищает то, что прошлые обновления оставили без модели
    await page.goto(`${BASE}/admin/ai-knowledge`, { waitUntil: 'load' })
    await page.locator('[data-sonner-toast]').filter({ hasText: /^Агент проверил/ }).first().waitFor({ timeout: 30000 })
    const leftToast = sp(await page.locator('[data-sonner-toast]').filter({ hasText: /^Агент проверил/ }).first().textContent())
    check(leftToast === 'Агент проверил 1 запросМусора не нашёл', `открыли с ключом — непроверенные дочищены сами: «${leftToast}»`)
    check(aiLog.calls.length === 1 && aiLog.calls[0].model === 'claude-haiku-5-5' && aiLog.calls[0].format === 'json_schema' && aiLog.calls[0].system.startsWith('Ты помогаешь детскому магазину') && aiLog.calls[0].list.join() === 'игрушки алматы', `модель — Haiku по умолчанию, со схемой; ей — только то, что без неё не решить: ${JSON.stringify(aiLog.calls)}`)
    await page.locator('[data-testid=ak-agent-checked]').filter({ hasText: 'проверены' }).waitFor({ timeout: 20000 })
    // С ключом: текст поднял страницу — он на полке «Образцы» и в конце дороги
    check(await teamSettled(), 'с ключом — обход команды закончен')
    if (psql(`SELECT count(*) FROM information_schema.columns WHERE table_name = 'ai_agent_drafts' AND column_name = 'result_at';`) === '1') {
      const better = psql(`INSERT INTO public.ai_agent_drafts (page_kind, product_id, page, status, before, after, impressions, position, model, decided_at, result, result_verdict, result_at)
        VALUES ('product', :'p', '/catalog/products/robot', 'approved', '{}', '{"description": "<p>Поднял</p>"}', 10, 12, 'anthropic/claude-sonnet-5-5', now() - interval '40 days', '{}', 'better', now() - interval '1 day') RETURNING id;`, { p: ids.product }).split('\n')[0]
      try {
        await page.reload({ waitUntil: 'networkidle' })
        check(await teamSettled(), 'после перезагрузки обход закончен')
        check(await plate('examples') === '1' && await plate('approved') === '1' && (await road()).at(-1) === 'поднял 1 · без изменений 0 · хуже 0', `текст поднял страницу — он в «Образцах» и в итоге дороги: образцов ${await plate('examples')}, «${(await road()).at(-1)}»`)
      }
      finally {
        psql(`DELETE FROM public.ai_agent_drafts WHERE id = :'id';`, { id: better })
      }
      await page.reload({ waitUntil: 'networkidle' })
      check(await teamSettled(), 'итог убран — обход закончен')
      check(await plate('examples') === '0' && (await road()).at(-1) === 'пока нет', `итога нет — «Образцы» пустые: ${await plate('examples')}, «${(await road()).at(-1)}»`)
    }
    // Новое обновление — в нём мусор
    stubState.rows = ROWS_3
    await toastsGone()
    await page.locator('[data-testid=ak-refresh]').click()
    await page.locator('[data-sonner-toast]').filter({ hasText: /^Агент проверил/ }).first().waitFor({ timeout: 30000 })
    const agentToast = sp(await page.locator('[data-sonner-toast]').filter({ hasText: /^Агент проверил/ }).first().textContent())
    check(agentToast === 'Агент проверил 8 запросовСпрятал 4 — они в «Не использовать», вернуть можно кнопкой', `после обновления агент проверил новые сам: «${agentToast}»`)
    check(aiLog.calls.length === 2 && aiLog.calls[1].list.join() === `${GIFT},${JUNK_AI}` && aiLog.calls[1].pages.join('|') === `|${PRODUCT_NAME}; ${CHILD_NAME}`, `модели — только новые, частые первыми, со страницей запроса; что решили правила и названия страниц — нет: ${JSON.stringify(aiLog.calls[1])}`)
    // 6.12: свой товар не прячут ни «набор букв» («hzjj» — код модели), ни модель (заглушка прячет «кейкап антистресс», как модель на бою)
    const own = psql(`SELECT string_agg(phrase || ':' || verdict || ':' || checked_by || ':' || reason, ' | ' ORDER BY phrase COLLATE "C") FROM public.ai_knowledge_checks WHERE phrase IN (:'a', :'b');`, { a: OWN_CODE, b: OWN_AI })
    check(own === `${OWN_CODE}:ok:auto:в названии страницы: hzjj | ${OWN_AI}:ok:auto:в названии страницы: кейкап, антистресс` && psql(`SELECT count(*) FROM public.ai_knowledge_rules WHERE text IN (:'a', :'b');`, { a: OWN_CODE, b: OWN_AI }) === '0', `запросы про свой товар — не в «Не использовать»: ${own}`)
    const hiddenRows = psql(`SELECT text || ':' || source || ':' || reason FROM public.ai_knowledge_rules WHERE kind = 'stop' AND source <> 'owner';`).split('\n').sort().join(', ')
    check(hiddenRows === ['да:auto:слишком короткий', 'на каспи найди:auto:чужой магазин', 'njkjrfh:auto:набор букв', `${JUNK_AI}:ai:вопрос на испанском`].sort().join(', '), `в «Не использовать» — с источником и причиной: ${hiddenRows}`)
    check(psql(`SELECT string_agg(verdict || ':' || checked_by || ':' || n, ', ' ORDER BY verdict, checked_by) FROM (SELECT verdict, checked_by, count(*) AS n FROM public.ai_knowledge_checks GROUP BY 1, 2) x;`) === 'ok:ai:2, ok:auto:9, returned:owner:1, stop:ai:1, stop:auto:3', `проверенные запросы помечены — второй раз не пойдут; «детский мир», убранный владельцем из «не использовать» в шаге 9, — «вернул», агент его не спрячет: ${psql(`SELECT string_agg(verdict || ':' || checked_by || ':' || n, ', ' ORDER BY verdict, checked_by) FROM (SELECT verdict, checked_by, count(*) AS n FROM public.ai_knowledge_checks GROUP BY 1, 2) x;`)}`)
    // Haiku: $0.10 и $0.50 за миллион — 1 000 000 и 100 000 токенов заглушки = $0.15
    check(psql(`SELECT task || '|' || status || '|' || cost_usd || '|' || input_tokens || '|' || output_tokens || '|' || (admin_id = :'a') FROM public.ai_agent_log WHERE task = 'cleanup' ORDER BY id;`, { a: adminId }) === 'cleanup|done|0.0000|0|0|true\ncleanup|done|0.0000|0|0|true\ncleanup|done|0.1500|1000000|100000|true\ncleanup|done|0.1500|1000000|100000|true', `журнал агента — по записи на проход с токенами и ценой; два прохода без ключа — по названиям страниц, бесплатно: ${psql(`SELECT task || '|' || status || '|' || cost_usd FROM public.ai_agent_log ORDER BY id;`)}`)
    check(psql(`SELECT model || '|' || input_tokens || '|' || output_tokens || '|' || posts FROM public.ai_usage_daily WHERE model LIKE '%haiku%';`) === 'anthropic/claude-haiku-5-5|2000000|200000|0', 'расход — и в общий счётчик ИИ (батарейки, бюджет)')
    await page.locator('[data-testid=ak-agent-checked]').filter({ hasText: 'проверены' }).waitFor({ timeout: 20000 })
    check(await textOf(page.locator('[data-testid=ak-agent-checked]')) === 'Все 16 запросов проверены' && await textOf(page.locator('[data-testid=ak-agent-hidden]')) === 'Спрятано правилами — 3, ИИ — 1', `карточка агента: «${await textOf(page.locator('[data-testid=ak-agent-checked]'))}», «${await textOf(page.locator('[data-testid=ak-agent-hidden]'))}»`)
    check((await textOf(page.locator('[data-testid=ak-agent-budget]'))).endsWith('— $0,30 из $10,00'), `расход агента за месяц: «${await textOf(page.locator('[data-testid=ak-agent-budget]'))}»`)
    check((await textOf(page.locator('[data-testid=ak-agent-log-entry]').first())).includes('Чистка запросов: проверено 8 запросов, правилами убрано 3, ИИ убрал 1, оставлено по названию страницы 3 · $0,15'), `журнал на странице: «${await textOf(page.locator('[data-testid=ak-agent-log-entry]').first())}»`)
    check(await page.locator('[data-testid=ak-stop]').count() === 1 && await page.locator('[data-testid=ak-stop]').filter({ hasText: 'игрушки оптом' }).count() === 1, 'ручные «не использовать» — отдельно от убранных агентом')
    const catsAgent = await entities()
    check(!catsAgent[0]?.top.some(t => JUNK_AUTO.includes(t)), `в знаниях раздела мусора нет: ${JSON.stringify(catsAgent[0]?.top)}`)
    const pAgent = await prompt(`kind=product&id=${ids.product}&category=${ids.child}`)
    check(!pAgent?.queries.includes(JUNK_AI) && pAgent?.queries.includes('толокар 76287'), `промпту товара — без убранного ИИ, годное на месте: ${pAgent?.queries}`)
    if (SHOTS)
      await page.locator('[data-testid=ak-agent]').screenshot({ path: `${SHOTS}/ak-agent-1366.png` })
    await page.locator('[data-testid=ak-agent-stops-toggle]').click()
    const agentRows = await page.locator('[data-testid=ak-agent-stop]').evaluateAll(els => els.map(e => `${e.querySelector('[data-testid=ak-agent-stop-text]').textContent.trim()} — ${e.querySelector('[data-testid=ak-agent-stop-reason]').textContent.replace(/\s+/g, ' ').trim()}`))
    check(agentRows.length === 4 && agentRows.includes('que marca es — убрал ИИ: вопрос на испанском') && agentRows.includes('на каспи найди — правило: чужой магазин'), `«Убрал агент» — с причиной: ${agentRows.join(' | ')}`)
    if (SHOTS)
      await page.locator('[data-testid=ak-stops]').screenshot({ path: `${SHOTS}/ak-agent-stops-1366.png` })
    await toastsGone()
    await page.locator('[data-testid=ak-agent-stop]').filter({ hasText: JUNK_AI }).locator('[data-testid=ak-agent-stop-return]').click()
    await page.locator('[data-sonner-toast] [data-title]').filter({ hasText: `«${JUNK_AI}» вернули` }).waitFor({ timeout: 10000 })
    await page.waitForFunction(t => ![...document.querySelectorAll('[data-testid=ak-agent-stop-text]')].some(e => e.textContent.trim() === t), JUNK_AI, { timeout: 10000 })
    check(psql(`SELECT verdict || ':' || checked_by FROM public.ai_knowledge_checks WHERE phrase = :'p';`, { p: JUNK_AI }) === 'returned:owner' && psql(`SELECT count(*) FROM public.ai_knowledge_rules WHERE text = :'p';`, { p: JUNK_AI }) === '0', 'вернул — запрос снова в знаниях, помечен «владелец вернул»')
    const again = await api('/api/admin/ai-knowledge/cleanup', adminToken, {})
    check(again.status === 200 && again.json?.checked === 0 && aiLog.calls.length === 2 && psql(`SELECT count(*) FROM public.ai_knowledge_rules WHERE text = :'p';`, { p: JUNK_AI }) === '0', `повторная чистка возвращённое не прячет и модель зря не зовёт: ${again.text}`)
    check((await api('/api/admin/ai-knowledge/cleanup', buyerToken, {})).status === 403, 'чистка покупателю — 403')

    // Бюджет агента кончился — правила работают, модель не зовут
    psql(`INSERT INTO public.ai_agent_log (task, status, summary, cost_usd) VALUES ('cleanup', 'done', 'проба: потрачено до края', 9.85);`)
    stubState.rows = [...ROWS_3, q('нереальный запрос проба', u('/'), 5, 0, 30), q('найди на озоне', u('/'), 5, 0, 30)]
    await api('/api/admin/ai-knowledge/refresh', adminToken, {})
    const broke = await api('/api/admin/ai-knowledge/cleanup', adminToken, {})
    check(broke.json?.off === 'budget' && broke.json?.hiddenAuto === 1 && broke.json?.checked === 1 && broke.json?.more === false && aiLog.calls.length === 2, `бюджет агента $10 кончился — правила сработали, модель не звали: ${broke.text}`)
    check(psql(`SELECT summary FROM public.ai_agent_log ORDER BY id DESC LIMIT 1;`) === 'Чистка запросов: проверено 1 запрос, правилами убрано 1, ИИ не спрашивали — кончился бюджет агента на месяц', `в журнале — почему без ИИ: ${psql(`SELECT summary FROM public.ai_agent_log ORDER BY id DESC LIMIT 1;`)}`)

    // Общий бюджет ИИ (23.12.2026): свой расход агента мал, а модель не зовут — страница говорит почему и куда идти.
    // На бою так и вышло 19–23 декабря: «План выполнен», а Писатель стоял
    psql(`DELETE FROM public.ai_agent_log WHERE summary = 'проба: потрачено до края';
INSERT INTO public.ai_settings (key, value) VALUES ('ai_budget', jsonb_build_object('usd', 0.01, 'since', to_char(now() AT TIME ZONE 'Asia/Almaty', 'YYYY-MM-DD'), 'resetDay', null));`)
    stubState.rows = [...ROWS_3, q('нереальный запрос проба', u('/'), 5, 0, 30), q('найди на озоне', u('/'), 5, 0, 30), q('закажи на озоне', u('/'), 5, 0, 30)]
    await api('/api/admin/ai-knowledge/refresh', adminToken, {})
    const shared = await api('/api/admin/ai-knowledge/cleanup', adminToken, {})
    const said = psql(`SELECT summary FROM public.ai_agent_log WHERE task = 'cleanup' ORDER BY id DESC LIMIT 1;`)
    check(shared.json?.off === 'budget' && aiLog.calls.length === 2 && said === 'Чистка запросов: проверено 1 запрос, правилами убрано 1, ИИ не спрашивали — кончился общий бюджет ИИ', `общий бюджет кончился — модель не звали, в журнале — какой именно: ${shared.text} · «${said}»`)
    await toastsGone()
    await page.goto(`${BASE}/admin/ai-knowledge`, { waitUntil: 'load' })
    check(await teamSettled(), 'общий бюджет: обход закончен')
    check(await lib('board').getAttribute('data-mode') === 'failed' && await says() === '«Сбой», «Писатель не пишет: общий бюджет ИИ кончился»', `библиотека не говорит «План выполнен»: ${await says()}`)
    const pay = lib('board').getByRole('link', { name: 'Открыть «Платные сервисы»' })
    check(await pay.getAttribute('href') === '/admin/services', 'ссылка — туда, где бюджет пополняют')
    check((await plan()).includes('drafts:fail') && aiLog.calls.length === 2, `в плане у Писателя — крестик, модель не звали: ${await plan()}`)
    check(/^\$0,\d\d из \$10,00$/.test(await textOf(lib('money').locator('b'))) && (await textOf(lib('money-out'))).startsWith('Но кончился общий бюджет ИИ'), `рядом с расходом — почему стоят: «${await textOf(lib('money'))}»`)
    if (SHOTS)
      await page.locator('[data-testid=library]').screenshot({ path: `${SHOTS}/library-shared-budget-1366.png` })
    psql(`DELETE FROM public.ai_settings WHERE key = 'ai_budget';
INSERT INTO public.ai_agent_log (task, status, summary, cost_usd) VALUES ('cleanup', 'done', 'проба: потрачено до края', 9.85);`)

    // 13в) полки «Библиотеки» (23.12.2026): правки прямо с полки — те же, что в карточках ниже, на настоящем сервере
    {
      const LATE = 'толокар детский'
      const RULE = 'Пиши коротко: до трёх абзацев'
      const RULE_2 = 'Пиши коротко: до двух абзацев'
      const shelf = (id, pg = page) => pg.locator(`[data-testid=library-shelf][data-shelf=${id}]`)
      const openShelf = async (id) => {
        await toastsGone()
        await shelf(id).click()
        await page.locator(`[data-testid=library-panel][data-shelf=${id}]`).waitFor({ timeout: 5000 })
      }
      const closeShelf = async (id) => {
        await page.keyboard.press('Escape')
        await lib('panel').waitFor({ state: 'detached', timeout: 5000 })
        check(await shelf(id).evaluate(e => e === document.activeElement), `Esc закрывает полку «${id}», фокус — снова на ней`)
      }
      const inDb = kind => Number(psql(`SELECT count(*) FROM public.ai_knowledge_rules WHERE kind = :'k';`, { k: kind }))
      const plateIs = (id, n) => page.waitForFunction(([id, n]) => document.querySelector(`[data-testid=library-plate][data-shelf=${id}] b`)?.textContent.trim() === n, [id, String(n)], { timeout: 10000 }).then(() => true, () => false)
      /** Уведомление появилось и влезло: заголовок и описание не срезаны */
      const told = async (title, pg = page) => {
        const t = pg.locator('[data-sonner-toast]').filter({ has: pg.locator('[data-title]', { hasText: title }) }).first()
        const shown = await t.waitFor({ timeout: 10000 }).then(() => true, () => false)
        return shown && await t.locator('[data-title], [data-description]').evaluateAll(els => els.every(e => e.scrollHeight <= e.clientHeight + 1 && e.scrollWidth <= e.clientWidth + 1))
      }

      await page.goto(`${BASE}/admin/ai-knowledge`, { waitUntil: 'load' })
      check(await teamSettled(), 'полки: обход закончен')
      const stops0 = inDb('stop')

      // «Запросы из Google» → «Не использовать»
      await openShelf('phrases')
      await lib('phrase').first().waitFor({ timeout: 10000 })
      const groups = await lib('group').evaluateAll(els => els.map(e => `${e.querySelector('span').textContent.trim()}:${e.getAttribute('aria-expanded')}`))
      check(groups.join() === (await entities()).map((e, i) => `${e.name}:${!i}`).join(), `полка «Запросы» — те же разделы, что в карточке ниже, первый раскрыт: ${groups.join(', ')}`)
      const row = lib('phrase').filter({ hasText: LATE })
      await row.getByRole('button', { name: `Не использовать «${LATE}»` }).click()
      check(await told(`«${LATE}» — ИИ больше не увидит`), 'с полки — «Не использовать»: уведомление, не обрезано')
      check(await row.count() === 0 && psql(`SELECT source || '|' || (created_by = :'a') FROM public.ai_knowledge_rules WHERE kind = 'stop' AND text = :'t';`, { a: adminId, t: LATE }) === 'owner|true', 'запрос с полки ушёл, в базе — «Не использовать», убрал владелец')
      check(await plateIs('stops', stops0 + 1) && await page.locator('[data-testid=ak-stop]', { hasText: LATE }).count() === 1, `на табличке — на один больше (${await plate('stops')}), карточка ниже его тоже показала`)
      await lib('tab').filter({ hasText: 'Товары' }).click()
      await lib('phrase').first().waitFor({ timeout: 10000 })
      check((await lib('group').allTextContents()).some(t => t.includes(PRODUCT_NAME)), 'вкладка «Товары» — свои запросы')
      if (SHOTS)
        await page.screenshot({ path: `${SHOTS}/library-phrases-1366.png` })
      await closeShelf('phrases')

      // «Не использовать» → «Вернуть»; у убранного агентом — причина
      await openShelf('stops')
      const first = lib('stop').first()
      check((await textOf(first)).startsWith(`${LATE}убрали вы`) && await lib('stop').count() === stops0 + 1, `полка «Не использовать» — свежие первыми, с причиной: «${await textOf(first)}»`)
      check((await textOf(lib('stop').filter({ hasText: 'на каспи найди' }))).includes('чужой магазин'), 'у убранного агентом — его причина')
      await first.getByRole('button', { name: `Вернуть «${LATE}»` }).click()
      check(await told(`«${LATE}» вернули — ИИ снова его видит`), '«Вернуть» — уведомление, не обрезано')
      check(await plateIs('stops', stops0) && inDb('stop') === stops0 && psql(`SELECT verdict || ':' || checked_by FROM public.ai_knowledge_checks WHERE phrase = :'p';`, { p: LATE }) === 'returned:owner', `вернули — запрос снова в знаниях, агент его не спрячет; на табличке ${await plate('stops')}`)
      if (SHOTS)
        await page.screenshot({ path: `${SHOTS}/library-stops-1366.png` })
      await closeShelf('stops')

      // «Ваши правила»: повтор, добавить, изменить, отмена, удалить со вторым нажатием
      await openShelf('rules')
      check(await lib('rule').count() === 1, 'полка «Ваши правила» — правило из карточки ниже')
      const add = lib('rule-add')
      const fresh = lib('panel').getByLabel('Новое правило')
      await add.click()
      check(await fresh.evaluate(e => e === document.activeElement), '«Добавить правило» — поле открылось, можно сразу писать')
      await fresh.fill('Пиши «толокар», а не «каталка»')
      await add.click()
      check(await told('Такое правило уже есть') && await fresh.inputValue() === 'Пиши «толокар», а не «каталка»' && inDb('rule') === 1, 'повтор правила — «Такое правило уже есть», написанное не пропало')
      failedResponses.splice(0, failedResponses.length, ...failedResponses.filter(r => r !== '409 /api/admin/ai-knowledge/rules'))
      await fresh.fill(RULE)
      await toastsGone()
      await add.click()
      await lib('rule').nth(1).waitFor({ timeout: 10000 })
      check(await textOf(lib('rule').nth(1).locator('> span').first()) === RULE && await fresh.count() === 0 && inDb('rule') === 2 && await plateIs('rules', 2), `правило добавлено, поле закрылось, на табличке ${await plate('rules')}`)
      const field = lib('panel').getByLabel('Правило', { exact: true })
      await lib('panel').getByRole('button', { name: `Изменить правило «${RULE}»` }).click()
      await field.fill('Передумали')
      await lib('panel').getByRole('button', { name: 'Отмена' }).click()
      check(await field.count() === 0 && await textOf(lib('rule').nth(1).locator('> span').first()) === RULE, '«Отмена» — правило прежнее')
      await lib('panel').getByRole('button', { name: `Изменить правило «${RULE}»` }).click()
      check(await field.inputValue() === RULE, 'снова «Изменить» — в поле само правило, а не брошенная правка')
      await field.fill(RULE_2)
      await lib('panel').getByRole('button', { name: 'Сохранить' }).click()
      await field.waitFor({ state: 'detached', timeout: 10000 })
      check(psql(`SELECT text FROM public.ai_knowledge_rules WHERE kind = 'rule' ORDER BY id DESC LIMIT 1;`) === RULE_2 && await textOf(lib('rule').nth(1).locator('> span').first()) === RULE_2, 'правило поправлено — и в базе, и на полке')
      if (SHOTS)
        await page.screenshot({ path: `${SHOTS}/library-rules-1366.png` })
      await lib('panel').getByRole('button', { name: `Удалить правило «${RULE_2}»` }).click()
      const sure = lib('panel').getByRole('button', { name: 'Точно убрать?' })
      check(await sure.count() === 1 && inDb('rule') === 2, 'удалить правило — со вторым нажатием')
      await sure.click()
      check(await plateIs('rules', 1) && inDb('rule') === 1 && await lib('rule').count() === 1, `правило убрано: в базе ${inDb('rule')}, на табличке ${await plate('rules')}`)

      // Ушли по меню с открытой полкой: страница ждёт в KeepAlive, а панель не остаётся поверх чужой
      await page.locator('[data-testid=admin-sidebar] a[href="/admin/products"]').click()
      await page.waitForURL(`${BASE}/admin/products`)
      await page.waitForTimeout(500)
      check(await lib('panel').count() === 0, 'ушли на «Товары» — полка закрылась')
      await page.goBack()
      await lib('board').waitFor({ timeout: 20000 })
      await page.waitForTimeout(500)
      check(await lib('panel').count() === 0, 'вернулись — полка закрыта')

      // Телефон: полка снизу, нажатая — над ней и не под шапкой, кнопки работают
      const small = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, storageState: await ctx.storageState() })
      const p3 = await small.newPage()
      p3.on('console', m => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && !m.text().includes('[nuxt-gtag]') && errors.push(`390: ${m.text()}`))
      await p3.goto(`${BASE}/admin/ai-knowledge`, { waitUntil: 'load' })
      await p3.waitForFunction(() => ['waiting', 'done', 'failed'].includes(document.querySelector('[data-testid=library-board]')?.dataset.mode), null, { timeout: 60000 })
      await shelf('stops', p3).tap()
      const sheet = p3.locator('[data-testid=library-panel]')
      await sheet.waitFor({ timeout: 5000 })
      await p3.waitForTimeout(900)
      const at = await p3.evaluate(() => {
        const box = q => document.querySelector(q).getBoundingClientRect()
        const [s, p, plate] = [box('[data-testid=library-shelf][data-shelf=stops]'), box('[data-testid=library-panel]'), box('[data-testid=library-plate][data-shelf=stops]')]
        const hit = document.elementFromPoint(plate.left + plate.width / 2, plate.top + plate.height / 2)
        return { plate: Math.round(plate.top), shelf: Math.round(s.top), panel: Math.round(p.top), bottom: Math.round(p.bottom), side: document.documentElement.scrollWidth - innerWidth, seen: !!hit && !hit.closest('header') }
      })
      check(at.plate >= 56 && at.plate < at.panel && at.seen && at.bottom <= 845 && at.side <= 0, `телефон: нажатая полка видна над панелью, шапка её не закрывает: ${JSON.stringify(at)}`)
      await sheet.getByRole('button', { name: 'Вернуть «найди на озоне»' }).tap()
      check(await told('«найди на озоне» вернули — ИИ снова его видит', p3) && inDb('stop') === stops0 - 1, 'телефон: «Вернуть» работает, уведомление не обрезано')
      if (SHOTS)
        await p3.screenshot({ path: `${SHOTS}/library-stops-390.png` })
      await p3.locator('.lb-shade').tap({ position: { x: 195, y: 80 } })
      await sheet.waitFor({ state: 'detached', timeout: 5000 })
      check(await sheet.count() === 0, 'телефон: нажали мимо — полка закрылась')
      await small.close()
    }

    // 14) большой сайт: больше 25 000 строк — Google страницами, база — одной транзакцией
    stubState.rows = 'big'
    const t0 = Date.now()
    const big = await api('/api/admin/ai-knowledge/refresh', adminToken, {})
    const bigMs = Date.now() - t0
    const rowsQueries = stubLog.queries.slice(-2)
    check(big.status === 200 && big.json?.phrases === BIG && big.json?.newPhrases === BIG, `25 001 запрос — сохранены все: ${big.status} ${JSON.stringify(big.json)} за ${bigMs} мс`)
    check(rowsQueries.map(x => x.startRow).join() === '0,25000', `к Google — двумя страницами: startRow ${rowsQueries.map(x => x.startRow).join(', ')}`)
    const t1 = Date.now()
    const bigPanel = await api('/api/admin/ai-knowledge', adminToken)
    const panelMs = Date.now() - t1
    const bigProduct = bigPanel.json?.lists?.product?.[0]
    check(bigPanel.status === 200 && bigProduct?.phrases === BIG && bigPanel.text.length < 20_000, `раздел читает все 25 001 строку страницами по 1000, ответ маленький: ${bigProduct?.phrases} запросов, ${bigPanel.text.length} байт, ${panelMs} мс`)
    const bigScope = await api(`/api/admin/ai-knowledge/scope?scope=product&id=${ids.product}`, adminToken)
    check(bigScope.json?.phrases?.length === 1000 && bigScope.json?.total === BIG, `все запросы товара — первые 1000 из ${bigScope.json?.total}`)

    // Полка на большом сайте: сервер отдаёт первую тысячу — так и сказано, а не «все»
    await page.goto(`${BASE}/admin/ai-knowledge`, { waitUntil: 'load' })
    await lib('board').waitFor({ timeout: 30000 })
    await page.waitForFunction(() => document.querySelector('[data-testid=library-board]')?.dataset.mode !== 'loading', null, { timeout: 30000 })
    await toastsGone()
    await page.locator('[data-testid=library-shelf][data-shelf=phrases]').click()
    await lib('phrase').first().waitFor({ timeout: 20000 })
    const more = lib('panel').locator('.lb-more')
    check(await lib('phrase').count() === 40 && await textOf(more) === `Показать первые ${sp(ru(1000))} из ${sp(ru(BIG))}`, `длинный список — 40 строк и «${await textOf(more)}»`)
    await more.click()
    check(await page.waitForFunction(() => document.querySelectorAll('[data-testid=library-phrase]').length === 1000, null, { timeout: 10000 }).then(() => true, () => false), `показать первую тысячу — строк ${await lib('phrase').count()}`)
    await page.keyboard.press('Escape')

    // 15) ключ наружу не уходит
    const leak = [...bodies, ...apiBodies].filter(b => b.includes('PRIVATE KEY') || b.includes('private_key'))
    check(!leak.length, `ответы сайта закрытого ключа не содержат (${leak.length})`)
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
    restoreKnowledge()
    psql(`DELETE FROM public.ai_knowledge_phrases; DELETE FROM public.ai_knowledge_refreshes; DELETE FROM public.ai_knowledge_rules;
DELETE FROM public.ai_knowledge_checks; DELETE FROM public.ai_agent_log; DELETE FROM public.ai_usage_daily;
DELETE FROM public.ai_agent_drafts; DELETE FROM public.product_search_volume; DELETE FROM public.ai_settings WHERE key LIKE '%\\_lease' OR key = 'ai_budget';
DELETE FROM vault.secrets WHERE name IN ('search_console_key', 'ai_key_anthropic');
DO $$ BEGIN IF to_regclass('public.ai_merchant_refreshes') IS NOT NULL THEN DELETE FROM public.ai_merchant_refreshes WHERE true; END IF; END $$;
DELETE FROM public.products WHERE slug IN (:'p', :'k');
DELETE FROM public.brands WHERE slug = :'b';
DELETE FROM public.categories WHERE slug IN (:'c', :'r');`, { p: PRODUCT, k: KEYCAP, b: BRAND, c: CHILD, r: ROOT })
  }
  for (const id of users)
    await fetch(`${SUPA}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: serviceHeaders })
  stub.close()
  aiStub.close()
}
console.log(fails.length ? `\nПРОВАЛОВ: ${fails.length}` : '\nВсё зелёное')
process.exit(fails.length ? 1 : 0)
