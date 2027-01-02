/**
 * Страж главной (30.12.2026): баннеры листаются, страница вдвое короче прежней.
 *
 *  1) разметка с сервера: баннеры, плитки, бренды, оба ряда товаров и двенадцать
 *     возрастов — ссылками, до всяких скриптов; игрушка — только у первого слайда;
 *  2) 390, 768, 1366 и 1680: гость видит не больше пяти экранов, вбок страница не
 *     едет, между блоками 32 и 56, кнопки не ниже 44, буквы не мельче 12, стрелки и
 *     точки не лежат на словах, цене и игрушке, при загрузке ничего не прыгает,
 *     карточка с отзывом не торчит из ряда;
 *  3) слайдер: сам — раз в шесть секунд, только тот, что на экране, после последнего
 *     первый; тронули, навели мышь или перелистнули — больше не сам; палец, мышь,
 *     стрелки, клавиши; протяжка не открывает баннер; «уменьшить движение»; картинка
 *     из «Слайдов» не просвечивает на соседний баннер, пока грузится;
 *  4) ушли со страницы и вернулись — открыт тот же баннер.
 *
 * Только читает. Сколько баннеров включено, смотрит сам: ни одного — раздел 3
 * пропускает. Кто что покажет вошедшему, здесь не проверяется.
 *
 *   node check-home-slider.mjs --base=http://localhost:3142 [--shots=<папка>]
 */
import process from 'node:process'
import { chromium } from 'playwright'

const arg = name => process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3)
const BASE = arg('base') || 'http://localhost:3142'
const SHOTS = arg('shots')
const EVERY = 6000

const fails = []
/** Разделы друг от друга не зависят: идут разом, каждый печатает свою пачку строк. */
async function section(title, run) {
  const lines = []
  await run((ok, text) => {
    lines.push(`${ok ? '  ok  ' : ' ПРОВАЛ '} ${text}`)
    if (!ok)
      fails.push(`${title}: ${text}`)
  })
  console.log(`\n== ${title}\n${lines.join('\n')}`)
}

const browser = await chromium.launch()

async function open([width, height], { path = `/?proba=${Date.now()}`, wait = 1200, hold, ...options } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'no-preference', ...options })
  // Эти картинки так и останутся «в пути»: видно, что на их месте до загрузки
  if (hold)
    await ctx.route(hold, () => {})
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  page.on('console', m => m.type() === 'error' && /hydrat|mismatch/i.test(m.text()) && errors.push(m.text()))
  await page.addInitScript(() => {
    localStorage.setItem('tg_modal_dismissed_at', String(Date.now()))
    window.__shift = 0
    new PerformanceObserver((list) => {
      for (const e of list.getEntries())
        window.__shift += e.hadRecentInput ? 0 : e.value
    }).observe({ type: 'layout-shift', buffered: true })
  })
  await page.goto(BASE + path, { waitUntil: 'load' })
  await page.waitForTimeout(wait)
  return { ctx, page, errors }
}

/** Какой баннер открыт в слайдере номер `n`, −1 — точек нет. */
function at(page, n = 0) {
  return page.locator('.bs').nth(n).locator('.bs__dot').evaluateAll(dots => dots.findIndex(d => d.classList.contains('bs__dot--on')))
}
async function becomes(page, n, want, ms = 2500) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (await at(page, n) === want)
      return true
    await page.waitForTimeout(50)
  }
  return false
}
/** Увести мышь туда, где слайдеров нет. */
const away = page => page.mouse.move(2, 2)

async function swipe(page, [x, y], [dx, dy], steps = 10) {
  const cdp = await page.context().newCDPSession(page)
  const point = i => [{ x: x + dx * i / steps, y: y + dy * i / steps }]
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(0) })
  for (let i = 1; i <= steps; i++) {
    await page.waitForTimeout(12)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(i) })
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

