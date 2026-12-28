/**
 * Страж подбора игрушек по возрасту — `/podbor` (28.12.2026).
 *
 * Гость: сервер отдаёт только вопрос, выбор показывает подходящее по возрасту и
 * полу, запоминается в браузере и пересылается ссылкой, вход возвращает сюда же.
 * Вошедший без детей: день рождения записывается прямо здесь, сбой записи окно не
 * закрывает. С детьми: сразу подбор для ребёнка, близкий праздник — первым,
 * купленное не предлагается. «Мои дети»: то же окно, одно уведомление на действие.
 *
 * Покупка заводится строкой в базе с выключенными триггерами: на локальной базе
 * триггеры заказов стучатся в боевые функции.
 *
 *   SHOTS=<папка> node check-podbor.mjs --base=http://localhost:3142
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
const PHONE = { width: 390, height: 844 }
const DESKTOP = { width: 1366, height: 768 }

if (!/localhost|127\.0\.0\.1/.test(BASE))
  throw new Error('Только локальный стенд: страж заводит пользователей, детей и заказ')

const fails = []
const errors = []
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
const emails = { parent: `probe-podbor-parent-${STAMP}@example.com`, single: `probe-podbor-single-${STAMP}@example.com`, editor: `probe-podbor-editor-${STAMP}@example.com` }
const ids = {}
async function createUser(who) {
  const res = await fetch(`${SUPA}/auth/v1/admin/users`, { method: 'POST', headers: serviceHeaders, body: JSON.stringify({ email: emails[who], password: PASSWORD, email_confirm: true }) })
  const user = await res.json()
  if (!res.ok)
    throw new Error(`пользователь: ${user.msg ?? res.status}`)
  ids[who] = user.id
}
/** Сколько игрушек подходит — то же правило, что у страницы. */
const fits = (months, gender = null, user = null) => Number(psql(`SELECT count(*) FROM public.pick_toys(NULLIF(:'u', '')::uuid, 1000, :'m', NULLIF(:'g', ''));`, { u: user ?? '', m: months, g: gender ?? '' }))
const kids = who => psql(`SELECT name, gender, birth_date FROM public.children WHERE user_id = :'u' ORDER BY created_at;`, { u: ids[who] })
/** Дата рождения: `years` лет назад и ещё `days` дней (минус — праздник впереди). */
function born(years, days) {
  const date = new Date()
  date.setFullYear(date.getFullYear() - years)
  date.setDate(date.getDate() - days)
  return date.toLocaleDateString('sv-SE')
}
async function until(read, ok, ms = 10000) {
  const end = Date.now() + ms
  let v = await read()
  while (!ok(v) && Date.now() < end) {
    await new Promise(r => setTimeout(r, 150))
    v = await read()
  }
  return v
}

