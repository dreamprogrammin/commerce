/**
 * Страж выдачи Google на «Товарах поставщиков» (13.12.2026). Владелец про
 * робота-собаку: «клиент не ищет так… подключить агентов через внешние
 * сервисы и видеть реальный результат и писать SEO-текст реальный». Оценщик
 * закупа смотрит у DataForSEO выдачу Google по ходовым запросам разбора ИИ
 * (до 10 в день, от 100 поисков), владелец — любую кнопкой на карточке;
 * Описатель пишет текст с блоком ВЫДАЧА GOOGLE (utils/serpCheck.ts).
 *
 * Пробные — поставщик, канал, четыре поста, фразы спроса, ключ DataForSEO и
 * ключ модели. DataForSEO (localhost:8790) и модель Anthropic (127.0.0.1:8788) —
 * подставные: ловят запросы. Всё убирается в finally.
 *
 *   SHOTS=<папка> node check-admin-offer-serp.mjs --base=http://localhost:3142
 *   (сервер — с DATAFORSEO_STUB_URL=http://localhost:8790 и AI_STUB_URL=http://127.0.0.1:8788)
 */
import { Buffer } from 'node:buffer'
import { execFileSync } from 'node:child_process'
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
const AI_KEY = `sk-ant-api03-PROBEserp${'x'.repeat(24)}Q7zX`
const DFS = { login: 'probe-serp@example.com', password: 'probe-serp-password' }
const STAMP = Date.now()
const DOG = 'робот собака проба'
const UMBRELLA = 'детский зонт проба'
const DOLL = 'кукла пупс проба'
const CAR = 'машинка проба'
// Фразы спроса стража — убираются по этому списку
const KEYWORDS = [DOG, UMBRELLA, DOLL]

