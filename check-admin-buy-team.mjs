/**
 * Страж «Команды закупа» (11.12.2026). Владелец: «чтобы они реально ходили
 * к умному закупу и делали работу на самом деле»; ответы 11.12: трое новых
 * (Читатель, Оценщик, Описатель), Главный один на всех; DataForSEO — сам,
 * не чаще раза в сутки; бюджет закупу — отдельный, $10; тексты — черновиком
 * в «На одобрение».
 *
 * Telegram (t.me/s, 127.0.0.1:3199) и модель Anthropic (127.0.0.1:8788) —
 * подставные. Канал, поставщик, новинки, наш товар и фразы спроса — пробные;
 * всё убирается в finally. Проверяется делом: собранные и прочитанные посты,
 * подобранные запросы, журнал и расход.
 *
 * С 24.12.2026 Описатель сам не пишет: обход текстов не делает, а в форме «На
 * сайт» видно, что ему передали роботы, и текст появляется только по кнопке.
 *
 * «В эталоны» (16.12.2026): у текста Описателя рядом с «Одобрить — на сайт» и
 * «Не брать» — третья кнопка, «На сайт» с отметкой «В эталоны» (?gold=1).
 * Само сохранение в эталоны проверяет check-admin-supplier-offers.mjs.
 *
 *   SHOTS=<папка> node check-admin-buy-team.mjs --base=http://localhost:3142
 *   (сервер — с TELEGRAM_WEB=http://127.0.0.1:3199 и AI_STUB_URL=http://127.0.0.1:8788)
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
const WEB = 'http://127.0.0.1:3199'
const CHANNEL = 'probe_buy'
const AI_KEY = `sk-ant-api03-PROBEbuy${'x'.repeat(24)}Q7zX`
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mPo33EDAAP5AiCMelXAAAAAAElFTkSuQmCC', 'base64')
const STAMP = Date.now()
const HOT = 'пробная кукла ветеринар'
const MID = 'пробный набор кубиков'
const OURS = 'пробный толокар'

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
const sp = t => (t ?? '').replace(/\s+/g, ' ').trim()

// ---------- заглушка t.me/s: три новых поста за сутки ----------

const posts = [2001, 2002, 2003].map((id, i) => ({ id, date: new Date(Math.floor((STAMP - (3 - i) * 3_600_000) / 1000) * 1000).toISOString().replace('.000Z', '+00:00'), text: `Артикул PB-${id}<br/>Цена ${id} ₸` }))
// delay — медленный t.me для гонки двух сборов (3в); hits — сколько раз листали канал
const tg = { delay: 0, hits: 0 }
const web = http.createServer(async (req, res) => {
  const url = new URL(req.url, WEB)
  if (/^\/file\/\d+\.png$/.test(url.pathname)) {
    res.writeHead(200, { 'content-type': 'image/png', 'content-length': PNG.length })
    return res.end(PNG)
  }
  if (url.pathname !== `/s/${CHANNEL}`) {
    res.writeHead(302, { location: '/' })
    return res.end()
  }
  tg.hits++
  if (tg.delay)
    await new Promise(r => setTimeout(r, tg.delay))
  // Первый сбор листает назад (?before=), следующие — вперёд (?after=)
  const before = Number(url.searchParams.get('before'))
  const after = Number(url.searchParams.get('after'))
  const page = posts.filter(p => (!before || p.id < before) && (!after || p.id > after))
  const html = page.map(p => `<div class="tgme_widget_message_wrap js-widget_message_wrap"><div class="tgme_widget_message js-widget_message" data-post="${CHANNEL}/${p.id}">
<div class="tgme_widget_message_bubble"><a class="tgme_widget_message_photo_wrap 1 2" href="https://t.me/${CHANNEL}/${p.id}" style="width:800px;background-image:url('${WEB}/file/${p.id}.png')"><div class="tgme_widget_message_photo" style="padding-top:75%"></div></a><div class="tgme_widget_message_text js-message_text" dir="auto">${p.text}</div>
<div class="tgme_widget_message_footer"><span class="tgme_widget_message_meta"><a class="tgme_widget_message_date" href="https://t.me/${CHANNEL}/${p.id}"><time datetime="${p.date}" class="time">12:00</time></a></span></div></div></div></div>`).join('\n')
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
  res.end(`<html><body><div class="tgme_channel_info"></div><section class="tgme_channel_history">${html}</section></body></html>`)
})

// ---------- заглушка модели ----------

const ai = { reads: [], queries: 0, guesses: 0, writes: [], readDelay: 0 }
const aiStub = http.createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://x')
  const send = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  const chunks = []
  req.on('data', c => chunks.push(c))
  req.on('end', async () => {
    // Курс Нацбанка заглушка не отдаёт: сервер держит удачный курс в памяти до конца дня
    // по Алматы, и стражи после этого на том же стенде видели бы его вместо своего
    // (check-admin-supplier-offers сверяет и курс, и что сервер спросил его сам). Без
    // ленты сервер берёт курс из кода и не запоминает его; тенге здесь не проверяются (12.12.2026)
    if (req.method === 'GET' && pathname === '/nbk/rates_all.xml')
      return res.writeHead(404).end()
    if (req.headers['x-api-key'] !== AI_KEY)
      return send(401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } })
    if (req.method === 'GET' && pathname.startsWith('/v1/models/'))
      return send(200, { type: 'model', id: pathname.slice(11), display_name: 'Claude', created_at: '2026-01-01T00:00:00Z', capabilities: { image_input: { supported: true }, effort: { low: { supported: true }, medium: { supported: true }, high: { supported: true } } } })
    if (req.method !== 'POST' || pathname !== '/v1/messages')
      return send(404, { type: 'error', error: { type: 'not_found_error', message: pathname } })
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
    const reply = (text, usage) => send(200, { id: `msg_${STAMP}_${Math.random()}`, type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text }], stop_reason: 'end_turn', stop_sequence: null, usage: { cache_creation_input_tokens: 0, cache_read_input_tokens: 0, ...usage } })
    const system = Array.isArray(body.system) ? body.system.map(b => b.text ?? '').join('\n') : String(body.system ?? '')
    const userText = typeof body.messages?.[0]?.content === 'string' ? body.messages[0].content : ''
    if (system.startsWith('Ты помогаешь закупщику')) {
      ai.queries++
      const list = JSON.parse(userText.slice(userText.indexOf('[')))
      return reply(JSON.stringify({ items: list.map(it => ({ id: it.id, queries: [`${it.name} пробно`, `${it.name} купить пробно`] })) }), { input_tokens: 800, output_tokens: 200 })
    }
    if (system.startsWith('Ты разбираешь товары')) {
      ai.guesses++
      const list = JSON.parse(userText.slice(userText.indexOf('Товары:\n') + 'Товары:\n'.length))
      return reply(JSON.stringify({ items: list.map(it => ({ id: it.id, query: `пробные игрушки ${it.id}`, topic: 0 })) }), { input_tokens: 600, output_tokens: 150 })
    }
    if (system.includes('ЗАДАНИЕ: тексты для карточки товара')) {
      const parts = Array.isArray(body.messages?.[0]?.content) ? body.messages[0].content : []
      const data = parts.find(b => b.type === 'text')?.text ?? ''
      const article = /Код модели \(артикул с коробки\): (\S+)/.exec(data)?.[1] ?? '?'
      ai.writes.push({ article, model: body.model, demand: data.includes(HOT) })
      return reply(JSON.stringify({
        name: `Кукла-ветеринар ${article} с набором`,
        description: `<h2>Кукла-ветеринар</h2><p>Пробный текст Описателя для ${article}: кукла с набором ветеринара для ролевой игры.</p>`,
        seo_description: `Кукла-ветеринар ${article} с набором для ролевой игры. Купить в Ухтышке с доставкой по Алматы и Казахстану.`,
        category: 0,
        brand: 0,
        new_brand: '',
      }), { input_tokens: 3000, output_tokens: 700 })
    }
    // Чтение поста: артикул и цена из подписи
    const content = body.messages?.[0]?.content ?? []
    const caption = (Array.isArray(content) ? content.find(b => b.type === 'text')?.text : '') ?? ''
    const article = /PB-\d+/.exec(caption)?.[0] ?? null
    ai.reads.push({ article, images: Array.isArray(content) ? content.filter(b => b.type === 'image').length : 0 })
    if (ai.readDelay)
      await new Promise(r => setTimeout(r, ai.readDelay))
    const price = Number(/Цена (\d+)/.exec(caption)?.[1]) || null
    return reply(JSON.stringify({ items: [{ name: `Пробная игрушка ${article}`, article, brand: null, price_text: price, price_image: null, price_note: null, age: '3+', confidence: 'high', doubt: null, variants: [] }] }), { input_tokens: 2500, output_tokens: 300 })
  })
})

// ---------- пробный закуп ----------

const emails = { admin: `probe-buy-admin-${STAMP}@example.com`, buyer: `probe-buy-buyer-${STAMP}@example.com` }
const users = []
const ids = {}
const errors = []
const failedResponses = []
let started = false

function seed() {
  ids.supplier = psql(`INSERT INTO public.suppliers (name) VALUES (:'n') RETURNING id;`, { n: `Пробный поставщик закупа ${STAMP}` }).split('\n')[0]
  ids.channel = psql(`INSERT INTO public.supplier_channels (supplier_id, username, title, chat_type, web_preview) VALUES (:'s', :'u', 'Пробный канал закупа', 'channel', true) RETURNING id;`, { s: ids.supplier, u: CHANNEL }).split('\n')[0]
  ids.category = psql(`INSERT INTO public.categories (name, slug, href) VALUES ('Пробный закуп', :'s', :'h') RETURNING id;`, { s: `probe-buy-${STAMP}`, h: `/catalog/probe-buy-${STAMP}` }).split('\n')[0]
  // Наш товар с артикулом новинки — её Описатель пропускает: это «Дозаказать»
  ids.product = psql(`INSERT INTO public.products (name, slug, price, category_id, is_active, stock_quantity, sku, description) VALUES ('Пробный толокар наш', :'s', 9990, :'c', true, 2, 'PB-OURS-1', 'Пробный толокар, уже на сайте') RETURNING id;`, { s: `probe-buy-ours-${STAMP}`, c: ids.category }).split('\n')[0]
  const old = new Date(STAMP - 2 * 86_400_000).toISOString()
  const offer = (msg, name, article, phrase) => psql(`INSERT INTO public.supplier_offers (channel_id, message_id, posted_at, caption, post_url, status, read_items, read_model, read_at, search_queries, queries_at, demand_guess, guessed_at)
    VALUES (:'ch', :msg, :'at', :'cap', :'url', 'new', :'items'::jsonb, 'anthropic/claude-haiku-5-5', now(), :'q'::jsonb, now(), '[{"v": 2}]'::jsonb, now()) RETURNING id;`, {
    ch: ids.channel,
    msg,
    at: old,
    cap: `Артикул ${article}`,
    url: `https://t.me/${CHANNEL}/${msg}`,
    items: JSON.stringify([{ name, article, brand: null, price_text: 5000, price_image: null, price_note: null, age: '3+', confidence: 'high', doubt: null, variants: [] }]),
    q: JSON.stringify([[{ v: 3 }, phrase]]),
  }).split('\n')[0]
  ids.hot = offer(900, 'Кукла ветеринар пробная', 'PB-HOT-1', HOT)
  ids.mid = offer(901, 'Набор кубиков пробный', 'PB-MID-1', MID)
  ids.ours = offer(902, 'Толокар пробный', 'PB-OURS-1', OURS)
  psql(`INSERT INTO public.market_demand_keywords (keyword, search_volume) VALUES (:'a', 500), (:'b', 40), (:'c', 900);`, { a: HOT, b: MID, c: OURS })
  psql(`SELECT vault.create_secret(:'k', 'ai_key_anthropic');`, { k: AI_KEY })
}

async function cleanup() {
  if (!started)
    return
  try {
    if (ids.channel) {
      const files = await fetch(`${SUPA}/storage/v1/object/list/supplier-photos`, { method: 'POST', headers: serviceHeaders, body: JSON.stringify({ prefix: ids.channel, limit: 1000 }) }).then(r => r.json()).catch(() => [])
      const paths = Array.isArray(files) ? files.filter(f => f.id).map(f => `${ids.channel}/${f.name}`) : []
      if (paths.length)
        await fetch(`${SUPA}/storage/v1/object/supplier-photos`, { method: 'DELETE', headers: serviceHeaders, body: JSON.stringify({ prefixes: paths }) })
    }
    psql(`DELETE FROM public.supplier_offers WHERE channel_id IN (SELECT id FROM public.supplier_channels WHERE supplier_id = :'s');
DELETE FROM public.supplier_channels WHERE supplier_id = :'s';
DELETE FROM public.suppliers WHERE id = :'s';
DELETE FROM public.products WHERE id = :'p';
DELETE FROM public.categories WHERE id = :'c';
DELETE FROM public.market_demand_keywords WHERE keyword LIKE 'пробн%';
DELETE FROM public.market_demand_runs;
DELETE FROM public.ai_usage_daily;
-- Спрос товаров наливает команда знаний: при открытии админки она ходит первой
DELETE FROM public.product_search_volume;
DELETE FROM vault.secrets WHERE name = 'ai_key_anthropic';
DELETE FROM public.ai_settings WHERE key LIKE '%\\_lease';`, { ch: ids.channel ?? '00000000-0000-0000-0000-000000000000', s: ids.supplier ?? '00000000-0000-0000-0000-000000000000', p: ids.product ?? '00000000-0000-0000-0000-000000000000', c: ids.category ?? '00000000-0000-0000-0000-000000000000' })
    // Журнал агента — только для записи и чтения у service_role; чистим владельцем таблицы
    psql(`DELETE FROM public.ai_agent_log;`)
  }
  catch (e) {
    console.error('уборка:', e.message)
  }
  for (const id of users)
    await fetch(`${SUPA}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: serviceHeaders }).catch(() => {})
}

/**
 * Провод Главного к тому, кого он будит: путь, где кончается и что перечёркивает. Перечёркивать
 * нельзя ничего — ни текст, ни облака, ни планшет (7.12.2026: на 1366 он шёл по подписи Главного и
 * по имени Проверяющего). Каждый отрезок пути — с подложкой 6 px — против строк текста сцены и
 * рамок облаков; роботы не в счёт — провод от ног одного к ногам другого. До 23.12.2026 — в
 * check-admin-ai-team.mjs: на «Прокачать ИИ» вместо этой сцены теперь библиотека.
 */
