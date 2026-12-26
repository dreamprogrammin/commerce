/**
 * Страж: варианты товара в одной форме (14.12.2026, components/admin/products/ProductVariantsStrip.vue).
 * Владелец: «нужно добавить товар, а затем обратно войти в этот товар и добавить вариант. А я хочу,
 * чтобы в одной форме это было: сверху над картинками миниатюры…»
 *
 * Новый товар: 3D-ручка в 4 цветах через одну форму, у каждого цвета своё фото и остаток.
 * «Подтвердить варианты» — Описатель (заглушка Anthropic с задержкой, как на бою) пишет один
 * текст с цветами, он ложится в поля; цвета поменялись — «Переписать с новыми цветами».
 * «Завести 4 варианта» — 4 товара в одной группе с этим текстом, у покупателя 4 разные миниатюры.
 * Правка: «Применить ко всем вариантам» переносит цену; новая плитка без фото не сохраняется,
 * с фото — заводится пятым; текст Описателя на 5 цветов уходит всем; «Убрать из группы» работает.
 * Снимки ленты на 1366 и 390 — в SHOTS.
 *
 *   node check-admin-product-variants.mjs   (стенд на 3142 с AI_STUB_URL=http://127.0.0.1:8788, локальная база)
 */
import { Buffer } from 'node:buffer'
import { execFileSync } from 'node:child_process'
import http from 'node:http'
import process from 'node:process'
import { chromium } from 'playwright'

const BASE = 'http://localhost:3142'
const SUPA = 'http://127.0.0.1:54321'
const SERVICE = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU'
const DB_CONTAINER = 'supabase_db_gvsdevsvzgcivpphcuai'
const SHOTS = process.env.SHOTS ?? '/tmp/claude-1000/s/467612861016/scratchpad/shots'
const STAMP = Date.now()
const PASSWORD = 'ProbaPassword123!'
const AI_KEY = `sk-ant-probe-${STAMP}`
const NAME = `Ручка 3D пробная ${STAMP}`
// На бою Описатель пишет десятки секунд — форма не должна ни зависнуть, ни дёргать его снова
const WRITE_DELAY_MS = 5000
const H = { 'apikey': SERVICE, 'Authorization': `Bearer ${SERVICE}`, 'Content-Type': 'application/json' }

function psql(sql, vars = {}) {
  const args = ['exec', '-i', DB_CONTAINER, 'psql', '-U', 'postgres', '-X', '-q', '-At', '-F', '|', '-v', 'ON_ERROR_STOP=1']
  for (const [k, v] of Object.entries(vars))
    args.push('-v', `${k}=${v}`)
  return execFileSync('docker', args, { input: sql, encoding: 'utf8' }).trim()
}

const writes = []
const aiStub = http.createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://x')
  const send = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  const chunks = []
  req.on('data', c => chunks.push(c))
  req.on('end', async () => {
    if (req.method === 'GET' && pathname === '/nbk/rates_all.xml')
      return res.writeHead(404).end()
    if (req.headers['x-api-key'] !== AI_KEY)
      return send(401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } })
    if (req.method === 'GET' && pathname.startsWith('/v1/models/'))
      return send(200, { type: 'model', id: pathname.slice(11), display_name: 'Claude', created_at: '2026-01-01T00:00:00Z', capabilities: { image_input: { supported: true }, effort: { low: { supported: true } } } })
    if (req.method !== 'POST' || pathname !== '/v1/messages')
      return send(404, { type: 'error', error: { type: 'not_found_error', message: pathname } })
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
    const system = Array.isArray(body.system) ? body.system.map(b => b.text ?? '').join('\n') : String(body.system ?? '')
    const parts = Array.isArray(body.messages?.[0]?.content) ? body.messages[0].content : []
    const data = parts.find(b => b.type === 'text')?.text ?? ''
    const colors = /- Варианты: (.+?)\. Каждый/.exec(data)?.[1] ?? ''
    writes.push({ colors, image: parts.some(b => b.type === 'image'), form: system.includes('товар заводит владелец магазина'), at: Date.now() })
    await new Promise(r => setTimeout(r, WRITE_DELAY_MS))
    send(200, {
      id: `msg_${STAMP}_${writes.length}`,
      type: 'message',
      role: 'assistant',
      model: body.model,
      content: [{ type: 'text', text: JSON.stringify({
        name: 'Ручка 3D для рисования пластиком',
        description: `<h2>3D-ручка</h2><p>Пробный текст Описателя на группу: есть цвета ${colors}. Рисует объёмные фигуры пластиком PLA.</p>`,
        seo_description: `3D-ручка для рисования пластиком, цвета: ${colors}. Купить в Ухтышке с доставкой по Алматы.`,
        category: 0,
        brand: 0,
        new_brand: '',
      }) }],
      stop_reason: 'end_turn',
      stop_sequence: null,
      usage: { input_tokens: 3000, output_tokens: 700, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
    })
  })
})

