/**
 * Адрес магазина не виден, пока магазин не открыт (24.12.2026).
 *
 * Смотрит ВЕСЬ ответ сервера вместе с разметкой для поиска и данными страницы:
 * адрес, убранный только с экрана, поиск всё равно прочитает. Когда
 * SHOP_ADDRESS_PUBLIC снова станет true (constants/shop.ts), страж не нужен.
 *
 *   node check-shop-address-hidden.mjs --base=http://localhost:3142
 *
 * Только чтение.
 */
import process from 'node:process'

const BASE = process.argv.find(a => a.startsWith('--base='))?.slice(7) || 'http://localhost:3142'
const PAGES = [
  '/',
  '/about',
  '/returns',
  '/terms',
  '/privacy-policy',
  '/llms.txt',
  '/brands',
  '/brand/lego',
  '/brand/mokatoys',
  '/brand/lego/lego-city',
  '/catalog',
  '/catalog/constructors-root',
  '/catalog/constructors-root/konstruktory-malchikam',
  '/catalog/constructors-root/konstruktory-malchikam/brand/lego',
  '/catalog/boys/mashinki/radioupravlyaemye-mashinki',
  '/podarki/8-marta-devochkam',
  '/podarki/na-godik',
]
const home = await (await fetch(`${BASE}/`)).text()
const product = home.match(/href="(\/catalog\/products\/[^"?#]+)"/)?.[1]
if (product)
  PAGES.push(product)

let failed = !product
if (!product)
  console.log('❌ на главной нет ни одного товара — карточку не проверить')
await Promise.all(PAGES.map(async (path) => {
  const res = await fetch(`${BASE}${path}`)
  const html = await res.text()
  const found = html.match(/.{0,60}(?:Шапагат|Амангельды|Аманкелді|050061|streetAddress).{0,40}/i)?.[0]
  const ok = res.status === 200 && !found
  failed ||= !ok
  console.log(`${ok ? '✅' : '❌'} ${path} (${res.status})${found ? `: …${found}…` : ''}`)
}))
process.exit(failed ? 1 : 0)
