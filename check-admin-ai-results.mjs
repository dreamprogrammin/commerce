/**
 * Страж «Результат через 4 недели» (7.12.2026) — агент «Прокачать ИИ», шаг 3:
 * через 4 недели после одобрения агент сравнивает место и клики страницы в
 * Google до и после. Текст, поднявший страницу, — образец для следующих
 * заданий модели, а сама страница 90 дней не переписывается; не помогший —
 * страница снова в очереди.
 *
 * Google — подставной (127.0.0.1:8792), модель — подставная Anthropic
 * (127.0.0.1:8788). Одобренные черновики страж кладёт в базу сам, с датой
 * одобрения 40 дней назад. Всё убирается в finally.
 *
 *   SHOTS=<папка> node check-admin-ai-results.mjs --base=http://localhost:3142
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
  throw new Error('Только локальный стенд: страж заводит пользователей, ключи и пробный каталог')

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
function readBody(req) {
  return new Promise((resolve) => {
    const chunks = []
    req.on('data', c => chunks.push(c))
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
  })
}

// ---------- даты ----------

const DAY = 86_400_000
const almatyDay = at => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Almaty' }).format(at)
const shift = (ymd, n) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10)
const ruDay = ymd => new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${ymd}T00:00:00Z`))
// Одобрены 40 дней назад: окно «после» (3-й–30-й день) уже есть в Search Console (задержка 3 дня)
const DECIDED = new Date(Date.now() - 40 * DAY)
const DECIDED_DAY = almatyDay(DECIDED)
// «Г» одобрен 10 дней назад — ещё не пора
const DECIDED_LATE = new Date(Date.now() - 10 * DAY)

// ---------- пробный каталог ----------

const stamp = Date.now()
const CAT = `probe-ar-${stamp}`
const slugOf = k => `probe-ar-${k}-${stamp}`
const pathOf = k => `/catalog/products/${slugOf(k)}`
/*
 * [ключ, название, до: показы в день, место, клики каждый n-й день; после: то же; одобрен]
 * «А» поднялся (14 → 9), «Б» без изменений, «В» опустился (11 → 13,5), «Г» ждёт.
 */
const PAGES = {
  a: { name: 'Толокар проба результата А', before: [10, 14, 7], after: [12, 9, 3], decided: DECIDED },
  b: { name: 'Толокар проба результата Б', before: [10, 12, 7], after: [10, 12.3, 7], decided: DECIDED },
  c: { name: 'Толокар проба результата В', before: [10, 11, 7], after: [10, 13.5, 7], decided: DECIDED },
  d: { name: 'Толокар проба результата Г', before: [10, 15, 7], after: [10, 8, 7], decided: DECIDED_LATE },
}
// «Содержит адрес» у Google ловит и соседний адрес: у «А» он с первым местом и сотней кликов — в результат попасть не должен
const DECOY = `${pathOf('a')}-2`

// ---------- подставной Google ----------

function serviceKey(email) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })
  return { email, publicKey, pem: privateKey.export({ type: 'pkcs8', format: 'pem' }) }
}
const GOOD = serviceKey('uhti-ar@proba-123456.iam.gserviceaccount.com')
const SITE = 'sc-domain:uhti.kz'
const gsc = { siteQueries: 0, pageQueries: [], fail: false }