let browser
async function open(viewport, name) {
  const ctx = await browser.newContext({ viewport, isMobile: viewport.width < 700, hasTouch: viewport.width < 700, deviceScaleFactor: viewport.width < 700 ? 2 : 1 })
  await ctx.addInitScript(() => localStorage.setItem('tg_modal_dismissed_at', String(Date.now())))
  const page = await ctx.newPage()
  page.setDefaultTimeout(12000)
  page.on('pageerror', e => errors.push(`${name}: ${e.message}`))
  // «Failed to fetch» и анимация шапки — запросы, прерванные переходом на следующую страницу
  page.on('console', m => (m.type() === 'error' || /hydration/i.test(m.text())) && !m.text().startsWith('Failed to load resource') && !/\[nuxt-gtag\]|Failed to fetch|Failed to load animation data/.test(m.text()) && errors.push(`${name}: ${m.text()}`))
  return { ctx, page }
}
async function goto(page, path) {
  await page.goto(`${BASE}${path}`, { waitUntil: 'load', timeout: 60000 })
  await page.waitForFunction(() => document.querySelector('#__nuxt')?.__vue_app__, null, { timeout: 30000 })
}
async function login(page, who) {
  await goto(page, '/terms')
  const error = await page.evaluate(async ({ email, password }) => {
    const nuxt = document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$nuxt
    return (await nuxt.$supabase.client.auth.signInWithPassword({ email, password })).error?.message ?? null
  }, { email: emails[who], password: PASSWORD })
  if (error)
    throw new Error(`вход ${who}: ${error}`)
}
const main = page => page.locator('main')
const h1 = page => main(page).locator('h1').first().innerText().then(t => t.replace(/\s+/g, ' ').trim())
const age = (page, label) => main(page).getByRole('button', { name: label, exact: true })
const section = (page, title) => main(page).locator('section').filter({ has: page.locator('h2', { hasText: title }) })
const cards = where => where.locator('.pc-card a:first-of-type').evaluateAll(links => [...new Set(links.map(a => a.getAttribute('href').split('/').pop()))])
/** Плитки приехали и не «прежние»: прозрачность снята. */
const settled = page => page.waitForFunction(() => document.querySelector('main .pc-card') && !document.querySelector('main .opacity-50'), null, { timeout: 15000 })
/** Какие из показанных игрушек не подходят: младше возраста, другой пол, нет в наличии. */
const wrong = (slugs, months, gender) => psql(`SELECT count(*) FROM public.products WHERE slug = ANY(string_to_array(:'s', ',')) AND (COALESCE(min_age_months, 0) > :'m' OR stock_quantity <= 0 OR NOT is_active OR (NULLIF(:'g', '') IS NOT NULL AND gender NOT IN ('unisex', :'g')));`, { s: slugs.join(','), m: months, g: gender ?? '' })
const wide = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const shot = (page, name, fullPage = false) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage })
const toasts = page => page.locator('[data-sonner-toast] [data-title]').allInnerTexts().then(list => list.filter(t => /ребен|данные/i.test(t)))

