/**
 * Раздел даёт в серверной разметке ссылки на ВСЕ свои товары (26.12.2026).
 *
 * Сетка раздела показывает 12 товаров, остальные — по кнопке «Показать ещё».
 * Google кнопки не нажимает, он ходит по `<a href>`: на бою 26 декабря 2026
 * робот видел у «Мальчикам» 12 товаров из 53, у «Девочкам» — 13 из 39, а на
 * пять товаров не вела ни одна ссылка сайта. Ссылки даёт свёрнутый список
 * «Все товары раздела» (components/category/CategoryProductList.vue).
 *
 *   node check-section-products.mjs --base=https://uhti.kz      — только чтение
 *   SHOTS=<папка> node check-section-products.mjs --base=http://localhost:3142
 *
 * На локальном стенде сначала заводит свой раздел с подразделом, брендом и
 * восемнадцатью товарами, смотрит его в браузере и убирает за собой
 * (`--read-only` — не заводить).
 */
import { execFileSync } from 'node:child_process'
import process from 'node:process'
import { chromium } from 'playwright'

const BASE = process.argv.find(a => a.startsWith('--base='))?.slice(7) || 'http://localhost:3142'
/** `--read-only` — стенд, который смотрит в чужую базу: ничего не заводить, только сверить разделы. */
const LOCAL = /localhost|127\.0\.0\.1/.test(BASE) && !process.argv.includes('--read-only')
const DB_CONTAINER = 'supabase_db_gvsdevsvzgcivpphcuai'
const SHOTS = process.env.SHOTS
const STAMP = Date.now()
/** Сколько товаров сетка раздела показывает сама (PAGE_SIZE на странице). */
const GRID = 12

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
/** Адреса карточек в разметке, как их видит робот: без данных в <script>. */
async function linksOf(path) {
  const res = await fetch(`${BASE}${path}`)
  const html = (await res.text()).replace(/<script[\s\S]*?<\/script>/g, '')
  return { status: res.status, html, slugs: new Set([...html.matchAll(/href="\/catalog\/products\/([^"?#]+)"/g)].map(m => decodeURIComponent(m[1]))) }
}

// ── свой раздел ─────────────────────────────────────────────────────────────
const CAT = `probe-list-${STAMP}`
const KID = `probe-list-kid-${STAMP}`
const BRAND = `probe-list-brand-${STAMP}`
/** 15 в разделе (13 — бренда), 3 в подразделе; у первого скидка: 4 400 − 9 % = 3 990. */
const PRODUCTS = Array.from({ length: 18 }, (_, i) => ({
  slug: `probe-list-${String(i + 1).padStart(2, '0')}-${STAMP}`,
  name: `Пробная игрушка ${String(i + 1).padStart(2, '0')} — с названием обычной длины, как на витрине`,
  price: i === 0 ? 4400 : 2000 + i * 100,
  discount: i === 0 ? 9 : 0,
  kid: i >= 15,
  brand: i < 13,
}))

function seed() {
  const cat = psql(`INSERT INTO public.categories (name, slug, href) VALUES ('Пробный раздел', :'s', :'h') RETURNING id;`, { s: CAT, h: `/catalog/${CAT}` })
  const kid = psql(`INSERT INTO public.categories (name, slug, href, parent_id) VALUES ('Пробный подраздел', :'s', :'h', :'p') RETURNING id;`, { s: KID, h: `/catalog/${CAT}/${KID}`, p: cat })
  const brand = psql(`INSERT INTO public.brands (name, slug) VALUES ('Пробик', :'s') RETURNING id;`, { s: BRAND })
  psql(PRODUCTS.map(p => `INSERT INTO public.products (name, slug, price, discount_percentage, category_id, brand_id, material_id, is_active, stock_quantity)
VALUES ('${p.name}', '${p.slug}', ${p.price}, ${p.discount}, '${p.kid ? kid : cat}', ${p.brand ? `'${brand}'` : 'NULL'}, ${p.brand ? 1 : 2}, true, 5);`).join('\n'))
}
function cleanup() {
  try {
    psql(`DELETE FROM public.products WHERE slug LIKE :'p';
DELETE FROM public.categories WHERE slug = :'k';
DELETE FROM public.categories WHERE slug = :'c';
DELETE FROM public.brands WHERE slug = :'b';`, { p: `probe-list-%-${STAMP}`, k: KID, c: CAT, b: BRAND })
  }
  catch (e) {
    fails.push(`уборка: ${e.message}`)
  }
}

async function ownSection() {
  console.log('1) свой раздел: что видит робот')
  const parent = await linksOf(`/catalog/${CAT}`)
  const got = PRODUCTS.filter(p => parent.slugs.has(p.slug)).length
  check(parent.status === 200 && got === 18, `раздел с 18 товарами (3 — в подразделе): ссылок в разметке ${got}`)
  check(/<details[^>]*class="cpl"/.test(parent.html) && !/<details[^>]*\sopen/.test(parent.html), 'список есть и по умолчанию свёрнут')
  const kid = await linksOf(`/catalog/${CAT}/${KID}`)
  check(PRODUCTS.filter(p => kid.slugs.has(p.slug)).length === 3 && !kid.html.includes('class="cpl"'), 'подраздел с 3 товарами: все в сетке, лишнего списка нет')
  const pair = await linksOf(`/catalog/${CAT}/brand/${BRAND}`)
  const paired = PRODUCTS.filter(p => pair.slugs.has(p.slug))
  check(paired.length === 13 && paired.every(p => p.brand), `связка «раздел + бренд»: ссылок ${paired.length} из 13, чужих нет`)
  check(/Все товары Пробик в разделе/.test(pair.html), 'заголовок у связки — с брендом')
}

async function inBrowser() {
  const browser = await chromium.launch()
  const errors = []
  async function open(path, viewport) {
    const phone = viewport.width < 700
    const ctx = await browser.newContext({ viewport, ...(phone ? { isMobile: true, hasTouch: true } : {}) })
    await ctx.addInitScript(() => localStorage.setItem('tg_modal_dismissed_at', String(Date.now())))
    const page = await ctx.newPage()
    page.on('console', m => m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text()) && errors.push(`${path}: ${m.text().slice(0, 160)}`))
    page.on('pageerror', e => errors.push(`${path}: ${e.message.slice(0, 160)}`))
    await page.goto(`${BASE}${path}`, { waitUntil: 'load', timeout: 45000 })
    await page.waitForTimeout(1500)
    return { page, list: page.locator('details.cpl'), close: () => ctx.close() }
  }
  const cards = page => page.locator('.pc-card').filter({ visible: true }).count()

  async function desktop() {
    const { page, list, close } = await open(`/catalog/${CAT}`, { width: 1440, height: 900 })
    check(await cards(page) === GRID, `широкий экран: в сетке ${await cards(page)} карточек`)
    check(!await list.locator('li').first().isVisible(), 'список свёрнут')
    // Nuxt заранее готовит ссылки, попавшие на экран: главную, подразделы, карточки сетки. Считаем только товары не из сетки.
    const inGrid = await page.locator('.pc-card a[href^="/catalog/products/"]').evaluateAll(as => as.map(a => a.getAttribute('href')))
    const loaded = []
    page.on('request', r => /\/catalog\/products\/[^/]+\/_payload\.json/.test(r.url()) && !inGrid.some(href => r.url().includes(href)) && loaded.push(r.url()))
    await list.locator('summary').click()
    await list.locator('li').first().waitFor()
    await list.scrollIntoViewIfNeeded()
    await page.waitForTimeout(1200)
    check(await list.locator('li').count() === 18, `по нажатию раскрылся: строк ${await list.locator('li').count()}`)
    check(loaded.length === 0, `раскрытый список не скачивает карточки заранее: ${loaded.length}${loaded.length ? ` (${loaded.map(u => u.replace(/^.*products\/|\/_payload.*$/g, '')).join(', ')})` : ''}`)
    const first = (await list.locator('li').first().textContent()).replace(/\s+/g, ' ')
    check(/Пробная игрушка 01.*3 990 ₸/.test(first), `цена — со скидкой: «${first}»`)
    if (SHOTS)
      await page.screenshot({ path: `${SHOTS}/spisok-shirokij.png` })
    await page.getByRole('button', { name: 'Показать ещё' }).click()
    await page.waitForFunction(n => document.querySelectorAll('.pc-card').length >= n, 18, { timeout: 8000 }).catch(() => {})
    check(await cards(page) === 18, `«Показать ещё» работает по-прежнему: карточек ${await cards(page)}`)
    // Строка нажимается целиком — жмём по цене, а не по названию
    await list.locator('li').nth(1).locator('span').click({ force: true })
    await page.waitForURL(`**/catalog/products/${PRODUCTS[1].slug}`, { timeout: 10000 }).catch(() => {})
    check(page.url().endsWith(PRODUCTS[1].slug), 'нажатие по строке открывает карточку товара')
    await close()
  }
  async function phone() {
    const { page, list, close } = await open(`/catalog/${CAT}`, { width: 390, height: 844 })
    await list.locator('summary').click()
    await list.locator('li').first().waitFor()
    const m = await page.evaluate(() => ({
      over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      low: Math.min(...[...document.querySelectorAll('.cpl li')].map(li => li.getBoundingClientRect().height)),
      out: [...document.querySelectorAll('.cpl li span')].filter(s => s.getBoundingClientRect().right > innerWidth - 8).length,
    }))
    check(m.over <= 0 && m.out === 0, `телефон 390: вбок не ездит, цены на экране (${m.over}, ${m.out})`)
    check(m.low >= 44, `строка не ниже 44 px под палец: ${Math.round(m.low)}`)
    await list.scrollIntoViewIfNeeded()
    if (SHOTS)
      await page.screenshot({ path: `${SHOTS}/spisok-telefon.png` })
    await close()
  }
  async function filtered() {
    const { page, list, close } = await open(`/catalog/${CAT}?materials=2`, { width: 1440, height: 900 })
    await page.waitForFunction(() => document.querySelectorAll('.pc-card').length === 5, null, { timeout: 8000 }).catch(() => {})
    check(await cards(page) === 5 && await list.count() === 0, `с фильтром — только отобранное: карточек ${await cards(page)}, списка нет`)
    await close()
  }

  console.log('\n2) в браузере')
  try {
    await Promise.all([desktop(), phone(), filtered()])
    check(!errors.length, `консоль чистая${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`)
  }
  finally {
    await browser.close()
  }
}

async function everySection() {
  const home = await (await fetch(`${BASE}/`)).text()
  const supaUrl = (home.match(/supabase:\{url:"([^"]+)"/) || home.match(/"(https?:\/\/[^"]+supabase\.co)"/) || [])[1]
  const anon = (home.match(/eyJ[\w-]{20,}\.[\w-]{20,}\.[\w-]{20,}/) || [])[0]
  const rest = async path => (await fetch(`${supaUrl}/rest/v1/${path}`, { headers: { apikey: anon, authorization: `Bearer ${anon}` } })).json()
  const [categories, products] = await Promise.all([
    rest('categories?select=id,slug,href,parent_id'),
    rest('products?select=slug,category_id&is_active=eq.true'),
  ])
  const byId = new Map(categories.map(c => [c.id, c]))
  const branch = new Map()
  const homeless = []
  for (const p of products) {
    const seen = new Set()
    for (let c = byId.get(p.category_id); c && !seen.has(c.id); c = byId.get(c.parent_id)) {
      seen.add(c.id)
      branch.set(c.id, [...(branch.get(c.id) ?? []), p.slug])
    }
    if (!seen.size)
      homeless.push(p.slug)
  }
  const big = [...branch].filter(([, list]) => list.length > GRID).map(([id, list]) => ({ path: byId.get(id).href || `/catalog/${byId.get(id).slug}`, list }))
  console.log(`\n3) все разделы, где больше ${GRID} товаров: ${big.length}`)
  await Promise.all(big.map(async ({ path, list }) => {
    const { slugs } = await linksOf(path)
    const missing = list.filter(s => !slugs.has(s))
    check(!missing.length, `${path}: ссылок ${list.length - missing.length} из ${list.length}${missing.length ? ` (нет: ${missing.slice(0, 2).join(', ')}…)` : ''}`)
  }))
  if (homeless.length)
    console.log(`        (к сведению: у товаров не указан раздел — ${homeless.join(', ')}; в админке)`)
}

/** Список разделов сервер держит в памяти 10 минут; после правок его сбрасывают, как это делает админка. */
const forgetCategories = () => fetch(`${BASE}/api/categories/invalidate`, { method: 'POST' })

console.log(`сайт ${BASE}\n`)
try {
  if (LOCAL) {
    seed()
    await forgetCategories()
    await ownSection()
    await inBrowser()
  }
  await everySection()
}
catch (e) {
  fails.push(e.message)
  console.log(` ПРОВАЛ  ${e.message.split('\n')[0]}`)
}
finally {
  if (LOCAL) {
    cleanup()
    await forgetCategories().catch(() => {})
  }
}
console.log(fails.length ? `\nКРАСНЫЙ: ${fails.length} провал(ов)` : '\nвсё зелено')
process.exit(fails.length ? 1 : 0)
