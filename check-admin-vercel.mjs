/**
 * Страж карточки «Vercel — расход и сборки» на дашборде админки (21.11.2026).
 * Владелец: «а ты можешь взять и в версел данные и показывать в админке и
 * давать подсказки туда». Vercel — подставной (localhost:8791), настоящий ключ
 * страж не видит.
 *
 * 19.12.2026 — вход через Vercel (владелец: «давай добавим авторизацию vercel
 * cli прямо на сайт»). Заглушка играет и страницу установки интеграции, и
 * выдачу ключей (/v2/oauth/access_token). Стенд гоняется дважды — с настройкой
 * входа и без неё (так стоит сборка, где переменных нет):
 *
 *   NUXT_VERCEL_CLIENT_ID=oac_stubClient0001 NUXT_VERCEL_CLIENT_SECRET=stub-client-secret-0001 \
 *   NUXT_VERCEL_INTEGRATION_SLUG=uhti-admin-stub VERCEL_API_STUB_URL=http://127.0.0.1:8791 .cache/ai-team/stand.sh
 *   EXPECT_LOGIN=1 SHOTS=<папка> node check-admin-vercel.mjs --base=http://localhost:3142
 *
 *   VERCEL_API_STUB_URL=http://127.0.0.1:8791 .cache/ai-team/stand.sh
 *   EXPECT_LOGIN=0 SHOTS=<папка> node check-admin-vercel.mjs --base=http://localhost:3142
 */
import { Buffer } from 'node:buffer'
import { execFileSync } from 'node:child_process'
import http from 'node:http'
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
const LOGIN = process.env.EXPECT_LOGIN === '1'
if (!['0', '1'].includes(process.env.EXPECT_LOGIN ?? ''))
  throw new Error('EXPECT_LOGIN=1 (стенд с NUXT_VERCEL_*) или EXPECT_LOGIN=0 (без них)')

if (!/localhost|127\.0\.0\.1/.test(BASE))
  throw new Error('Только локальный стенд: страж заводит пользователей и ключ в Vault')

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


/*
 * Подставной API Vercel: сервер запущен с VERCEL_API_STUB_URL=http://127.0.0.1:8791.
 * Цифры придуманы. Принимается только GOOD; команда с проектом — вторая в списке.
 *
 * Строки расхода — по форме настоящих (сверено 18.12.2026 на счёте сайта): по
 * суткам, у каждой ChargeCategory и расчётный период BillingPeriodStart/End.
 * Подписка Pro — строки Purchase, по $20/30 в сутки, и BilledCost у неё равен
 * EffectiveCost. Карточка складывала их в «сверх включённого»: владелец увидел
 * «сверх включённого в Pro уже $11,33» при «On-demand $0» у самого Vercel.
 * Период — не календарный месяц, а с дня подключения Pro (у сайта — с 20-го).
 */
const GOOD = `stub-vercel-token-${'x'.repeat(16)}GOOD`
const TEAM = 'team_stubTeam1234'
const DAY = 86_400_000
// Расчётный период подставной команды: начался 10 суток назад, 30 суток; данные — по вчерашние сутки
const PERIOD_START = Math.floor(Date.now() / DAY) * DAY - 10 * DAY + 8 * 3_600_000
const PERIOD_END = PERIOD_START + 30 * DAY
function iso(ms) {
  return new Date(ms).toISOString()
}
function charge(day, name, category, q, unit, eff, billed) {
  return JSON.stringify({
    ServiceName: name,
    ChargeCategory: category,
    ConsumedQuantity: q,
    ConsumedUnit: unit,
    EffectiveCost: eff,
    BilledCost: billed,
    ChargePeriodStart: iso(PERIOD_START + day * DAY),
    ChargePeriodEnd: iso(PERIOD_START + (day + 1) * DAY),
    BillingPeriodStart: iso(PERIOD_START),
    BillingPeriodEnd: iso(PERIOD_END),
  })
}
/*
 * Вход через Vercel. Интеграция — как у владельца в Integrations Console: id,
 * секрет и адрес. Установка в команду с проектом, в команду без проекта и на
 * личный аккаунт — три кода. Ключ на час выдаётся только по Basic-входу
 * интеграции (так у Vercel для client_credentials), код — только с полями в теле.
 */
