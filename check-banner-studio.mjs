/**
 * Страж «Студии баннеров» (29.12.2026): /admin/banner-studio, робот «Дизайнер»,
 * «Библиотека идей» и полка «Фразы для баннеров».
 *
 * Проходит студию как владелец. ИИ — заглушка, фото товаров рисует сам страж,
 * нейросеть для вырезки не качает (заодно видно, что без неё студия работает).
 *  1) руками: игрушка → вырезка → фраза → пять мест; цена и скидка — из базы;
 *     скачанная картинка — нужного размера;
 *  2) «На сайт»: строка спрятана, файлы на месте, функция базы отдаёт те же
 *     цифры, что и предпросмотр; удалили баннер — не осталось ни одного файла;
 *  3) робот: автор видит библиотеку идей с готовыми баннерами, негодное
 *     вычёркивает программа, редактор не видит доводов автора; грязную вырезку
 *     меняет запасное фото, наклейка уходит с лица, лупа — на лицо; на
 *     мольбертах три лучших, вместо «Не то» встаёт запасной. Просьба владельца,
 *     его правила, прежняя фраза и отказы доходят до модели;
 *  4) библиотека идей: на карточках — выбранная игрушка; «Взять» ставит идею на
 *     баннер, «Придумать фразы» зовёт робота только с ней, «Не предлагать» —
 *     робот её больше не видит, «Вернуть» — видит снова;
 *  5) полка: обход магазинов (с паузой посреди ответа), закрытая от роботов
 *     страница, Kaspi, снимок чужого баннера; приём с полки доходит до робота;
 *  6) раздел и бренд: список ищется, даже если печатать начали до загрузки;
 *     робот ставит на «Дугу» две игрушки, на сайт уходит лист с ними, кончилась
 *     любая — баннер прячется, удалили — файлов не осталось;
 *  7) 390: страница не шире экрана. Чужому маршруты робота не отвечают, а в
 *     «Библиотеке» роботов его дела не вытесняют дела остальных.
 *
 * Правит только местную базу и убирает за собой.
 *
 *   node check-banner-studio.mjs --base=http://localhost:3142 [--shots=<папка>]
 *   (стенд — с AI_STUB_URL=http://127.0.0.1:8788)
 */
import { Buffer } from 'node:buffer'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import http from 'node:http'
import process from 'node:process'
import { createServerClient } from '@supabase/ssr'
import { chromium } from 'playwright'

const arg = name => process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3)
const BASE = arg('base') || 'http://localhost:3142'
const SHOTS = arg('shots')
const SUPA = 'http://127.0.0.1:54321'
const DB_CONTAINER = 'supabase_db_gvsdevsvzgcivpphcuai'
// Стандартные демо-ключи локального Supabase — публичные
const SERVICE = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU'
const ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0'
const H = { 'apikey': SERVICE, 'Authorization': `Bearer ${SERVICE}`, 'Content-Type': 'application/json' }
const PASSWORD = 'ProbaPassword123!'
const AI_KEY = `sk-ant-probe-${Date.now()}`
const LESSON = 'Проба стража: игрушка стоит на стопке книг, слева пусто'
const RULE = `Проба стража: пиши «малыш», а не «карапуз» ${Date.now()}`

if (!/localhost|127\.0\.0\.1/.test(BASE))
  throw new Error('Только локальный стенд: страж правит базу')

