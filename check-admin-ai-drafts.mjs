/**
 * Страж «На одобрение» (5.12.2026) — агент «Прокачать ИИ», шаг 2: каждый
 * день страницы на 8–25 месте в Google с наибольшими показами (с 7.12 — от 30
 * показов, вперёд с бо́льшим спросом) получают черновик текста (Claude
 * Sonnet), владелец одобряет или отклоняет. План
 * согласован владельцем 4.12: 5 черновиков в день, черновик ждёт 2 недели,
 * бюджет агента $10 в месяц.
 *
 * «В эталоны» (16.12.2026): кнопка рядом с «Одобрить» и «Отклонить» одобряет
 * черновик и кладёт текст в эталоны; следующий черновик получает эталон вторым
 * блоком системного промпта (первый, с правилами, — по-прежнему в кеше).
 *
 * Иконки (16.12.2026): черновик одобряется функцией базы, мимо проверки иконок
 * в сторах админки, и 7–9.12 на сайт легли тексты с именами, которых нет в
 * наборе (пустое место вместо иконки). Подставная модель отвечает разделу
 * пунктом с прежним `direct-hit` — в черновике и на странице должен быть
 * `bullseye` (триггер из миграции 20261216140000_icon_names_fix).
 *
 * Запросы Search Console страж кладёт в базу сам (как после «Обновить»),
 * модель — подставная Anthropic (127.0.0.1:8788). Разделы, бренд и товары —
 * пробные, со своими слагами; всё убирается в finally.
 *
 *   SHOTS=<папка> node check-admin-ai-drafts.mjs --base=http://localhost:3142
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

if (!/localhost|127\.0\.0\.1/.test(BASE))
  throw new Error('Только локальный стенд: страж заводит пользователей, ключ ИИ и пробный каталог')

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

// ---------- пробный каталог и запросы Google ----------

const stamp = Date.now()
const ROOT = `probe-ad-${stamp}`
const CHILD = `probe-ad-child-${stamp}`
const BRAND = `probe-ad-brand-${stamp}`
const ROOT_NAME = 'Проба черновиков'
const CHILD_NAME = 'Толокары (проба черновиков)'
/*
 * Товары: [слаг, название, в наличии, показы, место]. В очередь — 6 товаров
 * в наличии и раздел на 8–25 месте; «нет в наличии», «первое место» и «Ж»
 * (20 показов за 3 месяца — меньше 30, хоть спрос и наибольший) — мимо.
 */
const PRODUCTS = [
  ['a', 'Толокар проба А', true, 900, 11],
  ['b', 'Толокар проба Б', true, 700, 9],
  ['c', 'Толокар проба В', true, 500, 14],
  ['d', 'Толокар проба Г', true, 300, 20],
  ['e', 'Толокар проба Д', true, 150, 24],
  ['f', 'Толокар проба Е', true, 100, 12],
  ['i', 'Толокар проба Ж', true, 20, 12],
  ['g', 'Толокар нет в наличии', false, 5000, 10],
  ['h', 'Толокар на первом месте', true, 4000, 2],
]
const CHILD_SHOWS = 600
const slugOf = k => `probe-ad-${k}-${stamp}`

// ---------- подставная модель ----------

const AI_KEY = `sk-ant-proba-${stamp}`
const ai = { calls: [], fail: new Set(), delay: 0 }
function readBody(req) {
  return new Promise((resolve) => {
    const chunks = []
    req.on('data', c => chunks.push(c))
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
  })
}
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
  const name = /- (?:Название товара \(не менять\)|Название раздела): ([^\n]+)/.exec(user)?.[1] ?? '?'
  const product = system.includes('ЗАДАНИЕ: тексты для карточки товара')
  ai.calls.push({ name, at: new Date().toISOString().slice(11, 19), product, model: body.model, effort: body.output_config?.effort, format: body.output_config?.format?.type, cache: body.system?.[0]?.cache_control?.type ?? null, blocks: Array.isArray(body.system) ? body.system.length : 1, gold: body.system?.[1]?.text ?? '', goldCache: body.system?.[1]?.cache_control?.type ?? null, ownerRules: system.includes('- Пиши «толокар», а не «каталка»'), queries: /ЗАПРОСЫ СТРАНИЦЫ[^\n]*\n((?:- [^\n]*\n?)*)/.exec(user)?.[1]?.trim().split('\n') ?? [], user })
  if (ai.delay)
    await new Promise(r => setTimeout(r, ai.delay))
  if (ai.fail.has(name))
    return send(500, { type: 'error', error: { type: 'api_error', message: 'Internal server error' } })
  const reply = product
    ? { description: `<h2 data-icon="fluent-emoji-flat:racing-car">${name} — новый текст</h2><p>Агент переписал описание.</p><script>alert(1)</script>`, seo_description: name.endsWith('Б') ? 'Коротко' : `${name}: толокар для детей от года — купить в Ухтышке с доставкой по Алматы и Казахстану, самовывоз бесплатно` }
    : { seo_title: `Толокары для детей в Алматы | Ухтышка`, seo_text: `<h2 data-icon="fluent-emoji-flat:racing-car">Толокары — новый текст</h2><p>Текст раздела.</p><ul><li data-icon="fluent-emoji-flat:direct-hit">Как выбрать толокар</li></ul>` }
  send(200, { id: `msg_${ai.calls.length}`, type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: JSON.stringify(reply) }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 4000, output_tokens: 1000, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 } })
})

const sp = t => (t ?? '').replace(/\s+/g, ' ').trim()
const emails = { admin: `ad-admin-${stamp}@probe.local`, buyer: `ad-buyer-${stamp}@probe.local` }
const users = []
const errors = []
const failedResponses = []
const ids = {}
let started = false

