/**
 * Страж карточки «Сайт в Google» на «Умном закупе» (2.12.2026). Владелец: «в
 * серч консоли если клики по страницам можно примерно по ним делать ориентир
 * а также прокачивать сео». Google — подставной (127.0.0.1:8792): ключи
 * сервисного аккаунта страж создаёт сам (RSA), заглушка проверяет подпись
 * JWT их открытыми ключами. Настоящего ключа страж не видит.
 * «Без миграции» (так карточка выглядит на превью до APPLY) — функции ключа
 * на время прячутся переименованием и возвращаются в finally.
 *
 *   sg docker -c "SHOTS=<папка> node check-admin-search-console.mjs --base=http://localhost:3142"
 *   (сервер — с SEARCH_CONSOLE_STUB_URL=http://127.0.0.1:8792)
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
  throw new Error('Только локальный стенд: страж заводит пользователей и ключ в Vault')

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

/* База без миграции 20261202120000 — как превью на боевой базе до APPLY:
   функции ключа прячутся переименованием; возврат — по суффиксу, что бы ни
   случилось посередине */
const SC_FUNCS = `SELECT p.oid::regprocedure AS f, p.proname AS name FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname ~`
function hideKeyFunctions() {
  psql(`DO $$ DECLARE r record; BEGIN
  FOR r IN ${SC_FUNCS} '^search_console_key_(get|set|status|delete)$' LOOP
    EXECUTE format('ALTER FUNCTION %s RENAME TO %I', r.f, r.name || '__sc_hidden');
  END LOOP; END $$;
NOTIFY pgrst, 'reload schema';`)
}
function restoreKeyFunctions() {
  psql(`DO $$ DECLARE r record; BEGIN
  FOR r IN ${SC_FUNCS} '^search_console_key_(get|set|status|delete)__sc_hidden$' LOOP
    EXECUTE format('ALTER FUNCTION %s RENAME TO %I', r.f, regexp_replace(r.name, '__sc_hidden$', ''));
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
    if ((await api('/api/admin/search-console', token)).json?.state === state)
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

// ---------- ключи сервисного аккаунта ----------

function serviceKey(email) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' })
  return { email, publicKey, file: JSON.stringify({ type: 'service_account', project_id: 'proba-123456', private_key_id: 'x', private_key: pem, client_email: email, token_uri: 'https://oauth2.googleapis.com/token' }, null, 2) }
}
const GOOD = serviceKey('uhti-sc@proba-123456.iam.gserviceaccount.com')
const DISABLED = serviceKey('disabled@proba-123456.iam.gserviceaccount.com')
const REVOKED = serviceKey('revoked@proba-123456.iam.gserviceaccount.com')
const REGISTERED = new Map([[GOOD.email, GOOD], [DISABLED.email, DISABLED]])

// ---------- подставной Google ----------

const SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly'
const SITE = 'sc-domain:uhti.kz'
function day(d, n = 0) {
  const x = new Date(`${d}T00:00:00Z`)
  x.setUTCDate(x.getUTCDate() + n)
  return x.toISOString().slice(0, 10)
}
// Последний день с данными — три дня назад, как у Google
const LAST = day(new Date().toISOString().slice(0, 10), -3)
const dayRow = d => ({ keys: [d], clicks: 2, impressions: 100 + (Number(d.slice(8)) % 5) * 10, ctr: 0, position: 12 })
function totalsOf(from, to) {
  let clicks = 0
  let impressions = 0
  for (let d = from; d <= to; d = day(d, 1)) {
    clicks += dayRow(d).clicks
    impressions += dayRow(d).impressions
  }
  return { clicks, impressions }
}

const stubState = { access: false, failQueries: false }
const stubLog = { scopes: [], badSignatures: 0, pageQueries: [] }
let slugs = null
const url = p => `https://uhti.kz${p}`
function pageRows(mult) {
  const r = (u, clicks, impressions, position) => ({ keys: [u], clicks, impressions: impressions * mult, ctr: 0, position })
  return [
    r(url('/brand/lego'), 4, 719, 16.4),
    r(url('/catalog/kiddy/tolokar'), 4, 704, 7.4),
    r(url('/catalog/girls'), 0, 482, 11.0),
    r(url('/'), 4, 348, 16.3),
    r(url(`/catalog/products/${slugs.ok}`), 0, 111, 4.8),
    r(`http://uhti.kz/catalog/products/${slugs.ok}/`, 1, 9, 4.8),
    r(url(`/catalog/products/${slugs.low}`), 3, 109, 9.9),
    r(url('/catalog/constructors-root/konstruktory-malchikam/brand/sluban'), 0, 76, 11.9),
    r(url('/catalog/new'), 0, 30, 15),
    r(url(`/catalog/products/${slugs.zero}`), 0, 12, 14),
    r(url(`/catalog/products/${slugs.gone}`), 9, 500, 2),
    r(url('/brand/cada'), 5, 96, 3.9),
    r(url('/brand/far'), 0, 500, 25),
    r('https://example.com/catalog/girls', 50, 5000, 5),
  ]
}

function readBody(req) {
  return new Promise((resolve) => {
    let b = ''
    req.on('data', c => b += c)
    req.on('end', () => resolve(b))
  })
}
const stub = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x')
  const send = (code, body) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  const raw = await readBody(req)
  if (u.pathname === '/token' && req.method === 'POST') {
    const assertion = new URLSearchParams(raw).get('assertion') ?? ''
    const [h, c, s] = assertion.split('.')
    let claims = {}
    try {
      claims = JSON.parse(Buffer.from(c ?? '', 'base64url').toString())
    }
    catch {}
    const key = REGISTERED.get(claims.iss)
    const valid = !!key && crypto.verify('RSA-SHA256', Buffer.from(`${h}.${c}`), key.publicKey, Buffer.from(s ?? '', 'base64url'))
    if (!valid) {
      stubLog.badSignatures += 1
      return send(400, { error: 'invalid_grant', error_description: 'Invalid JWT Signature.' })
    }
    stubLog.scopes.push(claims.scope)
    if (claims.scope !== SCOPE)
      return send(400, { error: 'invalid_scope' })
    return send(200, { access_token: `tok-${claims.iss}`, expires_in: 3600, token_type: 'Bearer' })
  }
  const email = (req.headers.authorization ?? '').replace(/^Bearer tok-/, '')
  if (!REGISTERED.has(email))
    return send(401, { error: { code: 401, message: 'Request had invalid authentication credentials.', status: 'UNAUTHENTICATED' } })
  if (email === DISABLED.email)
    return send(403, { error: { code: 403, message: 'Google Search Console API has not been used in project 123456 before or it is disabled.', status: 'PERMISSION_DENIED', details: [{ reason: 'SERVICE_DISABLED' }] } })
  if (u.pathname === '/webmasters/v3/sites' && req.method === 'GET')
    return send(200, { siteEntry: [{ siteUrl: 'https://other.kz/', permissionLevel: 'siteOwner' }, ...(stubState.access ? [{ siteUrl: SITE, permissionLevel: 'siteRestrictedUser' }] : [])] })
  if (u.pathname === `/webmasters/v3/sites/${encodeURIComponent(SITE)}/searchAnalytics/query` && req.method === 'POST') {
    if (!stubState.access)
      return send(403, { error: { code: 403, message: `User does not have sufficient permission for site '${SITE}'.`, status: 'PERMISSION_DENIED' } })
    if (stubState.failQueries)
      return send(500, { error: { code: 500, message: 'Backend Error', status: 'INTERNAL' } })
    const q = JSON.parse(raw || '{}')
    if (q.dimensions?.join() === 'date') {
      const rows = []
      for (let d = q.startDate; d <= q.endDate && d <= LAST; d = day(d, 1))
        rows.push(dayRow(d))
      return send(200, { rows, responseAggregationType: 'byProperty' })
    }
    if (q.dimensions?.join() === 'page') {
      stubLog.pageQueries.push(q)
      const days = Math.round((Date.parse(q.endDate) - Date.parse(q.startDate)) / 86400000) + 1
      return send(200, { rows: pageRows(days > 28 ? 3 : 1), responseAggregationType: 'byPage' })
    }
    return send(400, { error: { code: 400, message: 'unexpected dimensions' } })
  }
  send(404, { error: { code: 404, message: 'not found' } })
})