async function guest() {
  const res = await fetch(`${BASE}/podbor?age=4`)
  const html = (await res.text()).replace(/<script[\s\S]*?<\/script>/g, '')
  check(res.status === 200 && html.includes('Сколько лет ребёнку?') && !html.includes('pc-card'), 'сервер отдаёт вопрос без товаров')
  check(/noindex/.test(res.headers.get('x-robots-tag') ?? '') && /<meta name="robots" content="noindex, follow"/.test(html), 'страница закрыта от индексации')
  const map = await fetch(`${BASE}/sitemap.xml`).then(r => r.text())
  check(map.includes('<loc>') && !map.includes('/podbor<'), 'и в карте сайта её нет')

  const { ctx, page } = await open(PHONE, 'гость')
  await goto(page, '/')
  await page.locator('.home-chips').getByRole('link', { name: 'По возрасту' }).click()
  await until(() => h1(page).catch(() => ''), t => t.startsWith('Подберём'))
  await settled(page)
  check(new URL(page.url()).pathname === '/podbor' && await h1(page) === 'Подберём игрушку по возрасту', 'чип «По возрасту» на главной открывает подбор')
  check(await section(page, 'Популярное').count() === 1 && await main(page).getByText('Запомнить возраст?').count() === 0, 'до выбора — популярное, запомнить не просим')
  const small = await main(page).locator('fieldset button').evaluateAll(list => list.filter(b => b.offsetHeight < 44 || b.offsetWidth < 44).length)
  check(small === 0 && await wide(page) <= 0, `кнопки не мельче 44 px, страница не шире экрана (мелких ${small})`)
  await shot(page, 'guest-question')

  await age(page, '4 года').click()
  await until(() => h1(page), t => t.includes('4 лет'))
  await settled(page)
  check(await h1(page) === 'Игрушки для ребёнка 4 лет', `заголовок: ${await h1(page)}`)
  const now = section(page, 'Подходит сейчас')
  const shown = await cards(now)
  check(shown.length === Math.min(20, fits(48)) && wrong(shown, 48) === '0', `4 года: ${shown.length} плиток, все по возрасту`)
  check((await now.innerText()).includes(`${fits(48)} `), `число игрушек — ${fits(48)}`)
  await shot(page, 'guest-4', true)

  await age(page, 'Девочке').click()
  await until(() => h1(page), t => t.includes('девочки'))
  await settled(page)
  const girls = await cards(now)
  check(await h1(page) === 'Игрушки для девочки 4 лет' && wrong(girls, 48, 'female') === '0', 'девочке — без игрушек для мальчиков')
  check(new URL(page.url()).search === '?age=4&gender=female', 'выбор в адресе — ссылку можно переслать')

  if (fits(48, 'female') > 20) {
    await now.getByRole('button', { name: 'Показать ещё' }).click()
    const more = await until(() => cards(now), list => list.length > 20)
    check(more.length === Math.min(40, fits(48, 'female')) && girls.every((slug, i) => more[i] === slug), `«Показать ещё»: ${more.length} без повторов, порядок прежний`)
  }

  const ask = main(page).locator('aside')
  const order = await ask.evaluate(el => [...el.parentElement.children].indexOf(el))
  check(order === 4 && /Войдите/.test(await ask.innerText()), 'просьба войти — после четвёртой игрушки')
  let auth
  await ctx.route('**/auth/v1/authorize**', (route) => {
    auth = new URL(route.request().url())
    return route.fulfill({ status: 204 })
  })
  await ask.getByRole('button', { name: 'Войти через Google' }).click()
  await until(() => auth, Boolean)
  check(auth?.searchParams.get('redirect_to') === `${BASE}/podbor`, `после входа вернёт на подбор: ${auth?.searchParams.get('redirect_to')}`)

  const grow = section(page, 'На вырост')
  if (await grow.count()) {
    const later = await cards(grow)
    check((await grow.locator('h2').innerText()) === 'На вырост: с 5 лет' && later.every(s => !girls.includes(s)) && wrong(later, 60, 'female') === '0' && wrong(later, 59, 'female') === String(later.length), `на вырост: ${later.length}, только «от 5»`)
    await grow.getByRole('button', { name: 'Всё для 5 лет' }).click()
    await until(() => h1(page), t => t.includes('5 лет'))
    await settled(page)
    check(await h1(page) === 'Игрушки для девочки 5 лет' && await until(() => page.evaluate(() => scrollY), y => y === 0) === 0, '«Всё для 5 лет» переключает возраст и поднимает наверх')
  }
  else {
    await age(page, '5 лет').click()
    await until(() => h1(page), t => t.includes('5 лет'))
  }

  await page.locator('main .pc-card a').first().click()
  await page.waitForURL('**/catalog/products/**')
  await page.goBack()
  await page.waitForURL('**/podbor?**')
  await until(() => h1(page).catch(() => ''), t => t.includes('5 лет'))
  check(await h1(page) === 'Игрушки для девочки 5 лет', 'из товара назад — тот же возраст')
  await page.goBack()
  await until(() => new URL(page.url()).pathname, p => p === '/')
  check(new URL(page.url()).pathname === '/', '«назад» уводит со страницы, а не листает возрасты')

  await goto(page, '/podbor')
  await settled(page)
  check(await h1(page) === 'Игрушки для девочки 5 лет', 'новый заход — возраст помнит браузер')
  await goto(page, '/podbor?age=0')
  await settled(page)
  check(await h1(page) === 'Игрушки для ребёнка до года' && wrong(await cards(section(page, 'Подходит сейчас')), 6) === '0', 'присланная ссылка важнее своего выбора')
  await shot(page, 'guest-0', true)
  await page.setViewportSize({ width: 360, height: 740 })
  check(await wide(page) <= 0, 'на 360 px страница не шире экрана')
  await ctx.close()
}