async function main() {
  await new Promise(r => aiStub.listen(8788, '127.0.0.1', r))
  if (psql(`SELECT to_regprocedure('public.ai_agent_draft_decide(bigint, boolean, uuid)') IS NOT NULL;`) !== 't')
    throw new Error('На локальной базе нет миграции 20261205120000_ai_agent_drafts')
  if (psql(`SELECT to_regprocedure('public.product_search_volume_refresh()') IS NOT NULL;`) !== 't')
    throw new Error('На локальной базе нет миграции 20261206120000_product_search_volume')
  if (psql(`SELECT to_regclass('public.ai_gold_examples') IS NOT NULL;`) !== 't')
    throw new Error('На локальной базе нет миграции 20261216130000_ai_gold_examples')
  if (psql(`SELECT (SELECT count(*) FROM public.ai_agent_drafts) + (SELECT count(*) FROM public.ai_agent_log) + (SELECT count(*) FROM public.ai_knowledge_refreshes) + (SELECT count(*) FROM public.ai_knowledge_rules) + (SELECT count(*) FROM public.ai_knowledge_checks) + (SELECT count(*) FROM public.ai_usage_daily) + (SELECT count(*) FROM public.product_search_volume) + (SELECT count(*) FROM vault.secrets WHERE name LIKE 'ai\\_key\\_%') + (SELECT count(*) FROM public.ai_settings WHERE key IN ('ai_budget', 'content_writer_model')) + (SELECT count(*) FROM public.ai_gold_examples);`) !== '0')
    throw new Error('На локальной базе уже есть черновики, журнал агента, спрос товаров, знания ИИ, ключ, настройки ИИ или эталоны — страж их не трогает')
  started = true

  ids.root = psql(`INSERT INTO public.categories (name, slug, href) VALUES (:'n', :'s', :'h') RETURNING id;`, { n: ROOT_NAME, s: ROOT, h: `/catalog/${ROOT}` }).split('\n')[0]
  ids.child = psql(`INSERT INTO public.categories (name, slug, href, parent_id, seo_text, meta_title) VALUES (:'n', :'s', :'h', :'p', '<p>Старый текст раздела</p>', 'Толокары — ручной заголовок | Ухтышка') RETURNING id;`, { n: CHILD_NAME, s: CHILD, h: `/catalog/${ROOT}/${CHILD}`, p: ids.root }).split('\n')[0]
  ids.brand = psql(`INSERT INTO public.brands (name, slug) VALUES ('Проба бренд черновиков', :'s') RETURNING id;`, { s: BRAND }).split('\n')[0]
  ids.products = {}
  for (const [k, name, inStock] of PRODUCTS) {
    // У «Б» ручное meta_description — черновик пишет SEO-описание туда, где его видит Google
    ids.products[k] = psql(`INSERT INTO public.products (name, slug, price, category_id, brand_id, is_active, stock_quantity, description, seo_description, meta_description, sku)
      VALUES (:'n', :'s', 15990, :'c', :'b', true, :'q', :'d', 'Старое SEO', :'m', :'k') RETURNING id;`, { n: name, s: slugOf(k), c: ids.child, b: ids.brand, q: inStock ? 3 : 0, d: `<p>Старое описание ${name}</p>`, m: k === 'b' ? 'Ручное SEO Б' : '', k: `T-${k}` }).split('\n')[0]
  }
  psql(`UPDATE public.products SET meta_description = NULL WHERE meta_description = '' AND slug LIKE 'probe-ad-%';`)
  const refresh = psql(`INSERT INTO public.ai_knowledge_refreshes (source, window_start, window_end, phrases, pages, new_phrases) VALUES ('search_console', current_date - 92, current_date - 3, 20, 10, 20) RETURNING id;`).split('\n')[0]
  const rows = []
  for (const [k, , , shows, place] of PRODUCTS) {
    rows.push([`толокар ${k}`, `/catalog/products/${slugOf(k)}`, 'product', ids.products[k], null, Math.round(shows * 0.7), place])
    rows.push([`толокар детский ${k}`, `/catalog/products/${slugOf(k)}`, 'product', ids.products[k], null, Math.round(shows * 0.3), place])
  }
  rows.push(['толокары для детей', `/catalog/${ROOT}/${CHILD}`, 'category', null, ids.child, CHILD_SHOWS - 50, 15])
  rows.push(['толокар на каспи', `/catalog/${ROOT}/${CHILD}`, 'category', null, ids.child, 50, 15])
  for (const [phrase, page, kind, product, category, shows, place] of rows) {
    psql(`INSERT INTO public.ai_knowledge_phrases (source, phrase, page, page_kind, product_id, category_id, impressions, clicks, position, refresh_id)
      VALUES ('search_console', :'ph', :'pg', :'k', NULLIF(:'pr', '')::uuid, NULLIF(:'ca', '')::uuid, :'sh', 0, :'po', :'r');`, { ph: phrase, pg: page, k: kind, pr: product ?? '', ca: category ?? '', sh: shows, po: place, r: refresh })
  }
  psql(`INSERT INTO public.ai_knowledge_rules (kind, text) VALUES ('stop', 'толокар на каспи'), ('rule', 'Пиши «толокар», а не «каталка»');`)

  const adminId = await createUser(emails.admin)
  const buyerId = await createUser(emails.buyer)
  users.push(adminId, buyerId)
  makeAdmin(adminId)
  const adminToken = await tokenFor(emails.admin)
  const buyerToken = await tokenFor(emails.buyer)

  // 1) доступ и ввод
  const denied = [
    await api('/api/admin/ai-agent/drafts', buyerToken),
    await api('/api/admin/ai-agent/run', buyerToken, {}),
    await api('/api/admin/ai-agent/drafts/1', buyerToken, { approve: true }),
    await api('/api/admin/ai-agent/approve-all', buyerToken, { ids: [1] }),
  ]
  check(denied.every(r => r.status === 403), `покупателю — 403: ${denied.map(r => r.status).join(', ')}`)
  check((await api('/api/admin/ai-agent/drafts', null)).status === 401, 'без входа — 401')
  const bad = [
    await api('/api/admin/ai-agent/drafts/abc', adminToken, { approve: true }),
    await api('/api/admin/ai-agent/drafts/1', adminToken, { approve: 'да' }),
    await api('/api/admin/ai-agent/approve-all', adminToken, { ids: [] }),
  ]
  check(bad.every(r => r.status === 400), `негодный ввод — 400: ${bad.map(r => r.status).join(', ')}`)

  // 2) без ключа Anthropic — не пишет, говорит почему
  const noKey = await api('/api/admin/ai-agent/drafts', adminToken)
  check(noKey.json?.state?.key === false && noKey.json.state.queue === 7 && noKey.json.state.today === 0, `без ключа: key ${noKey.json?.state?.key}, в очереди ${noKey.json?.state?.queue} (6 товаров и раздел; «Ж» — меньше 30 показов)`)
  // Спрос (шаг 4): первое открытие за день пересчитывает и пишет в журнал
  const probeIds = Object.values(ids.products)
  check(noKey.json.state.demand?.refreshedAt && psql(`SELECT count(*) || '|' || min(summary) FROM public.ai_agent_log WHERE task = 'demand';`).startsWith('1|Спрос товаров пересчитан: у ')
    && psql(`SELECT count(*) FROM public.product_search_volume WHERE product_id = ANY (:'p'::uuid[]);`, { p: `{${probeIds.join(',')}}` }) === '9', `спрос пересчитан при открытии, в журнале: ${psql(`SELECT summary FROM public.ai_agent_log WHERE task = 'demand';`)}`)
  // Дальше — спрос проб не известен, очередь по показам (как в шаге 2); местные темы «Спроса» не мешают
  psql(`UPDATE public.product_search_volume SET search_volume = NULL WHERE product_id = ANY (:'p'::uuid[]);`, { p: `{${probeIds.join(',')}}` })
  // «Ж» — спрос наибольший, показов 20: проверка 6.12 — такие вставали впереди страниц с сотнями показов.
  // Тема снята, как после её удаления (ON DELETE SET NULL): за спрос раздела «Ж» не голосует
  psql(`UPDATE public.product_search_volume SET search_volume = 9000, topic_id = NULL WHERE product_id = :'p';`, { p: ids.products.i })
  const runNoKey = await api('/api/admin/ai-agent/run', adminToken, {})
  check(runNoKey.json?.off === 'key' && ai.calls.length === 0, `без ключа — off key, модель не звали: ${runNoKey.text}`)

  psql(`SELECT vault.create_secret(:'k', 'ai_key_anthropic');`, { k: AI_KEY })

  const browser = await chromium.launch()
  try {
    // С 9.12 обход Главного идёт с любой страницы админки и сам пишет черновики (шаг «черновики»):
    // через 8 с после открытия дашборда — уже на «Товарах», куда ушёл шаг 12. Здесь проверяются
    // карточка дашборда и «На одобрение», обход — в check-admin-ai-team: сводки ему пустые,
    // и он не начинается. Без этого шаги 12–13 считали его черновики своими (12.12.2026)
    const quietRobots = c => c.route(/\/api\/admin\/(?:ai-agent|buy-agent)\/facts/, route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ state: null }) }))
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 })
    await quietRobots(ctx)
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
    }, { email: emails.admin, password: PASSWORD })
    if (loginError)
      throw new Error(`вход: ${loginError}`)
    const toastTitle = re => page.locator('[data-sonner-toast] [data-title]').filter({ hasText: re })
    const textOf = async loc => sp(await loc.textContent())
    async function toastsGone() {
      await page.mouse.move(0, 0)
      await page.waitForFunction(() => !document.querySelector('[data-sonner-toast]'), null, { timeout: 15000 }).catch(() => {})
    }

    // 3) дашборд: агент дописывает сегодняшние — 5 черновиков
    await page.goto(`${BASE}/admin`, { waitUntil: 'load' })
    await toastTitle(/^Агент написал 5 черновиков$/).waitFor({ timeout: 60000 })
    await page.locator('[data-testid=agent-today-pending]').filter({ hasText: 'На одобрение: 5 черновиков' }).waitFor({ timeout: 20000 })
    check(ai.calls.length === 5, `открыли дашборд — агент написал 5 черновиков (вызовов модели: ${ai.calls.length})`)
    check(ai.calls.map(c => c.name).join(' | ') === 'Толокар проба А | Толокар проба Б | Толокары (проба черновиков) | Толокар проба В | Толокар проба Г', `очередь — частые первыми, без «нет в наличии», «первого места» и «Ж» (20 показов, спрос 9 000): ${ai.calls.map(c => c.name).join(' | ')}`)
    check(ai.calls.every(c => c.model === 'claude-sonnet-5-5' && c.format === 'json_schema' && c.effort === 'low' && c.cache === 'ephemeral' && c.ownerRules), `модель — Sonnet «Текстов для сайта», схема, низкий уровень рассуждений, кеш промпта, правила владельца: ${JSON.stringify(ai.calls.map(({ user, queries, ...c }) => c)[0])}`)
    const catCall = ai.calls.find(c => !c.product)
    check(catCall?.queries.join(' | ') === '- толокары для детей — 550, место 15' && catCall.user.includes('Товары в разделе сейчас (примеры): ') && catCall.user.includes('Толокар проба А') && !catCall.user.includes('Толокар нет в наличии'), `разделу — его запросы без «не использовать» и товары в наличии: ${catCall?.queries.join(' | ')}`)
    check(ai.calls[0].queries.join(' | ') === '- толокар a — 630, место 11 | - толокар детский a — 270, место 11' && ai.calls[0].user.includes('- Текущее описание (переписываем): Старое описание Толокар проба А'), `товару — его запросы и текущее описание: ${ai.calls[0].queries.join(' | ')}`)
    check((await textOf(page.locator('[data-testid=agent-today-log] li').first())).includes('Черновик «Толокар проба Г» — товар, 20-е место, 300 показов'), `журнал на дашборде: «${await textOf(page.locator('[data-testid=agent-today-log] li').first())}»`)
    if (SHOTS)
      await page.locator('[data-testid=agent-today]').screenshot({ path: `${SHOTS}/ad-dashboard-1366.png` })

    const draftRows = psql(`SELECT page_kind || '|' || coalesce(p.name, c.name) || '|' || (SELECT string_agg(k, ',' ORDER BY k) FROM jsonb_object_keys(after) k) || '|' || status || '|' || cost_usd FROM public.ai_agent_drafts d LEFT JOIN public.products p ON p.id = d.product_id LEFT JOIN public.categories c ON c.id = d.category_id ORDER BY d.id;`).split('\n')
    // Sonnet 5.5 по utils/supplierOfferList.ts: $2 и $10 за миллион — 4000 и 1000 токенов = $0.018
    check(draftRows.join(' || ') === [
      'product|Толокар проба А|description,seo_description|pending|0.0180',
      'product|Толокар проба Б|description,meta_description|pending|0.0180',
      'category|Толокары (проба черновиков)|meta_title,seo_text|pending|0.0180',
      'product|Толокар проба В|description,seo_description|pending|0.0180',
      'product|Толокар проба Г|description,seo_description|pending|0.0180',
    ].join(' || '), `черновики — в поля, которые сайт показывает (ручные meta — туда же), цена: ${draftRows.join(' || ')}`)
    check(psql(`SELECT count(*) FROM public.ai_agent_drafts WHERE after ->> 'description' LIKE '%<script%';`) === '0', 'разметка модели почищена — <script> не прошёл')
    const draftIcon = psql(`SELECT (after ->> 'seo_text' LIKE '%data-icon="fluent-emoji-flat:bullseye">Как выбрать толокар%')::text || '|' || (after::text LIKE '%direct-hit%')::text FROM public.ai_agent_drafts WHERE category_id = :'c';`, { c: ids.child })
    check(draftIcon === 'true|false', `иконка, которой нет в наборе (direct-hit), в черновике уже исправлена на bullseye: ${draftIcon}`)
    check(psql(`SELECT count(*) || '|' || sum(cost_usd) FROM public.ai_agent_log WHERE task = 'draft' AND status = 'done';`) === '5|0.0900' && psql(`SELECT input_tokens || '|' || output_tokens FROM public.ai_usage_daily;`) === '20000|5000', 'журнал агента — 5 записей, $0,09; расход — в общий счётчик ИИ')
    const limit = await api('/api/admin/ai-agent/run', adminToken, {})
    check(limit.json?.off === 'limit' && ai.calls.length === 5, `шестой за день — нет: ${limit.text}`)

    // 4) «На одобрение»: было / стало, запросы, предупреждения
    await toastsGone()
    await page.goto(`${BASE}/admin/ai-drafts`, { waitUntil: 'load' })
    await page.locator('[data-testid=ad-draft]').first().waitFor({ timeout: 30000 })
    check(await page.locator('[data-testid=ad-draft]').count() === 5 && await textOf(page.locator('[data-testid=ad-pending-title]')) === 'Ждут решения: 5', 'на странице — 5 черновиков')
    check(await textOf(page.locator('[data-testid=ad-today]')) === 'Написано черновиков: 5 из 5 · в очереди 2 страницы' && await page.locator('[data-testid=ad-write]').isDisabled(), `сегодня 5 из 5, «Написать ещё» не нажать: «${await textOf(page.locator('[data-testid=ad-today]'))}»`)
    const first = page.locator('[data-testid=ad-draft]').filter({ hasText: 'Толокар проба Г' })
    check(await textOf(first.locator('[data-testid=ad-draft-meta]')) === `20-е место в Google · 300 показов за 3 месяца · ждёт до ${new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'Asia/Almaty' }).format(new Date(Date.now() + 14 * 86_400_000))}`, `строка черновика: «${await textOf(first.locator('[data-testid=ad-draft-meta]'))}»`)
    const queryChips = (await first.locator('[data-testid=ad-draft-queries] li').allTextContents()).map(sp).join(' | ')
    check(queryChips === 'толокар d · 210 | толокар детский d · 90', `запросы черновика: «${queryChips}»`)
    check(await first.locator('[data-testid=ad-draft-field-label]').allTextContents().then(t => t.join(',')) === 'Описание,SEO описание', 'поля — «Описание» и «SEO описание»')
    check(await textOf(first.locator('[data-testid=ad-draft-before]').first()) === 'Старое описание Толокар проба Г' && (await textOf(first.locator('[data-testid=ad-draft-after]').first())).startsWith('Толокар проба Г — новый текст'), 'было / стало рядом')
    const draftB = page.locator('[data-testid=ad-draft]').filter({ hasText: 'Толокар проба Б' })
    check((await textOf(draftB.locator('[data-testid=ad-draft-warnings]'))).includes('SEO описание — 7 знаков, нужно 120–160') && await textOf(draftB.locator('[data-testid=ad-draft-before]').nth(1)) === 'Ручное SEO Б', 'короткое SEO — предупреждение; было — ручное SEO-описание')
    if (SHOTS)
      await page.screenshot({ path: `${SHOTS}/ad-1366.png`, fullPage: true })

    // 5) одобрить — текст на сайте; отклонить — страница больше не берётся
    await first.locator('[data-testid=ad-approve]').click()
    await toastTitle(/^«Толокар проба Г» — новый текст на сайте$/).waitFor({ timeout: 15000 })
    check(psql(`SELECT (description LIKE '%Толокар проба Г — новый текст%') || '|' || (seo_description LIKE 'Толокар проба Г: толокар для детей%') || '|' || name FROM public.products WHERE id = :'p';`, { p: ids.products.d }) === 'true|true|Толокар проба Г', 'одобрено — описание и SEO на товаре, название прежнее')
    await page.waitForFunction(() => document.querySelectorAll('[data-testid=ad-draft]').length === 4, null, { timeout: 10000 })
    await toastsGone()
    await page.locator('[data-testid=ad-draft]').filter({ hasText: 'Толокар проба В' }).locator('[data-testid=ad-reject]').click()
    await toastTitle(/^«Толокар проба В» — отклонено$/).waitFor({ timeout: 15000 })
    check(psql(`SELECT description FROM public.products WHERE id = :'p';`, { p: ids.products.c }) === '<p>Старое описание Толокар проба В</p>', 'отклонено — страница не тронута')

    // 6) страницу правили после черновика — одобрение её не затирает
    psql(`UPDATE public.products SET description = '<p>Правка владельца</p>' WHERE id = :'p';`, { p: ids.products.a })
    await toastsGone()
    await page.locator('[data-testid=ad-draft]').filter({ hasText: 'Толокар проба А' }).locator('[data-testid=ad-approve]').click()
    await toastTitle(/^Страницу правили после черновика — текст не тронут$/).waitFor({ timeout: 15000 })
    check(psql(`SELECT description FROM public.products WHERE id = :'p';`, { p: ids.products.a }) === '<p>Правка владельца</p>', 'правка владельца не затёрта')

    // 7) «Одобрить все» — со вторым нажатием
    await toastsGone()
    await page.waitForFunction(() => document.querySelectorAll('[data-testid=ad-draft]').length === 2, null, { timeout: 10000 })
    const all = page.locator('[data-testid=ad-approve-all]')
    await all.click()
    check(sp(await all.textContent()) === 'Точно одобрить все 2?', 'одобрить все — со вторым нажатием')
    await all.click()
    await toastTitle(/^Одобрено 2 черновика$/).waitFor({ timeout: 15000 })
    check(psql(`SELECT (seo_text LIKE '%Толокары — новый текст%') || '|' || meta_title FROM public.categories WHERE id = :'c';`, { c: ids.child }) === 'true|Толокары для детей в Алматы | Ухтышка', 'раздел — текст и заголовок (в ручное поле meta_title, его показывает сайт)')
    check(psql(`SELECT meta_description || '|' || seo_description FROM public.products WHERE id = :'p';`, { p: ids.products.b }) === 'Коротко|Старое SEO', 'у товара с ручным meta — новое SEO туда, seo_description не тронут')
    check(psql(`SELECT (seo_text LIKE '%fluent-emoji-flat:bullseye%')::text || '|' || (seo_text LIKE '%direct-hit%')::text FROM public.categories WHERE id = :'c';`, { c: ids.child }) === 'true|false', 'на странице раздела после одобрения — существующая иконка (bullseye), не direct-hit')
    await page.locator('[data-testid=ad-empty]').waitFor({ timeout: 10000 })
    await page.locator('[data-testid=ad-recent-toggle]').click()
    const recent = await page.locator('[data-testid=ad-recent-item]').evaluateAll(els => els.map(e => [...e.children].map(c => c.textContent.replace(/\s+/g, ' ').trim()).join(' — ')))
    check(recent.length === 5 && recent.some(r => r.startsWith('Толокар проба А — не применён — страницу правили')) && recent.some(r => r.startsWith('Толокар проба В — отклонён')), `решённые — со статусом: ${recent.join(' | ')}`)

    // 8) назавтра: одобренные 4 недели не берутся, отклонённый — никогда, «устаревший» — снова
    psql(`UPDATE public.ai_agent_drafts SET created_at = created_at - interval '1 day';`)
    // …и у «Е» стал известен спрос — встаёт первым, хоть показов у него меньше всех
    psql(`UPDATE public.product_search_volume SET search_volume = 3000 WHERE product_id = :'p';`, { p: ids.products.f })
    // Два прохода разом (дашборд и «На одобрение» открыты вместе; бой 6.12 — 4 лишних вызова модели):
    // модель зовёт один, второй сразу уходит — «занято»
    ai.delay = 1500
    const before2 = ai.calls.length
    const pair = await Promise.all([api('/api/admin/ai-agent/run', adminToken, {}), api('/api/admin/ai-agent/run', adminToken, {})])
    ai.delay = 0
    check(ai.calls.length - before2 === 1 && pair.map(r => r.json?.made).sort().join() === '0,1' && pair.some(r => r.json?.off === 'busy'), `два прохода разом — модель позвана один раз, второй «занято»: вызовов ${ai.calls.length - before2}, ${pair.map(r => r.text).join(' ')}`)
    const next = []
    for (let i = 0; i < 6; i++) {
      const r = await api('/api/admin/ai-agent/run', adminToken, {})
      next.push(r.json)
      if (!r.json?.more)
        break
    }
    check(ai.calls.slice(5).map(c => c.name).join(' | ') === 'Толокар проба Е | Толокар проба А | Толокар проба Д', `назавтра — «Е» со спросом первым, правленый «А» снова; одобренные и отклонённый — нет: ${ai.calls.slice(5).map(c => c.name).join(' | ')}`)
    check(psql(`SELECT search_volume FROM public.ai_agent_drafts WHERE product_id = :'p' ORDER BY id DESC LIMIT 1;`, { p: ids.products.f }) === '3000'
      && psql(`SELECT search_volume IS NULL FROM public.ai_agent_drafts WHERE product_id = :'p' ORDER BY id DESC LIMIT 1;`, { p: ids.products.a }) === 't', 'спрос страницы — в черновике')
    await page.goto(`${BASE}/admin/ai-drafts`, { waitUntil: 'load' })
    const draftE = page.locator('[data-testid=ad-draft]').filter({ hasText: 'Толокар проба Е' })
    await draftE.waitFor({ timeout: 30000 })
    check(/ · спрос 3\s000 в месяц · /.test(await textOf(draftE.locator('[data-testid=ad-draft-meta]'))) && !(await textOf(page.locator('[data-testid=ad-draft]').filter({ hasText: 'Толокар проба Д' }).locator('[data-testid=ad-draft-meta]'))).includes('спрос'), `строка черновика — спрос, где известен: «${await textOf(draftE.locator('[data-testid=ad-draft-meta]'))}»`)
    check(/^Спрос в Google известен у \d+ товар/.test(await textOf(page.locator('[data-testid=ad-demand]'))), `карточка — спрос: «${await textOf(page.locator('[data-testid=ad-demand]'))}»`)
    check(next.at(-1)?.off === null && next.at(-1)?.more === false && (await api('/api/admin/ai-agent/run', adminToken, {})).json?.off === 'empty', `очередь кончилась — empty: ${JSON.stringify(next.at(-1))}`)

    // 9) 2 недели без решения — просрочен, страница снова в очереди
    psql(`UPDATE public.ai_agent_drafts SET expires_at = now() - interval '1 minute' WHERE status = 'pending' AND product_id = :'p';`, { p: ids.products.f })
    const afterExpire = (await api('/api/admin/ai-agent/drafts', adminToken)).json?.state
    check(afterExpire?.pending.length === 2 && afterExpire.queue === 1 && psql(`SELECT status FROM public.ai_agent_drafts WHERE product_id = :'p' ORDER BY id DESC LIMIT 1;`, { p: ids.products.f }) === 'expired', `просроченный — expired, страница снова в очереди: ждут ${afterExpire?.pending.length}, в очереди ${afterExpire?.queue}`)

    // 10) модель сбоит — в журнал, черновика нет. Сбойная страница очередь не запирает: на бою 6.12 (стенд)
    // «А» сбоила — три открытия, шесть вызовов модели, «Б» и «В» ждали. «Д» — снова в очередь, за «Е» со спросом
    psql(`UPDATE public.ai_agent_drafts SET created_at = created_at - interval '1 day';`)
    psql(`UPDATE public.ai_agent_drafts SET expires_at = now() - interval '1 minute' WHERE status = 'pending' AND product_id = :'p';`, { p: ids.products.e })
    ai.fail.add('Толокар проба Е')
    const broken = await api('/api/admin/ai-agent/run', adminToken, {})
    const brokenLog = psql(`SELECT status || '|' || summary || '|' || coalesce(details->>'key', '-') FROM public.ai_agent_log ORDER BY id DESC LIMIT 1;`)
    check(broken.json?.made === 0 && broken.json.error === 'Провайдер перегружен — страницу агент возьмёт завтра' && brokenLog === `failed|Черновик «Толокар проба Е»: Провайдер перегружен — страницу агент возьмёт завтра|product:${ids.products.f}`, `сбой модели — в журнал со страницей и словами агента, черновика нет: ${broken.text} / ${brokenLog}`)
    const afterFail = ai.calls.length
    const second = await api('/api/admin/ai-agent/run', adminToken, {})
    check(second.json?.made === 1 && ai.calls.slice(afterFail).map(c => c.name).join() === 'Толокар проба Д', `сбойная страница сегодня — мимо, следующая пишется: ${ai.calls.slice(afterFail).map(c => c.name).join(' | ')}`)
    const onlyFailed = await api('/api/admin/ai-agent/run', adminToken, {})
    check(onlyFailed.json?.off === 'failing' && ai.calls.length === afterFail + 1, `в очереди только сбойная — до завтра, модель не звали: ${onlyFailed.text}`)
    // Три сбоя за день — до завтра без модели, даже когда есть другие страницы («А» — снова в очереди)
    psql(`UPDATE public.ai_agent_drafts SET expires_at = now() - interval '1 minute' WHERE status = 'pending' AND product_id = :'p';`, { p: ids.products.a })
    psql(`INSERT INTO public.ai_agent_log (task, status, summary, details) VALUES ('draft', 'failed', 'проба: сбой', '{"key": "product:x1"}'), ('draft', 'failed', 'проба: сбой', '{"key": "product:x2"}');`)
    const capped = [await api('/api/admin/ai-agent/run', adminToken, {}), await api('/api/admin/ai-agent/run', adminToken, {})]
    check(capped.every(r => r.json?.off === 'failing') && ai.calls.length === afterFail + 1 && psql(`SELECT count(*) FROM public.ai_agent_log WHERE status = 'skipped' AND summary = 'Черновики: не писал — сегодня уже 3 сбоя, агент продолжит завтра';`) === '1', `три сбоя за день — до завтра без модели, пропуск в журнал один раз: ${capped.map(r => r.text).join(' ')}`)
    ai.fail.clear()
    // Назавтра сбои не в счёт — дальше бюджет
    psql(`UPDATE public.ai_agent_log SET at = at - interval '1 day' WHERE status = 'failed';`)

    // 11) бюджет агента кончился — не пишет, в журнал раз в день
    psql(`INSERT INTO public.ai_agent_log (task, status, summary, cost_usd) VALUES ('cleanup', 'done', 'проба: потрачено до края', 9.9);`)
    const calls = ai.calls.length
    const broke = [await api('/api/admin/ai-agent/run', adminToken, {}), await api('/api/admin/ai-agent/run', adminToken, {})]
    check(broke.every(r => r.json?.off === 'budget') && ai.calls.length === calls, `бюджет $10 кончился — модель не звали: ${broke.map(r => r.text).join(' ')}`)
    check(psql(`SELECT count(*) FROM public.ai_agent_log WHERE status = 'skipped' AND summary = 'Черновики: не писал — кончился бюджет агента на месяц';`) === '1', 'пропуск в журнале — один раз, не на каждое открытие')
    // Общий бюджет ИИ (23.12.2026) — свой расход мал, а писать не на что: журнал называет, какой именно
    psql(`UPDATE public.ai_agent_log SET cost_usd = 0 WHERE summary = 'проба: потрачено до края';
INSERT INTO public.ai_settings (key, value) VALUES ('ai_budget', jsonb_build_object('usd', 0.01, 'since', to_char(now() AT TIME ZONE 'Asia/Almaty', 'YYYY-MM-DD'), 'resetDay', null));`)
    const shared = [await api('/api/admin/ai-agent/run', adminToken, {}), await api('/api/admin/ai-agent/run', adminToken, {})]
    const sharedState = (await api('/api/admin/ai-agent/drafts?quiet=1', adminToken)).json?.state
    check(shared.every(r => r.json?.off === 'budget') && ai.calls.length === calls && sharedState?.globalOut === true && sharedState.spentUsd < 1, `общий бюджет кончился — модель не звали, свой расход ${sharedState?.spentUsd}: ${shared.map(r => r.text).join(' ')}`)
    check(psql(`SELECT count(*) FROM public.ai_agent_log WHERE status = 'skipped' AND summary = 'Черновики: не писал — кончился общий бюджет ИИ';`) === '1', 'в журнале — «общий бюджет ИИ», один раз')
    psql(`DELETE FROM public.ai_settings WHERE key = 'ai_budget';`)

    // 12) ушли с дашборда посреди записи. Проверка 6.12 (стенд): цикл карточки писал в фоне после перехода,
    //     «На одобрение» получала «занято» и показывала 0 черновиков до перезагрузки (в базе — 3)
    psql(`DELETE FROM public.ai_agent_log WHERE summary = 'проба: потрачено до края';`)
    psql(`UPDATE public.ai_agent_drafts SET created_at = created_at - interval '1 day';`)
    psql(`UPDATE public.ai_agent_drafts SET expires_at = now() - interval '1 minute' WHERE status = 'pending' AND product_id = :'p';`, { p: ids.products.e })
    // В очереди — «Е», «А», «Д»; модель отвечает 2,5 с
    ai.delay = 2500
    const writeStarted = async (from) => {
      for (const end = Date.now() + 20000; Date.now() < end; await page.waitForTimeout(100)) {
        if (ai.calls.length > from)
          return true
      }
      return false
    }
    const awayFrom = ai.calls.length
    const awayAt = psql(`SELECT now();`)
    await toastsGone()
    await page.goto(`${BASE}/admin`, { waitUntil: 'load' })
    check(await writeStarted(awayFrom), 'дашборд начал писать')
    await page.locator('a[href="/admin/products"]').first().click()
    await page.waitForURL('**/admin/products')
    const awayLeft = new Date().toISOString().slice(11, 19)
    // Фоновому циклу хватило бы на ещё два черновика
    await page.waitForTimeout(9000)
    const awayDrafts = psql(`SELECT string_agg(p.name, ', ' ORDER BY d.id) FROM public.ai_agent_drafts d JOIN public.products p ON p.id = d.product_id WHERE d.created_at > :'t';`, { t: awayAt })
    check(ai.calls.length - awayFrom === 1 && awayDrafts === 'Толокар проба Е', `ушли с дашборда — начатый дописан, следующие не начаты: вызовов ${ai.calls.length - awayFrom} (${ai.calls.slice(awayFrom).map(c => `${c.name} в ${c.at}`).join(', ')}; ушли в ${awayLeft}), черновики: ${awayDrafts}`)

    // Снова дашборд — и по ссылке карточки в «На одобрение», пока пишется. Страница ждёт «занято» и дописывает очередь сама
    psql(`UPDATE public.ai_agent_drafts SET expires_at = now() - interval '1 minute' WHERE status = 'pending' AND product_id IN (:'a', :'d');`, { a: ids.products.a, d: ids.products.e })
    const linkFrom = ai.calls.length
    await toastsGone()
    await page.goto(`${BASE}/admin`, { waitUntil: 'load' })
    check(await writeStarted(linkFrom), 'дашборд начал писать снова')
    await page.locator('[data-testid=agent-today-pending]').click()
    await page.waitForURL('**/admin/ai-drafts')
    // Ждём, пока всё уляжется: на странице столько, сколько в базе, модель не звали 6 с, страница не пишет
    const settled = async () => {
      let shown = -1
      let inDb = '-'
      for (let end = Date.now() + 45000, seen = ai.calls.length, quietSince = Date.now(); Date.now() < end; await page.waitForTimeout(500)) {
        if (ai.calls.length !== seen) {
          seen = ai.calls.length
          quietSince = Date.now()
        }
        shown = await page.locator('[data-testid=ad-draft]').count()
        inDb = psql(`SELECT count(*) FROM public.ai_agent_drafts WHERE status = 'pending';`)
        if (String(shown) === inDb && Date.now() - quietSince > 6000 && !await page.locator('[data-testid=ad-write]').filter({ hasText: 'Агент пишет' }).count())
          break
      }
      return { shown, inDb }
    }
    const linked = await settled()
    const linkNames = ai.calls.slice(linkFrom).map(c => c.name).join(' | ')
    check(String(linked.shown) === linked.inDb && linkNames === 'Толокар проба А | Толокар проба Д', `«На одобрение» после «занято» — все черновики без перезагрузки: на странице ${linked.shown}, в базе ${linked.inDb}; модель — ${linkNames}`)

    // Ушли с «На одобрение» и вернулись «назад». Страницы удерживаются (keepalive в app.vue): вернувшись, страница
    // показывает базу, а не то, что было, — и дописывает очередь (уходом её остановили, это снова открытие)
    await page.locator('a[href="/admin/products"]').first().click()
    await page.waitForURL('**/admin/products')
    psql(`UPDATE public.ai_agent_drafts SET expires_at = now() - interval '1 minute' WHERE status = 'pending' AND product_id = :'p';`, { p: ids.products.f })
    await api('/api/admin/ai-agent/drafts', adminToken)
    const backFrom = ai.calls.length
    await page.goBack()
    await page.waitForURL('**/admin/ai-drafts')
    const back = await settled()
    const backNames = ai.calls.slice(backFrom).map(c => c.name).join(' | ')
    check(String(back.shown) === back.inDb && backNames === 'Толокар проба Е', `вернулись на «На одобрение» — список свежий, очередь дописана: на странице ${back.shown}, в базе ${back.inDb}; модель — ${backNames}`)
    ai.delay = 0

    // 13) «В эталоны» (16.12.2026): одобрить и в эталоны; следующий черновик — с эталоном в промпте
    await toastsGone()
    check(await textOf(page.locator('[data-testid=ad-gold-count]')) === 'Эталонов пока нет — отметьте лучший черновик «В эталоны», и агенты будут писать как он', `эталонов нет — так и сказано: «${await textOf(page.locator('[data-testid=ad-gold-count]'))}»`)
    const pendingCards = await page.locator('[data-testid=ad-draft]').count()
    check(pendingCards > 0 && await page.locator('[data-testid=ad-draft] [data-testid=ad-gold]').count() === pendingCards, `«В эталоны» — у каждого ждущего черновика (${pendingCards})`)
    const goldCard = page.locator('[data-testid=ad-draft]').filter({ hasText: 'Толокар проба Е' })
    const goldBtns = await goldCard.locator('header button').allTextContents()
    check(goldBtns.map(sp).join(' | ') === 'Одобрить | Отклонить | В эталоны', `кнопки рядом: ${goldBtns.map(sp).join(' | ')}`)
    const goldDraft = psql(`SELECT id FROM public.ai_agent_drafts WHERE status = 'pending' AND product_id = :'p';`, { p: ids.products.f })
    await goldCard.locator('[data-testid=ad-gold]').click()
    await toastTitle(/^«Толокар проба Е» — на сайте и в эталонах$/).waitFor({ timeout: 15000 })
    check(psql(`SELECT status FROM public.ai_agent_drafts WHERE id = :'d';`, { d: goldDraft }) === 'approved'
      && psql(`SELECT (description LIKE '%Толокар проба Е — новый текст%')::text FROM public.products WHERE id = :'p';`, { p: ids.products.f }) === 'true', '«В эталоны» — черновик одобрен, текст на сайте')
    const goldRow = psql(`SELECT entity_type || '|' || entity_name || '|' || (body_text LIKE '<h2%Толокар проба Е — новый текст%')::text || '|' || (body_text NOT LIKE '%<script%')::text || '|' || (meta_description = (SELECT coalesce(after->>'meta_description', after->>'seo_description') FROM public.ai_agent_drafts WHERE id = :'d'))::text || '|' || (meta_title IS NULL)::text || '|' || source_draft_id || '|' || created_by || '|' || is_active || '|' || (notes LIKE 'Владелец отметил «В эталоны» %, черновик №' || :'d' || '; писался под запросы «%')::text FROM public.ai_gold_examples;`, { d: goldDraft })
    check(goldRow === `product|Толокар проба Е|true|true|true|true|${goldDraft}|${adminId}|true|true`, `в эталонах — текст с сайта, SEO-описание, черновик и кто отметил: ${goldRow}`)
    await page.locator('[data-testid=ad-gold-count]').filter({ hasText: /Эталонов: 1 \(/ }).waitFor({ timeout: 10000 })
    check(await textOf(page.locator('[data-testid=ad-gold-count]')) === 'Эталонов: 1 (товары 1, разделы 0) — Писатель и Описатель подражают им', `счётчик эталонов: «${await textOf(page.locator('[data-testid=ad-gold-count]'))}»`)
    // Второе нажатие (две вкладки) — уже решено, второго эталона нет; «В эталоны» без одобрения — отказ
    const again = await api(`/api/admin/ai-agent/drafts/${goldDraft}`, adminToken, { approve: true, gold: true })
    const notApprove = await api(`/api/admin/ai-agent/drafts/${goldDraft}`, adminToken, { approve: false, gold: true })
    check(again.json?.outcome === 'not-pending' && !again.json?.gold && notApprove.status === 400 && psql(`SELECT count(*) FROM public.ai_gold_examples;`) === '1', `повтор — «уже решено», эталон один; без одобрения — 400: ${again.text} / ${notApprove.status}`)
    // Следующий черновик — с эталоном: вторым блоком, после правил; правила — в кеше, эталон — нет
    psql(`UPDATE public.ai_agent_drafts SET created_at = created_at - interval '1 day';`)
    psql(`UPDATE public.ai_agent_drafts SET expires_at = now() - interval '1 minute' WHERE status = 'pending' AND product_id = :'p';`, { p: ids.products.a })
    const goldFrom = ai.calls.length
    const withGold = await api('/api/admin/ai-agent/run', adminToken, {})
    const call = ai.calls[goldFrom]
    check(withGold.json?.made === 1 && call?.name === 'Толокар проба А' && call.blocks === 2 && call.cache === 'ephemeral' && call.goldCache === null
      && call.gold.startsWith('ВНИМАНИЕ! Вот примеры идеальных эталонных текстов нашего магазина. Строго подражай их стилю, тону и структуре:\n\nЭТАЛОН 1 — товар «Толокар проба Е»\nSEO описание: ')
      && call.gold.includes('Описание:\n<h2 data-icon="fluent-emoji-flat:racing-car">Толокар проба Е — новый текст</h2>')
      && call.gold.endsWith('Если эталон спорит с правилами выше — правила важнее.'), `следующий черновик — эталон вторым блоком без кеша: ${call?.name}, блоков ${call?.blocks}, кеш ${call?.cache}/${call?.goldCache}, «${(call?.gold ?? '').slice(0, 160)}»`)
    if (SHOTS) {
      await page.goto(`${BASE}/admin/ai-drafts`, { waitUntil: 'load' })
      await page.locator('[data-testid=ad-draft]').first().waitFor({ timeout: 30000 })
      await page.locator('[data-testid=ad-draft]').first().screenshot({ path: `${SHOTS}/ad-gold-1366.png` })
    }

    // 14) телефон
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, storageState: await ctx.storageState() })
    await quietRobots(phone)
    const p2 = await phone.newPage()
    p2.on('console', m => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && !m.text().includes('[nuxt-gtag]') && errors.push(`390: ${m.text()}`))
    await p2.goto(`${BASE}/admin/ai-drafts`, { waitUntil: 'load' })
    await p2.locator('[data-testid=ad-draft]').first().waitFor({ timeout: 30000 })
    const overflow = await p2.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    check(overflow <= 0, `телефон: без горизонтальной прокрутки (${overflow})`)
    if (SHOTS)
      await p2.screenshot({ path: `${SHOTS}/ad-390.png`, fullPage: true })
    await phone.close()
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
    psql(`DELETE FROM public.ai_gold_examples;
DELETE FROM public.ai_agent_drafts; DELETE FROM public.ai_agent_log; DELETE FROM public.ai_usage_daily;
DELETE FROM public.ai_knowledge_phrases; DELETE FROM public.ai_knowledge_refreshes; DELETE FROM public.ai_knowledge_rules;
-- Проверки Чистильщика «Прокачать ИИ» по фразам стража (12.12.2026: оставались 19, и ai-team с ai-knowledge не стартовали)
DELETE FROM public.ai_knowledge_checks;
DELETE FROM vault.secrets WHERE name = 'ai_key_anthropic'; DELETE FROM public.product_search_volume; DELETE FROM public.ai_settings WHERE key LIKE '%\\_lease' OR key = 'ai_budget';
DELETE FROM public.products WHERE slug LIKE :'p';
DELETE FROM public.brands WHERE slug = :'b';
DELETE FROM public.categories WHERE slug IN (:'c', :'r');`, { p: `probe-ad-%-${stamp}`, b: BRAND, c: CHILD, r: ROOT })
  }
  for (const id of users)
    await fetch(`${SUPA}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: serviceHeaders })
  aiStub.close()
}
console.log(fails.length ? `\nПРОВАЛОВ: ${fails.length}` : '\nВсё зелёное')
process.exit(fails.length ? 1 : 0)