if (!/localhost|127\.0\.0\.1/.test(BASE))
  throw new Error('Только локальный стенд: страж заводит пользователей, ключи в Vault и пробный закуп')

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
const one = (sql, vars) => psql(sql, vars).split('\n')[0]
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
async function api(path, token, body) {
  const res = await fetch(`${BASE}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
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
const sp = t => (t ?? '').replace(/\s+/g, ' ').trim()

// ---------- заглушка DataForSEO: выдача Google ----------

function organic(rank, domain, title, path = `/page-${rank}`, extra = {}) {
  return { type: 'organic', rank_group: rank, rank_absolute: rank + 1, position: 'left', domain, title, url: `https://${domain}${path}`, description: '', ...extra }
}
const SERPS = {
  [DOG]: [
    { type: 'paid', rank_group: 1, domain: 'ads.example.kz', title: 'Реклама', url: 'https://ads.example.kz' },
    organic(1, 'kaspi.kz', 'Робот-собака на радиоуправлении — купить в Алматы', '/shop/c/robots/'),
    { type: 'people_also_ask', rank_group: 1, items: [{ type: 'people_also_ask_element', title: 'Сколько стоит робот собака?' }, { type: 'people_also_ask_element', title: 'Как включить робота собаку?' }] },
    organic(2, 'www.youtube.com', 'Робот собака — обзор и распаковка'),
    organic(3, 'robotoys.kz', 'Интерактивная собака-робот', '/product/dog-1'),
    organic(4, 'uhti.kz', 'S-Cyber Dog — робот-собака', '/catalog/products/s-cyber-dog'),
    organic(5, 'blog.example.kz', 'Как выбрать робота для ребёнка', '/stati/kak-vybrat'),
    organic(6, 'toys-shop.kz', 'Собака робот', '/dog', { price: { current: 6500, currency: 'KZT' } }),
    organic(7, 'ozon.kz', 'Робот собака', '/category/roboty/'),
    organic(8, 'ru.wikipedia.org', 'Робот-собака — Википедия'),
    organic(9, 'kaspi.kz', 'Робот собака Essa Toys', '/shop/p/essa-1/'),
    organic(10, 'detskiy.kz', 'Робот собака на пульте: цена в Алматы', '/robot-sobaka'),
    { type: 'related_searches', rank_group: 1, items: ['робот собака на пульте', 'робот собака интерактивная', 'робот собака купить', 'робот собака цена'] },
  ],
  // Магазинов мало — ищут, чтобы узнать
  [UMBRELLA]: [
    organic(1, 'www.youtube.com', 'Детский зонт своими руками'),
    organic(2, 'kaspi.kz', 'Зонт детский — купить', '/shop/c/umbrellas/'),
    organic(3, 'mama.example.kz', 'Как выбрать зонт ребёнку', '/stati/zont'),
    organic(4, 'ru.wikipedia.org', 'Зонт — Википедия'),
    organic(5, 'otvet.mail.ru', 'Какой зонт купить ребёнку?'),
    organic(6, 'dzen.ru', 'Пять зонтов для детей'),
    organic(7, 'ozon.kz', 'Зонты детские', '/category/zonty/'),
    organic(8, 'pikabu.ru', 'Зонт и дождь'),
    organic(9, 'forum.example.kz', 'Зонт в садик — нужен?', '/t/123'),
    organic(10, 'news.example.kz', 'Осенние дожди в Алматы', '/news/1'),
  ],
  [DOLL]: [
    organic(1, 'kaspi.kz', 'Кукла пупс — купить', '/shop/c/dolls/'),
    organic(2, 'wildberries.kz', 'Пупс', '/catalog/123/detail.aspx'),
    organic(3, 'www.youtube.com', 'Пупс — обзор'),
    { type: 'related_searches', rank_group: 1, items: ['кукла пупс для девочек'] },
  ],
}
const dfs = { serp: [], other: [] }
const dfsStub = http.createServer((req, res) => {
  const chunks = []
  req.on('data', c => chunks.push(c))
  req.on('end', () => {
    const send = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
    const authOk = req.headers.authorization === `Basic ${Buffer.from(`${DFS.login}:${DFS.password}`).toString('base64')}`
    if (req.url === '/v3/appendix/user_data')
      return send(200, { status_code: 20000, status_message: 'Ok.', tasks: [{ result: [{ money: { balance: 12.5, total: 50, limits: { day: { total: 0 } }, statistics: { day: { total: 0 } } } }] }] })
    if (req.method !== 'POST' || req.url !== '/v3/serp/google/organic/live/advanced') {
      dfs.other.push(`${req.method} ${req.url}`)
      return send(404, { status_code: 40400, status_message: 'Not Found.' })
    }
    const task = JSON.parse(Buffer.concat(chunks).toString('utf8') || '[]')[0] ?? {}
    dfs.serp.push({ ...task, authOk })
    if (!authOk)
      return send(401, { status_code: 40100, status_message: 'You are not authorized.' })
    // Денег на счёте нет: HTTP 200, отказ — кодом задачи (docs.dataforseo.com, appendix/errors)
    if (task.keyword === CAR)
      return send(200, { status_code: 20000, status_message: 'Ok.', cost: 0, tasks: [{ status_code: 40210, status_message: 'Insufficient funds.', cost: 0, result: null }] })
    const items = SERPS[task.keyword] ?? []
    send(200, {
      status_code: 20000,
      status_message: 'Ok.',
      cost: 0.002,
      tasks: [{ status_code: 20000, status_message: 'Ok.', cost: 0.002, result: [{ keyword: task.keyword, se_domain: 'google.kz', location_code: task.location_code, language_code: task.language_code, items_count: items.length, items }] }],
    })
  })
})

// ---------- заглушка модели: Описатель ----------

const ai = { writes: [], systems: [] }
const aiStub = http.createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://x')
  const send = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  const chunks = []
  req.on('data', c => chunks.push(c))
  req.on('end', () => {
    if (req.method === 'GET' && pathname === '/nbk/rates_all.xml')
      return res.writeHead(404).end()
    if (req.headers['x-api-key'] !== AI_KEY)
      return send(401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } })
    if (req.method === 'GET' && pathname.startsWith('/v1/models/'))
      return send(200, { type: 'model', id: pathname.slice(11), display_name: 'Claude', created_at: '2026-01-01T00:00:00Z', capabilities: { image_input: { supported: true }, effort: { low: { supported: true }, medium: { supported: true }, high: { supported: true } } } })
    if (req.method !== 'POST' || pathname !== '/v1/messages')
      return send(404, { type: 'error', error: { type: 'not_found_error', message: pathname } })
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
    const system = Array.isArray(body.system) ? body.system.map(b => b.text ?? '').join('\n') : String(body.system ?? '')
    if (!system.includes('ЗАДАНИЕ: тексты для карточки товара'))
      return send(400, { type: 'error', error: { type: 'invalid_request_error', message: 'страж ждёт только Описателя' } })
    const parts = Array.isArray(body.messages?.[0]?.content) ? body.messages[0].content : []
    ai.writes.push(parts.find(b => b.type === 'text')?.text ?? '')
    ai.systems.push(system)
    send(200, {
      id: `msg_${STAMP}_${ai.writes.length}`,
      type: 'message',
      role: 'assistant',
      model: body.model,
      content: [{ type: 'text', text: JSON.stringify({
        name: 'Робот-собака на пульте',
        description: '<h2>Робот-собака</h2><p>Пробный текст Описателя.</p>',
        seo_description: 'Робот-собака на пульте управления. Купить в Ухтышке с доставкой по Алматы и Казахстану.',
        category: 0,
        brand: 0,
        new_brand: '',
      }) }],
      stop_reason: 'end_turn',
      stop_sequence: null,
      usage: { input_tokens: 3000, output_tokens: 700, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
    })
  })
})