/** Стрелки и точки поверх слов, цены, наклейки или самой игрушки. */
async function covered(page) {
  return page.evaluate(async () => {
    const bad = []
    const cross = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
    for (const bs of document.querySelectorAll('.bs')) {
      const rail = bs.querySelector('.bs__rail')
      const slides = [...rail.children]
      const hero = bs.classList.contains('bs--hero')
      bs.scrollIntoView({ block: 'center', behavior: 'instant' })
      rail.style.scrollSnapType = 'none'
      for (const slide of slides) {
        rail.scrollTo({ left: slide.offsetLeft - slides[0].offsetLeft, behavior: 'instant' })
        await new Promise(done => setTimeout(done, 150))
        const toy = slide.querySelector('.bp__toy')
        if (!toy)
          continue
        // Лист сцены закрашен весь, по нему не понять, где игрушка: у такого слайда сверяем слова и цену
        const sheet = toy.classList.contains('bp__sheet')
        if (!sheet)
          await toy.decode().catch(() => {})
        const image = toy.getBoundingClientRect()
        const canvas = document.createElement('canvas')
        canvas.width = Math.ceil(image.width) || 1
        canvas.height = Math.ceil(image.height) || 1
        const paint = canvas.getContext('2d', { willReadFrequently: true })
        if (!sheet)
          paint.drawImage(toy, 0, 0, canvas.width, canvas.height)
        const stage = slide.querySelector(hero ? '.bp' : '.bp__stage').getBoundingClientRect()
        for (const el of bs.querySelectorAll('.bs__dot, .bs__arrow')) {
          const r = el.getBoundingClientRect()
          if (!r.width)
            continue
          // У точки видно 8px, остальное — поле для нажатия
          const down = Number.parseFloat(getComputedStyle(el).paddingBottom)
          const middle = down ? r.bottom - down - 4 : r.top + r.height / 2
          const seen = el.classList.contains('bs__dot') ? new DOMRect(r.left + 3, middle - 4, r.width - 6, 8) : r
          for (const part of ['phrase', 'label', 'pill', 'mark', 'plate']) {
            const other = slide.querySelector(`.bp__${part}`)
            if (other && cross(seen, other.getBoundingClientRect()))
              bad.push(`${el.className} на .bp__${part}`)
          }
          // За краем карточки игрушка срезана: туда стрелке можно
          const x = Math.max(seen.left, image.left, stage.left)
          const y = Math.max(seen.top, image.top, stage.top)
          const w = Math.min(seen.right, image.right, stage.right) - x
          const h = Math.min(seen.bottom, image.bottom, stage.bottom) - y
          if (!sheet && w >= 1 && h >= 1 && paint.getImageData(x - image.left, y - image.top, w, h).data.some((v, i) => i % 4 === 3 && v > 60))
            bad.push(`${el.className} на игрушке`)
        }
      }
      rail.style.scrollSnapType = ''
      rail.scrollTo({ left: 0, behavior: 'instant' })
    }
    window.scrollTo({ top: 0, behavior: 'instant' })
    return [...new Set(bad)]
  })
}