const fails = []
function check(ok, text) {
  console.log(`${ok ? '  ok  ' : ' ПРОВАЛ '} ${text}`)
  if (!ok)
    fails.push(text)
}
async function rest(path, { key = SERVICE, method = 'GET', body, prefer } = {}) {
  const res = await fetch(`${SUPA}/rest/v1/${path}`, {
    method,
    headers: { ...H, apikey: key, Authorization: `Bearer ${key}`, ...(prefer ? { Prefer: prefer } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  if (!res.ok)
    throw new Error(`${method} ${path.split('?')[0]}: ${res.status} ${text.slice(0, 200)}`)
  return text ? JSON.parse(text) : null
}
function psql(sql, vars = {}) {
  const args = ['exec', '-i', DB_CONTAINER, 'psql', '-U', 'postgres', '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1']
  for (const [k, v] of Object.entries(vars))
    args.push('-v', `${k}=${v}`)
  return execFileSync('docker', args, { input: sql, encoding: 'utf8' }).trim()
}
async function files(bucket, prefix, search) {
  const list = await (await fetch(`${SUPA}/storage/v1/object/list/${bucket}`, { method: 'POST', headers: H, body: JSON.stringify({ prefix, search, limit: 1000 }) })).json()
  return Array.isArray(list) ? list.filter(f => f.id).map(f => f.name) : []
}
const plain = s => (s ?? '').replace(/\s+/g, ' ').trim()
const money = n => Math.round(n).toLocaleString('ru-RU').replace(/\s/g, ' ')

// ---------- заглушка Claude ----------

/** Что отвечать: меняет страж по ходу. `only` — идея, которую выбрал владелец. */
const answer = { proof: '', looks: [], closed: false, pause: false, scene: false, only: '' }
/** Что робот увидел на баннере; по умолчанию — всё хорошо. */
const seen = (n, more) => ({ n, dirty: [], sticker: 'ok', stage: 'ok', face: { x: 0, y: 0 }, ...more })
const asked = []
const page1 = { type: 'web_fetch_tool_result', tool_use_id: 'srvtoolu_1', caller: { type: 'direct' }, content: { type: 'web_fetch_result', url: 'https://marwin.kz/', retrieved_at: null, content: { type: 'document', title: 'Марвин', citations: null, source: { type: 'text', media_type: 'text/plain', data: 'Маме не говорите. Скидки до 30%' } } } }
const closed1 = { ...page1, content: { type: 'web_fetch_tool_result_error', error_code: 'url_not_allowed' } }
const use1 = { type: 'server_tool_use', id: 'srvtoolu_1', name: 'web_fetch', caller: { type: 'direct' }, input: { url: 'https://marwin.kz/' } }

/** Номер первого фото каждой игрушки — из подписи к листу. */
const firstPhotos = text => [...text.matchAll(/^Фото (\d+)/gm)].map(m => Number(m[1]))

function reply(kind, body) {
  const json = data => [{ type: 'text', text: JSON.stringify(data) }]
  if (kind === 'drafts') {
    const draft = (idea, phrase, more) => ({ idea, phrase, voice: 'дом', proof: answer.proof, word: '', sketch: 'нет', ...more })
    if (answer.only)
      return json({ drafts: ['Вижу чистые уши', 'Нашёл вторую тапку', 'Улик хватает'].map(phrase => draft(answer.only, phrase)) })
    if (answer.scene)
      return json({ drafts: [draft('arc', 'Обе поместимся')] })
    return json({ drafts: [
      draft('shadow', 'Каши мне. Ведро'),
      draft('lens', 'Мама, это мне?'),
      draft('sound', 'Тише, я работаю', { word: 'вжух' }),
      draft('plain', 'Сам пришёл, сам ушёл'),
      // Остальное программа обязана вычеркнуть: образец из библиотеки, длинная, с ценой,
      // без опоры в карточке, повтор и идея, которую автору не показывали
      draft('sound', 'Гулять не надо'),
      draft('city', 'Самая умная игрушка на всём белом свете'),
      draft('city', 'Всего 5 000 ₸'),
      draft('torch', 'Умеет летать', { proof: 'порхает под потолком' }),
      draft('chalk', 'Мама — это мне!'),
      draft('cubes', 'Дверь откройте втроём'),
    ] })
  }
  if (kind === 'picks') {
    const pick = (n, more) => ({ n, toys: [{ photo: 1, spare: 1 }], faces: 'left', color: 'auto', accent: 'auto', show: 'auto', tilt: 0, sticker: 'discount', label: 'Пробная игрушка', why: `Довод ${n}`, ...more })
    if (answer.scene) {
      const toys = firstPhotos(body.messages[0].content.map(p => p.text ?? '').join('\n')).slice(0, 2).map(photo => ({ photo, spare: photo }))
      return json({ picks: [pick(1, { toys, color: 'синий', accent: 'жёлтый' })] })
    }
    if (answer.only)
      return json({ picks: [pick(1), pick(2), pick(3)] })
    return json({ picks: [pick(1, { toys: [{ photo: 1, spare: 2 }] }), pick(2, { faces: 'right' }), pick(3, { color: 'фиолетовый' }), pick(4, { tilt: 6 })] })
  }
  if (kind === 'banners')
    return json(answer.looks.shift() ?? { banners: [], best: [] })
  if (!body.tools)
    return json({ phrases: [{ phrase: 'Уснёт раньше вас', who: 'Чужой магазин', trick: 'обещание родителю', why: 'Узнают все.' }], scene: { idea: LESSON, toys: 1, set: 'arch' } })
  const text = json({ phrases: answer.closed ? [] : [{ phrase: 'Маме не говорите', who: 'Марвин', trick: 'секрет с ребёнком', why: 'Улыбает.' }, { phrase: 'Без приёма', who: '', trick: '', why: '' }] })
  return answer.closed ? [use1, closed1, ...text] : body.messages.length > 1 ? text : [use1, page1, ...text]
}

const stub = http.createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://x')
  const send = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  const chunks = []
  req.on('data', c => chunks.push(c))
  req.on('end', () => {
    if (pathname === '/nbk/rates_all.xml')
      return res.writeHead(404).end()
    if (req.headers['x-api-key'] !== AI_KEY)
      return send(401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } })
    if (req.method === 'GET' && pathname.startsWith('/v1/models/'))
      return send(200, { type: 'model', id: pathname.slice(11), display_name: 'Claude', created_at: '2026-01-01T00:00:00Z', capabilities: { image_input: { supported: true }, effort: { low: { supported: true } } } })
    if (req.method !== 'POST' || pathname !== '/v1/messages')
      return send(404, { type: 'error', error: { type: 'not_found_error', message: pathname } })
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    const kind = Object.keys(body.output_config.format.schema.properties)[0]
    const parts = body.messages[0].content
    asked.push({ kind, body, text: parts.filter(p => p.type === 'text').map(p => p.text).join('\n'), pictures: parts.filter(p => p.type === 'image').map(p => p.source) })
    const pause = answer.pause && body.tools && body.messages.length === 1
    send(200, {
      id: `msg_${asked.length}`,
      type: 'message',
      role: 'assistant',
      model: body.model,
      content: pause ? [use1, page1] : reply(kind, body),
      stop_reason: pause ? 'pause_turn' : 'end_turn',
      stop_sequence: null,
      usage: { input_tokens: 4000, output_tokens: 1500, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
    })
  })
})
const last = kind => asked.findLast(a => a.kind === kind)

// ---------- браузер ----------

const browser = await chromium.launch()
/** Пробные фото: игрушка на белом, у каждого файла свой цвет; последнее — с зелёным пультом в стороне. */
async function drawPhotos() {
  const page = await browser.newPage()
  const list = await page.evaluate(() => ['#e4572e', '#2f6fff', '#17a589', '#b03a8c', '#e4572e'].map((color, i) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 1000, height: 1000 })
    const pen = canvas.getContext('2d')
    const oval = (x, y, w, h, fill) => {
      pen.fillStyle = fill
      pen.beginPath()
      pen.ellipse(x, y, w, h, 0, 0, 7)
      pen.fill()
    }
    pen.fillStyle = '#fff'
    pen.fillRect(0, 0, 1000, 1000)
    if (i === 4) {
      pen.fillStyle = '#39ff14'
      pen.fillRect(40, 60, 110, 200)
    }
    oval(500, 640, 260 + i * 20, 230, color)
    oval(500, 330, 180, 170, color)
    oval(360, 190, 60, 70, '#333a44')
    oval(640, 190, 60, 70, '#333a44')
    oval(440, 320, 26, 30, '#111')
    oval(560, 320, 26, 30, '#111')
    oval(500, 400, 44, 26, '#fff4d6')
    oval(380, 860, 80, 46, '#333a44')
    oval(620, 860, 80, 46, '#333a44')
    return canvas.toDataURL('image/webp', 0.9).split(',')[1]
  }))
  await page.close()
  return list.map(b64 => Buffer.from(b64, 'base64'))
}

async function admin() {
  const [profile] = await rest('profiles?select=id&role=eq.admin&limit=1')
  const user = await (await fetch(`${SUPA}/auth/v1/admin/users/${profile.id}`, { method: 'PUT', headers: H, body: JSON.stringify({ password: PASSWORD }) })).json()
  const list = []
  const ssr = createServerClient(SUPA, ANON, { auth: { storageKey: 'supabase-auth-token' }, cookies: { getAll: () => [], setAll: l => list.push(...l) } })
  await ssr.auth.signInWithPassword({ email: user.email, password: PASSWORD })
  return [...list, ...list.map(c => ({ ...c, name: c.name.replace('supabase-auth-token', 'sb-127-auth-token') }))].map(c => ({ name: c.name, value: c.value, domain: 'localhost', path: '/' }))
}