const results = []
function check(ok, what) {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${what}`)
}

let userId = null
let started = false
const sp = s => (s ?? '').replace(/\s+/g, ' ').trim()

async function cleanup() {
  if (!started)
    return
  try {
    const ids = psql(`SELECT id FROM public.products WHERE name LIKE :'n';`, { n: `${NAME}%` }).split('\n').filter(Boolean)
    for (const id of ids) {
      const files = await fetch(`${SUPA}/storage/v1/object/list/product-images`, { method: 'POST', headers: H, body: JSON.stringify({ prefix: `products/${id}`, limit: 1000 }) }).then(r => r.json()).catch(() => [])
      const paths = Array.isArray(files) ? files.filter(f => f.id).map(f => `products/${id}/${f.name}`) : []
      if (paths.length)
        await fetch(`${SUPA}/storage/v1/object/product-images`, { method: 'DELETE', headers: H, body: JSON.stringify({ prefixes: paths }) })
    }
    psql(`DELETE FROM public.products WHERE name LIKE :'n';
DELETE FROM public.ai_usage_daily;
DELETE FROM public.product_search_volume;
DELETE FROM vault.secrets WHERE name = 'ai_key_anthropic';
DELETE FROM public.ai_settings WHERE key LIKE '%\\_lease';`, { n: `${NAME}%` })
    psql(`DELETE FROM public.ai_agent_log;`)
  }
  catch (e) {
    console.error('уборка:', e.message)
  }
  if (userId)
    await fetch(`${SUPA}/auth/v1/admin/users/${userId}`, { method: 'DELETE', headers: H }).catch(() => {})
}

/** Квадрат цвета — PNG из canvas страницы */
async function swatch(page, css) {
  const url = await page.evaluate((c) => {
    const cv = document.createElement('canvas')
    cv.width = 480
    cv.height = 480
    const g = cv.getContext('2d')
    g.fillStyle = c
    g.fillRect(0, 0, 480, 480)
    g.fillStyle = '#ffffff'
    g.fillRect(200, 60, 80, 360)
    return cv.toDataURL('image/png')
  }, css)
  return { name: `${css.replace('#', '')}.png`, mimeType: 'image/png', buffer: Buffer.from(url.split(',')[1], 'base64') }
}

function rows() {
  return psql(`SELECT p.id, p.name, coalesce(p.color_name, ''), p.stock_quantity, coalesce(p.model_group_id, ''), p.price, md5(coalesce(p.description, '')), coalesce(p.description, ''),
  (SELECT count(*) FROM public.product_images i WHERE i.product_id = p.id), coalesce((SELECT i.image_url FROM public.product_images i WHERE i.product_id = p.id ORDER BY i.display_order LIMIT 1), ''), p.slug
  FROM public.products p WHERE p.name LIKE :'n' ORDER BY p.created_at;`, { n: `${NAME}%` })
    .split('\n')
    .filter(Boolean)
    .map((l) => {
      const [id, name, color, stock, group, price, descMd5, desc, images, main, slug] = l.split('|')
      return { id, name, color, stock: Number(stock), group, price: Number(price), descMd5, desc, images: Number(images), main, slug }
    })
}

async function main() {
  if (psql(`SELECT (SELECT count(*) FROM public.ai_agent_log) + (SELECT count(*) FROM public.ai_usage_daily)
    + (SELECT count(*) FROM vault.secrets WHERE name LIKE 'ai\\_key\\_%') + (SELECT count(*) FROM public.ai_settings WHERE key NOT LIKE '%\\_lease');`) !== '0') {
    throw new Error('На локальной базе уже есть журнал агента, расход ИИ, ключи или настройки ИИ — страж их не трогает')
  }
  await new Promise(r => aiStub.listen(8788, '127.0.0.1', r))
  started = true
  psql(`SELECT vault.create_secret(:'k', 'ai_key_anthropic');`, { k: AI_KEY })
  const u = await (await fetch(`${SUPA}/auth/v1/admin/users`, { method: 'POST', headers: H, body: JSON.stringify({ email: `probe-variants-${STAMP}@example.test`, password: PASSWORD, email_confirm: true }) })).json()
  userId = u.id
  psql(`SELECT tgname AS t FROM pg_trigger WHERE tgrelid = 'public.profiles'::regclass AND tgfoid = 'public.protect_profile_role_update()'::regprocedure \\gset
BEGIN; ALTER TABLE public.profiles DISABLE TRIGGER :"t"; UPDATE public.profiles SET role = 'admin' WHERE id = :'u'; ALTER TABLE public.profiles ENABLE TRIGGER :"t"; COMMIT;`, { u: u.id })

  const browser = await chromium.launch()
  const errors = []
  try {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } })
    await ctx.addInitScript(() => localStorage.setItem('tg_modal_dismissed_at', String(Date.now())))
    const page = await ctx.newPage()
    page.on('pageerror', e => errors.push(`pageerror: ${e.message}`))
    page.on('console', (m) => {
      if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text()))
        errors.push(m.text())
    })
    await page.goto(`${BASE}/about`, { waitUntil: 'load' })
    await page.waitForFunction(() => document.querySelector('#__nuxt')?.__vue_app__)
    await page.evaluate(async ({ email, password }) => document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$nuxt.$supabase.client.auth.signInWithPassword({ email, password }), { email: `probe-variants-${STAMP}@example.test`, password: PASSWORD })

    const img = { red: await swatch(page, '#d62828'), blue: await swatch(page, '#1d4ed8'), green: await swatch(page, '#15803d'), yellow: await swatch(page, '#facc15'), black: await swatch(page, '#111111') }

    // ---------- нажатие до гидрации (14.12.2026) ----------
    // Админка рендерится на сервере: «+ Вариант» был виден раньше, чем страница ожила, и нажатие пропадало —
    // ни плитки, ни панели. Теперь до гидрации плитка выключена, и нажатие ждёт, пока страница оживёт
    await page.goto(`${BASE}/admin/products/new`, { waitUntil: 'commit' })
    await page.locator('[data-testid=variant-add]').waitFor({ state: 'attached', timeout: 30000 })
    const ssrAdd = await page.evaluate(() => {
      const b = document.querySelector('[data-testid=variant-add]')
      const n = document.querySelector('#__nuxt')?.__vue_app__?.config.globalProperties.$nuxt
      return { disabled: b?.disabled ?? null, hydrating: !n || n.isHydrating }
    })
    await page.click('[data-testid=variant-add]')
    await page.locator('[data-testid=variant-panel]').waitFor({ timeout: 10000 }).catch(() => {})
    const early = { panel: await page.locator('[data-testid=variant-panel]').count(), drafts: await page.locator('[data-testid=variant-tile][data-kind=draft]').count() }
    check((!ssrAdd.hydrating || ssrAdd.disabled === true) && early.panel === 1 && early.drafts === 1, `«+ Вариант» сразу после открытия — до гидрации выключен, нажатие не теряется: ${JSON.stringify({ ...ssrAdd, ...early })}`)

    // ---------- новый товар: 4 цвета одной формой ----------
    await page.goto(`${BASE}/admin/products/new`, { waitUntil: 'load' })
    const strip = page.locator('[data-testid=variants-strip]')
    await strip.waitFor({ timeout: 30000 })
    const stripAboveGallery = await page.evaluate(() => {
      const s = document.querySelector('[data-testid=variants-strip]')
      const drop = [...document.querySelectorAll('p')].find(p => p.textContent.trim() === 'Добавить фото')
      return !!s && !!drop && (s.compareDocumentPosition(drop) & Node.DOCUMENT_POSITION_FOLLOWING) > 0
    })
    check(stripAboveGallery, 'лента «Варианты» стоит над фото в форме нового товара')
    check(await page.getByText('Дублировать товар').count() === 0 && await page.locator('#model_group_id').count() === 0, 'старой кнопки «Дублировать товар» и поля группы в форме нет')

    await page.fill('#name', NAME)
    await page.fill('#price', '5990')
    await page.fill('#stock', '7')
    await page.locator('input[type=file][capture]').setInputFiles(img.red)
    await page.waitForFunction(() => document.querySelectorAll('[data-testid=variants-strip] [data-kind=current] img').length === 1, null, { timeout: 15000 })

    const panel = page.locator('[data-testid=variant-panel]')
    await page.click('[data-testid=variant-add]')
    check(await panel.getAttribute('data-kind') === 'current', '«+ Вариант» без цвета у товара — сначала просит цвет этого товара')
    await panel.locator('[data-testid=variant-color]').fill('красный')
    const addDraft = async (color, qty, file, open) => {
      if (open)
        await page.locator('[data-testid=variant-tile][data-kind=draft]').last().click()
      else
        await page.click('[data-testid=variant-add]')
      await panel.locator('[data-testid=variant-color]').fill(color)
      await panel.locator('[data-testid=variant-qty]').fill(String(qty))
      await panel.locator('[data-testid=variant-photo-input]').setInputFiles(file)
      await panel.locator('[data-testid=variant-photos] img').first().waitFor({ timeout: 15000 })
    }
    await addDraft('синий', 3, img.blue, true)
    await addDraft('зелёный', 4, img.green)
    await addDraft('жёлтый', 5, img.yellow)
    const labels = await page.locator('[data-testid=variant-tile]').evaluateAll(els => els.map(e => e.querySelector('.variant-tile__label')?.textContent.trim()))
    check(JSON.stringify(labels) === JSON.stringify(['красный', 'синий', 'зелёный', 'жёлтый']), `плитки: ${labels.join(', ')}`)
    const tileImgs = await page.locator('[data-testid=variant-tile][data-kind=draft] img').evaluateAll(els => els.map(e => e.src))
    check(tileImgs.length === 3 && new Set(tileImgs).size === 3, 'у каждой новой плитки своя миниатюра')
    // Выбранная плитка — рамкой основного цвета, и под курсором тоже
    await page.locator('[data-testid=variant-tile][data-kind=draft]').last().hover()
    const ring = await page.evaluate(() => {
      const probe = document.createElement('i')
      probe.style.color = 'var(--primary)'
      document.body.append(probe)
      const want = getComputedStyle(probe).color
      probe.remove()
      return { want, got: getComputedStyle(document.querySelector('.variant-tile--on')).borderTopColor }
    })
    check(ring.got === ring.want, `рамка выбранной плитки под курсором — основного цвета (${ring.got})`)
    await strip.screenshot({ path: `${SHOTS}/variants-strip-new-1366.png` })

    // Подтвердить — Описатель пишет один текст с цветами
    const confirm = page.locator('[data-testid=variants-confirm]')
    check(sp(await confirm.textContent()) === 'Подтвердить 4 варианта', `кнопка: «${sp(await confirm.textContent())}»`)
    await confirm.click()
    await page.locator('[data-testid=variants-confirm-note]', { hasText: 'пишет' }).waitFor({ timeout: 3000 })
    await page.locator('[data-testid=variants-confirm-note]', { hasText: 'Текст Описателя' }).waitFor({ timeout: WRITE_DELAY_MS + 15000 })
    check(writes.length === 1 && writes[0].colors === 'красный, синий, зелёный, жёлтый' && writes[0].image && writes[0].form, `Описателю ушли цвета «${writes[0]?.colors}», фото и данные формы`)
    const desc = await page.inputValue('#description')
    check(desc.includes('Пробный текст Описателя на группу'), 'текст лёг в «Описание»')
    check(await page.inputValue('#name') === NAME, 'вписанное название ИИ не затёр')
    check(await page.locator('[data-testid=ai-wrote][data-field=description]').isVisible() && await page.locator('[data-testid=ai-wrote][data-field=seo_description]').isVisible(), 'у описания и SEO — «Написал ИИ — проверьте»')

    // Цвета поменялись — сам не переписывает, предлагает
    await page.locator('[data-testid=variant-tile][data-kind=draft]').nth(1).click()
    await panel.locator('[data-testid=variant-color]').fill('голубой')
    await page.waitForTimeout(300)
    check(sp(await confirm.textContent()) === 'Переписать с новыми цветами' && writes.length === 1, 'цвет сменили — «Переписать с новыми цветами», без нового вызова')
    await panel.locator('[data-testid=variant-color]').fill('зелёный')
    await page.locator('[data-testid=variants-confirm-note]', { hasText: 'Текст Описателя' }).waitFor({ timeout: 3000 })
    check(await confirm.count() === 0, 'цвет вернули — текст снова «под эти цвета»')

    await page.getByRole('button', { name: 'Завести 4 варианта' }).click()
    await page.waitForURL(u => u.pathname === '/admin/products', { timeout: 60000 })
    let made = rows()
    check(made.length === 4, `заведено товаров: ${made.length}`)
    check(made.length === 4 && new Set(made.map(r => r.group)).size === 1 && made[0].group, 'все в одной группе вариаций')
    check(JSON.stringify(made.map(r => [r.color, r.stock])) === JSON.stringify([['Красный', 7], ['Синий', 3], ['Зелёный', 4], ['Жёлтый', 5]]), `цвета и остатки: ${made.map(r => `${r.color} ${r.stock}`).join(', ')}`)
    check(made.every(r => r.name === `${NAME}, ${r.color.toLowerCase()}`), 'названия — общее и цвет')
    check(new Set(made.map(r => r.descMd5)).size === 1 && made[0].desc.includes('Пробный текст Описателя'), 'текст Описателя — у всех вариантов')
    check(made.every(r => r.images === 1) && new Set(made.map(r => r.main)).size === 4, 'у каждого своё одно фото')
    const colorOpts = psql(`SELECT p.color_name || '=' || o.value FROM public.products p JOIN public.product_attribute_values v ON v.product_id = p.id JOIN public.attribute_options o ON o.id = v.option_id
      JOIN public.attributes a ON a.id = v.attribute_id AND a.slug = 'color' WHERE p.name LIKE :'n' ORDER BY p.created_at;`, { n: `${NAME}%` }).split('\n').filter(Boolean)
    check(colorOpts.length === 4 && colorOpts.every(c => c.split('=')[0] === c.split('=')[1]), `«Цвет» у вариантов: ${colorOpts.join(', ')}`)
    // Открытая админка сама запускает команду знаний — её записи не наши
    const log = psql(`SELECT task || ':' || status || ':' || (cost_usd > 0)::text FROM public.ai_agent_log WHERE task LIKE 'buy\\_%' ORDER BY id;`)
    check(log === 'buy_group:done:true', `расход — в журнале закупа: ${log}`)

    // У покупателя — 4 разные миниатюры
    const buyer = await browser.newPage({ viewport: { width: 1366, height: 900 } })
    await buyer.goto(`${BASE}/catalog/products/${made[0].slug}`, { waitUntil: 'load' })
    await buyer.locator('.pdp-variant').first().scrollIntoViewIfNeeded()
    await buyer.waitForTimeout(1500)
    const thumbs = await buyer.locator('.pdp-variant').evaluateAll(els => els.map(e => e.querySelector('img')?.getAttribute('src') ?? ''))
    const paths = thumbs.map(s => s.replace(/\?.*$/, '').replace(/^.*\/products\//, ''))
    check(thumbs.length === 4 && new Set(paths).size === 4 && paths.every(Boolean), `у покупателя миниатюр: ${thumbs.length}, разных: ${new Set(paths).size}`)
    await buyer.close()

    // ---------- правка: общие поля всем, пятый цвет, текст на группу, убрать из группы ----------
    const red = made[0]
    await page.goto(`${BASE}/admin/products/${red.id}`, { waitUntil: 'load' })
    await page.locator('[data-testid=variant-tile][data-kind=member]').nth(2).waitFor({ timeout: 30000 })
    const memberLabels = await page.locator('[data-testid=variant-tile][data-kind=member] .variant-tile__label').allTextContents()
    check(JSON.stringify(memberLabels.map(sp).sort()) === JSON.stringify(['Жёлтый', 'Зелёный', 'Синий']), `в правке — заведённые варианты: ${memberLabels.join(', ')}`)
    check(sp(await page.locator('[data-testid=variant-tile][data-kind=current] .variant-tile__label').textContent()) === 'Красный', 'плитка этого товара — его цвет')
    await page.fill('#price', '6490')
    await page.locator('[data-testid=variants-apply-all] button[role=checkbox]').click()
    await page.getByRole('button', { name: 'Сохранить изменения' }).click()
    await page.locator('[data-sonner-toast]', { hasText: 'Общие поля перенесены на 3 варианта' }).waitFor({ timeout: 30000 })
    made = rows()
    check(made.every(r => r.price === 6490) && made.every(r => r.name === `${NAME}, ${r.color.toLowerCase()}`), 'цена ушла всем вариантам, названия свои')

    await page.click('[data-testid=variant-add]')
    await panel.locator('[data-testid=variant-color]').fill('чёрный')
    await panel.locator('[data-testid=variant-qty]').fill('2')
    await page.getByRole('button', { name: 'Сохранить изменения' }).click()
    await page.locator('[data-sonner-toast]', { hasText: 'Не сохранено' }).waitFor({ timeout: 10000 })
    check(sp(await page.locator('[data-sonner-toast]', { hasText: 'Не сохранено' }).textContent()).includes('Добавьте фото варианту «чёрный»') && rows().length === 4, 'новый вариант без фото в правке не сохраняется — и ничего не записано')
    await panel.locator('[data-testid=variant-photo-input]').setInputFiles(img.black)
    await panel.locator('[data-testid=variant-photos] img').first().waitFor({ timeout: 15000 })
    await confirm.click()
    await page.locator('[data-testid=variants-confirm-note]', { hasText: 'Текст Описателя' }).waitFor({ timeout: WRITE_DELAY_MS + 15000 })
    check(writes.length === 2 && writes[1].colors.split(', ').length === 5 && writes[1].colors.includes('чёрный'), `в правке Описатель писал на 5 цветов: ${writes[1]?.colors}`)
    check((await page.inputValue('#description')).includes('чёрный') && await page.inputValue('#name') === red.name, 'в правке текст лёг в описание, название варианта не тронуто')
    check(await page.locator('[data-testid=variants-apply-all] button[role=checkbox]').getAttribute('data-state') === 'checked', '«Применить ко всем» после текста на группу стоит')
    await page.getByRole('button', { name: 'Сохранить изменения' }).click()
    await page.locator('[data-sonner-toast]', { hasText: 'Заведены варианты: чёрный' }).waitFor({ timeout: 30000 })
    made = rows()
    check(made.length === 5 && new Set(made.map(r => r.group)).size === 1, `в группе ${made.length} товаров`)
    check(new Set(made.map(r => r.descMd5)).size === 1 && made[0].desc.includes('чёрный'), 'текст на 5 цветов — у всех пяти')
    const black = made.find(r => r.color === 'Чёрный')
    check(black?.images === 1 && black.stock === 2 && black.price === 6490, 'чёрный — со своим фото, остатком и общей ценой')
    await page.locator('[data-testid=variant-tile][data-kind=member]').nth(3).waitFor({ timeout: 15000 })

    await page.setViewportSize({ width: 390, height: 844 })
    // Миниатюры грузятся лениво — после сохранения страница прокручена вниз
    await strip.scrollIntoViewIfNeeded()
    // Видимые в ленте — загружены; за правым краем ленивые ждут прокрутки
    const visibleMembers = () => [...document.querySelectorAll('[data-testid=variant-tile][data-kind=member]')]
      .filter(t => t.getBoundingClientRect().right <= document.documentElement.clientWidth)
      .map(t => [...t.querySelectorAll('img')].some(i => !i.src.startsWith('data:') && i.complete && i.naturalWidth > 0))
    await page.waitForFunction(`(${visibleMembers})().length >= 2 && (${visibleMembers})().every(Boolean)`, null, { timeout: 15000 }).catch(() => {})
    const shown = await page.evaluate(`(${visibleMembers})()`)
    check(shown.length >= 2 && shown.every(Boolean), `видимые на 390 миниатюры заведённых загрузились: ${shown.filter(Boolean).length} из ${shown.length}`)
    await page.waitForTimeout(600)
    const fits = await strip.evaluate(s => s.getBoundingClientRect().right <= document.documentElement.clientWidth + 1)
    check(fits, 'лента на 390 не вылезает за экран')
    await strip.screenshot({ path: `${SHOTS}/variants-strip-edit-390.png` })
    await page.setViewportSize({ width: 1366, height: 900 })

    page.once('dialog', d => d.accept())
    await page.locator('li', { has: page.locator('[data-kind=member]', { hasText: 'Жёлтый' }) }).locator('[data-testid=variant-ungroup]').click()
    await page.locator('[data-sonner-toast]', { hasText: 'убран из группы' }).waitFor({ timeout: 15000 })
    made = rows()
    const yellow = made.find(r => r.color === 'Жёлтый')
    check(yellow?.group === '' && made.filter(r => r.group).length === 4, 'жёлтый убран из группы, остальные четыре в ней')
    check(await page.locator('[data-testid=variant-tile][data-kind=member]').count() === 3, 'в ленте осталось три заведённых варианта')
    await strip.screenshot({ path: `${SHOTS}/variants-strip-edit-1366.png` })

    // ---------- Описатель в самой форме (24.12.2026) ----------
    const card = page.locator('[data-testid=describer-card]')
    const write = card.locator('[data-testid=describer-write]')
    const before = writes.length
    await page.waitForLoadState('networkidle').catch(() => {})
    const slug = await page.inputValue('#slug')
    check(await card.count() === 1 && await write.isEnabled() && writes.length === before, 'в правке Описатель стоит в форме и ждёт кнопки')
    await card.locator('[data-testid=describer-show-brief]').click()
    await card.locator('[data-testid=describer-brief-line]').first().waitFor({ timeout: 15000 })
    check(sp(await card.locator('[data-who=reader]').textContent()).includes('Поста нет, беру из формы') && writes.length === before, '«Что мне передали» — без вызова модели')
    await card.screenshot({ path: `${SHOTS}/describer-card-edit-1366.png` })
    await write.click()
    await card.locator('[data-testid=describer-filled]').waitFor({ timeout: WRITE_DELAY_MS + 15000 })
    check(writes.length === before + 1 && writes.at(-1).colors === '' && writes.at(-1).form && writes.at(-1).image, 'по кнопке — один текст, без вариантов, с фото из формы')
    check(sp(await card.locator('[data-testid=describer-filled]').textContent()) === 'Подставлено в форму: описание, SEO-описание.', `раздел и бренд заведённого не тронуты: ${sp(await card.locator('[data-testid=describer-filled]').textContent())}`)
    check(await page.inputValue('#name') === red.name, 'название не затёрто — предложено кнопкой')
    await card.screenshot({ path: `${SHOTS}/describer-card-edit-done-1366.png` })
    await card.locator('[data-field=name] button').click()
    check(await page.inputValue('#name') === 'Ручка 3D для рисования пластиком' && await page.inputValue('#slug') === slug, '«Подставить» название — адрес товара прежний')

    await page.goto(`${BASE}/admin/products/new`, { waitUntil: 'load' })
    await write.waitFor({ timeout: 30000 })
    await page.waitForLoadState('networkidle').catch(() => {})
    check(await write.isDisabled(), 'новый товар без названия — кнопка ждёт')
    await page.fill('#name', NAME)
    check(await write.isEnabled(), 'название вписано — можно писать')
    await write.click()
    await card.locator('[data-testid=describer-filled]').waitFor({ timeout: WRITE_DELAY_MS + 15000 })
    check(await page.inputValue('#name') === NAME && (await page.inputValue('#description')).includes('Пробный текст'), 'новый товар: описание легло, вписанное название на месте')
    await page.setViewportSize({ width: 390, height: 844 })
    check(await card.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && document.documentElement.scrollWidth <= window.innerWidth), 'карточка на 390 помещается')
    await card.screenshot({ path: `${SHOTS}/describer-card-new-390.png` })
    const forms = psql(`SELECT count(*) || ':' || coalesce(sum(cost_usd), 0)::numeric::int FROM public.ai_agent_log WHERE task = 'buy_form' AND status = 'done';`)
    check(forms === '2:0', `в журнале два текста по кнопке, без цены закупа: ${forms}`)
    check(errors.length === 0, `ошибок в консоли: ${errors.length}${errors.length ? ` — ${errors.slice(0, 3).join(' | ')}` : ''}`)
  }
  finally {
    await browser.close()
  }
}

try {
  await main()
}
catch (e) {
  results.push(false)
  console.error('✗ сбой:', e.message)
}
finally {
  await cleanup()
  aiStub.close()
}
const failed = results.filter(r => !r).length
console.log(failed ? `\nНЕ ПРОШЛО: ${failed} из ${results.length}` : `\nВсё прошло: ${results.length}`)
process.exit(failed ? 1 : 0)
