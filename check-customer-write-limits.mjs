/**
 * Страж прав покупателя (28.12.2026): что в базе меняет он сам, а что — только
 * магазин. Правила доступа сведены миграцией `20261228130000_customer_write_limits`.
 *
 * Здесь — что сайт и админка после неё работают как раньше: настройки профиля,
 * отзыв с фото, вопрос, публикация, ответ, сводка продаж; кнопка «Написать
 * отзыв» на странице товара — тому, кто купил и ещё не писал. И что прямой запрос
 * из браузера лишнего не меняет. Полный перечень правил, включая заказы, —
 * supabase/tests/test_customer_write_limits.sql: заказ здесь не оформляется,
 * триггеры заказов на локальной базе стучатся в боевые функции.
 *
 *   SHOTS=<папка> node check-customer-write-limits.mjs --base=http://localhost:3142
 */
import { execFileSync } from 'node:child_process'
import process from 'node:process'
import { chromium } from 'playwright'

const BASE = process.argv.find(a => a.startsWith('--base='))?.slice(7) || 'http://localhost:3142'
const SUPA = 'http://127.0.0.1:54321'
const DB_CONTAINER = 'supabase_db_gvsdevsvzgcivpphcuai'
// Стандартный демо-ключ локального Supabase — публичный
const SERVICE = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU'
const PASSWORD = 'ProbaPassword123!'
const SHOTS = process.env.SHOTS
const STAMP = Date.now()
const REVIEW = `Отзыв стража ${STAMP}`
const SECOND = `Второй отзыв стража ${STAMP}`
const QUESTION = `Вопрос стража ${STAMP}?`

if (!/localhost|127\.0\.0\.1/.test(BASE))
  throw new Error('Только локальный стенд: страж заводит пользователей, заказ и отзыв')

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
    throw new Error(`пользователь: ${user.msg ?? res.status}`)
  return user.id
}
async function until(read, ok, ms = 15000) {
  const end = Date.now() + ms
  let v = await read()
  while (!ok(v) && Date.now() < end) {
    await new Promise(r => setTimeout(r, 250))
    v = await read()
  }
  return v
}

const emails = { admin: `probe-limits-admin-${STAMP}@example.com`, buyer: `probe-limits-buyer-${STAMP}@example.com` }
const ids = {}
const errors = []
const ready = psql(`SELECT to_regprocedure('public.protect_profile_shop_fields()') IS NOT NULL;`) === 't'
const balance = () => Number(psql(`SELECT active_bonus_balance FROM public.profiles WHERE id = :'b';`, { b: ids.buyer }))
const files = () => Number(psql(`SELECT count(*) FROM storage.objects WHERE bucket_id = 'review-images' AND name LIKE 'reviews/' || :'r' || '/%';`, { r: ids.review }))

