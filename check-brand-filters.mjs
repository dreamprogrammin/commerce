/**
 * Страж фильтров на страницах брендов и серий (26.12.2026).
 *
 * Две поломки, обе жили на бою и не были видны ни в сборке, ни в тестах:
 *  1. Ползунок цены считал границы по зачёркнутой цене: у Huanger он начинался
 *     с 4 400 ₸, хотя самый дешёвый товар стоил 3 990.
 *  2. Фильтры и сортировка ничего не отбирали, если страницу открыли по прямой
 *     ссылке или из поиска: счётчик фильтров загорался, а запрос не уходил
 *     (товары с сервера подставлялись начальными данными под любой фильтр).
 *
 * Заводит свой бренд с серией и четырьмя товарами и убирает их за собой.
 *
 *   SHOTS=<папка> node check-brand-filters.mjs --base=http://localhost:3142
 */
import { execFileSync } from 'node:child_process'
import process from 'node:process'
import { chromium } from 'playwright'

const BASE = process.argv.find(a => a.startsWith('--base='))?.slice(7) || 'http://localhost:3142'
const DB_CONTAINER = 'supabase_db_gvsdevsvzgcivpphcuai'
const SHOTS = process.env.SHOTS
const STAMP = Date.now()
const BRAND = `probe-brand-${STAMP}`
const LINE = `probe-line-${STAMP}`

if (!/localhost|127\.0\.0\.1/.test(BASE))
  throw new Error('Только локальный стенд: страж заводит бренд и товары')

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

/*
 * Цена со скидкой считается базой (округляет вниз до «…90»):
 * 4 400 − 9 % = 3 990, 17 700 − 10 % = 15 890, 9 000 − 10 % = 8 090.
 * Границы ползунка — наружу до сотен: 3 900 … 15 900.
 */
const PRODUCTS = [
  { key: 'cheap', name: 'Пробная погремушка', price: 4400, discount: 9, material: 1, country: 2, line: true },
  { key: 'dear', name: 'Пробный замок', price: 17700, discount: 10, material: 2, country: 3, line: true },
  { key: 'plain', name: 'Пробный мяч', price: 8000, discount: 0, material: 1, country: 2, line: false },
  { key: 'middle', name: 'Пробная пирамидка', price: 9000, discount: 10, material: 2, country: 2, line: false },
]
const slugOf = key => `probe-${key}-${STAMP}`

function seed() {
  const category = psql(`INSERT INTO public.categories (name, slug, href) VALUES ('Пробный раздел', :'s', :'h') RETURNING id;`, { s: `probe-cat-${STAMP}`, h: `/catalog/probe-cat-${STAMP}` })
  const brand = psql(`INSERT INTO public.brands (name, slug) VALUES ('Пробный бренд', :'s') RETURNING id;`, { s: BRAND })
  const line = psql(`INSERT INTO public.product_lines (brand_id, name, slug) VALUES (:'b', 'Пробная серия', :'s') RETURNING id;`, { b: brand, s: LINE })
  for (const p of PRODUCTS) {
    psql(`INSERT INTO public.products (name, slug, price, discount_percentage, category_id, brand_id, product_line_id, material_id, origin_country_id, is_active, stock_quantity)
VALUES (:'n', :'s', :price, :discount, :'c', :'b', nullif(:'l', '')::uuid, :material, :country, true, 5);`, { n: p.name, s: slugOf(p.key), price: p.price, discount: p.discount, c: category, b: brand, l: p.line ? line : '', material: p.material, country: p.country })
  }
}

function cleanup() {
  try {
    psql(`DELETE FROM public.products WHERE slug LIKE :'p';
DELETE FROM public.product_lines WHERE slug = :'l';
DELETE FROM public.brands WHERE slug = :'b';
DELETE FROM public.categories WHERE slug = :'c';`, { p: `probe-%-${STAMP}`, l: LINE, b: BRAND, c: `probe-cat-${STAMP}` })
  }
  catch (e) {
    fails.push(`уборка: ${e.message}`)
  }
}