async function wireOf(pg, id) {
  return pg.evaluate((robot) => {
    const team = document.querySelector('[data-testid=buy-team]')
    const path = team.querySelector('[data-testid=ak-team-wire]')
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
    const li = [...team.querySelectorAll('[data-testid=ak-team-robot]')]
    const rect = e => e.getBoundingClientRect()
    const bots = li.map(e => rect(e.querySelector('svg.ak-robot')))
    const clouds = li.map(e => rect(e.querySelector('[data-testid=ak-team-cloud]')))
    const main = rect(team.querySelector('[data-testid=ak-team-main]'))
    const bot = bots[li.findIndex(e => e.dataset.robot === robot)]
    return {
      d: path.getAttribute('d'),
      crosses: out,
      sparks: team.querySelectorAll('[data-testid=ak-team-spark]').length,
      // Конец провода относительно робота, в долях: 0 — левый край и макушка, 1 — правый край и ступни
      end: [(box.left + x - bot.left) / bot.width, (box.top + y - bot.top) / bot.height].map(v => Math.round(v * 100) / 100),
      row: Math.max(...bots.map(b => b.top)) - Math.min(...bots.map(b => b.top)) <= 1,
      column: li.every((e, i) => i === 0 || rect(e).top >= rect(li[i - 1]).bottom),
      side: bots.every((b, i) => b.right <= clouds[i].left + 1 && clouds[i].right <= innerWidth),
      mainLeft: main.right <= rect(li[0]).left,
      mainAbove: main.bottom <= rect(li[0]).top,
      cloudMin: Math.round(Math.min(...clouds.map(c => c.width))),
      overflow: document.documentElement.scrollWidth - innerWidth,
    }
  }, id)
}

