/**
 * Страж карточки «Claude» в «Платных сервисах» (21.12.2026). Владелец: «есть
 * такое платформа (platform.claude.com, Billing) — мы можем так же сделать,
 * чтобы я реально мог отслеживать, как на Vercel». Anthropic здесь — заглушка
 * на 127.0.0.1:8796: настоящий Admin API не зовётся, ключи выдуманные.
 *
 * Стенд запускается с ANTHROPIC_ADMIN_STUB_URL=http://127.0.0.1:8796.
 *
 *   sg docker -c "SHOTS=<папка> node check-admin-claude-cost.mjs --base=http://localhost:3142"
 */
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
const STAMP = Date.now()
// Выдуманные ключи: заглушка принимает только GOOD
const GOOD = `sk-ant-admin01-PROBEclaudeCost${'x'.repeat(30)}Gd7Q`
const BAD = `sk-ant-admin01-PROBEclaudeCost${'y'.repeat(30)}Bd2W`
const PLAIN = `sk-ant-api03-PROBEclaudeCost${'z'.repeat(30)}Pl4N`
const REFRESHED = '2026-12-21T09:00:00Z'

if (!/localhost|127\.0\.0\.1/.test(BASE))
  throw new Error('Только локальный стенд')

const fails = []
function check(ok, text) {
  console.log(`${ok ? '  ok  ' : ' ПРОВАЛ '} ${text}`)
  if (!ok)
    fails.push(text)
}
function psql(sql) {
  return execFileSync('docker', ['exec', '-i', DB_CONTAINER, 'psql', '-U', 'postgres', '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' }).trim()
}

// ── Заглушка Admin API ───────────────────────────────────────────────────────
const stub = { calls: [], fail: 0 }
const row = (day, model, amount) => ({ starting_at: `${day}T00:00:00Z`, ending_at: `${day}T23:59:59Z`, group: { model, workspace_id: null }, cost: { currency: 'USD', amount, list_amount: amount, requests: null } })
const anthropic = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x')
  const q = url.searchParams
  stub.calls.push({ path: url.pathname, key: req.headers['x-api-key'], beta: req.headers['anthropic-beta'], version: req.headers['anthropic-version'], q: Object.fromEntries(q), groupBy: q.getAll('group_by[]') })
  const send = (status, body) => {
    res.writeHead(status, { 'content-type': 'application/json' })
    res.end(JSON.stringify(body))
  }
  if (url.pathname !== '/v1/organizations/analytics/cost')
    return send(404, { type: 'error', error: { type: 'not_found_error', message: 'Not found' } })
  if (req.headers['x-api-key'] !== GOOD)
    return send(401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } })
  if (stub.fail)
    return send(stub.fail, { type: 'error', error: { type: 'api_error', message: 'boom' } })
  if (q.get('limit') === '1')
    return send(200, { data: [], has_more: false, next_page: null, data_refreshed_at: REFRESHED })
  if (q.getAll('group_by[]').includes('model')) {
    // Две страницы: проверка, что сайт идёт по next_page
    if (q.get('page') === 'p2')
      return send(200, { data: [row('2026-12-01', 'claude-haiku-5-5', '50.000000')], has_more: false, next_page: null, data_refreshed_at: REFRESHED })
    return send(200, { data: [row('2026-12-01', 'claude-opus-5-5', '1234.500000')], has_more: true, next_page: 'p2', data_refreshed_at: REFRESHED })
  }
  if (q.get('time_bucket_width') === '1d')
    return send(200, { data: [row('2026-12-01', null, '300.000000'), row('2026-12-02', null, '984.500000')], has_more: false, next_page: null, data_refreshed_at: REFRESHED })
  return send(400, { type: 'error', error: { type: 'invalid_request_error', message: 'unexpected' } })
})

