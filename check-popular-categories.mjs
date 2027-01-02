/*
 * «Популярные категории» на главной: названия в плитках читаются и никуда не
 * залезают. С 2 января 2027 вкладок над плитками нет: десять плиток сразу, до
 * 1280px — одним рядом вбок, шире — все на виду.
 *
 * Почему это проверяется. 25 ноября 2026 владелец: «шрифт нужно увеличить,
 * чтобы было легче читать». На телефоне название в плитке было 11px — размер,
 * унесённый со старой главной при переезде на общую плитку
 * (components/category/CategoryTile.vue). Его подняли до 15–16px по прототипу
 * (PopularCategories.dc.html), и сразу вылезли три вещи, за которыми смотрит
 * эта проверка:
 *   1. в узких плитках длинные слова обрезались краем плитки —
 *      «Конструкторы», «Интерактивные»;
 *   2. высокие картинки упирались во вторую строку заголовка — голова
 *      динозавра в «Питомцах мальчикам» на 390px;
 *   3. плитка ленты на телефоне выросла до 164px, и на 360px пропал край
 *      третьей колонки — подсказка, что ленту можно листать.
 * И прежнее условие: на телефоне с DPR 3 картинки плиток — вариант sm (см.
 * imageOf в components/home/PopularCategories.vue), иначе они впятеро тяжелее.
 *
 * 1280px — самое тесное место: плитки стоят по пять в половину ширины, а без
 * баннеров — все десять в один ряд.
 *
 * Данные — категории боевой базы: на локальной базе бакеты пустые, картинок
 * нет, и пункт 2 не проверить. Стенд — сборка на прод-данных, только чтение
 * (рецепт в docs/HANDOFF.md, «Ловушка стенда»):
 *   pnpm build && NUXT_PUBLIC_SUPABASE_URL=https://gvsdevsvzgcivpphcuai.supabase.co \
 *     NUXT_PUBLIC_SUPABASE_KEY=<публичный anon из разметки uhti.kz> PORT=3143 node .output/server/index.mjs
 *   node check-popular-categories.mjs --base=http://localhost:3143
 * Из картинок Supabase пропускаются только картинки категорий — ради трафика.
 */
import process from 'node:process'
import { chromium } from 'playwright'

const BASE = process.argv.find(a => a.startsWith('--base='))?.slice(7) || 'http://localhost:3143'
const TILES = 10
/**
 * Размер подписи считает сама плитка: 13 % её ширины, но не меньше 11px. В ряду
 * плитка 136px, выходит 14,8. По десять в ряд — без баннеров, на 1280 — 11,1.
 */
const MIN_FONT = { row: 14.5, grid: 11 }
/** На планшете 768 от шестой плитки видно 6px: так в макете, ряд всё равно не кончается ровно у края. */
const MIN_PEEK = { phone: 16, tablet: 4 }

const VIEWS = [
  { id: '360px', width: 360, height: 800, dpr: 3, phone: true, row: true },
  { id: '390px', width: 390, height: 844, dpr: 3, phone: true, row: true },
  { id: '768px', width: 768, height: 1024, dpr: 2, phone: false, row: true },
  { id: '1024px', width: 1024, height: 768, dpr: 2, phone: false, row: true },
  { id: '1280px', width: 1280, height: 800, dpr: 1, phone: false, row: false },
  { id: '1440px', width: 1440, height: 900, dpr: 1, phone: false, row: false },
]

const fails = []
function check(ok, text) {
  console.log(`${ok ? '  ok  ' : ' ПРОВАЛ '} ${text}`)
  if (!ok)
    fails.push(text)
}

