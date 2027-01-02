/**
 * Страж баннеров главной (29.12.2026, под листающиеся слайдеры — 02.01.2027):
 * верхний слайдер, разделы внутри «Популярных категорий», бренды внутри
 * «Популярных брендов» и раздел «Баннеры» в админке. Как слайдеры листаются,
 * проверяет `check-home-slider.mjs`.
 *
 * Баннер рисует сам сайт, картинкой остаётся только игрушка — поэтому главное
 * здесь: цена, скидка и число товаров на баннере те же, что в базе, и баннер
 * без товара прячется сам.
 *  1) цены, наклейки и ссылки баннеров против базы. С сервера приходят все
 *     баннеры, а игрушка — только у первого слайда: остальное отняло бы сеть у
 *     скриптов и у товаров;
 *  2) 390, 768, 1024 и 1440: шрифт свой, строки не вылезли, наклейка и игрушка
 *     не лежат на словах, цена не под игрушкой, страница не шире экрана, консоль
 *     чистая, точки слайдера видны (до 29.12 на компьютере их закрывал белый
 *     лист), а на компьютере ещё и нажимаются;
 *  3) кончилась игрушка с картинки — баннера нет; вернулась — есть;
 *  4) админка: включить, переставить, поправить слова (длинная фраза — мельче
 *     буквы), удалить — только после вопроса; так же удаляются и слайды;
 *  5) миграции в базе нет — главная жива, баннеров нет, ошибок нет.
 *
 * Правит только местную базу и возвращает всё как было.
 *
 *   node check-home-banners.mjs --base=http://localhost:3142 [--shots=<папка>]
 */
import { execFileSync } from 'node:child_process'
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
const PASSWORD = 'ProbaPassword123!'
const PLACES = ['homepage_hero', 'homepage_sections', 'homepage_brands']
const PROBE = 'Проба удаления слайда'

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
    headers: { 'apikey': key, 'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json', ...(prefer ? { Prefer: prefer } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  if (!res.ok)
    throw new Error(`${method} ${path.split('?')[0]}: ${res.status} ${text.slice(0, 200)}`)
  return text ? JSON.parse(text) : null
}
function cards(key) {
  return rest('rpc/get_banner_cards', { key, method: 'POST', body: { p_placements: PLACES } })
}
function psql(sql) {
  execFileSync('docker', ['exec', '-i', DB_CONTAINER, 'psql', '-U', 'postgres', '-q', '-v', 'ON_ERROR_STOP=1'], { input: sql })
}
const plain = s => (s ?? '').replace(/\s+/g, ' ').trim()
const money = n => Math.round(n).toLocaleString('ru-RU').replace(/\s/g, ' ')

const browser = await chromium.launch()
async function open(size, { path = '/', cookies, ...options } = {}) {
  const [width, height] = size
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', ...options })
  if (cookies)
    await ctx.addCookies(cookies)
  const page = await ctx.newPage()
  // Вошедшему без Telegram через пару секунд предлагают бота — окно легло бы поверх кнопок
  await page.addInitScript(() => localStorage.setItem('tg_modal_dismissed_at', String(Date.now())))
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => /error/.test(m.type()) && !/Failed to load resource/.test(m.text()) && errors.push(m.text()))
  page.on('console', m => /hydrat/i.test(m.text()) && errors.push(m.text()))
  const res = await page.goto(`${BASE}${path}`, { waitUntil: 'load' })
  return { ctx, page, errors, status: res.status() }
}
/** Игрушки вставляются незадолго до показа: пролистать каждый слайдер до конца — и он снова на первом. */
async function drawAll(page) {
  for (const slider of await page.locator('.bs').all()) {
    await slider.scrollIntoViewIfNeeded()
    const count = await slider.locator('.bs__slide').count()
    for (let i = 1; i <= count; i++) {
      await slider.locator('.bs__rail').press('ArrowRight')
      await slider.locator(`.bs__dot--on[data-dot="${i % count}"]`).waitFor()
    }
  }
  await page.waitForFunction(() => {
    const toys = [...document.querySelectorAll('.bp__toy')]
    return toys.length === document.querySelectorAll('.bp').length && toys.every(i => i.complete && i.naturalWidth)
  })
}
async function shot(page, name, locator) {
  if (SHOTS)
    await (locator ?? page).screenshot({ path: `${SHOTS}/${name}.jpg`, type: 'jpeg', quality: 86 })
}

