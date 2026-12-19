/**
 * Страж «Состояние сайта» и платных сервисов на дашборде админки (21.11.2026).
 * Владелец: «в админку нужно завести батарейку состояния сайта и все сервисы
 * платные которые имеются». Сторож (эдж-функция site-watchdog) здесь не
 * запускается — проверки и сбой вставляются в базу, как их пишет он.
 *
 *   sg docker -c "SHOTS=<папка> node check-admin-site-health.mjs --base=http://localhost:3141"
 */
import { Buffer } from 'node:buffer'
import { execFileSync } from 'node:child_process'
import process from 'node:process'
import { chromium } from 'playwright'

const BASE = process.argv.find(a => a.startsWith('--base='))?.slice(7) || 'http://localhost:3141'
const SUPA = 'http://127.0.0.1:54321'
const DB_CONTAINER = 'supabase_db_gvsdevsvzgcivpphcuai'
// Стандартные демо-ключи локального Supabase — публичные
const SERVICE = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU'
const ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0'
const PASSWORD = 'ProbaPassword123!'
const SHOTS = process.env.SHOTS

if (!/localhost|127\.0\.0\.1/.test(BASE))
  throw new Error('Только локальный стенд: страж заводит пользователей и пишет в таблицы сторожа')

const fails = []
function check(ok, text) {
  console.log(`${ok ? '  ok  ' : ' ПРОВАЛ '} ${text}`)
  if (!ok)
    fails.push(text)
}
const sleep = ms => new Promise(r => setTimeout(r, ms))