let photos = []
let cookies = []
/** Файл без размера в имени → номер картинки: соседние фото товара должны отличаться. */
const drawn = new Map()
async function open(path, [width, height] = [1440, 1000]) {
  const ctx = await browser.newContext({ viewport: { width, height }, acceptDownloads: true, reducedMotion: 'reduce' })
  await ctx.addCookies(cookies)
  // Окно «Подключите Telegram» открывается через несколько секунд и закрывает собой студию
  await ctx.addInitScript(() => localStorage.setItem('tg_modal_dismissed_at', String(Date.now())))
  await ctx.route(/\/object\/public\/(product-images|brand-logos)\/(?!banners)/, (route) => {
    const { pathname } = new URL(route.request().url())
    const file = pathname.replace(/_[a-z]+\.\w+$/, '')
    if (!drawn.has(file))
      drawn.set(file, photos[drawn.size % 4])
    return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'image/webp' }, body: drawn.get(file) })
  })
  await ctx.route(/huggingface\.co|hf\.co/, route => route.abort())
  ctx.setDefaultTimeout(15000)
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => m.type() === 'error' && !/Failed to load resource|huggingface/.test(m.text()) && errors.push(m.text().slice(0, 300)))
  page.on('console', m => /hydrat/i.test(m.text()) && errors.push(m.text().slice(0, 300)))
  await page.goto(`${BASE}${path}`, { waitUntil: 'load' })
  await page.waitForFunction(() => document.querySelector('#__nuxt')?.__vue_app__?.config.globalProperties.$nuxt?.isHydrating === false)
  return { ctx, page, errors }
}
async function shot(page, name) {
  if (SHOTS)
    await page.screenshot({ path: `${SHOTS}/${name}.jpg`, type: 'jpeg', quality: 86, fullPage: true })
}
const button = (page, name) => page.getByRole('button', { name, exact: true })
/** Размер PNG — в его заголовке. */
async function download(page) {
  const [file] = await Promise.all([page.waitForEvent('download'), button(page, 'Скачать картинку').click()])
  const png = readFileSync(await file.path())
  return { name: file.suggestedFilename(), size: `${png.readUInt32BE(16)}×${png.readUInt32BE(20)}` }
}
async function pickToy(page, sku) {
  await page.getByLabel('Найти игрушку').fill(sku)
  await page.getByTestId('studio-toy').first().click()
  await page.locator('[data-testid=studio-hero-l] .bp').waitFor()
}
const place = (page, name) => page.getByRole('tab', { name, exact: true }).click()
/** Настройки руками: доводку открывает «Сделать самому», поля лежат в трёх вкладках. */
const group = place
async function byHand(page) {
  if (await button(page, 'Сделать самому').count())
    await button(page, 'Сделать самому').click()
  await group(page, 'Слова')
}

const before = new Set((await rest('banners?select=id')).map(b => b.id))
let started = false
let bucketMade = false