async function single() {
  const { ctx, page } = await open(PHONE, 'без детей')
  await login(page, 'single')
  await goto(page, '/podbor?age=3&gender=male')
  await settled(page)
  const ask = main(page).locator('aside')
  check(/Запишите день рождения/.test(await ask.innerText()), 'вошедшему без детей — «Добавить ребёнка»')
  await ask.getByRole('button', { name: 'Добавить ребёнка' }).click()
  const form = page.getByRole('dialog')
  await form.waitFor()
  check(await form.getByRole('button', { name: 'Мальчик' }).getAttribute('aria-pressed') === 'true', 'пол в окне уже выбран')
  check((await form.innerText()).includes('подарим 1000 бонусов'), 'в окне сказано про подарок')
  await page.waitForTimeout(300)
  await shot(page, 'single-form')
  await form.getByLabel('Имя').fill('Арман')
  await form.getByLabel('Дата рождения').fill(born(3, 100))

  await ctx.route('**/rest/v1/children**', route => route.request().method() === 'POST' ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"проба"}' }) : route.fallback())
  await form.getByRole('button', { name: 'Сохранить' }).click()
  await until(() => toasts(page), list => list.length > 0)
  check(String(await toasts(page)) === 'Не удалось добавить ребенка' && await form.isVisible() && kids('single') === '', 'не сохранилось — окно открыто, сказано об ошибке')
  await ctx.unroute('**/rest/v1/children**')

  await form.getByRole('button', { name: 'Сохранить' }).click()
  await until(() => h1(page), t => t.includes('Арман'))
  await settled(page)
  check(await h1(page) === 'Арман 3 года' && kids('single') === `Арман|male|${born(3, 100)}`, `записан и сразу показан: ${await h1(page)}`)
  check(new URL(page.url()).search === '' && await ask.count() === 0, 'просьба исчезла, возраст из адреса убран')
  await ctx.close()
}