/** Что написано на каждом баннере страницы. */
function readPosters(page) {
  return page.$$eval('a.bp', list => list.map(a => ({
    hero: a.classList.contains('bp--hero'),
    href: a.getAttribute('href'),
    phrase: a.querySelector('.bp__phrase')?.textContent,
    text: a.textContent,
    sticker: a.querySelector('.bp__mark')?.textContent ?? '',
    toy: a.querySelector('.bp__toy')?.getAttribute('src') ?? '',
    logo: a.querySelector('.bp__plate img')?.getAttribute('alt') ?? '',
    loading: a.querySelector('.bp__toy')?.getAttribute('loading') ?? '',
    y: a.getBoundingClientRect().top,
  })))
}

const saved = await rest(`banners?select=*&placement=in.(${PLACES})&order=id`)
const [toy] = await rest('products?select=id,stock_quantity&sku=eq.8213')
let hidden = false

try {
  if (saved.length < 7 || !toy)
    throw new Error('в местной базе нет семи баннеров или товара 8213 — примените миграцию home_banners и заведите товар')
  await rest(`banners?placement=in.(${PLACES})`, { method: 'PATCH', body: { is_active: true } })
  const rows = await cards(ANON)

  console.log('\n== разметка с сервера')
  {
    const { ctx, page, status } = await open([1440, 900], { javaScriptEnabled: false })
    const posters = await readPosters(page)
    check(status === 200 && posters.length === rows.length, `с сервера — все баннеры: ${posters.length}`)
    for (const row of rows) {
      const p = posters.find(x => x.phrase === row.phrase)
      const from = row.min_price === row.max_price ? '' : 'от '
      const price = `${from}${money(row.min_price)} ₸`
      const off = Math.round(row.max_discount)
      const sticker = off < 10 ? '' : `ух ты!${row.min_discount === row.max_discount ? '' : ' до'}−${off}%`
      check(p?.href === (row.cta_link || row.target_href) && plain(p?.text).includes(price) && plain(p?.sticker) === sticker, `«${plain(row.phrase)}»: ${price}, «${sticker}», ведёт на ${p?.href?.slice(0, 40)}`)
    }
    const homes = await page.$$eval('.bs--card', list => list.map(el => el.closest('.hs')?.querySelector('h2')?.textContent.trim()))
    check(homes.join() === 'Популярные категории,Популярные бренды', `слайдеры стоят в своих блоках: ${homes}`)
    check(posters[0]?.hero && posters[0].toy && posters[0].loading === 'eager' && posters.slice(1).every(p => !p.toy), 'игрушка с сервера — только у первого слайда, без отсрочки')
    const logos = posters.filter(p => !p.hero).slice(2).map(p => p.logo)
    check(logos.length === 2 && logos.every(Boolean), `имя бренда есть в тексте ссылки: ${logos}`)
    await ctx.close()
  }

  await Promise.all([[390, 844], [768, 1024], [1024, 768], [1440, 900]].map(async (size) => {
    const { ctx, page, errors } = await open(size, { deviceScaleFactor: 1 })
    const w = size[0]
    const say = []
    const verdict = (ok, text) => say.push([ok, `${w}: ${text}`])
    await drawAll(page)

    const looks = await page.$$eval('.bp', list => list.map((a) => {
      const box = a.querySelector('.bp__stage').getBoundingClientRect()
      const phrase = a.querySelector('.bp__phrase')
      // Рамка строки выше самих букв — берём по высоте строки
      const linesOf = (el) => {
        if (!el)
          return []
        const range = document.createRange()
        range.selectNodeContents(el)
        const px = Number.parseFloat(getComputedStyle(el).fontSize)
        return [...range.getClientRects()].map((r) => {
          const pad = (r.height - px * 1.03) / 2
          return new DOMRect(r.left, r.top + pad, r.width, r.height - pad * 2)
        })
      }
      const lines = linesOf(phrase)
      const words = [...lines, ...linesOf(a.querySelector('.bp__label'))]
      const rect = s => a.querySelector(s)?.getBoundingClientRect()
      const mark = rect('.bp__mark')
      const pill = rect('.bp__pill')
      const image = rect('.bp__toy')
      const onSticker = (r) => {
        if (!mark || !r)
          return false
        const x = mark.left + mark.width / 2
        const y = mark.top + mark.height / 2
        return Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom)) < mark.width / 2
      }
      // Пустой угол картинки словам не мешает: считаем непрозрачные точки, с запасом 8px
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const paint = canvas.getContext('2d', { willReadFrequently: true })
      paint.drawImage(a.querySelector('.bp__toy'), 0, 0, image.width, image.height)
      const onToy = (r) => {
        const x = Math.max(r.left, image.left)
        const y = Math.max(r.top, image.top)
        const w = Math.min(r.right + 8, image.right) - x
        const h = Math.min(r.bottom, image.bottom) - y
        return w >= 1 && h >= 1 && paint.getImageData(x - image.left, y - image.top, w, h).data.some((v, i) => i % 4 === 3 && v > 120)
      }
      const small = a.querySelector('.bp__mark small')
      return {
        name: phrase.textContent.replace('\n', ' '),
        font: getComputedStyle(phrase).fontFamily,
        label: a.querySelector('.bp__label') ? Number.parseFloat(getComputedStyle(a.querySelector('.bp__label')).fontSize) : 99,
        out: lines.some(r => r.left < box.left - 1 || r.right > box.right + 1 || r.top < box.top - 1),
        covered: words.some(onSticker) || onSticker(pill) || onSticker(rect('.bp__plate')),
        priceUnderToy: !!pill && pill.right > image.left && pill.left < image.right,
        underToy: a.classList.contains('bp--hero') && words.some(onToy),
        stickerOut: !!mark && (mark.right > a.getBoundingClientRect().right + 1 && a.classList.contains('bp--hero')),
        wordOut: !!small && small.scrollWidth > mark.width * 0.9,
      }
    }))
    verdict(await page.evaluate(() => [...document.fonts].some(f => /Onest Poster/.test(f.family) && f.status === 'loaded')) && looks.every(l => /Onest Poster/.test(l.font)), 'шрифт баннеров загружен')
    for (const [bad, text] of [['out', 'слова вылезли'], ['covered', 'наклейка на словах'], ['priceUnderToy', 'цена под игрушкой'], ['underToy', 'слова под игрушкой'], ['stickerOut', 'наклейка за краем'], ['wordOut', 'слово не влезло в наклейку']]) {
      const names = looks.filter(l => l[bad]).map(l => l.name)
      verdict(!names.length, names.length ? `${text}: ${names}` : `не бывает «${text}»`)
    }
    verdict(looks.every(l => l.label >= 19), `подпись слайда не мельче 19px: ${Math.min(...looks.map(l => l.label))}`)
    verdict(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'страница не шире экрана')

    await page.evaluate(() => scrollTo(0, 0))
    // Точка — это 8px внизу своего поля; ниже начинается белый лист
    const dots = await page.$$eval('.bs--hero .bs__dot', list => list.map((el) => {
      const r = el.getBoundingClientRect()
      const bottom = r.bottom - Number.parseFloat(getComputedStyle(el).paddingBottom)
      return {
        seen: r.width > 0 && bottom - 8 >= 0 && bottom <= document.querySelector('.home-content').getBoundingClientRect().top,
        pressed: el.contains(document.elementFromPoint(r.left + r.width / 2, bottom - 4)),
      }
    }))
    verdict(dots.length === 3 && dots.every(d => d.seen), 'точки верхнего слайдера видны над белым листом')
    if (w >= 1024)
      verdict(dots.every(d => d.pressed), 'и нажимаются')
    if (SHOTS) {
      const hero = page.locator('.bs--hero .bs__rail')
      for (let i = 0; i < 3; i++) {
        await shot(page, `hero-${w}-${i + 1}`)
        await hero.press('ArrowRight')
        await page.waitForTimeout(150)
      }
      for (const [i, card] of (await page.locator('.bs--card').all()).entries())
        await shot(page, `cards-${w}-${i + 1}`, card)
    }
    verdict(!errors.length, `консоль чистая${errors.length ? `: ${errors[0].slice(0, 160)}` : ''}`)
    await ctx.close()
    console.log(`\n== ${size.join('×')}`)
    say.forEach(([ok, text]) => check(ok, text))
  }))

  console.log('\n== игрушка кончилась')
  {
    const phrases = async () => {
      const { ctx, page } = await open([390, 844], { javaScriptEnabled: false, path: `/?proba=${Date.now()}` })
      const list = (await readPosters(page)).map(p => plain(p.phrase))
      await ctx.close()
      return list
    }
    await rest(`products?id=eq.${toy.id}`, { method: 'PATCH', body: { stock_quantity: 0 } })
    const without = await phrases()
    check(without[0] === 'Накорми меня!' && without.length === rows.length - 1, 'нет товара — нет баннера, первым встал следующий')
    await rest(`products?id=eq.${toy.id}`, { method: 'PATCH', body: { stock_quantity: toy.stock_quantity } })
    check((await phrases())[0] === 'Гулять не надо', 'товар вернулся — баннер снова первый')
  }

  console.log('\n== админка')
  const [profile] = await rest('profiles?select=id&role=eq.admin&limit=1')
  const user = await (await fetch(`${SUPA}/auth/v1/admin/users/${profile.id}`, {
    method: 'PUT',
    headers: { 'apikey': SERVICE, 'Authorization': `Bearer ${SERVICE}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: PASSWORD }),
  })).json()
  const list = []
  // storageKey — как в nuxt.config.ts (supabase.clientOptions.auth)
  const ssr = createServerClient(SUPA, ANON, { auth: { storageKey: 'supabase-auth-token' }, cookies: { getAll: () => [], setAll: l => list.push(...l) } })
  await ssr.auth.signInWithPassword({ email: user.email, password: PASSWORD })
  const cookies = [...list, ...list.map(c => ({ ...c, name: c.name.replace('supabase-auth-token', 'sb-127-auth-token') }))]
    .map(c => ({ name: c.name, value: c.value, domain: new URL(BASE).hostname, path: '/' }))
  {
    const { ctx, page, errors } = await open([1366, 900], { path: '/admin/banners', cookies })
    const place = id => page.getByTestId(id).getByTestId('banner')
    await place('homepage_hero').first().waitFor({ timeout: 15000 })
    check(await place('homepage_hero').count() === 3 && await place('homepage_sections').count() === 2 && await place('homepage_brands').count() === 2, 'три места: 3, 2 и 2 баннера')
    check(await page.getByText('На главной', { exact: true }).count() === 7, 'у всех «На главной»')
    const previews = await page.$$eval('.screen', l => l.map(s => ({ scale: new DOMMatrix(getComputedStyle(s).transform).a, w: s.parentElement.clientWidth, real: s.offsetWidth })))
    check(previews.length === 14 && previews.every(p => p.scale > 0.05 && Math.abs(p.w - p.real * p.scale) < 1), 'у каждого — вид на компьютере и на телефоне')
    await shot(page, 'admin-1366')

    const db = async phrase => (await rest(`banners?select=id,is_active,display_order,title,description,design&title=eq.${encodeURIComponent(phrase)}`))[0]
    const ship = place('homepage_sections').first()
    const saved = page.waitForResponse(r => /\/rest\/v1\/banners/.test(r.url()) && r.request().method() === 'PATCH')
    await ship.getByLabel('Показывать').click()
    await saved
    await ship.getByText('Спрятан', { exact: true }).waitFor()
    check((await db('Мама,\nне наступи!')).is_active === false, 'выключили — спрятан')

    await ship.getByLabel('Опустить ниже').click()
    await page.waitForFunction(() => /Роботы/.test(document.querySelector('[data-testid=homepage_sections] [data-testid=banner]').textContent))
    check((await db('Мама,\nне наступи!')).display_order === 2, 'опустили ниже — второй')

    await place('homepage_sections').nth(1).getByRole('button', { name: 'Изменить' }).click()
    const dialog = page.getByRole('dialog')
    const size = () => dialog.locator('.bp__phrase').first().evaluate(el => Number.parseFloat(getComputedStyle(el).fontSize))
    const big = await size()
    await dialog.getByLabel('Фраза, первая строка').fill('Построй себе целый')
    await dialog.getByLabel('Вторая строка').fill('космический флот')
    await page.waitForFunction(was => Number.parseFloat(getComputedStyle(document.querySelector('[role=dialog] .bp__phrase')).fontSize) < was, big)
    check(await size() < big, `фраза длиннее — буквы мельче: ${big} → ${await size()}`)
    await dialog.getByLabel('Синий').click()
    await dialog.getByRole('button', { name: 'Своё слово' }).click()
    check(await dialog.getByRole('button', { name: 'Сохранить' }).isDisabled(), 'своё слово не вписано — не сохранить')
    await dialog.getByLabel('Слово на наклейке').fill('новинка')
    await shot(page, 'admin-editor')
    await dialog.getByRole('button', { name: 'Сохранить' }).click()
    await dialog.waitFor({ state: 'detached' })
    const edited = await db('Построй себе целый\nкосмический флот')
    check(edited?.design.bg === '#2f6fff' && edited.design.stickerText === 'новинка' && edited.design.places.m.fs < 48, 'сохранились слова, цвет, наклейка и размер букв')

    const doomed = place('homepage_sections').nth(1)
    await doomed.getByLabel('Удалить').click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Отмена' }).click()
    check(!!await db('Построй себе целый\nкосмический флот'), 'удаление спрашивает; «Отмена» — ничего не удалено')
    await doomed.getByLabel('Удалить').click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Удалить' }).click()
    await page.waitForFunction(() => document.querySelectorAll('[data-testid=homepage_sections] [data-testid=banner]').length === 1)
    check(!await db('Построй себе целый\nкосмический флот'), 'подтвердили — удалён')
    check(!errors.length, `консоль чистая${errors.length ? `: ${errors[0].slice(0, 160)}` : ''}`)
    await ctx.close()
  }

  console.log('\n== админка: слайды')
  {
    await rest('slides', { method: 'POST', body: { title: PROBE, is_active: false, display_order: 99 } })
    const { ctx, page } = await open([1366, 900], { path: '/admin/slides', cookies })
    const press = async (answer) => {
      await page.locator('[data-slot=card]', { hasText: PROBE }).getByRole('button', { name: 'Удалить' }).click()
      await page.getByRole('alertdialog').getByRole('button', { name: answer }).click()
      await page.getByRole('alertdialog').waitFor({ state: 'detached' })
    }
    const left = async () => (await rest(`slides?select=id&title=eq.${encodeURIComponent(PROBE)}`)).length
    await press('Отмена')
    check(await left() === 1, 'удаление спрашивает; «Отмена» — слайд на месте')
    await press('Удалить')
    await page.locator('[data-slot=card]', { hasText: PROBE }).waitFor({ state: 'detached' })
    check(await left() === 0, 'подтвердили — удалён')
    await ctx.close()
  }

  console.log('\n== миграции в базе нет')
  {
    psql(`ALTER FUNCTION public.get_banner_cards(text[], boolean) RENAME TO get_banner_cards_off; NOTIFY pgrst, 'reload schema';`)
    hidden = true
    for (let i = 0; i < 20 && await cards(SERVICE).then(() => true, () => false); i++)
      await new Promise(r => setTimeout(r, 250))
    const { ctx, page, errors, status } = await open([390, 844], { path: `/?proba=${Date.now()}` })
    check(status === 200 && await page.locator('.bp').count() === 0 && await page.locator('.bs--card').count() === 0, 'главная открывается, баннеров нет')
    check(await page.getByRole('heading', { name: 'Популярные категории' }).count() > 0 && !errors.length, `остальное на месте, консоль чистая${errors.length ? `: ${errors[0].slice(0, 160)}` : ''}`)
    await ctx.close()
    const admin = await open([1366, 900], { path: '/admin/banners', cookies })
    await admin.page.getByText('В базе ещё нет обновления').waitFor({ timeout: 15000 }).then(() => check(true, 'админка говорит, чего не хватает'), () => check(false, 'админка говорит, чего не хватает'))
    await admin.ctx.close()
  }
}
finally {
  if (hidden)
    psql(`ALTER FUNCTION public.get_banner_cards_off(text[], boolean) RENAME TO get_banner_cards; NOTIFY pgrst, 'reload schema';`)
  if (saved.length)
    await rest('banners?on_conflict=id', { method: 'POST', body: saved, prefer: 'resolution=merge-duplicates' })
  if (toy)
    await rest(`products?id=eq.${toy.id}`, { method: 'PATCH', body: { stock_quantity: toy.stock_quantity } })
  await rest(`slides?title=eq.${encodeURIComponent(PROBE)}`, { method: 'DELETE' })
  await browser.close()
}

console.log(fails.length ? `\nПровалов: ${fails.length}\n - ${fails.join('\n - ')}` : '\nВсё зелёное')
process.exit(fails.length ? 1 : 0)