function daysBetween(start, end) {
  const out = []
  for (let d = start; d <= end; d = shift(d, 1))
    out.push(d)
  return out
}
function pageRows(path, start, end) {
  const rows = []
  for (const [k, p] of Object.entries(PAGES)) {
    if (!path || !pathOf(k).includes(path))
      continue
    const decidedDay = almatyDay(p.decided)
    for (const date of daysBetween(start, end)) {
      const before = date < decidedDay
      const idx = before ? (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${shift(decidedDay, -28)}T00:00:00Z`)) / DAY : (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${shift(decidedDay, 3)}T00:00:00Z`)) / DAY
      if (!before && idx < 0)
        continue
      const [impressions, position, every] = before ? p.before : p.after
      rows.push({ keys: [date, `https://uhti.kz${pathOf(k)}`], clicks: idx % every === 0 ? 1 : 0, impressions, ctr: 0, position })
    }
  }
  if (DECOY.includes(path) || path === pathOf('a')) {
    for (const date of daysBetween(start, end))
      rows.push({ keys: [date, `https://uhti.kz${DECOY}`], clicks: 5, impressions: 50, ctr: 0.1, position: 1 })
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
    return valid ? send(200, { access_token: `tok-${claims.iss}`, expires_in: 3600, token_type: 'Bearer' }) : send(400, { error: 'invalid_grant' })
  }
  if (req.headers.authorization !== `Bearer tok-${GOOD.email}`)
    return send(401, { error: { code: 401, message: 'UNAUTHENTICATED' } })
  if (url.pathname === '/webmasters/v3/sites')
    return send(200, { siteEntry: [{ siteUrl: SITE, permissionLevel: 'siteRestrictedUser' }] })
  if (url.pathname === `/webmasters/v3/sites/${encodeURIComponent(SITE)}/searchAnalytics/query` && req.method === 'POST') {
    const body = JSON.parse(raw || '{}')
    if (gsc.fail)
      return send(500, { error: { code: 500, message: 'Backend Error' } })
    const dims = body.dimensions?.join()
    if (dims === 'date') {
      gsc.siteQueries++
      // Сайт: по 20 кликов в день; во втором окне — вдвое больше (сезон), «Б» и «В» это не должно сделать «лучше»
      return send(200, { rows: daysBetween(body.startDate, body.endDate).map(date => ({ keys: [date], clicks: date >= DECIDED_DAY ? 40 : 20, impressions: 1000, ctr: 0.02, position: 20 })) })
    }
    if (dims === 'date,page') {
      const f = body.dimensionFilterGroups?.[0]?.filters?.[0]
      gsc.pageQueries.push({ path: f?.expression, op: f?.operator, start: body.startDate, end: body.endDate })
      return send(200, { rows: pageRows(f?.expression, body.startDate, body.endDate) })
    }
    return send(400, { error: { code: 400, message: `unexpected dimensions ${dims}` } })
  }
  send(404, { error: { code: 404, message: 'not found' } })
})

// ---------- подставная модель ----------

const AI_KEY = `sk-ant-proba-${stamp}`
const ai = { calls: [] }
const aiStub = http.createServer(async (req, res) => {
  const send = (code, body) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  const raw = await readBody(req)
  if (req.headers['x-api-key'] !== AI_KEY)
    return send(401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } })
  const { pathname } = new URL(req.url, 'http://x')
  if (req.method === 'GET' && pathname.startsWith('/v1/models/'))
    return send(200, { type: 'model', id: pathname.slice(11), display_name: 'Claude Sonnet 5.5', created_at: '2026-01-01T00:00:00Z', capabilities: { effort: { low: { supported: true } } } })
  if (req.method !== 'POST' || pathname !== '/v1/messages')
    return send(404, { type: 'error', error: { type: 'not_found_error', message: pathname } })
  const body = JSON.parse(raw || '{}')
  const system = Array.isArray(body.system) ? body.system.map(b => b.text).join('\n') : String(body.system ?? '')
  const user = typeof body.messages?.[0]?.content === 'string' ? body.messages[0].content : ''
  const name = /- Название товара \(не менять\): ([^\n]+)/.exec(user)?.[1] ?? '?'
  ai.calls.push({ name, system })
  send(200, { id: `msg_${ai.calls.length}`, type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: JSON.stringify({ description: `<p>${name} — новый текст после проверки</p>`, seo_description: `${name}: толокар для детей от года — купить в Ухтышке с доставкой по Алматы и Казахстану` }) }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 4000, output_tokens: 1000, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 } })
})

