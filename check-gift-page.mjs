/**
 * Подборка подарков `/podarki/8-marta-devochkam` (27.12.2026).
 *
 *   node check-gift-page.mjs --base=https://uhti.kz --read-only   — только чтение
 *   SHOTS=<папка> node check-gift-page.mjs --base=http://localhost:3142
 *
 * На локальном стенде сначала смотрит пустую страницу (в местной базе у товаров
 * не указан пол, подарков нет): она обязана закрыться от роботов и не попасть в
 * карту сайта. Потом заводит раздел и восемь товаров, сверяет отбор, считает на
 * класс, кладёт двенадцать штук в корзину — и убирает за собой. Заказ не
 * оформляется.
 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import process from 'node:process'
import { chromium } from 'playwright'

const BASE = process.argv.find(a => a.startsWith('--base='))?.slice(7) || 'http://localhost:3142'
const LOCAL = /localhost|127\.0\.0\.1/.test(BASE) && !process.argv.includes('--read-only')
const DB_CONTAINER = 'supabase_db_gvsdevsvzgcivpphcuai'
const PATH = '/podarki/8-marta-devochkam'
const SHOTS = process.env.SHOTS
const STAMP = Date.now()

const fails = []
function check(ok, text) {
  console.log(`${ok ? '  ok  ' : ' ПРОВАЛ '} ${text}`)
  if (!ok)
    fails.push(text)
}
/** Неразрывные и узкие пробелы — в обычные: в ценах стоят именно они. */
const plain = s => s.replace(/[\u00A0\u202F\u2009]/g, ' ').replace(/\s+/g, ' ').trim()
const unescape = s => s.replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, '\'').replace(/&amp;/g, '&')
function psql(sql) {
  return execFileSync('docker', ['exec', '-i', DB_CONTAINER, 'psql', '-U', 'postgres', '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' }).trim()
}
async function get(path) {
  const res = await fetch(`${BASE}${path}`)
  return { status: res.status, type: res.headers.get('content-type') || '', html: await res.text() }
}

// ── свои товары ─────────────────────────────────────────────────────────────
const CAT = `probe-gift-${STAMP}`
/** имя, цена, остаток, пол, возраст (мес.), куда попадёт */
const GIFTS = [
  { key: 'brelok', name: 'Пробный брелок — с огоньками', price: 1290, stock: 118, gender: 'female', age: 72, place: 'klassu' },
  { key: 'venok', name: 'Пробный веночек — на резинке', price: 990, stock: 11, gender: 'female', age: 36, place: 'klassu' },
  { key: 'kukla', name: 'Пробная кукла — с причёской', price: 4500, stock: 3, gender: 'female', age: 36, place: 'do-5000' },
  { key: 'kuhnya', name: 'Пробная кухня — со светом', price: 10000, stock: 2, gender: 'female', age: 36, place: 'do-10000' },
  { key: 'domik', name: 'Пробный домик — с мебелью', price: 10001, stock: 1, gender: 'female', age: 48, place: 'ot-10000' },
  { key: 'malchiku', name: 'Пробный танк — мальчику', price: 1500, stock: 50, gender: 'male', age: 36, place: null },
  { key: 'mladshe', name: 'Пробная погремушка — с рождения', price: 1500, stock: 50, gender: 'female', age: 6, place: null },
  { key: 'prodano', name: 'Пробный мишка — распродан', price: 1500, stock: 0, gender: 'female', age: 36, place: null },
]
const slugOf = key => `probe-gift-${key}-${STAMP}`
function seed() {
  psql(`INSERT INTO public.categories (name, slug, href) VALUES ('Пробный раздел', '${CAT}', '/catalog/${CAT}');
${GIFTS.map(g => `WITH p AS (INSERT INTO public.products (name, slug, price, category_id, is_active, stock_quantity, gender, min_age_months)
  SELECT '${g.name}', '${slugOf(g.key)}', ${g.price}, id, true, ${g.stock}, '${g.gender}', ${g.age} FROM public.categories WHERE slug = '${CAT}' RETURNING id)
INSERT INTO public.product_images (product_id, image_url, display_order) SELECT id, 'products/probe/${g.key}', 0 FROM p;`).join('\n')}`)
}
function cleanup() {
  try {
    // Гостевую корзину проверки тоже: сайт записал её в базу стенда
    psql(`DELETE FROM public.guest_carts g USING public.products p WHERE p.slug LIKE 'probe-gift-%-${STAMP}' AND g.items::text LIKE '%' || p.id || '%';
DELETE FROM public.products WHERE slug LIKE 'probe-gift-%-${STAMP}'; DELETE FROM public.categories WHERE slug = '${CAT}';`)
  }
  catch (e) {
    fails.push(`уборка: ${e.message}`)
  }
}
const forgetCategories = () => fetch(`${BASE}/api/categories/invalidate`, { method: 'POST' })