/** Плитки секции: размер заголовка, вылет за плитку, где картинка */
function measure() {
  const sec = [...document.querySelectorAll('section')]
    .find(s => s.querySelector('h2')?.textContent?.includes('Популярные категории'))
  if (!sec)
    return null
  const tiles = [...sec.querySelectorAll('a.ct')].filter(a => a.getClientRects().length > 0)
  const out = tiles.map((a) => {
    const title = a.querySelector('.ct__corner-title')
    const tile = a.querySelector('.ct__tile').getBoundingClientRect()
    const tr = title.getBoundingClientRect()
    const img = a.querySelector('img.ct__img')
    let imageTop = null
    let variant = null
    if (img?.naturalWidth) {
      // Видимая картинка: contain вписывает её в коробку и прижимает к правому нижнему углу
      const box = img.getBoundingClientRect()
      const ar = img.naturalWidth / img.naturalHeight
      const w = Math.min(box.width, box.height * ar)
      imageTop = box.bottom - w / ar - tile.top
      variant = (img.currentSrc.match(/[-_/](sm|md|lg)[-_./]/) || [])[1] || 'не понять'
    }
    return {
      name: title.textContent.trim(),
      font: Number.parseFloat(getComputedStyle(title).fontSize),
      past: Math.round(tr.left + title.scrollWidth - tile.right),
      gap: imageTop === null ? null : Math.round(imageTop - (tr.bottom - tile.top)),
      variant,
    }
  })
  const boxes = tiles.map(a => a.getBoundingClientRect())
  return {
    tiles: out,
    rows: new Set(boxes.map(r => Math.round(r.top))).size,
    // Плитка, которую режет край экрана: сколько от неё видно
    peek: Math.max(0, ...boxes.filter(r => r.left < innerWidth && r.right > innerWidth).map(r => innerWidth - r.left)),
    inside: boxes.every(r => r.left >= 0 && r.right <= innerWidth),
  }
}

const browser = await chromium.launch()
try {
  for (const v of VIEWS) {
    console.log(`\n${v.id}`)
    const ctx = await browser.newContext({
      viewport: { width: v.width, height: v.height },
      deviceScaleFactor: v.dpr,
      isMobile: v.phone,
      hasTouch: v.phone,
    })
    await ctx.route(/supabase\.co\/storage\//, r =>
      r.request().url().includes('/category-images/') ? r.continue() : r.abort())
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', e => errors.push(String(e)))
    await page.goto(`${BASE}/`, { waitUntil: 'load' })
    const h2 = page.locator('h2', { hasText: 'Популярные категории' })
    await h2.scrollIntoViewIfNeeded()
    // Ленивые картинки грузятся, когда ряд подвинут к ним
    const rail = page.locator('.hc__tiles')
    for (const share of [0.5, 1, 0]) {
      await rail.evaluate((el, x) => el.scrollTo({ left: el.scrollWidth * x, behavior: 'instant' }), share)
      await page.waitForTimeout(250)
    }
    await page.waitForFunction(() => [...document.querySelectorAll('.hc__tiles img.ct__img')]
      .every(im => im.complete && im.naturalWidth), null, { timeout: 15000 }).catch(() => {})
    const m = await page.evaluate(measure)
    if (!m) {
      check(false, 'секция не найдена')
      await ctx.close()
      continue
    }
    const min = v.row ? MIN_FONT.row : MIN_FONT.grid
    const bad = (test, say) => m.tiles.filter(test).map(t => `${t.name} ${say(t)}`).slice(0, 4).join('; ')
    const font = bad(t => t.font < min, t => `${t.font}px`)
    const past = bad(t => t.past > 0, t => `+${t.past}px`)
    const gap = bad(t => t.gap !== null && t.gap < 0, t => `${t.gap}px`)
    const variant = bad(t => t.variant !== null && t.variant !== 'sm', t => t.variant)
    check(m.tiles.length === TILES, `плиток ${m.tiles.length}`)
    check(m.tiles.every(t => t.variant !== null), 'картинки у всех плиток')
    if (v.row)
      check(m.rows === 1 && m.peek >= (v.phone ? MIN_PEEK.phone : MIN_PEEK.tablet), `один ряд вбок, край следующей плитки виден: ${Math.round(m.peek)}px`)
    else
      check(m.inside, 'все плитки на виду')
    check(!font, `название не мельче ${min}px${font ? `: ${font}` : ''}`)
    check(!past, `название не уходит за край плитки${past ? `: ${past}` : ''}`)
    check(!gap, `картинка не заходит под название${gap ? `: ${gap}` : ''}`)
    if (v.phone)
      check(!variant, `картинки плиток — вариант sm${variant ? `: ${variant}` : ''}`)
    check(!errors.length, `ошибок на странице: ${errors.length}${errors.length ? ` — ${errors[0].slice(0, 120)}` : ''}`)
    await ctx.close()
  }
}
finally {
  await browser.close()
}

console.log(fails.length ? `\nПРОВАЛОВ: ${fails.length}` : '\nвсё зелено')
process.exit(fails.length ? 1 : 0)