/** Пробные товары в сетке, по порядку: cheap, dear… */
function cardsOf(page) {
  return page.evaluate((stamp) => {
    const keys = [...document.querySelectorAll('.pc-card a[href*="/catalog/products/probe-"]')]
      .filter(a => a.offsetParent)
      .map(a => a.getAttribute('href').match(/probe-(\w+)-(\d+)/))
      .filter(m => m?.[2] === stamp)
      .map(m => m[1])
    return [...new Set(keys)]
  }, String(STAMP))
}
const digits = s => Number(String(s).replace(/\D/g, ''))
/** Подписи «От» и «До» под ползунком. */
const boundsOf = async root => (await root.locator('.font-semibold').filter({ hasText: '₸' }).allTextContents()).slice(0, 2).map(digits)
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

async function expectCards(page, want, text, { ordered = false } = {}) {
  const norm = list => ordered ? list : [...list].sort()
  let got = []
  for (let i = 0; i < 40; i++) {
    got = await cardsOf(page)
    if (same(norm(got), norm(want)))
      break
    await page.waitForTimeout(150)
  }
  check(same(norm(got), norm(want)), `${text}: ${got.join(', ') || 'пусто'}`)
}

/** Правую ручку — ровно на `to`, клавишами: PageDown — 10 шагов, стрелка — 1 (шаг 100 ₸). */
async function dragMax(page, root, from, to) {
  await root.locator('[data-slot="slider-thumb"]').nth(1).focus()
  const steps = (from - to) / 100
  for (let i = 0; i < Math.floor(steps / 10); i++)
    await page.keyboard.press('PageDown')
  for (let i = 0; i < steps % 10; i++)
    await page.keyboard.press('ArrowLeft')
}

