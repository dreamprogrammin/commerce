/**
 * Страж: «Прокачать ИИ» не перечитывает знания по кругу, когда они отвечают дольше
 * пульса (9.12.2026). На бою /api/admin/ai-knowledge отвечает 3–6 с, пульс — раз в 5 с:
 * перечитывание отменяло недошедшее, и страница крутилась без конца.
 * Здесь ответ знаний задержан на 7 с; налив «из другой вкладки» — сдвигом аренды.
 * Ждём: чтение при открытии и одно после налива — не больше двух.
 *   node check-admin-ai-pulse-slow.mjs   (стенд на 3142, локальная база)
 */
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright'

const BASE = 'http://localhost:3142'
const SUPA = 'http://127.0.0.1:54321'
const SERVICE = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU'
const H = { 'apikey': SERVICE, 'Authorization': `Bearer ${SERVICE}`, 'Content-Type': 'application/json' }
const email = `probe-loop-${Date.now()}@example.test`
const PASSWORD = 'ProbaPassword123!'
const psql = sql => execFileSync('docker', ['exec', '-i', 'supabase_db_gvsdevsvzgcivpphcuai', 'psql', '-U', 'postgres', '-X', '-q', '-At'], { input: sql, encoding: 'utf8' }).trim()
const u = await (await fetch(`${SUPA}/auth/v1/admin/users`, { method: 'POST', headers: H, body: JSON.stringify({ email, password: PASSWORD, email_confirm: true }) })).json()
psql(`SELECT tgname AS t FROM pg_trigger WHERE tgrelid = 'public.profiles'::regclass AND tgfoid = 'public.protect_profile_role_update()'::regprocedure \\gset
BEGIN; ALTER TABLE public.profiles DISABLE TRIGGER :"t"; UPDATE public.profiles SET role = 'admin' WHERE id = '${u.id}'; ALTER TABLE public.profiles ENABLE TRIGGER :"t"; COMMIT;`)
// Открытая «Прокачать ИИ» сама запускает обход — он может пересчитать спрос; убрать за собой
const started = psql(`select now();`)
const lease = psql(`select value::text from ai_settings where key = 'ai_merchant_pour_lease';`)
const before = JSON.parse(lease || '{}').at ?? 'нет'
let ok = false
const browser = await chromium.launch()
try {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } })
  await ctx.addInitScript(() => localStorage.setItem('tg_modal_dismissed_at', String(Date.now())))
  const page = await ctx.newPage()
  const t0 = Date.now()
  const log = []
  page.on('request', (r) => {
    const p = new URL(r.url()).pathname
    if (p.startsWith('/api/admin/ai'))
      log.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${r.method()} ${p}`)
  })
  page.on('response', async (r) => {
    const p = new URL(r.url()).pathname
    if (p !== '/api/admin/ai-agent/team' && p !== '/api/admin/ai-knowledge')
      return
    const j = await r.json().catch(() => null)
    if (p === '/api/admin/ai-knowledge')
      log.push(`   knowledge state=${j?.state} doneAt=${j?.doneAt}`)
    else
      log.push(`   team doneAt=${j?.state?.doneAt}`)
  })
  await page.goto(`${BASE}/about`, { waitUntil: 'load' })
  await page.waitForFunction(() => document.querySelector('#__nuxt')?.__vue_app__)
  await page.evaluate(async ({ email, password }) => document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$nuxt.$supabase.client.auth.signInWithPassword({ email, password }), { email, password: PASSWORD })
  // Как на бою: знания отвечают дольше шага пульса
  await page.route('**/api/admin/ai-knowledge', async (route) => {
    const r = await route.fetch()
    await new Promise(res => setTimeout(res, 7000))
    await route.fulfill({ response: r })
  })
  await page.goto(`${BASE}/admin/ai-knowledge`, { waitUntil: 'load' })
  await page.waitForTimeout(12000)
  psql(`insert into ai_settings (key, value, updated_at)
    values ('ai_merchant_pour_lease', jsonb_build_object('token', null, 'at', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')), '1970-01-01T00:00:00Z')
    on conflict (key) do update set value = excluded.value;`)
  log.push('--- налили в другой вкладке')
  await page.waitForTimeout(40000)
  // Ровно этот адрес: рядом живёт /api/admin/ai-knowledge/buyer-words, его чтение — не знания
  const n = log.filter(l => l.endsWith('GET /api/admin/ai-knowledge')).length
  // Налив дошёл до страницы: знания с новым doneAt — второе и последнее чтение
  const fresh = log.some(l => l.includes('knowledge state=ok') && !l.includes(`doneAt=${before}`) && !l.includes('doneAt=undefined') && !l.includes('doneAt=null'))
  ok = n === 2 && fresh
  console.log(`${ok ? '  ok  ' : ' ПРОВАЛ '} знания при медленном ответе: чтений ${n} (ждали 2: при открытии и после налива), свежие дошли: ${fresh}`)
  if (!ok)
    console.log(log.join('\n'))
}
finally {
  await browser.close()
  psql(lease
    ? `update ai_settings set value = '${lease}'::jsonb where key = 'ai_merchant_pour_lease';`
    : `delete from ai_settings where key = 'ai_merchant_pour_lease';`)
  psql(`delete from ai_agent_log where at >= '${started}'; delete from product_search_volume where refreshed_at >= '${started}';`)
  await fetch(`${SUPA}/auth/v1/admin/users/${u.id}`, { method: 'DELETE', headers: H })
}
process.exit(ok ? 0 : 1)