const STUB = 'http://127.0.0.1:8791'
const CLIENT_ID = 'oac_stubClient0001'
const CLIENT_SECRET = 'stub-client-secret-0001'
const SLUG = 'uhti-admin-stub'
const INSTALL = 'icfg_stubInstall00000001'
const INSTALL_OTHER = 'icfg_stubInstall00000002'
const INSTALL_PERSONAL = 'icfg_stubInstall00000003'
const SHORT = `stub-short-token-${'z'.repeat(16)}`
const SHORT_OTHER = `stub-short-other-${'z'.repeat(16)}`
const CODES = { 'code-ok': [INSTALL, TEAM], 'code-other': [INSTALL_OTHER, 'team_otherTeam000'], 'code-personal': [INSTALL_PERSONAL, null] }
const CALLBACK = `${BASE}/api/admin/vercel/callback`
// passState: вернёт ли «Vercel» state на Redirect URL — со страницы интеграции в дашборде это не описано, проверяем оба пути
const oauth = { exchanges: [], mints: 0, installs: [], passState: true }

const stubHits = []
const stubUrls = []
const stubAuth = []
const stub = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x')
  stubHits.push(u.pathname)
  stubUrls.push(u)
  const send = (code, body, type = 'application/json') => res.writeHead(code, { 'content-type': type }).end(typeof body === 'string' ? body : JSON.stringify(body))

  // Страница интеграции в команде владельца (vercel.com/d?to=/[team]/~/integrations/<slug>):
  // человек нажал «Connect Account» — назад на Redirect URL. Приватную интеграцию ставят
  // только отсюда: /integrations/<slug>/new отдаёт 404 даже владельцу (проверено 20.12.2026)
  if (u.pathname === '/d') {
    const to = new URL(u.searchParams.get('to') ?? '', 'http://x')
    if (to.pathname !== `/[team]/~/integrations/${SLUG}`)
      return send(404, { error: { message: `нет такой страницы: ${to.pathname}` } })
    oauth.installs.push(to.searchParams.get('state'))
    const [inst, team] = CODES['code-ok']
    const back = new URLSearchParams({ code: 'code-ok', configurationId: inst, teamId: team, next: `${STUB}/done`, source: 'external' })
    if (oauth.passState)
      back.set('state', to.searchParams.get('state') ?? '')
    res.writeHead(302, { location: `${CALLBACK}?${back}` }).end()
    return
  }
  if (u.pathname === '/done')
    return send(200, '<p>Vercel: установка завершена</p>', 'text/html; charset=utf-8')
  if (u.pathname === '/v2/oauth/access_token' && req.method === 'POST') {
    let raw = ''
    req.on('data', (c) => {
      raw += c
    })
    req.on('end', () => {
      const f = new URLSearchParams(raw)
      const auth = req.headers.authorization ?? ''
      const basic = auth.startsWith('Basic ') ? Buffer.from(auth.slice(6), 'base64').toString('utf8') : null
      if (f.get('grant_type') === 'client_credentials') {
        oauth.mints++
        if (basic !== `${CLIENT_ID}:${CLIENT_SECRET}` || f.has('client_secret') || f.has('scope'))
          return send(401, { error: 'invalid_client' })
        if (f.get('installation_id') === INSTALL)
          return send(200, { access_token: SHORT, token_type: 'Bearer', expires_in: 3600, installation_id: INSTALL, user_id: 'user_stub', team_id: TEAM, scope: 'read:billing' })
        if (f.get('installation_id') === INSTALL_OTHER)
          return send(200, { access_token: SHORT_OTHER, token_type: 'Bearer', expires_in: 3600, installation_id: INSTALL_OTHER, user_id: 'user_stub', team_id: 'team_otherTeam000' })
        return send(400, { error: 'invalid_grant' })
      }
      oauth.exchanges.push(Object.fromEntries(f))
      if (basic || f.get('client_id') !== CLIENT_ID || f.get('client_secret') !== CLIENT_SECRET)
        return send(401, { error: 'invalid_client' })
      if (f.get('redirect_uri') !== CALLBACK)
        return send(400, { error: 'invalid_request', error_description: 'redirect_uri' })
      const hit = CODES[f.get('code')]
      if (!hit)
        return send(400, { error: 'invalid_grant' })
      send(200, { token_type: 'Bearer', access_token: 'stub-exchange-token-not-for-use', installation_id: hit[0], user_id: 'user_stub', team_id: hit[1] })
    })
    return
  }

  // API: ключ владельца или часовой ключ установки
  const auth = req.headers.authorization
  const who = auth === `Bearer ${GOOD}` ? 'key' : auth === `Bearer ${SHORT}` ? 'login' : auth === `Bearer ${SHORT_OTHER}` ? 'other' : null
  stubAuth.push({ path: u.pathname, who })
  if (!who) {
    res.writeHead(403).end('{"error":{"code":"forbidden"}}')
    return
  }
  if (u.pathname === '/v2/teams')
    return send(200, { teams: [{ id: 'team_otherTeam000', name: 'Чужая', slug: 'other' }, { id: TEAM, name: 'Проба', slug: 'proba' }] })
  if (u.pathname === '/v9/projects/commerce')
    return u.searchParams.get('teamId') === TEAM ? send(200, { id: 'prj_x', name: 'commerce' }) : send(404, { error: { code: 'not_found' } })
  // Команда: тариф и расчётный период в мс — как у настоящей (в публичной схеме API периода нет, в ответе есть)
  if (u.pathname === `/v2/teams/${TEAM}`)
    return send(200, { id: TEAM, name: 'Проба', slug: 'proba', billing: { plan: 'pro', period: { start: PERIOD_START, end: PERIOD_END } } })
  if (u.pathname === '/v1/billing/charges' && u.searchParams.get('teamId') === TEAM) {
    return send(200, [
      // Подписка — по суткам, 10 суток × $20/30; у неё BilledCost = EffectiveCost
      ...Array.from({ length: 10 }, (_, d) => charge(d, 'Pro', 'Purchase', 20 / 30, 'USD', 20 / 30, 20 / 30)),
      charge(0, 'Flat Rate CDN 1M', 'Purchase', 0, 'USD', 0, 0),
      charge(2, 'Build CPU Minutes', 'Usage', 300, 'minute', 3.6, 0),
      charge(4, 'Function Storage', 'Usage', 0.01, 'gigabyte-hour', 0.004, 1.2e-11),
      charge(5, 'Fast Data Transfer', 'Usage', 3.2, 'gigabyte', 0.9, 0),
      // Включённые $20 кончились — дальше услуги идут в счёт
      charge(8, 'ISR Writes', 'Usage', 1200000, 'Writes', 12, 1.5),
      charge(9, 'ISR Writes', 'Usage', 800000, 'Writes', 6, 1),
      'мусор',
    ].join('\n'), 'application/jsonl')
  }
  if (u.pathname === '/v6/deployments' && u.searchParams.get('teamId') === TEAM) {
    const now = Date.now()
    return send(200, { deployments: [
      { target: null, state: 'ERROR', createdAt: now - 60000, meta: { githubCommitRef: 'dev', githubCommitMessage: 'Merge feat/x into dev\n\nподробности' } },
      { target: null, state: 'READY', createdAt: now - 3600000, meta: { githubCommitRef: 'dev', githubCommitMessage: 'прежнее' } },
      { target: 'production', state: 'READY', createdAt: now - 86400000, meta: { githubCommitRef: 'master', githubCommitMessage: 'выкатка' } },
    ] })
  }
  send(404, { error: { code: 'not_found' } })
})