async function cleanup() {
  const steps = [
    ids.product && [`DELETE FROM public.product_questions WHERE product_id = :'p'; DELETE FROM public.product_reviews WHERE product_id = :'p';`, { p: ids.product }],
    ids.order && [`BEGIN; ALTER TABLE public.orders DISABLE TRIGGER USER; DELETE FROM public.orders WHERE id = :'o'; ALTER TABLE public.orders ENABLE TRIGGER USER; COMMIT;`, { o: ids.order }],
    ids.category && [`DELETE FROM public.products WHERE category_id = :'c'; DELETE FROM public.categories WHERE id = :'c';`, { c: ids.category }],
    [`BEGIN; SELECT set_config('storage.allow_delete_query', 'true', true); DELETE FROM storage.objects WHERE name LIKE 'probe-limits-' || :'s' || '%'; COMMIT;`, { s: STAMP }],
  ]
  for (const step of steps.filter(Boolean)) {
    try {
      psql(...step)
    }
    catch (e) {
      fails.push(`уборка: ${e.message.slice(0, 300)}`)
    }
  }
  for (const id of [ids.admin, ids.buyer].filter(Boolean))
    await fetch(`${SUPA}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: serviceHeaders }).catch(() => {})
}

async function main() {
  console.log(`стенд ${BASE}, миграция ${ready ? 'применена' : 'НЕ применена'}`)
  ids.admin = await createUser(emails.admin)
  ids.buyer = await createUser(emails.buyer)
  check(psql(`SELECT role || ' ' || active_bonus_balance FROM public.profiles WHERE id = :'b';`, { b: ids.buyer }) === 'user 0', 'регистрация завела профиль покупателя')
  psql(`
SELECT tgname AS t FROM pg_trigger
WHERE tgrelid = 'public.profiles'::regclass AND tgfoid = 'public.protect_profile_role_update()'::regprocedure \\gset
BEGIN;
ALTER TABLE public.profiles DISABLE TRIGGER :"t";
UPDATE public.profiles SET role = 'admin' WHERE id = :'admin';
ALTER TABLE public.profiles ENABLE TRIGGER :"t";
COMMIT;
UPDATE public.profiles SET active_bonus_balance = 700 WHERE id = :'buyer';
`, { admin: ids.admin, buyer: ids.buyer })
  ids.category = psql(`INSERT INTO public.categories (name, slug, href) VALUES ('Пробные права', :'s', :'h') RETURNING id;`, { s: `probe-limits-${STAMP}`, h: `/catalog/probe-limits-${STAMP}` }).split('\n')[0]
  ids.product = psql(`INSERT INTO public.products (name, slug, price, category_id, is_active, stock_quantity, sku) VALUES ('Правилкин мишка', :'s', 3990, :'c', true, 5, :'s') RETURNING id;`, { s: `probe-limits-${STAMP}`, c: ids.category }).split('\n')[0]
  const extra = (name, slug) => psql(`INSERT INTO public.products (name, slug, price, category_id, is_active, stock_quantity, sku) VALUES (:'n', :'s', 2990, :'c', true, 5, :'s') RETURNING id;`, { n: name, s: slug, c: ids.category }).split('\n')[0]
  ids.second = extra('Правилкин заяц', `probe-limits-second-${STAMP}`)
  extra('Правилкин лис', `probe-limits-stranger-${STAMP}`)
  ids.order = psql(`
BEGIN;
ALTER TABLE public.orders DISABLE TRIGGER USER;
INSERT INTO public.orders (user_id, status, total_amount, final_amount, delivery_method, order_number)
VALUES (:'b', 'delivered', 3990, 3990, 'pickup', :'n') RETURNING id \\gset
INSERT INTO public.order_items (order_id, product_id, quantity, price_at_purchase) VALUES (:'id', :'p', 1, 3990), (:'id', :'p2', 1, 2990);
ALTER TABLE public.orders ENABLE TRIGGER USER;
COMMIT;
SELECT :'id';`, { b: ids.buyer, p: ids.product, p2: ids.second, n: String(STAMP) }).split('\n').pop()
  psql(`INSERT INTO storage.objects (bucket_id, name) VALUES ('supplier-photos', :'f');`, { f: `probe-limits-${STAMP}/1.webp` })

  const browser = await chromium.launch()
  try {
    const open = async (width, height) => {
      const ctx = await browser.newContext({ viewport: { width, height } })
      await ctx.addInitScript(() => localStorage.setItem('tg_modal_dismissed_at', String(Date.now())))
      const page = await ctx.newPage()
      page.setDefaultTimeout(12000)
      page.on('pageerror', e => errors.push(`${width}: ${e.message}`))
      // «Failed to fetch» и анимация шапки — запросы, прерванные переходом на следующую страницу
      page.on('console', m => (m.type() === 'error' || /hydration/i.test(m.text())) && !m.text().startsWith('Failed to load resource') && !/\[nuxt-gtag\]|Failed to fetch|Failed to load animation data/.test(m.text()) && errors.push(`${width}: ${m.text()}`))
      return { ctx, page }
    }
    const goto = async (page, path) => {
      await page.goto(`${BASE}${path}`, { waitUntil: 'load', timeout: 60000 })
      await page.waitForFunction(() => document.querySelector('#__nuxt')?.__vue_app__, null, { timeout: 30000 })
    }
    const login = (page, email) => page.evaluate(async ({ email, password }) => {
      const nuxt = document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$nuxt
      return (await nuxt.$supabase.client.auth.signInWithPassword({ email, password })).error?.message ?? null
    }, { email, password: PASSWORD })
    const toast = (page, re) => page.locator('[data-sonner-toast] [data-title]').filter({ hasText: re }).first().waitFor({ timeout: 20000 }).then(() => true, () => false)
    // Прямые запросы тем же клиентом, что и у сайта. Ответ — код ошибки либо «прошло».
    const direct = (page, what, args) => page.evaluate(async ({ what, args }) => {
      const db = document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$nuxt.$supabase.client
      const calls = {
        balance: () => db.from('profiles').update({ active_bonus_balance: 5000 }).eq('id', args.buyer),
        order: () => db.from('orders').insert({ user_id: args.buyer, status: 'new', total_amount: 1, final_amount: 1, delivery_method: 'pickup' }),
        publish: () => db.from('product_reviews').update({ is_published: true }).eq('id', args.review),
        answer: () => db.from('product_questions').insert({ product_id: args.product, user_id: args.buyer, question_text: 'Вопрос?', answer_text: 'Ответ' }),
        photo: () => db.from('product_images').insert({ product_id: args.product, image_url: 'x.webp' }),
        stats: () => db.rpc('get_dashboard_stats'),
      }
      if (what === 'closed')
        return ((await db.storage.from('supplier-photos').list('', { limit: 5 })).data ?? []).length
      const { error } = await calls[what]()
      return error ? error.code : 'прошло'
    }, { what, args })

    console.log('\n== покупатель на сайте')
    const { page } = await open(1366, 900)
    await goto(page, '/')
    if (await login(page, emails.buyer))
      throw new Error('вход покупателя')
    // Профиль, догрузившись, заполняет форму заново — печатать до этого нельзя
    const loaded = page.waitForResponse(r => r.url().includes('/rest/v1/profiles') && r.request().method() === 'GET')
    await goto(page, '/profile/settings')
    await loaded
    await until(() => page.locator('#first_name').inputValue(), v => v.length > 0)
    await page.waitForTimeout(300)
    await page.locator('#first_name').fill('Правилкина')
    await page.locator('#last_name').fill('Проверочная')
    await page.getByRole('button', { name: 'Сохранить изменения' }).click()
    const saved = await until(() => psql(`SELECT first_name || ' ' || last_name FROM public.profiles WHERE id = :'b';`, { b: ids.buyer }), v => v === 'Правилкина Проверочная')
    check(saved === 'Правилкина Проверочная', `настройки: имя и фамилия сохранились (${saved})`)

    await goto(page, `/profile/order/${ids.order}`)
    // В заказе два товара, и порядок строк база не обещает — отзыв нужен на первый
    await page.locator('div.flex-1', { has: page.locator('h3', { hasText: 'Правилкин мишка' }) }).last().getByRole('button', { name: 'Оставить отзыв' }).click()
    const dialog = page.getByRole('dialog').filter({ hasText: 'Оставить отзыв' })
    await dialog.waitFor({ timeout: 15000 })
    await dialog.locator('button:has(svg), button:has(.iconify)').nth(4).click()
    await dialog.locator('textarea').fill(REVIEW)
    const png = await page.evaluate(() => {
      const c = Object.assign(document.createElement('canvas'), { width: 600, height: 600 })
      const g = c.getContext('2d')
      g.fillStyle = '#f59e0b'
      g.fillRect(0, 0, 600, 600)
      return c.toDataURL('image/png').split(',')[1]
    })
    await dialog.locator('input[type=file]').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
    await dialog.getByText('Фото (1 / 5)').waitFor({ timeout: 30000 })
    if (SHOTS)
      await page.screenshot({ path: `${SHOTS}/limits-review.png` })
    await dialog.getByRole('button', { name: 'Отправить отзыв' }).click()
    check(await toast(page, /^Ваш отзыв отправлен на модерацию!$/), 'отзыв с фото отправлен')
    const review = psql(`SELECT r.id, r.is_published, r.rating, (SELECT count(*) FROM public.review_images i WHERE i.review_id = r.id) FROM public.product_reviews r WHERE r.user_id = :'b';`, { b: ids.buyer }).split('|')
    ids.review = review[0]
    check(review[1] === 'f' && review[2] === '5' && review[3] === '1' && files() === 1, `в базе: не опубликован, оценка ${review[2]}, фото ${review[3]}, файл в хранилище ${files()}`)

    // Кнопка на странице товара: ответ базы дождаться, иначе «кнопки нет» — не ответ
    const offered = async (slug) => {
      const asked = page.waitForResponse(r => new URL(r.url()).pathname === '/rest/v1/order_items' && r.request().method() === 'HEAD', { timeout: 15000 }).catch(() => null)
      await goto(page, `/catalog/products/${slug}`)
      const status = (await asked)?.status() ?? 'запроса не было'
      await page.locator('#reviews').scrollIntoViewIfNeeded()
      await page.waitForTimeout(500)
      return `${status} ${await page.getByRole('button', { name: 'Написать отзыв' }).isVisible() ? 'кнопка' : 'без кнопки'}`
    }
    const stranger = await offered(`probe-limits-stranger-${STAMP}`)
    check(/^20\d без кнопки$/.test(stranger), `товар, который не покупали: ${stranger}`)
    const bought = await offered(`probe-limits-second-${STAMP}`)
    check(/^20\d кнопка$/.test(bought), `купленный и полученный: ${bought}`)
    if (SHOTS)
      await page.screenshot({ path: `${SHOTS}/limits-review-button.png` })
    await page.getByRole('button', { name: 'Написать отзыв' }).click()
    const form = page.locator('#reviews')
    await form.locator('.cursor-pointer button').nth(3).click()
    await form.locator('textarea').fill(SECOND)
    await form.getByRole('button', { name: 'Отправить отзыв' }).click()
    check(await toast(page, /^Ваш отзыв отправлен на модерацию!$/), 'отзыв со страницы товара отправлен')
    check(await page.getByRole('button', { name: 'Написать отзыв' }).waitFor({ state: 'detached', timeout: 10000 }).then(() => true, () => false), 'после него кнопки нет')
    const second = psql(`SELECT is_published, rating, text FROM public.product_reviews WHERE user_id = :'b' AND product_id = :'p';`, { b: ids.buyer, p: ids.second })
    check(second === `f|4|${SECOND}`, `в базе: ждёт проверки, оценка и текст на месте (${second.split('|').slice(0, 2).join(', ')})`)
    const written = await offered(`probe-limits-${STAMP}`)
    check(/^20\d без кнопки$/.test(written), `отзыв уже написан из заказа: ${written}`)

    const ask = page.locator('.pq-ask-btn')
    await ask.scrollIntoViewIfNeeded()
    await ask.click()
    await page.getByPlaceholder('Введите ваш вопрос...').first().fill(QUESTION)
    await page.getByRole('dialog').getByRole('button', { name: /Отправить|Задать/ }).click()
    check(await toast(page, /^Ваш вопрос отправлен!$/), 'вопрос о товаре отправлен')

    if (ready) {
      console.log('\n== прямые запросы из браузера')
      for (const [what, name] of [['balance', 'баланс бонусов'], ['order', 'заказ в таблицу'], ['publish', 'публикация отзыва'], ['answer', 'ответ за магазин'], ['photo', 'фото товара'], ['stats', 'сводка продаж']])
        check(await direct(page, what, ids) === '42501', `покупателю закрыто: ${name}`)
      check(balance() === 700, `бонусов по-прежнему 700 (${balance()})`)
      const guest = await open(390, 844)
      await goto(guest.page, '/')
      check(await direct(guest.page, 'closed', ids) === 0 && await direct(page, 'closed', ids) === 0, 'фото поставщиков не видны ни гостю, ни покупателю')
      check(await direct(guest.page, 'stats', ids) === '42501', 'сводка продаж гостю закрыта')
      await guest.ctx.close()
    }

    console.log('\n== админ')
    const admin = await open(1366, 900)
    await goto(admin.page, '/')
    if (await login(admin.page, emails.admin))
      throw new Error('вход админа')
    await goto(admin.page, '/admin')
    const failedStats = await admin.page.locator('[data-sonner-toast]').filter({ hasText: 'Ошибка загрузки статистики' }).waitFor({ timeout: 6000 }).then(() => true, () => false)
    check(!failedStats && await direct(admin.page, 'stats', ids) === 'прошло', 'главная админки: сводка продаж открылась')
    await goto(admin.page, '/admin/reviews')
    const card = admin.page.locator('div').filter({ hasText: REVIEW }).filter({ has: admin.page.getByRole('button', { name: /Одобрить|Скрыть/ }) }).last()
    await card.getByRole('button', { name: 'Одобрить' }).click()
    check(await toast(admin.page, /^Отзыв опубликован$/), 'отзыв опубликован')
    check(await until(balance, v => v === 1200) === 1200, `покупателю пришло 500 бонусов за отзыв (${balance()})`)
    await goto(admin.page, '/admin/questions')
    const q = admin.page.locator('div').filter({ hasText: QUESTION }).filter({ has: admin.page.getByPlaceholder('Написать ответ...') }).last()
    await q.getByPlaceholder('Написать ответ...').fill('Ответ магазина')
    await q.getByRole('button', { name: 'Ответить' }).click()
    const answer = await until(() => psql(`SELECT answer_text FROM public.product_questions WHERE product_id = :'p' AND question_text = :'q';`, { p: ids.product, q: QUESTION }), v => v === 'Ответ магазина')
    check(answer === 'Ответ магазина', 'ответ на вопрос сохранился')
    check(await direct(admin.page, 'photo', ids) === 'прошло', 'фото товара админ добавляет')
    await goto(admin.page, '/admin/reviews')
    await admin.page.getByRole('button', { name: 'Все', exact: true }).click()
    const shown = admin.page.locator('div').filter({ hasText: REVIEW }).filter({ has: admin.page.getByRole('button', { name: /Скрыть/ }) }).last()
    await shown.getByRole('button').last().click()
    check(await toast(admin.page, /^Отзыв удалён$/), 'отзыв удалён')
    check(await until(files, v => v === 0) === 0, 'вместе с файлом фото')
    await admin.ctx.close()
  }
  finally {
    await browser.close()
  }
  check(!errors.length, `ошибок в консоли нет${errors.length ? `: ${errors.slice(0, 3).join(' | ').slice(0, 500)}` : ''}`)
}

try {
  await main()
}
catch (e) {
  fails.push(e.message)
  console.error(e)
}
finally {
  await cleanup()
}
console.log(fails.length ? `\nПРОВАЛОВ: ${fails.length}` : '\nвсё зелёное')
process.exit(fails.length ? 1 : 0)