const sp = t => (t ?? '').replace(/\s+/g, ' ').trim()
const email = `ar-admin-${stamp}@probe.local`
const users = []
const errors = []
const failedResponses = []
const ids = {}
let started = false

async function main() {
  await new Promise(r => stub.listen(8792, '127.0.0.1', r))
  await new Promise(r => aiStub.listen(8788, '127.0.0.1', r))
  if (psql(`SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ai_agent_drafts' AND column_name = 'result_verdict';`) !== '1')
    throw new Error('На локальной базе нет миграции 20261207120000_ai_agent_results')
  if (psql(`SELECT (SELECT count(*) FROM public.ai_agent_drafts) + (SELECT count(*) FROM public.ai_agent_log) + (SELECT count(*) FROM public.ai_knowledge_refreshes) + (SELECT count(*) FROM public.ai_knowledge_rules) + (SELECT count(*) FROM public.ai_usage_daily) + (SELECT count(*) FROM public.product_search_volume) + (SELECT count(*) FROM vault.secrets WHERE name LIKE 'ai\\_key\\_%' OR name = 'search_console_key') + (SELECT count(*) FROM public.ai_settings WHERE key IN ('ai_budget', 'content_writer_model'));`) !== '0')
    throw new Error('На локальной базе уже есть черновики, журнал агента, знания ИИ, ключи или настройки ИИ — страж их не трогает')
  started = true

  ids.cat = psql(`INSERT INTO public.categories (name, slug, href) VALUES ('Проба результата', :'s', :'h') RETURNING id;`, { s: CAT, h: `/catalog/${CAT}` }).split('\n')[0]
  ids.products = {}
  for (const [k, p] of Object.entries(PAGES))
    ids.products[k] = psql(`INSERT INTO public.products (name, slug, price, category_id, is_active, stock_quantity, description) VALUES (:'n', :'s', 15990, :'c', true, 3, '<p>Новый текст</p>') RETURNING id;`, { n: p.name, s: slugOf(k), c: ids.cat }).split('\n')[0]
  // Одобренные черновики: текст уже на сайте с даты одобрения
  ids.drafts = {}
  for (const [k, p] of Object.entries(PAGES)) {
    ids.drafts[k] = psql(`INSERT INTO public.ai_agent_drafts (page_kind, product_id, page, status, before, after, queries, impressions, position, model, created_at, decided_at, expires_at)
      VALUES ('product', :'p', :'pg', 'approved', '{"description": "<p>Старый текст</p>"}', :'af', :'q', 300, :'pos', 'anthropic/claude-sonnet-5-5', :'at'::timestamptz - interval '1 hour', :'at', :'at'::timestamptz + interval '14 days') RETURNING id;`, {
      p: ids.products[k],
      pg: pathOf(k),
      af: JSON.stringify({ description: `<p>Сработавший текст ${k.toUpperCase()}: толокар для малыша</p>`, seo_description: `SEO ${k.toUpperCase()} — толокар купить` }),
      q: JSON.stringify([{ phrase: `толокар проба ${k}`, impressions: 200, position: p.before[1] }]),
      pos: p.before[1],
      at: p.decided.toISOString(),
    }).split('\n')[0]
  }
  // Запросы последнего обновления: все четыре страницы на 8–25 месте, от 30 показов
  const refresh = psql(`INSERT INTO public.ai_knowledge_refreshes (source, window_start, window_end, phrases, pages, new_phrases) VALUES ('search_console', current_date - 92, current_date - 3, 4, 4, 4) RETURNING id;`).split('\n')[0]
  for (const k of Object.keys(PAGES)) {
    psql(`INSERT INTO public.ai_knowledge_phrases (source, phrase, page, page_kind, product_id, impressions, clicks, position, refresh_id)
      VALUES ('search_console', :'ph', :'pg', 'product', :'p', 200, 2, 12, :'r');`, { ph: `толокар проба ${k}`, pg: pathOf(k), p: ids.products[k], r: refresh })
  }

  const adminId = await createUser(email)
  users.push(adminId)
  makeAdmin(adminId)
  const token = await tokenFor(email)

  // 1) без ключа Search Console — не проверяет, говорит почему; в журнал — один раз за день
  const noKey = await api('/api/admin/ai-agent/drafts', token)
  const r0 = noKey.json?.state?.results
  check(noKey.status === 200 && r0 && r0.checked.length === 0 && r0.waiting === 4 && r0.key === false, `без ключа: проверено ${r0?.checked?.length}, ждут ${r0?.waiting} (4), key ${r0?.key}`)
  check(r0?.nextDay === shift(DECIDED_DAY, 3 + 27 + 3), `ближайшая проверка — ${r0?.nextDay} (ожидалось ${shift(DECIDED_DAY, 33)})`)
  await api('/api/admin/ai-agent/drafts', token)
  check(psql(`SELECT count(*) || '|' || min(summary) FROM public.ai_agent_log WHERE task = 'result';`) === '1|Проверка результата: 3 текста ждут — нет ключа Search Console', `пропуск в журнале один раз: ${psql(`SELECT string_agg(summary, ' / ') FROM public.ai_agent_log WHERE task = 'result';`)}`)
  check(gsc.pageQueries.length === 0, 'к Google без ключа не ходили')

  // 2) ключ есть — проверка трёх, у кого окно «после» кончилось
  psql(`SELECT public.search_console_key_set(:'e', :'k', NULL);`, { e: GOOD.email, k: GOOD.pem.trim() })
  const first = await api('/api/admin/ai-agent/drafts', token)
  const r1 = first.json?.state?.results
  const byName = new Map((r1?.checked ?? []).map(r => [r.name, r]))
  const A = byName.get(PAGES.a.name)
  const B = byName.get(PAGES.b.name)
  const C = byName.get(PAGES.c.name)
  check(r1?.checked?.length === 3 && r1.waiting === 1 && r1.key === true, `проверено ${r1?.checked?.length} (3), ждёт ${r1?.waiting} (1 — «Г», одобрен 10 дней назад)`)
  check(A?.verdict === 'better' && B?.verdict === 'same' && C?.verdict === 'worse', `итоги: А ${A?.verdict}, Б ${B?.verdict}, В ${C?.verdict} (better, same, worse)`)
  check(A?.result.before.position === 14 && A?.result.after.position === 9 && A?.result.before.impressions === 280 && A?.result.after.impressions === 336, `«А»: место ${A?.result.before.position} → ${A?.result.after.position}, показы ${A?.result.before.impressions} → ${A?.result.after.impressions} (соседний адрес с 1-м местом не подмешан)`)
  check(A?.result.before.clicks === 4 && A?.result.after.clicks === 10, `«А»: клики ${A?.result.before.clicks} → ${A?.result.after.clicks} (4 → 10)`)
  check(A?.result.before.start === shift(DECIDED_DAY, -28) && A?.result.before.end === shift(DECIDED_DAY, -1) && A?.result.after.start === shift(DECIDED_DAY, 3) && A?.result.after.end === shift(DECIDED_DAY, 30), `окна «А»: ${A?.result.before.start}–${A?.result.before.end} и ${A?.result.after.start}–${A?.result.after.end}`)
  check(A?.result.site.before.clicks === 560 && A?.result.site.after.clicks === 1120, `сайт за те же окна: ${A?.result.site.before.clicks} → ${A?.result.site.after.clicks} (сезон ×2 — «Б» не «лучше»)`)
  check(gsc.pageQueries.length === 3 && gsc.pageQueries.every(q => q.op === 'contains') && !gsc.pageQueries.some(q => q.path === pathOf('d')) && gsc.siteQueries === 1, `к Google: ${gsc.pageQueries.length} по страницам (без «Г»), ${gsc.siteQueries} по сайту`)
  const logged = psql(`SELECT summary FROM public.ai_agent_log WHERE task = 'result' AND status = 'done';`)
  check(/^Проверено через 4 недели: 3 — поднял страницу — 1, без изменений — 1, страница опустилась — 1\./.test(logged), `журнал: ${logged}`)

  // 3) второе открытие — к Google не ходит, журнал не множится
  const q0 = gsc.pageQueries.length
  await api('/api/admin/ai-agent/drafts', token)
  check(gsc.pageQueries.length === q0 && psql(`SELECT count(*) FROM public.ai_agent_log WHERE task = 'result' AND status = 'done';`) === '1', 'повторное открытие — без новых запросов и записей')

  // 4) очередь: поднятую «А» не трогаем, «Б» и «В» — снова в очереди, «Г» — 4 недели не прошло
  check(first.json?.state?.queue === 2, `в очереди ${first.json?.state?.queue} (2: «Б» и «В»)`)

  // 5) образцы: «А» в задании модели, «Б» и «В» — нет
  psql(`SELECT vault.create_secret(:'k', 'ai_key_anthropic');`, { k: AI_KEY })
  const run = await api('/api/admin/ai-agent/run', token, {})
  const call = ai.calls[0]
  const examples = call?.system.split('ПРИМЕРЫ, КОТОРЫЕ СРАБОТАЛИ')[1]?.split('ЧТО ДЕЛАЕМ')[0] ?? ''
  check(run.json?.made === 1 && [PAGES.b.name, PAGES.c.name].includes(call?.name), `черновик написан: ${run.text.slice(0, 120)} — для «${call?.name}»`)
  check(examples.includes(`«${PAGES.a.name}» — после текста: 14-е место → 9-е место`) && examples.includes('Сработавший текст A: толокар для малыша') && examples.includes('SEO: SEO A — толокар купить') && examples.includes('«толокар проба a»'), `в задании — образец «А»: ${sp(examples).slice(0, 220)}`)
  check(!examples.includes(PAGES.b.name) && !examples.includes(PAGES.c.name), 'не помогшие тексты образцами не идут')

  // 6) страница
  const browser = await chromium.launch()
  try {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 })
    await ctx.addInitScript(() => localStorage.setItem('tg_modal_dismissed_at', String(Date.now())))
    ctx.on('page', (page) => {
      page.on('pageerror', e => page.url().startsWith(BASE) && errors.push(e.message))
      page.on('console', m => m.type() === 'error' && page.url().startsWith(BASE) && !m.text().startsWith('Failed to load resource') && !m.text().includes('[nuxt-gtag]') && errors.push(`${new URL(page.url()).pathname}: ${m.text()}`))
      page.on('response', (r) => {
        if (r.url().startsWith(`${BASE}/api/admin/ai-agent`) && r.status() >= 400)
          failedResponses.push(`${r.status()} ${r.url().replace(BASE, '')}`)
      })
    })
    const page = await ctx.newPage()
    await page.goto(`${BASE}/about`, { waitUntil: 'load', timeout: 120000 })
    await page.waitForFunction(() => document.querySelector('#__nuxt')?.__vue_app__, null, { timeout: 30000 })
    const loginError = await page.evaluate(async ({ email, password }) => {
      const nuxt = document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$nuxt
      const { error } = await nuxt.$supabase.client.auth.signInWithPassword({ email, password })
      return error?.message ?? null
    }, { email, password: PASSWORD })
    if (loginError)
      throw new Error(`вход: ${loginError}`)

    await page.goto(`${BASE}/admin/ai-drafts`, { waitUntil: 'load' })
    const section = page.locator('[data-testid=ad-results]')
    await section.waitFor({ timeout: 30000 })
    const items = section.locator('[data-testid=ad-result]')
    check(await items.count() === 3, `на странице — ${await items.count()} проверенных (3)`)
    const itemA = items.filter({ hasText: PAGES.a.name })
    check(sp(await itemA.locator('[data-testid=ad-result-verdict]').textContent()) === 'Поднял страницу', `«А» — «${sp(await itemA.locator('[data-testid=ad-result-verdict]').textContent())}»`)
    const lineA = sp(await itemA.locator('[data-testid=ad-result-line]').textContent())
    check(lineA === 'место 14 → 9 · клики 4 → 10 · показы 280 → 336 · клики сайта ×2', `строка «А»: ${lineA}`)
    const verdicts = (await items.locator('[data-testid=ad-result-verdict]').allTextContents()).map(sp).sort()
    check(verdicts.join('|') === 'Без изменений|Поднял страницу|Страница опустилась', `итоги на странице: ${verdicts.join(', ')}`)
    const waiting = sp(await section.locator('[data-testid=ad-results-waiting]').textContent())
    check(waiting === `Ждут проверки: 1 · ближайшая — ${ruDay(shift(almatyDay(DECIDED_LATE), 33))}`, `ждут: ${waiting}`)
    check(await section.locator('[data-testid=ad-results-nokey]').count() === 0, 'ключ есть — предупреждения нет')
    if (SHOTS)
      await section.screenshot({ path: `${SHOTS}/ar-1366.png` })

    await page.setViewportSize({ width: 390, height: 844 })
    await page.reload({ waitUntil: 'load' })
    await section.waitFor({ timeout: 30000 })
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    check(overflow <= 0, `телефон: без горизонтальной прокрутки (${overflow})`)
    const narrow = await items.locator('[data-testid=ad-result-line]').evaluateAll(els => Math.max(...els.map(e => e.getBoundingClientRect().right)))
    check(narrow <= 390, `телефон: строка цифр не вылезает за экран (правый край ${Math.round(narrow)})`)
    if (SHOTS)
      await section.screenshot({ path: `${SHOTS}/ar-390.png` })
  }
  finally {
    await browser.close()
  }
  check(errors.length === 0, `ошибок консоли нет${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`)
  check(failedResponses.length === 0, `без ответов с ошибкой${failedResponses.length ? `: ${failedResponses.join(', ')}` : ''}`)
}