// ── Пользователи ─────────────────────────────────────────────────────────────
const serviceHeaders = { 'apikey': SERVICE, 'Authorization': `Bearer ${SERVICE}`, 'Content-Type': 'application/json' }
const users = []
async function createUser(email) {
  const res = await fetch(`${SUPA}/auth/v1/admin/users`, { method: 'POST', headers: serviceHeaders, body: JSON.stringify({ email, password: PASSWORD, email_confirm: true }) })
  const user = await res.json()
  if (!res.ok)
    throw new Error(`пользователь ${email}: ${user.msg ?? res.status}`)
  users.push(user.id)
  return user.id
}
async function tokenFor(email) {
  const res = await fetch(`${SUPA}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { 'apikey': ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD }) })
  return (await res.json()).access_token
}
function makeAdmin(id) {
  psql(`
SELECT tgname AS t FROM pg_trigger
WHERE tgrelid = 'public.profiles'::regclass AND tgfoid = 'public.protect_profile_role_update()'::regprocedure \\gset
BEGIN;
ALTER TABLE public.profiles DISABLE TRIGGER :"t";
UPDATE public.profiles SET role = 'admin' WHERE id = '${id}';
ALTER TABLE public.profiles ENABLE TRIGGER :"t";
COMMIT;
`)
}
const bodies = []
// Токен администратора — для уборки через сайт: сервер держит ответ 10 минут, правка базы мимо сайта его не сбросит
let adminToken = null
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
const setting = k => psql(`SELECT value FROM app_settings WHERE key = '${k}'`)
function dayPlus(n) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Almaty' }).format(new Date())
  return new Date(Date.parse(`${today}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
}
const vaultCount = () => Number(psql(`SELECT count(*) FROM vault.secrets WHERE name = 'anthropic_admin_key'`))

async function main() {
  check(vaultCount() === 0, 'до стража ключа администратора в базе нет')
  await new Promise(r => anthropic.listen(8796, '127.0.0.1', r))
  const emails = { admin: `claude-cost-admin-${STAMP}@probe.local`, buyer: `claude-cost-buyer-${STAMP}@probe.local` }
  const adminId = await createUser(emails.admin)
  await createUser(emails.buyer)
  makeAdmin(adminId)
  const admin = await tokenFor(emails.admin)
  adminToken = admin
  const buyer = await tokenFor(emails.buyer)

  // 1. Доступ
  check((await api('/api/admin/claude-cost')).status >= 401, 'без входа — отказ')
  check((await api('/api/admin/claude-cost', buyer)).status === 403, 'покупателю — 403')
  check((await api('/api/admin/claude-cost/key', buyer, { key: GOOD })).status === 403, 'покупатель ключ не задаёт')
  const rpc = await fetch(`${SUPA}/rest/v1/rpc/anthropic_admin_key_get`, { method: 'POST', headers: { 'apikey': ANON, 'Authorization': `Bearer ${buyer}`, 'Content-Type': 'application/json' }, body: '{}' })
  check(!rpc.ok, `покупатель не читает ключ из базы напрямую (${rpc.status})`)

  // 2. Без ключа
  let r = await api('/api/admin/claude-cost', admin)
  check(r.status === 200 && r.json.installed === true && r.json.key === null && r.json.cost === null, 'без ключа: миграция есть, ключа нет')

  // 3. Не тот ключ
  const callsBefore = stub.calls.length
  r = await api('/api/admin/claude-cost/key', admin, { key: PLAIN })
  check(r.status === 400 && /sk-ant-admin/.test(r.json?.message ?? ''), `обычный ключ — 400 с подсказкой (${r.json?.message})`)
  check(stub.calls.length === callsBefore, 'обычный ключ к Anthropic не уходит')
  r = await api('/api/admin/claude-cost/key', admin, { key: BAD })
  check(r.status === 400 && /не принял/.test(r.json?.message ?? ''), `чужой ключ администратора — 400 «не принял» (${r.json?.message})`)
  check(vaultCount() === 0, 'непринятый ключ в базу не попал')

  // 4. Верный ключ (сначала — с неверным сроком: отказ до похода к Anthropic)
  r = await api('/api/admin/claude-cost/key', admin, { key: GOOD, expiresOn: '2027-02-30' })
  check(r.status === 400 && /Срок ключа/.test(r.json?.message ?? '') && vaultCount() === 0, `ключ с несуществующей датой — 400 (${r.json?.message})`)
  r = await api('/api/admin/claude-cost/key', admin, { key: GOOD, expiresOn: dayPlus(365) })
  check(r.status === 200 && r.json.last4 === 'Gd7Q', 'верный ключ принят, наружу — 4 последних символа')
  const probe = stub.calls.at(-1)
  check(probe.key === GOOD && probe.beta === 'analytics-usage-cost-2026-08-24' && probe.version === '2026-10-21', 'проверка ключа: x-api-key, бета и версия API')
  check(vaultCount() === 1, 'ключ лёг в Vault')
  check(r.json.expiresOn === dayPlus(365) && setting('anthropic_admin_key_expires') === dayPlus(365), 'срок ключа сохранён вместе с ключом')

  // 5. Расход
  const before = stub.calls.length
  const now = new Date()
  r = await api('/api/admin/claude-cost', admin)
  const c = r.json?.cost
  check(r.status === 200 && r.json.key?.last4 === 'Gd7Q' && !r.json.error, `карточка с ключом без ошибки (${r.json?.error ?? ''})`)
  check(c && Math.abs(c.totalUsd - 12.845) < 1e-9, `итог в долларах из центов: ${c?.totalUsd}`)
  check(c?.models.map(m => m.model).join() === 'claude-opus-5-5,claude-haiku-5-5', `по моделям — дорогие первыми, обе страницы (${c?.models.map(m => m.model).join()})`)
  check(c?.days.length === 2 && c.days[0].day === '2026-12-01' && Math.abs(c.days[1].usd - 9.845) < 1e-9, 'по дням — по порядку')
  check(c?.dataUntil === REFRESHED, 'данные на — data_refreshed_at')
  check(c && (c.siteUsd === null || typeof c.siteUsd === 'number'), `сайт по журналу: ${c?.siteUsd}`)
  const calls = stub.calls.slice(before)
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()
  check(calls.length === 3 && calls.every(x => x.q.starting_at === monthStart), `три запроса (две страницы и дни), с начала месяца по UTC (${calls.length})`)
  check(calls.every(x => /T\d\d:00:00\.000Z$/.test(x.q.ending_at) && new Date(x.q.ending_at) <= now), 'конец — начало текущего часа')
  check(calls.some(x => x.q.page === 'p2'), 'вторая страница запрошена по next_page')
  check(calls.some(x => x.q.time_bucket_width === '1d' && x.q.order_by === 'time'), 'дни — 1d по времени')
  await api('/api/admin/claude-cost', admin)
  check(stub.calls.length === before + 3, 'повторный заход — из кеша, к Anthropic не ходит')
  check(!bodies.some(b => b.includes(GOOD) || b.includes('PROBEclaudeCost')), 'ключ не возвращается ни в одном ответе')
  check(r.json.key.expiresOn === dayPlus(365), 'в карточке — срок ключа')

  // 5а. Срок отдельно
  check((await api('/api/admin/claude-cost/expiry', buyer, { expiresOn: dayPlus(5) })).status === 403, 'покупатель срок не меняет')
  r = await api('/api/admin/claude-cost/expiry', admin, { expiresOn: 'завтра' })
  check(r.status === 400, 'срок — только дата')
  psql(`INSERT INTO app_settings (key, value) VALUES ('anthropic_admin_key_reminded', '${dayPlus(365)}') ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`)
  r = await api('/api/admin/claude-cost/expiry', admin, { expiresOn: dayPlus(5) })
  check(r.status === 200 && setting('anthropic_admin_key_expires') === dayPlus(5), 'срок сменён')
  check(setting('anthropic_admin_key_reminded') === '', 'новый срок — отметка «уже напомнили» сброшена')
  check((await api('/api/admin/claude-cost', admin)).json.key.expiresOn === dayPlus(5), 'новый срок виден сразу, мимо кеша')

  // 6. Браузер
  const browser = await chromium.launch()
  const errors = []
  try {
    for (const width of [1366, 390]) {
      const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1 })
      await ctx.addInitScript(() => localStorage.setItem('tg_modal_dismissed_at', String(Date.now())))
      const page = await ctx.newPage()
      page.on('pageerror', e => errors.push(e.message))
      page.on('console', m => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && !m.text().includes('[nuxt-gtag]') && errors.push(m.text()))
      await page.goto(`${BASE}/about`, { waitUntil: 'load', timeout: 120000 })
      await page.waitForFunction(() => document.querySelector('#__nuxt')?.__vue_app__, null, { timeout: 30000 })
      const loginError = await page.evaluate(async ({ email, password }) => {
        const nuxt = document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$nuxt
        const { error } = await nuxt.$supabase.client.auth.signInWithPassword({ email, password })
        return error?.message ?? null
      }, { email: emails.admin, password: PASSWORD })
      if (loginError)
        throw new Error(`вход: ${loginError}`)
      await page.goto(`${BASE}/admin/services`, { waitUntil: 'load', timeout: 60000 })
      const card = page.locator('[data-testid=claude-cost]')
      await card.locator('[data-testid=claude-cost-models]').waitFor({ timeout: 30000 })
      const sp = t => (t ?? '').replace(/\s+/g, ' ').trim()
      const total = sp(await card.locator('[data-testid=claude-cost-total]').textContent())
      check(/12[,.]8[45]/.test(total) && /данные на/.test(total), `${width}: итог и «данные на» (${total})`)
      const labels = await card.locator('[data-testid=claude-cost-model] span:first-child').allTextContents()
      check(labels.join() === 'Opus 5.5,Haiku 5.5', `${width}: модели по-человечески (${labels.join()})`)
      check(await card.locator('[data-testid=claude-cost-day]').count() === 2, `${width}: два столбика по дням`)
      check(sp(await card.locator('[data-testid=claude-cost-key-line]').textContent()).includes('••••Gd7Q'), `${width}: ключ — только хвост`)
      const topup = card.locator('[data-testid=claude-cost-topup]')
      check(await topup.getAttribute('href') === 'https://platform.claude.com/spending/billing' && await topup.getAttribute('target') === '_blank', `${width}: «Пополнить» ведёт в Billing в новой вкладке`)
      if (width === 1366) {
        // 5 дней — красным, с предупреждением
        check(await card.locator('[data-testid=claude-cost-expiry-alert]').getAttribute('data-level') === 'urgent', '5 дней до срока — красное предупреждение')
        const exp = sp(await card.locator('[data-testid=claude-cost-expiry]').textContent())
        check(/действует до .*осталось 5 дней\)/.test(exp), `строка срока (${exp})`)
        if (SHOTS)
          await card.screenshot({ path: `${SHOTS}/claude-cost-urgent-1366.png` })
        // Через «Срок»: 10 дней — жёлтым
        await card.locator('[data-testid=claude-cost-expiry-edit]').click()
        await card.locator('[data-testid=claude-cost-expiry-input]').fill(dayPlus(10))
        await card.locator('[data-testid=claude-cost-expiry-save]').click()
        await card.locator('[data-testid=claude-cost-expiry-alert][data-level=soon]').waitFor({ timeout: 15000 })
        check(setting('anthropic_admin_key_expires') === dayPlus(10), '«Срок» в карточке сохраняет дату')
        // Истёк
        await card.locator('[data-testid=claude-cost-expiry-edit]').click()
        await card.locator('[data-testid=claude-cost-expiry-input]').fill(dayPlus(-1))
        await card.locator('[data-testid=claude-cost-expiry-save]').click()
        await card.locator('[data-testid=claude-cost-expiry-alert][data-level=expired]').waitFor({ timeout: 15000 })
        check(sp(await card.locator('[data-testid=claude-cost-expiry]').textContent()).includes('истёк'), 'вчерашний срок — «истёк»')
        // Пусто — срок не указан, без предупреждения
        await card.locator('[data-testid=claude-cost-expiry-edit]').click()
        await card.locator('[data-testid=claude-cost-expiry-input]').fill('')
        await card.locator('[data-testid=claude-cost-expiry-save]').click()
        await card.locator('[data-testid=claude-cost-expiry][data-level=none]').waitFor({ timeout: 15000 })
        check(await card.locator('[data-testid=claude-cost-expiry-alert]').count() === 0 && setting('anthropic_admin_key_expires') === '', 'пусто — «срок не указан», предупреждения нет')
        // Год — для снимка и телефона
        await card.locator('[data-testid=claude-cost-expiry-edit]').click()
        await card.locator('[data-testid=claude-cost-expiry-input]').fill(dayPlus(365))
        await card.locator('[data-testid=claude-cost-expiry-save]').click()
        await card.locator('[data-testid=claude-cost-expiry][data-level=ok]').waitFor({ timeout: 15000 })
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      check(overflow <= 0, `${width}: без горизонтальной прокрутки (${overflow})`)
      if (SHOTS)
        await card.screenshot({ path: `${SHOTS}/claude-cost-${width}.png` })

      if (width === 390) {
        // Убрать ключ из карточки — появляется форма
        await card.locator('[data-testid=claude-cost-remove]').click()
        await card.locator('[data-testid=claude-cost-remove]').click()
        await card.locator('[data-testid=claude-cost-connect]').waitFor({ timeout: 15000 })
        check(vaultCount() === 0, '«Убрать» — ключа в базе нет')
        check(setting('anthropic_admin_key_expires') === '', '«Убрать» — срок тоже убран')
        if (SHOTS)
          await card.screenshot({ path: `${SHOTS}/claude-cost-connect-390.png` })
        // Сбой Anthropic при сохранении — тост с ответом, ключ не сохраняется
        stub.fail = 500
        await card.locator('[data-testid=claude-cost-key]').fill(GOOD)
        await card.locator('[data-testid=claude-cost-save]').click()
        await page.locator('[data-sonner-toast]').filter({ hasText: 'Anthropic ответил 500' }).waitFor({ timeout: 15000 })
        check(vaultCount() === 0, 'Anthropic упал — ключ не сохранён')
        stub.fail = 0
        await page.locator('[data-sonner-toast] button[aria-label]').first().click().catch(() => {})
        await card.locator('[data-testid=claude-cost-expires]').fill(dayPlus(12))
        await card.locator('[data-testid=claude-cost-save]').click()
        await card.locator('[data-testid=claude-cost-models]').waitFor({ timeout: 15000 })
        check(vaultCount() === 1, 'из формы ключ сохраняется, карточка снова с расходом')
        check(setting('anthropic_admin_key_expires') === dayPlus(12) && await card.locator('[data-testid=claude-cost-expiry-alert][data-level=soon]').count() === 1, 'срок из формы ключа сохранён, 12 дней — жёлтым')
        if (SHOTS)
          await card.screenshot({ path: `${SHOTS}/claude-cost-soon-390.png` })
      }
      await ctx.close()
    }
  }
  finally {
    await browser.close()
  }
  check(!errors.length, `ошибок консоли нет${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`)
}

try {
  await main()
}
catch (e) {
  fails.push(String(e?.stack ?? e))
  console.error(e)
}
finally {
  if (adminToken)
    await api('/api/admin/claude-cost/key', adminToken, null, 'DELETE').catch(() => {})
  psql(`DELETE FROM vault.secrets WHERE name = 'anthropic_admin_key'; DELETE FROM app_settings WHERE key IN ('anthropic_admin_key_expires', 'anthropic_admin_key_reminded')`)
  for (const id of users)
    await fetch(`${SUPA}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: serviceHeaders })
  anthropic.close()
}
console.log(fails.length ? `\nПРОВАЛОВ: ${fails.length}` : '\nВсё зелёное')
process.exit(fails.length ? 1 : 0)