// ── что видит робот ─────────────────────────────────────────────────────────
/** Разметка schema.org одним списком: модуль кладёт её графом. */
function graphOf(html) {
  return [...html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)]
    .map(m => JSON.parse(m[1]))
    .flatMap(d => d['@graph'] ?? [d])
}
const typed = (graph, type) => graph.find(n => [n['@type']].flat().includes(type))
const metaOf = (html, name) => unescape(html.match(new RegExp(`<meta[^>]*(?:name|property)="${name}"[^>]*content="([^"]*)"`))?.[1] ?? '')

async function empty() {
  console.log('1) подарков нет: страница закрыта от роботов')
  const [page, sitemap, llms] = await Promise.all([get(PATH), get('/api/sitemap-routes'), get('/llms.txt')])
  check(page.status === 200 && /Подарки сейчас разобрали/.test(page.html), `страница открывается (${page.status}) и говорит, что подарков нет`)
  check(metaOf(page.html, 'robots').startsWith('noindex'), `robots: ${metaOf(page.html, 'robots')}`)
  check(!graphOf(page.html).some(n => n['@type'] === 'ItemList'), 'пустого списка в разметке нет')
  check(!sitemap.html.includes(PATH) && !llms.html.includes(PATH), 'в карту сайта и llms.txt не попала')
}