// ---------- пробные данные ----------

const emails = { admin: `probe-serp-admin-${STAMP}@example.com` }
const users = []
const ids = {}
const errors = []
const failedResponses = []
let started = false
let renamed = false

function seed() {
  ids.supplier = one(`INSERT INTO public.suppliers (name) VALUES (:'n') RETURNING id;`, { n: `Пробный поставщик выдачи ${STAMP}` })
  ids.channel = one(`INSERT INTO public.supplier_channels (supplier_id, username, title, chat_type, web_preview) VALUES (:'s', 'probe_serp', 'Пробный канал выдачи', 'channel', true) RETURNING id;`, { s: ids.supplier })
  // Объёмы: собака и зонт — ходовые; кукла — меньше 100; машинку DataForSEO не знает
  psql(`INSERT INTO public.market_demand_keywords (keyword, search_volume) VALUES (:'a', 720), (:'b', 300), (:'c', 50);`, { a: DOG, b: UMBRELLA, c: DOLL })
  const at = new Date(STAMP - 3_600_000).toISOString()
  const offer = (msg, name, article, guess) => one(`INSERT INTO public.supplier_offers (channel_id, message_id, posted_at, caption, post_url, status, read_items, read_model, read_at, search_queries, queries_at, demand_guess, guessed_at)
    VALUES (:'ch', :msg, :'at', :'cap', :'url', 'new', :'items'::jsonb, 'anthropic/claude-haiku-5-5', now(), :'q'::jsonb, now(), :'g'::jsonb, now()) RETURNING id;`, {
    ch: ids.channel,
    msg,
    at,
    cap: `${name}\nАрт. ${article}`,
    url: `https://t.me/probe_serp/${msg}`,
    items: JSON.stringify([{ name, article, brand: null, price_text: 6500, price_image: null, price_note: null, age: '3+', confidence: 'high', doubt: null, variants: [] }]),
    q: JSON.stringify([[{ v: 3 }, `${name.toLowerCase()} точная`]]),
    g: JSON.stringify([{ query: guess, topic: null, v: 2 }]),
  })
  ids.dog = offer(4001, 'Р/у робот-собака пробная', 'PS-7001', DOG)
  ids.umbrella = offer(4002, 'Зонт детский пробный', 'PS-7002', UMBRELLA)
  ids.doll = offer(4003, 'Кукла пупс пробная', 'PS-7003', DOLL)
  ids.car = offer(4004, 'Машинка пробная', 'PS-7004', CAR)
  psql(`SELECT vault.create_secret(:'k', 'ai_key_anthropic');`, { k: AI_KEY })
  psql(`SELECT vault.create_secret(:'c', 'dataforseo_credentials');`, { c: JSON.stringify(DFS) })
}

function tableBack() {
  if (renamed) {
    psql(`ALTER TABLE public.market_phrase_checks_probe_off RENAME TO market_phrase_checks; NOTIFY pgrst, 'reload schema';`)
    renamed = false
  }
}

