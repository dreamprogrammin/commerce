/**
 * Страж «вида товара» на «Товарах поставщиков» (13.12.2026). Владелец про
 * карточку «Р/у робот-собака Smart Robot Dog»: «клиент не ищет так». Под
 * роботом-собакой стояли показы Google всей темы «Роботы» («лего роботы» со
 * страницы бренда LEGO) и роботы сайта вместе с LEGO Бэтменом. Вид — слова
 * запроса разбора ИИ: по ним считаются свои товары и показы Google
 * (utils/offerKind.ts), тема остаётся фоном. Описателю — запросы о таких же
 * товарах, а не о теме.
 *
 * Пробные — поставщик, канал, четыре поста, тема с помесячным спросом (пик в
 * декабре — «скоро сезон»), фразы спроса, наши товары, обновление знаний
 * Search Console. Модель Anthropic (127.0.0.1:8788) — подставная, ловит
 * промпт Описателя. Всё убирается в finally.
 *
 * Эталоны владельца (16.12.2026): нет эталонов — системный промпт Описателя
 * одним блоком, как был; есть — эталон товара вторым блоком, без кеша.
 *
 *   SHOTS=<папка> node check-admin-offer-kind.mjs --base=http://localhost:3142
 *   (сервер — с AI_STUB_URL=http://127.0.0.1:8788)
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
const AI_KEY = `sk-ant-api03-PROBEkind${'x'.repeat(24)}Q7zX`
const STAMP = Date.now()
const TOPIC = `Пробные роботы ${STAMP}`
const TOPIC_KEY = 'пробный робот игрушка'
// Фразы спроса стража — убираются по этому списку
const KEYWORDS = [TOPIC_KEY, 'робот собака', 'детский зонт']

if (!/localhost|127\.0\.0\.1/.test(BASE))
  throw new Error('Только локальный стенд: страж заводит пользователей, ключ в Vault и пробный закуп')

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

// ---------- заглушка модели: Описатель ----------

const ai = { writes: [], systems: [] }
const aiStub = http.createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://x')
  const send = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  const chunks = []
  req.on('data', c => chunks.push(c))
  req.on('end', () => {
    // Курс Нацбанка заглушка не отдаёт — сервер берёт курс из кода (как в check-admin-buy-team)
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
    const data = parts.find(b => b.type === 'text')?.text ?? ''
    ai.writes.push(data)
    ai.systems.push(Array.isArray(body.system) ? body.system.map(b => ({ text: b.text ?? '', cache: b.cache_control?.type ?? null })) : [{ text: String(body.system ?? ''), cache: null }])
    send(200, {
      id: `msg_${STAMP}_${ai.writes.length}`,
      type: 'message',
      role: 'assistant',
      model: body.model,
      content: [{ type: 'text', text: JSON.stringify({
        name: 'Робот-собака на пульте',
        description: '<h2>Робот-собака</h2><p>Пробный текст Описателя: робот-собака на пульте управления.</p>',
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

const emails = { admin: `probe-kind-admin-${STAMP}@example.com` }
const users = []
const ids = {}
const errors = []
const failedResponses = []
let started = false

function seed() {
  ids.supplier = one(`INSERT INTO public.suppliers (name) VALUES (:'n') RETURNING id;`, { n: `Пробный поставщик вида ${STAMP}` })
  ids.channel = one(`INSERT INTO public.supplier_channels (supplier_id, username, title, chat_type, web_preview) VALUES (:'s', 'probe_kind', 'Пробный канал вида', 'channel', true) RETURNING id;`, { s: ids.supplier })
  const category = (name, slug) => one(`INSERT INTO public.categories (name, slug, href) VALUES (:'n', :'s', :'h') RETURNING id;`, { n: name, s: slug, h: `/catalog/${slug}` })
  ids.robots = category('Пробные роботы', `probe-kind-robots-${STAMP}`)
  ids.lego = category('Пробные конструкторы', `probe-kind-lego-${STAMP}`)
  // Наши товары: три робота-собаки (одной нет в наличии), неактивная собака, LEGO с роботом в названии,
  // столик-робот и робот-краб — у последних Google показывал свои запросы
  const product = (key, name, cat, stock, active = true) => {
    ids[key] = one(`INSERT INTO public.products (name, slug, price, category_id, is_active, stock_quantity) VALUES (:'n', :'s', 9990, :'c', :'a', :q) RETURNING id;`, { n: name, s: `probe-kind-${key}-${STAMP}`, c: cat, a: active, q: stock })
  }
  product('essaBlue', 'Робот-собака Essa Toys 8213 синий', ids.robots, 2)
  product('essaPink', 'Робот-собака Essa Toys 8213A розовый', ids.robots, 1)
  product('cyber', 'Робот-собака S-Cyber Dog BG1544', ids.robots, 0)
  product('oldDog', 'Робот-собака старая модель', ids.robots, 5, false)
  product('batman', 'Конструктор LEGO меха-броня Бэтмена — робот 12 см', ids.lego, 3)
  product('table', 'Развивающий столик-робот', ids.robots, 1)
  product('hydro', 'Гидроэлектрический робот-краб', ids.robots, 1)

  // Тема с цифрами: 24 месяца, пик в декабре — «скоро сезон»; спрос за последние три месяца — 100
  ids.topic = one(`INSERT INTO public.market_demand_topics (name, kind, keywords, match_terms) VALUES (:'n', 'type', ARRAY[:'k'], '{робот}') RETURNING id;`, { n: TOPIC, k: TOPIC_KEY })
  psql(`INSERT INTO public.market_demand_keywords (keyword, search_volume) VALUES (:'k', 100), ('робот собака', 720), ('детский зонт', 300);
INSERT INTO public.market_demand_monthly (keyword, month, search_volume)
SELECT :'k', m::date, CASE WHEN extract(month FROM m) = 12 THEN 600 ELSE 100 END
FROM generate_series('2024-12-01'::date, '2026-11-01', interval '1 month') m;`, { k: TOPIC_KEY })

  // Search Console: «лего роботы» — со страницы бренда; «кибер собака» и «робот мини» — со страницы
  // нашей собаки (слова «робот» в первом нет); «гидроэлектрический робот» — со страницы краба;
  // «робот собака» — та же фраза, что в СПРОС: Описателю второй раз не уходит
  psql(`
INSERT INTO public.ai_knowledge_refreshes (source, window_start, window_end, phrases, pages) VALUES ('search_console', current_date - 92, current_date - 3, 8, 7) RETURNING id AS cur \\gset
INSERT INTO public.ai_knowledge_phrases (source, phrase, page, page_kind, product_id, impressions, clicks, position, refresh_id) VALUES
  ('search_console', 'лего роботы', '/brand/lego', 'brand', NULL, 7, 0, 30, :cur),
  ('search_console', 'гидроэлектрический робот', '/catalog/products/probe-kind-hydro', 'product', :'hydro', 3, 0, 25, :cur),
  ('search_console', 'кибер собака', '/catalog/products/probe-kind-cyber', 'product', :'cyber', 10, 1, 9, :cur),
  ('search_console', 'робот мини', '/catalog/products/probe-kind-cyber', 'product', :'cyber', 1, 0, 40, :cur),
  ('search_console', 'мягкая собака', '/catalog/myagkie', 'category', NULL, 4, 0, 20, :cur),
  ('search_console', 'робот собака купить', '/catalog/robots', 'category', NULL, 2, 0, 12, :cur),
  ('search_console', 'робот собака купить', '/catalog/products/probe-kind-essa', 'product', :'essa', 3, 0, 18, :cur),
  ('search_console', 'робот собака', '/catalog/robots', 'category', NULL, 6, 0, 14, :cur),
  ('search_console', 'робот паук', '/catalog/robots', 'category', NULL, 4, 0, 22, :cur);`, { hydro: ids.hydro, cyber: ids.cyber, essa: ids.essaBlue })

  const at = new Date(STAMP - 3_600_000).toISOString()
  const offer = (msg, name, article, exact, guess) => one(`INSERT INTO public.supplier_offers (channel_id, message_id, posted_at, caption, post_url, status, read_items, read_model, read_at, search_queries, queries_at, demand_guess, guessed_at)
    VALUES (:'ch', :msg, :'at', :'cap', :'url', 'new', :'items'::jsonb, 'anthropic/claude-haiku-5-5', now(), :'q'::jsonb, now(), :'g'::jsonb, now()) RETURNING id;`, {
    ch: ids.channel,
    msg,
    at,
    cap: `${name}\nАрт. ${article}`,
    url: `https://t.me/probe_kind/${msg}`,
    items: JSON.stringify([{ name, article, brand: null, price_text: 6500, price_image: null, price_note: null, age: '3+', confidence: 'high', doubt: null, variants: [] }]),
    q: JSON.stringify([[{ v: 3 }, ...exact]]),
    g: JSON.stringify([guess ? { ...guess, v: 2 } : { v: 2 }]),
  })
  // Фраза разбора совпала с точной — строка «Такое ищут как» её не повторяет
  ids.dog = offer(3001, 'Р/у робот-собака Smart Robot Dog', 'PK-6601', ['робот собака', 'робот собака на пульте'], { query: 'робот собака', topic: ids.topic })
  // Таких у нас нет; «детский» — общее слово, вид — «зонт»
  ids.umbrella = offer(3002, 'Зонт детский прозрачный пробный', 'PK-6602', ['зонт детский прозрачный пробный'], { query: 'детский зонт', topic: null })
  // Запрос разбора ещё не проверен — «Такое ищут как» под темой, строки вида — под ним
  ids.spider = offer(3003, 'Робот-паук пробный на батарейках', 'PK-6603', ['робот паук на батарейках пробный'], { query: 'робот паук', topic: ids.topic })
  // Разбора нет — тема, как раньше
  ids.transformer = offer(3004, 'Робот-трансформер пробный', 'PK-6604', ['робот трансформер пробный'], null)
  psql(`SELECT vault.create_secret(:'k', 'ai_key_anthropic');`, { k: AI_KEY })
}

async function cleanup() {
  if (!started)
    return
  try {
    const none = '00000000-0000-0000-0000-000000000000'
    psql(`DELETE FROM public.supplier_offers WHERE channel_id IN (SELECT id FROM public.supplier_channels WHERE supplier_id = :'s');
DELETE FROM public.supplier_channels WHERE supplier_id = :'s';
DELETE FROM public.suppliers WHERE id = :'s';
DELETE FROM public.ai_knowledge_phrases;
DELETE FROM public.ai_knowledge_refreshes;
DELETE FROM public.ai_knowledge_rules;
DELETE FROM public.products WHERE slug LIKE 'probe-kind-%';
DELETE FROM public.categories WHERE slug LIKE 'probe-kind-%';
DELETE FROM public.market_demand_topics WHERE id = :'t';
DELETE FROM public.market_demand_keywords WHERE keyword = ANY(:'k'::text[]);
DELETE FROM public.ai_usage_daily;
DELETE FROM vault.secrets WHERE name = 'ai_key_anthropic';
DELETE FROM public.ai_settings WHERE key LIKE '%\\_lease';`, { s: ids.supplier ?? none, t: ids.topic ?? none, k: `{${KEYWORDS.map(k => `"${k}"`).join(',')}}` })
    // База знаний «Как ищут покупатели» (14.12.2026): Описатель копит слова видов стража
    if (psql(`SELECT to_regclass('public.ai_buyer_words') IS NOT NULL;`) === 't')
      psql(`DELETE FROM public.ai_buyer_words WHERE kind = ANY(:'k'::text[]);`, { k: `{${KEYWORDS.map(k => `"${k}"`).join(',')}}` })
    // Эталоны стража (16.12.2026)
    if (psql(`SELECT to_regclass('public.ai_gold_examples') IS NOT NULL;`) === 't')
      psql(`DELETE FROM public.ai_gold_examples WHERE notes = 'страж offer-kind';`)
  }
  catch (e) {
    console.error('уборка:', e.message)
  }
  for (const id of users)
    await fetch(`${SUPA}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: serviceHeaders }).catch(() => {})
}

// Блок ПОИСК ПО САЙТУ из данных Описателю — до следующего пустого абзаца
function siteBlock(data) {
  const at = data.indexOf('ПОИСК ПО САЙТУ')
  if (at < 0)
    return ''
  const end = data.indexOf('\n\n', at)
  return end < 0 ? data.slice(at) : data.slice(at, end)
}

async function main() {
  await new Promise(r => aiStub.listen(8788, '127.0.0.1', r))
  if (psql(`SELECT (SELECT count(*) FROM public.supplier_channels) + (SELECT count(*) FROM public.supplier_offers) + (SELECT count(*) FROM public.ai_knowledge_refreshes)
    + (SELECT count(*) FROM public.ai_knowledge_phrases) + (SELECT count(*) FROM public.ai_knowledge_rules) + (SELECT count(*) FROM public.market_demand_monthly)
    + (SELECT count(*) FROM public.ai_usage_daily) + (SELECT count(*) FROM vault.secrets WHERE name LIKE 'ai\\_key\\_%');`) !== '0') {
    throw new Error('На локальной базе уже есть каналы, товары поставщиков, знания ИИ, помесячный спрос, расход ИИ или ключи — страж их не трогает')
  }
  if (psql(`SELECT count(*) FROM public.market_demand_keywords WHERE keyword = ANY(:'k'::text[]);`, { k: `{${KEYWORDS.map(k => `"${k}"`).join(',')}}` }) !== '0')
    throw new Error('На локальной базе уже есть фразы спроса стража')
  // Свои товары вида — по названию, бренду и разделу (utils/offerKind.ts): чужие собаки и зонты сбили бы счёт
  if (psql(`SELECT count(*) FROM public.products p LEFT JOIN public.categories c ON c.id = p.category_id LEFT JOIN public.brands b ON b.id = p.brand_id
    WHERE p.is_active AND concat_ws(' ', p.name, b.name, c.name) ~* 'собак|зонт';`) !== '0') {
    throw new Error('На локальной базе уже есть активные собаки или зонты — счёт «Таких на сайте» не сойдётся')
  }
  if (psql(`SELECT to_regclass('public.ai_gold_examples') IS NOT NULL;`) !== 't')
    throw new Error('На локальной базе нет миграции 20261216130000_ai_gold_examples')
  if (psql(`SELECT count(*) FROM public.ai_gold_examples;`) !== '0')
    throw new Error('На локальной базе уже есть эталоны — страж их не трогает')
  started = true
  seed()

  const adminId = await createUser(emails.admin)
  users.push(adminId)
  makeAdmin(adminId)
  const adminToken = await tokenFor(emails.admin)

  // 1) ответ страницы: вид по запросу разбора
  const pageRes = await api('/api/admin/supplier-offers?status=new', adminToken)
  const kinds = pageRes.json?.kinds
  check(pageRes.status === 200 && !!kinds, `страница отдаёт виды товаров: ${pageRes.status}, ${Object.keys(kinds ?? {}).join(', ') || 'нет'}`)
  const dogKind = JSON.stringify(kinds?.['робот собака'])
  const dogWant = JSON.stringify({ stems: ['робот', 'собак'], ourTotal: 3, ourInStock: 2, site: { impressions: 22, queries: 4, top: 'кибер собака' } })
  check(dogKind === dogWant, `робот собака: три своих собаки (неактивная, LEGO, столик и краб — мимо), «кибер собака» со страницы нашей собаки, «лего роботы» мимо: ${dogKind}`)
  check(JSON.stringify(kinds?.['детский зонт']) === JSON.stringify({ stems: ['зонт'], ourTotal: 0, ourInStock: 0, site: null }), `детский зонт — вид «зонт», таких нет: ${JSON.stringify(kinds?.['детский зонт'])}`)

  const browser = await chromium.launch()
  try {
    const context = async (viewport) => {
      const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 })
      await ctx.addInitScript(() => localStorage.setItem('tg_modal_dismissed_at', String(Date.now())))
      // Роботы админки работы не делают: страж проверяет страницу, а не обход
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
    // Порядок блоков в спросе карточки — по data-testid детей
    const order = loc => loc.locator('[data-testid=offer-demand]').evaluate(el => [...el.children].map(c => c.dataset.testid ?? c.tagName.toLowerCase()))

    // 2) плитка, 1366
    const desk = await context({ width: 1366, height: 900 })
    await open(desk.page)
    const dog = card(desk.page, 'PK-6601')
    check(await textIn(dog, 'offer-narrow-phrase') === '«робот собака»', `точная фраза робота-собаки: ${await textIn(dog, 'offer-narrow-phrase')}`)
    check(await textIn(dog, 'offer-kind-site') === 'Google показал сайт 22 раза за 3 месяца · «кибер собака»', `показы Google — по роботам-собакам: «${await textIn(dog, 'offer-kind-site')}»`)
    check(await textIn(dog, 'offer-kind-ours') === 'Таких на сайте 3, в наличии 2', `свои товары — роботы-собаки: «${await textIn(dog, 'offer-kind-ours')}»`)
    check(!sp(await dog.textContent()).includes('лего роботы'), '«лего роботы» на карточке робота-собаки нет')
    check(await dog.locator('[data-testid=offer-demand-site], [data-testid=offer-demand-ours]').count() === 0, 'у темы показов и «На сайте» нет — их дал вид')
    check((await textIn(dog, 'offer-demand-volume'))?.endsWith('100 поисков в месяц по теме · скоро сезон'), `«скоро сезон» — у спроса темы: «${await textIn(dog, 'offer-demand-volume')}»`)
    check(await dog.locator('[data-testid=offer-guess]').count() === 0, 'фраза разбора совпала с точной — «Такое ищут как» её не повторяет')
    const dogOrder = await order(dog)
    check(dogOrder.join() === 'offer-narrow,offer-kind,offer-topic', `вид — под точной фразой, тема — ниже: ${dogOrder.join(', ')}`)

    const umbrella = card(desk.page, 'PK-6602')
    check(await textIn(umbrella, 'offer-guess-phrase') === '«детский зонт»', `зонт: запрос разбора — ${await textIn(umbrella, 'offer-guess-phrase')}`)
    check(await textIn(umbrella, 'offer-kind-ours') === 'Таких на сайте нет' && /text-red-700/.test(await umbrella.locator('[data-testid=offer-kind-ours]').getAttribute('class')), `зонт: «Таких на сайте нет» красным: «${await textIn(umbrella, 'offer-kind-ours')}»`)
    check(await umbrella.locator('[data-testid=offer-kind-site]').count() === 0, 'зонт: Google сайт не показывал — строки нет')
    const umbrellaOrder = await order(umbrella)
    check(umbrellaOrder.indexOf('offer-kind') === umbrellaOrder.indexOf('offer-guess') + 1, `зонт: вид — сразу под «Такое ищут как»: ${umbrellaOrder.join(', ')}`)

    const spider = card(desk.page, 'PK-6603')
    const spiderOrder = await order(spider)
    check(await textIn(spider, 'offer-guess-volume') === 'спрос ещё не проверен', `паук: запрос разбора ещё не проверен: ${await textIn(spider, 'offer-guess-volume')}`)
    check(spiderOrder.join() === 'offer-narrow,offer-topic,offer-guess,offer-kind', `паук: «Такое ищут как» под темой, вид — под ним: ${spiderOrder.join(', ')}`)
    const spiderLines = [await textIn(spider, 'offer-kind-site'), await textIn(spider, 'offer-kind-ours')]
    check(spiderLines.join(' / ') === 'Google показал сайт 4 раза за 3 месяца · «робот паук» / Таких на сайте нет', `паук: «${spiderLines.join('» / «')}»`)

    const transformer = card(desk.page, 'PK-6604')
    check(await transformer.locator('[data-testid=offer-kind]').count() === 0, 'без разбора ИИ — строк вида нет')
    const tSite = await textIn(transformer, 'offer-demand-site')
    const tOurs = await textIn(transformer, 'offer-demand-ours')
    check(/^Google показал сайт \d+ раза? за 3 месяца · «лего роботы»$/.test(tSite ?? '') && /^На сайте \d+, в наличии \d+ · скоро сезон$/.test(tOurs ?? ''), `без разбора — тема как раньше: «${tSite}» / «${tOurs}»`)
    if (SHOTS) {
      await dog.screenshot({ path: `${SHOTS}/offer-kind-1366.png` })
      await spider.screenshot({ path: `${SHOTS}/offer-kind-1366-unchecked.png` })
    }

    // 3) список
    await desk.page.locator('[data-testid=offers-view-list]').click()
    await desk.page.locator('[data-testid=offer-row]').first().waitFor({ timeout: 10000 })
    const row = article => desk.page.locator('[data-testid=offer-row]', { hasText: article })
    check(await textIn(row('PK-6601'), 'offer-row-kind') === 'Таких на сайте 3, в наличии 2', `список: робот-собака — «${await textIn(row('PK-6601'), 'offer-row-kind')}»`)
    check(await textIn(row('PK-6602'), 'offer-row-kind') === 'Таких на сайте нет', `список: зонт — «${await textIn(row('PK-6602'), 'offer-row-kind')}»`)
    check(await row('PK-6604').locator('[data-testid=offer-row-kind]').count() === 0, 'список: без разбора — строки вида нет')
    if (SHOTS)
      await desk.page.locator('[data-testid=offers-group]').first().screenshot({ path: `${SHOTS}/offer-kind-list.png` })
    await desk.page.locator('[data-testid=offers-view-grid]').click()

    // 4) телефон 390: строки вида не вылезают за карточку
    const phone = await context({ width: 390, height: 844 })
    await open(phone.page)
    const fit = await card(phone.page, 'PK-6601').evaluate((el) => {
      const box = el.getBoundingClientRect()
      const lines = [...el.querySelectorAll('[data-testid=offer-kind] span')].map(s => s.getBoundingClientRect())
      return { page: document.documentElement.scrollWidth, lines: lines.length, inside: lines.every(r => r.left >= box.left - 0.5 && r.right <= box.right + 0.5) }
    })
    check(fit.page <= 390 && fit.lines >= 2 && fit.inside, `390: прокрутки вбок нет, строки вида внутри карточки: ${JSON.stringify(fit)}`)
    if (SHOTS)
      await card(phone.page, 'PK-6601').screenshot({ path: `${SHOTS}/offer-kind-390.png` })
    await phone.ctx.close()

    // 5) цифр DataForSEO на странице нет — строки «Такое ищут как» нет, запрос показывают строки вида
    await desk.ctx.route(/\/api\/admin\/supplier-offers\?/, async (route) => {
      const res = await route.fetch()
      const json = await res.json()
      route.fulfill({ response: res, json: { ...json, narrow: null } })
    })
    await open(desk.page)
    const bare = card(desk.page, 'PK-6601')
    const bareLines = [await bare.locator('[data-testid=offer-guess]').count(), await textIn(bare, 'offer-kind-phrase'), await textIn(bare, 'offer-kind-ours')]
    check(bareLines.join(' / ') === '0 / «робот собака» / Таких на сайте 3, в наличии 2', `без цифр DataForSEO — запрос в строках вида: ${bareLines.join(' / ')}`)
    await desk.ctx.close()
  }
  finally {
    await browser.close()
  }

  // 6) Описатель: ПОИСК ПО САЙТУ — запросы о таких же товарах, а не темы «Роботы»
  const w = await api('/api/admin/content-writer/product', adminToken, { id: ids.dog, item: 0 })
  check(w.status === 200 && !!w.json?.name, `Описатель написал текст: ${w.status} ${w.text.slice(0, 120)}`)
  const dogSite = siteBlock(ai.writes.at(-1) ?? '')
  check(dogSite.includes('Такие товары («робот собака»):') && !dogSite.includes('Тема «'), `блок — по виду товара, а не по теме:\n${dogSite}`)
  check(/^- кибер собака — 10 показов, место 9$/m.test(dogSite) && /^- робот собака купить — 5 показов, место 16$/m.test(dogSite), 'запросы роботов-собак: «кибер собака» со страницы нашей собаки, «робот собака купить» — две страницы сложены')
  check(!/лего роботы|гидроэлектрический|робот мини|мягкая собака|^- робот собака —/m.test(dogSite), '«лего роботы», чужой робот, один показ, мягкая собака и фраза из СПРОС — мимо')
  // «Не использовать» из «Прокачать ИИ» — мимо и здесь
  psql(`INSERT INTO public.ai_knowledge_rules (kind, text) VALUES ('stop', 'кибер собака');`)
  const stopped = await api('/api/admin/content-writer/product', adminToken, { id: ids.dog, item: 0 })
  const stoppedSite = siteBlock(ai.writes.at(-1) ?? '')
  check(stopped.status === 200 && stoppedSite.includes('Такие товары («робот собака»):') && !stoppedSite.includes('кибер собака') && /^- робот собака купить — 5 показов/m.test(stoppedSite), `«Не использовать» — мимо: ${stopped.status}\n${stoppedSite}`)
  psql(`DELETE FROM public.ai_knowledge_rules;`)
  const t = await api('/api/admin/content-writer/product', adminToken, { id: ids.transformer, item: 0 })
  const tSiteBlock = siteBlock(ai.writes.at(-1) ?? '')
  // С 14.12.2026 запросы темы проходят фильтр «подходит товару»: «робот собака» и «робот паук» трансформеру не уходят
  check(t.status === 200 && !tSiteBlock.includes('Такие товары') && !/робот собака|робот паук|гидроэлектрический/.test(tSiteBlock), `без разбора ИИ — по теме, и только подходящее трансформеру: ${t.status}\n${tSiteBlock}`)

  // 7) Эталоны владельца (16.12.2026): нет эталонов — промпт как был; есть — эталон товара вторым блоком, без кеша
  check(ai.systems.length >= 3 && ai.systems.every(sys => sys.length === 1 && sys[0].cache === 'ephemeral'), `без эталонов — системный промпт одним блоком в кеше: ${ai.systems.map(sys => sys.length).join(',')}`)
  psql(`INSERT INTO public.ai_gold_examples (entity_type, entity_name, meta_description, body_text, notes) VALUES
  ('product', 'Эталон стража вида', 'Эталонное SEO стража вида', '<h2>Эталон стража вида</h2><p>Эталонный текст.</p>', 'страж offer-kind'),
  ('category', 'Раздел стража вида', NULL, '<p>Раздел — не для товаров</p>', 'страж offer-kind');`)
  const g = await api('/api/admin/content-writer/product', adminToken, { id: ids.dog, item: 0 })
  const gs = ai.systems.at(-1) ?? []
  check(g.status === 200 && gs.length === 2 && gs[0].cache === 'ephemeral' && gs[1].cache === null && gs[0].text.startsWith('Ты пишешь тексты')
    && gs[1].text.startsWith('ВНИМАНИЕ! Вот примеры идеальных эталонных текстов нашего магазина. Строго подражай их стилю, тону и структуре:\n\nЭТАЛОН 1 — товар «Эталон стража вида»\nSEO описание: Эталонное SEO стража вида\nОписание:\n<h2>Эталон стража вида</h2>')
    && !gs[1].text.includes('Раздел стража вида'), `эталон товара — Описателю вторым блоком без кеша, эталон раздела — мимо: ${g.status}, блоков ${gs.length}\n${(gs[1]?.text ?? '').slice(0, 200)}`)

  check(!errors.length, `ошибок в консоли нет: ${errors.slice(0, 3).join(' | ')}`)
  check(!failedResponses.length, `ответов 4xx/5xx нет: ${failedResponses.slice(0, 5).join(', ')}`)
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
  aiStub.close()
}
console.log(fails.length ? `\nПРОВАЛОВ: ${fails.length}` : '\nВсё зелёное')
process.exit(fails.length ? 1 : 0)