async function robot() {
  console.log(`\n${LOCAL ? '2) ' : ''}что видит робот`)
  // Где должна стоять ссылка: главная и разделы из constants/giftLinks.ts. В местной базе из них есть один
  const linked = ['/', ...(LOCAL ? ['/catalog/girls'] : new Set(readFileSync('constants/giftLinks.ts', 'utf8').match(/\/catalog\/[a-z0-9/-]+/g)))]
  const [page, missing, sitemap, llms, ...from] = await Promise.all([PATH, '/podarki/net-takoy', LOCAL ? '/api/sitemap-routes' : '/sitemap.xml', '/llms.txt', ...linked].map(get))
  const html = page.html
  check(page.status === 200, `страница: ${page.status}`)
  check(missing.status === 404, `подборка, которой нет: ${missing.status}`)

  const title = plain(unescape(html.match(/<title>([^<]*)<\/title>/)?.[1] ?? ''))
  const description = plain(metaOf(html, 'description'))
  check(/^Подарки девочкам на 8 марта в Алматы — от [\d ]+ ₸ \| Ухтышка$/.test(title) && title.length <= 65, `заголовок (${title.length}): ${title}`)
  check(description.length >= 110 && description.length <= 170 && /₸/.test(description), `описание (${description.length}): ${description}`)
  check(html.match(/<link[^>]*rel="canonical"[^>]*href="([^"]+)"/)?.[1] === `https://uhti.kz${PATH}`, 'канонический адрес — без года и параметров')
  check(LOCAL || metaOf(html, 'robots').startsWith('index'), `robots: ${metaOf(html, 'robots')}`)
  check((html.match(/<h1[\s>]/g) || []).length === 1, 'главный заголовок один')

  const body = html.replace(/<script[\s\S]*?<\/script>/g, '')
  const cards = body.split('class="pc-card').slice(1).map(c => decodeURIComponent(c.match(/href="\/catalog\/products\/([^"?#]+)/)?.[1] ?? ''))
  const graph = graphOf(html)
  const list = (typed(graph, 'ItemList')?.itemListElement ?? []).map(i => i.url.split('/').pop())
  check(cards.length > 0 && new Set(cards).size === cards.length, `карточек ${cards.length}, повторов нет`)
  check(list.length === cards.length && list.every((s, i) => s === cards[i]), `список в разметке — те же товары в том же порядке: ${list.length}`)
  const seen = plain(unescape(body.replace(/<[^>]+>/g, ' ')))
  const questions = typed(graph, 'FAQPage')?.mainEntity ?? []
  check(questions.length >= 3 && questions.every(q => seen.includes(plain(q.name)) && seen.includes(plain(q.acceptedAnswer.text))), `вопросы в разметке видны на странице: ${questions.length}`)
  check(!!typed(graph, 'BreadcrumbList') && !!typed(graph, 'CollectionPage'), 'крошки и страница-подборка в разметке есть')

  const picture = new URL(metaOf(html, 'og:image')).pathname
  const image = await get(picture)
  check(image.status === 200 && /jpeg/.test(image.type), `картинка превью ${picture}: ${image.status}`)
  check(sitemap.html.includes(PATH) || (!LOCAL && (await get('/__sitemap__/ru.xml')).html.includes(PATH)), 'в карте сайта есть')
  check(new RegExp(`${PATH}\\) — \\d+ в наличии, от`).test(llms.html), `llms.txt: ${plain(llms.html.split('\n').find(l => l.includes(PATH)) ?? 'нет строки')}`)
  const silent = linked.filter((_, i) => !from[i].html.includes(`href="${PATH}"`))
  check(!silent.length, `ссылки ведут с главной и из подходящих разделов: ${linked.length - silent.length} из ${linked.length}${silent.length ? ` (нет: ${silent.join(', ')})` : ''}`)

  if (LOCAL) {
    const where = id => body.split(`id="${id}"`)[1] ?? ''
    for (const g of GIFTS.filter(g => g.place))
      check(where(g.place).includes(slugOf(g.key)) && cards.includes(slugOf(g.key)), `«${g.name.split(' —')[0]}» за ${g.price} — в «${g.place}»`)
    const extra = GIFTS.filter(g => !g.place && cards.includes(slugOf(g.key))).map(g => g.key)
    check(!extra.length, `мальчику, младше трёх лет и проданное не попали${extra.length ? `: ${extra}` : ''}`)
    check(cards.indexOf(slugOf('brelok')) < cards.indexOf(slugOf('venok')), 'первым — тот, которого хватает на 12, хотя другой дешевле')
  }
}

// ── глазами покупателя ──────────────────────────────────────────────────────
async function buyer() {
  console.log(`\n${LOCAL ? '3) ' : ''}в браузере`)
  const browser = await chromium.launch()
  const errors = []
  async function open(path, viewport) {
    const phone = viewport.width < 700
    const ctx = await browser.newContext({ viewport, locale: 'ru-RU', ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) })
    await ctx.addInitScript(() => localStorage.setItem('tg_modal_dismissed_at', String(Date.now())))
    await ctx.route('**/*', (route) => {
      const request = route.request()
      const writes = !['GET', 'HEAD', 'OPTIONS'].includes(request.method()) && !/\/rpc\/get_/.test(request.url())
      if (/google-analytics|googletagmanager|clarity|yandex/.test(request.url()))
        return route.abort()
      // Чужая база: запись (корзина гостя) не выпускаем, странице отвечаем «принято»
      return !LOCAL && writes ? route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }) : route.continue()
    })
    const page = await ctx.newPage()
    page.on('console', m => (m.type() === 'error' || /hydration/i.test(m.text())) && !/favicon|Failed to load resource|report-only/.test(m.text()) && errors.push(`${path}: ${m.text().slice(0, 160)}`))
    page.on('pageerror', e => errors.push(`${path}: ${e.message.slice(0, 160)}`))
    await page.goto(`${BASE}${path}`, { waitUntil: 'load', timeout: 60_000 })
    await page.waitForFunction(() => document.querySelector('#__nuxt')?.__vue_app__, null, { timeout: 30_000 })
    await page.waitForTimeout(1200)
    return { page, close: () => ctx.close() }
  }
  const shot = async (page, name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` })
  const pieces = page => page.evaluate(() => {
    const raw = Object.entries(localStorage).find(([k]) => /cart/i.test(k))?.[1]
    return (raw ? JSON.parse(raw).items : []).reduce((sum, i) => sum + i.quantity, 0)
  })

  async function desktop() {
    const { page, close } = await open(PATH, { width: 1680, height: 853 })
    const m = await page.evaluate(() => ({
      hero: Math.round(document.querySelector('.gh').getBoundingClientRect().height),
      title: Math.round(document.querySelector('.gc__title').getBoundingClientRect().bottom),
      card: Math.round(document.querySelector('.gc .pc-card').getBoundingClientRect().top),
      over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }))
    check(m.hero <= 420 && m.title < 853 && m.card < 853, `окно 1680×853: заставка ${m.hero}px, подарки классу начинаются на первом экране (${m.card}px)`)
    check(m.over <= 0, 'вбок не ездит')
    await shot(page, 'komputer')

    const text = async locator => plain(await locator.textContent())
    const count = async () => (await text(page.locator('.gc__count'))).replace(/\s/g, '')
    const sum = () => text(page.locator('.gc__sum'))
    const first = page.locator('.gc__item').first()
    const button = first.locator('.gc__take')
    const start = await text(button)
    check(/^12 шт за [\d ]+ ₸$/.test(start), `кнопка у первого подарка: «${start}»; сверху «${await sum()}»`)
    await button.click()
    await page.waitForTimeout(900)
    check(await pieces(page) === 12 && await text(button) === '12 шт в корзине', `одно нажатие — в корзине ${await pieces(page)} шт`)
    const before = await sum()
    await page.getByRole('button', { name: 'Больше' }).click()
    await page.waitForTimeout(200)
    check(await count() === '13девочек' && await sum() !== before, `плюс: 13 девочек, «${await sum()}»`)
    await button.click()
    await page.waitForTimeout(500)
    check(await pieces(page) === 13, `ещё нажатие — стало 13, а не 25: ${await pieces(page)}`)
    const wa = decodeURIComponent(await page.locator('.gc__ask').getAttribute('href'))
    check(/^https:\/\/wa\.me\/7\d{10}\?text=.*13 шт/.test(wa), `вопрос в WhatsApp — с числом: ${wa.slice(0, 120)}`)
    for (let i = 0; i < 12; i++)
      await page.getByRole('button', { name: 'Меньше' }).click()
    check(await count() === '1девочка' && await page.getByRole('button', { name: 'Меньше' }).isDisabled(), 'минус — до одной, дальше кнопка гаснет')
    if (LOCAL) {
      const short = page.locator('.gc__item', { hasText: 'веночек' })
      for (let i = 0; i < 11; i++)
        await page.getByRole('button', { name: 'Больше' }).click()
      check(/хватит на 8 из 12/.test(await text(short)) && /^8 шт за 7 920 ₸$/.test(await text(short.locator('.gc__take'))), `одиннадцать на складе — честно: «${await text(short.locator('.gc__foot'))}»`)
    }
    await close()
  }

  async function phone() {
    const { page, close } = await open(PATH, { width: 390, height: 844 })
    const m = await page.evaluate(() => {
      const card = document.querySelector('.gh').getBoundingClientRect()
      const inside = [...document.querySelectorAll('.gh__buttons a, .gh__shot, .gh__h1')]
        .map(e => e.getBoundingClientRect())
        .every(r => r.left >= card.left + 8 && r.right <= card.right - 8)
      const low = Math.min(...[...document.querySelectorAll('.gh__buttons a, .gc__step, .gc__take')].map(e => Math.round(e.getBoundingClientRect().height)))
      return { inside, low, over: document.documentElement.scrollWidth - document.documentElement.clientWidth }
    })
    check(m.over <= 0 && m.inside, `телефон 390: вбок не ездит, заставка внутри своей карточки`)
    check(m.low >= 44, `кнопки не ниже 44 px под палец: ${m.low}`)
    await shot(page, 'telefon')
    for (const [name, id] of [['Всему классу', 'klassu'], ['Дочке, внучке', 'dochke']]) {
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
      await page.getByRole('link', { name }).click()
      await page.waitForTimeout(1200)
      const top = await page.evaluate(i => Math.round(document.getElementById(i).getBoundingClientRect().top), id)
      check(top >= 40 && top <= 200, `«${name}» прокручивает к блоку: он в ${top}px от верха`)
    }
    await close()
  }

  /** Главная → подборка → товар → назад: переходы без перезагрузки. */
  async function walk() {
    const { page, close } = await open('/', { width: 1440, height: 900 })
    const link = page.locator(`a[href="${PATH}"]`).first()
    await link.scrollIntoViewIfNeeded()
    await link.click()
    await page.waitForURL(`**${PATH}`, { timeout: 15_000 })
    await page.locator('.gc .pc-card').first().waitFor({ timeout: 15_000 })
    const total = await page.locator('.pc-card').count()
    await page.locator('.gc .pc-card a[href^="/catalog/products/"]').first().click()
    await page.waitForURL('**/catalog/products/**', { timeout: 15_000 })
    await page.waitForTimeout(800)
    await page.goBack()
    await page.locator('.gc .pc-card').first().waitFor({ timeout: 15_000 })
    check(total > 0 && await page.locator('.pc-card').count() === total, `главная → подборка → товар → назад: карточек снова ${total}`)
    check((await page.title()).startsWith('Подарки девочкам на 8 марта'), 'заголовок вкладки — от подборки')
    await close()
  }

  try {
    await Promise.all([desktop(), phone(), walk()])
    check(!errors.length, `консоль чистая${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`)
  }
  finally {
    await browser.close()
  }
}

async function run() {
  console.log(`сайт ${BASE}\n`)
  try {
    if (LOCAL) {
      await empty()
      seed()
      await forgetCategories()
    }
    await robot()
    await buyer()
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
}
run()