const errors = []
async function open(browser, path, viewport) {
  const phone = viewport.width < 700
  const ctx = await browser.newContext({ viewport, ...(phone ? { isMobile: true, hasTouch: true } : {}) })
  await ctx.addInitScript(() => localStorage.setItem('tg_modal_dismissed_at', String(Date.now())))
  const page = await ctx.newPage()
  const asked = []
  page.on('console', m => m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text()) && errors.push(`${path}: ${m.text().slice(0, 160)}`))
  page.on('pageerror', e => errors.push(`${path}: ${e.message.slice(0, 160)}`))
  page.on('request', r => r.url().includes('rpc/get_filtered_products') && asked.push(JSON.parse(r.postData() || '{}')))
  const res = await page.goto(`${BASE}${path}`, { waitUntil: 'load', timeout: 45000 })
  await page.locator('[data-slot="slider-thumb"]').first().waitFor({ state: 'attached', timeout: 15000 }).catch(() => {})
  await page.waitForTimeout(600)
  return { page, asked, status: res.status(), close: () => ctx.close() }
}
const shot = (page, name) => SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png` }) : null

async function desktopBrand(browser) {
  console.log('\n1) бренд, широкий экран, прямой заход')
  const { page, asked, status, close } = await open(browser, `/brand/${BRAND}`, { width: 1440, height: 900 })
  const side = page.locator('aside').filter({ has: page.locator('[data-slot="slider-thumb"]') })
  check(status === 200, `страница открылась: ${status}`)
  await expectCards(page, ['cheap', 'dear', 'plain', 'middle'], 'все товары бренда на месте')
  check(asked.length === 0, `товары пришли с сервера, лишних запросов из браузера: ${asked.length}`)
  const bounds = await boundsOf(side)
  check(same(bounds, [3900, 15900]), `ползунок — по ценам со скидкой, 3 900 … 15 900: ${bounds.join(' … ')}`)
  await shot(page, 'brand-do')

  await dragMax(page, side, 15900, 4000)
  await expectCards(page, ['cheap'], '«до 4 000 ₸» оставляет один товар за 3 990')
  const last = asked.at(-1)
  check(last?.p_price_max === 4000 && last?.p_price_min == null, `в запросе только верхняя граница: ${last?.p_price_min ?? '—'} … ${last?.p_price_max ?? '—'}`)
  await shot(page, 'brand-posle')

  await side.getByRole('button', { name: 'Сбросить фильтры' }).click()
  await expectCards(page, ['cheap', 'dear', 'plain', 'middle'], 'сброс возвращает все товары')

  await side.getByRole('button', { name: 'Материал' }).click()
  await side.getByRole('button', { name: 'Дерево', exact: true }).click()
  await expectCards(page, ['dear', 'middle'], 'материал «Дерево» — два товара')
  await side.getByRole('button', { name: 'Сбросить фильтры' }).click()

  await side.getByRole('button', { name: 'Пробная серия' }).click()
  await expectCards(page, ['cheap', 'dear'], 'коллекция — два товара серии')
  await side.getByRole('button', { name: 'Сбросить фильтры' }).click()
  await expectCards(page, ['cheap', 'dear', 'plain', 'middle'], 'сброс — снова все')

  await page.getByRole('button', { name: 'По новизне' }).filter({ visible: true }).first().click()
  await page.getByRole('button', { name: /Цена: по возрастанию/ }).filter({ visible: true }).first().click()
  await expectCards(page, ['cheap', 'plain', 'middle', 'dear'], 'сортировка «Цена: по возрастанию» — по цене со скидкой', { ordered: true })
  await close()
}

async function phoneBrand(browser) {
  console.log('\n2) бренд, телефон 390')
  const { page, close } = await open(browser, `/brand/${BRAND}`, { width: 390, height: 844 })
  await page.getByRole('button', { name: 'Фильтры' }).filter({ visible: true }).first().click()
  const sheet = page.getByRole('dialog')
  await sheet.locator('[data-slot="slider-thumb"]').first().waitFor({ timeout: 5000 })
  const bounds = await boundsOf(sheet)
  check(same(bounds, [3900, 15900]), `ползунок в листе фильтров: ${bounds.join(' … ')}`)
  await dragMax(page, sheet, 15900, 4000)
  await shot(page, 'brand-telefon')
  await sheet.getByRole('button', { name: 'Показать результаты' }).click()
  await expectCards(page, ['cheap'], '«до 4 000 ₸» — один товар')
  await close()
}

async function desktopLine(browser) {
  console.log('\n3) серия, широкий экран')
  const { page, status, close } = await open(browser, `/brand/${BRAND}/${LINE}`, { width: 1440, height: 900 })
  const side = page.locator('aside').filter({ has: page.locator('[data-slot="slider-thumb"]') })
  check(status === 200, `страница серии открылась: ${status}`)
  await expectCards(page, ['cheap', 'dear'], 'товары серии на месте')
  const bounds = await boundsOf(side)
  check(same(bounds, [3900, 15900]), `ползунок серии: ${bounds.join(' … ')}`)
  await dragMax(page, side, 15900, 4000)
  await expectCards(page, ['cheap'], '«до 4 000 ₸» — один товар серии')
  await shot(page, 'seriya')
  await close()
}

const browser = await chromium.launch()
try {
  seed()
  console.log(`стенд ${BASE}, бренд ${BRAND}`)
  await desktopBrand(browser)
  await Promise.all([phoneBrand(browser), desktopLine(browser)])
  check(errors.length === 0, `консоль чистая${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`)
}
catch (e) {
  fails.push(e.message)
  console.log(` ПРОВАЛ  ${e.message.split('\n')[0]}`)
}
finally {
  await browser.close()
  cleanup()
}
const left = psql(`SELECT (SELECT count(*) FROM public.products WHERE slug LIKE :'p') + (SELECT count(*) FROM public.brands WHERE slug = :'b');`, { p: `probe-%-${STAMP}`, b: BRAND })
check(left === '0', `пробные данные убраны: осталось ${left}`)
console.log(fails.length ? `\nПРОВАЛОВ: ${fails.length}` : '\nВСЁ ЗЕЛЁНОЕ')
process.exit(fails.length ? 1 : 0)