async function parent() {
  const { ctx, page } = await open(DESKTOP, 'с детьми')
  await login(page, 'parent')
  await goto(page, '/podbor')
  await until(() => h1(page), t => t.includes('Тимур'))
  await settled(page)
  check(await h1(page) === 'Тимур 6 лет', `первым — у кого скоро праздник: ${await h1(page)}`)
  const text = await main(page).innerText()
  check(text.includes('День рождения через 12 дней, за неделю до него подарим 1000 бонусов.'), 'сказано, сколько дней осталось и про подарок')
  const titles = await main(page).locator('section h2').evaluateAll(list => list.map(h => [h.textContent.trim(), h.getBoundingClientRect().top]))
  check(String(titles.map(([title]) => title)) === 'Ко дню рождения: исполнится 7 лет,Подходит сейчас' && titles[0][1] < titles[1][1], `порядок разделов и на экране, и для Tab: ${titles.map(([title]) => title).join(' → ')}`)
  const ideas = await cards(section(page, 'Ко дню рождения'))
  const rest = await cards(section(page, 'Подходит сейчас'))
  check(ideas.length === 4 && wrong(ideas, 84, 'male') === '0' && rest.every(s => !ideas.includes(s)) && wrong(rest, 83, 'male') === '0', 'идеи — для нового возраста, без повторов ниже')
  await shot(page, 'parent-birthday', true)

  await main(page).getByRole('button', { name: 'Алия' }).click()
  await until(() => h1(page), t => t.includes('Алия'))
  await settled(page)
  const now = section(page, 'Подходит сейчас')
  const months = 4 * 12 + 6
  const total = fits(months, 'female', ids.parent)
  check(await h1(page) === 'Алия 4 года' && (await now.innerText()).includes(`${total} `), `вторая — своя подборка, ${total}`)
  check(total === fits(months, 'female') - 1 && !(await cards(now)).includes(ids.boughtSlug), 'уже купленное не предлагается')
  check(await main(page).locator('aside').count() === 0, 'дети записаны — запомнить не просим')

  await main(page).getByRole('button', { name: 'Другой возраст' }).click()
  await until(() => h1(page), t => t.startsWith('Подберём'))
  await age(page, '1 год').click()
  await until(() => h1(page), t => t.includes('1 года'))
  await settled(page)
  check(await h1(page) === 'Игрушки для ребёнка 1 года' && await main(page).locator('aside').count() === 0, '«Другой возраст» — для чужого ребёнка')
  await shot(page, 'parent-other')

  // Страница удержана: «другой возраст» прошлого захода не должен встретить при новом
  await page.locator('header a[href="/"]').first().click()
  const seeAll = page.locator('.home-content').getByRole('link', { name: 'Смотреть все' }).first()
  check(await until(() => seeAll.getAttribute('href').catch(() => ''), href => href === '/podbor') === '/podbor', 'на главной «Смотреть все» у «Подобрали для вас» ведёт на подбор')
  await page.locator('.home-chips').getByRole('link', { name: 'По возрасту' }).click()
  await until(() => h1(page).catch(() => ''), t => /Тимур|Алия/.test(t))
  check(await h1(page) === 'Алия 4 года', `новый заход с главной — снова ребёнок, последняя вкладка: ${await h1(page)}`)

  await main(page).getByRole('button', { name: 'Другой возраст' }).click()
  await until(() => h1(page), t => t.startsWith('Подберём'))
  await main(page).getByRole('button', { name: 'Девочке' }).click()
  await until(() => new URL(page.url()).search, s => s === '?age=any&gender=female')
  await main(page).getByRole('button', { name: 'Неважно' }).click()
  await until(() => new URL(page.url()).search, s => s === '?age=any')
  await settled(page)
  check((await h1(page)).startsWith('Подберём') && new URL(page.url()).search === '?age=any', 'возраст ещё не выбран, «Неважно» — к ребёнку не перескакивает')

  // Два нажатия подряд, роутер ещё занят первым — на медленном телефоне так и бывает
  await main(page).locator('fieldset').first().evaluate((el) => {
    const press = name => [...el.parentElement.querySelectorAll('button')].find(b => b.textContent.trim() === name).click()
    press('4')
    press('Девочке')
  })
  await until(() => new URL(page.url()).search, s => s === '?age=4&gender=female', 3000)
  check(await h1(page) === 'Игрушки для девочки 4 лет' && new URL(page.url()).search === '?age=4&gender=female', `два быстрых нажатия — оба в силе: ${await h1(page)}`)
  await main(page).getByRole('button', { name: 'Тимур' }).click()
  await until(() => h1(page), t => t.includes('Тимур'))
  check(await h1(page) === 'Тимур 6 лет' && new URL(page.url()).search === '', 'и обратно к своему')

  await page.evaluate(() => document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$nuxt.$supabase.client.auth.signOut())
  await until(() => h1(page), t => !t.includes('Тимур'))
  check(!/Тимур|Алия/.test(await main(page).innerText()), 'вышел — детей на странице нет')
  await ctx.close()
}