function psql(sql, vars = {}) {
  const args = ['exec', '-i', DB_CONTAINER, 'psql', '-U', 'postgres', '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1']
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

const stamp = Date.now()
// Метка строк журнала агента, которые страж вставляет на шаге «телефон» (19.12.2026)
const LOG_MARK = `страж состояния сайта ${stamp}`
const emails = { admin: `site-admin-${stamp}@probe.local`, buyer: `site-buyer-${stamp}@probe.local` }
const users = []
const errors = []
const failedResponses = []
let servicesBefore = null
// Дашборд будит агента ИИ (с 5.12.2026): раз в сутки он пересчитывает спрос — пишет product_search_volume
// и строку журнала. Страж возвращает их как было (19.12.2026): иначе страж черновиков агента
// не стартует — «на локальной базе уже есть журнал агента, спрос товаров»
let agentLogMax = null
let demandWasEmpty = false
let started = false

function cleanup() {
  psql(`DELETE FROM public.site_health_checks; DELETE FROM public.site_health_incidents;`)
  if (agentLogMax != null)
    psql(`DELETE FROM public.ai_agent_log WHERE id > :'max';`, { max: agentLogMax })
  if (demandWasEmpty)
    psql(`DELETE FROM public.product_search_volume WHERE true;`)
  if (servicesBefore != null) {
    psql(`DELETE FROM public.paid_services;
INSERT INTO public.paid_services SELECT * FROM json_populate_recordset(null::public.paid_services, :'rows'::json);`, { rows: servicesBefore })
  }
}

async function main() {
  if (psql(`SELECT to_regclass('public.paid_services') IS NOT NULL;`) !== 't')
    throw new Error('На локальной базе нет миграции 20261121120000_site_health')
  if (psql(`SELECT (SELECT count(*) FROM public.site_health_checks) + (SELECT count(*) FROM public.site_health_incidents);`) !== '0')
    throw new Error('На локальной базе уже есть проверки сторожа — страж их не трогает')
  servicesBefore = psql(`SELECT coalesce(json_agg(p), '[]') FROM public.paid_services p;`)
  agentLogMax = psql(`SELECT coalesce(max(id), 0) FROM public.ai_agent_log;`)
  demandWasEmpty = psql(`SELECT NOT EXISTS (SELECT 1 FROM public.product_search_volume);`) === 't'
  started = true
  const adminId = await createUser(emails.admin)
  const buyerId = await createUser(emails.buyer)
  users.push(adminId, buyerId)
  makeAdmin(adminId)
  const adminToken = await tokenFor(emails.admin)
  const buyerToken = await tokenFor(emails.buyer)

  // 1) доступ и ввод
  check((await api('/api/admin/site-health', buyerToken)).status === 403, 'сводка покупателю — 403')
  check((await api('/api/admin/site-health')).status === 401, 'сводка без входа — 401')
  // Роль спрашивается по id из токена ещё до его проверки (21.11.2026) — подделка с id администратора не проходит
  const head = adminToken.split('.')[0]
  const forgedBody = Buffer.from(JSON.stringify({ sub: adminId, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')
  check((await api('/api/admin/site-health', `${head}.${forgedBody}.${Buffer.from('подделка').toString('base64url')}`)).status === 401, 'токен с id администратора и чужой подписью — 401')
  check((await api('/api/admin/site-health', 'not-a-token')).status === 401, 'мусор вместо токена — 401')
  check((await api('/api/admin/paid-services', buyerToken, { name: 'x', period: 'month', currency: 'USD' })).status === 403, 'правка сервиса покупателю — 403')
  const bad = await api('/api/admin/paid-services', adminToken, { name: 'Проба', period: 'month', currency: 'USD', renewsOn: '21.11.2026' })
  check(bad.status === 400 && bad.json?.message === 'Дата продления — ГГГГ-ММ-ДД', `дата не ГГГГ-ММ-ДД — понятный отказ (${bad.json?.message})`)
  check((await api('/api/admin/paid-services', adminToken, { name: 'Проба', period: 'month', currency: 'USD', url: 'http://x' })).status === 400, 'ссылка без https — отказ')

  // 2) сторож ещё не проверял
  let s = (await api('/api/admin/site-health', adminToken)).json
  check(s?.installed === true && s.site.last === null, 'проверок нет — «последней» нет')
  check(s.services.map(x => x.name).join('|') === 'Vercel|Supabase|DataForSEO|Модели ИИ|Домен uhti.kz', `сервисы из миграции: ${s.services.map(x => x.name).join(', ')}`)
  check(s.readings.supabase?.value?.startsWith('база ') && s.readings.supabase.level > 0, `Supabase: размер базы и файлов из лимитов Free («${s.readings.supabase?.value}»)`)

  // 3) сайт лежит: проверки за сутки и открытый сбой, о котором уже написали
  psql(`
INSERT INTO public.site_health_checks (checked_at, url, ok, status, ms, error)
SELECT now() - (g * interval '5 minutes') - interval '20 minutes', u, true, 200, 800, NULL
FROM generate_series(0, 95) g, unnest(ARRAY['https://uhti.kz/', 'https://uhti.kz/catalog']) u;
INSERT INTO public.site_health_checks (checked_at, url, ok, status, ms, error)
SELECT now() - (g * interval '5 minutes'), u, false, 402, 300, '402 — Vercel остановил проект (лимиты или оплата)'
FROM generate_series(0, 3) g, unnest(ARRAY['https://uhti.kz/', 'https://uhti.kz/catalog']) u;
INSERT INTO public.site_health_incidents (started_at, ended_at, reason, alerted_at, recovered_alerted_at) VALUES
  (now() - interval '3 days', now() - interval '3 days' + interval '40 minutes', 'HTTP 500', now() - interval '3 days', now() - interval '3 days' + interval '40 minutes'),
  (now() - interval '2 days', now() - interval '2 days' + interval '5 minutes', 'случайная', NULL, NULL),
  (now() - interval '15 minutes', NULL, '402 — Vercel остановил проект (лимиты или оплата)', now() - interval '10 minutes', NULL);
UPDATE public.paid_services SET renews_on = (now() AT TIME ZONE 'Asia/Almaty')::date + 3 WHERE meter = 'vercel';
UPDATE public.paid_services SET cost = 6000, renews_on = '2027-03-01' WHERE name = 'Домен uhti.kz';
`)
  s = (await api('/api/admin/site-health', adminToken)).json
  check(s.site.down?.reason?.startsWith('402 — Vercel') && s.site.last.ok === false, 'сбой идёт — причина и последняя проверка неудачная')
  check(Math.abs(s.site.uptime24 - 192 / 200) < 0.001, `доступность за сутки — по проверкам (${s.site.uptime24})`)
  check(s.site.incidents.length === 2 && !s.site.incidents.some(i => i.reason === 'случайная'), 'в истории — только сбои, о которых писали')

  const browser = await chromium.launch()
  try {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 })
    await ctx.addInitScript(() => localStorage.setItem('tg_modal_dismissed_at', String(Date.now())))
    ctx.on('page', (page) => {
      page.on('pageerror', e => page.url().startsWith(BASE) && errors.push(e.message))
      page.on('console', m => m.type() === 'error' && page.url().startsWith(BASE) && !m.text().startsWith('Failed to load resource') && !m.text().includes('[nuxt-gtag]') && errors.push(m.text()))
      page.on('response', r => r.url().startsWith(`${BASE}/api/`) && r.status() >= 400 && failedResponses.push(`${r.status()} ${r.url().replace(BASE, '')}`))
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
    const sp = t => (t ?? '').replace(/\s+/g, ' ').trim()

    // Сводка отвечает позже продаж (на бою так и есть: функция в Вашингтоне, база в Сеуле) —
    // продажи не должны съезжать, когда над ними догрузится строка (21.11.2026).
    // То же — карточка «Агент ИИ сегодня» (19.12.2026): она стоит между строкой и продажами и грузится
    // своим запросом, тяжёлым (очередь Писателя). Отвечал позже продаж — карточка появлялась и сдвигала их
    // на 204 px; страж ловил это, только когда запрос случайно опаздывал. Теперь он задержан нарочно
    let healthRequests = 0
    page.on('request', r => r.url().startsWith(`${BASE}/api/admin/site-health`) && healthRequests++)
    await page.route('**/api/admin/site-health', async (r) => {
      await sleep(1500)
      await r.continue()
    })
    await page.route('**/api/admin/ai-agent/drafts*', async (r) => {
      await sleep(2500)
      await r.continue()
    })
    await page.goto(`${BASE}/admin`)
    const yOf = sel => page.locator(sel).first().evaluate(e => Math.round(e.getBoundingClientRect().top + window.scrollY))
    const heightOf = sel => page.locator(sel).first().evaluate(e => Math.round(e.getBoundingClientRect().height)).catch(() => null)
    await page.locator('[data-testid=stats-cards]').waitFor({ timeout: 20000 })
    const statsBefore = await yOf('[data-testid=stats-cards]')
    const stripLoading = await page.locator('[data-testid=site-health-strip]').getAttribute('data-state')
    const agentBefore = await page.locator('[data-testid=agent-today]').count() ? await heightOf('[data-testid=agent-today]') : null
    await page.waitForFunction(() => !['loading', undefined].includes(document.querySelector('[data-testid=site-health-strip]')?.dataset.state), null, { timeout: 20000 })
    await page.locator('[data-testid=agent-today-budget]').waitFor({ timeout: 20000 })
    await page.waitForLoadState('networkidle')
    const statsAfter = await yOf('[data-testid=stats-cards]')
    const agentAfter = await heightOf('[data-testid=agent-today]')
    check(stripLoading === 'loading' && statsBefore === statsAfter, `продажи на месте, пока догружаются строка сайта и агент ИИ (${statsBefore} → ${statsAfter}, строка была «${stripLoading}»)`)
    check(agentBefore != null && agentBefore === agentAfter, `место под «Агент ИИ сегодня» занято сразу: ${agentBefore ?? 'карточки ещё нет'} → ${agentAfter} px`)
    await page.unroute('**/api/admin/site-health')
    await page.unroute('**/api/admin/ai-agent/drafts*')
    check(healthRequests === 1, `сводка запрошена один раз на строку и карточки (${healthRequests})`)
    const strip = page.locator('[data-testid=site-health-strip]')
    check(await strip.getAttribute('data-state') === 'empty' && sp(await strip.locator('[data-testid=strip-headline]').textContent()) === 'Сайт не открывается', 'строка над продажами: «Сайт не открывается», красная')
    const alerts = await strip.locator('[data-testid=strip-alert]').evaluateAll(els => els.map(e => `${e.dataset.level}:${e.textContent.trim()}`))
    check(alerts[0]?.startsWith('bad:402 — Vercel остановил проект') && alerts.some(a => /^warn:Vercel: продление .*через 3 дн/.test(a)), `строка: причина сбоя и скорое продление (${alerts.join(' | ')})`)
    const panel = page.locator('[data-testid=site-health]')
    await panel.waitFor({ timeout: 20000 })
    const [stripY, statsY, panelY] = [await yOf('[data-testid=site-health-strip]'), await yOf('[data-testid=stats-cards]'), await yOf('[data-testid=site-health]')]
    check(stripY < statsY && statsY < panelY, `порядок: строка (${stripY}) → продажи (${statsY}) → карточки сайта (${panelY})`)
    if (SHOTS)
      await page.screenshot({ path: `${SHOTS}/dashboard-top-1366.png`, fullPage: false })
    await page.click('[data-testid=strip-more]')
    await page.waitForFunction(() => window.scrollY > 300, null, { timeout: 5000 }).catch(() => {})
    await sleep(400)
    // Заголовок не просто в окне, а виден: плавающая шапка сайта его закрывала
    const heading = await page.evaluate(() => {
      const h = document.querySelector('[data-testid=site-health-details] h2')
      const r = h.getBoundingClientRect()
      const top = document.elementFromPoint(r.left + 20, r.top + r.height / 2)
      return { top: Math.round(r.top), visible: r.top >= 0 && r.bottom <= window.innerHeight && (top === h || h.contains(top)), covering: top?.closest('header')?.tagName ?? top?.tagName }
    })
    check(heading.visible, `«Сайт и сервисы» в строке ведёт к карточкам — заголовок виден (верх ${heading.top}, в точке — ${heading.covering})`)
    check(await panel.getAttribute('data-state') === 'empty' && sp(await page.locator('[data-testid=site-health-headline]').textContent()) === 'Сайт не открывается', 'панель: «Сайт не открывается», красная')
    check(sp(await page.locator('[data-testid=site-health-note]').textContent()).startsWith('402 — Vercel остановил проект'), `панель: причина — «${sp(await page.locator('[data-testid=site-health-note]').textContent()).slice(0, 60)}»`)
    check(await page.locator('[data-testid=site-health-incidents] p').count() === 3, 'панель: в истории два сбоя')
    // Список сервисов и Vercel с 18.12.2026 — в «Платных сервисах», на дашборде — карточка со ссылкой
    const link = page.locator('[data-testid=paid-services-link]')
    check(await page.locator('[data-testid=paid-services]').count() === 0 && sp(await link.textContent()).includes('В месяц: $20 + 500 ₸') && await link.locator('a[href="/admin/services"]').count() === 1, `дашборд: итог и ссылка в «Платные сервисы» — «${sp(await link.textContent()).slice(0, 60)}»`)
    await link.locator('a[href="/admin/services"]').click()
    await page.waitForURL(/\/admin\/services$/, { timeout: 15000 })
    await page.locator('[data-testid=paid-services]').waitFor({ timeout: 20000 })
    const svcAlerts = await page.locator('[data-testid=services-alert]').evaluateAll(els => els.map(e => `${e.dataset.level}:${e.textContent.trim()}`))
    check(await page.locator('[data-testid=services-total]').count() === 0 && sp(await page.locator('[data-testid=paid-total]').textContent()).startsWith('В месяц: $20 + 500 ₸') && svcAlerts.some(a => /^warn:Vercel: продление .*через 3 дн/.test(a)), `«Платные сервисы»: итог один раз, в карточке, и что требует внимания (${svcAlerts.join(' | ')})`)
    await page.locator('[data-testid=usage-card]').waitFor({ timeout: 30000 }).catch(() => {})
    await page.locator('[data-testid=budget-team-buy]').waitFor({ timeout: 30000 }).catch(() => {})
    check(await page.locator('[data-testid=usage-card]').count() === 1 && await page.locator('[data-testid=services-budgets] [data-testid^=budget-team-][class*=flex-col]').count() === 2, `«Платные сервисы»: батарейки и бюджеты двух команд (карточка ${await page.locator('[data-testid=usage-card]').count()}, команд ${await page.locator('[data-testid=services-budgets] [data-testid^=budget-team-][class*=flex-col]').count()})`)
    if (SHOTS)
      await page.screenshot({ path: `${SHOTS}/services-1366.png`, fullPage: true })
    const row = name => page.locator(`[data-testid=paid-row][data-name="${name}"]`)
    const pay = await row('Vercel').locator('[data-testid=paid-pay]').evaluate(a => ({ href: a.getAttribute('href'), target: a.target, text: a.textContent.replace(/\s+/g, ' ').trim() })).catch(() => null)
    const vercelUrl = psql(`SELECT url FROM public.paid_services WHERE name = 'Vercel';`)
    check(!vercelUrl || (pay?.href === vercelUrl && pay.target === '_blank' && pay.text === 'Оплата'), `Vercel: «Оплата» — на страницу оплаты в новой вкладке (${JSON.stringify(pay)})`)
    const dfsPay = await row('DataForSEO').locator('[data-testid=paid-pay]').textContent().then(sp).catch(() => null)
    const dfsUrl = psql(`SELECT url FROM public.paid_services WHERE name = 'DataForSEO';`)
    check(!dfsUrl || dfsPay === 'Пополнить', `DataForSEO (по факту): кнопка «Пополнить» — «${dfsPay}»`)
    check(sp(await row('Vercel').locator('[data-testid=paid-price]').textContent()) === '$20 в месяц' && /через 3 дн/.test(await row('Vercel').locator('[data-testid=paid-renew]').textContent()), 'Vercel: $20 в месяц, продление через 3 дня')
    check((await row('Vercel').locator('[data-testid=paid-renew]').getAttribute('class')).includes('text-amber-700'), 'скорое продление — выделено')
    check(sp(await page.locator('[data-testid=paid-total]').textContent()).startsWith('В месяц: $20 + 500 ₸ + по факту (DataForSEO, Модели ИИ)'), `итог: «${sp(await page.locator('[data-testid=paid-total]').textContent())}»`)
    check(sp(await row('Supabase').locator('[data-testid=paid-reading]').textContent()).startsWith('база '), 'Supabase: показание размера')
    if (SHOTS)
      await page.screenshot({ path: `${SHOTS}/site-health-1366.png`, fullPage: false })

    // 4) добавить, поправить, удалить
    await page.click('[data-testid=paid-add]')
    await page.fill('[data-testid=paid-name]', 'ImprovMX')
    await page.fill('[data-testid=paid-plan]', 'Premium')
    await page.fill('[data-testid=paid-cost]', '9,5')
    await page.fill('[data-testid=paid-url]', 'https://app.improvmx.com/')
    await page.click('[data-testid=paid-save]')
    await row('ImprovMX').waitFor({ timeout: 10000 })
    const added = JSON.parse(psql(`SELECT row_to_json(p) FROM public.paid_services p WHERE name = 'ImprovMX';`))
    check(Number(added.cost) === 9.5 && added.currency === 'USD' && added.period === 'month' && added.url === 'https://app.improvmx.com/', 'добавлен: цена 9,5 → 9.5, $ в месяц, ссылка')
    check(sp(await page.locator('[data-testid=paid-total]').textContent()).startsWith('В месяц: $29,5 + 500 ₸'), `итог пересчитан: «${sp(await page.locator('[data-testid=paid-total]').textContent()).slice(0, 40)}»`)
    await row('ImprovMX').locator('[data-testid=paid-edit]').click()
    await page.selectOption('[data-testid=paid-period]', 'year')
    await page.fill('[data-testid=paid-cost]', '90')
    await page.click('[data-testid=paid-save]')
    await page.locator('[data-testid=paid-row][data-name="ImprovMX"] [data-testid=paid-price]', { hasText: '$90 в год' }).waitFor({ timeout: 10000 })
    check(psql(`SELECT period || ' ' || cost FROM public.paid_services WHERE name = 'ImprovMX';`) === 'year 90.00', 'поправлен: $90 в год')
    await row('ImprovMX').locator('[data-testid=paid-edit]').click()
    await page.click('[data-testid=paid-delete]')
    check(sp(await page.locator('[data-testid=paid-delete]').textContent()) === 'Точно удалить?', 'удаление — со вторым нажатием')
    // Ждём ответ на удаление, а не «строка пропала» (19.12.2026): с 18.12 форма правки стоит на месте
    // строки (`v-if` формы / `v-else-if` строки в PaidServicesPanel), строки нет уже с «Изменить» —
    // ожидание срабатывало сразу, и база проверялась раньше, чем доходил DELETE
    const deleted = page.waitForResponse(r => r.request().method() === 'DELETE' && r.url().includes('/api/admin/paid-services/'), { timeout: 10000 })
    await page.click('[data-testid=paid-delete]')
    const delStatus = (await deleted).status()
    await page.locator('[data-testid=paid-form]').waitFor({ state: 'detached', timeout: 10000 })
    await row('ImprovMX').waitFor({ state: 'detached', timeout: 10000 })
    check(delStatus === 200 && psql(`SELECT count(*) FROM public.paid_services WHERE name = 'ImprovMX';`) === '0', `удалён из базы (ответ ${delStatus})`)

    // 5) сайт снова открывается. Время у проверок разное: с одинаковым «последней» оказывалась любая из двух (0,9 или 0,7 с).
    // Время проверки — по часам машины, а не now() базы (19.12.2026): «только что» считает браузер, а часы
    // Docker-VM под нагрузкой отстают — после сборки подпись вышла «Проверено 3 мин назад»
    psql(`UPDATE public.site_health_incidents SET ended_at = now(), recovered_alerted_at = now() WHERE ended_at IS NULL;
INSERT INTO public.site_health_checks (checked_at, url, ok, status, ms) VALUES (:'t'::timestamptz, 'https://uhti.kz/', true, 200, 900), (:'t'::timestamptz - interval '1 second', 'https://uhti.kz/catalog', true, 200, 700);`, { t: new Date().toISOString() })
    // С «Платных сервисов» назад на дашборд — networkidle тут не наступает (обход роботов), ждём сами карточки
    await page.goto(`${BASE}/admin`, { waitUntil: 'load', timeout: 60000 })
    await panel.waitFor({ timeout: 30000 })
    await page.locator('[data-testid=strip-facts]').waitFor({ timeout: 30000 })
    check(sp(await page.locator('[data-testid=site-health-headline]').textContent()) === 'Сайт работает' && await panel.getAttribute('data-state') === 'low', 'открылся: «Сайт работает», жёлтая — за сутки меньше 99%')
    check(/^Проверено только что · ответ 0,9 с · за 24 ч — 9\d(,\d)?%/.test(sp(await page.locator('[data-testid=site-health-note]').textContent())), `подпись: «${sp(await page.locator('[data-testid=site-health-note]').textContent())}»`)
    check(sp(await page.locator('[data-testid=strip-headline]').textContent()) === 'Сайт работает' && /^за сутки 9\d(?:,\d)?% · ответ 0,9 с$/.test(sp(await page.locator('[data-testid=strip-facts]').textContent())), `строка: «Сайт работает», ${sp(await page.locator('[data-testid=strip-facts]').textContent())}`)

    // Дашборд, у которого строка сайта и агент ИИ отвечают позже продаж (на бою так и есть): что над
    // продажами, пока они догружаются, и что после. Задержки нарочные — иначе сдвиг ловится через раз
    async function dashboardSettles(p) {
      await p.route('**/api/admin/site-health', async (r) => {
        await sleep(1500)
        await r.continue()
      })
      await p.route('**/api/admin/ai-agent/drafts*', async (r) => {
        await sleep(2500)
        await r.continue()
      })
      await p.goto(`${BASE}/admin`)
      await p.locator('[data-testid=stats-cards]').waitFor({ timeout: 20000 })
      const box = sel => p.locator(sel).first().evaluate((e) => {
        const r = e.getBoundingClientRect()
        return { y: Math.round(r.top + window.scrollY), h: Math.round(r.height) }
      })
      const agentHeight = async () => await p.locator('[data-testid=agent-today]').count() ? (await box('[data-testid=agent-today]')).h : null
      const before = {
        stats: (await box('[data-testid=stats-cards]')).y,
        strip: (await box('[data-testid=site-health-strip]')).h,
        state: await p.locator('[data-testid=site-health-strip]').getAttribute('data-state'),
        agent: await agentHeight(),
      }
      await p.waitForFunction(() => !['loading', undefined].includes(document.querySelector('[data-testid=site-health-strip]')?.dataset.state), null, { timeout: 20000 })
      await p.locator('[data-testid=agent-today-budget]').waitFor({ timeout: 20000 })
      await p.unroute('**/api/admin/site-health')
      await p.unroute('**/api/admin/ai-agent/drafts*')
      return {
        before,
        after: {
          stats: (await box('[data-testid=stats-cards]')).y,
          strip: (await box('[data-testid=site-health-strip]')).h,
          agent: await agentHeight(),
          alerts: await p.locator('[data-testid=strip-alert]').count(),
        },
      }
    }
    const stripHeld = (m, alerts) => m.before.state === 'loading' && m.after.alerts === alerts && m.before.stats === m.after.stats && m.before.strip === m.after.strip
    // Лента тревог не влезла — у правого края гаснет; долистали до конца — гаснуть нечему
    async function laneFades(p) {
      const lane = p.locator('[data-testid=strip-info]')
      const on = await lane.getAttribute('data-more') === ''
      await lane.evaluate(e => e.scrollTo({ left: e.scrollWidth }))
      await p.waitForFunction(() => !document.querySelector('[data-testid=strip-info]')?.hasAttribute('data-more'), null, { timeout: 3000 }).catch(() => {})
      const off = await lane.getAttribute('data-more') == null
      await lane.evaluate(e => e.scrollTo({ left: 0 }))
      return on && off
    }
    const stripText = m => `продажи ${m.before.stats} → ${m.after.stats}, строка ${m.before.strip} → ${m.after.strip} px, была «${m.before.state}», тревог ${m.after.alerts}`

    // 6) строка сайта не растёт, когда догрузится, — и с тремя тревогами (19.12.2026). Она переносилась
    // по содержимому: на телефоне скелет 60 px, с одной тревогой ~90, и продажи съезжали; до xl — так же
    psql(`UPDATE public.paid_services SET renews_on = (now() AT TIME ZONE 'Asia/Almaty')::date + 2 WHERE name = 'Домен uhti.kz';
UPDATE public.paid_services SET renews_on = (now() AT TIME ZONE 'Asia/Almaty')::date + 5 WHERE name = 'Supabase';`)
    for (const width of [1366, 1024]) {
      const pw = await ctx.newPage()
      await pw.setViewportSize({ width, height: 900 })
      const m = await dashboardSettles(pw)
      check(stripHeld(m, 3), `${width}: продажи на месте, пока догружается строка сайта с тремя тревогами (${stripText(m)})`)
      if (SHOTS)
        await pw.locator('[data-testid=site-health-strip]').screenshot({ path: `${SHOTS}/strip-${width}.png` })
      check(await laneFades(pw), `${width}: лента тревог не влезла — край гаснет, долистали — нет`)
      await pw.close()
    }

    // 7) телефон
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, storageState: await ctx.storageState() })
    const p2 = await phone.newPage()
    // Агент ИИ и на телефоне отвечает позже продаж: высота карточки не меняется (19.12.2026).
    // Журнал на бою за день полон — 6 записей, длинных: на телефоне они переносились, и карточка росла
    psql(`INSERT INTO public.ai_agent_log (task, status, summary, cost_usd)
SELECT 'draft', 'done', 'Черновик «Толокар с длинным названием для проверки переноса» — товар, 20-е место, 300 показов (' || :'mark' || ', ' || g || ')', 0.0123
FROM generate_series(1, 6) g;`, { mark: LOG_MARK })
    const m2 = await dashboardSettles(p2)
    const p2LogLines = await p2.locator('[data-testid=agent-today-log] li').count()
    check(m2.before.agent != null && m2.before.agent === m2.after.agent && p2LogLines === 6, `телефон: место под «Агент ИИ сегодня» занято сразу, и с полным журналом: ${m2.before.agent ?? 'карточки ещё нет'} → ${m2.after.agent} px, записей ${p2LogLines}`)
    check(stripHeld(m2, 3), `телефон: продажи на месте, пока догружается строка сайта с тремя тревогами (${stripText(m2)})`)
    check(await laneFades(p2), 'телефон: лента тревог не влезла — край гаснет, долистали — нет')
    await p2.locator('[data-testid=site-health]').waitFor({ timeout: 20000 })
    const overflow = await p2.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    check(overflow <= 0, `телефон: без горизонтальной прокрутки (${overflow})`)
    const p2Stats = await p2.locator('[data-testid=stats-cards]').evaluate(e => Math.round(e.getBoundingClientRect().top))
    check(p2Stats < 844, `телефон: продажи на первом экране (${p2Stats} из 844)`)
    if (SHOTS) {
      await p2.evaluate(() => window.scrollTo(0, 0))
      await p2.screenshot({ path: `${SHOTS}/dashboard-top-390.png`, fullPage: false })
      await p2.locator('[data-testid=site-health]').screenshot({ path: `${SHOTS}/site-health-390.png` })
    }
    // networkidle и здесь не наступает, пока идёт обход роботов (19.12.2026: 30 с не хватило) — ждём сами карточки
    await p2.goto(`${BASE}/admin/services`, { waitUntil: 'load', timeout: 60000 })
    await p2.locator('[data-testid=paid-services]').waitFor({ timeout: 20000 })
    await p2.locator('[data-testid=usage-card]').waitFor({ timeout: 20000 })
    const svcOverflow = await p2.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    check(svcOverflow <= 0, `телефон: «Платные сервисы» без горизонтальной прокрутки (${svcOverflow})`)
    const payFits = await p2.locator('[data-testid=paid-pay]').evaluateAll(as => as.map(a => a.getBoundingClientRect().right <= window.innerWidth && a.scrollWidth <= a.clientWidth + 1))
    check(payFits.every(Boolean), `телефон: кнопки оплаты помещаются (${payFits.filter(Boolean).length} из ${payFits.length})`)
    if (SHOTS)
      await p2.screenshot({ path: `${SHOTS}/services-390.png`, fullPage: true })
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
  if (started)
    cleanup()
  for (const id of users)
    await fetch(`${SUPA}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: serviceHeaders })
}
console.log(fails.length ? `\nПРОВАЛОВ: ${fails.length}` : '\nВсё зелёное')
process.exit(fails.length ? 1 : 0)
