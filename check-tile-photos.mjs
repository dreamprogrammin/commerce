/**
 * Первое фото на плитке — то, что выбрано главным в админке (27.12.2026).
 *
 * «Акции», «Новинки» и «Похожие товары» просят у базы галерею и размытую
 * обложку одним запросом (`cover:product_images(...)`), и порядок фото при этом
 * терялся: на бою у 22 из 46 проверенных карточек «Акций» первым стояло не то
 * фото. Порядок наводит `inDisplayOrder` (utils/productTiles.ts).
 *
 *   node check-tile-photos.mjs --base=https://uhti.kz --read-only   — только чтение
 *   node check-tile-photos.mjs --base=http://localhost:3142
 *
 * На локальном стенде заводит раздел и три товара, у которых фото легли в базу
 * вразнобой, и убирает за собой.
 */
import { execFileSync } from 'node:child_process'
import process from 'node:process'
import { chromium } from 'playwright'

const BASE = process.argv.find(a => a.startsWith('--base='))?.slice(7) || 'http://localhost:3142'
const LOCAL = /localhost|127\.0\.0\.1/.test(BASE) && !process.argv.includes('--read-only')
const DB_CONTAINER = 'supabase_db_gvsdevsvzgcivpphcuai'
const STAMP = Date.now()

const fails = []
function check(ok, text) {
  console.log(`${ok ? '  ok  ' : ' ПРОВАЛ '} ${text}`)
  if (!ok)
    fails.push(text)
}
function psql(sql) {
  return execFileSync('docker', ['exec', '-i', DB_CONTAINER, 'psql', '-U', 'postgres', '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' }).trim()
}