try {
  if (psql(`SELECT (SELECT count(*) FROM public.ai_agent_log WHERE task LIKE 'banner\\_%') + (SELECT count(*) FROM public.ai_usage_daily)
    + (SELECT count(*) FROM vault.secrets WHERE name LIKE 'ai\\_key\\_%') + (SELECT count(*) FROM public.ai_settings WHERE key NOT LIKE '%\\_lease');`) !== '0') {
    throw new Error('На местной базе уже есть работа «Дизайнера», расход ИИ, ключи или настройки ИИ — страж их не трогает')
  }
  await new Promise(r => stub.listen(8788, '127.0.0.1', r))
  started = true
  psql(`SELECT vault.create_secret(:'k', 'ai_key_anthropic');`, { k: AI_KEY })
  // На бою хранилище знаков есть, а миграции его не заводят
  bucketMade = (await fetch(`${SUPA}/storage/v1/bucket`, { method: 'POST', headers: H, body: JSON.stringify({ id: 'brand-logos', name: 'brand-logos', public: true }) })).ok
  photos = await drawPhotos()
  cookies = await admin()

  const toys = await rest('products?select=id,name,sku,price,final_price,discount_percentage,product_images(id)&is_active=eq.true&stock_quantity=gt.0&discount_percentage=gte.10&sku=not.is.null&order=id&limit=60')
  const toy = toys.find(t => t.product_images.length > 1 && /^[\w-]{4,}$/.test(t.sku))
  if (!toy)
    throw new Error('в местной базе нет товара в наличии со скидкой от 10% и двумя фото')
  const price = `${money(toy.final_price ?? toy.price)} ₸`
  const percent = `−${Math.round(toy.discount_percentage)}%`
  answer.proof = toy.name.split(' ').slice(0, 2).join(' ')

  console.log('\n== чужому — нет')
  for (const [method, path] of [['GET', 'shelf'], ['POST', 'shelf'], ['POST', 'idea'], ['POST', 'look'], ['POST', 'learn'], ['POST', 'tour']]) {
    const { status } = await fetch(`${BASE}/api/admin/banner-studio/${path}`, { method, ...(method === 'POST' ? { headers: { 'content-type': 'application/json' }, body: '{}' } : {}) })
    check(status === 401 || status === 403, `${method} ${path} без входа: ${status}`)
  }

  const studio = await open('/admin/banner-studio')
  const { page, errors } = studio
  const phrase = page.locator('#studio-phrase')
  const poster = page.locator('[data-testid=studio-hero-l] .bp')

  console.log('\n== руками')
  {
    await pickToy(page, toy.sku)
    check(plain(await poster.locator('.bp__phrase').textContent()) === 'Ваша фраза', 'фразы нет — на её месте образец')
    await byHand(page)
    check(await button(page, 'На сайт').isDisabled(), 'без фразы на сайт не отправить')
    await phrase.fill('Гулять не надо')
    await page.waitForFunction(() => document.querySelector('[data-testid=studio-hero-l] .bp__phrase')?.textContent.includes('Гулять'))
    for (const id of ['hero-l', 'hero-s']) {
      const text = plain(await page.locator(`[data-testid=studio-${id}] .bp`).textContent())
      check(text.includes('Гулять') && text.includes(price) && text.includes(percent), `${id}: ${price} и ${percent} — как в базе`)
    }
    const sizes = {}
    for (const [name, id] of [['Карточка', 'card-m'], ['Пост', 'post'], ['Stories', 'story'], ['Листовка', 'print']]) {
      await place(page, name)
      await page.getByTestId(`studio-${id}`).waitFor()
      if (name === 'Карточка')
        check(await page.locator('[data-testid=studio-card-s] .bp').isVisible(), 'карточка — в двух видах')
      else
        sizes[name] = await download(page)
      check(name === 'Карточка' ? await button(page, 'На сайт').isVisible() : await button(page, 'На сайт').count() === 0, `${name}: ${name === 'Карточка' ? 'можно на сайт' : 'только скачать'}`)
    }
    check(sizes['Пост'].size === '1080×1080' && sizes.Stories.size === '1080×1920' && sizes['Листовка'].size === '1819×2551', `размеры картинок: ${Object.values(sizes).map(s => s.size).join(', ')}`)
    check(/^uhti-[a-z\d-]+-post\.png$/.test(sizes['Пост'].name), `имя файла: ${sizes['Пост'].name}`)
    await page.getByTestId('shelf-liked').getByText('Гулять не надо').waitFor()
    check(await page.getByTestId('shelf-liked').locator('li').count() === 1, 'фраза, что пошла в дело, — на полке, и один раз')
    await place(page, 'Слайд')
    await group(page, 'Вид')
    await button(page, 'Цена').click()
    await poster.locator('.bp__mark', { hasText: '₸' }).waitFor()
    check(plain(await poster.textContent()).split(price).length === 2, 'цена на наклейке — в подписи её уже нет')
    await button(page, 'Скидка').click()
    await poster.locator('.bp__mark', { hasText: '%' }).waitFor()
    await shot(page, 'rukami')
  }

  console.log('\n== на сайт и обратно')
  {
    // Своя фраза: по ней страж потом удаляет, а чужого баннера не заденет
    await group(page, 'Слова')
    await phrase.fill('Проба студии')
    await poster.locator('.bp__phrase', { hasText: 'Проба' }).waitFor()
    const shown = plain(await poster.textContent())
    await button(page, 'На сайт').click()
    await page.getByText('спрятанным — включите там').waitFor()
    const [row] = (await rest('banners?select=*&order=created_at.desc&limit=5')).filter(b => !before.has(b.id))
    check(row && !row.is_active && row.placement === 'homepage_hero' && row.product_id === toy.id, 'строка в базе есть, баннер спрятан')
    const saved = await files('banners', '', row.image_url)
    check(saved.length >= 2 && saved.every(f => new RegExp(`^${row.image_url}-\\d+\\.webp$`).test(f)), `файлы игрушки: ${saved.length}`)
    check(await rest('rpc/get_banner_cards', { key: ANON, method: 'POST', body: { p_placements: ['homepage_hero'] } }).then(l => !l.some(b => b.id === row.id)), 'покупатель спрятанный не видит')

    const list = await open('/admin/banners')
    const card = list.page.locator('[data-slot=card]', { has: list.page.locator('.bp__phrase', { hasText: 'Проба' }) })
    await card.waitFor()
    check(plain(await card.locator('.bp').first().textContent()) === shown, 'в «Баннерах» он такой же, как в студии')
    await shot(list.page, 'v-bannerah')
    await card.getByRole('button', { name: 'Удалить' }).click()
    await list.page.getByRole('alertdialog').getByRole('button', { name: 'Удалить' }).click()
    await list.page.waitForFunction(async () => !document.querySelector('[role=alertdialog]'))
    await list.page.waitForTimeout(700)
    check((await files('banners', '', row.image_url)).length === 0 && (await rest(`banners?select=id&id=eq.${row.id}`)).length === 0, 'удалили — ни строки, ни файлов')
    await list.ctx.close()
  }

  console.log('\n== робот')
  const variants = page.getByTestId('studio-variant')
  const pill = page.getByTestId('studio-pill')
  const library = page.getByTestId('studio-ideas')
  const card = id => library.locator(`[data-idea=${id}]`)
  await rest('ai_knowledge_rules', { method: 'POST', body: { kind: 'rule', text: RULE } })
  const done = () => page.waitForFunction(() => document.querySelector('#studio-wish')?.form.querySelector('[type=submit]').disabled === false, null, { timeout: 60000 })
  /** Идеи, которые показали модели. */
  const shown = text => [...text.matchAll(/^([a-z]+) — «/gm)].map(m => m[1])
  {
    // Первый взгляд: первый баннер вырезан грязно, у второго лупа мимо лица, у третьего наклейка
    // на лице, четвёртый — лучший. Со второго взгляда всё хорошо
    answer.looks = [
      { banners: [seen(1, { dirty: [1] }), seen(2, { face: { x: 640, y: 120 } }), seen(3, { sticker: 'hides' }), seen(4)], best: [4, 2, 1, 3] },
      { banners: [seen(1), seen(2), seen(3)], best: [1, 2, 3] },
    ]
    await page.locator('#studio-wish').fill('смешнее, для мальчика 5 лет')
    await button(page, 'Придумать три баннера').click()
    await variants.first().waitFor({ timeout: 60000 })
    await done()
    const phrases = (await variants.locator('p.font-medium').allTextContents()).map(plain)
    check(phrases.join(' ') === '«Каши мне. Ведро» «Мама, это мне?» «Сам пришёл, сам ушёл»', `на мольбертах — три лучших: ${phrases.join(' ')}`)
    check(plain(await pill.textContent()) === 'Три варианта готовы, в запасе ещё 1', `четвёртый ждёт: «${plain(await pill.textContent())}»`)
    const names = (await variants.locator('.sb-why b').allTextContents()).map(plain)
    check(names.join(' ') === 'Тень великана. Под лупой. Ровный цвет.', `идеи разные и названы: ${names.join(' ')}`)

    const [first, second] = [last('drafts'), last('picks')]
    check(first.text.includes(toy.name) && first.text.includes('смешнее, для мальчика 5 лет') && first.text.includes('фраза «Проба студии»'), 'автор видит карточку, просьбу и прежнюю фразу')
    check(first.text.includes(RULE), 'и правила владельца для текстов')
    const ideas = shown(first.text)
    const [sheet, samples] = [first.pictures.at(-1), first.pictures.slice(0, -1)]
    check(ideas.length > 20 && !ideas.includes('cubes') && samples.length === ideas.length && samples.every(p => p.media_type === 'image/webp'), `и библиотеку: идей на одну игрушку — ${ideas.length}, у каждой свой образец`)
    check(samples[ideas.indexOf('lens')].data === readFileSync('public/studio/ideas/lens.webp', 'base64'), 'образец — от той же идеи')
    check(sheet.media_type === 'image/jpeg' && sheet.data.length > 5000, 'и лист с фото')
    const offered = second.text.split('Баннеры автора:')[1] ?? ''
    check(offered.match(/^\d+\. /gm)?.length === 4 && offered.includes('shadow, «Тень великана»: «Каши мне. Ведро»') && offered.includes('Звук: «ВЖУХ»'), `негодное вычеркнула программа, редактору ушло: ${offered.match(/^\d+\. /gm)?.length}`)
    check(!JSON.stringify(second.body.messages).includes(`"proof"`) && !offered.includes(answer.proof) && !second.text.includes('О чём шутить'), 'редактор не видит, чем автор это объяснял и о чём просили шутить')
    check(shown(second.text).sort().join() === 'lens,plain,shadow,sound' && second.pictures.length === 5, 'ему показали только выбранные идеи')
    const looks = asked.filter(a => a.kind === 'banners')
    check(looks.length === 2 && looks[0].pictures.length === 4 && looks[1].pictures.length === 3, `робот посмотрел на ${looks.map(l => l.pictures.length).join(', потом на ')}`)
    check(looks[0].text.includes('Задумано: lens — «Под лупой»') && looks[0].text.includes('Фраза: «Мама, это мне?»'), 'и знал, что задумано')
    check([0, 1, 2].every(i => looks[0].pictures[i].data !== looks[1].pictures[i].data), 'исправил все три: вырезку, лупу и наклейку')
    check(await page.getByText('Вырезано неровно').count() === 0, 'и жалоб на них больше нет')
    check(/около \d+ ₸/.test(await page.getByText('Потрачено на этот баннер').textContent()), plain(await page.getByText('Потрачено на этот баннер').textContent()))
    await shot(page, 'robot')

    const bad = phrases[2].slice(1, -1)
    await variants.nth(2).getByRole('button', { name: 'Не то' }).click()
    await page.getByTestId('shelf-rejected').getByText(bad, { exact: true }).waitFor()
    const after = (await variants.locator('p.font-medium').allTextContents()).map(plain)
    check(after.join(' ') === '«Каши мне. Ведро» «Мама, это мне?» «Тише, я работаю»' && plain(await pill.textContent()) === 'Три варианта готовы', `«Не то» — «${bad}» ушла в «Больше не предлагать», на её месте запасной`)

    await variants.nth(1).getByRole('button', { name: 'Взять' }).click()
    await page.waitForFunction(() => /Мама/.test(document.querySelector('#studio-phrase')?.value ?? ''))
    const took = phrases[1].slice(1, -1)
    check(plain(await phrase.inputValue()) === took && plain(await poster.locator('.bp__phrase').textContent()).replace(/\s/g, '') === took.replace(/\s/g, ''), `«Взять» — на баннере «${took}»`)
    check(await poster.evaluate(el => getComputedStyle(el).backgroundColor) !== 'rgba(0, 0, 0, 0)', 'с цветом')
  }

  console.log('\n== библиотека идей')
  {
    const pick = name => library.getByRole('tab', { name, exact: true }).click()
    const off = async () => (await rest('ai_settings?select=value&key=eq.banner_phrases'))[0].value.off
    await library.scrollIntoViewIfNeeded()
    await page.waitForFunction(() => document.querySelectorAll('[data-testid=studio-idea][data-live=true]').length >= 5, null, { timeout: 30000 })
    /** Сколько разных красок на картинке: пустая — одна-две. */
    const paints = await card('city').locator('canvas').evaluate((canvas) => {
      const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
      const colors = new Set()
      for (let i = 0; i < data.length; i += 16)
        colors.add(`${data[i] >> 5} ${data[i + 1] >> 5} ${data[i + 2] >> 5}`)
      return colors.size
    })
    check(paints > 12, `на карточках — выбранная игрушка: красок ${paints}`)
    check(plain(await card('seesaw').textContent()).includes('Нужно ещё игрушек: 1') && await card('seesaw').getByRole('button', { name: 'Придумать фразы' }).isDisabled(), 'идее на двоих одной игрушки мало — так и сказано')
    await shot(page, 'biblioteka-idey')

    await card('shadow').getByRole('button', { name: 'Не предлагать идею «Тень великана»' }).click()
    await card('shadow').getByText('Робот её больше не предлагает').waitFor()
    check((await off()).join() === 'shadow', '«Не предлагать» — записано')

    // Робот приносит то же самое: всё это уже показывали или отвергли
    await button(page, 'Ещё три').click()
    await page.waitForTimeout(300)
    await done()
    const again = last('drafts')
    check(!shown(again.text).includes('shadow') && shown(again.text).includes('city'), 'и роботу её больше не показывают')
    check(again.text.includes('не предлагать: «Сам пришёл, сам ушёл»') && again.text.includes('«Мама, это мне?»'), 'об отказе и о показанном модель знает')
    check(/недавно показывали[^\n]*«Под лупой»/.test(again.text), 'и какие идеи были в прошлый раз — тоже')
    const problem = await page.getByRole('alert').allTextContents()
    check(problem.some(t => /Ни одна фраза не прошла/.test(t)), `повторы не показывает: ${plain(problem[0])}`)
    const [entry] = await rest('ai_agent_log?select=task,status,summary,details&order=id.desc&limit=1')
    check(entry?.task === 'banner_idea' && entry.status === 'done' && !entry.summary.includes('Гулять') && entry.details.sets.join() === 'shadow,lens,sound,plain', `в журнале: ${entry?.summary}`)

    await card('shadow').getByRole('button', { name: 'Вернуть идею «Тень великана»' }).click()
    await card('shadow').getByText('Театр теней').waitFor()
    check((await off()).length === 0, '«Вернуть» — снова в деле')

    await card('city').getByRole('button', { name: 'Взять' }).click()
    await page.waitForFunction(() => document.querySelector('[data-testid=studio-set][aria-pressed=true]')?.textContent.includes('Великан в городе'))
    await page.waitForFunction(() => [...document.querySelectorAll('[data-testid=studio-hero-l] .bp__sheet')].some(i => i.src.startsWith('blob:') && i.complete && i.naturalWidth > 100))
    const [wall, slide] = [await card('city').locator('.sb-shot').evaluate(el => getComputedStyle(el).backgroundColor), await poster.evaluate(el => getComputedStyle(el).backgroundColor)]
    check(wall === slide, `«Взять» — идея на баннере, того же цвета, что на карточке: ${slide}`)
    await group(page, 'Слова')
    check(plain(await phrase.inputValue()) === 'Мама, это мне?', 'фразу робота идея не трогает')
    await phrase.fill('')
    await group(page, 'Идея')
    await page.getByTestId('studio-set').filter({ hasText: 'Под лупой' }).click()
    await group(page, 'Слова')
    check(plain(await phrase.inputValue()) === 'Кто съел конфеты?', 'пустую заполняет образцом')

    answer.only = 'lens'
    answer.looks = [{ banners: [seen(1), seen(2), seen(3)], best: [1, 2, 3] }]
    await card('lens').getByRole('button', { name: 'Придумать фразы' }).click()
    await variants.first().waitFor({ timeout: 60000 })
    await done()
    const own = last('drafts')
    check(shown(own.text).join() === 'lens' && own.pictures.length === 2 && own.text.includes('Идею выбрал сам владелец: lens, «Под лупой»'), '«Придумать фразы» — робот видит только эту идею')
    const three = (await variants.locator('.sb-why b').allTextContents()).map(plain)
    check(three.length === 3 && three.every(name => name === 'Под лупой.'), `и все три варианта — с ней: ${(await variants.locator('p.font-medium').allTextContents()).map(plain).join(' ')}`)
    answer.only = ''
    await pick('Своё место')
    await card('plain').waitFor()
    check(await library.getByTestId('studio-idea').count() === 12, 'разделы библиотеки переключаются')
    await shot(page, 'odna-ideya')
  }

  console.log('\n== полка')
  {
    const shelf = page.getByRole('button', { name: 'Посмотреть у магазинов' })
    answer.pause = true
    await shelf.click()
    await page.getByTestId('shelf-found').waitFor()
    const tours = asked.filter(a => a.body.tools)
    check(tours.length === 2 && tours[1].body.messages.length === 2 && tours[1].body.messages[1].role === 'assistant', 'ответ прервался — продолжили с того же места')
    check(tours[0].body.tools[0].allowed_domains.includes('marwin.kz') && tours[0].text.includes('https://marwin.kz/'), 'ходит только по магазинам из списка')
    const found = page.getByTestId('shelf-found').locator('li')
    check(await found.count() === 1 && plain(await found.textContent()).includes('секрет с ребёнком'), 'принёс одну фразу с приёмом, пустую — нет')
    await found.getByRole('button', { name: 'Беру' }).click()
    await page.getByTestId('shelf-taken').waitFor()
    check(await page.getByTestId('shelf-found').count() === 0, '«Беру» — приём на полке')

    answer.pause = false
    await shelf.click()
    await page.getByText('Удачных фраз сейчас не нашлось').waitFor()
    check(await page.getByTestId('shelf-found').count() === 0, 'второй раз ту же не приносит')

    answer.closed = true
    await page.locator('#shelf-page').fill('sulpak.kz')
    await shelf.click()
    await page.getByText('магазин закрывает её от роботов').waitFor()
    check(last('phrases').body.tools[0].allowed_domains.join() === 'sulpak.kz,www.sulpak.kz', 'закрытую страницу так и называет')
    const calls = asked.length
    await page.locator('#shelf-page').fill('https://kaspi.kz/shop')
    await shelf.click()
    await page.getByText('На Kaspi робот не ходит').waitFor()
    check(asked.length === calls, 'на Kaspi не ходит вовсе')

    await page.locator('input[type=file][accept="image/*"]').last().setInputFiles({ name: 'banner.webp', mimeType: 'image/webp', buffer: photos[0] })
    await page.getByTestId('shelf-taken').getByText('обещание родителю').waitFor()
    check(await page.getByTestId('shelf-taken').locator('li').count() === 2, 'снимок чужого баннера — тоже приём')
    await page.getByTestId('shelf-scenes').getByText(LESSON).waitFor()
    await page.getByTestId('shelf-scenes').getByRole('button', { name: `Убрать с полки: ${LESSON}` }).click()
    await page.getByTestId('shelf-scenes').getByText(LESSON).waitFor({ state: 'detached' })
    check(true, 'и урок о постановке: лёг на полку, убрали — ушёл')
    await page.getByTestId('shelf-taken').getByRole('button', { name: 'Убрать с полки: Уснёт раньше вас' }).click()
    await page.waitForFunction(() => document.querySelectorAll('[data-testid=shelf-taken] li').length === 1)
    await shot(page, 'polka')
  }
  check(errors.length === 0, `консоль чистая${errors.length ? `: ${errors[0]}` : ''}`)
  await studio.ctx.close()

  console.log('\n== раздел и бренд')
  {
    const [section] = await rest('categories?select=id,name,products!inner(id)&products.stock_quantity=gt.0&products.is_active=eq.true&limit=1&order=id')
    const brand = (await rest('brands?select=id,name,logo_url,products!inner(id)&products.stock_quantity=gt.0&products.is_active=eq.true&logo_url=not.is.null&order=id')).sort((a, b) => b.products.length - a.products.length)[0]
    const { ctx, page, errors } = await open('/admin/banner-studio')
    // Список разделов придёт позже, чем начали печатать
    await ctx.route(/\/rest\/v1\/categories/, async (route) => {
      await new Promise(r => setTimeout(r, 900))
      await route.continue()
    })
    await button(page, 'Раздел').click()
    await page.getByText('Загружаем список').waitFor()
    await page.getByPlaceholder('Найти раздел').fill(section.name)
    await page.getByRole('option', { name: section.name }).first().click()
    await page.locator('[data-testid=studio-hero-l] .bp').waitFor()
    check(plain(await page.getByTestId('studio-subject').textContent()) === section.name, `раздел «${section.name}» нашёлся, хотя печатать начали до загрузки`)

    /** Сохранить карточкой и сверить её цифры с функцией базы. */
    const save = async (phrase, spot) => {
      await byHand(page)
      await page.locator('#studio-phrase').fill(phrase)
      await place(page, 'Карточка')
      const poster = page.locator('[data-testid=studio-card-m] .bp')
      await poster.waitFor()
      const shown = plain(await poster.textContent())
      await button(page, 'На сайт').click()
      await page.getByText('спрятанным — включите там').waitFor()
      const row = (await rest('banners?select=*&order=created_at.desc&limit=5')).find(b => !before.has(b.id) && b.title.replace(/\s+/g, ' ') === phrase)
      await rest(`banners?id=eq.${row.id}`, { method: 'PATCH', body: { is_active: true } })
      const card = (await rest('rpc/get_banner_cards', { key: ANON, method: 'POST', body: { p_placements: [spot] } })).find(b => b.id === row.id)
      check(row.placement === spot && card && shown.includes(money(card.min_price)) && shown.includes(String(card.product_count)), `${phrase}: ${card?.product_count} и ${card && money(card.min_price)} ₸ — как у функции базы`)
      return row
    }
    await save('Всё сразу', 'homepage_sections')

    await button(page, 'Сменить').click()
    await button(page, 'Бренд').click()
    await page.getByPlaceholder('Найти бренд').fill(brand.name)
    await page.getByRole('option', { name: brand.name, exact: true }).first().click()
    await page.waitForFunction(name => document.querySelector('[data-testid=studio-subject]')?.textContent.trim() === name, brand.name)
    await page.locator('[data-testid=studio-card-m] .bp__plate img').waitFor()
    check(await page.locator('[data-testid=studio-card-m] .bp__plate img').evaluate(img => img.decode().then(() => img.naturalWidth > 0)), 'на карточке бренда — его знак')
    await shot(page, 'brend')
    const row = await save('Свои в доме', 'homepage_brands')
    check(row.brand_id === brand.id && row.design.logo === `banners/${row.image_url}` && (await files('brand-logos', 'banners', row.image_url)).length === 1, 'знак без полей — отдельным файлом')

    // Сцена: робот ставит на «Дугу» две игрушки бренда
    answer.scene = true
    answer.looks = [{ banners: [seen(1)], best: [1] }]
    await button(page, 'Придумать три баннера').click()
    await page.getByTestId('studio-variant').first().waitFor({ timeout: 60000 })
    await page.waitForFunction(() => document.querySelector('#studio-wish')?.form.querySelector('[type=submit]').disabled === false, null, { timeout: 60000 })
    check(asked.findLast(a => a.kind === 'banners').text.includes('; 2 — '), 'на проверке робот знает, какие игрушки слева направо')
    await page.getByTestId('studio-variant').first().getByRole('button', { name: 'Взять' }).click()
    await place(page, 'Слайд')
    // Лист рисуется следом за раскладкой: до него на его месте пусто
    await page.waitForFunction(() => [...document.querySelectorAll('[data-testid=studio-hero-l] .bp__shot--l .bp__sheet, [data-testid=studio-hero-s] .bp__shot--s .bp__sheet')].filter(i => i.src.startsWith('blob:') && i.complete && i.naturalWidth > 100).length === 2)
    const paints = await page.locator('[data-testid=studio-hero-l] .bp__shot--l .bp__sheet').evaluate((img) => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 300, height: Math.round(300 * img.naturalHeight / img.naturalWidth) })
      const pen = canvas.getContext('2d')
      pen.drawImage(img, 0, 0, canvas.width, canvas.height)
      const { data } = pen.getImageData(0, 0, canvas.width, canvas.height)
      const colors = new Set()
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] > 200)
          colors.add(`${data[i] >> 6}${data[i + 1] >> 6}${data[i + 2] >> 6}`)
      }
      return colors.size
    })
    check(paints > 8, `на слайде видны и сцена, и игрушки: красок ${paints}`)
    for (const tab of ['Игрушка', 'Идея']) {
      await group(page, tab)
      const { gap, last } = await page.evaluate(() => {
        const box = s => document.querySelector(s).getBoundingClientRect()
        // Не поместилось — группа листается
        document.querySelector('.sb-panel .sb-group').scrollTo(0, 9999)
        const list = [...document.querySelectorAll('.sb-panel .sb-group > *')].at(-1).getBoundingClientRect()
        return { gap: Math.round(box('.sb-sheet').top - box('.sb-panel').bottom), last: Math.round(box('.sb-panel').bottom - list.bottom) }
      })
      check(gap >= 0 && last >= 0, `«${tab}»: панель настроек не заезжает под листок с пожеланием (просвет ${gap}), последняя строка видна`)
    }
    await shot(page, 'scena')
    await button(page, 'На сайт').click()
    await page.getByText('спрятанным — включите там').waitFor()
    const staged = (await rest('banners?select=*&order=created_at.desc&limit=5')).find(b => !before.has(b.id) && b.design?.stage)
    check(staged?.design.stage.set === 'arc' && staged.design.stage.toys.length === 1, 'в базе — сцена и вторая игрушка')
    const sheets = (await files('banners', '', staged.image_url)).sort()
    check(sheets.length === 6 && sheets.every(f => /-(?:l|s)-\d+\.webp$/.test(f)), `листы слайда: ${sheets.length}`)
    const onSale = async () => (await rest('rpc/get_banner_cards', { method: 'POST', body: { p_placements: ['homepage_hero'], p_all: true } })).find(b => b.id === staged.id).toy_on_sale
    const [mate] = await rest(`products?select=id,stock_quantity&id=eq.${staged.design.stage.toys[0]}`)
    check(await onSale() === true, 'обе в продаже — баннер показывать можно')
    await rest(`products?id=eq.${mate.id}`, { method: 'PATCH', body: { stock_quantity: 0 } })
    try {
      check(await onSale() === false, 'кончилась вторая — баннер прячется (миграция 20270101120000)')
    }
    finally {
      await rest(`products?id=eq.${mate.id}`, { method: 'PATCH', body: { stock_quantity: mate.stock_quantity } })
    }

    const list = await open('/admin/banners')
    const scene = list.page.locator('[data-slot=card]', { has: list.page.locator('.bp__sheet') }).filter({ hasText: plain(staged.title).split(' ')[0] }).first()
    await scene.getByRole('button', { name: 'Удалить' }).click()
    await list.page.getByRole('alertdialog').getByRole('button', { name: 'Удалить' }).click()
    await list.page.waitForFunction(() => !document.querySelector('[role=alertdialog]'))
    await list.page.waitForTimeout(700)
    check((await files('banners', '', staged.image_url)).length === 0, 'удалили баннер со сценой — все листы ушли')
    const item = list.page.locator('[data-slot=card]', { has: list.page.locator('.bp__phrase', { hasText: 'Свои' }) })
    await item.getByRole('button', { name: 'Удалить' }).click()
    await list.page.getByRole('alertdialog').getByRole('button', { name: 'Удалить' }).click()
    await list.page.waitForFunction(() => !document.querySelector('[role=alertdialog]'))
    await list.page.waitForTimeout(700)
    check((await files('brand-logos', 'banners', row.image_url)).length + (await files('banners', '', row.image_url)).length === 0, 'удалили — и знак удалился')
    await list.ctx.close()
    check(errors.length === 0, `консоль чистая${errors.length ? `: ${errors[0]}` : ''}`)
    await ctx.close()
  }

  console.log('\n== одна игрушка на сцене')
  {
    const { ctx, page, errors } = await open('/admin/banner-studio')
    await pickToy(page, toy.sku)
    await byHand(page)
    await group(page, 'Игрушка')
    const cut = name => page.getByTestId('studio-cut').filter({ hasText: name })
    await page.locator('.sb-own input').setInputFiles({ name: 's-pultom.webp', mimeType: 'image/webp', buffer: photos[4] })
    await cut('Без лишнего').waitFor()
    /** Какая вырезка на баннере и виден ли на нём пульт. */
    const look = async (name, green) => {
      await page.waitForFunction(({ name, green }) => {
        const toy = [...document.querySelectorAll('[data-testid=studio-hero-l] .bp__toy')].find(i => i.src.startsWith('blob:') && i.complete && i.naturalWidth > 100)
        if (!toy || document.querySelector('[data-testid=studio-cut][aria-pressed=true]')?.textContent.trim() !== name)
          return false
        const canvas = Object.assign(document.createElement('canvas'), { width: 400, height: Math.round(400 * toy.naturalHeight / toy.naturalWidth) })
        const pen = canvas.getContext('2d')
        pen.drawImage(toy, 0, 0, canvas.width, canvas.height)
        const { data } = pen.getImageData(0, 0, canvas.width, canvas.height)
        let seen = 0
        for (let i = 0; i < data.length; i += 4)
          seen += data[i + 1] > 170 && data[i] < 110 && data[i + 2] < 90 ? 1 : 0
        return green ? seen > 50 : seen === 0
      }, { name, green }, { timeout: 8000 })
      return true
    }
    const scene = async (name) => {
      await group(page, 'Идея')
      await page.getByTestId('studio-set').filter({ hasText: new RegExp(`^\\s*${name}`) }).click()
      await group(page, 'Игрушка')
    }
    check(await look('Быстрая', true).catch(() => false), 'на ровном цвете — как на фото, с пультом')
    await scene('Дуга')
    check(await look('Без лишнего', false).catch(() => false), 'на сцене — одна игрушка, пульта нет')
    await shot(page, 'bez-lishnego')
    await cut('Быстрая').click()
    check(await look('Быстрая', true).catch(() => false), 'захотел владелец с пультом — будет с пультом')
    await scene('Арка')
    check(await look('Быстрая', true).catch(() => false), 'и другая сцена его выбор не меняет')
    await cut('Без лишнего').click()
    await scene('Ровный цвет')
    check(await look('Быстрая', true).catch(() => false), 'вернулись на ровный цвет — снова как на фото')
    check(errors.length === 0, `консоль чистая${errors.length ? `: ${errors[0]}` : ''}`)
    await ctx.close()
  }

  console.log('\n== телефон')
  {
    const { ctx, page, errors } = await open('/admin/banner-studio', [390, 844])
    await pickToy(page, toy.sku)
    await byHand(page)
    await page.locator('#studio-phrase').fill('Гулять не надо')
    const wide = await page.evaluate(() => document.documentElement.scrollWidth)
    check(wide <= 390, `страница не шире экрана: ${wide}`)
    await shot(page, 'telefon')
    check(errors.length === 0, `консоль чистая${errors.length ? `: ${errors[0]}` : ''}`)
    await ctx.close()
  }

  console.log('\n== «Библиотека»')
  {
    const { ctx, page, errors } = await open('/admin/ai-knowledge')
    // Полка студии — десятая в «Библиотеке»
    await page.locator('[data-testid=library-plate][data-shelf=banners]').waitFor()
    await page.getByTestId('library-log').waitFor()
    check(!/Обход магазинов|чужого баннера|Баннер «/.test(await page.locator('main, #__nuxt').first().textContent()), 'дела «Дизайнера» не вытесняют роботов библиотеки')
    await shot(page, 'biblioteka')
    check(errors.length === 0, `консоль чистая${errors.length ? `: ${errors[0]}` : ''}`)
    await ctx.close()
  }
}
catch (error) {
  fails.push(error.message.split('\n')[0])
  console.error(error)
  for (const page of browser.contexts().flatMap(ctx => ctx.pages()))
    console.error('тосты:', await page.locator('[data-sonner-toast]').allTextContents().catch(() => []))
}
finally {
  for (const row of (await rest('banners?select=id,image_url')).filter(b => !before.has(b.id))) {
    for (const [bucket, prefix] of [['banners', ''], ['brand-logos', 'banners/']]) {
      const names = (await files(bucket, prefix.slice(0, -1), row.image_url)).map(f => `${prefix}${f}`)
      if (names.length)
        await fetch(`${SUPA}/storage/v1/object/${bucket}`, { method: 'DELETE', headers: H, body: JSON.stringify({ prefixes: names }) })
    }
    await rest(`banners?id=eq.${row.id}`, { method: 'DELETE' })
  }
  if (bucketMade)
    await fetch(`${SUPA}/storage/v1/bucket/brand-logos`, { method: 'DELETE', headers: H })
  await rest(`ai_knowledge_rules?text=eq.${encodeURIComponent(RULE)}`, { method: 'DELETE' })
  if (started) {
    psql(`DELETE FROM public.ai_usage_daily; DELETE FROM public.ai_agent_log WHERE task LIKE 'banner\\_%';
DELETE FROM vault.secrets WHERE name = 'ai_key_anthropic';
DELETE FROM public.ai_settings WHERE key = 'banner_phrases' OR key LIKE '%\\_lease';`)
  }
  stub.close()
  await browser.close()
}

console.log(fails.length ? `\nПровалов: ${fails.length}\n - ${fails.join('\n - ')}` : '\nВсё зелёное')
process.exit(fails.length ? 1 : 0)
