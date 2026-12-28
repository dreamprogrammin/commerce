/**
 * Картинка превью для подборки подарков (`/podarki/<слаг>`): 1200×630, её
 * показывают WhatsApp, Telegram и соцсети под ссылкой.
 *
 *   node scripts/gift-og.mjs --slug=8-marta-devochkam --sub='Всему классу и дочке' --base=http://127.0.0.1:3145
 *   node scripts/gift-og.mjs --slug=na-godik --sub='Мальчику и девочке' --base=http://127.0.0.1:3145
 *
 * Заголовок, число праздника, цвета и три товара берутся с самой страницы,
 * логотип и шрифт — оттуда же. На картинке нарочно НЕТ цены и года: файл лежит в
 * `public/`, соцсети держат его в кеше месяцами, а страница живёт по одному
 * адресу каждый год.
 */
import { Buffer } from 'node:buffer'
import { writeFileSync } from 'node:fs'
import process from 'node:process'
import { chromium } from 'playwright'

const arg = (name, fallback) => process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3) || fallback
const base = arg('base', 'https://uhti.kz')
const slug = arg('slug', '8-marta-devochkam')
const sub = arg('sub', '')
const file = arg('out', `public/images/podarki-${slug}.jpg`)

async function dataUri(url) {
  const res = await fetch(url)
  if (!res.ok)
    throw new Error(`${res.status} ${url}`)
  return `data:${res.headers.get('content-type')};base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`
}

/** Строки заголовка: слова собираются по ширине, предлог остаётся при празднике — «на годик». */
function headingLines(heading) {
  const words = heading.split(' ')
  const preposition = words.pop()
  const lines = words.reduce((all, word) => {
    const last = all.at(-1)
    return last && `${last} ${word}`.length <= 13 ? [...all.slice(0, -1), `${last} ${word}`] : [...all, word]
  }, [])
  return [...lines, preposition]
}

async function run() {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 4, locale: 'ru-RU' })
    // Счётчики посещений и записи с этого захода не выпускаем
    await page.route('**/*', (route) => {
      const request = route.request()
      return /google-analytics|googletagmanager|clarity|yandex/.test(request.url()) || !['GET', 'HEAD', 'OPTIONS'].includes(request.method())
        ? route.abort()
        : route.continue()
    })
    await page.goto(`${base}/podarki/${slug}`, { waitUntil: 'load', timeout: 90_000 })
    await page.evaluate(() => document.fonts.ready)

    const found = await page.evaluate(() => ({
      digit: document.querySelector('.gh__digit').textContent.trim(),
      day: document.querySelector('.gh__mark').textContent.trim(),
      heading: document.querySelector('.gh__h1').firstChild.textContent.trim(),
      tone: document.querySelector('[style*="--gift-bg"]').getAttribute('style'),
      photos: [...document.querySelectorAll('.gh__shot-media img')].map(i => i.currentSrc || i.src).filter(src => src.includes('/product-images/')),
      fonts: [...document.styleSheets].flatMap((sheet) => {
        try {
          return [...sheet.cssRules].filter(r => r instanceof CSSFontFaceRule && /Nunito/.test(r.style.fontFamily) && !/Fallback/.test(r.style.fontFamily)).map(r => ({
            weight: r.style.fontWeight,
            range: r.style.unicodeRange || '',
            url: r.style.src.match(/url\("([^"]+)"\)/)?.[1],
            sheet: sheet.href || location.href,
          }))
        }
        catch {
          return []
        }
      }),
    }))
    const photos = await Promise.all([...new Set(found.photos)].slice(0, 3).map(src => dataUri(src.replace(/_(?:sm|card)\.webp$/, '_md.webp'))))
    if (photos.length < 3)
      throw new Error(`На заставке ${photos.length} фото, нужно три`)
    const faces = (await Promise.all(found.fonts.filter(f => f.url && ['600', '800', '900'].includes(f.weight)).map(async f =>
      `@font-face{font-family:Nunito;font-weight:${f.weight};src:url(${await dataUri(new URL(f.url, f.sheet))});${f.range ? `unicode-range:${f.range}` : ''}}`))).join('')

    // Логотип из подвала — без фона под ним и без тени: на снимке она обрезалась бы прямоугольником
    const logo = page.locator('.ft-logo')
    await logo.evaluate((el) => {
      for (let node = el.parentElement; node; node = node.parentElement)
        node.style.background = 'transparent'
      el.querySelectorAll('*').forEach(node => (node.style.boxShadow = 'none'))
    })
    const logoUri = `data:image/png;base64,${(await logo.screenshot({ omitBackground: true })).toString('base64')}`

    const sheet = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })
    await sheet.setContent(`<!doctype html><meta charset="utf-8"><style>
${faces}
*{box-sizing:border-box;margin:0}
body{position:relative;width:1200px;height:630px;overflow:hidden;background:var(--gift-bg);font-family:Nunito,sans-serif;color:var(--gift-ink)}
.digit{position:absolute;left:330px;top:50%;transform:translateY(-54%);font-weight:900;font-size:860px;line-height:1;color:rgb(255 255 255/.5)}
.logo{position:absolute;left:60px;top:46px;height:60px}
.copy{position:absolute;left:62px;top:176px}
h1{font-weight:800;font-size:82px;line-height:1.08;letter-spacing:-.035em}
.day{display:inline-block;margin-top:6px;padding:0 24px 8px;border-radius:22px;background:var(--gift-accent);color:#fff;box-shadow:0 14px 34px rgb(var(--gift-glow)/.3)}
.sub{margin-top:34px;font-weight:600;font-size:31px;color:var(--gift-ink-soft)}
.card{position:absolute;display:grid;place-content:center;padding:20px;border-radius:40px;background:#fff;box-shadow:0 26px 56px rgb(var(--gift-shade)/.17)}
.card img{width:100%;height:100%;object-fit:contain}
.a{left:618px;top:92px;width:318px;height:318px;transform:rotate(-5deg)}
.b{left:926px;top:44px;width:222px;height:222px;transform:rotate(6deg)}
.c{left:872px;top:316px;width:272px;height:272px;transform:rotate(4deg)}
</style>
<body style="${found.tone.replace(/"/g, '&quot;')}">
<div class="digit">${found.digit}</div>
<img class="logo" src="${logoUri}">
<div class="copy"><h1>${headingLines(found.heading).join('<br>')} <span class="day">${found.day}</span></h1>
<p class="sub">${sub}</p></div>
<div class="card c"><img src="${photos[2]}"></div>
<div class="card b"><img src="${photos[1]}"></div>
<div class="card a"><img src="${photos[0]}"></div>`, { waitUntil: 'load' })
    await sheet.evaluate(() => document.fonts.ready)
    const jpeg = await sheet.screenshot({ type: 'jpeg', quality: 88 })
    writeFileSync(file, jpeg)
    console.warn(`${file} — ${Math.round(jpeg.length / 1024)} КБ, «${found.heading} ${found.day}»`)
  }
  finally {
    await browser.close()
  }
}

run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
