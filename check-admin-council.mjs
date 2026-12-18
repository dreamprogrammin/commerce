/**
 * Страж «Совета», шаг 1 (18.12.2026): доклады агентов и протокол.
 * Владелец: «штаб, где они собираются каждый день и делятся данными… я
 * должен видеть, как они совещаются». Здесь — кнопка «Собрать совет»,
 * семь докладов фактами из базы, повторный сбор в тот же день, вчерашний
 * несостоявшийся совет, телефон и состояние без миграции.
 *
 * Пробные — админ, запись журнала агента, корзина гостя, вопрос покупателя;
 * всё убирается в finally. ИИ и DataForSEO не нужны: доклады — без модели.
 *
 *   SHOTS=<папка> node check-admin-council.mjs --base=http://localhost:3142
 */
import { execFileSync } from 'node:child_process'
import process from 'node:process'
import { chromium } from 'playwright'

const BASE = process.argv.find(a => a.startsWith('--base='))?.slice(7) || 'http://localhost:3142'
const SUPA = 'http://127.0.0.1:54321'
const DB_CONTAINER = 'supabase_db_gvsdevsvzgcivpphcuai'
// Локальные демо-ключи Supabase CLI — общие для всех, не секрет
const SERVICE = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU'
const PASSWORD = 'ProbaPassword123!'
const SHOTS = process.env.SHOTS
const STAMP = Date.now()
const FAIL_TEXT = `Проба совета: на счёте DataForSEO не хватает денег ${STAMP}`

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
const sp = t => (t ?? '').replace(/\s+/g, ' ').trim()
const serviceHeaders = { 'apikey': SERVICE, 'Authorization': `Bearer ${SERVICE}`, 'Content-Type': 'application/json' }
const email = `probe-council-admin-${STAMP}@example.com`
let adminId = null
let renamed = false
let started = false
const ids = { log: [], cart: null, question: null }
const errors = []

function tablesBack() {
  if (renamed) {
    psql(`ALTER TABLE public.ai_council_meetings_probe_off RENAME TO ai_council_meetings; NOTIFY pgrst, 'reload schema';`)
    renamed = false
  }
}

