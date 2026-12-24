/**
 * Страж раздела «Как ищут покупатели» на «Прокачать ИИ» (14.12.2026).
 * Владелец: «база знаний нужна, чтобы агенты пополняли свои знания и всё туда
 * накапливалось и хранилось». Что накоплено (ai_buyer_words) — по видам
 * товара, по источникам, с числами и датами; на телефоне — без прокрутки вбок;
 * без миграции — понятная строка, страница живая.
 *
 * Пробные — админ и слова двух видов; всё убирается в finally. Модель и
 * DataForSEO не нужны: роботы админки заглушены, страж только читает.
 *
 *   SHOTS=<папка> node check-admin-buyer-words.mjs --base=http://localhost:3142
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
const DOG = 'робот собака проба слов'
const DOUGH = 'тесто для лепки проба слов'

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
const sleep = ms => new Promise(r => setTimeout(r, ms))
const sp = t => (t ?? '').replace(/\s+/g, ' ').trim()
const serviceHeaders = { 'apikey': SERVICE, 'Authorization': `Bearer ${SERVICE}`, 'Content-Type': 'application/json' }
const email = `probe-words-admin-${STAMP}@example.com`
let adminId = null
let renamed = false
let started = false
const errors = []

function tableBack() {
  if (renamed) {
    psql(`ALTER TABLE public.ai_buyer_words_probe_off RENAME TO ai_buyer_words; NOTIFY pgrst, 'reload schema';`)
    renamed = false
  }
}

async function main() {
  if (psql(`SELECT to_regclass('public.ai_buyer_words') IS NOT NULL;`) !== 't')
    throw new Error('На локальной базе нет ai_buyer_words — примените миграцию 20261214120000')
  if (psql(`SELECT count(*) FROM public.ai_buyer_words;`) !== '0')
    throw new Error('В ai_buyer_words уже есть слова — страж их не трогает')
  started = true
  psql(`INSERT INTO public.ai_buyer_words (kind, phrase, source, volume, domain, last_seen) VALUES
    (:'d', 'робот собака на пульте', 'volume', 720, NULL, now()),
    (:'d', 'собака на пульте управления', 'volume', 90, NULL, now() - interval '3 days'),
    (:'d', 'робот собака купить', 'search_console', 41, NULL, now()),
    (:'d', 'собаки на пульте управления - детский мир', 'serp_title', NULL, 'detmir.kz', '2026-12-10T10:00:00Z'),
    (:'d', 'робот собака интерактивная', 'serp_related', NULL, NULL, now()),
    (:'d', 'сколько стоит робот собака?', 'serp_question', NULL, NULL, now()),
    (:'d', 'интерактивная собака робот с длинным названием, которое не помещается в строку телефона', 'synonym', NULL, NULL, now()),
    (:'t', 'пластилин для детей', 'volume', 1300, NULL, now() - interval '1 day');`, { d: DOG, t: DOUGH })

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

  const browser = await chromium.launch()
  try {
    const open = async (viewport) => {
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
      await page.goto(`${BASE}/admin/ai-knowledge`, { waitUntil: 'load', timeout: 120000 })
      await page.locator('[data-testid=ak-buyer-words] [data-testid=ak-buyer-kind], [data-testid=ak-buyer-words-not-installed]').first().waitFor({ timeout: 30000 })
      return { ctx, page }
    }

    // 1) 1366: виды товара, свежие сверху; раскрытый — по источникам, с числами и датами
    const desk = await open({ width: 1366, height: 900 })
    const sec = desk.page.locator('[data-testid=ak-buyer-words]')
    const kinds = (await sec.locator('[data-testid=ak-buyer-kind]').allInnerTexts()).map(sp)
    check(kinds.length === 2 && kinds[0] === `${DOG} 7 слов` && kinds[1] === `${DOUGH} 1 слово`, `виды — свежие сверху, со счётом слов: ${kinds.join(' | ')}`)
    await sec.locator('[data-testid=ak-buyer-kind-toggle]').first().click()
    const box = sec.locator('[data-testid=ak-buyer-kind-words]')
    await box.waitFor({ timeout: 10000 })
    const heads = (await box.locator('p.font-medium').allTextContents()).map(sp)
    check(heads.join(' | ') === 'ищут в Google | Google показывал наш сайт | так называют магазины | подсказка Google | вопрос в Google | другое название, ждёт чисел', `источники — по порядку: ${heads.join(' | ')}`)
    const words = (await box.locator('[data-testid=ak-buyer-word]').allInnerTexts()).map(sp)
    check(words[0].startsWith('робот собака на пульте 720 в мес. ·') && words[1].startsWith('собака на пульте управления 90 в мес. ·'), `ищут — от частых к редким, с числом: ${words.slice(0, 2).join(' | ')}`)
    check(words.includes('собаки на пульте управления - детский мир detmir.kz · 10 дек.') && words.some(w => w.startsWith('робот собака купить 41 показ.')), `заголовок магазина — с сайтом и датой; Search Console — показы: ${words.join(' | ')}`)
    if (SHOTS)
      await sec.screenshot({ path: `${SHOTS}/buyer-words-1366.png` })

    // 2) 390: длинная фраза переносится, страница вбок не едет
    const phone = await open({ width: 390, height: 844 })
    const psec = phone.page.locator('[data-testid=ak-buyer-words]')
    await psec.locator('[data-testid=ak-buyer-kind-toggle]').first().click()
    await psec.locator('[data-testid=ak-buyer-kind-words]').waitFor({ timeout: 10000 })
    const fit = await psec.evaluate((el) => {
      const b = el.getBoundingClientRect()
      const rows = [...el.querySelectorAll('[data-testid=ak-buyer-word]')].map(r => r.getBoundingClientRect())
      return { page: document.documentElement.scrollWidth, inside: rows.every(r => r.left >= b.left - 0.5 && r.right <= b.right + 0.5), rows: rows.length }
    })
    check(fit.page <= 390 && fit.inside && fit.rows === 7, `390: без прокрутки вбок, строки внутри: ${JSON.stringify(fit)}`)
    if (SHOTS)
      await psec.screenshot({ path: `${SHOTS}/buyer-words-390.png` })
    await phone.ctx.close()

    // 3) миграции нет (превью dev до APPLY): строка вместо списка, остальная страница на месте
    psql(`ALTER TABLE public.ai_buyer_words RENAME TO ai_buyer_words_probe_off; NOTIFY pgrst, 'reload schema';`)
    renamed = true
    await sleep(1500)
    await desk.page.reload({ waitUntil: 'load' })
    await desk.page.locator('[data-testid=ak-buyer-words-not-installed], [data-testid=ak-buyer-kind]').first().waitFor({ timeout: 30000 })
    check(sp(await desk.page.locator('[data-testid=ak-buyer-words-not-installed]').textContent()) === 'Хранилище ещё не создано в базе — нужна миграция «База знаний „Как ищут покупатели“».' && await desk.page.locator('[data-testid=ak-rules]').count() === 1, 'без миграции — понятная строка, правила на месте')
    tableBack()
    await desk.ctx.close()
  }
  finally {
    await browser.close()
  }
  check(!errors.length, `ошибок в консоли нет: ${errors.slice(0, 3).join(' | ')}`)
}

try {
  await main()
}
catch (e) {
  console.error(e)
  fails.push(`упал: ${e.message}`)
}
finally {
  try {
    tableBack()
    if (started)
      psql(`DELETE FROM public.ai_buyer_words WHERE kind = ANY(:'k'::text[]);`, { k: `{"${DOG}","${DOUGH}"}` })
  }
  catch (e) {
    console.error('уборка:', e.message)
  }
  if (adminId)
    await fetch(`${SUPA}/auth/v1/admin/users/${adminId}`, { method: 'DELETE', headers: serviceHeaders }).catch(() => {})
}
console.log(fails.length ? `\nПРОВАЛОВ: ${fails.length}` : '\nВсё зелёное')
process.exit(fails.length ? 1 : 0)