const loginRows = () => psql(`SELECT count(*) FROM public.app_settings WHERE key = 'vercel_login';`)
function loginValue() {
  const v = psql(`SELECT value FROM public.app_settings WHERE key = 'vercel_login';`)
  return v ? JSON.parse(v) : null
}
const vaultRows = () => psql(`SELECT count(*) FROM vault.secrets WHERE name = 'vercel_token';`)
/** Вход, сохранённый на сборке с настройкой, — как его видит сборка без неё (общая база dev и боя) */
const putLogin = () => psql(`INSERT INTO public.app_settings (key, value) VALUES ('vercel_login', :'v') ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();`, { v: JSON.stringify({ installationId: INSTALL, teamId: TEAM, teamName: 'Проба', admin: 'guard' }) })

/** Возврат от Vercel руками: без браузера, с кукой или без */
async function callback(params, cookie) {
  const res = await fetch(`${CALLBACK}?${new URLSearchParams(params)}`, { redirect: 'manual', headers: cookie ? { cookie } : {} })
  return { status: res.status, location: res.headers.get('location') ?? '', setCookie: res.headers.get('set-cookie') ?? '' }
}

const stamp = Date.now()
const emails = { admin: `vercel-admin-${stamp}@probe.local`, buyer: `vercel-buyer-${stamp}@probe.local` }
const users = []
const errors = []
const failedResponses = []
let started = false