async function editor() {
  const { ctx, page } = await open(PHONE, 'Мои дети')
  await login(page, 'editor')
  await goto(page, '/profile/children')
  await main(page).getByRole('button', { name: 'Добавить ребёнка' }).click()
  const form = page.getByRole('dialog')
  await form.getByLabel('Имя').fill('Дана')
  await form.getByLabel('Дата рождения').fill(born(2, 30))
  await form.getByRole('button', { name: 'Сохранить' }).click()
  const card = main(page).locator('.ch-card').filter({ hasText: 'Дана' })
  await card.waitFor()
  check(String(await toasts(page)) === 'Данные о ребенке успешно добавлены!' && kids('editor') === `Дана|female|${born(2, 30)}`, `«Мои дети»: добавлен, уведомление одно (${await toasts(page)})`)
  const link = main(page).getByRole('link', { name: 'Посмотреть игрушки по возрасту' })
  check(await link.getAttribute('href') === '/podbor' && await link.evaluate(a => a.offsetHeight >= 44), 'есть ссылка на подбор')
  await page.waitForTimeout(300)
  await shot(page, 'children')

  await card.click()
  await form.waitFor()
  check(await form.getByLabel('Имя').inputValue() === 'Дана' && await form.getByLabel('Дата рождения').inputValue() === born(2, 30), 'правка открывается с прежними данными')
  await page.waitForTimeout(300)
  await shot(page, 'children-edit')
  await form.getByLabel('Имя').fill('Диана')
  await ctx.route('**/rest/v1/children**', route => route.request().method() === 'PATCH' ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"проба"}' }) : route.fallback())
  await form.getByRole('button', { name: 'Сохранить' }).click()
  await until(() => toasts(page), list => list.includes('Не удалось обновить данные'))
  check(await form.isVisible() && !(await toasts(page)).some(t => /обновлены/.test(t)), 'правка не сохранилась — окно открыто, об успехе не сказано')
  await ctx.unroute('**/rest/v1/children**')
  await form.getByRole('button', { name: 'Сохранить' }).click()
  await main(page).locator('.ch-card').filter({ hasText: 'Диана' }).click()
  await form.getByRole('button', { name: 'Удалить' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Да, удалить' }).click()
  await until(() => kids('editor'), v => v === '')
  check(kids('editor') === '' && await until(() => main(page).locator('.ch-card').count(), n => n === 0) === 0, 'правка сохранена, запись удалена')
  await ctx.close()
}

async function cleanup() {
  try {
    if (ids.order)
      psql(`BEGIN; ALTER TABLE public.orders DISABLE TRIGGER USER; DELETE FROM public.orders WHERE id = :'o'; ALTER TABLE public.orders ENABLE TRIGGER USER; COMMIT;`, { o: ids.order })
  }
  catch (e) {
    fails.push(`уборка: ${e.message.slice(0, 300)}`)
  }
  for (const who of Object.keys(emails).filter(w => ids[w]))
    await fetch(`${SUPA}/auth/v1/admin/users/${ids[who]}`, { method: 'DELETE', headers: serviceHeaders }).catch(() => {})
}

async function run() {
  await Promise.all(Object.keys(emails).map(createUser))
  psql(`INSERT INTO public.children (user_id, name, gender, birth_date, created_at) VALUES (:'u', 'Алия', 'female', :'a', now() - interval '1 day'), (:'u', 'Тимур', 'male', :'t', now());`, { u: ids.parent, a: born(4, 190), t: born(7, -12) })
  const [product, slug] = psql(`SELECT p.id, p.slug FROM public.pick_toys(NULL, 1, 54, 'female') k JOIN public.products p ON p.id = k.product_id;`).split('|')
  ids.boughtSlug = slug
  ids.order = psql(`
BEGIN;
ALTER TABLE public.orders DISABLE TRIGGER USER;
INSERT INTO public.orders (user_id, status, total_amount, final_amount, delivery_method, order_number)
VALUES (:'u', 'delivered', 3990, 3990, 'pickup', :'n') RETURNING id \\gset
INSERT INTO public.order_items (order_id, product_id, quantity, price_at_purchase) VALUES (:'id', :'p', 1, 3990);
ALTER TABLE public.orders ENABLE TRIGGER USER;
COMMIT;
SELECT :'id';`, { u: ids.parent, p: product, n: String(STAMP) }).split('\n').pop()

  browser = await chromium.launch()
  const results = await Promise.allSettled([guest(), single(), parent(), editor()])
  for (const [i, r] of results.entries()) {
    if (r.status === 'rejected')
      check(false, `${['гость', 'без детей', 'с детьми', 'Мои дети'][i]}: ${String(r.reason.message).slice(0, 400)}`)
  }
  check(errors.length === 0, `ошибок в консоли нет${errors.length ? `: ${[...new Set(errors)].join(' | ').slice(0, 600)}` : ''}`)
}

try {
  await run()
}
finally {
  await browser?.close()
  await cleanup()
}
console.log(fails.length ? `\nПровалов: ${fails.length}` : '\nВсё сошлось')
process.exit(fails.length ? 1 : 0)