/** Путь фото без размера: `…/product-images/products/x/abc_card.webp` → `products/x/abc`. */
const PHOTO = /product-images\/([^"'\s?]+?)(?:_(?:sm|card|md|lg)\.webp)?["'\s?]/

/** Адрес базы и публичный ключ — со страницы: их видит любой посетитель. */
async function publicApi() {
  const html = await (await fetch(`${BASE}/catalog/promotions`)).text()
  const key = html.match(/eyJ[\w-]{20,}\.[\w-]{20,}\.[\w-]{20,}/)?.[0]
  // Местный стенд несёт оба адреса: боевой вшит в сборку, работает — местный
  const url = html.match(/http:\/\/127\.0\.0\.1:54321/)?.[0] ?? html.match(/https:\/\/[a-z0-9]+\.supabase\.co/)?.[0]
  return { html, get: async q => (await fetch(`${url}/rest/v1/${q}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } })).json() }
}

/** Плитки разметки: товар → первое фото. */
function tilesOf(html) {
  return html.split('class="pc-card').slice(1).flatMap((card) => {
    const slug = card.match(/\/catalog\/products\/([^"?#]+)"/)?.[1]
    const photo = card.match(PHOTO)?.[1]
    return slug && photo ? [{ slug: decodeURIComponent(slug), photo }] : []
  })
}

/** Главное фото каждого товара — одним простым запросом, без обложки. */
async function mainPhotos(api, slugs) {
  const rows = await api.get(`products?select=slug,product_images(image_url)&slug=in.(${slugs.map(encodeURIComponent).join(',')})&product_images.order=display_order.asc&product_images.limit=1`)
  return new Map(rows.map(r => [r.slug, r.product_images[0]?.image_url]))
}
function compare(name, tiles, main) {
  const wrong = tiles.filter(t => main.get(t.slug) !== t.photo)
  check(tiles.length > 0 && wrong.length === 0, `${name}: плиток ${tiles.length}, первым не то фото — ${wrong.length}${wrong.length ? ` (${wrong.slice(0, 3).map(t => t.slug.slice(0, 40)).join('; ')})` : ''}`)
}

// ── свои товары: фото лежат в базе вразнобой ─────────────────────────────────
const CAT = `probe-photo-${STAMP}`
const slugOf = i => `probe-photo-${i}-${STAMP}`
function seed() {
  psql(`WITH cat AS (INSERT INTO public.categories (name, slug, href) VALUES ('Пробный раздел', '${CAT}', '/catalog/${CAT}') RETURNING id),
p AS (INSERT INTO public.products (name, slug, price, discount_percentage, category_id, is_active, is_on_promotion, is_new, stock_quantity)
  SELECT 'Пробная игрушка ' || i, 'probe-photo-' || i || '-${STAMP}', 2000 + i * 100, 10, cat.id, true, true, true, 5 FROM cat, generate_series(1, 3) i RETURNING id, slug)
INSERT INTO public.product_images (product_id, image_url, display_order)
SELECT p.id, 'products/' || p.slug || '/foto-' || o, o FROM p CROSS JOIN unnest(ARRAY[2, 1, 0]) WITH ORDINALITY AS t(o, n) ORDER BY p.slug, n;`)
}
function cleanup() {
  try {
    psql(`DELETE FROM public.products WHERE slug LIKE 'probe-photo-%-${STAMP}'; DELETE FROM public.categories WHERE slug = '${CAT}';`)
  }
  catch (e) {
    fails.push(`уборка: ${e.message}`)
  }
}

/** Товар из самого большого раздела: «похожие» у него точно есть. */
async function crowded(api) {
  const rows = await api.get('products?select=slug,category_id&is_active=eq.true&stock_quantity=gt.0&order=slug')
  const bySection = Map.groupBy(rows.filter(r => r.category_id), r => r.category_id)
  return [...bySection.values()].sort((a, b) => b.length - a.length)[0][0].slug
}

/** «Похожие товары» собирает браузер — смотрим их там же. */
async function similar(api, slug) {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' })
    // Счётчики посещений и записи с проверки не выпускаем; `rpc/get_…` — чтение
    await page.route('**/*', (route) => {
      const request = route.request()
      const writes = !['GET', 'HEAD', 'OPTIONS'].includes(request.method()) && !/\/rpc\/get_/.test(request.url())
      return /google-analytics|googletagmanager|clarity|yandex/.test(request.url()) || (!LOCAL && writes) ? route.abort() : route.continue()
    })
    await page.goto(`${BASE}/catalog/products/${slug}`, { waitUntil: 'load', timeout: 60_000 })
    // Блок собирается, когда до него доскроллили уже на ожившей странице: идём
    // сверху вниз кругами, пока он не появится
    const tile = page.locator('.pc-card').first()
    for (let i = 0, y = 0; i < 160 && !await tile.count(); i++) {
      y = await page.evaluate((to) => {
        const next = to > document.documentElement.scrollHeight ? 0 : to
        window.scrollTo({ top: next, behavior: 'instant' })
        return next
      }, y + 450)
      await page.waitForTimeout(200)
    }
    await page.waitForTimeout(800)
    const tiles = tilesOf(await page.evaluate(() => [...document.querySelectorAll('.pc-card')].map(c => c.outerHTML).join('')))
    compare(`похожие товары у ${slug.slice(0, 34)}…`, tiles, await mainPhotos(api, tiles.map(t => t.slug)))
  }
  finally {
    await browser.close()
  }
}

try {
  if (LOCAL)
    seed()
  const api = await publicApi()
  const promo = tilesOf(api.html)
  compare('акции', promo, await mainPhotos(api, promo.map(t => t.slug)))
  const fresh = tilesOf(await (await fetch(`${BASE}/catalog/new`)).text())
  if (fresh.length)
    compare('новинки', fresh, await mainPhotos(api, fresh.map(t => t.slug)))
  else
    console.log('   —   новинки: на странице нет товаров, сверять нечего')
  await similar(api, LOCAL ? slugOf(1) : await crowded(api))
}
catch (e) {
  fails.push(e.message)
  console.error(e)
}
finally {
  if (LOCAL)
    cleanup()
}
console.log(fails.length ? `\nПРОВАЛОВ: ${fails.length}` : '\nВсё сошлось')
process.exit(fails.length ? 1 : 0)