async function main() {
  await new Promise(r => web.listen(3199, '127.0.0.1', r))
  await new Promise(r => aiStub.listen(8788, '127.0.0.1', r))
  if (psql(`SELECT (SELECT count(*) FROM public.supplier_channels) + (SELECT count(*) FROM public.supplier_offers) + (SELECT count(*) FROM public.ai_agent_log)
    + (SELECT count(*) FROM public.market_demand_runs) + (SELECT count(*) FROM public.ai_usage_daily) + (SELECT count(*) FROM public.product_search_volume)
    + (SELECT count(*) FROM vault.secrets WHERE name LIKE 'ai\\_key\\_%' OR name LIKE 'dataforseo%') + (SELECT count(*) FROM public.ai_settings WHERE key NOT LIKE '%\\_lease');`) !== '0') {
    throw new Error('На локальной базе уже есть каналы, товары поставщиков, журнал агента, проверки спроса, спрос товаров, расход ИИ, ключи или настройки ИИ — страж их не трогает')
  }
  if (psql(`SELECT count(*) FROM public.market_demand_keywords WHERE keyword LIKE 'пробн%';`) !== '0')
    throw new Error('На локальной базе уже есть пробные фразы спроса')
  started = true
  seed()

  const adminId = await createUser(emails.admin)
  const buyerId = await createUser(emails.buyer)
  users.push(adminId, buyerId)
  makeAdmin(adminId)
  const adminToken = await tokenFor(emails.admin)
  const buyerToken = await tokenFor(emails.buyer)

  // 1) доступ
  const paths = ['facts', 'texts']
  const posts_ = ['collect', 'assess', 'demand', 'serp']
  const denied = [...await Promise.all(paths.map(p => api(`/api/admin/buy-agent/${p}`, buyerToken))), ...await Promise.all(posts_.map(p => api(`/api/admin/buy-agent/${p}`, buyerToken, {})))]
  check(denied.every(r => r.status === 403), `покупателю — 403: ${denied.map(r => r.status).join(', ')}`)
  check((await api('/api/admin/buy-agent/facts', null)).status === 401, 'без входа — 401')

  // 2) сводка до обхода: канал ждёт; Описатель сам ничего не ищет (24.12.2026)
  const f0 = (await api('/api/admin/buy-agent/facts', adminToken)).json?.state
  check(f0?.channels?.total === 1 && f0.channels.due === 1, `канал ждёт сбора: ${JSON.stringify(f0?.channels)}`)
  check(f0?.describe?.today === 0 && f0.describe.pending === 0 && !('candidates' in f0.describe), `очереди на тексты у Описателя нет: ${JSON.stringify(f0?.describe)}`)
  check(f0?.key?.read === true && f0.key.write === true, `ключи моделей: ${JSON.stringify(f0?.key)}`)
  check(f0?.money?.spentUsd === 0 && f0.money.budgetUsd === 10, `бюджет закупа $10, потрачено 0: ${JSON.stringify(f0?.money)}`)
  check(f0?.demand?.key === false && f0.demand.today === false, `DataForSEO без ключа: ${JSON.stringify(f0?.demand)}`)

  // 3) аренда: два сбора разом — второй «занято», модель за посты платит раз
  ai.readDelay = 1500
  const [c1, c2] = await Promise.all([api('/api/admin/buy-agent/collect', adminToken, {}), new Promise(r => setTimeout(r, 300)).then(() => api('/api/admin/buy-agent/collect', adminToken, {}))])
  ai.readDelay = 0
  const pair = [c1.json, c2.json]
  check(pair.some(r => r?.added === 3 && r.read === 3) && pair.some(r => r?.off === 'busy'), `два сбора разом: один собрал 3 и прочёл 3, второй — занято: ${JSON.stringify(pair)}`)
  check(ai.reads.length === 3 && ai.reads.every(r => r.images === 1), `модель читала каждый пост раз, с фото: ${JSON.stringify(ai.reads)}`)
  const collectLog = psql(`SELECT status || '|' || (cost_usd > 0) || '|' || summary FROM public.ai_agent_log WHERE task = 'buy_collect';`)
  check(collectLog === 'done|true|«Пробный канал закупа»: новых постов 3, прочитано 3', `журнал Читателя с расходом: ${collectLog}`)
  // Сбор свежий — канал больше не ждёт; сбор кнопкой сразу после — «нечего»
  const again = (await api('/api/admin/buy-agent/collect', adminToken, {})).json
  check(again?.off === 'none', `канал собран меньше 6 ч назад — Читателю нечего: ${JSON.stringify(again)}`)

  // 3б) канал не открывается: сбой — ответом, а не 500; повтор — через 6 ч, а не при каждом открытии админки
  ids.gone = psql(`INSERT INTO public.supplier_channels (supplier_id, username, title, chat_type, web_preview) VALUES (:'s', 'probe_buy_gone', 'Пробный канал — закрылся', 'channel', true) RETURNING id;`, { s: ids.supplier }).split('\n')[0]
  const gone = await api('/api/admin/buy-agent/collect', adminToken, {})
  check(gone.status === 200 && gone.json?.channel === 'Пробный канал — закрылся' && /больше не видны без аккаунта/.test(gone.json?.error ?? ''), `канал не открылся — сбой ответом, а не 500: ${gone.status} ${JSON.stringify(gone.json)}`)
  const f2 = (await api('/api/admin/buy-agent/facts', adminToken)).json?.state
  check(f2?.channels?.due === 0 && f2.channels.failing === 1 && (f2.channels.failNote ?? '').startsWith('Посты канала больше не видны без аккаунта') && f2.failed?.reader === 1, `после сбоя канал ждёт 6 ч, причина — в сводке: ${JSON.stringify(f2?.channels)}, сбоев Читателя ${f2?.failed?.reader}`)
  check((await api('/api/admin/buy-agent/collect', adminToken, {})).json?.off === 'none', 'второй сбор сразу — сбойный канал не дёргаем')

  // 3в) Читатель и кнопка «Собрать» в одном канале разом (у кнопки аренды нет). Сбор,
  //     кончившийся позже, не откатывает «прочитано до» того, кто ушёл дальше: иначе
  //     следующий сбор листает канал заново. Медленный сбор — кнопкой, без новых постов;
  //     «ушёл дальше» — запись в базу, пока он ждёт t.me (стенд, 11.12.2026: 1045 вместо 1060)
  tg.delay = 1500
  const hits = tg.hits
  const slow = api('/api/admin/supplier-offers/collect', adminToken, { channelId: ids.channel })
  for (const end = Date.now() + 10000; tg.hits === hits && Date.now() < end;)
    await new Promise(r => setTimeout(r, 50))
  psql(`UPDATE public.supplier_channels SET collected_up_to = 2999, collected_at = now() WHERE id = :'ch';`, { ch: ids.channel })
  const late = await slow
  tg.delay = 0
  const upTo = psql(`SELECT collected_up_to FROM public.supplier_channels WHERE id = :'ch';`, { ch: ids.channel })
  check(late.status === 200 && late.json?.added === 0 && upTo === '2999', `сбор, кончившийся позже, не откатил прочитанное (2999): ${late.status} ${JSON.stringify(late.json)}, прочитано до ${upTo}`)
  psql(`UPDATE public.supplier_channels SET collected_up_to = 2003 WHERE id = :'ch';`, { ch: ids.channel })

  // 4) браузер: обход с дашборда — Оценщик делает работу, Читатель спит, Описатель ждёт кнопки
  const browser = await chromium.launch()
  try {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 })
    await ctx.addInitScript(() => localStorage.setItem('tg_modal_dismissed_at', String(Date.now())))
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

    await page.goto(`${BASE}/admin/purchasing`, { waitUntil: 'load', timeout: 120000 })
    const TEAM = '[data-testid=buy-team]'
    await page.waitForSelector(TEAM, { timeout: 30000 })
    const robots = await page.locator(`${TEAM} [data-testid=ak-team-robot]`).evaluateAll(els => els.map(e => e.dataset.robot))
    check(robots.join() === 'reader,assessor,describer', `«Команда закупа»: ${robots.join(', ')}`)
    check(sp(await page.locator(`${TEAM} h2`).textContent()) === 'Команда закупа', 'заголовок «Команда закупа»')
    // Будит недолго, а waitForSelector смотрит раз в полсекунды: кого будит — пишет наблюдатель в самой странице
    await page.evaluate((sel) => {
      const main = document.querySelector(sel)
      const seen = window.__woke = [main.dataset.target]
      new MutationObserver(() => seen.push(main.dataset.target)).observe(main, { attributes: true, attributeFilter: ['data-target'] })
    }, `${TEAM} [data-testid=ak-team-main]`)
    // Главный один на обе команды: ходит по админке, а здесь его дом — в сцене не дыра
    const mainHome = async (pg = page) => pg.evaluate(() => {
      const bot = document.querySelector('[data-testid=robots-bot][data-robot=main]')
      const home = document.querySelector('[data-testid=buy-team] [data-robot-home=main]')
      if (!bot || !home)
        return { none: !bot ? 'бота нет' : 'места нет' }
      const r = bot.getBoundingClientRect()
      const h = home.getBoundingClientRect()
      return { mode: bot.dataset.mode, dx: Math.round((r.left + r.width / 2) - (h.left + h.width / 2)), dy: Math.round(r.bottom - h.bottom) }
    })
    let atHome = await mainHome()
    for (const t0 = Date.now(); !(atHome.mode === 'home' && Math.abs(atHome.dx) <= 1 && Math.abs(atHome.dy) <= 1) && Date.now() - t0 < 20000; atHome = await mainHome())
      await new Promise(r => setTimeout(r, 250))
    check(atHome.mode === 'home' && Math.abs(atHome.dx) <= 1 && Math.abs(atHome.dy) <= 1, `Главный пришёл на своё место в «Команде закупа»: ${JSON.stringify(atHome)}`)
    const hidden = await page.locator(`${TEAM} svg.ak-robot`).evaluateAll(els => els.map(e => `${e.closest('[data-robot-home]') ? 'дом' : 'свой'}:${getComputedStyle(e).visibility}`))
    check(hidden.join() === 'дом:hidden,свой:visible,свой:visible,свой:visible', `в сцене спрятан только Главный, трое закупа стоят: ${hidden.join(', ')}`)

    await page.waitForFunction(sel => [...document.querySelectorAll(`${sel} [data-testid=ak-team-step]`)].every(s => s.dataset.status !== 'run' && s.dataset.status !== 'wait'), TEAM, { timeout: 90000 })
      .catch(() => {})
    const woke = (await page.evaluate(() => window.__woke)).filter(Boolean)
    check(woke.includes('assessor') && !woke.includes('describer'), `Главный будит Оценщика, а Описателя — нет: ${woke.join(' → ')}`)
    const plan = await page.locator(`${TEAM} [data-testid=ak-team-step]`).evaluateAll(els => els.map(e => `${e.dataset.step}:${e.dataset.status}:${e.querySelector('[data-testid=ak-team-step-note]')?.textContent?.trim() ?? ''}`))
    console.log('     план:', plan.join(' · '))
    check(plan[0] === 'collect:skip:1 канал не собрался — повтор через 6 ч', `Читатель пропущен — один канал свежий, другой сбоил: ${plan[0]}`)
    check(plan[1] === 'assess:done:запросы — 3, разбор — 3', `Оценщик подобрал запросы трём новинкам: ${plan[1]}`)
    check(plan[2]?.startsWith('demand:skip:нет ключа DataForSEO'), `DataForSEO без ключа — пропуск: ${plan[2]}`)
    // С 13.12.2026 — выдача Google: фраз разбора с объёмом нет (DataForSEO без ключа) — смотреть нечего
    check(plan[3] === 'serp:skip:ходовых фраз без свежей выдачи нет', `выдача Google — пропуск, ходовых фраз нет: ${plan[3]}`)
    check(plan.length === 4, `шагов четыре — писать тексты обход не умеет: ${plan.length}`)
    check(!ai.writes.length && psql(`SELECT count(*) FROM public.supplier_offers WHERE id = :'id' AND written_texts IS NOT NULL AND written_texts <> '{}'::jsonb;`, { id: ids.hot }) === '0', `ходовой новинке без спроса текст не написан: ${JSON.stringify(ai.writes)}`)
    check(ai.queries >= 1 && ai.guesses >= 1, `запросы и разбор — моделью: ${ai.queries}, ${ai.guesses}`)
    const log = psql(`SELECT task || ':' || status || ':' || (cost_usd > 0) FROM public.ai_agent_log WHERE task LIKE 'buy%' ORDER BY id;`).split('\n')
    check(log.join() === 'buy_collect:done:true,buy_collect:failed:false,buy_assess:done:true', `журнал закупа: ${log.join(', ')}`)
    const describer = page.locator(`${TEAM} [data-testid=ak-team-robot][data-robot=describer]`)
    const cloudOf = async pg => sp(await pg.locator(`${TEAM} [data-testid=ak-team-robot][data-robot=describer]`).textContent())
    check((await cloudOf(page)).includes('Напишу, когда нажмёте «Сгенерировать» в форме товара'), `облако Описателя — ждёт кнопки: ${await cloudOf(page)}`)

    // 4б) форма «На сайт»: Описатель на месте, видно, что ему передали; пишет только по кнопке
    const formPage = await ctx.newPage()
    await formPage.goto(`${BASE}/admin/products/new?offer=${ids.hot}&item=0`, { waitUntil: 'load', timeout: 120000 })
    await formPage.waitForSelector('[data-testid=describer-brief-line]', { timeout: 30000 })
    const lines = (await formPage.locator('[data-testid=describer-brief-line]').evaluateAll(els => els.map(e => `${e.dataset.who}: ${e.lastElementChild.lastElementChild.textContent}`))).map(sp)
    check(lines.length === 4 && lines[0].startsWith('reader: Из поста: «') && lines[0].includes('PB-HOT-1') && lines[1].includes(`«${HOT}» ищут 500 раз в месяц`), `в форме — что передали роботы: ${lines.join(' · ')}`)
    check(await formPage.locator('[data-testid=ai-writer-robot]').getAttribute('data-mood') === 'calm' && !ai.writes.length, 'форма открыта — Описатель ждёт, модель не звали')
    if (SHOTS)
      await formPage.locator('[data-testid=ai-writer]').screenshot({ path: `${SHOTS}/describer-form-1366.png` })
    await formPage.setViewportSize({ width: 390, height: 844 })
    const formOver = await formPage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    check(formOver <= 0, `390 px: форма вбок не прокручивается (${formOver})`)
    if (SHOTS)
      await formPage.locator('[data-testid=ai-writer]').screenshot({ path: `${SHOTS}/describer-form-390.png` })
    await formPage.setViewportSize({ width: 1366, height: 900 })
    await formPage.locator('[data-testid=ai-writer-start]').click()
    await formPage.waitForSelector('[data-testid=ai-writer-filled]', { timeout: 30000 })
    check(ai.writes.length === 1 && ai.writes[0].article === 'PB-HOT-1' && ai.writes[0].demand, `по кнопке — один текст, со спросом в задании: ${JSON.stringify(ai.writes)}`)
    if (SHOTS)
      await formPage.locator('[data-testid=ai-writer]').screenshot({ path: `${SHOTS}/describer-done-1366.png` })
    await formPage.close()
    const formLog = psql(`SELECT status || '|' || (cost_usd = 0) FROM public.ai_agent_log WHERE task = 'buy_form';`)
    check(formLog === 'done|true', `в журнале — текст по кнопке, бюджет закупа не тронут: ${formLog}`)
    const f3 = (await api('/api/admin/buy-agent/facts', adminToken)).json?.state
    check(f3?.describe?.today === 1 && f3.describe.pending === 0, `сводка: написан 1, на одобрение ничего не легло: ${JSON.stringify(f3?.describe)}`)
    // Прежний текст, написанный самим до 24.12.2026, — остаётся в «На одобрение»
    psql(`INSERT INTO public.ai_agent_log (task, status, summary, details) VALUES ('buy_describe', 'done', 'пробный прежний текст', jsonb_build_object('offer_id', :'id', 'item', 0, 'phrase', :'ph', 'volume', 500));`, { id: ids.hot, ph: HOT })
    await page.reload({ waitUntil: 'load' })
    await page.waitForSelector(TEAM, { timeout: 30000 })
    check(psql(`SELECT written_texts ? '0' FROM public.supplier_offers WHERE id = :'id';`, { id: ids.hot }) === 't', 'текст лежит у новинки (written_texts)')
    await page.waitForFunction(sel => document.querySelector(`${sel} [data-testid=ak-team-robot][data-robot=describer] [data-testid=ak-team-link]`), TEAM, { timeout: 15000 }).catch(() => {})
    check(/Ждут вас: 1 текст/.test(sp(await describer.locator('[data-testid=ak-team-think]').textContent())), `облако Описателя: ${sp(await describer.locator('[data-testid=ak-team-think]').textContent())}`)
    check(await describer.locator('[data-testid=ak-team-link]').getAttribute('href') === '/admin/ai-drafts#buy-texts', 'ссылка Описателя — в «На одобрение»')
    const reader = page.locator(`${TEAM} [data-testid=ak-team-robot][data-robot=reader]`)
    const readerThink = sp(await reader.locator('[data-testid=ak-team-think]').textContent())
    check(readerThink === '1 канал не собрался: Посты канала больше не видны без аккаунта — проверьте канал на странице «Поставщики»' && await reader.locator('[data-testid=ak-team-link]').getAttribute('href') === '/admin/suppliers', `облако Читателя — причина сбоя и ссылка на «Поставщиков»: ${readerThink}`)
    const clouds = sp(await page.locator(TEAM).textContent())
    check(!clouds.includes('Пробный канал'), 'в облаках и плане нет названий каналов — поставщики только числами')
    const money = sp(await page.locator(`${TEAM} [data-testid=ak-team-money]`).textContent())
    check(/^Бюджет закупа за декабрь: \$0,\d\d из \$10,00$/.test(money), `бюджет закупа на сцене: ${money}`)
    if (SHOTS)
      await page.locator(TEAM).screenshot({ path: `${SHOTS}/buy-team-1366.png` })

    // 5) бюджеты раздельные: у «Прокачать ИИ» расход 0
    const knowledge = (await api('/api/admin/ai-agent/drafts?quiet=1', adminToken)).json?.state
    const buyMoney = (await api('/api/admin/buy-agent/facts', adminToken)).json?.state?.money
    check(knowledge?.spentUsd === 0 && buyMoney?.spentUsd > 0, `расход «Прокачать ИИ» ${knowledge?.spentUsd}, закупа ${buyMoney?.spentUsd}`)
    const knowledgeLog = (knowledge?.log ?? []).map(l => l.task)
    check(!knowledgeLog.some(t => t.startsWith('buy_')), `журнал «Прокачать ИИ» без задач закупа: ${knowledgeLog.join(', ') || 'пусто'}`)

    // 6) «На одобрение»: текст, «Одобрить» ведёт на «На сайт», «Не брать» убирает
    await page.goto(`${BASE}/admin/ai-drafts#buy-texts`, { waitUntil: 'load', timeout: 120000 })
    const card = page.locator('[data-testid=buy-text]')
    await card.first().waitFor({ timeout: 30000 })
    check(await card.count() === 1, `в «На одобрение» один текст: ${await card.count()}`)
    check(sp(await card.locator('[data-testid=buy-text-name]').textContent()) === 'Кукла-ветеринар PB-HOT-1 с набором', 'название — от Описателя')
    check(sp(await card.locator('[data-testid=buy-text-meta]').textContent()).startsWith('500 поисков в месяц по «пробная кукла ветеринар» · написан '), `почему выбран: ${sp(await card.locator('[data-testid=buy-text-meta]').textContent())}`)
    const href = await card.locator('[data-testid=buy-text-approve]').getAttribute('href')
    check(href === `/admin/products/new?offer=${ids.hot}&item=0`, `«Одобрить» — «На сайт» с текстом: ${href}`)
    // «В эталоны» (16.12.2026): рядом с «Одобрить» и «Не брать» — «На сайт» с отметкой «В эталоны»
    const goldLink = card.locator('[data-testid=buy-text-gold]')
    const goldHref = await goldLink.count() ? await goldLink.getAttribute('href') : null
    check(goldHref === `/admin/products/new?offer=${ids.hot}&item=0&gold=1`, `«В эталоны» — «На сайт» с отметкой «В эталоны»: ${goldHref}`)
    const actions = (await card.locator('[data-testid=buy-text-approve], [data-testid=buy-text-skip], [data-testid=buy-text-gold]').allTextContents()).map(sp).join(' | ')
    check(actions === 'Одобрить — на сайт | Не брать | В эталоны', `кнопки рядом: ${actions}`)
    // Телефон: кнопки переносятся, страница вбок не прокручивается. Роботам — пустые сводки: здесь проверяется список
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, storageState: await ctx.storageState() })
    await phone.route(/\/api\/admin\/(?:ai-agent|buy-agent)\/facts/, route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ state: null }) }))
    const pp = await phone.newPage()
    await pp.goto(`${BASE}/admin/ai-drafts#buy-texts`, { waitUntil: 'load', timeout: 120000 })
    const pCard = pp.locator('[data-testid=buy-text]')
    await pCard.first().waitFor({ timeout: 30000 })
    const pOverflow = await pp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    // Пробное нажатие: кнопка видна, на месте и не под нижней панелью — до неё можно долистать и нажать
    const pGold = pCard.locator('[data-testid=buy-text-gold]')
    const pReach = await pGold.click({ trial: true, timeout: 10000 }).then(() => true, () => false)
    check(pOverflow <= 0 && pReach, `390 px: «В эталоны» нажимается, вбок не прокручивается (${pOverflow})`)
    if (SHOTS && pReach) {
      await pGold.evaluate(el => el.scrollIntoView({ block: 'center' }))
      await pp.screenshot({ path: `${SHOTS}/buy-texts-390.png` })
    }
    await phone.close()
    if (SHOTS)
      await page.locator('[data-testid=buy-texts]').screenshot({ path: `${SHOTS}/buy-texts-1366.png` })
    await card.locator('[data-testid=buy-text-skip]').click()
    await page.waitForSelector('[data-testid=buy-texts-empty]', { timeout: 15000 }).then(() => check(true, '«Не брать» — текст ушёл'), () => check(false, '«Не брать» не убрал текст'))
    check(psql(`SELECT status FROM public.supplier_offers WHERE id = :'id';`, { id: ids.hot }) === 'skipped', 'пост — в «Не брать»')

    // 7) телефон и планшет: блок помещается
    for (const [w, h] of [[390, 844], [800, 1024]]) {
      const small = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, storageState: await ctx.storageState() })
      const p = await small.newPage()
      await p.goto(`${BASE}/admin/purchasing`, { waitUntil: 'load', timeout: 120000 })
      await p.waitForSelector(TEAM, { timeout: 30000 })
      const overflow = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      check(overflow <= 0, `${w} px: без горизонтальной прокрутки (${overflow})`)
      // Снимок высокого элемента растягивает окно — фиксированный слой роботов на нём съезжает.
      // Поэтому Главного проверяем на экране: долистать до сцены и дождаться его на месте
      await p.locator(`${TEAM} [data-robot-home=main]`).scrollIntoViewIfNeeded()
      let home = await mainHome(p)
      for (const t0 = Date.now(); !(home.mode === 'home' && Math.abs(home.dx) <= 1 && Math.abs(home.dy) <= 1) && Date.now() - t0 < 20000; home = await mainHome(p))
        await new Promise(r => setTimeout(r, 250))
      check(home.mode === 'home' && Math.abs(home.dx) <= 1 && Math.abs(home.dy) <= 1, `${w} px: Главный на своём месте в сцене: ${JSON.stringify(home)}`)
      if (SHOTS) {
        await p.screenshot({ path: `${SHOTS}/buy-team-${w}-main.png` })
        await p.locator(TEAM).screenshot({ path: `${SHOTS}/buy-team-${w}.png` })
      }
      await small.close()
    }

    // 7б) провод к тому, кого Главный будит, — во всех четырёх раскладках. Видно его только на ходу, поэтому
    // сводка и шаги подставные: шаг стоит, пока не измерим. Будим первого и среднего: к среднему провод
    // идёт под ногами или мимо первого. Разом: у каждой ширины своё окно, на сервер ничего не уходит
    const facts = (await api('/api/admin/buy-agent/facts', adminToken)).json?.state
    const LAYOUTS = [
      // все в ряд, на одной высоте: из-под ног Главного, по зазору, по «полу» — к ногам
      { w: 1366, h: 900, re: /^M \d+ \d+ V \d+ H \d+ V \d+ H \d+ V \d+$/, stands: r => r.row && r.mainLeft, at: ([x, y]) => Math.abs(x - 0.5) < 0.05 && y > 0.8 && y <= 1 },
      // столбиком справа от Главного: по зазору между колонками — в бок корпуса
      { w: 1100, h: 900, re: /^M \d+ \d+ V \d+ H \d+ V \d+ H \d+$/, stands: r => r.column && r.side && r.mainLeft, at: ([x, y]) => x >= 0 && x <= 0.5 && y >= 0.3 && y <= 0.8 },
      // Главный сверху: по левому краю и промежутку над тем, кого будят, — к макушке
      { w: 800, h: 1024, re: /^M \d+ \d+ H 6 V \d+ H \d+ V \d+$/, stands: r => r.column && r.side && r.mainAbove && r.cloudMin >= 250, at: ([x, y]) => Math.abs(x - 0.5) < 0.05 && Math.abs(y) < 0.15 },
      { w: 390, h: 844, re: /^M \d+ \d+ H 6 V \d+ H \d+ V \d+$/, stands: r => r.column && r.side && r.mainAbove, at: ([x, y]) => Math.abs(x - 0.5) < 0.05 && Math.abs(y) < 0.15 },
    ]
    const storageState = await ctx.storageState()
    await Promise.all([...LAYOUTS, { ...LAYOUTS[0], still: true }].map(async ({ w, h, re, stands, at, still }) => {
      const name = still ? `${w}, «уменьшить движение»` : w
      const c = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: still ? 'reduce' : 'no-preference', storageState })
      const state = { ...facts, channels: { total: 1, due: 1, failing: 0, failNote: null, lastAt: null }, assess: { queries: 2, guess: 2 }, demand: null, serp: null, describe: { today: 0, words: 24, pending: 0 }, key: { read: true, write: true }, money: { spentUsd: 1, budgetUsd: 10, globalOut: false } }
      const steps = Object.fromEntries(['collect', 'assess'].map((k) => {
        let go
        return [k, { wait: new Promise(r => (go = r)), go }]
      }))
      await c.route('**/api/admin/ai-agent/facts', r => r.fulfill({ json: { state: null } }))
      await c.route('**/api/admin/buy-agent/facts', r => r.fulfill({ json: { state } }))
      await c.route('**/api/admin/buy-agent/assess', async (r) => {
        await steps.assess.wait
        state.assess = { queries: 0, guess: 0 }
        await r.fulfill({ json: { queries: 2, guess: 2, more: false } })
      })
      await c.route('**/api/admin/buy-agent/collect', async (r) => {
        await steps.collect.wait
        state.channels = { ...state.channels, due: 0 }
        await r.fulfill({ json: { added: 0, read: 0, failed: 0, more: false } })
      })
      const p = await c.newPage()
      p.on('pageerror', e => errors.push(`${name}: ${e.message}`))
      try {
        await p.goto(`${BASE}/admin/purchasing`, { waitUntil: 'load', timeout: 120000 })
        for (const [step, id, who] of [['collect', 'reader', 'Читателя'], ['assess', 'assessor', 'Оценщика']]) {
          const woken = await p.waitForSelector(`${TEAM}:has([data-testid=ak-team-main][data-target=${id}]) [data-testid=ak-team-wire]`, { state: 'attached', timeout: 30000 }).then(() => true, () => false)
          await p.waitForTimeout(400)
          const wire = woken ? await wireOf(p, id) : null
          check(!!wire && re.test(wire.d) && at(wire.end) && stands(wire) && wire.overflow <= 0, `${name}: провод к роботу — Главный будит ${who}: ${wire ? `${wire.d}, конец ${wire.end.join(' и ')}` : 'провода нет'}`)
          check(wire?.crosses.length === 0 && wire.sparks === (still ? 0 : 1), `${name}: ничего не перечёркивает (${wire?.crosses.join(', ')}), искр ${wire?.sparks}`)
          if (SHOTS && !still)
            await p.locator(TEAM).screenshot({ path: `${SHOTS}/buy-wire-${id}-${w}.png` })
          if (still) {
            const anim = await p.evaluate(sel => [...document.querySelectorAll(`${sel} *`)].map(e => getComputedStyle(e).animationName).filter(a => a !== 'none'), TEAM)
            check(!anim.length, `${name}: в сцене ничего не бежит: ${anim.slice(0, 4).join(', ')}`)
          }
          steps[step].go()
        }
        check(await p.waitForFunction(sel => !document.querySelector(`${sel} [data-testid=ak-team-wire]`), TEAM, { timeout: 15000 }).then(() => true, () => false), `${name}: обход кончился — провода нет`)
      }
      finally {
        steps.assess.go()
        steps.collect.go()
        await c.close()
      }
    }))
  }
  finally {
    await browser.close()
  }

  // 8) DataForSEO — раз в день: сегодняшняя проверка есть — Оценщик не спрашивает
  //    Запуск — в 00:01 по Алматы: в UTC это ещё вчера, и сводка, сравнивавшая время строкой,
  //    считала его вчерашним до конца дня (поймано в полночь по Алматы, 11.12.2026)
  psql(`INSERT INTO public.market_demand_runs (kind, status, keywords_sent, requested_by, requested_at) VALUES ('offers', 'done', 10, NULL, (date_trunc('day', now() AT TIME ZONE 'Asia/Almaty') + interval '1 minute') AT TIME ZONE 'Asia/Almaty');`)
  const today = (await api('/api/admin/buy-agent/demand', adminToken, {})).json
  check(today?.off === 'today', `сегодня уже проверяли — не спрашивает: ${JSON.stringify(today)}`)
  const f1 = (await api('/api/admin/buy-agent/facts', adminToken)).json?.state
  check(f1?.demand?.today === true && f1.demand.unchecked > 0, `сводка: сегодня проверяли, фраз ждут ${f1?.demand?.unchecked}`)

  // 9) бюджет закупа кончился — Читатель и Оценщик модель не зовут
  psql(`INSERT INTO public.ai_agent_log (task, status, summary, cost_usd) VALUES ('buy_describe', 'skipped', 'пробный расход', 10);`)
  const broke = await Promise.all(['collect', 'assess'].map(p => api(`/api/admin/buy-agent/${p}`, adminToken, {})))
  check(broke.every(r => r.json?.off === 'money'), `бюджет закупа кончился: ${broke.map(r => JSON.stringify(r.json)).join(', ')}`)
  const knowledge2 = (await api('/api/admin/ai-agent/drafts?quiet=1', adminToken)).json?.state
  check(knowledge2?.spentUsd === 0, `а у «Прокачать ИИ» расход по-прежнему 0: ${knowledge2?.spentUsd}`)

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
  web.close()
  aiStub.close()
}
console.log(fails.length ? `\nПРОВАЛОВ: ${fails.length}` : '\nВсё зелёное')
process.exit(fails.length ? 1 : 0)