const stamp = Date.now()
const emails = { admin: `sc-admin-${stamp}@probe.local`, buyer: `sc-buyer-${stamp}@probe.local` }
const users = []
const errors = []
const failedResponses = []
const apiBodies = []
let started = false

const sp = t => (t ?? '').replace(/\s+/g, ' ').trim()
const ru = n => n.toLocaleString('ru-RU')
function plural(n, one, few, many) {
  const a = Math.abs(n) % 100
  const l = a % 10
  return a > 10 && a < 20 ? many : l > 1 && l < 5 ? few : l === 1 ? one : many
}
const clicks = n => `${ru(n)} ${plural(n, 'клик', 'клика', 'кликов')}`
const shows = n => `${ru(n)} ${plural(n, 'показ', 'показа', 'показов')}`
const dm = d => new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`))

async function main() {
  await new Promise(r => stub.listen(8792, '127.0.0.1', r))
  restoreKeyFunctions() // прошлый прогон, убитый посередине, мог оставить их спрятанными
  if (psql(`SELECT to_regprocedure('public.search_console_key_status()') IS NOT NULL;`) !== 't')
    throw new Error('На локальной базе нет миграции 20261202120000_search_console_key')
  if (psql(`SELECT count(*) FROM vault.secrets WHERE name = 'search_console_key';`) !== '0')
    throw new Error('На локальной базе уже есть ключ Search Console — страж его не трогает')
  started = true

  // Товары для списка: у порога, без остатка, с запасом; четвёртый — удалённый (его нет среди активных)
  const pick = where => psql(`SELECT id || '|' || slug || '|' || trim(name) || '|' || stock_quantity FROM products WHERE slug IS NOT NULL AND ${where} ORDER BY slug LIMIT 1;`).split('|')
  const low = pick('is_active AND stock_quantity > 0 AND stock_quantity <= min_stock_level')
  const zero = pick('is_active AND stock_quantity <= 0')
  const ok = pick('is_active AND stock_quantity > min_stock_level + 3')
  if ([low, zero, ok].some(p => p.length < 4))
    throw new Error('в локальной базе не нашлось товаров для проверки')
  slugs = { low: low[1], zero: zero[1], ok: ok[1], gone: 'udalyonnyy-tovar-sc-proba' }
  const brandLego = psql(`SELECT id FROM brands WHERE slug = 'lego';`)
  const catNames = Object.fromEntries(psql(`SELECT slug || '|' || trim(name) FROM categories WHERE slug IN ('tolokar', 'girls', 'konstruktory-malchikam');`).split('\n').map(l => l.split('|')))
  const sluban = psql(`SELECT trim(name) FROM brands WHERE slug = 'sluban';`)

  const adminId = await createUser(emails.admin)
  const buyerId = await createUser(emails.buyer)
  users.push(adminId, buyerId)
  makeAdmin(adminId)
  const adminToken = await tokenFor(emails.admin)
  const buyerToken = await tokenFor(emails.buyer)

  // 1) доступ и разбор файла — без похода в Google
  check((await api('/api/admin/search-console', buyerToken)).status === 403, 'карточка покупателю — 403')
  check((await api('/api/admin/search-console', null)).status === 401, 'карточка без входа — 401')
  check((await api('/api/admin/search-console/key', buyerToken, { file: GOOD.file })).status === 403, 'ключ покупателю — 403')
  check((await api('/api/admin/search-console', adminToken)).json?.state === 'no-key', 'без ключа — no-key')
  const notJson = await api('/api/admin/search-console/key', adminToken, { file: 'не json' })
  check(notJson.status === 400 && /не JSON-файл ключа/.test(notJson.json?.message ?? ''), `не JSON — «${notJson.json?.message}»`)
  const oauth = await api('/api/admin/search-console/key', adminToken, { file: JSON.stringify({ installed: { client_id: 'x.apps.googleusercontent.com' } }) })
  check(oauth.status === 400 && /OAuth-клиента/.test(oauth.json?.message ?? ''), `ключ OAuth-клиента — «${oauth.json?.message}»`)
  const revoked = await api('/api/admin/search-console/key', adminToken, { file: REVOKED.file })
  check(revoked.status === 400 && (revoked.json?.message ?? '').startsWith('Google не принял ключ'), `отозванный ключ — «${revoked.json?.message}»`)
  check(stubLog.badSignatures === 1, 'отозванный ключ проверен у (подставного) Google')
  check(psql(`SELECT count(*) FROM vault.secrets WHERE name = 'search_console_key';`) === '0', 'непринятый ключ в Vault не попал')

  const browser = await chromium.launch()
  try {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 })
    await ctx.addInitScript(() => localStorage.setItem('tg_modal_dismissed_at', String(Date.now())))
    ctx.on('page', (page) => {
      page.on('pageerror', e => page.url().startsWith(BASE) && errors.push(e.message))
      page.on('console', m => m.type() === 'error' && page.url().startsWith(BASE) && !m.text().startsWith('Failed to load resource') && !m.text().includes('[nuxt-gtag]') && errors.push(m.text()))
      page.on('response', async (r) => {
        if (!r.url().startsWith(`${BASE}/api/`))
          return
        if (r.status() >= 400)
          failedResponses.push(`${r.status()} ${r.url().replace(BASE, '')}`)
        apiBodies.push(await r.text().catch(() => ''))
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

    const card = page.locator('[data-testid=sc-card]')
    const toast = title => page.locator('[data-sonner-toast] [data-title]').filter({ hasText: new RegExp(`^${title}$`) })

    // 1б) миграции ещё нет — так превью на боевой базе до APPLY: карточка говорит об этом, остальной дашборд работает
    hideKeyFunctions()
    try {
      if (psql(`SELECT to_regprocedure('public.search_console_key_get()') IS NULL AND to_regprocedure('public.search_console_key_set(text, text, uuid)') IS NULL;`) !== 't')
        throw new Error('функции ключа не спрятались — API не зову')
      check(await waitState(adminToken, 'not-installed'), 'без миграции — not-installed')
      const setEarly = await api('/api/admin/search-console/key', adminToken, { file: GOOD.file })
      check(setEarly.status === 409 && (setEarly.json?.message ?? '').startsWith('Сначала миграция'), `ключ без миграции — 409 «${setEarly.json?.message}»`)
      const delEarly = await api('/api/admin/search-console/key', adminToken, undefined, 'DELETE')
      check(delEarly.status === 409, `убрать ключ без миграции — 409 (${delEarly.status})`)
      await page.goto(`${BASE}/admin/purchasing`, { waitUntil: 'networkidle' })
      const note = card.locator('[data-testid=sc-not-installed]')
      await note.waitFor({ timeout: 30000 })
      check(sp(await note.textContent()).startsWith('Появится после миграции 20261202120000'), `без миграции: «${sp(await note.textContent())}»`)
      check(await card.locator('[data-testid=sc-key-form]').count() === 0, 'без миграции формы ключа нет')
      check(await page.locator('[data-testid=steps-card]').isVisible(), 'без миграции остальной дашборд на месте')
    }
    finally {
      restoreKeyFunctions()
    }
    check(await waitState(adminToken, 'no-key'), 'функции вернулись — no-key')

    // 2) без ключа — форма с тем, где его взять
    await page.goto(`${BASE}/admin/purchasing`, { waitUntil: 'networkidle' })
    await card.locator('[data-testid=sc-key-form]').waitFor({ timeout: 30000 })
    check(await card.locator('[data-testid=sc-key-form] a[href="https://console.cloud.google.com/iam-admin/serviceaccounts"]').count() === 1, 'без ключа: форма со ссылкой на сервисные аккаунты Google Cloud')
    check(await page.locator('[data-testid=steps-card]').isVisible(), 'остальной дашборд на месте')

    // 3) ключ без доступа к сайту — принят, карточка говорит, какой адрес добавить
    await card.locator('[data-testid=sc-key-file]').setInputFiles({ name: 'proba-123456-key.json', mimeType: 'application/json', buffer: Buffer.from(GOOD.file) })
    await toast('Ключ принят, но Google пока не пускает к сайту').waitFor({ timeout: 20000 })
    await card.locator('[data-testid=sc-no-access]').waitFor({ timeout: 20000 })
    check(psql(`SELECT decrypted_secret::jsonb ->> 'client_email' FROM vault.decrypted_secrets WHERE name = 'search_console_key';`) === GOOD.email, 'ключ в Vault — адрес из файла')
    check(sp(await card.locator('[data-testid=sc-no-access-message]').textContent()) === `У ${GOOD.email} нет доступа к uhti.kz в Search Console`, `без доступа: «${sp(await card.locator('[data-testid=sc-no-access-message]').textContent())}»`)
    check(sp(await card.locator('[data-testid=sc-email]').textContent()) === GOOD.email, 'адрес, который добавить в Search Console, — на виду')
    check(stubLog.scopes.length > 0 && stubLog.scopes.every(s => s === SCOPE), `вход по ключу — только чтение Search Console (${[...new Set(stubLog.scopes)].join(', ')})`)
    if (SHOTS)
      await card.screenshot({ path: `${SHOTS}/sc-no-access-1366.png` })

    // 4) доступ дали — «Проверить снова», цифры
    stubState.access = true
    await card.locator('[data-testid=sc-recheck]').click()
    await card.locator('[data-testid=sc-products]').waitFor({ timeout: 20000 })
    const start = day(LAST, -27)
    const t = totalsOf(start, LAST)
    const prev = totalsOf(day(start, -28), day(start, -1))
    check(sp(await card.locator('[data-testid=sc-summary]').textContent()) === sp(`${dm(start)} — ${dm(LAST)}: ${clicks(t.clicks)}, ${shows(t.impressions)}`), `итог за 4 недели: «${sp(await card.locator('[data-testid=sc-summary]').textContent())}»`)
    check(sp(await card.locator('[data-testid=sc-prev]').textContent()) === sp(`4 недели до этого — ${clicks(prev.clicks)}, ${shows(prev.impressions)}`), `прошлое окно: «${sp(await card.locator('[data-testid=sc-prev]').textContent())}»`)
    const q28 = stubLog.pageQueries.at(-1)
    check(q28?.startDate === start && q28?.endDate === LAST && q28?.type === 'web', `страницы — за окно по последний день с данными (${q28?.startDate} … ${q28?.endDate})`)

    const products = await card.locator('[data-testid=sc-product]').evaluateAll(els => els.map(e => ({
      name: e.querySelector('[data-testid=sc-product-name]').textContent.trim(),
      href: e.querySelector('[data-testid=sc-product-name]').getAttribute('href'),
      shows: e.querySelector('[data-testid=sc-product-impressions]').textContent.replace(/\s+/g, ' ').trim(),
      stock: e.querySelector('[data-testid=sc-product-stock]').textContent.trim(),
      chip: e.querySelector('[data-testid=sc-product-chip]')?.textContent.trim() ?? null,
    })))
    check(products.length === 3, `товаров в списке — 3, удалённый товар и чужой сайт не идут (${products.length})`)
    check(products[0]?.name === ok[2] && products[0]?.shows.startsWith('120 показов') && products[0]?.chip === null, `первым — товар с запасом, http и «/» сложены: ${JSON.stringify(products[0])}`)
    check(products[1]?.name === low[2] && products[1]?.shows.startsWith('109 показов') && products[1]?.chip === 'у порога' && products[1]?.stock === `${low[3]} шт.`, `второй — у порога: ${JSON.stringify(products[1])}`)
    check(products[2]?.name === zero[2] && products[2]?.chip === 'нет на складе' && products[2]?.stock === '0 шт.', `третий — нет на складе: ${JSON.stringify(products[2])}`)
    check(products[1]?.href === `/admin/products/${low[0]}`, 'товар — ссылкой на карточку в админке')

    const pages = await card.locator('[data-testid=sc-page]').evaluateAll(els => els.map(e => ({
      title: e.querySelector('[data-testid=sc-page-title]').textContent.trim(),
      href: e.querySelector('[data-testid=sc-page-title]').getAttribute('href'),
      kind: e.querySelector('[data-testid=sc-page-kind]').textContent.trim(),
      admin: e.querySelector('[data-testid=sc-page-admin]')?.getAttribute('href') ?? null,
      meta: e.querySelector('[data-testid=sc-page-meta]').textContent.replace(/\s+/g, ' ').trim(),
    })))
    const titles = pages.map(p => `${p.title} (${p.kind})`)
    check(titles.join(' | ') === [
      'LEGO (Бренд)',
      `${catNames.tolokar} (Раздел)`,
      `${catNames.girls} (Раздел)`,
      'Главная (Главная)',
      `${ok[2]} (Товар)`,
      `${low[2]} (Товар)`,
      `${catNames['konstruktory-malchikam']} · ${sluban} (Раздел и бренд)`,
      '/catalog/new (Страница)',
    ].join(' | '), `у порога — с 4-го по 20-е место, по показам, не больше 8: ${titles.join(' | ')}`)
    check(pages[0]?.meta === '16-е место, 2-я страница · 719 показов · 4 клика' && pages[1]?.meta === '7-е место · 704 показа · 4 клика', `места и цифры: «${pages[0]?.meta}», «${pages[1]?.meta}»`)
    check(pages[0]?.admin === `/admin/brands/${brandLego}` && pages[0]?.href === 'https://uhti.kz/brand/lego', 'бренд — «Править» в админке и ссылка на страницу сайта')
    check(pages[3]?.href === 'https://uhti.kz' && pages[3]?.admin === null, 'главная — ссылкой на сайт, без «Править»')
    if (SHOTS) {
      await card.screenshot({ path: `${SHOTS}/sc-1366.png` })
      await page.screenshot({ path: `${SHOTS}/sc-dashboard-1366.png`, fullPage: true })
    }

    // 5) три месяца
    await card.locator('[data-testid=sc-days] button', { hasText: '3 месяца' }).click()
    await page.waitForFunction(() => document.querySelector('[data-testid=sc-prev]')?.textContent.includes('3 месяца до этого'), null, { timeout: 20000 })
    const start90 = day(LAST, -89)
    const t90 = totalsOf(start90, LAST)
    check(sp(await card.locator('[data-testid=sc-summary]').textContent()) === sp(`${dm(start90)} — ${dm(LAST)}: ${clicks(t90.clicks)}, ${shows(t90.impressions)}`), `итог за 3 месяца: «${sp(await card.locator('[data-testid=sc-summary]').textContent())}»`)
    check(stubLog.pageQueries.at(-1)?.startDate === start90, 'страницы за 3 месяца — с начала окна')
    check(sp(await card.locator('[data-testid=sc-product-impressions]').first().textContent()).startsWith('360 показов'), `цифры товаров — за 3 месяца: «${sp(await card.locator('[data-testid=sc-product-impressions]').first().textContent())}»`)

    // 6) выключенный API в проекте ключа — что включить
    await card.locator('[data-testid=sc-key-change]').click()
    await card.locator('[data-testid=sc-key-file]').setInputFiles({ name: 'disabled.json', mimeType: 'application/json', buffer: Buffer.from(DISABLED.file) })
    await card.locator('[data-testid=sc-no-access]').waitFor({ timeout: 20000 })
    check(sp(await card.locator('[data-testid=sc-no-access-message]').textContent()).startsWith('В проекте Google Cloud этого ключа выключен Search Console API'), `выключенный API: «${sp(await card.locator('[data-testid=sc-no-access-message]').textContent()).slice(0, 80)}»`)
    check(await card.locator('[data-testid=sc-email]').count() === 0, 'выключенный API — без совета добавить пользователя')

    // 7) Google сбоит — ошибка с «Повторить», дашборд живой
    stubState.failQueries = true
    await card.locator('[data-testid=sc-key-change]').click()
    await card.locator('[data-testid=sc-key-file]').setInputFiles({ name: 'good.json', mimeType: 'application/json', buffer: Buffer.from(GOOD.file) })
    await toast('Ключ принят').waitFor({ timeout: 20000 })
    await card.locator('[data-testid=sc-error]').waitFor({ timeout: 20000 })
    check(sp(await card.locator('[data-testid=sc-error]').textContent()).startsWith('Search Console ответил 500: Backend Error'), `сбой Google: «${sp(await card.locator('[data-testid=sc-error]').textContent()).slice(0, 60)}»`)
    check(await page.locator('[data-testid=steps-card]').isVisible(), 'сбой Google дашборд не роняет')
    stubState.failQueries = false
    await card.locator('[data-testid=sc-error] button').click()
    await card.locator('[data-testid=sc-products]').waitFor({ timeout: 20000 })
    check(await card.locator('[data-testid=sc-product]').count() === 3, '«Повторить» — цифры на месте')

    // 8) ключ наружу не уходит
    const leak = [...bodies, ...apiBodies].filter(b => b.includes('PRIVATE KEY') || b.includes('private_key'))
    check(!leak.length, `ответы сайта закрытого ключа не содержат (${leak.length})`)

    // 9) телефон
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, storageState: await ctx.storageState() })
    const p2 = await phone.newPage()
    p2.on('console', m => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && !m.text().includes('[nuxt-gtag]') && errors.push(`390: ${m.text()}`))
    await p2.goto(`${BASE}/admin/purchasing`, { waitUntil: 'networkidle' })
    const card2 = p2.locator('[data-testid=sc-card]')
    await card2.locator('[data-testid=sc-products]').waitFor({ timeout: 30000 })
    const overflow = await p2.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    check(overflow <= 0, `телефон: без горизонтальной прокрутки (${overflow})`)
    const clipped = await card2.locator('[data-testid=sc-product-stock], [data-testid=sc-product-chip], [data-testid=sc-page-meta]').evaluateAll(els => els.filter(e => e.scrollWidth > e.clientWidth + 1).length)
    check(clipped === 0, `телефон: остаток, пометки и места не срезаны (${clipped})`)
    const rowFits = await card2.locator('[data-testid=sc-product]').first().evaluate((row) => {
      const r = row.getBoundingClientRect()
      return [...row.querySelectorAll('*')].every((c) => {
        const b = c.getBoundingClientRect()
        return !b.width || (b.left >= r.left - 1 && b.right <= r.right + 1)
      })
    })
    check(rowFits, 'телефон: строка товара не вылезает за карточку')
    if (SHOTS)
      await card2.screenshot({ path: `${SHOTS}/sc-390.png` })
    await phone.close()

    // 10) убрать ключ
    await card.locator('[data-testid=sc-key-remove]').click()
    check(sp(await card.locator('[data-testid=sc-key-remove]').textContent()) === 'Точно убрать?', 'удаление — со вторым нажатием')
    await card.locator('[data-testid=sc-key-remove]').click()
    await card.locator('[data-testid=sc-key-form]').waitFor({ timeout: 20000 })
    check(psql(`SELECT count(*) FROM vault.secrets WHERE name = 'search_console_key';`) === '0', 'ключ убран из Vault')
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
    restoreKeyFunctions()
    psql(`DELETE FROM vault.secrets WHERE name = 'search_console_key';`)
  }
  for (const id of users)
    await fetch(`${SUPA}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: serviceHeaders })
  stub.close()
}
console.log(fails.length ? `\nПРОВАЛОВ: ${fails.length}` : '\nВсё зелёное')
process.exit(fails.length ? 1 : 0)