try {
  await main()
}
catch (e) {
  console.error(e)
  fails.push(String(e.message ?? e))
}
finally {
  if (started) {
    // Страница дописывает черновик в фоне и после закрытия браузера — ждём, пока сервер отпустит аренду
    for (let i = 0; i < 60 && psql(`SELECT coalesce((SELECT value ->> 'token' FROM public.ai_settings WHERE key = 'ai_agent_draft_lease'), '');`) !== ''; i++)
      await new Promise(r => setTimeout(r, 1000))
    psql(`DELETE FROM public.ai_agent_drafts; DELETE FROM public.ai_agent_log; DELETE FROM public.ai_usage_daily;
DELETE FROM public.ai_knowledge_phrases; DELETE FROM public.ai_knowledge_refreshes; DELETE FROM public.ai_knowledge_rules;
DELETE FROM vault.secrets WHERE name IN ('ai_key_anthropic', 'search_console_key'); DELETE FROM public.product_search_volume; DELETE FROM public.ai_settings WHERE key = 'ai_agent_draft_lease';
DELETE FROM public.products WHERE slug LIKE :'p';
DELETE FROM public.categories WHERE slug = :'c';`, { p: `probe-ar-%-${stamp}`, c: CAT })
  }
  for (const id of users)
    await fetch(`${SUPA}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: serviceHeaders })
  stub.close()
  aiStub.close()
}
console.log(fails.length ? `\nПРОВАЛОВ: ${fails.length}` : '\nВсё зелёное')
process.exit(fails.length ? 1 : 0)