async function cleanup() {
  if (!started)
    return
  try {
    tableBack()
    const none = '00000000-0000-0000-0000-000000000000'
    psql(`DELETE FROM public.supplier_offers WHERE channel_id IN (SELECT id FROM public.supplier_channels WHERE supplier_id = :'s');
DELETE FROM public.supplier_channels WHERE supplier_id = :'s';
DELETE FROM public.suppliers WHERE id = :'s';
DELETE FROM public.market_demand_keywords WHERE keyword = ANY(:'k'::text[]);
DELETE FROM public.market_phrase_checks;
DELETE FROM public.ai_buyer_words;
DELETE FROM public.ai_agent_log;
DELETE FROM public.ai_usage_daily;
DELETE FROM vault.secrets WHERE name IN ('ai_key_anthropic', 'dataforseo_credentials');
DELETE FROM public.ai_settings WHERE key LIKE '%\\_lease';`, { s: ids.supplier ?? none, k: `{${KEYWORDS.map(k => `"${k}"`).join(',')}}` })
  }
  catch (e) {
    console.error('уборка:', e.message)
  }
  for (const id of users)
    await fetch(`${SUPA}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: serviceHeaders }).catch(() => {})
}

// Блок ВЫДАЧА GOOGLE из данных Описателю — до следующего пустого абзаца
function serpBlock(data) {
  const at = data.indexOf('ВЫДАЧА GOOGLE')
  if (at < 0)
    return ''
  const end = data.indexOf('\n\n', at)
  return end < 0 ? data.slice(at) : data.slice(at, end)
}

async function main() {
  await new Promise(r => dfsStub.listen(8790, r))
  await new Promise(r => aiStub.listen(8788, '127.0.0.1', r))
  if (psql(`SELECT to_regclass('public.market_phrase_checks') IS NOT NULL;`) !== 't')
    throw new Error('На локальной базе нет market_phrase_checks — примените миграцию 20261213140000')
  if (psql(`SELECT to_regclass('public.ai_buyer_words') IS NOT NULL;`) !== 't')
    throw new Error('На локальной базе нет ai_buyer_words — примените миграцию 20261214120000')
  if (psql(`SELECT (SELECT count(*) FROM public.supplier_channels) + (SELECT count(*) FROM public.supplier_offers) + (SELECT count(*) FROM public.market_phrase_checks)
    + (SELECT count(*) FROM public.ai_agent_log) + (SELECT count(*) FROM public.ai_usage_daily) + (SELECT count(*) FROM public.ai_buyer_words)
    + (SELECT count(*) FROM vault.secrets WHERE name LIKE 'ai\\_key\\_%' OR name = 'dataforseo_credentials');`) !== '0') {
    throw new Error('На локальной базе уже есть каналы, товары поставщиков, выдачи, журнал агента, расход ИИ или ключи — страж их не трогает')
  }
  if (psql(`SELECT count(*) FROM public.market_demand_keywords WHERE keyword = ANY(:'k'::text[]);`, { k: `{${KEYWORDS.map(k => `"${k}"`).join(',')}}` }) !== '0')
    throw new Error('На локальной базе уже есть фразы спроса стража')
  started = true
  seed()

  const adminId = await createUser(emails.admin)
  users.push(adminId)
  makeAdmin(adminId)
  const adminToken = await tokenFor(emails.admin)

  // 1) Оценщик: очередь — ходовые запросы разбора без выдачи; деньги — DataForSEO, не модели
  const f0 = (await api('/api/admin/buy-agent/facts', adminToken)).json?.state
  check(JSON.stringify(f0?.serp) === JSON.stringify({ key: true, due: 2, today: 0, perDay: 10, failing: false }), `сводка: две ходовые фразы ждут выдачи (кукла — меньше 100, машинку DataForSEO не знает): ${JSON.stringify(f0?.serp)}`)
  const r1 = await api('/api/admin/buy-agent/serp', adminToken, {})
  check(r1.status === 200 && JSON.stringify(r1.json) === JSON.stringify({ phrase: DOG, volume: 720, total: 10, shops: 7, more: true }), `сначала самая ходовая — робот-собака: ${r1.status} ${r1.text.slice(0, 200)}`)
  const ask = dfs.serp[0] ?? {}
  check(dfs.serp.length === 1 && ask.keyword === DOG && ask.location_code === 2398 && ask.language_code === 'ru' && ask.depth === 10 && ask.authOk, `DataForSEO: Казахстан, русский, первые 10, ключ магазина: ${JSON.stringify(ask)}`)
  const row = JSON.parse(one(`SELECT json_build_object('total', total, 'shops', shops, 'ours', results -> 3 ->> 'domain', 'shop1', results -> 0 ->> 'shop', 'related', related, 'questions', questions, 'cost', cost, 'by', requested_by = :'a') FROM public.market_phrase_checks WHERE phrase = :'p';`, { p: DOG, a: adminId }) || 'null')
  check(row?.total === 10 && row.shops === 7 && row.ours === 'uhti.kz' && row.shop1 === 'true' && row.related.length === 4 && row.questions.length === 2 && Number(row.cost) === 0.002 && row.by === true, `выдача сохранена: ${JSON.stringify(row)}`)
  // База знаний «Как ищут покупатели» (14.12.2026): выдача копится — магазины, подсказки, вопросы; видео, статьи и наш сайт — нет
  const kb1 = psql(`SELECT source || ':' || phrase || ':' || coalesce(domain, '') FROM public.ai_buyer_words WHERE kind = :'k' ORDER BY source, phrase;`, { k: DOG }).split('\n')
  check(kb1.length === 12 && kb1.includes('serp_title:робот-собака на радиоуправлении — купить в алматы:kaspi.kz') && kb1.includes('serp_related:робот собака на пульте:') && kb1.includes('serp_question:сколько стоит робот собака?:')
    && !kb1.some(r => /youtube|wikipedia|uhti\.kz|blog\.example/.test(r)), `база знаний — из выдачи: ${kb1.join(' | ')}`)
  const log1 = psql(`SELECT summary || '|' || (details ->> 'dataforseo_usd') || '|' || cost_usd FROM public.ai_agent_log WHERE task = 'buy_serp' ORDER BY id;`)
  check(log1 === `«${DOG}»: в Google из 10 — магазинов 7|0.002|0.0000`, `журнал: что увидел и цена DataForSEO — в details, не в расходе модели: ${log1}`)
  const r2 = await api('/api/admin/buy-agent/serp', adminToken, {})
  check(r2.json?.phrase === UMBRELLA && r2.json?.shops === 2 && r2.json?.more === false, `потом — зонт, и больше нечего: ${r2.text.slice(0, 200)}`)
  const r3 = await api('/api/admin/buy-agent/serp', adminToken, {})
  check(JSON.stringify(r3.json) === '{"off":"none"}' && dfs.serp.length === 2, `свежие выдачи второй раз не смотрятся: ${r3.text}`)
  const f1 = (await api('/api/admin/buy-agent/facts', adminToken)).json?.state
  check(f1?.serp?.due === 0 && f1.serp.today === 2 && f1.money?.spentUsd === 0, `сводка после: ${JSON.stringify(f1?.serp)}, бюджет модели — ${f1?.money?.spentUsd}`)
  // Предел дня: 10 выдач — дальше завтра, к DataForSEO не ходит
  psql(`INSERT INTO public.ai_agent_log (task, status, summary) SELECT 'buy_serp', 'done', 'пробная выдача ' || i FROM generate_series(1, 8) i;`)
  const r4 = await api('/api/admin/buy-agent/serp', adminToken, {})
  check(JSON.stringify(r4.json) === '{"off":"limit"}' && dfs.serp.length === 2, `10 выдач за день — предел: ${r4.text}`)
  psql(`DELETE FROM public.ai_agent_log WHERE summary LIKE 'пробная выдача %';`)

  const browser = await chromium.launch()
  try {
    const context = async (viewport) => {
      const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 })
      await ctx.addInitScript(() => localStorage.setItem('tg_modal_dismissed_at', String(Date.now())))
      // Роботы админки работы не делают: страж зовёт Оценщика сам, через API
      await ctx.route(/\/api\/admin\/(?:ai-agent|buy-agent)\/facts/, route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ state: null }) }))
      ctx.on('page', (page) => {
        page.on('pageerror', e => page.url().startsWith(BASE) && errors.push(e.message))
        page.on('console', m => m.type() === 'error' && page.url().startsWith(BASE) && !m.text().startsWith('Failed to load resource') && !m.text().includes('[nuxt-gtag]') && errors.push(m.text()))
        page.on('response', (r) => {
          if (r.url().startsWith(`${BASE}/api/`) && r.status() >= 400)
            failedResponses.push(`${r.status()} ${r.url().replace(BASE, '').replace(/\?.*$/, '')}`)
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
      return { ctx, page }
    }
    const open = async (page) => {
      await page.goto(`${BASE}/admin/supplier-offers`, { waitUntil: 'load', timeout: 120000 })
      await page.waitForFunction(() => document.querySelectorAll('[data-testid=offer-card]').length === 4, null, { timeout: 30000 })
    }
    const card = (page, article) => page.locator('[data-testid=offer-card]', { hasText: article })
    const textIn = async (loc, testid) => (await loc.locator(`[data-testid=${testid}]`).count()) ? sp(await loc.locator(`[data-testid=${testid}]`).first().textContent()) : null

    // 2) карточки, 1366: что Оценщик увидел
    const desk = await context({ width: 1366, height: 900 })
    await open(desk.page)
    const dog = card(desk.page, 'PS-7001')
    check(await textIn(dog, 'offer-kind-serp') === 'В Google из 10 — 7 магазинов: kaspi.kz, robotoys.kz, toys-shop.kz · uhti.kz — 4-е место', `робот-собака: «${await textIn(dog, 'offer-kind-serp')}»`)
    check(await textIn(dog, 'offer-kind-related') === 'Google подсказывает: «робот собака на пульте», «робот собака интерактивная», «робот собака купить»', `подсказки: «${await textIn(dog, 'offer-kind-related')}»`)
    check(await dog.locator('[data-testid=offer-kind-serp-check]').count() === 0, 'выдача есть — кнопки нет')
    const umbrella = card(desk.page, 'PS-7002')
    check(await textIn(umbrella, 'offer-kind-serp') === 'В Google из 10 — 2 магазина: kaspi.kz, ozon.kz · ищут узнать, а не купить'
      && /text-amber-700/.test(await umbrella.locator('[data-testid=offer-kind-serp]').getAttribute('class')), `зонт — магазинов мало, жёлтым: «${await textIn(umbrella, 'offer-kind-serp')}»`)
    check(await umbrella.locator('[data-testid=offer-kind-related]').count() === 0, 'зонт: подсказок нет — строки нет')
    if (SHOTS)
      await dog.screenshot({ path: `${SHOTS}/offer-serp-1366.png` })

    // 3) кнопка: кукла меньше 100 поисков — Оценщик её не смотрел, владелец смотрит сам
    const doll = card(desk.page, 'PS-7003')
    check(await textIn(doll, 'offer-kind-serp-check') === 'Посмотреть выдачу Google', `кукла: кнопка — «${await textIn(doll, 'offer-kind-serp-check')}»`)
    await doll.locator('[data-testid=offer-kind-serp-check]').click()
    await doll.locator('[data-testid=offer-kind-serp]').waitFor({ timeout: 20000 })
    check(await textIn(doll, 'offer-kind-serp') === 'В Google из 3 — 2 магазина: kaspi.kz, wildberries.kz' && await textIn(doll, 'offer-kind-related') === 'Google подсказывает: «кукла пупс для девочек»', `кукла после кнопки: «${await textIn(doll, 'offer-kind-serp')}» / «${await textIn(doll, 'offer-kind-related')}»`)
    check(dfs.serp.at(-1)?.keyword === DOLL && one(`SELECT requested_by = :'a' FROM public.market_phrase_checks WHERE phrase = :'p';`, { p: DOLL, a: adminId }) === 't', 'кнопка — живой запрос DataForSEO, выдача сохранена от имени владельца')
    if (SHOTS)
      await doll.screenshot({ path: `${SHOTS}/offer-serp-button.png` })

    // 4) DataForSEO без денег — понятная причина на карточке, выдачи нет
    const car = card(desk.page, 'PS-7004')
    await car.locator('[data-testid=offer-kind-serp-check]').click()
    await car.locator('[data-testid=offer-kind-serp-error]').waitFor({ timeout: 20000 })
    check(await textIn(car, 'offer-kind-serp-error') === 'На счёте DataForSEO не хватает денег — пополните баланс' && await car.locator('[data-testid=offer-kind-serp-check]').count() === 1, `нет денег: «${await textIn(car, 'offer-kind-serp-error')}», кнопка осталась`)
    check(one(`SELECT count(*) FROM public.market_phrase_checks WHERE phrase = :'p';`, { p: CAR }) === '0', 'нет денег — выдача не сохранена')

    // 5) свежая выдача второй раз не покупается
    const before = dfs.serp.length
    const again = await api('/api/admin/supplier-offers/serp', adminToken, { phrase: ` ${DOG.toUpperCase()} ` })
    check(again.status === 200 && again.json?.fresh === true && again.json?.card?.shops === 7 && dfs.serp.length === before, `свежая — из базы, без нового запроса: ${again.status} fresh=${again.json?.fresh}`)

    // 6) телефон 390: строки выдачи внутри карточки
    const phone = await context({ width: 390, height: 844 })
    await open(phone.page)
    const fit = await card(phone.page, 'PS-7001').evaluate((el) => {
      const box = el.getBoundingClientRect()
      const lines = [...el.querySelectorAll('[data-testid=offer-kind-serp], [data-testid=offer-kind-related]')].map(s => s.getBoundingClientRect())
      return { page: document.documentElement.scrollWidth, lines: lines.length, inside: lines.every(r => r.left >= box.left - 0.5 && r.right <= box.right + 0.5) }
    })
    check(fit.page <= 390 && fit.lines === 2 && fit.inside, `390: прокрутки вбок нет, строки выдачи внутри карточки: ${JSON.stringify(fit)}`)
    if (SHOTS)
      await card(phone.page, 'PS-7001').screenshot({ path: `${SHOTS}/offer-serp-390.png` })
    await phone.ctx.close()

    // 7) миграции нет (превью dev до APPLY): ни строк, ни кнопки, к DataForSEO не ходит
    psql(`ALTER TABLE public.market_phrase_checks RENAME TO market_phrase_checks_probe_off; NOTIFY pgrst, 'reload schema';`)
    renamed = true
    let off = null
    for (let i = 0; i < 30 && off?.serps !== null; i++) {
      await sleep(500)
      off = (await api('/api/admin/supplier-offers?status=new', adminToken)).json
    }
    check(off?.serps === null && !!off?.kinds, `без таблицы страница работает, serps: null: ${JSON.stringify(off?.serps)}`)
    await open(desk.page)
    check(await desk.page.locator('[data-testid=offer-kind-serp], [data-testid=offer-kind-serp-check]').count() === 0 && await card(desk.page, 'PS-7001').locator('[data-testid=offer-kind-ours]').count() === 1, 'без таблицы — ни строк выдачи, ни кнопки; строки вида на месте')
    const asked = dfs.serp.length
    const noTable = await api('/api/admin/supplier-offers/serp', adminToken, { phrase: UMBRELLA })
    check(noTable.status === 409 && noTable.json?.message === 'Выдачи Google ещё нет в базе — нужна миграция' && dfs.serp.length === asked, `кнопка без таблицы — 409, к DataForSEO не ходили: ${noTable.status} ${noTable.json?.message}`)
    const fOff = (await api('/api/admin/buy-agent/facts', adminToken)).json?.state
    const rOff = await api('/api/admin/buy-agent/serp', adminToken, {})
    check(fOff?.serp === null && JSON.stringify(rOff.json) === '{"off":"none"}' && dfs.serp.length === asked, `Оценщик без таблицы — спит: serp ${JSON.stringify(fOff?.serp)}, шаг ${rOff.text}`)
    tableBack()
    await desk.ctx.close()
  }
  finally {
    await browser.close()
  }

  // 8) Описатель: ВЫДАЧА GOOGLE — из сохранённой, сам за выдачу не платит
  for (let i = 0; i < 30 && !(await api('/api/admin/supplier-offers?status=new', adminToken)).json?.serps; i++)
    await sleep(500)
  const asked = dfs.serp.length
  const w = await api('/api/admin/content-writer/product', adminToken, { id: ids.dog, item: 0 })
  const block = serpBlock(ai.writes.at(-1) ?? '')
  check(w.status === 200 && block.startsWith(`ВЫДАЧА GOOGLE по запросу «${DOG}» (Казахстан; первые 10 обычных результатов, магазинов — 7):`), `Описатель получил выдачу: ${w.status}\n${block}`)
  check(block.includes('4. uhti.kz — «S-Cyber Dog — робот-собака» (наш сайт)') && block.includes('1. kaspi.kz — «Робот-собака на радиоуправлении — купить в Алматы» (магазин)')
    && block.includes('ПОДСКАЗКИ GOOGLE (с этим ещё ищут): робот собака на пульте; робот собака интерактивная; робот собака купить; робот собака цена')
    && block.includes('ВОПРОСЫ В GOOGLE: Сколько стоит робот собака? | Как включить робота собаку?'), 'в блоке — места, магазины, наш сайт, подсказки и вопросы')
  check((ai.systems.at(-1) ?? '').includes('ВЫДАЧА GOOGLE: если в сообщении есть этот блок'), 'в системном промпте — как с выдачей быть')
  check(w.json?.eyes === 'fresh' && dfs.serp.length === asked, `свежая выдача есть — Описатель за ней не ходит: eyes ${w.json?.eyes}`)
  // Сверка сервера (14.12.2026): что из отданных запросов вошло в текст
  check(Array.isArray(w.json?.inText) && w.json.inText.every(p => (w.json.demand ?? []).some(d => d.phrase === p) || (w.json.site ?? []).some(d => d.phrase === p)), `inText — из отданных модели: ${JSON.stringify(w.json?.inText)} из ${JSON.stringify(w.json?.demand)}`)

  // 9) Описатель открывает глаза (14.12.2026): выдачи нет или старая — смотрит сам, в журнал — от Описателя
  psql(`UPDATE public.market_phrase_checks SET checked_at = now() - interval '40 days' WHERE phrase = :'p';`, { p: DOLL })
  const wDoll = await api('/api/admin/content-writer/product', adminToken, { id: ids.doll, item: 0 })
  check(wDoll.status === 200 && wDoll.json?.eyes === 'checked' && dfs.serp.length === asked + 1 && dfs.serp.at(-1)?.keyword === DOLL && serpBlock(ai.writes.at(-1) ?? '').startsWith(`ВЫДАЧА GOOGLE по запросу «${DOLL}»`), `старая выдача — посмотрел сам и отдал модели: ${wDoll.status} eyes ${wDoll.json?.eyes}`)
  check(one(`SELECT count(*) FROM public.ai_agent_log WHERE task = 'buy_serp' AND status = 'done' AND details ->> 'by' = 'writer';`) === '1', 'в журнале Оценщика — выдача от Описателя, в общий лимит')
  // Нет денег: смотрел — отказ, пишет без выдачи; до конца дня к DataForSEO больше не ходит
  const wCar = await api('/api/admin/content-writer/product', adminToken, { id: ids.car, item: 0 })
  check(wCar.status === 200 && wCar.json?.eyes === 'no_money' && !serpBlock(ai.writes.at(-1) ?? '') && dfs.serp.length === asked + 2 && dfs.serp.at(-1)?.keyword === CAR, `нет денег — текст всё равно написан, без выдачи: ${wCar.status} eyes ${wCar.json?.eyes}`)
  check(one(`SELECT count(*) FROM public.ai_agent_log WHERE task = 'buy_serp' AND status = 'failed' AND summary LIKE '%не хватает денег%' AND details ->> 'by' = 'writer';`) === '1', 'отказ «нет денег» — в журнале: его видят Оценщик и следующий текст')
  // Выдача собаки устарела, денег нет — пишет по базе знаний: заголовки магазинов, подсказки, вопросы
  psql(`UPDATE public.market_phrase_checks SET checked_at = now() - interval '40 days' WHERE phrase = :'p';`, { p: DOG })
  const wDog2 = await api('/api/admin/content-writer/product', adminToken, { id: ids.dog, item: 0 })
  const data2 = ai.writes.at(-1) ?? ''
  const words2 = data2.slice(data2.indexOf('СЛОВА ПОКУПАТЕЛЕЙ'))
  check(wDog2.status === 200 && wDog2.json?.eyes === 'no_money' && wDog2.json?.knowledge === true && dfs.serp.length === asked + 2 && !serpBlock(data2), `денег нет — к DataForSEO не ходил, база знаний ушла модели: ${wDog2.status} eyes ${wDog2.json?.eyes} knowledge ${wDog2.json?.knowledge}`)
  check(words2.startsWith(`СЛОВА ПОКУПАТЕЛЕЙ из базы знаний магазина по виду «${DOG}»`) && words2.includes('«робот-собака на радиоуправлении — купить в алматы» (kaspi.kz,') && words2.includes('Google подсказывал (с этим ещё ищут): робот собака') && words2.includes('Спрашивали в Google: сколько стоит робот собака?'), `блок базы знаний:\n${words2}`)
  check((ai.systems.at(-1) ?? '').includes('СЛОВА ПОКУПАТЕЛЕЙ: если в сообщении есть этот блок'), 'в системном промпте — как с базой знаний быть')
  // Миграции базы знаний нет (превью dev до APPLY) — Описатель пишет как прежде
  psql(`ALTER TABLE public.ai_buyer_words RENAME TO ai_buyer_words_probe_off; NOTIFY pgrst, 'reload schema';`)
  await sleep(1500)
  const wOff = await api('/api/admin/content-writer/product', adminToken, { id: ids.dog, item: 0 })
  psql(`ALTER TABLE public.ai_buyer_words_probe_off RENAME TO ai_buyer_words; NOTIFY pgrst, 'reload schema';`)
  check(wOff.status === 200 && wOff.json?.knowledge === false && !(ai.writes.at(-1) ?? '').includes('СЛОВА ПОКУПАТЕЛЕЙ'), `без таблицы базы знаний — текст пишется: ${wOff.status} knowledge ${wOff.json?.knowledge}`)

  check(!dfs.other.length, `к DataForSEO — только выдача: ${dfs.other.join(', ')}`)
  check(!errors.length, `ошибок в консоли нет: ${errors.slice(0, 3).join(' | ')}`)
  // 402 — кнопка у машинки: DataForSEO без денег, так и задумано
  const unexpected = failedResponses.filter(r => r !== '402 /api/admin/supplier-offers/serp')
  check(!unexpected.length && failedResponses.length === 1, `ответов 4xx/5xx нет, кроме «нет денег»: ${failedResponses.join(', ')}`)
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
  dfsStub.close()
  aiStub.close()
}
console.log(fails.length ? `\nПРОВАЛОВ: ${fails.length}` : '\nВсё зелёное')
process.exit(fails.length ? 1 : 0)