try {
  let banners
  await section('разметка с сервера', async (check) => {
    const { ctx, page } = await open([390, 844], { javaScriptEnabled: false, wait: 0 })
    const m = await page.evaluate(() => {
      const links = (sel, part) => new Set([...document.querySelectorAll(`${sel} a[href]`)].map(a => a.getAttribute('href')).filter(h => h.includes(part))).size
      return {
        h1: document.querySelectorAll('h1').length,
        sliders: [...document.querySelectorAll('.bs')].map(b => b.querySelectorAll('.bs__slide').length),
        posters: document.querySelectorAll('.bp').length,
        links: [...document.querySelectorAll('a.bp')].filter(a => a.getAttribute('href')).length,
        // У слайда со сценой картинок две: для компьютера и для телефона
        toys: [...document.querySelectorAll('.bp')].filter(b => b.querySelector('.bp__toy')).length,
        first: document.querySelector('.bp__toy')?.getAttribute('fetchpriority'),
        ages: links('.aq', '/podbor?age='),
        tiles: links('.hc', '/catalog/'),
        hits: links('#home-row-hits', '/catalog/products/'),
        fresh: links('#home-row-new', '/catalog/products/'),
        brands: links('.hb__logos', '/brand/'),
        blocks: ['.hc', '.hb', '.aq', '.bz', '.ha'].map(s => document.querySelectorAll(s).length).join(),
      }
    })
    banners = m.sliders
    check(m.h1 === 1, 'заголовок h1 один')
    // Картинка из «Слайдов» бывает и без ссылки — она тут не считается
    check(m.posters === m.links, `каждый баннер — ссылка: ${m.links} из ${m.posters}`)
    check(m.toys <= 1 && (!m.toys || m.first === 'high'), `игрушка с сервера — только у первого слайда: ${m.toys}`)
    check(m.ages === 12, `возрастов ${m.ages}`)
    check(m.tiles >= 10 && m.brands >= 10, `ссылки на разделы и бренды: ${m.tiles}, ${m.brands}`)
    check(m.hits >= 8 && m.fresh >= 8, `хиты и новинки оба в разметке: ${m.hits}, ${m.fresh}`)
    check(m.blocks === '1,1,1,1,1', 'каждый блок один раз')
    await ctx.close()
  })

  await Promise.all([[390, 844], [768, 1024], [1366, 768], [1680, 853]].map(size => section(size.join('×'), async (check) => {
    const [w, h] = size
    const { ctx, page, errors } = await open(size, { wait: 2500 })
    const m = await page.evaluate(() => {
      const shown = e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'
      const say = e => `${e.className || e.tagName} «${e.textContent.trim().slice(0, 20)}»`
      const own = [...document.querySelectorAll('.home-hero *, .home-content *')].filter(e => shown(e) && !e.closest('.hp__item'))
      const blocks = [...document.querySelectorAll('.home-stack > *')].map(e => e.getBoundingClientRect()).filter(r => r.height)
      return {
        shift: window.__shift,
        height: document.documentElement.scrollHeight,
        wide: document.documentElement.scrollWidth - innerWidth,
        gaps: [...new Set(blocks.slice(1).map((r, i) => Math.round(r.top - blocks[i].bottom)))],
        low: own.filter(e => /^(?:A|BUTTON)$/.test(e.tagName) && e.getBoundingClientRect().height < 43.5).map(say).slice(0, 4),
        // «ух ты! до» на круглой наклейке — рисунок, а не надпись
        small: own.filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) && !e.closest('.bp__mark') && Number.parseFloat(getComputedStyle(e).fontSize) < 12).map(say).slice(0, 4),
        age: document.querySelector('.aq')?.getBoundingClientRect().bottom,
      }
    })
    check(m.height <= h * 5, `${(m.height / h).toFixed(1).replace('.', ',')} экрана: ${m.height}px из ${h * 5}`)
    check(m.wide <= 0, 'вбок страница не едет')
    // Баннеров нет ни одного: шапка меняется на обычную. На глаз не сдвинулось ничего,
    // место под неё держит .home-bar, но браузер считает сдвиг коробки страницы
    check(m.shift < (banners[0] ? 0.02 : 0.06), `при загрузке ничего не прыгает: ${m.shift.toFixed(3)}`)
    check(m.gaps.length === 1 && m.gaps[0] === (w < 1024 ? 32 : 56), `между блоками ${m.gaps}`)
    check(!m.low.length, `кнопки не ниже 44px${m.low.length ? `: ${m.low}` : ''}`)
    check(!m.small.length, `буквы не мельче 12px${m.small.length ? `: ${m.small}` : ''}`)
    if (w >= 1024)
      check(m.age <= h, 'вопрос о возрасте виден без прокрутки')
    // Отзыв добавляет карточке строку: соседние должны дотянуться до неё, а не стоять
    // ниже. Отзывов в ряду может и не быть — строку подставляем сами
    const heights = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('#home-row-hits .hp__item')]
      const line = document.createElement('div')
      line.style.height = '27px'
      cards[1].querySelector('h3').closest('a').after(line)
      const all = [...new Set(cards.map(c => Math.round(c.getBoundingClientRect().height)))]
      line.remove()
      return all
    })
    check(heights.length === 1, `карточки в ряду одной высоты: ${heights}`)
    // Остальные игрушки приходят, когда слайдер тронули
    if (banners[0] > 1) {
      await page.locator('.bs--hero .bs__rail').dispatchEvent('pointerdown')
      for (let i = 1; i < banners[0]; i++) {
        await page.locator('.bs--hero .bs__rail').press('ArrowRight')
        await becomes(page, 0, i)
      }
    }
    for (const card of await page.locator('.bs--card').all()) {
      await card.scrollIntoViewIfNeeded()
      await card.locator('.bs__rail').press('ArrowRight').catch(() => {})
      await page.waitForTimeout(700)
    }
    const bad = await covered(page)
    check(!bad.length, `стрелки и точки ничего не закрывают${bad.length ? `: ${bad.slice(0, 4)}` : ''}`)
    check(!errors.length, `ошибок нет${errors.length ? `: ${errors[0].slice(0, 160)}` : ''}`)
    if (SHOTS)
      await page.screenshot({ path: `${SHOTS}/home-${w}.jpg`, type: 'jpeg', quality: 84, fullPage: true })
    await ctx.close()
  })))

  if (banners[0] > 1) {
    const last = banners[0] - 1
    await Promise.all([section('листается сам', async (check) => {
      const { ctx, page } = await open([1680, 853])
      await away(page)
      await page.mouse.move(2, 850)
      check(await becomes(page, 0, 1, EVERY + 2500), 'второй баннер — сам')
      const started = Date.now()
      const next = 2 % banners[0]
      check(await becomes(page, 0, next, EVERY + 1500), 'следующий — сам')
      const took = Date.now() - started
      check(Math.abs(took - EVERY) < 700, `раз в шесть секунд: ${(took / 1000).toFixed(1)}`)
      for (let i = next; i !== 0; i = (i + 1) % banners[0])
        await becomes(page, 0, (i + 1) % banners[0], EVERY + 1500)
      check(await at(page) === 0, 'после последнего — первый')
      if (banners[1] > 1) {
        await page.locator('.bs--card').first().evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
        const hero = await at(page)
        check(await becomes(page, 1, 1, EVERY + 2500) && await at(page) === hero, 'листает только тот, что на экране')
      }
      await ctx.close()
    }), banners[1] > 1 && section('листается сам, телефон', async (check) => {
      // На телефоне верхний слайдер прибит к экрану и лежит под белым листом: «виден» он всегда
      const { ctx, page } = await open([390, 844], { hasTouch: true, isMobile: true })
      await page.locator('.bs--card').first().evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
      check(await becomes(page, 1, 1, EVERY + 2500) && await at(page) === 0, 'спрятанный под листом не листает, листает тот, что на экране')
      await ctx.close()
    }), section('мышь и клавиатура, ушли и вернулись', async (check) => {
      const { ctx, page } = await open([1680, 853])
      await page.mouse.move(840, 300, { steps: 6 })
      await page.mouse.move(2, 850)
      await page.waitForTimeout(EVERY + 1200)
      check(await at(page) === 0, 'навели мышь — больше не листает сам')
      await page.locator('.bs--hero .bs__arrow--next').click()
      check(await becomes(page, 0, 1), 'стрелка вперёд')
      await page.locator('.bs--hero .bs__arrow--prev').click()
      check(await becomes(page, 0, 0), 'стрелка назад')
      await page.keyboard.press('ArrowLeft')
      check(await becomes(page, 0, last), 'клавиша ←: с первого — на последний')
      await page.locator('.bs--hero .bs__dot').first().click()
      check(await becomes(page, 0, 0), 'точка')
      await page.waitForTimeout(700)
      await page.mouse.move(1000, 300)
      await page.mouse.down()
      for (let i = 1; i <= 12; i++)
        await page.mouse.move(1000 - i * 26, 300)
      await page.mouse.up()
      check(await becomes(page, 0, 1), 'протяжка мышью')
      check(new URL(page.url()).pathname === '/', 'протяжка не открывает баннер')

      await page.waitForTimeout(700)
      await page.locator('.home-chips__item').first().click()
      await page.waitForURL('**/catalog/all**')
      await page.waitForTimeout(900)
      await page.goBack()
      await page.waitForTimeout(1500)
      check(await at(page) === 1, 'ушли и вернулись — открыт тот же баннер')
      await ctx.close()
    }), section('палец', async (check) => {
      const { ctx, page } = await open([390, 844], { hasTouch: true, isMobile: true })
      // Дальше половины экрана: короткий взмах браузер под нагрузкой броском не считает
      await swipe(page, [350, 300], [-240, 0])
      check(await becomes(page, 0, 1), 'влево — следующий')
      await page.waitForTimeout(600)
      await swipe(page, [40, 300], [240, 0])
      check(await becomes(page, 0, 0), 'вправо — предыдущий')
      await page.waitForTimeout(600)
      await swipe(page, [340, 300], [-330, 0], 5)
      await page.waitForTimeout(900)
      check(await at(page) === 1, 'быстрый взмах — один баннер, а не несколько')
      check(new URL(page.url()).pathname === '/', 'листание не открывает баннер')
      await page.waitForTimeout(EVERY + 600)
      check(await at(page) === 1, 'тронули — больше не листает сам')
      await swipe(page, [200, 420], [3, -260], 12)
      await page.waitForTimeout(700)
      check(await page.evaluate(() => scrollY) > 100, 'вверх по баннеру — едет страница')
      await ctx.close()
    }), section('картинка из «Слайдов» ещё грузится', async (check) => {
      const { ctx, page } = await open([1366, 768], { hold: /\/slides[^/]*\/|uhti-slide/ })
      const picture = await page.locator('.bs--hero .bs__slide').evaluateAll(all => all.findIndex(s => s.querySelector('.home-hero__lqip')))
      for (let i = 1; i < picture; i++) {
        await page.locator('.bs--hero .bs__rail').press('ArrowRight')
        await becomes(page, 0, i)
      }
      await page.waitForTimeout(500)
      // Размытая заготовка шире своего слайда: без обрезки она ложится полосой на край соседнего баннера
      const over = await page.evaluate(() => document.elementsFromPoint(innerWidth - 6, 200).some(e => e.classList.contains('home-hero__lqip')))
      check(picture < 1 || !over, picture < 1 ? 'картинки после баннера нет — проверять нечего' : 'заготовка не вылезает на соседний баннер')
      await ctx.close()
    }), section('«уменьшить движение»', async (check) => {
      const { ctx, page } = await open([390, 844], { reducedMotion: 'reduce' })
      await page.waitForTimeout(EVERY + 1200)
      check(await at(page) === 0, 'сам не листает')
      await page.locator('.bs--hero .bs__rail').press('ArrowRight')
      await page.waitForTimeout(120)
      check(await at(page) === 1, 'по клавише встаёт сразу, без езды')
      await ctx.close()
    })])
  }
  else {
    console.log('\nВ верхнем слайдере меньше двух баннеров — листать нечего, раздел пропущен')
  }
}
finally {
  await browser.close()
}

console.log(fails.length ? `\nПРОВАЛОВ: ${fails.length}\n${fails.join('\n')}` : '\nвсё зелено')
process.exit(fails.length ? 1 : 0)
