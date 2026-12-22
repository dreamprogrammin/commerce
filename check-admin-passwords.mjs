/**
 * Страж раздела «Пароли» (22.12.2026). Владелец: «в саму админку не нужно, а
 * вот именно в этот раздел сделать нужно — там будут хранилище паролей
 * аккаунтов и т. д. секреты»; «да, делай с мастер-паролем».
 *
 * С 23.12 открывают кодом из Telegram на дверце сейфа (миграция
 * 20261223120000): код в заголовке сообщения, кнопка — только «Это не я».
 *
 * Telegram — заглушка send-user-telegram на 0.0.0.0:8797 (под WSL база видит
 * её только по адресу eth0, на Mac — по host.docker.internal; страж
 * подставляет адрес в functions_url и возвращает прежний). Настоящий
 * Telegram не зовётся.
 *
 *   SHOTS=<папка> node check-admin-passwords.mjs --base=http://localhost:3142
 *   (под WSL — через sg docker -c "…")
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
const STAMP = Date.now()
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const MASTER = 'проба-мастер-пароль-42'
const SECRET_LOGIN = `probe-login-${STAMP}`
const SECRET_PASS = `ProbeSecret${STAMP}xyz`

if (!/localhost|127\.0\.0\.1/.test(BASE))
  throw new Error('Только локальный стенд')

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

// ── Заглушка send-user-telegram ──────────────────────────────────────────────
const tg = []
const tgStub = http.createServer((req, res) => {
  const chunks = []
  req.on('data', c => chunks.push(c))
  req.on('end', () => {
    tg.push({ path: new URL(req.url, 'http://x').pathname, secret: req.headers['x-internal-secret'] ?? '', body: JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') })
    res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}')
  })
})
async function nextMsg(before) {
  for (let i = 0; i < 50; i++) {
    if (tg.length > before)
      return tg.at(-1)
    await sleep(200)
  }
  return null
}
const linkOf = m => m?.body?.buttons?.[0]?.url ?? ''
const tokenOf = m => new URL(linkOf(m)).searchParams.get('t')
const codeOf = m => (m?.body?.title ?? '').match(/(\d{3}) (\d{3})$/)?.slice(1).join('') ?? ''
// Неверный код: тот же, но с другой последней цифрой
const wrongOf = c => c.slice(0, 5) + String((Number(c[5]) + 1) % 10)

let settingsSaved = null
function settingsBack() {
  if (settingsSaved === null)
    return
  psql(`DELETE FROM public.app_settings WHERE key = 'functions_url';`)
  if (settingsSaved)
    psql(`INSERT INTO public.app_settings (key, value) VALUES ('functions_url', :'v');`, { v: settingsSaved })
  settingsSaved = null
}

// ── Пользователи и запросы ───────────────────────────────────────────────────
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
UPDATE public.profiles SET role = 'admin' WHERE id = :'id';
ALTER TABLE public.profiles ENABLE TRIGGER :"t";
COMMIT;
`, { id })
}
async function api(path, { token, session, body, method } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method: method ?? (body ? 'POST' : 'GET'),
    headers: { 'user-agent': UA, ...(token ? { authorization: `Bearer ${token}` } : {}), ...(session ? { 'x-vault-session': session } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  let json = null
  try {
    json = JSON.parse(text)
  }
  catch {}
  return { status: res.status, json }
}
const vaultRows = () => psql(`SELECT (SELECT count(*) FROM vault_meta) || '/' || (SELECT count(*) FROM vault_items)`)
// Счётчик запросов на открытие — сдвинуть назад, чтобы ограничение «3 за 10 минут» не мешало следующему шагу
const forgetRecent = () => psql(`UPDATE vault_unlocks SET created_at = created_at - interval '11 minutes'`)

// Убирать хранилище можно, только если до стража оно было пустым
let startedEmpty = false
let tempOwner = null

async function main() {
  check(vaultRows() === '0/0', 'до стража хранилище пусто (страж не трогает чужие пароли)')
  if (vaultRows() !== '0/0')
    throw new Error('в локальном хранилище уже есть записи — страж их бы стёр')
  startedEmpty = true
  // Нет владельца с Telegram (свежая локальная база) — заводим временного, в конце убираем
  if (psql(`SELECT count(*) FROM staff WHERE role = 'owner' AND status = 'approved' AND telegram_user_id IS NOT NULL`) === '0')
    tempOwner = psql(`INSERT INTO staff (telegram_user_id, full_name, role, status, approved_at) VALUES (:'tg', 'Страж «Пароли»', 'owner', 'approved', now()) RETURNING id`, { tg: String(9_000_000_000 + (STAMP % 1_000_000)) })
  check(Number(psql(`SELECT count(*) FROM staff WHERE role = 'owner' AND status = 'approved' AND telegram_user_id IS NOT NULL`)) >= 1, `есть владелец с Telegram${tempOwner ? ' (временный)' : ''}`)

  const eth0 = process.platform === 'darwin' ? 'host.docker.internal' : execFileSync('sh', ['-c', 'ip -4 addr show eth0 | grep -oP \'inet \\K[\\d.]+\''], { encoding: 'utf8' }).trim()
  settingsSaved = psql(`SELECT value FROM public.app_settings WHERE key = 'functions_url'`)
  await new Promise(r => tgStub.listen(8797, '0.0.0.0', r))
  psql(`DELETE FROM public.app_settings WHERE key = 'functions_url'; INSERT INTO public.app_settings (key, value) VALUES ('functions_url', :'f');`, { f: `http://${eth0}:8797` })

  const emails = { admin: `vault-admin-${STAMP}@probe.local`, admin2: `vault-admin2-${STAMP}@probe.local`, buyer: `vault-buyer-${STAMP}@probe.local` }
  const adminId = await createUser(emails.admin)
  const admin2Id = await createUser(emails.admin2)
  await createUser(emails.buyer)
  makeAdmin(adminId)
  makeAdmin(admin2Id)
  const admin = await tokenFor(emails.admin)
  const admin2 = await tokenFor(emails.admin2)
  const buyer = await tokenFor(emails.buyer)

  // 1. Дверь закрыта
  check((await api('/api/admin/vault/unlock', { body: {} })).status === 401, 'без входа — 401')
  check((await api('/api/admin/vault/unlock', { token: buyer, body: {} })).status === 403, 'покупателю — 403')
  const closed = await api('/api/admin/vault', { token: admin })
  check(closed.status === 423, `без открытия — 423 «Раздел закрыт» (${closed.status})`)
  check((await api('/api/admin/vault', { token: admin, session: 'x'.repeat(43) })).status === 423, 'с выдуманной сессией — 423')
  for (const table of ['vault_items', 'vault_meta', 'vault_unlocks']) {
    const r = await fetch(`${SUPA}/rest/v1/${table}?select=*`, { headers: { apikey: ANON, Authorization: `Bearer ${admin}` } })
    check(!r.ok, `${table} напрямую из браузера не читается даже администратором (${r.status})`)
  }

  // 2. Открыть: код владельцу
  let before = tg.length
  let r = await api('/api/admin/vault/unlock', { token: admin, body: {} })
  check(r.status === 200 && r.json.session?.length >= 40, 'запрос на открытие создан, вкладке — сессия')
  const first = r.json
  const msg = await nextMsg(before)
  check(msg?.path === '/send-user-telegram' && msg.secret.length > 10, 'бот: send-user-telegram с внутренним секретом')
  check(/^Код для раздела «Пароли»: \d{3} \d{3}$/.test(msg?.body?.title ?? ''), `заголовок с кодом: ${msg?.body?.title?.replace(/\d/g, '#')}`)
  const code1 = codeOf(msg)
  check(msg?.body?.body?.includes(emails.admin) && msg.body.body.includes('Chrome, Windows'), 'в сообщении — кто и с какого устройства')
  check(msg?.body?.buttons?.length === 1 && msg.body.buttons[0].text === 'Это не я', 'кнопка в сообщении одна — «Это не я»')
  check(linkOf(msg).startsWith(`${BASE}/confirm/vault?t=`), `кнопка ведёт на страницу «Это не я» (${linkOf(msg).split('?')[0]})`)
  check(!JSON.stringify(msg?.body).includes(first.session), 'сессии вкладки в сообщении нет')
  const t1 = tokenOf(msg)
  check(psql(`SELECT count(*) FROM vault_unlocks WHERE token_hash = :'t' OR session_hash = :'s' OR code_hash = encode(sha256(convert_to(:'c', 'UTF8')), 'hex') OR code_hash = :'c'`, { t: t1, s: first.session, c: code1 }) === '0', 'ссылка, сессия и код в базе — только хешами')

  r = await api(`/api/admin/vault/unlock/${first.id}`, { token: admin, session: first.session })
  check(r.json?.status === 'pending', 'пока код не введён — pending')
  check((await api(`/api/admin/vault/unlock/${first.id}`, { token: admin, session: 'y'.repeat(43) })).status === 404, 'чужая сессия статус не видит')
  check((await api('/api/admin/vault', { token: admin, session: first.session })).status === 423, 'до кода раздел закрыт')
  r = await api(`/api/vault-confirm?t=${t1}`)
  check(r.status === 200 && r.json.device === 'Chrome, Windows', 'страница «Это не я» видит устройство')
  check((await api(`/api/vault-confirm?t=${t1}`)).status === 200, 'открытие страницы ссылку не тратит (предпросмотр Telegram)')
  check((await api('/api/vault-confirm', { body: { t: 'z'.repeat(43) } })).status === 410, 'выдуманная ссылка — 410')

  // 3. Код на дверце
  const enter = (req, c, opts = {}) => api(`/api/admin/vault/unlock/${req.id}`, { token: opts.token ?? admin, session: opts.session ?? req.session, body: { code: c } })
  check((await enter(first, '12345')).status === 400, 'пять цифр — 400')
  r = await enter(first, wrongOf(code1))
  check(r.status === 400 && r.json?.data?.left === 4 && /Осталось попыток: 4/.test(r.json?.message ?? ''), `неверный код — 400, осталось 4 (${r.json?.message})`)
  check((await enter(first, code1, { session: 'q'.repeat(43) })).status === 404, 'верный код с чужой сессией — 404')
  check((await enter(first, code1, { token: admin2 })).status === 404, 'верный код другим администратором — 404')
  check((await api('/api/admin/vault', { token: admin, session: first.session })).status === 423, 'после неверного — всё ещё закрыто')
  r = await enter(first, `${code1.slice(0, 3)} ${code1.slice(3)}`)
  check(r.status === 200 && r.json?.status === 'approved', 'верный код (с пробелом, как в Telegram) — открыто')
  check((await enter(first, code1)).status === 410, 'тот же код второй раз — 410')
  check((await api('/api/vault-confirm', { body: { t: t1 } })).status === 410, '«Это не я» после открытия — 410')
  r = await api(`/api/admin/vault/unlock/${first.id}`, { token: admin, session: first.session })
  check(r.json?.status === 'approved', 'вкладка видит «открыто»')
  r = await api('/api/admin/vault', { token: admin, session: first.session })
  check(r.status === 200 && r.json.meta === null && r.json.items.length === 0, 'открытый раздел: мастер-пароля ещё нет')
  const left = Date.parse(r.json.openUntil) - Date.now()
  check(left > 14 * 60_000 && left <= 15 * 60_000, `открыт на 15 минут (${Math.round(left / 1000)} с)`)
  check((await api('/api/admin/vault', { token: admin2, session: first.session })).status === 423, 'другой администратор с той же сессией — 423')

  // 4. Хранилище: проверки сервера
  check((await api('/api/admin/vault/items', { token: admin, session: first.session, body: { iv: 'AAAAAAAAAAAAAAAA', ciphertext: 'AAAAAAAAAAAAAAAAAAAAAAAA' } })).status === 409, 'запись до мастер-пароля — 409')
  check((await api('/api/admin/vault/setup', { token: admin, session: first.session, body: { salt: 'плохо', iterations: 5, verifierIv: '', verifier: '' } })).status === 400, 'неверная соль — 400')

  // 5. Сгорел, погашен, устарел, новый гасит прежний, ограничение
  forgetRecent()
  before = tg.length
  const burn = (await api('/api/admin/vault/unlock', { token: admin, body: {} })).json
  const burnCode = codeOf(await nextMsg(before))
  const lefts = []
  for (let i = 0; i < 5; i++) {
    const w = await enter(burn, wrongOf(burnCode))
    lefts.push(`${w.status}:${w.json?.data?.left}`)
  }
  check(lefts.join() === '400:4,400:3,400:2,400:1,410:0', `пять неверных — счёт попыток и сгорел (${lefts.join()})`)
  check((await enter(burn, burnCode)).status === 410, 'сгоревший код не открывает даже верным')
  check((await api(`/api/admin/vault/unlock/${burn.id}`, { token: admin, session: burn.session })).json?.status === 'burned', 'вкладка видит «сгорел»')
  check(psql(`SELECT attempts FROM vault_unlocks WHERE id = :'id'`, { id: burn.id }) === '5', 'в базе — 5 попыток, не больше')

  forgetRecent()
  before = tg.length
  const denied = (await api('/api/admin/vault/unlock', { token: admin, body: {} })).json
  const deniedMsg = await nextMsg(before)
  check((await api('/api/vault-confirm', { body: { t: tokenOf(deniedMsg), approve: true } })).json?.status === 'denied', 'ссылкой не открыть: даже с approve — только «Это не я»')
  check((await api(`/api/admin/vault/unlock/${denied.id}`, { token: admin, session: denied.session })).json?.status === 'denied', 'вкладка видит «погашен»')
  r = await enter(denied, codeOf(deniedMsg))
  check(r.status === 410 && /отклонено/i.test(r.json?.message ?? ''), `код после «Это не я» — 410 (${r.json?.message})`)
  check((await api('/api/admin/vault', { token: admin, session: denied.session })).status === 423, 'после «Это не я» раздел закрыт')

  forgetRecent()
  before = tg.length
  const old = (await api('/api/admin/vault/unlock', { token: admin, body: {} })).json
  const oldMsg = await nextMsg(before)
  psql(`UPDATE vault_unlocks SET expires_at = now() - interval '1 second' WHERE id = :'id'`, { id: old.id })
  check((await api(`/api/vault-confirm?t=${tokenOf(oldMsg)}`)).status === 410, 'через 5 минут ссылка «Это не я» не открывается')
  check((await enter(old, codeOf(oldMsg))).status === 410, 'через 5 минут код не открывает')
  check((await api(`/api/admin/vault/unlock/${old.id}`, { token: admin, session: old.session })).json?.status === 'expired', 'вкладка видит «устарел»')

  forgetRecent()
  before = tg.length
  const a = (await api('/api/admin/vault/unlock', { token: admin, body: {} })).json
  const aCode = codeOf(await nextMsg(before))
  before = tg.length
  const b = (await api('/api/admin/vault/unlock', { token: admin, body: {} })).json
  const bCode = codeOf(await nextMsg(before))
  check((await enter(a, aCode)).status === 410, 'новый запрос гасит прежний код')
  check((await api(`/api/admin/vault/unlock/${a.id}`, { token: admin, session: a.session })).json?.status === 'closed', 'прежняя вкладка видит «больше не действует»')
  r = await api('/api/admin/vault/unlock', { token: admin, body: {} })
  check(r.status === 200, 'третий запрос за 10 минут — можно')
  check((await api('/api/admin/vault/unlock', { token: admin, body: {} })).status === 429, 'четвёртый за 10 минут — 429')
  check((await enter(b, bCode)).status === 410, 'третий запрос погасил и второй')

  // 6. «Закрыть»
  check((await api('/api/admin/vault/lock', { token: admin, session: first.session, body: {} })).status === 200, '«Закрыть»')
  check((await api('/api/admin/vault', { token: admin, session: first.session })).status === 423, 'после «Закрыть» — 423')
  forgetRecent()

  // 7. Браузер
  const browser = await chromium.launch()
  const errors = []
  const watch = (page) => {
    page.on('pageerror', e => errors.push(e.message))
    page.on('console', m => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && !m.text().includes('[nuxt-gtag]') && errors.push(m.text()))
  }
  try {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1, userAgent: UA, permissions: ['clipboard-read', 'clipboard-write'] })
    await ctx.addInitScript(() => localStorage.setItem('tg_modal_dismissed_at', String(Date.now())))
    const page = await ctx.newPage()
    watch(page)
    await page.goto(`${BASE}/about`, { waitUntil: 'load', timeout: 120000 })
    await page.waitForFunction(() => document.querySelector('#__nuxt')?.__vue_app__, null, { timeout: 30000 })
    const loginError = await page.evaluate(async ({ email, password }) => {
      const nuxt = document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$nuxt
      const { error } = await nuxt.$supabase.client.auth.signInWithPassword({ email, password })
      return error?.message ?? null
    }, { email: emails.admin, password: PASSWORD })
    if (loginError)
      throw new Error(`вход: ${loginError}`)
    const vault = page.locator('[data-testid=vault]')
    const waitPhase = p => page.locator(`[data-testid=vault][data-phase=${p}]`).waitFor({ timeout: 20000 })
    const openWithCode = async (pg) => {
      const n = tg.length
      await pg.locator('[data-testid=vault-open]').click()
      const c = codeOf(await nextMsg(n))
      await pg.locator('[data-testid=vault-safe][data-state=code]').waitFor({ timeout: 10000 })
      await pg.locator('[data-testid=vault-code]').fill(c)
      await pg.locator('[data-testid=vault][data-phase=master]').waitFor({ timeout: 20000 })
    }

    await page.goto(`${BASE}/admin/passwords`, { waitUntil: 'load', timeout: 60000 })
    await waitPhase('locked')
    check(await page.locator('nav a[href="/admin/passwords"]').count() >= 1, 'пункт «Пароли» в меню')
    if (SHOTS)
      await vault.screenshot({ path: `${SHOTS}/vault-locked-1366.png` })
    // «Это не я» на «телефоне», без входа — вкладка сама закрывается
    before = tg.length
    await page.locator('[data-testid=vault-open]').click()
    await waitPhase('waiting')
    const denyMsg = await nextMsg(before)
    await page.locator('[data-testid=vault-safe][data-state=code]').waitFor({ timeout: 10000 })
    check(await page.evaluate(() => document.activeElement?.dataset?.testid) === 'vault-code', 'на сейфе фокус сразу в поле кода')
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
    const confirm = await phone.newPage()
    watch(confirm)
    await confirm.goto(linkOf(denyMsg), { waitUntil: 'load', timeout: 60000 })
    await confirm.locator('[data-testid=vault-confirm][data-state=ask]').waitFor({ timeout: 20000 })
    check(!confirm.url().includes('t='), 'токен стёрт из адреса страницы «Это не я»')
    check((await confirm.locator('[data-testid=vault-confirm]').textContent()).includes('Chrome, Windows'), 'на «Это не я» — устройство')
    check(await confirm.locator('[data-testid=vault-confirm-yes]').count() === 0, 'кнопки «Да, это я» больше нет')
    if (SHOTS)
      await confirm.screenshot({ path: `${SHOTS}/vault-deny-390.png` })
    await confirm.locator('[data-testid=vault-confirm-no]').click()
    await confirm.locator('[data-testid=vault-confirm][data-state=denied]').waitFor({ timeout: 20000 })
    await phone.close()
    await waitPhase('locked')
    check(true, '«Это не я» — вкладка сама вернулась к закрытому сейфу')

    // Код на дверце: неверный, потом верный
    forgetRecent()
    before = tg.length
    await page.locator('[data-testid=vault-open]').click()
    await waitPhase('waiting')
    const codeMsg = await nextMsg(before)
    const code = codeOf(codeMsg)
    await page.locator('[data-testid=vault-safe][data-state=code]').waitFor({ timeout: 10000 })
    await page.locator('[data-testid=vault-code]').pressSequentially(code.slice(0, 3))
    const cells = await page.locator('[data-testid=vault-code-cell]').allTextContents()
    check(cells.join('') === code.slice(0, 3), `цифры видны на табло (${cells.filter(Boolean).length} из 6)`)
    if (SHOTS)
      await vault.screenshot({ path: `${SHOTS}/vault-safe-code-1366.png` })
    await page.locator('[data-testid=vault-code]').fill('')
    await page.locator('[data-testid=vault-code]').pressSequentially(wrongOf(code))
    await page.locator('[data-testid=vault-code-error]').waitFor({ timeout: 10000 })
    check((await page.locator('[data-testid=vault-code-error]').textContent()).includes('Осталось попыток: 4'), 'неверный код — «Осталось попыток: 4»')
    await page.locator('[data-testid=vault-safe][data-state=code]').waitFor({ timeout: 5000 })
    check(await page.locator('[data-testid=vault-code]').inputValue() === '', 'после неверного табло очищено')
    await page.locator('[data-testid=vault-code]').pressSequentially(code)
    await page.locator('[data-testid=vault-safe][data-state=open]').waitFor({ timeout: 10000 })
    await page.waitForTimeout(800)
    const doorTurn = await page.locator('.vs-door').evaluate(el => getComputedStyle(el).transform)
    check(doorTurn !== 'none' && doorTurn.startsWith('matrix3d'), 'дверца поворачивается на петлях')
    if (SHOTS)
      await vault.screenshot({ path: `${SHOTS}/vault-safe-opening-1366.png` })
    await waitPhase('setup')
    check(true, 'верный код — сейф открылся, первый раз: задать мастер-пароль')
    await page.locator('[data-testid=vault-master]').fill('короткий')
    await page.locator('[data-testid=vault-master-repeat]').fill('короткий')
    check(await page.locator('[data-testid=vault-master-save]').isDisabled(), 'без галочки «записал» кнопка не нажимается')
    await page.locator('[data-testid=vault-master-understood]').check()
    await page.locator('[data-testid=vault-master-save]').click()
    check((await page.locator('[data-testid=vault-master-error]').textContent()).includes('12'), 'короткий мастер-пароль — отказ')
    if (SHOTS)
      await vault.screenshot({ path: `${SHOTS}/vault-setup-1366.png` })
    await page.locator('[data-testid=vault-master]').fill(MASTER)
    await page.locator('[data-testid=vault-master-repeat]').fill(MASTER)
    await page.locator('[data-testid=vault-master-save]').click()
    await waitPhase('open')
    check(vaultRows() === '1/0', 'мастер-пароль задан: соль и проверка в базе, записей нет')
    check(psql(`SELECT count(*) FROM vault_meta WHERE verifier LIKE '%uhti%' OR salt LIKE '%${MASTER.slice(0, 5)}%'`) === '0', 'в базе нет ни мастер-пароля, ни проверочной строки открытым текстом')

    // Записи
    const addEntry = async (name, login, password, note = '') => {
      await page.locator('[data-testid=vault-add]').click()
      await page.locator('[data-testid=vault-f-name]').fill(name)
      await page.locator('[data-testid=vault-f-url]').fill(`https://${name.toLowerCase()}.example`)
      await page.locator('[data-testid=vault-f-login]').fill(login)
      if (password)
        await page.locator('[data-testid=vault-f-password]').fill(password)
      else
        await page.locator('[data-testid=vault-f-generate]').click()
      await page.locator('[data-testid=vault-f-note]').fill(note)
      await page.locator('[data-testid=vault-f-save]').click()
      await page.locator(`[data-testid=vault-item][data-name="${name}"]`).waitFor({ timeout: 20000 })
    }
    await addEntry('GitHub', SECRET_LOGIN, SECRET_PASS, 'резервные коды: 1111-2222')
    await addEntry('Vercel', 'second-login', '')
    await addEntry('Anthropic', 'third-login', 'third-pass-123')
    check(vaultRows() === '1/3', 'три записи в базе')
    const plain = psql(`SELECT count(*) FROM vault_items WHERE ciphertext LIKE '%' || :'a' || '%' OR ciphertext LIKE '%' || :'b' || '%' OR ciphertext LIKE '%GitHub%'`, { a: SECRET_LOGIN, b: SECRET_PASS })
    check(plain === '0', 'в базе — только шифр: ни логина, ни пароля, ни названия')
    const names = await page.locator('[data-testid=vault-item]').evaluateAll(els => els.map(e => e.dataset.name))
    check(names.join() === 'Anthropic,GitHub,Vercel', `по алфавиту (${names.join()})`)
    const gh = page.locator('[data-testid=vault-item][data-name=GitHub]')
    check((await gh.locator('[data-testid=vault-password]').textContent()).includes('••••'), 'пароль скрыт')
    check(await gh.locator('[data-testid=vault-note]').count() === 0, 'заметка скрыта')
    await gh.locator('[data-testid=vault-reveal]').click()
    check((await gh.locator('[data-testid=vault-password]').textContent()).trim() === SECRET_PASS, 'глаз — пароль виден')
    check((await gh.locator('[data-testid=vault-note]').textContent()).includes('1111-2222'), 'глаз — заметка видна')
    await gh.locator('[data-testid=vault-copy-password]').click()
    check(await page.evaluate(() => navigator.clipboard.readText()) === SECRET_PASS, 'копирование пароля')
    await page.locator('[data-testid=vault-item][data-name=Vercel] [data-testid=vault-reveal]').click()
    const gen = (await page.locator('[data-testid=vault-item][data-name=Vercel] [data-testid=vault-password]').textContent()).trim()
    check(gen.length === 20 && !/[0O1lI]/.test(gen), `придуманный пароль: 20 знаков без похожих (${gen.length})`)
    await page.locator('[data-testid=vault-search]').fill('verc')
    check(await page.locator('[data-testid=vault-item]').count() === 1, 'поиск')
    await page.locator('[data-testid=vault-search]').fill('')

    // Правка и удаление
    await page.locator('[data-testid=vault-item][data-name=Anthropic] [data-testid=vault-edit]').click()
    await page.locator('[data-testid=vault-f-name]').fill('Anthropic Console')
    await page.locator('[data-testid=vault-f-save]').click()
    await page.locator('[data-testid=vault-item][data-name="Anthropic Console"]').waitFor({ timeout: 20000 })
    check(vaultRows() === '1/3', 'правка — та же запись, не новая')
    await page.locator('[data-testid=vault-item][data-name=Vercel] [data-testid=vault-edit]').click()
    await page.locator('[data-testid=vault-f-delete]').click()
    await page.locator('[data-testid=vault-f-delete]').click()
    // Сама запись пропадает уже при открытии формы — ждём, пока закроется форма (ответ сервера пришёл)
    await page.locator('[data-testid=vault-form]').waitFor({ state: 'detached', timeout: 20000 })
    await page.locator('[data-testid=vault-item][data-name=Vercel]').waitFor({ state: 'detached', timeout: 20000 })
    check(vaultRows() === '1/2', 'удаление')
    if (SHOTS)
      await page.screenshot({ path: `${SHOTS}/vault-open-1366.png`, fullPage: true })

    // Ушёл со страницы — расшифрованное стёрто, вернулся — снова мастер-пароль
    await page.locator('nav a[href="/admin/services"]').first().click()
    await page.waitForURL('**/admin/services')
    check(await page.evaluate(s => document.body.textContent.includes(s), SECRET_LOGIN) === false, 'на другой странице расшифрованного нет в документе')
    await page.locator('nav a[href="/admin/passwords"]').first().click()
    await waitPhase('master')
    check(await page.locator('[data-testid=vault-item]').count() === 0, 'вернулся — записи не показаны без мастер-пароля')
    await page.locator('[data-testid=vault-master]').fill(`${MASTER}!`)
    await page.locator('[data-testid=vault-master-enter]').click()
    await page.locator('[data-testid=vault-master-error]').waitFor({ timeout: 20000 })
    check((await page.locator('[data-testid=vault-master-error]').textContent()).includes('Неверный'), 'неверный мастер-пароль — отказ')
    await page.locator('[data-testid=vault-master]').fill(MASTER)
    await page.locator('[data-testid=vault-master-enter]').click()
    await waitPhase('open')
    check(await page.locator('[data-testid=vault-item]').count() === 2, 'верный мастер-пароль — записи на месте')

    // Перезагрузка: раздел ещё открыт (сессия вкладки), ключа нет
    await page.reload({ waitUntil: 'load' })
    await waitPhase('master')
    check(true, 'перезагрузка: раздел открыт, мастер-пароль спрашивается снова')
    // Другая вкладка — своя сессия: закрыто
    const other = await ctx.newPage()
    watch(other)
    await other.goto(`${BASE}/admin/passwords`, { waitUntil: 'load', timeout: 60000 })
    await other.locator('[data-testid=vault][data-phase=locked]').waitFor({ timeout: 20000 })
    check(true, 'другая вкладка — закрыто: открытие только там, где просили')
    await other.close()

    // 15 минут вышли
    psql(`UPDATE vault_unlocks SET open_until = now() + interval '8 seconds' WHERE status = 'approved' AND open_until > now()`)
    await page.reload({ waitUntil: 'load' })
    await waitPhase('master')
    await page.locator('[data-testid=vault-master]').fill(MASTER)
    await page.locator('[data-testid=vault-master-enter]').click()
    await page.locator('[data-testid=vault][data-phase=locked]').waitFor({ timeout: 20000 })
    check(await page.locator('[data-testid=vault-item]').count() === 0, 'по истечении срока — закрыто и стёрто')
    check(await page.evaluate(() => sessionStorage.getItem('uhti-vault-session')) === null, 'сессия вкладки забыта')

    // Закрыли с сервера (как из другой вкладки) — первое же действие стирает всё
    forgetRecent()
    await openWithCode(page)
    await page.locator('[data-testid=vault-master]').fill(MASTER)
    await page.locator('[data-testid=vault-master-enter]').click()
    await waitPhase('open')
    psql(`UPDATE vault_unlocks SET status = 'closed', open_until = now() WHERE status = 'approved' AND open_until > now()`)
    await page.locator('[data-testid=vault-add]').click()
    await page.locator('[data-testid=vault-f-name]').fill('Не сохранится')
    await page.locator('[data-testid=vault-f-save]').click()
    await waitPhase('locked')
    check(vaultRows() === '1/2', 'закрыто с сервера — запись не ушла, страница стёрта')

    // «Закрыть» — снова открыть через Telegram
    forgetRecent()
    await openWithCode(page)
    await page.locator('[data-testid=vault-master]').fill(MASTER)
    await page.locator('[data-testid=vault-master-enter]').click()
    await waitPhase('open')
    await page.locator('[data-testid=vault-close]').click()
    await waitPhase('locked')
    const slammed = await page.locator('[data-testid=vault-safe][data-state=locked]').waitFor({ timeout: 5000 }).then(() => true, () => false)
    check(slammed, '«Закрыть» — дверца захлопнулась')
    check(await page.evaluate(() => sessionStorage.getItem('uhti-vault-session')) === null, '«Закрыть» — закрыто, сессия забыта')

    // Телефон
    const mob = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: UA })
    await mob.addInitScript(() => localStorage.setItem('tg_modal_dismissed_at', String(Date.now())))
    const m = await mob.newPage()
    watch(m)
    await m.goto(`${BASE}/about`, { waitUntil: 'load', timeout: 120000 })
    await m.waitForFunction(() => document.querySelector('#__nuxt')?.__vue_app__, null, { timeout: 30000 })
    await m.evaluate(async ({ email, password }) => {
      const nuxt = document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$nuxt
      await nuxt.$supabase.client.auth.signInWithPassword({ email, password })
    }, { email: emails.admin, password: PASSWORD })
    forgetRecent()
    await m.goto(`${BASE}/admin/passwords`, { waitUntil: 'load', timeout: 60000 })
    await m.locator('[data-testid=vault][data-phase=locked]').waitFor({ timeout: 20000 })
    before = tg.length
    await m.locator('[data-testid=vault-open]').click()
    const mCode = codeOf(await nextMsg(before))
    await m.locator('[data-testid=vault-safe][data-state=code]').waitFor({ timeout: 10000 })
    const safeOverflow = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    check(safeOverflow <= 0, `телефон: сейф без горизонтальной прокрутки (${safeOverflow})`)
    const safeBox = await m.locator('[data-testid=vault-safe]').boundingBox()
    const cellsOut = await m.locator('[data-testid=vault-code-cell]').evaluateAll(els => els.filter((el) => {
      const d = el.closest('.vs-door').getBoundingClientRect()
      const r = el.getBoundingClientRect()
      return r.left < d.left || r.right > d.right
    }).length)
    check(safeBox && safeBox.width <= 390 && !cellsOut, `телефон: табло помещается на дверце (сейф ${Math.round(safeBox?.width ?? 0)} px)`)
    if (SHOTS)
      await m.screenshot({ path: `${SHOTS}/vault-safe-390.png` })
    await m.locator('[data-testid=vault-code]').fill(mCode)
    await m.locator('[data-testid=vault][data-phase=master]').waitFor({ timeout: 20000 })
    await m.locator('[data-testid=vault-master]').fill(MASTER)
    await m.locator('[data-testid=vault-master-enter]').click()
    await m.locator('[data-testid=vault][data-phase=open]').waitFor({ timeout: 20000 })
    await m.locator('[data-testid=vault-item][data-name=GitHub] [data-testid=vault-reveal]').click()
    const overflow = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    check(overflow <= 0, `телефон: без горизонтальной прокрутки (${overflow})`)
    const outside = await m.locator('[data-testid=vault-item]').evaluateAll(items => items.flatMap((item) => {
      const box = item.getBoundingClientRect()
      return [...item.querySelectorAll('button, span, p, a')].filter((el) => {
        const r = el.getBoundingClientRect()
        return r.width && (r.right > box.right + 0.5 || r.left < box.left - 0.5)
      }).map(el => el.dataset.testid || el.tagName)
    }))
    check(!outside.length, `телефон: открытый пароль и кнопки внутри карточки${outside.length ? ` (вылезли: ${outside.join(', ')})` : ''}`)
    if (SHOTS)
      await m.screenshot({ path: `${SHOTS}/vault-open-390.png`, fullPage: true })
    await m.locator('[data-testid=vault-add]').click()
    const formOverflow = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    check(formOverflow <= 0, `телефон: форма записи помещается (${formOverflow})`)
    if (SHOTS)
      await m.locator('[data-testid=vault-form]').screenshot({ path: `${SHOTS}/vault-form-390.png` })
    await mob.close()
    await ctx.close()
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
  settingsBack()
  tgStub.close()
  if (tempOwner)
    psql(`DELETE FROM staff WHERE id = :'id'`, { id: tempOwner })
  // Хранилище до стража было пустым (проверено в начале) — убираем всё, что завёл страж
  if (startedEmpty)
    psql(`DELETE FROM vault_items; DELETE FROM vault_meta;`)
  if (users.length)
    psql(`DELETE FROM vault_unlocks WHERE admin_id = ANY(:'ids'::uuid[]);`, { ids: `{${users.join(',')}}` })
  for (const id of users)
    await fetch(`${SUPA}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: serviceHeaders })
}
console.log(fails.length ? `\nПРОВАЛОВ: ${fails.length}` : '\nВсё зелёное')
process.exit(fails.length ? 1 : 0)
