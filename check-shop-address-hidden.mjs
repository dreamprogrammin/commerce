/**
 * Адрес магазина не виден, пока магазин не открыт (24.12.2026).
 *
 * Смотрит ВЕСЬ ответ сервера вместе с разметкой для поиска и данными страницы:
 * адрес, убранный только с экрана, поиск всё равно прочитает. Когда
 * SHOP_ADDRESS_PUBLIC снова станет true (constants/shop.ts), страж не нужен.
 *
 * На локальном стенде заодно заводит по вопросу с адресом в ответе — разделу,
 * бренду и товару — и убирает их: ответы база составляет из описаний, и так
 * адрес однажды вернулся на страницу бренда. С боя — только чтение.
 *
 *   node check-shop-address-hidden.mjs --base=http://localhost:3142
 */
import { execFileSync } from 'node:child_process'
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
  '/catalog/creativity',
  '/podarki/8-marta-devochkam',
  '/podarki/na-godik',
]
const home = await (await fetch(`${BASE}/`)).text()
const product = home.match(/href="(\/catalog\/products\/[^"?#]+)"/)?.[1]
if (product)
  PAGES.push(product)
const local = /localhost|127\.0\.0\.1/.test(BASE)
if (!local)
  PAGES.push('/brand/essa-toys') // на бою адрес был здесь, на локальной базе такого бренда нет

let failed = !product
if (!product)
  console.log('❌ на главной нет ни одного товара — карточку не проверить')

const psql = sql => execFileSync('docker', ['exec', '-i', 'supabase_db_gvsdevsvzgcivpphcuai', 'psql', '-U', 'postgres', '-d', 'postgres', '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' })
const MARK = 'Проверка: откуда забрать заказ?'
const asked = local && product
  ? {
      '/brand/mokatoys': `brand_questions (brand_id, question_text, answer_text, priority_order) SELECT id, '${MARK}', a, 0 FROM public.brands, t WHERE slug = 'mokatoys'`,
      '/catalog/creativity': `category_questions (category_id, question_text, answer_text, priority_order) SELECT id, '${MARK}', a, 0 FROM public.categories, t WHERE slug = 'creativity'`,
      [product]: `product_questions (product_id, question_text, answer_text, is_published) SELECT id, '${MARK}', a, true FROM public.products, t WHERE slug = '${product.split('/').pop()}'`,
    }
  : {}
const clean = () => psql(['brand', 'category', 'product'].map(x => `DELETE FROM public.${x}_questions WHERE question_text = '${MARK}';`).join(''))
if (Object.keys(asked).length) {
  clean()
  for (const q of Object.values(asked))
    psql(`WITH t(a) AS (VALUES ('Заказ можно забрать самостоятельно со склада в мкр. Шапагат. Доставка — по всему городу.')) INSERT INTO public.${q};`)
}

await Promise.all(PAGES.map(async (path) => {
  // Метка в адресе — мимо кеша стенда: вопрос заведён только что
  const res = await fetch(`${BASE}${path}${asked[path] ? `?nocache=${Date.now()}` : ''}`)
  const html = await res.text()
  const found = html.match(/.{0,60}(?:Шапагат|Амангельды|Аманкелді|050061|streetAddress).{0,40}/i)?.[0]
  const shown = !asked[path] || html.includes(MARK)
  const ok = res.status === 200 && !found && shown
  failed ||= !ok
  console.log(`${ok ? '✅' : '❌'} ${path} (${res.status})${asked[path] ? (shown ? ', вопрос с адресом в ответе — на странице' : ', вопроса на странице нет') : ''}${found ? `: …${found}…` : ''}`)
}))
if (Object.keys(asked).length)
  clean()
process.exit(failed ? 1 : 0)