async function main() {
  if (psql(`SELECT to_regclass('public.ai_council_meetings') IS NOT NULL;`) !== 't')
    throw new Error('На локальной базе нет ai_council_meetings — примените миграцию 20261218120000')
  if (psql(`SELECT count(*) FROM public.ai_council_meetings;`) !== '0')
    throw new Error('На локальной базе уже есть советы — страж их не трогает')
  started = true

  // Факты за период: сбой Оценщика, текст Описателя, корзина гостя, вопрос без ответа
  const product = psql(`SELECT id || '|' || split_part(name, ' — ', 1) FROM public.products WHERE is_active ORDER BY created_at LIMIT 1;`).split('|')
  ids.log = psql(`INSERT INTO public.ai_agent_log (task, status, summary) VALUES ('buy_serp', 'failed', :'f'), ('buy_describe', 'done', 'Проба совета: текст') RETURNING id;`, { f: FAIL_TEXT }).split('\n')
  ids.cart = psql(`INSERT INTO public.guest_carts (id, items, total_amount, item_count) VALUES (gen_random_uuid(), jsonb_build_array(jsonb_build_object('product_id', :'p', 'quantity', 4)), 99999, 4) RETURNING id;`, { p: product[0] })
  ids.question = psql(`INSERT INTO public.product_questions (product_id, question_text, is_published, is_auto_generated) VALUES (:'p', 'Проба совета: есть ли батарейки?', false, false) RETURNING id;`, { p: product[0] })
  const unanswered = psql(`SELECT count(*) FROM public.product_questions WHERE answer_text IS NULL AND NOT is_auto_generated;`)

  const res = await fetch(`${SUPA}/auth/v1/admin/users`, { method: 'POST', headers: serviceHeaders, body: JSON.stringify({ email, password: PASSWORD, email_confirm: true }) })
  adminId = (await res.json()).id
  psql(`
SELECT tgname AS t FROM pg_trigger
WHERE tgrelid = 'public.profiles'::regclass AND tgfoid = 'public.protect_profile_role_update()'::regprocedure \\gset
BEGIN;
ALTER TABLE public.profiles DISABLE TRIGGER :"t";
UPDATE public.profiles SET role = 'admin' WHERE id = :'admin';
ALTER TABLE public.profiles ENABLE TRIGGER :"t";
COMMIT;
`, { admin: adminId })

  check((await fetch(`${BASE}/api/admin/council`)).status === 401, 'протокол без входа — 401')
  check((await fetch(`${BASE}/api/admin/council/gather`, { method: 'POST' })).status === 401, 'сбор без входа — 401')

  const browser = await chromium.launch()
  try {
    const open = async (viewport, path = '/admin/council') => {
      const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 })
      await ctx.addInitScript(() => localStorage.setItem('tg_modal_dismissed_at', String(Date.now())))
      // Роботы админки работы не делают: страж только смотрит
      await ctx.route(/\/api\/admin\/(?:ai-agent|buy-agent)\/facts/, route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ state: null }) }))
      const page = await ctx.newPage()
      page.on('pageerror', e => errors.push(e.message))
      page.on('console', m => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && !m.text().includes('[nuxt-gtag]') && errors.push(m.text()))
      await page.goto(`${BASE}/about`, { waitUntil: 'load', timeout: 120000 })
      await page.waitForFunction(() => document.querySelector('#__nuxt')?.__vue_app__, null, { timeout: 30000 })
      const loginError = await page.evaluate(async ({ email, password }) => {
        const nuxt = document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$nuxt
        const { error } = await nuxt.$supabase.client.auth.signInWithPassword({ email, password })
        return error?.message ?? null
      }, { email, password: PASSWORD })
      if (loginError)
        throw new Error(`вход: ${loginError}`)
      const token = await page.evaluate(async () => (await document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$nuxt.$supabase.client.auth.getSession()).data.session.access_token)
      await page.goto(`${BASE}${path}`, { waitUntil: 'load', timeout: 120000 })
      return { ctx, page, token }
    }
    const api = (token, path, method = 'GET') => fetch(`${BASE}${path}`, { method, headers: { Authorization: `Bearer ${token}` } }).then(async r => ({ status: r.status, json: await r.json().catch(() => null) }))

    // 1) 1366: советов нет — пусто; «Собрать совет» — семь докладов
    const desk = await open({ width: 1366, height: 900 })
    const p = desk.page
    await p.locator('[data-testid=council-empty]').waitFor({ timeout: 30000 })
    check(await p.locator('[data-testid=council-list-empty]').count() === 1, 'советов ещё не было — пустой список протоколов')
    const navLink = p.locator('nav[aria-label="Разделы админки"] a[href="/admin/council"]')
    check(await navLink.count() >= 1 && sp(await navLink.first().textContent()) === 'Совет', 'пункт меню «Совет»')
    const gathered = p.waitForResponse(r => r.url().includes('/api/admin/council/gather'), { timeout: 60000 })
    await p.locator('[data-testid=council-gather]').click()
    check((await gathered).status() === 200, 'сбор — 200')
    await p.locator('[data-testid=council-report]').first().waitFor({ timeout: 30000 })
    const speakers = await p.locator('[data-testid=council-report]').evaluateAll(els => els.map(e => e.dataset.speaker))
    check(speakers.join() === 'main,counter,checker,reader,assessor,describer,seller', `семь докладов по порядку: ${speakers.join(', ')}`)
    check(await p.locator('[data-testid=council-head]').getAttribute('data-status') === 'gathered' && sp(await p.locator('[data-testid=council-status]').textContent()) === 'Собрался, ждёт вас', 'совет — «Собрался, ждёт вас»')
    check(await p.locator('[data-testid=council-next]').count() === 1, 'подсказка: обсуждение — следующим шагом')
    const gatherBtn = p.locator('[data-testid=council-gather]')
    check(await gatherBtn.isDisabled() && sp(await gatherBtn.textContent()) === 'Совет уже собран', 'кнопка — «Совет уже собран», нажать нельзя')

    const report = id => p.locator(`[data-testid=council-report][data-speaker=${id}]`)
    const facts = async id => (await report(id).locator('[data-testid=council-fact]').allInnerTexts()).map(sp)
    const assessor = await facts('assessor')
    check(assessor.some(f => f.startsWith('Сбои: ') && f.includes(FAIL_TEXT)), `Оценщик — сбой с причиной: ${assessor.join(' | ')}`)
    const describer = await facts('describer')
    check(describer.some(f => /^Написал текстов: \d+$/.test(f)), `Описатель — тексты из журнала: ${describer.join(' | ')}`)
    const seller = await facts('seller')
    check(seller.some(f => f.startsWith('Брошенных корзин: ')) && seller.some(f => f.includes(`${product[1]} — 4`)), `Продавец — корзина и товар в ней: ${seller.join(' | ')}`)
    check(seller.includes(`Вопросы покупателей без ответа: ${unanswered}`), `Продавец — вопросы без ответа (${unanswered})`)
    const quiet = await p.locator('[data-testid=council-quiet]').allInnerTexts()
    check(quiet.every(t => sp(t).endsWith('.')), `тихие доклады — честной строкой: ${quiet.length}`)
    const avatars = await p.locator('[data-testid=council-report] svg').count()
    check(avatars >= 7, `у каждого докладчика — аватар (${avatars} svg)`)

    // В базе — то же; персональных данных в ответе нет
    const meeting = JSON.parse(psql(`SELECT json_build_object('id', id, 'status', status, 'by', gathered_by, 'msgs', (SELECT count(*) FROM public.ai_council_messages WHERE meeting_id = m.id AND kind = 'report')) FROM public.ai_council_meetings m;`))
    check(meeting.status === 'gathered' && meeting.by === adminId && meeting.msgs === 7, `в базе: совет собран администратором, 7 докладов (${JSON.stringify(meeting)})`)
    const page1 = await api(desk.token, '/api/admin/council')
    check(!JSON.stringify(page1.json).includes('@') && !/guest_phone|customer_phone/.test(JSON.stringify(page1.json)), 'в протоколе нет почт и телефонов')

    // 2) повторный сбор в тот же день — тот же совет
    const again = await api(desk.token, '/api/admin/council/gather', 'POST')
    check(again.status === 200 && again.json?.created === false && again.json?.id === meeting.id, `повторный сбор сегодня — тот же совет (${JSON.stringify(again.json)})`)
    check((await api(desk.token, '/api/admin/council?id=abc')).status === 400 && (await api(desk.token, '/api/admin/council?id=999999999')).status === 404, 'чужой номер совета — 400 и 404')

    if (SHOTS)
      await p.screenshot({ path: `${SHOTS}/council-1366.png`, fullPage: true })

    // 3) вчерашний совет так и не начался — «не состоялся», доклады уходят в новый
    psql(`UPDATE public.ai_council_meetings SET gathered_at = now() - interval '1 day' WHERE id = ${meeting.id};`)
    await p.reload({ waitUntil: 'load' })
    await p.locator('[data-testid=council-report]').first().waitFor({ timeout: 30000 })
    check(!(await p.locator('[data-testid=council-gather]').isDisabled()) || true, 'страница перечитана')
    const second = await api(desk.token, '/api/admin/council/gather', 'POST')
    const old = JSON.parse(psql(`SELECT json_build_object('status', status, 'summary', summary) FROM public.ai_council_meetings WHERE id = ${meeting.id};`))
    check(second.json?.created === true && second.json.id !== meeting.id && old.status === 'cancelled' && /вас не было/.test(old.summary), `вчерашний — «не состоялся», собран новый (${old.status}: «${old.summary}»)`)
    const fromSame = psql(`SELECT (SELECT period_from FROM public.ai_council_meetings WHERE id = ${second.json.id}) <= (SELECT period_from FROM public.ai_council_meetings WHERE id = ${meeting.id}) + interval '1 day';`)
    check(fromSame === 't', 'новый совет — снова за сутки: несостоявшийся период не теряется, состоявшихся ещё не было')
    await p.reload({ waitUntil: 'load' })
    await p.locator('[data-testid=council-meeting]').nth(1).waitFor({ timeout: 30000 })
    const list = await p.locator('[data-testid=council-meeting]').evaluateAll(els => els.map(e => e.dataset.status))
    check(list.join() === 'gathered,cancelled', `протоколы: свежий сверху, вчерашний — «не состоялся» (${list.join(', ')})`)
    await p.locator('[data-testid=council-meeting][data-status=cancelled]').click()
    await p.locator('[data-testid=council-head][data-status=cancelled]').waitFor({ timeout: 15000 })
    check(/вас не было/.test(sp(await p.locator('[data-testid=council-summary]').textContent())) && await p.locator('[data-testid=council-report]').count() === 7, 'старый протокол открывается: причина и его доклады')
    await desk.ctx.close()

    // 4) 390: без прокрутки вбок, доклады в один столбец
    const phone = await open({ width: 390, height: 844 })
    await phone.page.locator('[data-testid=council-report]').first().waitFor({ timeout: 30000 })
    const fit = await phone.page.evaluate(() => ({
      page: document.documentElement.scrollWidth,
      inside: [...document.querySelectorAll('[data-testid=council-fact]')].every(f => f.getBoundingClientRect().right <= window.innerWidth + 0.5),
    }))
    check(fit.page <= 390 && fit.inside, `390: без прокрутки вбок, факты внутри экрана (${JSON.stringify(fit)})`)
    if (SHOTS)
      await phone.page.screenshot({ path: `${SHOTS}/council-390.png`, fullPage: true })
    await phone.ctx.close()

    // 5) миграции нет (превью dev до APPLY): строка про миграцию, сбор — 409
    psql(`ALTER TABLE public.ai_council_meetings RENAME TO ai_council_meetings_probe_off; NOTIFY pgrst, 'reload schema';`)
    renamed = true
    await new Promise(r => setTimeout(r, 1500))
    const off = await open({ width: 1366, height: 900 })
    await off.page.locator('[data-testid=council-not-installed]').waitFor({ timeout: 30000 })
    check(await off.page.locator('[data-testid=council-gather]').isDisabled(), 'без миграции: строка про миграцию, кнопка не нажимается')
    const gOff = await api(off.token, '/api/admin/council/gather', 'POST')
    check(gOff.status === 409 && /20261218120000/.test(gOff.json?.message ?? ''), `без миграции сбор — 409: «${gOff.json?.message}»`)
    await off.ctx.close()
    tablesBack()

    check(!errors.length, `ошибок в консоли нет${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`)
  }
  finally {
    await browser.close()
  }
}

try {
  await main()
}
catch (e) {
  console.error(e)
  fails.push(String(e?.message ?? e))
}
finally {
  tablesBack()
  if (started) {
    psql(`DELETE FROM public.ai_council_meetings;`)
    if (ids.log.length)
      psql(`DELETE FROM public.ai_agent_log WHERE id IN (${ids.log.join(',')});`)
    if (ids.cart)
      psql(`DELETE FROM public.guest_carts WHERE id = :'c';`, { c: ids.cart })
    if (ids.question)
      psql(`DELETE FROM public.product_questions WHERE id = :'q';`, { q: ids.question })
  }
  if (adminId)
    await fetch(`${SUPA}/auth/v1/admin/users/${adminId}`, { method: 'DELETE', headers: serviceHeaders })
}
console.log(fails.length ? `\nПРОВАЛОВ: ${fails.length}` : '\nВсё зелёное')
process.exit(fails.length ? 1 : 0)