async function main() {
  await new Promise(r => stub.listen(8791, '127.0.0.1', r))
  if (psql(`SELECT to_regprocedure('public.vercel_key_status()') IS NOT NULL;`) !== 't')
    throw new Error('На локальной базе нет миграции 20261121140000_vercel_key')
  if (vaultRows() !== '0')
    throw new Error('На локальной базе уже есть ключ Vercel — страж его не трогает')
  if (loginRows() !== '0')
    throw new Error('На локальной базе уже есть вход через Vercel — страж его не трогает')
  started = true
  const adminId = await createUser(emails.admin)
  const buyerId = await createUser(emails.buyer)
  users.push(adminId, buyerId)
  makeAdmin(adminId)
  const adminToken = await tokenFor(emails.admin)
  const buyerToken = await tokenFor(emails.buyer)

  // 1) доступ и ввод
  check((await api('/api/admin/vercel/key', buyerToken, { token: GOOD })).status === 403, 'ключ покупателю — 403')
  check((await api('/api/admin/vercel/key', null, { token: GOOD })).status === 401, 'ключ без входа — 401')
  const short = await api('/api/admin/vercel/key', adminToken, { token: 'abc' })
  check(short.status === 400 && short.json?.message === 'Это не похоже на ключ Vercel', `короткий ключ — отказ без похода в Vercel (${short.json?.message})`)
  const bad = await api('/api/admin/vercel/key', adminToken, { token: `wrong-token-${'y'.repeat(20)}` })
  check(bad.status === 400 && /не принял ключ/.test(bad.json?.message ?? ''), `чужой ключ — «${bad.json?.message}»`)
  check(psql(`SELECT count(*) FROM vault.secrets WHERE name = 'vercel_token';`) === '0', 'непринятый ключ в Vault не попал')

  let s = (await api('/api/admin/site-health', adminToken)).json
  if (s.vercel?.login !== LOGIN)
    throw new Error(`стенд запущен не так: vercel.login=${s.vercel?.login}, а EXPECT_LOGIN=${process.env.EXPECT_LOGIN}`)
  check(s.vercel?.installed === true && s.vercel.key === null, 'без ключа — ключа нет')
  check(s.readings.vercel?.value === (LOGIN ? 'не подключён' : 'ключ не задан'), `строка Vercel: «${s.readings.vercel?.value}»`)

  // 1а) вход через Vercel — без браузера (19.12.2026)
  const back = `${BASE}/admin/services`
  if (!LOGIN) {
    const off = await api('/api/admin/vercel/login', adminToken, {})
    check(off.status === 409 && /не настроен/.test(off.json?.message ?? ''), `без настройки вход не начинается: ${off.status} «${off.json?.message}»`)
    const c = await callback({ code: 'code-ok', state: 'x' })
    check(c.location === `${back}?vercel_error=config`, `без настройки возврат — «config» (${c.location})`)
    check(!oauth.exchanges.length && loginRows() === '0', 'без настройки к Vercel не ходили, входа в базе нет')
  }
  else {
    check((await api('/api/admin/vercel/login', buyerToken, {})).status === 403, 'начать вход через Vercel покупателю — 403')
    check((await api('/api/admin/vercel/login', null, {})).status === 401, 'начать вход без входа на сайт — 401')
    check((await api('/api/admin/vercel/login', buyerToken)).status === 403, 'состояние входа покупателю — 403')
    check((await api('/api/admin/vercel/login', buyerToken, null, 'DELETE')).status === 403, 'отключить вход покупателю — 403')

    const start = await fetch(`${BASE}/api/admin/vercel/login`, { method: 'POST', headers: { authorization: `Bearer ${adminToken}` } })
    const begun = await start.json()
    const setCookie = start.headers.get('set-cookie') ?? ''
    const cookie = setCookie.split(';')[0]
    const to = begun.url ? new URL(new URL(begun.url).searchParams.get('to') ?? '', 'http://x') : null
    const state = to?.searchParams.get('state') ?? null
    check(start.status === 200 && begun.url?.startsWith(`${STUB}/d?to=`) && to?.pathname === `/[team]/~/integrations/${SLUG}` && state?.length >= 32, `начало входа: страница интеграции в команде владельца, state в адресе (${begun.url?.replace(/state.*/, 'state…')})`)
    if (!state)
      throw new Error('в адресе начала входа нет state — дальше проверять нечего')
    check(begun.since === null, 'начало входа: прежнего входа нет')
    check(/HttpOnly/i.test(setCookie) && /SameSite=Lax/i.test(setCookie) && /Path=\/api\/admin\/vercel(?:;|$)/i.test(setCookie) && /Max-Age=900/i.test(setCookie) && !/Domain=/i.test(setCookie) && cookie.startsWith('uhti_vercel_login='), `кука входа: httpOnly, Lax, только маршруты входа, 15 минут, свой хост («${setCookie.replace(/=[^;]+/, '=…')}»)`)

    let c = await callback({ code: 'code-ok', state })
    check(c.status === 302 && c.location === `${back}?vercel_error=state`, `возврат без куки — «state» (${c.location})`)
    c = await callback({ code: 'code-ok' })
    check(c.location === `${back}?vercel_error=state`, `возврат без куки и без state — «state» (${c.location})`)
    check(!oauth.exchanges.length, 'возврат без куки к Vercel не ходил — код не истрачен')
    c = await callback({ code: 'code-ok', state: `${state[0] === 'x' ? 'y' : 'x'}${state.slice(1)}` }, cookie)
    check(c.location === `${back}?vercel_error=state`, 'чужой state — «state»')
    const [payload, sig] = cookie.slice('uhti_vercel_login='.length).split('.')
    c = await callback({ code: 'code-ok', state }, `uhti_vercel_login=${payload}.${sig.slice(0, -1)}${sig.endsWith('A') ? 'B' : 'A'}`)
    check(c.location === `${back}?vercel_error=state`, 'кука с чужой подписью — «state»')
    check(!oauth.exchanges.length, 'отказы до обмена кода к Vercel не ходили')
    check(/uhti_vercel_login=;/.test(c.setCookie) && /Max-Age=0/i.test(c.setCookie), `возврат стирает куку входа («${c.setCookie.slice(0, 80)}»)`)
    c = await callback({ error: 'access_denied', state }, cookie)
    check(c.location === `${back}?vercel_error=denied`, 'отмена в Vercel — «denied»')
    c = await callback({ code: 'code-personal', state }, cookie)
    check(c.location === `${back}?vercel_error=personal`, `установка на личный аккаунт — «personal» (${c.location})`)
    c = await callback({ code: 'code-other', state }, cookie)
    check(c.location === `${back}?vercel_error=project`, `команда без проекта commerce — «project» (${c.location})`)
    c = await callback({ code: 'code-spent', state }, cookie)
    check(c.location === `${back}?vercel_error=exchange`, `код, не принятый Vercel, — «exchange» (${c.location})`)
    check(loginRows() === '0', 'после отказов входа в базе нет')
    const ex = oauth.exchanges.at(-1)
    check(ex?.redirect_uri === CALLBACK && ex.client_id === CLIENT_ID && ex.client_secret === CLIENT_SECRET && !ex.grant_type, 'код обменивали с Redirect URL возврата, id и секретом интеграции в теле')

    const mints = oauth.mints
    // Со страницы интеграции в дашборде Vercel state может не вернуться: тогда решает кука
    c = await callback({ code: 'code-ok', next: 'https://evil.example/x' }, cookie)
    check(c.location === `${back}?vercel=ok`, `удачно без state (установка из дашборда Vercel), next не с Vercel — в админку (${c.location})`)
    const v = loginValue()
    check(v?.installationId === INSTALL && v.teamId === TEAM && v.teamName === 'Проба' && v.admin === adminId, `вход в app_settings: установка, команда, кто входил (${JSON.stringify(v)})`)
    check(vaultRows() === '0', 'вход через Vercel Vault не тронул')
    s = (await api('/api/admin/site-health', adminToken)).json
    check(s.vercel.key?.via === 'vercel' && s.vercel.key.teamName === 'Проба' && s.vercel.key.last4 === '' && s.vercel.usage?.billed === 2.5, `сводка по входу: ${JSON.stringify(s.vercel.key)}, сверх ${s.vercel.usage?.billed}`)
    check(stubAuth.some(a => a.path === '/v1/billing/charges' && a.who === 'login'), 'расход спрошен часовым ключом установки')
    check(oauth.mints - mints === 1, `часовой ключ выпущен один раз на вход и сводку (${oauth.mints - mints})`)
    const st = (await api('/api/admin/vercel/login', adminToken)).json
    check(st.connected === true && st.teamName === 'Проба' && typeof st.updatedAt === 'string', `состояние входа: ${JSON.stringify(st)}`)
    check((await api('/api/admin/vercel/login', adminToken, null, 'DELETE')).status === 200 && loginRows() === '0', 'отключить вход — записи нет')
  }

  const browser = await chromium.launch()
  try {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 })
    await ctx.addInitScript(() => localStorage.setItem('tg_modal_dismissed_at', String(Date.now())))
    ctx.on('page', (page) => {
      page.on('pageerror', e => page.url().startsWith(BASE) && errors.push(e.message))
      page.on('console', m => m.type() === 'error' && page.url().startsWith(BASE) && !m.text().startsWith('Failed to load resource') && !m.text().includes('[nuxt-gtag]') && errors.push(m.text()))
      page.on('response', (r) => {
        if (!r.url().startsWith(`${BASE}/api/`))
          return
        if (r.status() >= 400)
          failedResponses.push(`${r.status()} ${r.url().replace(BASE, '')}`)
        r.text().then(t => bodies.push(t), () => {})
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
    const sp = t => (t ?? '').replace(/\s+/g, ' ').trim()

    await page.goto(`${BASE}/admin/services`, { waitUntil: 'networkidle' })
    if (LOGIN) {
      // 1б) вход через Vercel в браузере: кнопка → вкладка Vercel → карточка дождалась сама
      await page.locator('[data-testid=vercel-login]').waitFor({ timeout: 20000 })
      check(await page.locator('[data-testid=vercel-key-form]').count() === 0, 'с входом через Vercel форма ключа спрятана')
      const reading = page.locator('[data-testid=paid-row][data-name="Vercel"] [data-testid=paid-reading]')
      check(sp(await reading.textContent()).startsWith('не подключён'), `строка Vercel в «Платных сервисах»: «${sp(await reading.textContent())}»`)
      if (SHOTS)
        await page.locator('[data-testid=vercel]').screenshot({ path: `${SHOTS}/vercel-login-1366.png` })
      const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, storageState: await ctx.storageState() })
      const p0 = await phone.newPage()
      await p0.goto(`${BASE}/admin/services`, { waitUntil: 'networkidle' })
      await p0.locator('[data-testid=vercel-login]').waitFor({ timeout: 20000 })
      const overflow0 = await p0.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      check(overflow0 <= 0, `телефон, кнопка входа: без горизонтальной прокрутки (${overflow0})`)
      if (SHOTS)
        await p0.locator('[data-testid=vercel]').screenshot({ path: `${SHOTS}/vercel-login-390.png` })
      await phone.close()

      const [tab] = await Promise.all([ctx.waitForEvent('page'), page.click('[data-testid=vercel-login]')])
      await page.locator('[data-testid=vercel-login-wait]').waitFor({ timeout: 10000 })
      check(true, 'после нажатия карточка ждёт Vercel')
      if (SHOTS)
        await page.locator('[data-testid=vercel]').screenshot({ path: `${SHOTS}/vercel-login-wait-1366.png` })
      await tab.waitForURL(`${STUB}/done`, { timeout: 20000 })
      check(oauth.installs.length === 1, 'вкладка прошла через страницу установки интеграции и вернулась в Vercel (next)')
      await page.locator('[data-testid=vercel-services]').waitFor({ timeout: 20000 })
      check(sp(await page.locator('[data-testid=vercel-key]').textContent()) === 'Вход через Vercel, команда Проба', `подпись входа: «${sp(await page.locator('[data-testid=vercel-key]').textContent())}»`)
      check(loginValue()?.installationId === INSTALL && loginValue()?.admin === adminId, 'вход из браузера сохранён: установка и кто входил')
      await tab.close()
      if (SHOTS)
        await page.locator('[data-testid=vercel]').screenshot({ path: `${SHOTS}/vercel-via-login-1366.png` })

      await page.click('[data-testid=vercel-delete]')
      check(sp(await page.locator('[data-testid=vercel-delete]').textContent()) === 'Точно отключить?', 'отключение — со вторым нажатием')
      await page.click('[data-testid=vercel-delete]')
      await page.locator('[data-testid=vercel-login]').waitFor({ timeout: 10000 })
      check(loginRows() === '0', 'вход отключён — в базе его нет')

      // Ошибка возврата видна в карточке, и код уходит из адреса
      await page.goto(`${BASE}/admin/services?vercel_error=personal`, { waitUntil: 'networkidle' })
      await page.locator('[data-testid=vercel-login-error]').waitFor({ timeout: 20000 })
      check(sp(await page.locator('[data-testid=vercel-login-error]').textContent()).startsWith('Интеграцию поставили на личный аккаунт Vercel'), `ошибка возврата в карточке: «${sp(await page.locator('[data-testid=vercel-login-error]').textContent()).slice(0, 60)}»`)
      await page.waitForFunction(() => !location.search.includes('vercel_error'), null, { timeout: 5000 }).catch(() => {})
      check(!page.url().includes('vercel_error'), `код ошибки убран из адреса (${page.url().replace(BASE, '')})`)
      if (SHOTS)
        await page.locator('[data-testid=vercel]').screenshot({ path: `${SHOTS}/vercel-login-error-1366.png` })

      await page.click('[data-testid=vercel-manual]')
    }
    await page.locator('[data-testid=vercel-key-form]').waitFor({ timeout: 20000 })
    check(await page.locator('[data-testid=vercel-key-form] a[href="https://vercel.com/account/settings/tokens"]').count() === 1, LOGIN ? 'ключ вручную: форма со ссылкой, где его создать' : 'без ключа: форма со ссылкой, где его создать')
    await page.fill('[data-testid=vercel-token]', GOOD)
    await page.click('[data-testid=vercel-save]')
    await page.locator('[data-testid=vercel-services]').waitFor({ timeout: 20000 })
    check(psql(`SELECT decrypted_secret::jsonb ->> 'teamId' FROM vault.decrypted_secrets WHERE name = 'vercel_token';`) === TEAM, 'ключ в Vault, команда — та, где проект commerce (вторая в списке)')
    check(sp(await page.locator('[data-testid=vercel-key]').textContent()) === 'Ключ …GOOD, команда Проба', `подпись ключа: «${sp(await page.locator('[data-testid=vercel-key]').textContent())}»`)

    const names = await page.locator('[data-testid=vercel-service]').evaluateAll(els => els.map(e => e.getAttribute('data-name')))
    check(names.join('|') === 'ISR Writes|Build CPU Minutes|Fast Data Transfer', `услуги без подписки и мелочи, дорогие первыми: ${names.join(', ')}`)
    const isr = await page.locator('[data-testid=vercel-service][data-name="ISR Writes"] td').evaluateAll(els => els.map(e => e.textContent.replace(/\s+/g, ' ').trim()).join(' | '))
    check(isr === 'Пересборки кеша страниц | 2 000 000 | $18', `строка ISR по-русски, строки дней сложены: «${isr}»`)
    const hints = await page.locator('[data-testid=vercel-hint]').evaluateAll(els => els.map(e => `${e.getAttribute('data-level')}:${e.textContent.replace(/\s+/g, ' ').trim()}`))
    check(hints[0] === 'warn:Сверх включённого в Pro уже $2,50 — это придёт в счёт в конце периода.', `подсказка о счёте — только услуги, без подписки: «${hints[0]}»`)
    check(/^info:Пересборки кеша страниц — 80% расхода \(\$18\)\. Страницы пересобираются часто/.test(hints[1] ?? ''), `подсказка о главной статье: «${(hints[1] ?? '').slice(0, 70)}»`)
    check(hints[2] === 'warn:Превью (dev) не собралось — dev.uhti.kz показывает прежнюю сборку.' && hints.length === 3, `подсказка об упавшем превью: «${hints[2]}»`)
    const deploys = await page.locator('[data-testid=vercel-deploy]').evaluateAll(els => els.map(e => e.getAttribute('data-state')))
    check(deploys.join(',') === 'READY,ERROR,READY', `сборки: боевая первой, потом превью (${deploys.join(',')})`)
    check(sp(await page.locator('[data-testid=vercel-deploy][data-state=ERROR]').textContent()).startsWith('превью · dev — упало'), 'упавшее превью — «упало»')
    // Период — расчётный период Vercel, а не календарный месяц: даты — как на странице Usage у Vercel
    // («Nov 20 – Dec 19»), последний день включительно; услуги — по последние сутки в данных (18.12.2026)
    const day = ms => new Intl.DateTimeFormat('ru-RU', { timeZone: 'America/Los_Angeles', day: 'numeric', month: 'long' }).format(new Date(ms))
    const total = `Период Vercel ${day(PERIOD_START)} – ${day(PERIOD_END - 1)}. Услуги по ${day(PERIOD_START + 10 * DAY - 1)}: $22,50 из $20, включённых в Pro · к концу периода ≈ $67,51 · сверх включённого: $2,50`
    check(sp(await page.locator('[data-testid=vercel-total]').textContent()) === total, `итог: «${sp(await page.locator('[data-testid=vercel-total]').textContent()).slice(0, 170)}» (ждём «${total}»)`)
    const vrow = page.locator('[data-testid=paid-row][data-name="Vercel"] [data-testid=paid-reading]')
    check(sp(await vrow.textContent()).startsWith('услуги $22,50 из $20, к концу периода ≈ $67,51'), `строка Vercel в «Платных сервисах»: «${sp(await vrow.textContent())}»`)
    if (SHOTS)
      await page.locator('[data-testid=vercel]').screenshot({ path: `${SHOTS}/vercel-1366.png` })

    if (LOGIN) {
      // Вход поверх ключа: ключ остаётся (по нему ходит сборка без настройки входа), а вход главнее.
      // Здесь «Vercel» state не возвращает — так может быть со страницы интеграции в дашборде
      oauth.passState = false
      await page.click('[data-testid=vercel-change]')
      const [tab2] = await Promise.all([ctx.waitForEvent('page'), page.click('[data-testid=vercel-login]')])
      await tab2.waitForURL(`${STUB}/done`, { timeout: 20000 })
      await page.locator('[data-testid=vercel-key][data-via=vercel]').waitFor({ timeout: 20000 })
      await tab2.close()
      check(sp(await page.locator('[data-testid=vercel-key]').textContent()) === 'Вход через Vercel, команда Проба', 'вход поверх ключа — карточка по входу')
      check(psql(`SELECT decrypted_secret::jsonb ->> 'teamId' FROM vault.decrypted_secrets WHERE name = 'vercel_token';`) === TEAM, 'ключ в Vault на месте')
      await page.click('[data-testid=vercel-delete]')
      await page.click('[data-testid=vercel-delete]')
      await page.locator('[data-testid=vercel-key][data-via=token]').waitFor({ timeout: 20000 })
      check(sp(await page.locator('[data-testid=vercel-key]').textContent()) === 'Ключ …GOOD, команда Проба', 'вход отключён — карточка снова по ключу')
    }
    else {
      // Сборка без настройки, а вход в общей базе уже сохранён (его сделали там, где настройка есть): идёт по ключу
      putLogin()
      const s2 = (await api('/api/admin/site-health', adminToken)).json
      check(s2.vercel.key?.via === 'token' && s2.vercel.usage?.billed === 2.5 && !s2.vercel.error, `без настройки, но с сохранённым входом — по ключу (${JSON.stringify(s2.vercel.key)})`)
      psql(`DELETE FROM public.app_settings WHERE key = 'vercel_login';`)
    }

    // 2) ключ наружу не уходит
    s = (await api('/api/admin/site-health', adminToken)).json
    check(bodies.every(b => !b.includes(GOOD) && !b.includes('stub-vercel-token') && !b.includes(SHORT) && !b.includes('stub-short') && !b.includes(CLIENT_SECRET)), `ответы сайта (${bodies.length}) не содержат ни ключа, ни часовых ключей, ни секрета интеграции`)
    const su = s.vercel.usage
    check(su.services.length === 4 && !su.services.some(x => x.name === 'Pro' || x.name === 'Flat Rate CDN 1M'), `сводка: четыре услуги, подписки среди них нет (${su.services.map(x => x.name).join(', ')})`)
    check(su.billed === 2.5 && su.effective === 22.504 && su.included === 20, `сводка: сверх включённого ${su.billed}, услуги ${su.effective}, включено ${su.included}`)
    check(su.periodStart === new Date(PERIOD_START).toISOString() && su.periodEnd === new Date(PERIOD_END).toISOString(), `сводка: период команды ${su.periodStart} – ${su.periodEnd}`)
    const asked = stubUrls.find(x => x.pathname === '/v1/billing/charges')
    check(asked?.searchParams.get('from') === new Date(PERIOD_START).toISOString(), `расход спрошен с начала периода, а не с 1-го: from=${asked?.searchParams.get('from')}`)
    check(stubHits.includes(`/v2/teams/${TEAM}`), 'период брался у команды')

    // 3) телефон
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, storageState: await ctx.storageState() })
    const p2 = await phone.newPage()
    await p2.goto(`${BASE}/admin/services`, { waitUntil: 'networkidle' })
    await p2.locator('[data-testid=vercel-services]').waitFor({ timeout: 20000 })
    const overflow = await p2.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    check(overflow <= 0, `телефон: без горизонтальной прокрутки (${overflow})`)
    if (SHOTS)
      await p2.locator('[data-testid=vercel]').screenshot({ path: `${SHOTS}/vercel-390.png` })
    await phone.close()

    // 4) убрать ключ
    await page.click('[data-testid=vercel-delete]')
    check(sp(await page.locator('[data-testid=vercel-delete]').textContent()) === 'Точно убрать?', 'удаление — со вторым нажатием')
    await page.click('[data-testid=vercel-delete]')
    await page.locator(LOGIN ? '[data-testid=vercel-login]' : '[data-testid=vercel-key-form]').waitFor({ timeout: 10000 })
    check(vaultRows() === '0', 'ключ убран из Vault')
    if (!LOGIN) {
      putLogin()
      const s3 = (await api('/api/admin/site-health', adminToken)).json
      check(s3.vercel.key?.via === 'vercel' && /на этом сервере он не настроен/.test(s3.vercel.error ?? ''), `сохранённый вход без настройки и без ключа — понятная ошибка («${s3.vercel.error}»)`)
      psql(`DELETE FROM public.app_settings WHERE key = 'vercel_login';`)
    }
    await ctx.close()
  }
  finally {
    await browser.close()
  }
  check(stubHits.includes('/v1/billing/charges'), 'расход брался у (подставного) Vercel')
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
    psql(`DELETE FROM vault.secrets WHERE name = 'vercel_token';`)
    psql(`DELETE FROM public.app_settings WHERE key = 'vercel_login';`)
  }
  for (const id of users)
    await fetch(`${SUPA}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: serviceHeaders })
  stub.close()
}
console.log(fails.length ? `\nПРОВАЛОВ: ${fails.length}` : '\nВсё зелёное')
process.exit(fails.length ? 1 : 0)
