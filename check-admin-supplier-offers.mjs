/*
 * «Товары поставщиков» (4.11.2026) — только на ЛОКАЛЬНОЙ базе с миграциями
 * 20261104160000_supplier_offers и 20261105120000_supplier_offers_read и
 * только на стенде с подделками: сервер запущен с TELEGRAM_FAKE=1 (закрытые
 * каналы читает подделка Telegram из server/utils/telegramAccount.ts),
 * TELEGRAM_WEB=http://127.0.0.1:3199 (открытые — заглушка t.me/s) и
 * AI_STUB_URL=http://127.0.0.1:8788 (модель ИИ — заглушка Anthropic); обе
 * заглушки поднимает сам страж. Настоящие Telegram, t.me и провайдера ИИ
 * страж не трогает: первым делом ищет в ответе `fake: true` и адреса заглушек
 * и без них останавливается.
 *
 * Заглушка — канал probe_offers: сообщения 1001–1060 через полтора часа,
 * последнее 20 минут назад; 1007, 1017, … — текст без фото, у 1020 два фото,
 * фото 1030 — не с CDN Telegram. Подделка — закрытый канал из 80 сообщений по
 * часу (там же описан); приглашение на Member… — аккаунт в канале, на
 * Expired… — устарело. Заглушка ИИ «читает» подпись — артикул и цену из неё;
 * у постов 1013–1025 свои ответы, каждый — на свою ветку карточки (aiAnswer).
 *
 * Проверяет:
 *  1) маршруты: гость — 401, не-администратор — 403; негодные канал, товары и
 *     статус — 400;
 *  2) до сбора: каналы «ещё не собирали», закрытые без аккаунта — подсказка;
 *  3) сбор: открытый канал — посты за 3 дня, закрытый — товары за 3 дня
 *     частями по 30; альбом с одной подписью — один товар и «2 фото»; текст
 *     без фото — мимо; фото — в закрытом бакете, ссылка открывается; фото не
 *     с CDN Telegram не скачано; устаревшее приглашение — причина у канала;
 *  4) чтение ИИ при сборе (5.11.2026): товары с фото прочитаны сразу, один
 *     запрос на товар — модель, низкий уровень рассуждений, схема ответа,
 *     фото; на карточке — название, артикул без второй «Арт.», цена из
 *     подписи или с фото, обе при расхождении, сомнение модели, «товара не
 *     нашёл»; отказ модели и ответ не JSON — причина на карточке, а остальные
 *     читаются; без ключа ИИ — подсказка и кнопка «Модели ИИ»;
 *  5) повторный сбор — ничего нового; новые посты — только они;
 *  6) старше 30 дней — удалены вместе с фото; фото удалённого канала — тоже;
 *  7) группировка: по поставщикам, по дням, списком; запоминается; вид
 *     «Плитка / Список» запоминается; группа сворачивается; «Разобрано N из M»;
 *  8) разбор: «Не брать» и «Отменить», «Добавил», «Вернуть в новые»;
 *     счётчики; в базе — кто и когда;
 *  9) без ключа ИИ товары собираются без чтения; «Прочитать» берёт фото из
 *     бакета, порциями по 10; лимит провайдера и обрыв связи — дальше не
 *     читает; непрочитываемый товар за проход берётся один раз;
 * 10) дашборд: шаг 4 «Товары поставщиков» и кнопка страницы; шаг «ИИ
 *     читает посты» и расход на чтение за 30 дней;
 * 11) ни один ответ не несёт секретов: сессии, api_hash, кода приглашения,
 *     ключа ИИ; список товаров — даже последних знаков ключа;
 * 12) без миграции чтения — товары собираются без чтения, «Прочитать» — 409,
 *     страница и дашборд говорят про миграцию; без миграции товаров — тоже
 *     про миграцию, не 500;
 * 13) телефон 390px — без горизонтальной прокрутки, цена с ₸ одной строкой;
 *     без ошибок консоли;
 * 14) примерный спрос (22.11.2026): после сбора ИИ сам разбирает товары —
 *     текстом, со списком тем; «как такое ищут» уходит в «Узнать спрос»
 *     первым; тема по смыслу даёт уровень товару без темы; по названию не
 *     ищут — уровень по примерному запросу, а не «спроса нет»; без миграции
 *     20261122120000 — страница как прежде, разбор — off: 'migration';
 * 15) «Тексты для сайта» (23.11.2026): по «Сгенерировать» (26.11.2026) модель задачи «Тексты
 *     для сайта» (по умолчанию Sonnet 5.5; заглушка) пишет название, описание
 *     и SEO-описание и выбирает раздел и бренд номерами из списков сайта — в
 *     запросе правила кнопки «Скопировать промпт» без строк «Имя поля:», ответ
 *     по схеме, низкий уровень рассуждений, фото поста, подпись без цены;
 *     поле, которое правили, пока модель писала, не затирается; бренда на
 *     сайте нет — карточка называет его, «Создать бренд» открывает окно формы
 *     с этим названием и слагом, созданный бренд выбран в форме и уходит в
 *     товар; в интернете бренд не ищется (24.11.2026): маршрута поиска нет,
 *     запросов поиска и страницы бренда заглушка не получает; отказ модели —
 *     «Повторить»; расход — в журнал своей строкой, вход вместе с кешем, и
 *     бюджет считает его тоже;
 * 16) форма товара (24.11.2026): выбор в списке бренда и линейки закрывает
 *     список, открытый заново список брендов не сужен до выбранного;
 *     «➕ Создать новый бренд» и «…новую линейку» — список закрывается, окно
 *     с набранным в поиске названием и слагом по нему, курсор в окне; окно выше экрана прокручивается, и
 *     «Сохранить» в нём можно нажать; на телефоне 390 px оба окна в ширину
 *     экрана, а на странице правки бренда кнопки строки «SEO оптимизация»
 *     не уезжают за край.
 * 17) тексты по кнопке и сохраняются (26.11.2026): «На сайт» к модели не
 *     ходит — над формой «Сгенерировать»; ответ лежит у товара поставщика
 *     (без остатка бюджета), после перезагрузки он в форме без нового
 *     запроса, расход — «тогда»; бренд, созданный кнопкой «Создать бренд»,
 *     после перезагрузки уже не «новый» и уходит в товар; без миграции
 *     20261126120000 «Сгенерировать» работает, просто ответ не сохраняется;
 * 18) варианты в посте (1.12.2026): один товар в трёх цветах — на карточке
 *     строка «Варианты: …»; «На сайт» — список вариантов по 5 шт., его можно
 *     поправить; галочка снята — один товар, как раньше; ИИ вариантов не
 *     нашёл — галочка, и варианты вписывают сами; «Завести 3 варианта» — три
 *     товара в одной группе вариаций с вариантом в названии, артикуле,
 *     color_name и «Цвете», каждый в заказе своим количеством и скрыт до
 *     приёмки, уведомление одно; повтор — «уже есть», новых нет.
 * 19) «В эталоны» (16.12.2026): в форме «На сайт» — отметка «В эталоны»; из
 *     «На сайт» она снята, из списка Описателя (?gold=1) — стоит. Отмечено —
 *     после «Создать» описание и SEO-описание сохранённого товара ложатся в
 *     эталоны (у вариантов — один раз, текст группы).
 *
 * Данные заводит сам — администратор, покупатель, два поставщика с каналами,
 * вход подделки Telegram, ключ ИИ для заглушки, раздел и бренд для «Текстов
 * для сайта» — и в конце всё убирает, фото в бакете тоже. Если на локальной
 * базе уже есть секреты Telegram, ключи ИИ или выбрана другая модель чтения
 * или текстов, страж останавливается, не тронув их.
 *
 *   sg docker -c "node check-admin-supplier-offers.mjs --base=http://localhost:3141"
 *
 * Стенд: сборка на локальной базе (NUXT_PUBLIC_SUPABASE_URL/KEY и
 * NUXT_SUPABASE_SERVICE_ROLE_KEY — локальные) с TELEGRAM_FAKE=1,
 * TELEGRAM_WEB=http://127.0.0.1:3199 и AI_STUB_URL=http://127.0.0.1:8788.
 * SHOTS=<папка> — скриншоты.
 */
import { Buffer } from 'node:buffer'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import http from 'node:http'
import process from 'node:process'
import ExcelJS from 'exceljs'
import { chromium } from 'playwright'

const BASE = process.argv.find(a => a.startsWith('--base='))?.slice(7) || 'http://localhost:3141'
const WEB_PORT = 3199
const WEB = `http://127.0.0.1:${WEB_PORT}`
const AI_PORT = 8788
const AI_WEB = `http://127.0.0.1:${AI_PORT}`
// Заглушка DataForSEO — база зовёт её из контейнера через pg_net (как в check-admin-demand.mjs)
const DFS_PORT = 8790
const DFS_LOGIN = 'offers_stub_login'
const DFS_PASSWORD = 'offers-stub-PassWord9'
const REST_CONTAINER = 'supabase_rest_gvsdevsvzgcivpphcuai'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const SUPA = 'http://127.0.0.1:54321'
const DB_CONTAINER = 'supabase_db_gvsdevsvzgcivpphcuai'
// Стандартные демо-ключи локального Supabase — публичные
const SERVICE = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU'
const ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0'
const PASSWORD = 'ProbaPassword123!'
const SUPPLIER_OPEN = 'Проверка товаров — открытый'
const SUPPLIER_CLOSED = 'Проверка товаров — закрытый'
const API_HASH = '0123456789abcdef0123456789abcdef'
// Модель чтения по умолчанию и ключ, который принимает заглушка ИИ
const VISION = 'claude-haiku-5-5'
const AI_KEY = `sk-ant-api03-PROBEoffers${'x'.repeat(24)}Q7zX`
const SECRETS = [API_HASH, 'fake-session-', 'fake-temp-', 'MemberProbe_offers', 'ExpiredProbe_offers', AI_KEY]
// Колонки миграции чтения ИИ — на проверку «без миграции» страж их переименовывает
const READ_COLS = ['read_items', 'read_model', 'read_at', 'read_error', 'read_input_tokens', 'read_output_tokens']
const ORPHAN = '00000000-0000-4000-8000-00000000dead'
const SHOTS = process.env.SHOTS
const HOUR = 3_600_000
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mPo33EDAAP5AiCMelXAAAAAAElFTkSuQmCC', 'base64')
const PNG_B64 = PNG.toString('base64')
// «Тексты для сайта» (23.11.2026): модель по умолчанию; раздел (с родителем — путь «A › B») и бренд заводит страж
const WRITER = 'claude-sonnet-5-5'
const CATEGORY_TOP = 'Проверка текстов ИИ'
const CATEGORY_CHILD = 'Машинки — проверка текстов'
const CATEGORY_PATH = `${CATEGORY_TOP} › ${CATEGORY_CHILD}`
const PROBE_BRAND = 'Probe Brand Offers'
// Бренд с коробки PO-1013: на сайте его нет — страж создаёт его в окне формы, как человек
const NEW_BRAND = 'Probetoys'
// «Бренд» PO-1024 — тоже нет на сайте; его не создают
const FACTORY_BRAND = 'Фабрика Пробная'
// Набирается в поиске бренда и линейки формы товара — окна «Создать…» закрываются без сохранения
const TYPED_BRAND = 'Probe Typed Brand'
const TYPED_LINE = 'Probe Typed Line'
// SEO-описание PO-1014, которое человек пишет сам, пока ИИ отвечает
const OWN_SEO = 'Своё SEO-описание — написано руками, пока ИИ отвечал'

if (!/localhost|127\.0\.0\.1/.test(BASE))
  throw new Error('Только локальный стенд: страж заводит пользователей, поставщиков и секреты Telegram')

const fails = []
function check(ok, text) {
  console.log(`${ok ? '  ok  ' : ' ПРОВАЛ '} ${text}`)
  if (!ok)
    fails.push(text)
}

function psql(sql, vars = {}) {
  const args = ['exec', '-i', DB_CONTAINER, 'psql', '-U', 'postgres', '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1']
  for (const [k, v] of Object.entries(vars))
    args.push('-v', `${k}=${v}`)
  return execFileSync('docker', args, { input: sql, encoding: 'utf8' }).trim()
}

const serviceHeaders = { 'apikey': SERVICE, 'Authorization': `Bearer ${SERVICE}`, 'Content-Type': 'application/json' }
async function createUser(email) {
  const res = await fetch(`${SUPA}/auth/v1/admin/users`, { method: 'POST', headers: serviceHeaders, body: JSON.stringify({ email, password: PASSWORD, email_confirm: true }) })
  const user = await res.json()
  if (!res.ok)
    throw new Error(`пользователь ${email}: ${user.msg ?? res.status}`)
  return user.id
}
async function tokenFor(email) {
  const res = await fetch(`${SUPA}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { 'apikey': ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD }) })
  return (await res.json()).access_token
}
const bodies = []
// Ответы маршрутов «Товаров поставщиков» — в них ключа ИИ нет даже последними знаками
const offerBodies = []
async function api(path, token, body, method = body ? 'POST' : 'GET') {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  bodies.push(text)
  if (/^\/api\/admin\/(?:supplier-offers|content-writer)/.test(path))
    offerBodies.push(text)
  let json = null
  try {
    json = JSON.parse(text)
  }
  catch {}
  return { status: res.status, json, text }
}

// Бакет supplier-photos — через API хранилища сервисным ключом
async function bucketFiles(prefix) {
  const res = await fetch(`${SUPA}/storage/v1/object/list/supplier-photos`, { method: 'POST', headers: serviceHeaders, body: JSON.stringify({ prefix, limit: 1000 }) })
  return res.ok ? (await res.json()).filter(f => f.id).map(f => `${prefix}/${f.name}`) : []
}
async function uploadFile(path) {
  const res = await fetch(`${SUPA}/storage/v1/object/supplier-photos/${path}`, { method: 'POST', headers: { 'apikey': SERVICE, 'Authorization': `Bearer ${SERVICE}`, 'Content-Type': 'image/png', 'x-upsert': 'true' }, body: PNG })
  if (!res.ok)
    throw new Error(`загрузка ${path}: ${res.status} ${await res.text()}`)
}
async function removeFiles(paths) {
  if (paths.length)
    await fetch(`${SUPA}/storage/v1/object/supplier-photos`, { method: 'DELETE', headers: serviceHeaders, body: JSON.stringify({ prefixes: paths }) })
}

// ---------- заглушка t.me/s ----------

const stub = { posts: [], requests: [] }
function addPost(id, at) {
  stub.posts.push({
    id,
    date: new Date(Math.floor(at / 1000) * 1000).toISOString().replace('.000Z', '+00:00'),
    photos: id % 10 === 7 ? [] : id === 1020 ? [`${WEB}/file/${id}-1.png`, `${WEB}/file/${id}-2.png`] : id === 1030 ? ['https://evil.example/1030.jpg'] : [`${WEB}/file/${id}-1.png`],
    text: id % 10 === 7 ? `Склад: приём до 18:00 (${id})` : `Артикул PO-${id}<br/>Цена ${id} ₸ &amp; опт`,
  })
}
const t0 = Date.now()
for (let id = 1001; id <= 1060; id++)
  addPost(id, t0 - 20 * 60_000 - (1060 - id) * 1.5 * HOUR)

function stubMessage(p) {
  const photos = p.photos.map(u => `<a class="tgme_widget_message_photo_wrap 1 2" href="https://t.me/probe_offers/${p.id}" style="width:800px;background-image:url('${u}')"><div class="tgme_widget_message_photo" style="padding-top:75%"></div></a>`).join('')
  return `<div class="tgme_widget_message_wrap js-widget_message_wrap"><div class="tgme_widget_message js-widget_message" data-post="probe_offers/${p.id}">
<div class="tgme_widget_message_bubble">${photos}<div class="tgme_widget_message_text js-message_text" dir="auto">${p.text}</div>
<div class="tgme_widget_message_footer"><span class="tgme_widget_message_meta"><a class="tgme_widget_message_date" href="https://t.me/probe_offers/${p.id}"><time datetime="${p.date}" class="time">12:00</time></a></span></div></div></div></div>`
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, WEB)
  stub.requests.push(url.pathname + url.search)
  const file = url.pathname.match(/^\/file\/\d+-\d+\.png$/)
  if (file) {
    res.writeHead(200, { 'content-type': 'image/png', 'content-length': PNG.length })
    return res.end(PNG)
  }
  if (url.pathname !== '/s/probe_offers') {
    res.writeHead(302, { location: '/' })
    return res.end()
  }
  const sorted = [...stub.posts].sort((a, b) => a.id - b.id)
  const before = Number(url.searchParams.get('before'))
  const after = Number(url.searchParams.get('after'))
  const page = after
    ? sorted.filter(p => p.id > after).slice(0, 20)
    : sorted.filter(p => !before || p.id < before).slice(-20)
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
  res.end(`<html><body><div class="tgme_channel_info"></div><section class="tgme_channel_history">${page.map(stubMessage).join('\n')}</section></body></html>`)
})
await new Promise(r => server.listen(WEB_PORT, '127.0.0.1', r))

// ---------- заглушка ИИ (Anthropic) ----------

/*
 * «Читает» пост по подписи: артикул PO-…/ЗК-… и цену из неё. mode: 'limit' —
 * провайдер отвечает 429, 'down' — рвёт соединение. Фото в журнал не пишется —
 * только тип и совпало ли с отданным заглушкой t.me и подделкой Telegram.
 */
const ai = { mode: 'ok', requests: [], queries: [], guesses: [], retrieved: 0, tries: new Map(), writes: [], searches: [], writerRetrieved: 0, textSpent: { in: 0, out: 0 }, rates: 0, hold: null, release: null }

/*
 * «Тексты для сайта» (23.11.2026) — ответы по артикулу из ДАННЫХ. Раздел и
 * бренд модель отдаёт номерами из списков системного промпта; заглушка ищет
 * в них свои строки, как модель, — номер сверяется по дороге в форму.
 * PO-1024: первая попытка — отказ модели.
 */
const TEXTS = {
  'PO-1013': {
    name: 'Машинка на пульте Probetoys PO-1013 — 1:24, 2,4 ГГц',
    description: '<h2>Машинка на пульте</h2><p>Едет вперёд и назад, поворачивает; пульт на 2,4 ГГц.</p><ul><li>Масштаб 1:24</li><li>Для детей от 3 лет</li></ul>',
    seo_description: 'Машинка на пульте Probetoys PO-1013: масштаб 1:24, пульт 2,4 ГГц, для детей от 3 лет. Купить в Ухтышке с доставкой по Алматы и Казахстану.',
    category: CATEGORY_PATH,
    brand: null,
    new_brand: NEW_BRAND,
  },
  'PO-1014': {
    name: 'Набор игрушек Probe Brand Offers PO-1014 — 5 предметов',
    description: '<p>Набор из пяти предметов в коробке.</p>',
    seo_description: 'Набор игрушек Probe Brand Offers PO-1014 из пяти предметов для детей от 3 лет. Купить в Ухтышке с доставкой по Алматы и Казахстану.',
    category: CATEGORY_PATH,
    brand: PROBE_BRAND,
    new_brand: '',
  },
  // Текст на группу вариантов (14.12.2026): название прежнее — заведённые варианты сверяются по нему
  'PO-1025': {
    name: 'Игрушка PO-1025',
    description: '<p>Игрушка в трёх видах на выбор.</p>',
    seo_description: 'Игрушка PO-1025 в трёх видах. Купить в Ухтышке с доставкой по Алматы и по всему Казахстану.',
    category: null,
    brand: null,
    new_brand: '',
  },
  'PO-1024': {
    name: 'Игрушка PO-1024 от фабрики — для игры дома',
    description: '<p>Игрушка для игры дома и на прогулке.</p>',
    seo_description: 'Игрушка PO-1024 для игры дома и на прогулке, для детей от 3 лет. Купить в Ухтышке с доставкой по Алматы и по всему Казахстану.',
    category: null,
    brand: null,
    new_brand: FACTORY_BRAND,
  },
}
// Номер строки «N. label» в списке промпта, как его выбрала бы модель; нет такой — 0
function numberIn(system, heading, label) {
  if (!label)
    return 0
  const block = system.split('\n\n').find(b => b.startsWith(heading)) ?? ''
  const line = block.split('\n').find(l => /^\d+\. /.test(l) && l.slice(l.indexOf('. ') + 2) === label)
  return line ? Number.parseInt(line, 10) : 0
}
// Расход «Текстов для сайта» так, как его считает сервер: вход — вместе с записью в кеш и чтением из него
function textSpend(usage) {
  ai.textSpent.in += usage.input_tokens + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0)
  ai.textSpent.out += usage.output_tokens
  return usage
}
function aiAnswer(article, caption) {
  const price = Number(/Цена (\d+)/.exec(caption)?.[1]) || null
  const item = patch => ({ name: `Игрушка ${article}`, article, brand: null, price_text: price, price_image: null, price_note: null, age: '3+', confidence: 'high', doubt: null, variants: [], ...patch })
  const tries = (ai.tries.get(article) ?? 0) + 1
  ai.tries.set(article, tries)
  switch (article) {
    // Подпись продавца модель переписывает вместе с артикулом — сервер её срезает
    case 'PO-1013': return { items: [item({ article: `Арт. ${article}` })] }
    case 'PO-1014': return { items: [item({ price_text: null, price_image: 2500 })] }
    case 'PO-1016': return { items: [item({ price_image: 1200 })] }
    case 'PO-1018': return { items: [item({ confidence: 'low', doubt: 'последняя цифра артикула не читается' })] }
    case 'PO-1019': return { items: [] }
    // Отказ — только с первой попытки: «Прочитать» дочитает
    case 'PO-1021': return tries === 1 ? 'refusal' : { items: [item()] }
    case 'PO-1022': return 'garbage'
    case 'PO-1023': return { items: [item(), ...['B-2', 'B-3', 'B-4'].map(a => item({ name: `Набор ${a}`, article: a }))] }
    case 'PO-1024': return { items: [item({ price_note: 'от 3 шт' })] }
    // Один товар в трёх цветах (1.12.2026) — одна строка со списком вариантов
    case 'PO-1025': return { items: [item({ variants: ['красный', 'синий', 'зелёный'] })] }
    default: return { items: [item()] }
  }
}
const aiServer = http.createServer((req, res) => {
  const { pathname } = new URL(req.url, AI_WEB)
  const send = (status, body, headers = {}) => {
    res.writeHead(status, { 'content-type': 'application/json', ...headers })
    res.end(JSON.stringify(body))
  }
  const chunks = []
  req.on('data', c => chunks.push(c))
  req.on('end', () => {
    // Курс Нацбанка для строки «Расход» (24.11.2026): сервер стенда берёт его здесь, а не на nationalbank.kz.
    // Курс и дата — не те, что зашиты в код (455,12 на 24.11.2026): строка в карточке покажет, откуда курс
    if (req.method === 'GET' && pathname === '/nbk/rates_all.xml') {
      ai.rates++
      res.writeHead(200, { 'content-type': 'text/xml; charset=utf-8' })
      return res.end('<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel><item><title>EUR</title><pubDate>23.11.2026</pubDate><description>520.00</description><quant>1</quant></item><item><title>USD</title><pubDate>23.11.2026</pubDate><description>450.00</description><quant>1</quant></item></channel></rss>')
    }
    if (req.headers['x-api-key'] !== AI_KEY)
      return send(401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } })
    const model = { type: 'model', id: VISION, display_name: 'Claude Haiku 5.5', created_at: '2026-01-01T00:00:00Z' }
    // Список — им страница «Модели ИИ» проверяет ключ; справка — есть ли у модели уровень рассуждений
    if (req.method === 'GET' && pathname === '/v1/models')
      return send(200, { data: [{ ...model, capabilities: { image_input: { supported: true } } }], has_more: false, first_id: VISION, last_id: VISION })
    if (req.method === 'GET' && pathname === `/v1/models/${VISION}`) {
      ai.retrieved++
      return send(200, { ...model, capabilities: { image_input: { supported: true }, effort: { low: { supported: true }, medium: { supported: true }, high: { supported: true } } } })
    }
    // «Тексты для сайта» — своя модель; справку о ней сервер спрашивает раз
    if (req.method === 'GET' && pathname === `/v1/models/${WRITER}`) {
      ai.writerRetrieved++
      return send(200, { type: 'model', id: WRITER, display_name: 'Claude Sonnet 5.5', created_at: '2026-01-01T00:00:00Z', capabilities: { image_input: { supported: true }, effort: { low: { supported: true }, medium: { supported: true }, high: { supported: true } } } })
    }
    if (req.method !== 'POST' || pathname !== '/v1/messages')
      return send(404, { type: 'error', error: { type: 'not_found_error', message: pathname } })
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    // Подбор запросов покупателя (18.11.2026) — текстом, без фото; режимы сбоев его не касаются
    if (typeof body.system === 'string' && body.system.startsWith('Ты помогаешь закупщику')) {
      const text = typeof body.messages?.[0]?.content === 'string' ? body.messages[0].content : ''
      const list = JSON.parse(text.slice(text.indexOf('[')))
      ai.queries.push({ model: body.model, format: body.output_config?.format?.type, items: list.length, images: JSON.stringify(body.messages).includes('"image"'), typeFirst: body.system.includes('Первый запрос — как такой товар называют в магазине') })
      const items = list.map(it => ({ id: it.id, queries: [`${it.name} точно`, `${it.name} купить`, 'кукла'] }))
      return send(200, { id: `msg_q_${ai.queries.length}`, type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: JSON.stringify({ items }) }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 800, output_tokens: 400 } })
    }
    // Разбор товаров (22.11.2026): «как такое ищут» — «Похожие игрушки <номер>»; тема по смыслу —
    // «Проверка спроса средний» у PO-1020, если она есть в списке, иначе 0
    if (typeof body.system === 'string' && body.system.startsWith('Ты разбираешь товары')) {
      const text = typeof body.messages?.[0]?.content === 'string' ? body.messages[0].content : ''
      const topicLines = text.slice(0, text.indexOf('\n\nТовары:')).split('\n').slice(1)
      const list = JSON.parse(text.slice(text.indexOf('Товары:\n') + 'Товары:\n'.length))
      const middle = topicLines.findIndex(l => /^\d+\. Проверка спроса средний(?: —|$)/.test(l)) + 1
      ai.guesses.push({ model: body.model, format: body.output_config?.format?.type, items: list.length, topics: topicLines.length, images: JSON.stringify(body.messages).includes('"image"') })
      const items = list.map(it => ({ id: it.id, query: `Похожие игрушки ${/(\d+)\s*$/.exec(it.name)?.[1] ?? '0'}`, topic: it.name.endsWith('PO-1020') ? middle : 0 }))
      return send(200, { id: `msg_g_${ai.guesses.length}`, type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: JSON.stringify({ items }) }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 600, output_tokens: 200 } })
    }
    // «Тексты для сайта» (23.11.2026): системный промпт карточки товара — блоком с кешем
    const systemText = Array.isArray(body.system) ? body.system.map(b => b.text ?? '').join('\n') : typeof body.system === 'string' ? body.system : ''
    if (systemText.includes('ЗАДАНИЕ: тексты для карточки товара')) {
      const parts = Array.isArray(body.messages?.[0]?.content) ? body.messages[0].content : []
      const data = parts.find(b => b.type === 'text')?.text ?? ''
      const article = /Код модели \(артикул с коробки\): (\S+)/.exec(data)?.[1] ?? null
      const tries = (ai.tries.get(`текст ${article}`) ?? 0) + 1
      ai.tries.set(`текст ${article}`, tries)
      ai.writes.push({
        article,
        model: body.model,
        effort: body.output_config?.effort,
        format: body.output_config?.format?.type,
        fields: Object.keys(body.output_config?.format?.schema?.properties ?? {}).join(','),
        cache: Array.isArray(body.system) ? body.system.at(-1)?.cache_control?.type ?? null : null,
        rules: systemText.startsWith('Ты пишешь тексты'),
        clipboardAnswer: systemText.includes('Отвечай строго по полям из задания'),
        demandRule: systemText.includes('СПРОС: если в сообщении есть блок СПРОС'),
        // «Прокачать ИИ» (3.12.2026): как читать ПОИСК ПО САЙТУ и правила владельца
        siteRule: systemText.includes('ПОИСК ПО САЙТУ: если в сообщении есть этот блок'),
        ownerRules: /ПРАВИЛА ВЛАДЕЛЬЦА МАГАЗИНА[^\n]*\n((?:- [^\n]*\n?)*)/.exec(systemText)?.[1]?.trim() ?? null,
        demandSpecific: systemText.includes('Общее слово раздела («куклы», «машинки», «настольные игры», «игрушки») типом не ставь') && systemText.includes('числа поисков — только для выбора, в текст их не пиши'),
        listed: numberIn(systemText, 'РАЗДЕЛЫ КАТАЛОГА', CATEGORY_PATH) > 0 && numberIn(systemText, 'БРЕНДЫ НА САЙТЕ', PROBE_BRAND) > 0,
        images: parts.filter(b => b.type === 'image').map(b => `${b.source?.type} ${b.source?.media_type}${b.source?.data === PNG_B64 ? ' как отдано' : ''}`),
        data,
      })
      const t = TEXTS[article]
      const refused = !t || (article === 'PO-1024' && tries === 1)
      const usage = textSpend({ input_tokens: 1000, cache_creation_input_tokens: 4000, cache_read_input_tokens: 500, output_tokens: refused ? 2 : 600 })
      const answer = refused
        ? []
        : [{ type: 'text', text: JSON.stringify({ name: t.name, description: t.description, seo_description: t.seo_description, category: numberIn(systemText, 'РАЗДЕЛЫ КАТАЛОГА', t.category), brand: numberIn(systemText, 'БРЕНДЫ НА САЙТЕ', t.brand), new_brand: t.new_brand }) }]
      const reply = () => send(200, { id: `msg_t_${ai.writes.length}`, type: 'message', role: 'assistant', model: body.model, content: answer, stop_reason: refused ? 'refusal' : 'end_turn', stop_sequence: null, usage })
      // PO-1014 придержан, пока страж не правит поле сам (ai.release)
      return article === 'PO-1014' && ai.hold ? ai.hold.then(reply) : reply()
    }
    // Поиска бренда больше нет (24.11.2026): запрос с инструментами или страница бренда — провал стража
    if (Array.isArray(body.tools) || systemText.includes('ЗАДАНИЕ: тексты для страницы бренда')) {
      ai.searches.push({ model: body.model, tools: (body.tools ?? []).map(x => x.type).join(','), page: systemText.includes('ЗАДАНИЕ: тексты для страницы бренда') })
      return send(400, { type: 'error', error: { type: 'invalid_request_error', message: 'probe: brand search is gone' } })
    }
    const content = body.messages?.[0]?.content ?? []
    const caption = content.find(b => b.type === 'text')?.text ?? ''
    const article = /(?:PO|ЗК)-\d+/.exec(caption)?.[0] ?? null
    ai.requests.push({
      article,
      model: body.model,
      effort: body.output_config?.effort,
      format: body.output_config?.format?.type,
      system: typeof body.system === 'string' && body.system.startsWith('Ты читаешь посты'),
      images: content.filter(b => b.type === 'image').map(b => `${b.source?.media_type}${b.source?.data === PNG_B64 ? ' как отдано' : ''}`),
    })
    if (ai.mode === 'down')
      return req.socket.destroy()
    // Лимиты — как в заголовках Anthropic: на 429 запросов не осталось
    const limits = (remaining, tokens) => ({
      'anthropic-ratelimit-requests-limit': '50',
      'anthropic-ratelimit-requests-remaining': String(remaining),
      'anthropic-ratelimit-requests-reset': new Date(Date.now() + 600_000).toISOString(),
      'anthropic-ratelimit-input-tokens-limit': '50000',
      'anthropic-ratelimit-input-tokens-remaining': String(tokens),
      'anthropic-ratelimit-input-tokens-reset': new Date(Date.now() + 590_000).toISOString(),
    })
    if (ai.mode === 'limit')
      return send(429, { type: 'error', error: { type: 'rate_limit_error', message: 'Number of request tokens has exceeded your rate limit' } }, { 'retry-after': '0', ...limits(0, 0) })
    const answer = aiAnswer(article, caption)
    send(200, {
      id: `msg_probe_${ai.requests.length}`,
      type: 'message',
      role: 'assistant',
      model: body.model,
      content: answer === 'refusal' ? [] : [{ type: 'text', text: answer === 'garbage' ? 'Не могу прочитать этот пост' : JSON.stringify(answer) }],
      stop_reason: answer === 'refusal' ? 'refusal' : 'end_turn',
      stop_sequence: null,
      usage: { input_tokens: 2000, output_tokens: 300 },
    }, limits(45, 40000))
  })
})
await new Promise(r => aiServer.listen(AI_PORT, '127.0.0.1', r))

// ---------- заглушка DataForSEO ----------

/*
 * Спрос по номеру из фразы: «игрушка po 1016 точно» — 5 000 (высокий),
 * po 1013 — 30 (ровно с границы «среднего»), po 1018 — «данных нет» (null),
 * остальные — номер × 10. Примерные «похожие игрушки N» (22.11.2026): 1018 —
 * 20 (низкий: по названию не ищут, примерный — 20 в месяц, как «Мусоровоз» на
 * бою 30.11.2026), 1020 — «данных нет», от 1000 — (N − 1000) × 30, прочие — 100.
 * Уровень фразы — по числу поисков: от 30 — средний, от 100 — высокий.
 */
const dfs = { requests: [] }
function dfsVolume(keyword) {
  const like = /^похожие игрушки (\d+)$/.exec(keyword)
  if (like) {
    const n = Number(like[1])
    return n === 1018 ? 20 : n === 1020 ? null : n >= 1000 ? (n - 1000) * 30 : 100
  }
  const n = Number(/po (\d+)/.exec(keyword)?.[1])
  if (n === 1016)
    return 5000
  if (n === 1013)
    return 30
  if (n === 1018)
    return null
  return n ? (n - 1000) * 10 : 70
}
const dfsServer = http.createServer((req, res) => {
  let raw = ''
  req.on('data', c => raw += c)
  req.on('end', () => {
    res.setHeader('Content-Type', 'application/json')
    if (req.url === '/ping')
      return res.end('{"pong":true}')
    const good = req.headers.authorization === `Basic ${Buffer.from(`${DFS_LOGIN}:${DFS_PASSWORD}`).toString('base64')}`
    const task = raw ? JSON.parse(raw)?.[0] ?? {} : {}
    dfs.requests.push({ url: req.url, good, task })
    if (!good) {
      res.statusCode = 401
      return res.end(JSON.stringify({ status_code: 40100, status_message: 'You are not authorized.', cost: 0, tasks: [] }))
    }
    const result = (task.keywords ?? []).map(keyword => ({ keyword, search_volume: dfsVolume(keyword), monthly_searches: dfsVolume(keyword) == null ? null : [{ year: 2026, month: 10, search_volume: dfsVolume(keyword) }] }))
    res.end(JSON.stringify({ version: '0.1', status_code: 20000, status_message: 'Ok.', cost: 0.09, tasks_count: 1, tasks_error: 0, tasks: [{ id: 'stub', status_code: 20000, status_message: 'Ok.', cost: 0.09, result_count: result.length, result }] }))
  })
})
await new Promise(r => dfsServer.listen(DFS_PORT, '0.0.0.0', r))

// ---------- данные ----------

const stamp = Date.now()
const emails = { admin: `offers-admin-${stamp}@example.test`, buyer: `offers-buyer-${stamp}@example.test` }
const users = []
const vaultNames = () => psql(`SELECT coalesce(string_agg(substr(name, 10), ',' ORDER BY name), '') FROM vault.secrets WHERE name LIKE 'telegram\\_%';`)
const aiKeyNames = () => psql(`SELECT coalesce(string_agg(name, ',' ORDER BY name), '') FROM vault.secrets WHERE name LIKE 'ai\\_key\\_%';`)
let started = false
const channelIds = []

function makeAdmin(adminId) {
  psql(`
SELECT tgname AS t FROM pg_trigger
WHERE tgrelid = 'public.profiles'::regclass AND tgfoid = 'public.protect_profile_role_update()'::regprocedure \\gset
BEGIN;
ALTER TABLE public.profiles DISABLE TRIGGER :"t";
UPDATE public.profiles SET role = 'admin' WHERE id = :'admin';
ALTER TABLE public.profiles ENABLE TRIGGER :"t";
COMMIT;
`, { admin: adminId })
}

// Товары сайта, созданные «На сайт», и их фото в product-images; «Есть у нас» (2.12.2026) — наши товары с артикулами постов
const PROBE_PRODUCTS = `((sku IN ('PO-1013', 'PO-1014') AND name IN ('Игрушка PO-1013', 'Проверка дубля', '${TEXTS['PO-1013'].name}')) OR (sku LIKE 'PO-1025-%' AND name LIKE 'Игрушка PO-1025, %') OR (name LIKE 'Проверка есть у нас PO-10__' OR name = 'Проверка похожий PO-1018/B'))`
async function removeProbeProducts() {
  const ids = psql(`SELECT coalesce(string_agg(id::text, ','), '') FROM public.products WHERE ${PROBE_PRODUCTS};`).split(',').filter(Boolean)
  for (const id of ids) {
    const res = await fetch(`${SUPA}/storage/v1/object/list/product-images`, { method: 'POST', headers: serviceHeaders, body: JSON.stringify({ prefix: `products/${id}`, limit: 1000 }) })
    const files = res.ok ? (await res.json()).filter(f => f.id).map(f => `products/${id}/${f.name}`) : []
    if (files.length)
      await fetch(`${SUPA}/storage/v1/object/product-images`, { method: 'DELETE', headers: serviceHeaders, body: JSON.stringify({ prefixes: files }) })
  }
  psql(`DELETE FROM public.products WHERE ${PROBE_PRODUCTS};`)
}

async function cleanup() {
  await removeProbeProducts()
  // Раздел и бренды «Текстов для сайта» — после товаров: товары держат бренд
  psql(`DELETE FROM public.product_lines WHERE name = :'l'; DELETE FROM public.brands WHERE name IN (:'b1', :'b2', :'b3'); DELETE FROM public.categories WHERE slug LIKE 'probe-ai-texts-%';`, { b1: PROBE_BRAND, b2: NEW_BRAND, b3: TYPED_BRAND, l: TYPED_LINE })
  psql(`DELETE FROM public.market_demand_topics WHERE name LIKE 'Проверка спроса%'; DELETE FROM public.market_demand_keywords WHERE keyword IN ('проверка спроса po-1016', 'проверка спроса po-1013', 'проверка спроса po-1014', 'проверка персонажа po-1013');`)
  const ids = psql(`SELECT coalesce(string_agg(c.id::text, ','), '') FROM public.supplier_channels c JOIN public.suppliers s ON s.id = c.supplier_id WHERE s.name IN ('${SUPPLIER_OPEN}', '${SUPPLIER_CLOSED}');`)
  for (const id of new Set([...channelIds, ...ids.split(',').filter(Boolean), ORPHAN]))
    await removeFiles(await bucketFiles(id))
  // Заказы поставщикам держат поставщика (ON DELETE RESTRICT): «На сайт» кладёт товар в формирующийся (26.11.2026)
  psql(`DELETE FROM public.supplier_orders WHERE supplier_id IN (SELECT id FROM public.suppliers WHERE name IN ('${SUPPLIER_OPEN}', '${SUPPLIER_CLOSED}'));
DELETE FROM public.suppliers WHERE name IN ('${SUPPLIER_OPEN}', '${SUPPLIER_CLOSED}');`)
  // Фразы стража — «игрушка po 1016 точно», «игрушка зк 10 купить», «набор b 2 точно»
  psql(`DELETE FROM public.market_demand_monthly WHERE keyword ~ '^(игрушка|набор) .+ (точно|купить)$' OR keyword ~ '^похожие игрушки [0-9]+$'; DELETE FROM public.market_demand_keywords WHERE keyword ~ '^(игрушка|набор) .+ (точно|купить)$' OR keyword ~ '^похожие игрушки [0-9]+$';`)
  if (started && psql(`SELECT to_regproc('public.market_demand_request_offers') IS NOT NULL;`) === 't')
    psql(`DELETE FROM public.market_demand_runs WHERE kind = 'offers'; DELETE FROM vault.secrets WHERE name = 'dataforseo_credentials';`)
  if (started)
    psql(`DELETE FROM public.ai_usage_daily; DELETE FROM public.service_meters; DELETE FROM public.ai_settings WHERE key = 'ai_budget'; DELETE FROM public.ai_agent_log WHERE task = 'buy_group';`)
  // База знаний «Как ищут покупатели» (14.12.2026): Описатель копит слова видов стража — «похожие игрушки 1014»
  if (started && psql(`SELECT to_regclass('public.ai_buyer_words') IS NOT NULL;`) === 't')
    psql(`DELETE FROM public.ai_buyer_words WHERE kind ~ '^похожие игрушки [0-9]+$';`)
  if (started && psql(`SELECT to_regclass('public.ai_knowledge_phrases') IS NOT NULL;`) === 't')
    psql(`DELETE FROM public.ai_knowledge_phrases; DELETE FROM public.ai_knowledge_refreshes; DELETE FROM public.ai_knowledge_rules;`)
  // Эталоны (16.12.2026): до старта их не было — все строки стража
  if (started && psql(`SELECT to_regclass('public.ai_gold_examples') IS NOT NULL;`) === 't')
    psql(`DELETE FROM public.ai_gold_examples;`)
  if (started)
    psql(`DELETE FROM vault.secrets WHERE name LIKE 'telegram\\_%' OR name LIKE 'ai\\_key\\_%'; DELETE FROM public.telegram_account;`)
}

const offersOf = channel => Number(psql(`SELECT count(*) FROM public.supplier_offers WHERE channel_id = '${channel}';`))

function renameRead(back) {
  const [from, to] = back ? ['_check_off', ''] : ['', '_check_off']
  psql(`BEGIN;
${READ_COLS.map(c => `ALTER TABLE public.supplier_offers RENAME COLUMN ${c}${from} TO ${c}${to};`).join('\n')}
ALTER FUNCTION public.supplier_offers_read_summary${from}() RENAME TO supplier_offers_read_summary${to};
COMMIT;
NOTIFY pgrst, 'reload schema';`)
}

// База «до 20261126120000»: колонки сохранённых текстов нет; функций на ней нет — достаточно имени
function renameTexts(back) {
  const [from, to] = back ? ['_check_off', ''] : ['', '_check_off']
  psql(`ALTER TABLE public.supplier_offers RENAME COLUMN written_texts${from} TO written_texts${to};
NOTIFY pgrst, 'reload schema';`)
}

function psqlSuper(sql) {
  return execFileSync('docker', ['exec', '-i', '-e', 'PGPASSWORD=postgres', DB_CONTAINER, 'psql', '-w', '-h', '127.0.0.1', '-U', 'supabase_admin', '-d', 'postgres', '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' }).trim()
}

/*
 * База «до 20261122120000», как бой до разбора ИИ: тела supplier_offer_phrases
 * и supplier_offer_demand — из миграции 20261118120000, колонок разбора нет
 * (переименованы). Обратно — колонки и тела, снятые перед этим.
 */
let guessDefs = ''
function guessOff(off) {
  const [from, to] = off ? ['', '_check_off'] : ['_check_off', '']
  const rename = ['demand_guess', 'guessed_at'].map(c => `ALTER TABLE public.supplier_offers RENAME COLUMN ${c}${from} TO ${c}${to};`).join('\n')
  // Тело SQL-функции проверяется при создании: новые — только при колонках на месте, прежние — до переименования
  if (off) {
    guessDefs = psqlSuper(`SELECT string_agg(pg_get_functiondef(p.oid), E';\n') || ';' FROM pg_proc p WHERE p.proname IN ('supplier_offer_phrases', 'supplier_offer_demand') AND p.pronamespace = 'public'::regnamespace;`)
    const src = readFileSync('supabase/migrations/20261118120000_supplier_offer_queries.sql', 'utf8')
    const before = ['supplier_offer_phrases', 'supplier_offer_demand']
      .map(n => new RegExp(`CREATE FUNCTION public\\.${n}\\([\\s\\S]*?\\n\\$\\$;`).exec(src)[0].replace('CREATE FUNCTION', 'CREATE OR REPLACE FUNCTION'))
      .join('\n')
    psqlSuper(`BEGIN;\n${before}\n${rename}\nCOMMIT;\nNOTIFY pgrst, 'reload schema';`)
  }
  else {
    psqlSuper(`BEGIN;\n${rename}\n${guessDefs}\nCOMMIT;\nNOTIFY pgrst, 'reload schema';`)
  }
}
async function restartRest() {
  execFileSync('docker', ['restart', REST_CONTAINER], { encoding: 'utf8' })
  for (let i = 0; i < 60; i++) {
    if (await fetch(`${SUPA}/rest/v1/suppliers?select=id&limit=1`, { headers: serviceHeaders }).then(r => r.ok).catch(() => false))
      return
    await sleep(1000)
  }
  throw new Error('PostgREST не поднялся после перезапуска')
}
async function dfsPing() {
  for (let t = 0; t < 10; t++) {
    const id = psql(`SELECT net.http_get('http://host.docker.internal:${DFS_PORT}/ping')`)
    for (let i = 0; i < 10; i++) {
      await sleep(500)
      const row = psql(`SELECT coalesce(status_code, 0) FROM net._http_response WHERE id = ${id}`)
      if (row === '200')
        return true
      if (row)
        break
    }
  }
  return false
}

const browser = await chromium.launch()
let gucSet = false
let renamed = false
let readRenamed = false
let guessRenamed = false
let textsRenamed = false
try {
  if (psql(`SELECT to_regclass('public.supplier_offers') IS NOT NULL;`) !== 't')
    throw new Error('На локальной базе нет миграции 20261104160000_supplier_offers')
  if (vaultNames())
    throw new Error(`На локальной базе уже есть секреты Telegram (${vaultNames()}) — страж их не трогает`)
  if (psql(`SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'supplier_offers' AND column_name = 'demand_guess';`) !== '1')
    throw new Error('На локальной базе нет миграции 20261122120000_supplier_offer_guess')
  if (psql(`SELECT to_regclass('public.service_meters') IS NOT NULL;`) !== 't')
    throw new Error('На локальной базе нет миграции 20261106120000_usage_meters')
  if (psql(`SELECT (SELECT count(*) FROM public.ai_usage_daily) + (SELECT count(*) FROM public.service_meters) + (SELECT count(*) FROM public.ai_settings WHERE key = 'ai_budget');`) !== '0')
    throw new Error('На локальной базе уже есть расход ИИ, показания или бюджет — страж их не трогает')
  if (aiKeyNames())
    throw new Error(`На локальной базе уже есть ключи ИИ (${aiKeyNames()}) — страж их не трогает`)
  if (psql(`SELECT count(*) FROM public.ai_settings WHERE key = 'content_writer_model';`) !== '0')
    throw new Error('На локальной базе выбрана модель «Текстов для сайта» — страж ждёт модель по умолчанию и чужой выбор не трогает')
  if (psql(`SELECT count(*) FROM vault.secrets WHERE name = 'dataforseo_credentials';`) !== '0')
    throw new Error('На локальной базе уже есть ключ DataForSEO — страж его не трогает')
  if (psql(`SELECT to_regclass('public.ai_knowledge_phrases') IS NOT NULL;`) === 't' && psql(`SELECT (SELECT count(*) FROM public.ai_knowledge_refreshes) + (SELECT count(*) FROM public.ai_knowledge_rules);`) !== '0')
    throw new Error('На локальной базе уже есть знания «Прокачать ИИ» — страж их не трогает')
  if (psql(`SELECT to_regproc('public.market_demand_request_offers') IS NOT NULL;`) === 't' && psql(`SELECT count(*) FROM public.market_demand_runs WHERE kind = 'offers';`) !== '0')
    throw new Error('На локальной базе уже есть проверки фраз товаров — страж их не трогает')
  if (psql(`SELECT to_regclass('public.ai_gold_examples') IS NOT NULL;`) !== 't')
    throw new Error('На локальной базе нет миграции 20261216130000_ai_gold_examples')
  if (psql(`SELECT count(*) FROM public.ai_gold_examples;`) !== '0')
    throw new Error('На локальной базе уже есть эталоны — страж их не трогает')
  started = true
  await cleanup()
  const adminId = await createUser(emails.admin)
  const buyerId = await createUser(emails.buyer)
  users.push(adminId, buyerId)
  makeAdmin(adminId)
  const adminToken = await tokenFor(emails.admin)
  const buyerToken = await tokenFor(emails.buyer)
  console.log(`стенд ${BASE}, заглушки t.me ${WEB} и ИИ ${AI_WEB}`)

  const first = await api('/api/admin/supplier-offers', adminToken)
  if (first.json?.fake !== true || first.json?.web !== WEB || first.json?.aiStub !== AI_WEB)
    throw new Error(`Стенд без подделки Telegram и заглушек t.me и ИИ (fake: ${first.json?.fake}, web: ${first.json?.web}, aiStub: ${first.json?.aiStub}) — запустите сервер с TELEGRAM_FAKE=1, TELEGRAM_WEB=${WEB} и AI_STUB_URL=${AI_WEB}. Ничего не собиралось`)
  if (first.json?.reading?.model !== `anthropic/${VISION}`)
    throw new Error(`Чтение ИИ: ${first.json?.reading ? `выбрана модель ${first.json.reading.model}` : 'нет миграции 20261105120000_supplier_offers_read'} — страж ждёт anthropic/${VISION} и чужой выбор не трогает`)

  const openSupplier = psql(`INSERT INTO public.suppliers (name) VALUES ('${SUPPLIER_OPEN}') RETURNING id;`)
  const closedSupplier = psql(`INSERT INTO public.suppliers (name) VALUES ('${SUPPLIER_CLOSED}') RETURNING id;`)
  // По очереди: страница собирает каналы в порядке created_at
  const openId = psql(`INSERT INTO public.supplier_channels (supplier_id, username, title, chat_type, web_preview, created_at) VALUES (:'s', 'probe_offers', 'Проверка — открытый канал', 'channel', true, now() - interval '3 minutes') RETURNING id;`, { s: openSupplier })
  const memberId = psql(`INSERT INTO public.supplier_channels (supplier_id, invite_hash, title, chat_type, created_at) VALUES (:'s', 'MemberProbe_offers', 'Проверка — закрытый канал', 'channel', now() - interval '2 minutes') RETURNING id;`, { s: closedSupplier })
  const expiredId = psql(`INSERT INTO public.supplier_channels (supplier_id, invite_hash, title, chat_type, created_at) VALUES (:'s', 'ExpiredProbe_offers', 'Проверка — устаревшее приглашение', 'channel', now() - interval '1 minute') RETURNING id;`, { s: closedSupplier })
  channelIds.push(openId, memberId, expiredId)
  // «Тексты для сайта»: свои раздел с родителем и бренд — заглушка ИИ выбирает их номерами из списков сайта
  const categoryTopId = psql(`INSERT INTO public.categories (name, slug, href) VALUES (:'n', :'s', :'h') RETURNING id;`, { n: CATEGORY_TOP, s: `probe-ai-texts-${stamp}`, h: `/catalog/probe-ai-texts-${stamp}` }).split('\n')[0]
  const categoryId = psql(`INSERT INTO public.categories (name, slug, href, parent_id) VALUES (:'n', :'s', :'h', :'p') RETURNING id;`, { n: CATEGORY_CHILD, s: `probe-ai-texts-cars-${stamp}`, h: `/catalog/probe-ai-texts-${stamp}/probe-ai-texts-cars-${stamp}`, p: categoryTopId }).split('\n')[0]
  // Свой бренд «Товаров поставщиков» — ИИ выбирает его из списка сайта; его же страница правки проверяется на телефоне
  const probeBrandId = psql(`INSERT INTO public.brands (name, slug) VALUES (:'n', :'s') RETURNING id;`, { n: PROBE_BRAND, s: `probe-brand-offers-${stamp}` }).split('\n')[0]

  console.log('\n== маршруты')
  const routes = [
    ['GET', '/api/admin/supplier-offers', null],
    ['POST', '/api/admin/supplier-offers/collect', { channelId: openId }],
    ['POST', '/api/admin/supplier-offers/status', { ids: [openId], status: 'skipped' }],
    ['POST', '/api/admin/supplier-offers/read', { before: new Date().toISOString() }],
    ['POST', '/api/admin/supplier-offers/queries', {}],
    ['POST', '/api/admin/supplier-offers/demand', {}],
    ['POST', '/api/admin/content-writer/product', { id: openId, item: 0 }],
  ]
  for (const [method, path, body] of routes) {
    const guest = await api(path, null, body, method)
    const buyer = await api(path, buyerToken, body, method)
    check(guest.status === 401 && buyer.status === 403, `${method} ${path}: гость — ${guest.status}, не-администратор — ${buyer.status}`)
  }
  check(!stub.requests.length && !ai.requests.length && !ai.writes.length && !ai.searches.length && offersOf(openId) === 0, 'отказанные запросы в t.me и к модели не ходили и ничего не записали')
  const bad = [
    await api('/api/admin/supplier-offers?status=all', adminToken),
    await api('/api/admin/supplier-offers/collect', adminToken, { channelId: 'x' }),
    await api('/api/admin/supplier-offers/status', adminToken, { ids: ['x'], status: 'skipped' }),
    await api('/api/admin/supplier-offers/status', adminToken, { ids: [openId], status: 'ordered' }),
    await api('/api/admin/supplier-offers/read', adminToken, { before: 'вчера' }),
    await api('/api/admin/content-writer/product', adminToken, { id: 'x', item: 0 }),
    await api('/api/admin/content-writer/product', adminToken, { id: openId, item: -1 }),
  ]
  check(bad.every(r => r.status === 400) && !ai.writes.length && !ai.searches.length, `негодный статус, канал, товары, начало прохода и товар для текстов — 400: ${bad.map(r => `${r.status} «${r.json?.message}»`).join(', ')}`)
  // Поиск бренда в интернете убран 24.11.2026 — маршрута нет и у администратора
  const goneBrand = await api('/api/admin/content-writer/brand', adminToken, { name: NEW_BRAND, product: 'Машинка' })
  check(goneBrand.status === 404 && !ai.searches.length, `поиска бренда в интернете нет — маршрут отвечает 404: ${goneBrand.status}`)
  const missing = await api('/api/admin/supplier-offers/collect', adminToken, { channelId: '00000000-0000-4000-8000-000000000000' })
  check(missing.status === 404, `несуществующий канал — 404 «${missing.json?.message}»`)

  const errors = []
  const failedResponses = []
  // idle: false — не ждать тишины в сети: придержанный ответ ИИ держит запрос открытым
  // Что у страницы в сети — для отчёта, когда тишины не дождались (12.12.2026: обрывы по 30 с,
  // а через минуты Docker зависал целиком; по списку видно, кто висит — база, стенд или код)
  const nets = new WeakMap()
  function trackNet(page) {
    const net = { pending: new Map(), asked: new Map() }
    page.on('request', (r) => {
      net.pending.set(r, Date.now())
      const path = new URL(r.url()).pathname
      net.asked.set(path, (net.asked.get(path) ?? 0) + 1)
    })
    const done = r => net.pending.delete(r)
    page.on('requestfinished', done)
    page.on('requestfailed', done)
    nets.set(page, net)
  }
  async function networkIdle(page) {
    try {
      await page.waitForLoadState('networkidle')
    }
    catch (e) {
      const net = nets.get(page)
      if (!net)
        throw e
      const hang = [...net.pending].map(([r, t]) => `${r.method()} ${r.url().replace(BASE, '')} — ${Date.now() - t} мс`).join(', ') || 'ничего'
      const often = [...net.asked].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([p, n]) => `${p} ×${n}`).join(', ')
      throw new Error(`${e.message}\nв сети висят: ${hang}\nчаще всего спрашивали: ${often}`)
    }
  }
  async function newPage(viewport, path = '/admin/supplier-offers', idle = true) {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 })
    await ctx.addInitScript(() => localStorage.setItem('tg_modal_dismissed_at', String(Date.now())))
    // Обход роботов идёт с любой страницы админки: Читатель закупа собирает те же каналы
    // одновременно с кнопкой, Оценщик и Чистильщик зовут модель своими запросами (заглушка
    // ниже их не ждёт). Здесь проверяется страница, а роботы — в check-admin-robots и
    // check-admin-buy-team: сводки им пустые, и обход не начинается (12.12.2026)
    await ctx.route(/\/api\/admin\/(?:ai-agent|buy-agent)\/facts/, route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ state: null }) }))
    // «Показать ещё N» в группе (макет) — раскрывать сразу: проверки ниже считают все карточки.
    // Саму кнопку проверяет отдельный блок, выключая это флагом manualMore в sessionStorage
    await ctx.addInitScript(() => {
      if (sessionStorage.getItem('manualMore'))
        return
      new MutationObserver(() => document.querySelectorAll('[data-testid=offers-group-more]').forEach(b => b.click()))
        .observe(document, { childList: true, subtree: true })
    })
    const page = await ctx.newPage()
    trackNet(page)
    page.on('pageerror', e => errors.push(e.message))
    page.on('console', m => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && !m.text().includes('[nuxt-gtag]') && errors.push(m.text()))
    page.on('response', async (r) => {
      if (/\/api\/admin\/(?:supplier-offers|content-writer)/.test(r.url())) {
        const text = await r.text().catch(() => '')
        bodies.push(text)
        offerBodies.push(text)
      }
      // Устаревшее приглашение — ответ, который страница показывает у канала
      if (r.status() === 409 && r.url().includes('/api/admin/supplier-offers/collect'))
        return
      if (r.status() >= 400 && !/\/_payload\.json/.test(r.url()) && !(r.status() === 406 && r.url().includes('/rest/v1/server_carts')))
        failedResponses.push(`${r.status()} ${r.url().replace(BASE, '')}`)
    })
    await page.goto(`${BASE}/about`, { waitUntil: 'load', timeout: 120000 })
    await page.waitForFunction(() => document.querySelector('#__nuxt')?.__vue_app__, null, { timeout: 30000 })
    const loginError = await page.evaluate(async ({ email, password }) => {
      const nuxt = document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$nuxt
      const { error } = await nuxt.$supabase.client.auth.signInWithPassword({ email, password })
      return error?.message ?? null
    }, { email: emails.admin, password: PASSWORD })
    if (loginError)
      throw new Error(`вход: ${loginError}`)
    await page.goto(`${BASE}${path}`, { waitUntil: 'load', timeout: 120000 })
    if (idle)
      await networkIdle(page)
    return page
  }
  const toastWith = (page, text) => page.locator('[data-sonner-toast]', { hasText: text })
  const sp = s => (s ?? '').replace(/\s+/g, ' ').trim()
  const cards = page => page.locator('[data-testid=offer-card]')
  const statusCount = async (page, id) => Number((await page.locator(`[data-testid=offers-status-${id}] span`).textContent()).trim())
  // Заголовок группы — «Поставщик · 12»: название и счётчик (макет 18.11 — счётчик пилюлей рядом)
  const groupTitles = page => page.locator('[data-testid=offers-group-title]').evaluateAll(hs => hs.map(h => `${h.textContent.trim()} · ${h.parentElement.querySelector('[data-testid=offers-group-count]').textContent.trim()}`))
  // Соседние фразы строки состояния спроса не слипаются («62 товара.Не проверено»): между ними — зазор
  const narrowGaps = page => page.locator('[data-testid=offers-narrow] p > span').evaluate((box) => {
    const spans = [...box.querySelectorAll(':scope > span')]
    const out = []
    for (let i = 1; i < spans.length; i++) {
      const a = spans[i - 1].getClientRects()
      const b = spans[i].getClientRects()
      if (!a.length || !b.length)
        continue
      const end = a[a.length - 1]
      if (Math.abs(end.top - b[0].top) < 2)
        out.push(Math.round(b[0].left - end.right))
    }
    return { spans: spans.length, gaps: out }
  })
  const noScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
  // Список перечитывается после сбора, смены отбора и перезагрузки — ждать сам ответ:
  // networkidle на этой странице уже наступал, и waitForLoadState вернётся сразу
  const listed = page => page.waitForResponse(r => new URL(r.url()).pathname === '/api/admin/supplier-offers' && r.request().method() === 'GET', { timeout: 180000 })
  const painted = page => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))
  // Прежние уведомления (4 с) уходят до нового сбора: текст берётся у своего
  const noToasts = page => page.waitForFunction(() => !document.querySelector('[data-sonner-toast]'), null, { timeout: 30000 })
  async function collect(page, toastText) {
    await noToasts(page)
    const reread = listed(page)
    await page.locator('[data-testid=offers-collect]').click()
    const toast = toastWith(page, toastText).last()
    await toast.waitFor({ timeout: 180000 })
    const text = sp(await toast.textContent())
    await reread
    await painted(page)
    return text
  }
  // Кнопка у канала (макет «SupplierChannels.dc.html», 1.12.2026): каналы в запросах сбора и
  // что было видно во время него — сбор короткий, ловит наблюдатель, поставленный до нажатия
  async function collectChannel(page, channelId, toastText) {
    await noToasts(page)
    const channels = []
    const onRequest = (r) => {
      if (new URL(r.url()).pathname === '/api/admin/supplier-offers/collect')
        channels.push(r.postDataJSON()?.channelId)
    }
    page.on('request', onRequest)
    await page.evaluate(() => {
      window.__collectSeen = { busy: false, row: false }
      const look = () => {
        if (document.querySelector('[data-testid=offers-live][data-state=busy]'))
          window.__collectSeen.busy = true
        if ([...document.querySelectorAll('[data-testid=offers-channel]')].some(l => l.textContent.includes('Собираю… новых:')))
          window.__collectSeen.row = true
      }
      window.__collectWatch = new MutationObserver(look)
      window.__collectWatch.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true })
    })
    const reread = listed(page)
    await page.locator(`[data-testid=offers-channel][data-channel="${channelId}"] [data-testid=offers-channel-collect]`).click()
    // Кадр «во время сбора» — для глаз; сбор бывает быстрее снимка
    if (SHOTS)
      await page.locator('[data-testid=offers-channels]').screenshot({ path: `${SHOTS}/channels-busy-1366.png` }).catch(() => {})
    const toast = toastWith(page, toastText).last()
    await toast.waitFor({ timeout: 180000 })
    const text = sp(await toast.textContent())
    await reread
    await painted(page)
    page.off('request', onRequest)
    const seen = await page.evaluate(() => {
      window.__collectWatch.disconnect()
      return window.__collectSeen
    })
    return { text, channels, seen }
  }
  // Столбики у канала — постов за 14 дней; в базе — за 14 суток (посты стража — за последние 3 дня)
  const channelPosts = page => page.locator('[data-testid=offers-channel]').evaluateAll(ls => ls.map((l) => {
    const g = l.querySelector('[data-testid=offers-channel-posts]')
    const heights = g ? [...g.children].map(b => Math.round(b.getBoundingClientRect().height)) : []
    return { id: l.dataset.channel, total: g ? Number(g.dataset.total) : null, bars: heights.length, tallest: Math.max(0, ...heights) }
  }))
  const postsInDb = () => JSON.parse(psql(`SELECT coalesce(json_object_agg(channel_id, n), '{}') FROM (SELECT channel_id, count(*) AS n FROM public.supplier_offers WHERE posted_at >= now() - interval '14 days' GROUP BY channel_id) s;`))
  async function postsMatch(page) {
    const shown = await channelPosts(page)
    const db = postsInDb()
    const ok = shown.length > 0 && shown.every(c => c.bars === 14 && c.total === (db[c.id] ?? 0) && (c.total ? c.tallest === 28 : c.tallest === 3))
    return { ok, detail: shown.map(c => `${c.total} (в базе ${db[c.id] ?? 0}), столбиков ${c.bars}, выше всех ${c.tallest} px`).join(' | ') }
  }
  // Доли спроса «Спрос в Google» — на странице и расчётом в базе, независимо от сервера
  const coverOnPage = page => page.locator('[data-testid=offers-narrow]').evaluate(el => Object.fromEntries(['exact', 'approx', 'none', 'waiting'].map(k => [k, Number((el.querySelector(`[data-cover=${k}]`)?.textContent ?? '').replace(/\D/g, '') || Number.NaN)])))
  const coverInDb = () => JSON.parse(psql(`WITH items AS (
    SELECT CASE WHEN jsonb_typeof(o.search_queries -> i.n) = 'array'
                THEN (SELECT coalesce(jsonb_agg(x), '[]') FROM jsonb_array_elements(o.search_queries -> i.n) x WHERE jsonb_typeof(x) = 'string') ELSE '[]' END AS exact,
           CASE WHEN o.demand_guess -> 0 ->> 'v' = '2' THEN o.demand_guess -> i.n ->> 'query' END AS guess,
           o.search_queries IS NULL OR coalesce(o.demand_guess -> 0 ->> 'v', '') <> '2' AS undone
    FROM public.supplier_offers o
    CROSS JOIN LATERAL generate_series(0, jsonb_array_length(o.read_items) - 1) AS i(n)
    WHERE o.status = 'new' AND o.posted_at >= now() - interval '30 days' AND o.read_items -> 0 IS NOT NULL
  ), judged AS (
    SELECT EXISTS (SELECT 1 FROM jsonb_array_elements_text(it.exact) p JOIN public.market_demand_keywords k ON k.keyword = p WHERE k.search_volume > 0) AS exact,
           EXISTS (SELECT 1 FROM public.market_demand_keywords k WHERE k.keyword = it.guess AND k.search_volume > 0) AS approx,
           it.undone
           OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(it.exact) p WHERE NOT EXISTS (SELECT 1 FROM public.market_demand_keywords k WHERE k.keyword = p))
           OR (it.guess IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.market_demand_keywords k WHERE k.keyword = it.guess)) AS waiting
    FROM items it
  )
  SELECT json_build_object(
    'exact', count(*) FILTER (WHERE exact),
    'approx', count(*) FILTER (WHERE NOT exact AND approx),
    'none', count(*) FILTER (WHERE NOT exact AND NOT approx AND NOT waiting),
    'waiting', count(*) FILTER (WHERE NOT exact AND NOT approx AND waiting))
  FROM judged;`))
  // После сбора и «Прочитать» страница сама подбирает запросы и разбирает прочитанное (fillQueries):
  // дождаться конца прохода. Перезагрузка посреди него обрывала разбор, и товары оставались
  // неразобранными («Не разобрано ИИ: 13 товаров», чистая dev, 12.12.2026). Нечего подбирать — прохода нет
  async function fillDone(page) {
    const busy = page.locator('[data-testid=offers-narrow-busy]')
    if (!await busy.waitFor({ timeout: 3000 }).then(() => true, () => false))
      return
    const from = Date.now()
    // В конце прохода страница перечитывает список — дождаться и его (30 с, без падения)
    const relisted = page.waitForResponse(r => new URL(r.url()).pathname === '/api/admin/supplier-offers' && r.request().method() === 'GET', { timeout: 30000 }).catch(() => null)
    await busy.waitFor({ state: 'detached', timeout: 180000 })
    await relisted
    await painted(page)
    console.log(`  (разбор после «Прочитать» шёл ещё ${Date.now() - from} мс — дождались)`)
  }
  // «Прочитать»: текст уведомления и сколько раз страница позвала сервер
  async function reread(page, toastText) {
    await noToasts(page)
    let calls = 0
    const onRequest = r => new URL(r.url()).pathname === '/api/admin/supplier-offers/read' && calls++
    page.on('request', onRequest)
    const relisted = listed(page)
    await page.locator('[data-testid=offers-reread]').click()
    const toast = toastWith(page, toastText).last()
    await toast.waitFor({ timeout: 180000 })
    const text = sp(await toast.textContent())
    await relisted
    await painted(page)
    page.off('request', onRequest)
    await fillDone(page)
    return { text, calls }
  }
  // Карточка товара по артикулу из подписи — прочитанное ИИ
  const cardOf = (page, article) => page.locator('[data-testid=offer-card]', { hasText: article }).evaluate((el) => {
    const t = s => [...el.querySelectorAll(`[data-testid=${s}]`)].map(e => e.textContent.replace(/\s+/g, ' ').trim())
    return { names: t('offer-name'), articles: t('offer-article'), prices: t('offer-price'), from: t('offer-price-from'), conflict: t('offer-price-conflict'), doubt: t('offer-doubt'), none: t('offer-no-items'), error: t('offer-read-error'), items: t('offer-item').length, text: el.textContent.replace(/\s+/g, ' ').trim() }
  })
  const readLine = async page => sp(await page.locator('[data-testid=offers-reading]').textContent())
  // Не прочитано и не прочлось — у своих каналов стража
  const ownUnread = () => JSON.parse(psql(`SELECT json_build_object('unread', count(*) FILTER (WHERE read_items IS NULL), 'failed', count(*) FILTER (WHERE read_items IS NULL AND read_error IS NOT NULL)) FROM public.supplier_offers o JOIN public.supplier_channels c ON c.id = o.channel_id JOIN public.suppliers s ON s.id = c.supplier_id WHERE s.name IN ('${SUPPLIER_OPEN}', '${SUPPLIER_CLOSED}') AND o.status = 'new' AND o.photo_path IS NOT NULL;`))
  const stepAi = page => page.evaluate(() => {
    const el = document.querySelector('[data-testid=purchasing-steps] > li[data-testid=step-ai]')
    const t = s => el?.querySelector(`[data-testid=${s}]`)?.textContent.replace(/\s+/g, ' ').trim()
    return { state: el?.dataset.state, facts: t('step-facts'), next: t('step-next'), spend: document.querySelector('[data-testid=usage-ai-spend]')?.textContent.replace(/\s+/g, ' ').trim() }
  })
  async function reload(page) {
    const reread = listed(page)
    await page.reload({ waitUntil: 'load' })
    await reread
    await painted(page)
  }

  console.log('\n== до сбора, 1366 px')
  const page = await newPage({ width: 1366, height: 900 })
  check(await page.getByRole('heading', { name: 'Товары поставщиков' }).isVisible(), 'страница открылась: заголовок «Товары поставщиков»')
  const channelRows = await page.locator('[data-testid=offers-channel]').evaluateAll(ls => ls.map(l => l.textContent.replace(/\s+/g, ' ').trim()))
  check(channelRows.length === 3 && channelRows.every(r => r.endsWith('ещё не собирали')), `каналы — «ещё не собирали»: ${channelRows.join(' | ')}`)
  check(await page.locator('[data-testid=offers-channel] [aria-label="Закрытый канал"]').count() === 2, 'у закрытых каналов — замок')
  check(await page.locator('[data-testid=offers-no-account] a[href="/admin/telegram"]').count() === 1, 'закрытые каналы без аккаунта — подсказка и кнопка «Аккаунт Telegram»')
  check(sp(await page.locator('[data-testid=offers-empty]').innerText()).includes('Нажмите «Собрать новые»'), 'пусто — что нажать')
  const keyless = await readLine(page)
  check(keyless.includes('задайте ключ для Claude Haiku 5.5') && await page.locator('[data-testid=offers-reading] a[href="/admin/ai"]').count() === 1 && await page.locator('[data-testid=offers-reread]').count() === 0, `без ключа ИИ — «${keyless}», кнопка «Модели ИИ»`)

  // Вход подделки Telegram — как на странице «Аккаунт Telegram»
  await api('/api/admin/telegram/app', adminToken, { apiId: '1234567', apiHash: API_HASH }, 'PUT')
  await api('/api/admin/telegram/login', adminToken, { phone: '+7 777 123 45 67' })
  const code = await api('/api/admin/telegram/login/code', adminToken, { code: '12345' })
  check(code.status === 200 && vaultNames().includes('session'), 'аккаунт подделки Telegram подключён')
  // Ключ — как на странице «Модели ИИ»: сервер проверяет его у заглушки
  const keySet = await api('/api/admin/ai-settings/key', adminToken, { provider: 'anthropic', key: AI_KEY })
  check(keySet.status === 200 && aiKeyNames() === 'ai_key_anthropic', `ключ ИИ проверен заглушкой и лёг в Vault: ${keySet.status}`)

  console.log('\n== сбор')
  await reload(page)
  check(await page.locator('[data-testid=offers-no-account]').count() === 0, 'с аккаунтом подсказки нет')
  const firstToast = await collect(page, 'Не собрано: 1 канал')
  const openPosts = stub.posts.filter(p => p.photos.length && Date.parse(p.date) >= Date.now() - 72 * HOUR)
  // Подделка: 9–80 за 3 дня, без 15, 25, … 75 (текст) и с альбомом 41–42 — 64 товара
  const closedCount = 64
  check(offersOf(openId) === openPosts.length, `открытый канал — посты за 3 дня с фото: ${offersOf(openId)} из ${openPosts.length}`)
  check(offersOf(memberId) === closedCount, `закрытый канал — товары за 3 дня: ${offersOf(memberId)} из ${closedCount}`)
  check(offersOf(expiredId) === 0, 'устаревшее приглашение — ничего не собрано')
  const errorsUnder = await page.locator('[data-testid=offers-channel-error]').evaluateAll(ps => ps.map(p => p.textContent.trim()))
  check(errorsUnder.length === 1 && /Приглашение в канал устарело/.test(errorsUnder[0]), `причина — у канала: «${errorsUnder[0]}»`)
  check(await page.locator('[data-testid=offers-live]').count() === 0, 'у канала ошибка — «На связи» нет')
  const firstPosts = await postsMatch(page)
  check(firstPosts.ok, `столбики постов за 14 дней — как в базе: ${firstPosts.detail}`)
  const total = openPosts.length + closedCount
  check(await statusCount(page, 'new') === total && await cards(page).count() === total, `«Новые» — ${total}, карточек столько же`)

  // В группе сначала 12 товаров, остальные — «Показать ещё N» (макет «Товары поставщиков»)
  await page.evaluate(() => sessionStorage.setItem('manualMore', '1'))
  await page.reload({ waitUntil: 'networkidle' })
  await cards(page).first().waitFor()
  const bigIdx = await page.locator('[data-testid=offers-group]').evaluateAll(gs => gs.findIndex(g => g.querySelector('[data-testid=offers-group-more]')))
  const big = page.locator('[data-testid=offers-group]').nth(bigIdx)
  const bigTotal = Number(sp(await big.locator('[data-testid=offers-group-count]').textContent()))
  const moreText = bigIdx >= 0 ? sp(await big.locator('[data-testid=offers-group-more]').textContent()) : ''
  check(bigIdx >= 0 && await big.locator('[data-testid=offer-card]').count() === 12 && moreText === `Показать ещё ${bigTotal - 12}`, `большая группа — 12 карточек и «${moreText}» (всего ${bigTotal})`)
  if (SHOTS && bigIdx >= 0) {
    await page.locator('[data-testid=offers-status-new]').scrollIntoViewIfNeeded()
    await page.mouse.move(5, 5)
    await page.screenshot({ path: `${SHOTS}/offers-tabs-1366.png` })
    await big.locator('[data-testid=offers-group-more]').scrollIntoViewIfNeeded()
    await page.screenshot({ path: `${SHOTS}/offers-more-1366.png` })
  }
  if (bigIdx >= 0) {
    await big.locator('[data-testid=offers-group-more]').click()
    check(await big.locator('[data-testid=offer-card]').count() === bigTotal && await big.locator('[data-testid=offers-group-more]').count() === 0, `«Показать ещё» — все ${bigTotal}, кнопки больше нет`)
    await page.locator('[data-testid=offers-view-list]').click()
    check(await big.locator('[data-testid=offer-row]').count() === bigTotal, 'в «Списке» группа тоже раскрыта')
    await page.locator('[data-testid=offers-view-grid]').click()
  }
  // С макета «SupplierChannels.dc.html» (1.12.2026) объяснение ушло в подсказки — в строке бывает одна фраза
  const hint = await narrowGaps(page)
  check(hint.spans > 0 && hint.gaps.every(g => g >= 3), `«Спрос в Google» — фразы строки состояния не слипаются: ${hint.spans} фраз, зазоры ${JSON.stringify(hint.gaps)} px`)
  await page.evaluate(() => sessionStorage.removeItem('manualMore'))
  await page.reload({ waitUntil: 'networkidle' })
  await cards(page).first().waitFor()
  check(await cards(page).count() === total, `дальше — все ${total} карточек раскрыты`)
  const pages = stub.requests.filter(r => r.startsWith('/s/'))
  check(pages.some(r => r.includes('before=')) && pages.some(r => r.includes('after=')), `открытый канал — назад до 3 дней (?before=), дальше от прочитанного (?after=): ${pages.join(' ')}`)

  const rows = JSON.parse(psql(`SELECT json_agg(json_build_object('m', message_id, 'url', post_url, 'path', photo_path, 'photo', photo_url, 'n', photo_count, 'caption', caption) ORDER BY message_id) FROM public.supplier_offers WHERE channel_id IN ('${openId}', '${memberId}');`))
  const row = m => rows.find(r => r.m === m)
  check(row(1020)?.n === 2 && row(41)?.n === 2 && row(50)?.n === 1 && row(51)?.n === 1, 'альбом с одной подписью — один товар на 2 фото; альбом с разными подписями — два товара')
  check(!row(1017) && !row(15) && !row(42), 'текст без фото и второе фото альбома — не товары')
  check(row(1030) && !row(1030).path && row(60) && !row(60).path, 'фото не с CDN Telegram и нескачанное — товар без фото')
  check(row(1013)?.caption === 'Артикул PO-1013\nЦена 1013 ₸ & опт' && row(1013)?.url === 'https://t.me/probe_offers/1013', 'подпись с переносом и сущностями, ссылка — на пост t.me/<канал>/<номер>')
  check(row(9)?.url === 'https://t.me/c/1000000001/9', 'закрытый — ссылка t.me/c/<канал>/<номер>')
  const files = [...await bucketFiles(openId), ...await bucketFiles(memberId)]
  const withPhoto = rows.filter(r => r.path)
  check(files.length === withPhoto.length && withPhoto.every(r => files.includes(r.path)), `фото в бакете — ${files.length}, у каждой строки с фото — свой файл`)
  // Подписанной ссылке хранилище ставит не Cache-Control, а Expires на конец подписи:
  // браузер держит фото у себя весь срок товара и повторно его не качает
  const signed = await fetch(withPhoto[0].photo)
  const expires = Date.parse(signed.headers.get('expires') ?? '')
  check(signed.status === 200 && signed.headers.get('content-type') === 'image/png' && expires - Date.now() > 29 * 86_400_000, `подписанная ссылка открывается и кешируется до конца срока: ${signed.status} ${signed.headers.get('content-type')}, Expires ${signed.headers.get('expires')}`)
  const revalidated = await fetch(withPhoto[0].photo, { headers: { 'If-None-Match': signed.headers.get('etag') ?? '' } })
  check(revalidated.status === 304, `повторный запрос фото — без тела: ${revalidated.status}`)
  const unsigned = await fetch(`${SUPA}/storage/v1/object/public/supplier-photos/${withPhoto[0].path}`)
  check(unsigned.status >= 400, `без подписи фото не открыть: ${unsigned.status}`)
  const upTo = JSON.parse(psql(`SELECT json_object_agg(id, collected_up_to) FROM public.supplier_channels WHERE id IN ('${openId}', '${memberId}', '${expiredId}');`))
  check(upTo[openId] === 1060 && upTo[memberId] === 80 && upTo[expiredId] === null, `прочитано до: открытый — ${upTo[openId]}, закрытый — ${upTo[memberId]}, устаревший — ${upTo[expiredId]}`)
  const shown = await page.locator('[data-testid=offer-card] img').first()
  await shown.scrollIntoViewIfNeeded()
  check(await shown.evaluate(img => img.decode().then(() => img.naturalWidth > 0, () => false)), 'фото на карточке загрузилось')
  check(await page.locator('[data-testid=offer-card]', { hasText: 'PO-1020' }).locator('text=2 фото').count() === 1, 'на карточке альбома — «2 фото»')
  if (SHOTS) {
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: `${SHOTS}/offers-1366.png` })
  }

  console.log('\n== чтение ИИ при сборе')
  const read = JSON.parse(psql(`SELECT json_agg(json_build_object('m', message_id, 'items', read_items, 'error', read_error, 'model', read_model, 'at', read_at, 'in', read_input_tokens, 'out', read_output_tokens, 'path', photo_path, 'caption', caption)) FROM public.supplier_offers WHERE channel_id IN ('${openId}', '${memberId}');`))
  const withFile = read.filter(r => r.path)
  const readOk = read.filter(r => r.items)
  const readBad = read.filter(r => r.error)
  check(withFile.length && withFile.every(r => r.at && r.model === `anthropic/${VISION}`) && read.filter(r => !r.path).every(r => !r.at), `товары с фото прочитаны при сборе — ${withFile.filter(r => r.at).length} из ${withFile.length}, без фото — не читались`)
  check(readBad.length === 2 && readBad.map(r => r.error).sort().join(' | ').startsWith('Модель отказалась читать пост | Ответ модели — не JSON') && readBad.every(r => r.in === null && !r.items), `не прочлись двое — отказ модели и ответ не JSON, причина записана: ${readBad.map(r => r.m).join(', ')}`)
  check(readOk.length === withFile.length - 2 && readOk.every(r => r.in === 2000 && r.out === 300), `прочитано ${readOk.length}, токены записаны`)
  check(read.find(r => r.m === 1013)?.items?.[0]?.article === 'PO-1013', `подпись «Арт.» срезана при разборе ответа: ${read.find(r => r.m === 1013)?.items?.[0]?.article}`)
  check(firstToast.includes(`ИИ прочёл ${readOk.length}`) && firstToast.includes('не прочлось 2 — причина на карточке'), `уведомление сбора: «${firstToast}»`)
  check(ai.requests.length === withFile.length, `один запрос к модели на товар: ${ai.requests.length}`)
  const shapes = [...new Set(ai.requests.map(r => `${r.model} ${r.effort} ${r.format} ${r.system} ${r.images.join('+')}`))]
  check(shapes.length === 1 && shapes[0] === `${VISION} low json_schema true image/png как отдано`, `запрос: модель, уровень low, схема ответа, подсказка, одно фото: ${shapes.join(' / ')}`)
  check(ai.retrieved <= 1, `справка о модели — не больше одной на сервер: ${ai.retrieved}`)

  const c13 = await cardOf(page, 'PO-1013')
  check(c13.names[0] === 'Игрушка PO-1013' && c13.articles[0] === 'Арт. PO-1013' && c13.prices[0] === '1 013 ₸' && c13.from[0] === 'цена из подписи', `карточка: название, артикул без второй «Арт.», цена из подписи — ${c13.names[0]} · ${c13.articles[0]} · ${c13.prices[0]} ${c13.from[0]}`)
  const c14 = await cardOf(page, 'PO-1014')
  check(c14.prices[0] === '2 500 ₸' && c14.from[0] === 'цена с фото', `в подписи цены нет — с фото: ${c14.prices[0]} ${c14.from[0]}`)
  const c16 = await cardOf(page, 'PO-1016')
  check(c16.prices[0] === '1 016 ₸' && c16.from[0] === 'цена из подписи' && c16.conflict[0] === 'На фото другая: 1 200 ₸', `цены расходятся — главная из подписи, с фото рядом: ${c16.prices[0]} · ${c16.conflict[0]}`)
  const c18 = await cardOf(page, 'PO-1018')
  check(c18.doubt[0] === 'ИИ не уверен: последняя цифра артикула не читается', `сомнение модели — на карточке: ${c18.doubt[0]}`)
  const c19 = await cardOf(page, 'PO-1019')
  check(c19.items === 0 && c19.none[0] === 'ИИ не нашёл на фото товара' && !c19.error.length, 'товара на фото нет — так и сказано')
  const c21 = await cardOf(page, 'PO-1021')
  const c22 = await cardOf(page, 'PO-1022')
  check(c21.error[0] === 'Не прочитано: Модель отказалась читать пост' && c22.error[0]?.startsWith('Не прочитано: Ответ модели — не JSON'), `не прочлось — причина на карточке: ${c21.error[0]} | ${c22.error[0]}`)
  const c23 = await cardOf(page, 'PO-1023')
  check(c23.items === 3 && c23.text.includes('И ещё 1 товар — в посте'), `несколько товаров в посте — три и «ещё 1»: ${c23.items}`)
  check((await cardOf(page, 'PO-1024')).text.includes('от 3 шт'), 'уточнение к цене — дословно')
  const zk = await cardOf(page, 'ЗК-50')
  check(zk.articles[0] === 'Арт. ЗК-50' && zk.prices[0] === '5 000 ₸', `закрытый канал — тоже прочитан: ${zk.articles[0]} · ${zk.prices[0]}`)
  const c30 = await cardOf(page, 'PO-1030')
  check(!c30.items && !c30.none.length && !c30.error.length, 'товар без фото — без чтения и без ошибки')
  // Карточка «Артикул и цена с фото» (макет «SupplierChannels.dc.html»): «N из M распознано» — новые с фото, как в базе
  const ocrTruth = JSON.parse(psql(`SELECT json_build_object('done', count(*) FILTER (WHERE read_items IS NOT NULL), 'total', count(*)) FROM public.supplier_offers WHERE status = 'new' AND posted_at >= now() - interval '30 days' AND photo_path IS NOT NULL;`))
  const ocrLine = sp(await page.locator('[data-testid=offers-ocr-count]').innerText())
  const unreadLine = sp(await page.locator('[data-testid=offers-unread]').textContent())
  check(sp(await page.locator('[data-testid=offers-reading-model]').textContent()) === 'Claude Haiku 5.5' && ocrTruth.total > 0 && ocrLine === `${ocrTruth.done} из ${ocrTruth.total} распознано` && unreadLine === 'Не прочлось: 2 — причина на карточке.' && await page.locator('[data-testid=offers-reread]').isVisible(), `карточка чтения — модель, «${ocrLine}» (в базе ${ocrTruth.done} из ${ocrTruth.total}), «${unreadLine}», «Прочитать»`)
  if (SHOTS) {
    await page.locator('[data-testid=offer-card]', { hasText: 'PO-1016' }).scrollIntoViewIfNeeded()
    await page.screenshot({ path: `${SHOTS}/offers-1366-items.png` })
  }

  console.log('\n== повторный сбор, срок и чистка')
  psql(`DELETE FROM public.supplier_channels WHERE id = :'id';`, { id: expiredId })
  await uploadFile(`${ORPHAN}/1.png`)
  await uploadFile(`${openId}/999.png`)
  psql(`INSERT INTO public.supplier_offers (channel_id, message_id, posted_at, caption, post_url, photo_path, photo_url) VALUES (:'c', 999, now() - interval '31 days', 'Старый', 'https://t.me/probe_offers/999', :'p', 'http://127.0.0.1:54321/x');`, { c: openId, p: `${openId}/999.png` })
  await reload(page)
  await collect(page, 'Новых товаров нет')
  check(offersOf(openId) === openPosts.length && offersOf(memberId) === closedCount, 'второй сбор — ничего нового, ничего не задвоилось')
  const liveOk = await page.locator('[data-testid=offers-live]').evaluateAll(ls => ls.map(l => `${l.dataset.state} ${l.textContent.trim()}`))
  check(liveOk.length === 1 && liveOk[0] === 'ok На связи', `каналы собраны без ошибок — «На связи»: ${liveOk.join(' | ')}`)
  check(Number(psql(`SELECT count(*) FROM public.supplier_offers WHERE message_id = 999;`)) === 0, 'товар старше 30 дней — удалён')
  check(!(await bucketFiles(openId)).includes(`${openId}/999.png`), 'его фото — тоже')
  check(!(await bucketFiles(ORPHAN)).length, 'фото канала, которого больше нет, — удалены')
  addPost(1061, Date.now() - 5 * 60_000)
  addPost(1067, Date.now() - 4 * 60_000)
  addPost(1068, Date.now() - 3 * 60_000)
  const one = await collectChannel(page, openId, 'Новых товаров: 2')
  const twoToast = one.text
  const freshPills = await page.locator('[data-testid=offers-channel-fresh]').evaluateAll(ps => ps.map(p => ({ id: p.closest('[data-testid=offers-channel]').dataset.channel, text: p.textContent.trim() })))
  check(one.channels.length > 0 && one.channels.every(id => id === openId) && one.seen.busy && one.seen.row, `кнопка у канала — собран только он (запросов сбора ${one.channels.length}, чужих ${one.channels.filter(id => id !== openId).length}), во время сбора — «Собираю…» у блока и у канала: ${JSON.stringify(one.seen)}`)
  check(freshPills.length === 1 && freshPills[0].id === openId && freshPills[0].text === '+2 новых', `у канала — «+2 новых», у другого ничего: ${freshPills.map(f => f.text).join(' | ')}`)
  if (SHOTS) {
    await page.mouse.move(5, 5)
    await page.locator('[data-testid=offers-channels]').screenshot({ path: `${SHOTS}/channels-fresh-1366.png` })
  }
  const twoPosts = await postsMatch(page)
  check(twoPosts.ok, `столбики после сбора — как в базе: ${twoPosts.detail}`)
  check(offersOf(openId) === openPosts.length + 2, 'новые посты — только они: 2 с фото, текст мимо')
  check(twoToast.includes('ИИ прочёл 2') && ai.requests.filter(r => r.article === 'PO-1061' || r.article === 'PO-1068').length === 2, `новые прочитаны сразу, прежние второй раз — нет: «${twoToast}»`)

  console.log('\n== группировка')
  await page.locator('[data-testid=offers-group-supplier]').click()
  const bySupplier = await groupTitles(page)
  check(bySupplier.length === 2 && bySupplier.includes(`${SUPPLIER_OPEN} · ${openPosts.length + 2}`) && bySupplier.includes(`${SUPPLIER_CLOSED} · ${closedCount}`), `по поставщикам: ${bySupplier.join(' | ')}`)
  await page.locator('[data-testid=offers-group-day]').click()
  const byDay = await groupTitles(page)
  check(byDay[0]?.startsWith('Сегодня · ') && byDay[1]?.startsWith('Вчера · ') && byDay.length >= 3, `по дням: ${byDay.join(' | ')}`)
  await page.locator('[data-testid=offers-group-none]').click()
  check((await groupTitles(page)).length === 0 && await page.locator('[data-testid=offers-group]').count() === 1, 'списком — одна группа без заголовка')
  await reload(page)
  check(await page.locator('[data-testid=offers-group-none]').getAttribute('aria-pressed') === 'true', 'выбор группировки — запомнен')
  await page.locator('[data-testid=offers-group-supplier]').click()

  console.log('\n== вид, свёрнутые группы, «Разобрано» (макет 18.11.2026)')
  const gridCount = await cards(page).count()
  await page.locator('[data-testid=offers-view-list]').click()
  check(await page.locator('[data-testid=offer-row]').count() === gridCount && await cards(page).count() === 0, `«Список» — те же ${gridCount} товаров строками`)
  if (SHOTS)
    await page.screenshot({ path: `${SHOTS}/offers-1366-list.png` })
  await reload(page)
  check(await page.locator('[data-testid=offers-view-list]').getAttribute('aria-pressed') === 'true', 'вид — запомнен')
  await page.locator('[data-testid=offers-view-grid]').click()
  const firstGroup = page.locator('[data-testid=offers-group]').first()
  const inFirst = await firstGroup.locator('[data-testid=offer-card]').count()
  await firstGroup.locator('[data-testid=offers-group-toggle]').click()
  check(inFirst > 0 && await firstGroup.locator('[data-testid=offer-card]').count() === 0 && await cards(page).count() === gridCount - inFirst && sp(await firstGroup.locator('[data-testid=offers-group-toggle]').textContent()) === 'Показать', 'свернуть группу — её карточки скрыты, остальные на месте')
  await firstGroup.locator('[data-testid=offers-group-toggle]').click()
  check(await cards(page).count() === gridCount, '«Показать» — группа снова развёрнута')
  const [nNew, nAdded, nSkipped] = [await statusCount(page, 'new'), await statusCount(page, 'added'), await statusCount(page, 'skipped')]
  const progress = sp(await page.locator('[data-testid=offers-progress]').innerText())
  check(progress.includes(`${nAdded + nSkipped} из ${nNew + nAdded + nSkipped}`) && progress.endsWith(`Осталось ${nNew}`), `«Разобрано»: ${progress}`)

  console.log('\n== разбор')
  const newTotal = total + 2
  const firstCard = cards(page).first()
  const firstId = await firstCard.getAttribute('data-offer-id')
  await firstCard.locator('[data-testid=offer-skipped]').click()
  await toastWith(page, 'Отмечено: не брать').waitFor({ timeout: 15000 })
  check(await statusCount(page, 'new') === newTotal - 1 && await statusCount(page, 'skipped') === 1 && await cards(page).count() === newTotal - 1, '«Не брать» — карточка ушла, счётчики сдвинулись')
  await toastWith(page, 'Отмечено: не брать').getByRole('button', { name: 'Отменить' }).click()
  await page.waitForFunction(n => document.querySelectorAll('[data-testid=offer-card]').length === n, newTotal, { timeout: 15000 })
  check(await statusCount(page, 'skipped') === 0 && await cards(page).first().getAttribute('data-offer-id') === firstId, '«Отменить» — карточка вернулась на место')
  await cards(page).first().locator('[data-testid=offer-added]').click()
  await toastWith(page, 'Отмечено: добавил на сайт').waitFor({ timeout: 15000 })
  const marked = JSON.parse(psql(`SELECT json_agg(json_build_object('status', status, 'by', status_by, 'at', status_at)) FROM public.supplier_offers WHERE status <> 'new' AND channel_id IN ('${openId}', '${memberId}');`))
  check(marked?.length === 1 && marked[0].status === 'added' && marked[0].by === adminId && marked[0].at, 'в базе — «добавил», кто и когда')
  const addedList = listed(page)
  await page.locator('[data-testid=offers-status-added]').click()
  await addedList
  await painted(page)
  check(await cards(page).count() === 1 && await page.locator('[data-testid=offer-restore]').count() === 1, '«Добавлены» — одна карточка с «Вернуть в новые»')
  await page.locator('[data-testid=offer-restore]').click()
  await toastWith(page, 'Вернул в новые').waitFor({ timeout: 15000 })
  check(await cards(page).count() === 0 && await statusCount(page, 'new') === newTotal && await statusCount(page, 'added') === 0, 'вернул — во «Добавлены» пусто, «Новые» — все')
  check(psql(`SELECT count(*) FROM public.supplier_offers WHERE status_by IS NOT NULL AND channel_id IN ('${openId}', '${memberId}');`) === '0', 'вернул — кто и когда стёрты')

  console.log('\n== без ключа и «Прочитать»')
  const backToNew = listed(page)
  await page.locator('[data-testid=offers-status-new]').click()
  await backToNew
  await painted(page)
  const keyOff = await api('/api/admin/ai-settings/key?provider=anthropic', adminToken, null, 'DELETE')
  check(keyOff.status === 200 && !aiKeyNames(), 'ключ ИИ удалён')
  let asked = ai.requests.length
  for (let id = 1071; id <= 1082; id++)
    addPost(id, Date.now() - (1083 - id) * 60_000)
  const keylessToast = await collect(page, 'Новых товаров: 11')
  const unreadNew = JSON.parse(psql(`SELECT json_agg(read_at) FROM public.supplier_offers WHERE channel_id = '${openId}' AND message_id BETWEEN 1071 AND 1082;`))
  check(unreadNew.length === 11 && unreadNew.every(a => a === null) && ai.requests.length === asked && !keylessToast.includes('ИИ'), `без ключа — собрано, не прочитано, к модели не ходили: «${keylessToast}»`)
  check((await readLine(page)).includes('задайте ключ') && await page.locator('[data-testid=offers-reread]').count() === 0, 'без ключа — «задайте ключ», «Прочитать» нет')
  const noKeyRead = await api('/api/admin/supplier-offers/read', adminToken, { before: new Date().toISOString() })
  check(noKeyRead.status === 409 && /Модели ИИ/.test(noKeyRead.json?.message ?? '') && ai.requests.length === asked, `«Прочитать» без ключа — 409: «${noKeyRead.json?.message}»`)
  check((await api('/api/admin/ai-settings/key', adminToken, { provider: 'anthropic', key: AI_KEY })).status === 200, 'ключ ИИ задан снова')
  await reload(page)
  const own = ownUnread()
  const summary = JSON.parse(psql(`SELECT public.supplier_offers_read_summary();`))
  check(own.unread === 13 && own.failed === 2, `у своих каналов — не прочитано 13 (11 без ключа, отказ, не JSON), не прочлось 2: ${own.unread}, ${own.failed}`)
  check(sp(await page.locator('[data-testid=offers-unread]').textContent()) === `Не прочитано: ${summary.unread}, из них не прочлось — ${summary.failed}.`, `строка — как в сводке базы: «${sp(await page.locator('[data-testid=offers-unread]').textContent())}»`)

  ai.mode = 'limit'
  asked = ai.requests.length
  const limited = await reread(page, 'не прочлось')
  const limitedArticles = new Set(ai.requests.slice(asked).map(r => r.article))
  check(limited.text === 'не прочлось 2 — причина на карточке, осталось 8 — нажмите «Прочитать»' && limited.calls === 1 && limitedArticles.size === 2, `лимит провайдера — дальше не читает: «${limited.text}», запросов страницы ${limited.calls}, к модели — ${ai.requests.length - asked} по ${limitedArticles.size} товарам`)
  check(await page.locator('[data-testid=offer-read-error]', { hasText: 'Лимит запросов провайдера — прочитайте позже' }).count() === 2, 'причина — на двух карточках')
  const atLimit = JSON.parse(psql(`SELECT value FROM public.service_meters WHERE key = 'ai_limits:anthropic';`) || 'null')
  check(atLimit?.requests?.remaining === 0 && atLimit?.inputTokens?.limit === 50000 && atLimit.model === `anthropic/${VISION}`, `лимиты из отказа 429 — записаны: запросов осталось ${atLimit?.requests?.remaining}`)
  ai.mode = 'down'
  asked = ai.requests.length
  const down = await reread(page, 'не прочлось')
  check(down.text === limited.text && new Set(ai.requests.slice(asked).map(r => r.article)).size === 2 && await page.locator('[data-testid=offer-read-error]', { hasText: 'Не удалось связаться с провайдером — прочитайте позже' }).count() === 2, `связь с провайдером оборвалась — тоже: «${down.text}»`)
  ai.mode = 'ok'
  asked = ai.requests.length
  const done = await reread(page, 'ИИ прочёл')
  const passed = ai.requests.slice(asked)
  check(done.text === 'ИИ прочёл 12, не прочлось 1 — причина на карточке' && done.calls === 2, `«Прочитать» — порциями по 10, пока есть: «${done.text}», запросов страницы ${done.calls}`)
  check(passed.filter(r => r.article === 'PO-1022').length === 1 && passed.length === 13, `непрочитываемый товар за проход — один раз, проход кончился: запросов к модели ${passed.length}`)
  check(passed.every(r => r.images.length === 1 && r.images[0] === 'image/png как отдано'), 'фото — из бакета, те же байты')
  check(ownUnread().unread === 1 && sp(await page.locator('[data-testid=offers-unread]').textContent()) === 'Не прочлось: 1 — причина на карточке.', `остался один, что не читается: «${sp(await page.locator('[data-testid=offers-unread]').textContent())}»`)
  check((await cardOf(page, 'PO-1021')).prices[0] === '1 021 ₸' && (await cardOf(page, 'PO-1082')).prices[0] === '1 082 ₸', 'дочитанные — с ценой на карточке')

  console.log('\n== спрос')
  if (psql(`SELECT count(*) FROM public.market_demand_monthly;`) !== '0')
    throw new Error('На локальной базе есть цифры спроса — страж кладёт свои за три месяца и их не трогает')
  psql(`INSERT INTO public.market_demand_topics (name, kind, keywords, match_terms) VALUES ('Проверка спроса', 'type', '{"проверка спроса po-1016"}', '{"po-1016"}'), ('Проверка спроса без цифр', 'type', '{"проверка спроса po-1018"}', '{"po-1018"}');
INSERT INTO public.market_demand_keywords (keyword, search_volume) VALUES ('проверка спроса po-1016', 2400);
INSERT INTO public.market_demand_monthly (keyword, month, search_volume) SELECT 'проверка спроса po-1016', m::date, 2400 FROM generate_series('2026-08-01'::date, '2026-10-01', interval '1 month') m;`)
  await reload(page)
  const demandOf = article => page.locator('[data-testid=offer-card]', { hasText: article }).locator('[data-testid=offer-demand]').innerText().then(sp)
  const d16 = await demandOf('PO-1016')
  // 13.12.2026: под запросом разбора ИИ — свои товары этого вида (check-admin-offer-kind.mjs), строка «На сайте» темы спрятана
  // С 13.12.2026 под видом — кнопка «Посмотреть выдачу Google» (check-admin-offer-serp.mjs)
  check(d16.startsWith('Проверка спроса 2 400 поисков в месяц') && d16.endsWith('Такое ищут как «похожие игрушки 1016» спрос ещё не проверен Таких на сайте нет Посмотреть выдачу Google') && !d16.includes('На сайте такого нет'), `тема нашла товар по прочитанному ИИ, «На сайте» — у вида товара: «${d16}»`)
  const d18 = await demandOf('PO-1018')
  check(d18.startsWith('Проверка спроса без цифр цифр спроса ещё нет'), `тема без цифр — так и сказано: «${d18}»`)
  if (SHOTS) {
    await page.locator('[data-testid=offer-card]', { hasText: 'PO-1016' }).screenshot({ path: `${SHOTS}/offer-demand.png` })
    await page.locator('[data-testid=offer-card]', { hasText: 'PO-1020' }).screenshot({ path: `${SHOTS}/offer-no-demand.png` })
  }
  const levelOf = article => page.locator('[data-testid=offer-card]', { hasText: article }).locator('[data-testid=offer-demand-level]').evaluate(e => ({ level: e.dataset.level, source: e.dataset.source, text: e.textContent.trim().replace(/\s+/g, ' ') }))
  const l16 = await levelOf('PO-1016')
  const l18 = await levelOf('PO-1018')
  const l20 = await levelOf('PO-1020')
  // Тем с цифрами одна — делить на трети не на что, уровень средний
  // 1.12.2026: уровень дала тема, а не цифры товара, — подписан «по теме»
  check(l16.level === 'mid' && l16.source === 'topic' && l16.text === 'Спрос средний · по теме', `уровень у темы с цифрами — «по теме»: ${JSON.stringify(l16)}`)
  check(l18.level === 'unknown' && l20.level === 'unknown' && l20.text === 'Спрос: нет данных', `уровень без цифр и без темы — «нет данных»: ${l18.level}, ${JSON.stringify(l20)}`)
  check(await page.locator('[data-testid=offer-card]').count() === await page.locator('[data-testid=offer-demand-level]').count(), 'уровень — на каждой карточке')
  // Шаг 5 агента (7.12.2026): показы сайта в Google по запросам темы — из хранилища знаний ИИ.
  // У темы без цифр DataForSEO уровень — по ним, «по Google»; у темы с цифрами — строка, уровень прежний
  if (psql(`SELECT to_regclass('public.ai_knowledge_phrases') IS NOT NULL;`) === 't') {
    // С 13.12.2026 у товара с разбором ИИ показы Google — по виду товара (check-admin-offer-kind.mjs), а строки темы
    // спрятаны; здесь — показы темы: разбор PO-1016 и PO-1018 на время проверки убран, потом возвращён
    const guessed = JSON.parse(psql(`SELECT json_object_agg(id, demand_guess) FROM public.supplier_offers WHERE channel_id = :'c' AND post_url ~ '/(1016|1018)$';`, { c: openId }))
    psql(`UPDATE public.supplier_offers SET demand_guess = '[{"v": 2}]' WHERE id = ANY(:'ids'::uuid[]);`, { ids: `{${Object.keys(guessed).join(',')}}` })
    psql(`
INSERT INTO public.ai_knowledge_refreshes (source, window_start, window_end, phrases, pages) VALUES ('search_console', current_date - 92, current_date - 3, 4, 2) RETURNING id AS cur \\gset
INSERT INTO public.ai_knowledge_phrases (source, phrase, page, page_kind, impressions, clicks, position, refresh_id) VALUES
  ('search_console', 'po-1018 купить', '/catalog/a', 'category', 50, 1, 12, :cur),
  ('search_console', 'po-1018 купить', '/catalog/b', 'category', 20, 0, 18, :cur),
  ('search_console', 'po-1018 каспи', '/catalog/a', 'category', 900, 0, 30, :cur),
  ('search_console', 'po-1016 детский', '/catalog/a', 'category', 7, 0, 22, :cur);
INSERT INTO public.ai_knowledge_rules (kind, text) VALUES ('stop', 'po-1018 каспи');`)
    await reload(page)
    const s18 = await demandOf('PO-1018')
    const s16 = await demandOf('PO-1016')
    check(s18.includes('Google показал сайт 70 раз за 3 месяца · «po-1018 купить»'), `тема без цифр — показы сайта в Google («не использовать» мимо, страницы сложены): «${s18}»`)
    check(s16.includes('2 400 поисков в месяц') && s16.includes('Google показал сайт 7 раз за 3 месяца · «po-1016 детский»'), `тема с цифрами — и поиски, и показы сайта: «${s16}»`)
    const g18 = await levelOf('PO-1018')
    const g16 = await levelOf('PO-1016')
    check(g18.source === 'site' && g18.level === 'mid' && g18.text === 'Спрос средний · по Google', `тема без цифр — уровень по показам Google: ${JSON.stringify(g18)}`)
    check(g16.source === 'topic' && g16.text === 'Спрос средний · по теме', `тема с цифрами — уровень прежний, по DataForSEO: ${JSON.stringify(g16)}`)
    check(sp(await page.locator('[data-testid=offer-card]', { hasText: 'PO-1020' }).locator('[data-testid=offer-demand]').textContent()).includes('Google показал') === false, 'без темы — строки Google нет')
    if (SHOTS)
      await page.locator('[data-testid=offer-card]', { hasText: 'PO-1018' }).screenshot({ path: `${SHOTS}/offer-demand-site.png` })
    psql(`UPDATE public.supplier_offers o SET demand_guess = CASE WHEN json_typeof(g.value) = 'null' THEN NULL ELSE g.value::jsonb END FROM json_each(:'g'::json) g WHERE o.id = g.key::uuid;`, { g: JSON.stringify(guessed) })
    psql(`DELETE FROM public.ai_knowledge_phrases; DELETE FROM public.ai_knowledge_refreshes; DELETE FROM public.ai_knowledge_rules;`)
    await reload(page)
    check((await levelOf('PO-1018')).level === 'unknown', 'знаний нет — как раньше, «нет данных»')
  }
  const d20 = await demandOf('PO-1020')
  // 22.11.2026: под темой — как такое ищут (разбор ИИ), пока DataForSEO не ответил; с 13.12.2026 под ним — свои товары этого вида
  check(d20 === 'Темы спроса нет · Добавить тему Такое ищут как «похожие игрушки 1020» спрос ещё не проверен Таких на сайте нет Посмотреть выдачу Google', `темы нет — предложение добавить, под ним — как такое ищут, таких у нас нет и выдачу можно посмотреть: «${d20}»`)
  // «Высокий спрос» (18.11.2026) — уровень «высокий», как метка на фото. Тема с цифрами пока одна —
  // делить на трети не на что, высокого нет ни у кого
  await page.locator('[data-testid=offers-demand-high]').click()
  await painted(page)
  check(await cards(page).count() === 0 && sp(await page.locator('[data-testid=offers-empty]').innerText()).includes('Высокого спроса нет ни у одного товара'), '«Высокий спрос» при одной теме с цифрами — пусто, так и сказано')
  // Ещё две темы с меньшим спросом: 2 400 у PO-1016 — верхняя треть
  psql(`INSERT INTO public.market_demand_topics (name, kind, keywords, match_terms) VALUES ('Проверка спроса низкий', 'type', '{"проверка спроса po-1013"}', '{"po-1013"}'), ('Проверка спроса средний', 'type', '{"проверка спроса po-1014"}', '{"po-1014"}');
INSERT INTO public.market_demand_keywords (keyword, search_volume) VALUES ('проверка спроса po-1013', 100), ('проверка спроса po-1014', 900);
INSERT INTO public.market_demand_monthly (keyword, month, search_volume) SELECT k, m::date, v FROM (VALUES ('проверка спроса po-1013', 100), ('проверка спроса po-1014', 900)) x(k, v), generate_series('2026-08-01'::date, '2026-10-01', interval '1 month') m;`)
  await reload(page)
  check(await page.locator('[data-testid=offers-demand-high]').getAttribute('aria-pressed') === 'true', '«Высокий спрос» — запомнен')
  const highNames = await cards(page).locator('[data-testid=offer-name]').evaluateAll(ns => ns.map(n => n.textContent.trim()))
  const highLevels = await cards(page).locator('[data-testid=offer-demand-level]').evaluateAll(ls => ls.map(l => l.dataset.level))
  check(highNames.length >= 1 && highNames[0] === 'Игрушка PO-1016' && highLevels.every(l => l === 'high') && !highNames.some(n => /PO-101[34]$/.test(n)), `«Высокий спрос» — только с меткой «высокий»: ${highNames.join(', ')}`)
  await page.locator('[data-testid=offers-demand-none]').click()
  await painted(page)
  const noneCount = await cards(page).count()
  check(noneCount > 0 && await page.locator('[data-testid=offer-demand-none]').count() === noneCount, `«Темы нет» — только без темы: ${noneCount}`)
  await reload(page)
  check(await page.locator('[data-testid=offers-demand-none]').getAttribute('aria-pressed') === 'true', 'отбор по спросу — запомнен')
  await page.locator('[data-testid=offers-demand-all]').click()
  await painted(page)
  await page.locator('[data-testid=offer-card]', { hasText: 'PO-1020' }).locator('[data-testid=offer-demand-add]').click()
  await page.waitForURL(u => u.pathname === '/admin/demand', { timeout: 30000 })
  await page.getByRole('dialog').waitFor({ timeout: 30000 })
  const draftTopic = await page.getByRole('dialog').evaluate(d => ({ title: d.querySelector('h2')?.textContent.trim(), inputs: [...d.querySelectorAll('input, textarea')].map(i => i.value) }))
  check(draftTopic.title === 'Новая тема' && draftTopic.inputs.includes('Игрушка PO-1020') && draftTopic.inputs.includes('игрушка po-1020') && !new URL(page.url()).searchParams.has('newTopic'), `«Добавить тему» — форма с заготовкой: ${JSON.stringify(draftTopic)}, адрес очищен`)
  await page.goto(`${BASE}/admin/supplier-offers`, { waitUntil: 'networkidle', timeout: 120000 })
  await painted(page)

  console.log('\n== примерный спрос: тема по смыслу')
  // Разбор после сбора шёл без тем стража — у PO-1020 темы нет. Разобрать заново: ИИ видит «Проверка спроса средний»
  const offer20 = psql(`SELECT id FROM public.supplier_offers WHERE channel_id = :'c' AND post_url LIKE '%/1020';`, { c: openId })
  psql(`UPDATE public.supplier_offers SET demand_guess = NULL, guessed_at = NULL WHERE id = :'o';`, { o: offer20 })
  await reload(page)
  const guessLeft = sp(await page.locator('[data-testid=offers-guess-state]').textContent())
  check(guessLeft === 'Не разобрано ИИ: 1 товар.' && await page.locator('[data-testid=offers-queries]').count() === 1 && sp(await page.locator('[data-testid=offers-guess-about]').textContent()).startsWith('Примерный · ') && (await page.locator('[data-testid=offers-guess-about]').getAttribute('title')).startsWith('По названию не ищут — примерный'), `разбора нет у одного товара — «${guessLeft}», кнопка «Подобрать запросы», в легенде «Примерный»`)
  const guessedBefore = ai.guesses.length
  await noToasts(page)
  const reguessed = listed(page)
  await page.locator('[data-testid=offers-queries]').click()
  const guessToast = toastWith(page, 'ИИ разобрал').last()
  await guessToast.waitFor({ timeout: 60000 })
  await reguessed
  await painted(page)
  const lastGuess = ai.guesses.at(-1)
  check(sp(await guessToast.textContent()) === 'ИИ разобрал: 1 товар' && ai.guesses.length === guessedBefore + 1 && lastGuess.items === 1 && lastGuess.topics >= 4 && !lastGuess.images, `разбор кнопкой — один запрос к модели, со списком тем, без фото: «${sp(await guessToast.textContent())}», тем ${lastGuess?.topics}`)
  const meaningOf = article => page.locator('[data-testid=offer-card]', { hasText: article }).evaluate((el) => {
    const t = s => el.querySelector(`[data-testid=${s}]`)?.textContent.replace(/\s+/g, ' ').trim()
    return {
      level: el.querySelector('[data-testid=offer-demand-level]')?.dataset.level,
      source: el.querySelector('[data-testid=offer-demand-level]')?.dataset.source,
      label: t('offer-demand-level'),
      meaning: el.querySelector('[data-testid=offer-topic]')?.dataset.meaning,
      topic: t('offer-topic-name'),
      topicVolume: t('offer-demand-volume'),
      guess: t('offer-guess-phrase'),
      guessVolume: t('offer-guess-volume'),
    }
  })
  const m20 = await meaningOf('PO-1020')
  // Темы с цифрами 100, 900, 2 400 — 900 средний
  check(m20.meaning === 'true' && m20.topic === 'Проверка спроса средний (подобрал ИИ)' && m20.topicVolume === '900 поисков в месяц' && m20.level === 'mid' && m20.source === 'meaning', `PO-1020 без признаков темы — тема по смыслу, уровень по ней: ${JSON.stringify(m20)}`)
  check(m20.guess === '«похожие игрушки 1020»' && m20.guessVolume === 'спрос ещё не проверен', `и как такое ищут: ${m20.guess} — ${m20.guessVolume}`)
  check(m20.label === 'Спрос средний · по теме', `тема по смыслу — тоже тема: «${m20.label}»`)
  const m16 = await meaningOf('PO-1016')
  check(!m16.meaning && m16.source === 'topic' && m16.topic === 'Проверка спроса' && m16.topicVolume === '2 400 поисков в месяц', `тема по признакам — как была, без «подобрал ИИ»: ${JSON.stringify(m16)}`)
  // 1.12.2026: «Спрос высокий · по теме» длиннее прежней метки — на телефоне в углу фото и в строке
  // «Списка» не шире своего места. Здесь, пока DataForSEO не ответил: дальше у товаров свои цифры и «по теме» нет
  const topicPhone = await newPage({ width: 390, height: 844 })
  const chipsFit = sel => topicPhone.locator(sel).evaluateAll(ls => ls.map(l => ({
    byTopic: l.textContent.includes('по теме'),
    fits: l.getBoundingClientRect().right <= l.parentElement.getBoundingClientRect().right + 0.5 && l.scrollWidth <= l.clientWidth + 1,
  })))
  const gridChips = await chipsFit('[data-testid=offer-demand-level]')
  if (SHOTS) {
    const topicCard = topicPhone.locator('[data-testid=offer-card]', { hasText: 'PO-1016' })
    await topicCard.scrollIntoViewIfNeeded()
    await topicCard.screenshot({ path: `${SHOTS}/offer-topic-390.png` })
  }
  await topicPhone.locator('[data-testid=offers-view-list]').click()
  await topicPhone.locator('[data-testid=offer-row]').first().waitFor({ timeout: 10000 })
  const rowChips = await chipsFit('[data-testid=offer-row-level]')
  const fitText = list => `${list.filter(c => c.fits).length} из ${list.length}, «по теме» — ${list.filter(c => c.byTopic).length}`
  check(gridChips.some(c => c.byTopic) && gridChips.every(c => c.fits) && rowChips.some(c => c.byTopic) && rowChips.every(c => c.fits), `метка «по теме» на телефоне — в углу фото и в строке списка помещается: ${fitText(gridChips)}; ${fitText(rowChips)}`)
  if (SHOTS) {
    const topicRow = topicPhone.locator('[data-testid=offer-row]', { hasText: 'PO-1016' })
    await topicRow.scrollIntoViewIfNeeded()
    await topicRow.screenshot({ path: `${SHOTS}/offer-topic-row-390.png` })
  }
  await topicPhone.context().close()

  // 1.12.2026: запрос — в два слова; разобранное по прежнему правилу (без пометки v) ИИ разбирает заново, один раз.
  // Ключи jsonb идут по длине — «v» первым
  const offer13 = psql(`SELECT id FROM public.supplier_offers WHERE channel_id = :'c' AND post_url LIKE '%/1013';`, { c: openId })
  const offer19 = psql(`SELECT id FROM public.supplier_offers WHERE channel_id = :'c' AND post_url LIKE '%/1019';`, { c: openId })
  psql(`UPDATE public.supplier_offers SET demand_guess = '[{"query": "похожие игрушки 1013 с лифтом", "topic": null}]' WHERE id = :'o';`, { o: offer13 })
  const guess19 = () => psql(`SELECT coalesce(demand_guess::text, 'null') || ' ' || coalesce(guessed_at::text, '-') FROM public.supplier_offers WHERE id = :'o';`, { o: offer19 })
  const g19Before = guess19()
  await reload(page)
  const oldRuleLeft = sp(await page.locator('[data-testid=offers-guess-state]').textContent())
  const oldRuleBefore = ai.guesses.length
  await noToasts(page)
  const oldRuleListed = listed(page)
  await page.locator('[data-testid=offers-queries]').click()
  const oldRuleToast = toastWith(page, 'ИИ разобрал').last()
  await oldRuleToast.waitFor({ timeout: 60000 })
  await oldRuleListed
  await painted(page)
  const g13 = JSON.parse(psql(`SELECT demand_guess::text FROM public.supplier_offers WHERE id = :'o';`, { o: offer13 }))
  check(oldRuleLeft === 'Не разобрано ИИ: 1 товар.' && sp(await oldRuleToast.textContent()) === 'ИИ разобрал: 1 товар' && ai.guesses.length === oldRuleBefore + 1 && ai.guesses.at(-1).items === 1 && JSON.stringify(g13) === JSON.stringify([{ v: 2, query: 'похожие игрушки 1013', topic: null }]), `разобранное по прежнему правилу — заново, один раз и с пометкой: «${oldRuleLeft}» → ${JSON.stringify(g13)}, запросов к модели ${ai.guesses.length - oldRuleBefore}`)
  // Пост без товаров (PO-1019) разбирать нечего: не считается и не берётся — иначе вставал бы в каждый проход
  check(guess19() === g19Before && g19Before.startsWith('null') && await page.locator('[data-testid=offers-guess-state]').count() === 0, `после — «Не разобрано ИИ» нет, пост без товаров не тронут: ${g19Before}`)
  await page.locator('[data-testid=offers-demand-none]').click()
  await painted(page)
  const noneNames = await cards(page).locator('[data-testid=offer-name]').evaluateAll(ns => ns.map(n => n.textContent.trim()))
  check(noneNames.length > 0 && !noneNames.includes('Игрушка PO-1020'), `«Темы нет» — без товара с темой по смыслу: ${noneNames.length} карточек`)
  await page.locator('[data-testid=offers-demand-all]').click()
  await painted(page)
  if (SHOTS)
    await page.locator('[data-testid=offer-card]', { hasText: 'PO-1020' }).screenshot({ path: `${SHOTS}/offer-meaning.png` })

  console.log('\n== точный спрос: запросы покупателя и DataForSEO')
  // Запросы подобраны сами после сбора и «Прочитать»: текстом, без фото, пачками
  const ownQueries = () => JSON.parse(psql(`SELECT json_build_object('with', count(*) FILTER (WHERE o.search_queries IS NOT NULL), 'read', count(*) FILTER (WHERE jsonb_typeof(o.read_items) = 'array' AND jsonb_array_length(o.read_items) > 0), 'sample', (SELECT o2.search_queries FROM public.supplier_offers o2 WHERE o2.post_url LIKE '%/1023' AND o2.channel_id = :'c' LIMIT 1)) FROM public.supplier_offers o JOIN public.supplier_channels c ON c.id = o.channel_id JOIN public.suppliers s ON s.id = c.supplier_id WHERE s.name IN ('${SUPPLIER_OPEN}', '${SUPPLIER_CLOSED}') AND o.status = 'new';`, { c: openId }))
  const q0 = ownQueries()
  check(q0.with > 0 && q0.with >= q0.read && ai.queries.length > 0 && ai.queries.every(r => r.model === VISION && r.format === 'json_schema' && !r.images && r.items <= 40 && r.typeFirst), `запросы подобраны у прочитанных: ${q0.with} из ${q0.read}, запросов к модели ${ai.queries.length}, без фото, по схеме, первая фраза — сам товар`)
  check(JSON.stringify(q0.sample) === JSON.stringify([['игрушка po 1023 точно', 'игрушка po 1023 купить'], ['набор b 2 точно', 'набор b 2 купить'], ['набор b 3 точно', 'набор b 3 купить'], ['набор b 4 точно', 'набор b 4 купить']].map(l => [{ v: 3 }, ...l])), `фразы по товарам поста, в их порядке, с пометкой правила первой, «кукла» одним словом — мимо: ${JSON.stringify(q0.sample)}`)
  // Разбор ИИ (22.11.2026) — тоже сам после сбора: текстом, со списком тем, пачками
  const ownGuess = () => JSON.parse(psql(`SELECT json_build_object('with', count(*) FILTER (WHERE o.demand_guess IS NOT NULL), 'read', count(*) FILTER (WHERE jsonb_typeof(o.read_items) = 'array' AND jsonb_array_length(o.read_items) > 0), 'sample', (SELECT o2.demand_guess FROM public.supplier_offers o2 WHERE o2.post_url LIKE '%/1023' AND o2.channel_id = :'c' LIMIT 1)) FROM public.supplier_offers o JOIN public.supplier_channels c ON c.id = o.channel_id JOIN public.suppliers s ON s.id = c.supplier_id WHERE s.name IN ('${SUPPLIER_OPEN}', '${SUPPLIER_CLOSED}') AND o.status = 'new';`, { c: openId }))
  const g0 = ownGuess()
  check(g0.read > 0 && g0.with >= g0.read && ai.guesses.length > 0 && ai.guesses.every(r => r.model === VISION && r.format === 'json_schema' && !r.images && r.items <= 40 && r.topics > 0), `разбор ИИ у прочитанных: ${g0.with} из ${g0.read}, запросов к модели ${ai.guesses.length}, без фото, по схеме, со списком тем`)
  check(JSON.stringify(g0.sample) === JSON.stringify(['1023', '2', '3', '4'].map(n => ({ v: 2, query: `похожие игрушки ${n}`, topic: null }))), `разбор по товарам поста, в их порядке, строчными: ${JSON.stringify(g0.sample)}`)
  const narrowLine = async () => sp(await page.locator('[data-testid=offers-narrow]').innerText())
  const before = await narrowLine()
  // Доли «Спрос в Google» (макет «SupplierChannels.dc.html», 1.12.2026) — как расчёт в базе; до проверки фразы ждут
  const coverBefore = await coverOnPage(page)
  const coverBeforeDb = coverInDb()
  check(JSON.stringify(coverBefore) === JSON.stringify(coverBeforeDb) && coverBefore.waiting > 0 && coverBefore.exact + coverBefore.approx === 0, `доли до проверки — как в базе: ${JSON.stringify(coverBefore)} (в базе ${JSON.stringify(coverBeforeDb)})`)
  check(/Не проверено: \d+ запрос/.test(before) && await page.locator('[data-testid=offers-check-demand]').count() === 1 && sp(await page.locator('[data-testid=offers-check-demand]').innerText()).startsWith('Узнать спрос · ≈ $'), `до проверки — «${before}», кнопка «Узнать спрос» с ценой`)
  check(await page.locator('[data-testid=offer-narrow]').count() === 0 && await page.locator('[data-testid=offer-topic]').count() > 0, 'пока DataForSEO не ответил — спрос по темам, как прежде')
  // 21.11.2026, как на бою: цифра есть у одной фразы одного товара (пришла с «Новыми запросами»).
  // Было: у всех остальных — «Спрос: нет данных», «Высокий спрос» пуст. Остальные — по своей теме
  psql(`INSERT INTO public.market_demand_keywords (keyword, search_volume) VALUES ('игрушка po 1023 купить', 40);`)
  await reload(page)
  const partialLevel = article => page.locator('[data-testid=offer-card]', { hasText: article }).locator('[data-testid=offer-demand-level]').evaluate(e => e.dataset.level)
  const p16 = await partialLevel('PO-1016')
  const p13 = await partialLevel('PO-1013')
  const p23 = await partialLevel('PO-1023')
  check(p16 === 'high' && p13 === 'low' && p23 === 'mid', `одна проверенная фраза: у остальных — уровень темы (PO-1016 ${p16}, PO-1013 ${p13}), у товара с цифрой — по фразе (PO-1023 ${p23})`)
  const partialCards = await page.locator('[data-testid=offer-card]').evaluateAll(els => els.map(el => ({
    topicVolume: !!el.querySelector('[data-testid=offer-demand-volume]'),
    level: el.querySelector('[data-testid=offer-demand-level]')?.dataset.level,
  })))
  const withTopic = partialCards.filter(c => c.topicVolume)
  check(withTopic.length > 0 && withTopic.every(c => c.level !== 'unknown'), `у товаров с цифрами темы нет «нет данных»: ${withTopic.length} с темой, «нет данных» у ${withTopic.filter(c => c.level === 'unknown').length}`)
  await page.locator('[data-testid=offers-demand-high]').click()
  await painted(page)
  const partialHigh = await cards(page).locator('[data-testid=offer-name]').evaluateAll(ns => ns.map(n => n.textContent.trim()))
  check(partialHigh[0] === 'Игрушка PO-1016', `«Высокий спрос» не пуст — высокий по теме: ${partialHigh.join(', ')}`)
  await page.locator('[data-testid=offers-demand-all]').click()
  await painted(page)
  psql(`DELETE FROM public.market_demand_keywords WHERE keyword = 'игрушка po 1023 купить';`)
  await reload(page)
  // Без ключа DataForSEO — отказ базы текстом
  await noToasts(page)
  await page.locator('[data-testid=offers-check-demand]').click()
  await toastWith(page, 'Ключ DataForSEO не задан').waitFor({ timeout: 30000 })
  check(!dfs.requests.length, 'без ключа — в DataForSEO не ходили, «Ключ DataForSEO не задан»')

  psqlSuper(`ALTER ROLE authenticator IN DATABASE postgres SET app.market_demand_api = 'http://host.docker.internal:${DFS_PORT}';`)
  gucSet = true
  await restartRest()
  if (!(await dfsPing()))
    throw new Error('база не достучалась до заглушки DataForSEO через host.docker.internal')
  psql(`SELECT vault.create_secret(:'s', 'dataforseo_credentials');`, { s: JSON.stringify({ login: DFS_LOGIN, password: DFS_PASSWORD }) })
  const phrases = psql(`SELECT cardinality(public.supplier_offer_phrases(1000));`)
  await noToasts(page)
  const relisted = listed(page)
  await page.locator('[data-testid=offers-check-demand]').click()
  const doneToast = toastWith(page, 'DataForSEO ответил').last()
  await doneToast.waitFor({ timeout: 200000 })
  await relisted
  await painted(page)
  const sent = dfs.requests.filter(r => r.url === '/v3/keywords_data/google_ads/search_volume/live')
  check(sent.length === 1 && sent[0].good && sent[0].task.location_code === 2398 && sent[0].task.language_code === 'ru' && sent[0].task.keywords.length === Number(phrases) && !sent[0].task.keywords.includes('кукла'), `одна задача search_volume по Казахстану: ${sent[0]?.task.keywords.length} фраз из ${phrases}, «кукла» не ушла`)
  const sentWords = sent[0]?.task.keywords ?? []
  const likeSent = sentWords.filter(k => k.startsWith('похожие игрушки ')).length
  check(likeSent > 0 && sentWords.slice(0, likeSent).every(k => k.startsWith('похожие игрушки ')), `примерные запросы — в той же задаче, первыми: ${likeSent} из ${sentWords.length}`)
  check(sp(await doneToast.textContent()) === `DataForSEO ответил: ${phrases} ${Number(phrases) % 10 === 1 && Number(phrases) % 100 !== 11 ? 'запрос' : [2, 3, 4].includes(Number(phrases) % 10) && ![12, 13, 14].includes(Number(phrases) % 100) ? 'запроса' : 'запросов'}`, `уведомление: «${sp(await doneToast.textContent())}»`)
  const after = await narrowLine()
  const coverAfter = await coverOnPage(page)
  const coverAfterDb = coverInDb()
  const doneText = await page.locator('[data-testid=offers-narrow-done]').count() ? sp(await page.locator('[data-testid=offers-narrow-done]').textContent()) : ''
  check(doneText === 'Спрос узнан для всех' && await page.locator('[data-testid=offers-check-demand]').count() === 0, `после ответа — «Спрос узнан для всех», кнопки нет: «${after}»`)
  check(JSON.stringify(coverAfter) === JSON.stringify(coverAfterDb) && coverAfter.waiting === 0 && coverAfter.exact + coverAfter.approx > 0, `доли после ответа — как в базе, ждущих нет: ${JSON.stringify(coverAfter)} (в базе ${JSON.stringify(coverAfterDb)})`)
  if (SHOTS) {
    await page.mouse.move(5, 5)
    await page.locator('[data-testid=offers-channels]').screenshot({ path: `${SHOTS}/channels-1366.png` })
  }
  // «Без цифр» (отступление от макета): проверено, а Google цифр не дал — у одного товара все его фразы без цифр
  const silenced = psql(`WITH it AS (
    SELECT o.search_queries -> 0 AS exact, o.demand_guess -> 0 ->> 'query' AS guess
    FROM public.supplier_offers o
    WHERE o.status = 'new' AND jsonb_typeof(o.search_queries -> 0) = 'array' AND o.demand_guess -> 0 ->> 'v' = '2'
    ORDER BY o.posted_at DESC, o.id LIMIT 1
  ), ph AS (
    SELECT jsonb_array_elements_text(exact) AS p FROM it UNION SELECT guess FROM it WHERE guess IS NOT NULL
  )
  SELECT coalesce(json_agg(json_build_object('k', k.keyword, 'v', k.search_volume)), '[]') FROM public.market_demand_keywords k JOIN ph ON ph.p = k.keyword;`)
  psql(`UPDATE public.market_demand_keywords SET search_volume = NULL WHERE keyword IN (SELECT s.k FROM json_to_recordset(:'s'::json) AS s(k text, v int));`, { s: silenced })
  await reload(page)
  const coverSilent = await coverOnPage(page)
  const coverSilentDb = coverInDb()
  if (SHOTS)
    await page.locator('[data-testid=offers-narrow]').screenshot({ path: `${SHOTS}/channels-none-1366.png` })
  psql(`UPDATE public.market_demand_keywords k SET search_volume = s.v FROM json_to_recordset(:'s'::json) AS s(k text, v int) WHERE k.keyword = s.k;`, { s: silenced })
  check(JSON.parse(silenced).length > 0 && JSON.stringify(coverSilent) === JSON.stringify(coverSilentDb) && coverSilent.none > 0 && coverSilent.waiting === 0, `фразы товара без цифр — «Без цифр», как в базе: ${JSON.stringify(coverSilent)} (в базе ${JSON.stringify(coverSilentDb)}), фраз ${JSON.parse(silenced).length}`)
  // Вторая перезагрузка подряд обрывала запрос профиля — «Failed to fetch» в консоли: сначала дождаться тишины
  await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => {})
  await reload(page)
  check(JSON.stringify(await coverOnPage(page)) === JSON.stringify(coverAfter), 'цифры вернули — доли прежние')
  const narrowOf = article => page.locator('[data-testid=offer-card]', { hasText: article }).evaluate(el => ({
    level: el.querySelector('[data-testid=offer-demand-level]')?.dataset.level,
    phrase: el.querySelector('[data-testid=offer-narrow-phrase]')?.textContent.trim(),
    volume: el.querySelector('[data-testid=offer-narrow-volume]')?.textContent.replace(/\s+/g, ' ').trim(),
    topic: el.querySelector('[data-testid=offer-topic]')?.textContent.replace(/\s+/g, ' ').trim(),
    more: el.querySelector('[data-testid=offer-narrow-more]')?.textContent.replace(/\s+/g, ' ').trim(),
    items: [...el.querySelectorAll('[data-testid=offer-item-narrow]')].map(e => e.textContent.replace(/\s+/g, ' ').trim()),
    source: el.querySelector('[data-testid=offer-demand-level]')?.dataset.source,
    label: el.querySelector('[data-testid=offer-demand-level]')?.textContent.replace(/\s+/g, ' ').trim(),
    guess: ['offer-guess-phrase', 'offer-guess-volume'].map(s => el.querySelector(`[data-testid=${s}]`)?.textContent.replace(/\s+/g, ' ').trim()).join(' — '),
  }))
  const n16 = await narrowOf('PO-1016')
  const n13 = await narrowOf('PO-1013')
  const n18 = await narrowOf('PO-1018')
  check(n16.level === 'high' && n16.phrase === '«игрушка po 1016 точно»' && n16.volume === '5 000 поисков в месяц' && n16.topic.startsWith('Тема «Проверка спроса»'), `PO-1016 — высокий по своей фразе, тема фоном: ${JSON.stringify(n16)}`)
  const n23 = await narrowOf('PO-1023')
  check(n16.more === 'ещё: «игрушка po 1016 купить» 5 000', `у товара — и другие фразы с цифрами: «${n16.more}»`)
  check(JSON.stringify(n23.items) === JSON.stringify(['Ищут «набор b 2 точно» — 70 в месяц', 'Ищут «набор b 3 точно» — 70 в месяц']), `второй и третий товар поста — свой спрос: ${JSON.stringify(n23.items)}`)
  // 30.11.2026: уровень фразы — по числу поисков, не третями; 30 — ровно с границы «среднего»
  check(n13.level === 'mid' && n13.source === 'narrow' && n13.volume === '30 поисков в месяц', `PO-1013 — фраза 30 поисков в месяц: «средний», по фразе, а не по теме: ${JSON.stringify(n13)}`)
  // 22.11.2026: по названию не ищут (было — «спроса нет») — уровень по примерному запросу; 20 в месяц — низкий
  check(n18.level === 'low' && n18.source === 'type' && n18.volume === 'ищут слишком редко — цифр нет' && n18.guess === '«похожие игрушки 1018» — 20 поисков в месяц', `PO-1018 — по названию не ищут, уровень по примерному запросу: ${JSON.stringify(n18)}`)
  check(n16.source === 'narrow' && n16.guess === '«похожие игрушки 1016» — 480 поисков в месяц', `у PO-1016 уровень по своей фразе, примерный — рядом: ${n16.guess}`)
  check(n16.label === 'Спрос высокий' && n13.label === 'Спрос средний' && n18.label === 'Спрос низкий', `уровень по своей фразе и по примерному запросу — без «по теме»: ${n16.label}, ${n13.label}, ${n18.label}`)
  if (SHOTS)
    await page.locator('[data-testid=offer-card]', { hasText: 'PO-1018' }).screenshot({ path: `${SHOTS}/offer-type.png` })
  await page.locator('[data-testid=offers-demand-high]').click()
  await painted(page)
  const hiNames = await cards(page).locator('[data-testid=offer-name]').evaluateAll(ns => ns.map(n => n.textContent.trim()))
  const hiLevels = await cards(page).locator('[data-testid=offer-demand-level]').evaluateAll(ls => ls.map(l => l.dataset.level))
  check(hiNames[0] === 'Игрушка PO-1016' && hiLevels.length > 0 && hiLevels.every(l => l === 'high') && !hiNames.some(n => /PO-101[38]$/.test(n)), `«Высокий спрос» — по фразам товара: ${hiNames.join(', ')}`)
  if (SHOTS)
    await page.screenshot({ path: `${SHOTS}/narrow-high-1366.png`, fullPage: true })
  await page.locator('[data-testid=offers-demand-all]').click()
  await painted(page)
  if (SHOTS)
    await page.screenshot({ path: `${SHOTS}/narrow-all-1366.png`, fullPage: true })
  await noToasts(page)
  const resend = await api('/api/admin/supplier-offers/demand', adminToken, {})
  // Отказ «ключ не задан» выше — ожидаемый, не сбой страницы; ключ DataForSEO дальше не нужен («батарейки» ждут «ключа нет»)
  failedResponses.splice(0, failedResponses.length, ...failedResponses.filter(r => r !== '400 /api/admin/supplier-offers/demand'))
  psql(`DELETE FROM vault.secrets WHERE name = 'dataforseo_credentials';`)
  check(resend.status === 400 && resend.json?.message?.startsWith('Проверять нечего') && sent.length === dfs.requests.filter(r => r.url.endsWith('/live')).length, `повторно — «проверять нечего», в DataForSEO не ходили: ${resend.status}`)

  console.log('\n== запросы по новому правилу (2.12.2026): первым — сам товар, подобранное прежде — заново, один раз')
  // Владелец: «он слишком узко ищет и поэтому цифр нет». Подобранное прежним правилом — без пометки
  // текущего правила ({"v": 3} с 14.12.2026): на бою так у всех постов до выкатки и у подобранного старой вкладкой после неё.
  // Прежние фразы остаются как есть (DataForSEO их уже проверял), впереди — новая первая: сам товар
  const offer23 = psql(`SELECT id FROM public.supplier_offers WHERE channel_id = :'c' AND post_url LIKE '%/1023';`, { c: openId })
  const q23 = () => JSON.parse(psql(`SELECT search_queries::text FROM public.supplier_offers WHERE id = :'o';`, { o: offer23 }))
  const q23Saved = psql(`SELECT search_queries::text FROM public.supplier_offers WHERE id = :'o';`, { o: offer23 })
  const q23At = psql(`SELECT queries_at::text FROM public.supplier_offers WHERE id = :'o';`, { o: offer23 })
  psql(`UPDATE public.supplier_offers SET search_queries = :'q'::jsonb WHERE id = :'o';`, { o: offer23, q: JSON.stringify([['игрушка po 1023 узко с проекцией', 'игрушка po 1023 купить'], ['набор b 2 узко'], [], ['набор b 4 точно']]) })
  psql(`INSERT INTO public.market_demand_keywords (keyword, search_volume) VALUES ('игрушка po 1023 узко с проекцией', 40), ('набор b 2 узко', NULL);`)
  await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => {})
  await reload(page)
  const dueText = sp(await page.locator('[data-testid=offers-narrow-state]').textContent())
  const dueButton = await page.locator('[data-testid=offers-queries]').count()
  if (SHOTS)
    await page.locator('[data-testid=offers-narrow]').screenshot({ path: `${SHOTS}/channels-repick-1366.png` })
  const askedBefore = ai.queries.length
  await noToasts(page)
  const repickListed = listed(page)
  await page.locator('[data-testid=offers-queries]').click()
  const repickToast = toastWith(page, 'Запросы покупателей подобраны').last()
  await repickToast.waitFor({ timeout: 60000 })
  await repickListed
  await painted(page)
  const repickText = sp(await repickToast.textContent())
  const repickAsked = ai.queries.slice(askedBefore)
  check(dueText === 'Ждут подбора запросов: 1 товар.' && dueButton === 1 && repickText === 'Запросы покупателей подобраны: 1 товар' && repickAsked.length === 1 && repickAsked[0].items === 4 && repickAsked[0].typeFirst, `подобранное прежним правилом — «${dueText}», кнопка ${dueButton}; одним запросом к модели по новому правилу: ${JSON.stringify(repickAsked)}; «${repickText}»`)
  const q23After = q23()
  check(JSON.stringify(q23After) === JSON.stringify([
    [{ v: 3 }, 'игрушка po 1023 точно', 'игрушка po 1023 узко с проекцией', 'игрушка po 1023 купить'],
    [{ v: 3 }, 'набор b 2 точно', 'набор b 2 узко'],
    [{ v: 3 }, 'набор b 3 точно', 'набор b 3 купить'],
    [{ v: 3 }, 'набор b 4 точно'],
  ]), `пометка первой, впереди прежних — новая первая фраза, прежние как были; у товара без прежних фраз — все новые; повторов нет: ${JSON.stringify(q23After)}`)
  const card23 = sp(await page.locator('[data-testid=offer-card]', { hasText: 'PO-1023' }).locator('[data-testid=offer-narrow]').innerText())
  const coverRepick = await coverOnPage(page)
  const coverRepickDb = coverInDb()
  check(card23.includes('игрушка po 1023 узко с проекцией') && card23.includes('игрушка po 1023 точно') && !/object|\{|\bv\b/.test(card23) && JSON.stringify(coverRepick) === JSON.stringify(coverRepickDb), `на карточке — новая и прежняя фразы, пометки не видно: «${card23}»; доли как в базе: ${JSON.stringify(coverRepick)} (в базе ${JSON.stringify(coverRepickDb)})`)
  // Один раз: подобранное по новому правилу второй раз не берётся — ни кнопкой, ни сервером
  const again = await api('/api/admin/supplier-offers/queries', adminToken, {})
  check(await page.locator('[data-testid=offers-narrow-state]').count() === 0 && await page.locator('[data-testid=offers-queries]').count() === 0 && again.status === 200 && again.json?.done === 0 && again.json?.left === 0 && ai.queries.length === askedBefore + 1, `второй раз не подбирается: «Ждут подбора» и кнопки нет, сервер — ${JSON.stringify(again.json)}, к модели не ходили`)
  psql(`UPDATE public.supplier_offers SET search_queries = :'q'::jsonb, queries_at = :'t'::timestamptz WHERE id = :'o';`, { o: offer23, q: q23Saved, t: q23At })
  psql(`DELETE FROM public.market_demand_keywords WHERE keyword IN ('игрушка po 1023 узко с проекцией', 'набор b 2 узко');`)
  await reload(page)
  // Дальше «На сайт» сразу уходит со страницы — недогруженный запрос профиля оборвался бы: «Failed to fetch» в консоли
  await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => {})

  console.log('\n== «На сайт»')
  const offerIdOf = m => psql(`SELECT id FROM public.supplier_offers WHERE channel_id = :'c' AND message_id = ${m};`, { c: openId })
  // Не дождались — false, а не обрыв стража: на сборке без «Текстов для сайта» видно, какие проверки не прошли
  const appeared = (locator, timeout = 30000) => locator.waitFor({ timeout }).then(() => true, () => false)
  const textOf = async locator => (await locator.count()) ? sp(await locator.first().textContent()) : ''
  const clickIf = async locator => (await locator.count()) > 0 && await locator.first().click().then(() => true)
  check(await page.locator('[data-testid=offer-card]', { hasText: 'PO-1023' }).locator('[data-testid=offer-to-site]').count() === 3, 'несколько товаров в посте — «На сайт» у каждого из показанных')
  const unreadText = await api('/api/admin/content-writer/product', adminToken, { id: offerIdOf(1019), item: 0 })
  check(unreadText.status === 409 && unreadText.json?.message?.startsWith('ИИ ещё не прочитал этот товар') && !ai.writes.length, `тексты для товара, которого ИИ в посте не нашёл, — 409, к модели не ходили: ${unreadText.status} «${unreadText.json?.message}»`)

  const dupId = psql(`INSERT INTO public.products (name, slug, price, sku) VALUES ('Проверка дубля', :'s', 100, 'PO-1014') RETURNING id;`, { s: `probe-offer-dup-${stamp}` }).split('\n')[0]
  // Ответ ИИ про PO-1014 придержан: пока модель пишет, SEO-описание правят руками — подстановка его не трогает
  ai.hold = new Promise(r => ai.release = r)
  const form = await newPage({ width: 1366, height: 900 }, `/admin/products/new?offer=${offerIdOf(1014)}`, false)
  await form.locator('[data-testid=draft-duplicate]').waitFor({ timeout: 30000 })
  // С 2.12.2026 — та же сверка, что «Есть у нас» на карточке поставщика, с остатком
  check(sp(await form.locator('[data-testid=draft-duplicate]').textContent()) === 'Этот товар уже есть у нас: «Проверка дубля», арт. PO-1014, на складе нет. Второй карточкой его заводить не нужно. Открыть товар' && await form.locator(`[data-testid=draft-duplicate] a[href="/admin/products/${dupId}"]`).count() === 1, 'артикул уже на сайте — предупреждение с остатком и ссылка на товар')
  check(await form.locator('#cost_price').inputValue() === '2500', `цена с фото — тоже в закупочную: ${await form.locator('#cost_price').inputValue()}`)
  // ИИ — только по кнопке (26.11.2026): «будут ситуации, когда я не захочу добавлять такой товар, а токены были уже потрачены»
  const start14 = form.locator('[data-testid=ai-writer-start]')
  const idle14 = await appeared(start14)
  await sleep(1500)
  check(idle14 && await textOf(start14) === 'Сгенерировать' && (await textOf(form.locator('[data-testid=ai-writer]'))).includes('Токены тратятся, только когда нажмёте «Сгенерировать»') && !ai.writes.some(w => w.article === 'PO-1014'), `форма открылась — к модели не ходили, над формой «Сгенерировать»: запросов текстов ${ai.writes.filter(w => w.article === 'PO-1014').length}`)
  if (SHOTS)
    await form.locator('[data-testid=ai-writer]').screenshot({ path: `${SHOTS}/ai-writer-idle-1366.png` })
  await clickIf(start14)
  const writing = await appeared(form.locator('[data-testid=ai-writer-status]'))
  check(writing && (await textOf(form.locator('[data-testid=ai-writer]'))).includes('ИИ пишет название и описание, подбирает раздел и бренд'), '«Сгенерировать» — ИИ пишет тексты, «Пишу…» над формой')
  await form.locator('#seo_description').fill(OWN_SEO)
  ai.release()
  ai.hold = null
  const t14 = TEXTS['PO-1014']
  const wrote14 = await appeared(form.locator('[data-testid=ai-writer-filled]'))
  const f14 = await form.evaluate(() => ({ name: document.querySelector('#name')?.value, description: document.querySelector('#description')?.value, seo: document.querySelector('#seo_description')?.value }))
  const filled14 = await textOf(form.locator('[data-testid=ai-writer-filled]'))
  check(wrote14 && filled14 === 'Подставлено в форму: название, описание, раздел, бренд.' && f14.name === t14.name && f14.description === t14.description && f14.seo === OWN_SEO, `SEO-описание, написанное, пока ИИ отвечал, — не затёрто, остальное подставлено: «${filled14}»`)
  check(await textOf(form.locator('[data-testid=ai-writer-brand]')) === `Бренд: ${PROBE_BRAND}` && await form.getByRole('combobox').filter({ hasText: PROBE_BRAND }).count() === 1 && await form.locator('[data-testid=ai-brand]').count() === 0 && !ai.searches.length, 'бренд из списка сайта — выбран в форме, «Создать бренд» нет')
  // Расход (24.11.2026): заглушка отвечает 1000 токенов мимо кеша, 4000 в кеш, 500 из кеша и 600 ответа —
  // по ценам Sonnet 5.5 это $0,01805, по курсу заглушки 450 ₸ — 8,1 ₸
  // Строки — блоками, без пробела между ними: textContent всей строки их склеивает, сверять по одной
  const usageLines = async root => (await root.locator('[data-testid=ai-writer-usage] > span').allTextContents()).map(sp)
  const SPENT_LINE = 'Расход: 6 100 токенов (запрос 5 500, ответ 600) ≈ 8,1 ₸ · $0,018'
  const RATE_LINE = 'Курс Нацбанка на 23.11.2026: 450,00 ₸ за $'
  // «Описания …: N токенов» — журнал модели описаний, вход вместе с кешем; денег в строке нет — они в остатке бюджета
  const writerLineOk = (line, period) => {
    const m = new RegExp(`^Описания \\(Claude Sonnet 5\\.5\\) ${period}: ([\\d ]+) токен[а-я]*$`).exec(line ?? '')
    return !!m && Number(m[1].replace(/ /g, '')) === ai.textSpent.in + ai.textSpent.out
  }
  const lines14 = await usageLines(form)
  check(lines14[0] === SPENT_LINE && lines14.at(-1) === RATE_LINE, `под ответом — расход в токенах, тенге и долларах и курс с датой — курс заглушки, не nationalbank.kz и не из кода: ${JSON.stringify([lines14[0], lines14.at(-1)])}`)
  check(lines14.length === 4 && writerLineOk(lines14[1], 'за 30 дней') && lines14[2] === 'Бюджет ИИ не задан — задайте сумму на счёте Anthropic в «Умном закупе», карточка «Бюджет ИИ»: здесь будет видно, на сколько описаний хватит', `бюджета нет — всё на описания за 30 дней по журналу (${ai.textSpent.in}/${ai.textSpent.out}) и подсказка, где задать бюджет: ${JSON.stringify(lines14.slice(1, 3))}`)
  // Ответ — у товара поставщика (26.11.2026): «контент, который был сгенерирован, должен сохраняться даже после перезагрузки»
  const saved14 = await textOf(form.locator('[data-testid=ai-writer-saved]'))
  const stored14 = JSON.parse(psql(`SELECT coalesce(written_texts->'0', 'null') FROM public.supplier_offers WHERE id = :'o';`, { o: offerIdOf(1014) }))
  check(saved14 === 'Ответ сохранён — после перезагрузки страницы он вернётся без новых трат.' && stored14?.name === t14.name && stored14.description === t14.description && stored14.usage?.output === 600 && !('budget' in stored14) && !Number.isNaN(Date.parse(stored14.writtenAt)), `ответ сохранён у товара поставщика — тексты и расход, без остатка бюджета: «${saved14}» · ${stored14 ? Object.keys(stored14).join(',') : 'в базе пусто'}`)
  const writes14 = ai.writes.filter(w => w.article === 'PO-1014').length
  await form.reload({ waitUntil: 'networkidle' })
  const back14 = await appeared(form.locator('[data-testid=ai-writer-filled]'))
  await sleep(1000)
  const r14 = await form.evaluate(() => ({ name: document.querySelector('#name')?.value, description: document.querySelector('#description')?.value, seo: document.querySelector('#seo_description')?.value }))
  const savedBack = await textOf(form.locator('[data-testid=ai-writer-saved]'))
  check(back14 && r14.name === t14.name && r14.description === t14.description && r14.seo === t14.seo_description && /^Написано \d\d\.\d\d в \d\d:\d\d — взято сохранённое, токены не потрачены\.$/.test(savedBack) && ai.writes.filter(w => w.article === 'PO-1014').length === writes14, `после перезагрузки — сохранённые тексты в форме, к модели не ходили: «${savedBack}», запросов текстов +${ai.writes.filter(w => w.article === 'PO-1014').length - writes14}`)
  const back14Lines = await usageLines(form)
  await form.setViewportSize({ width: 390, height: 844 })
  const restoredPhone = await form.locator('[data-testid=ai-writer]').evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= window.innerWidth + 0.5 && document.documentElement.scrollWidth <= window.innerWidth).catch(() => false)
  check(restoredPhone, 'сохранённый ответ на телефоне 390 px — карточка в ширину экрана, без горизонтальной прокрутки')
  if (SHOTS)
    await form.locator('[data-testid=ai-writer]').screenshot({ path: `${SHOTS}/ai-writer-restored-390.png` })
  await form.setViewportSize({ width: 1366, height: 900 })
  check(await textOf(form.locator('[data-testid=ai-writer-filled]')) === 'Подставлено в форму: название, описание, SEO-описание, раздел, бренд.' && back14Lines.length === 2 && back14Lines[0] === SPENT_LINE.replace('Расход:', 'Расход тогда:') && back14Lines[1] === RATE_LINE && await textOf(form.locator('[data-testid=ai-writer-retry]')) === 'Написать заново' && await form.locator('[data-testid=ai-writer-start]').count() === 0, `у сохранённого — расход того раза без остатка бюджета, «Написать заново»: ${JSON.stringify(back14Lines)}`)
  await form.context().close()

  // Бюджет ИИ на время второго описания (24.11.2026) — строка «осталось»; батарейке ниже нужен «не задан», после проверки убрать
  const almatyToday = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Almaty' }).format(new Date())
  const todayWords = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Almaty', day: 'numeric', month: 'long' }).format(new Date())
  psql(`INSERT INTO public.ai_settings (key, value) VALUES ('ai_budget', '{"usd": 1, "since": "${almatyToday}", "resetDay": null}');`)

  // Клик со страницы, а не переход по адресу: ссылка ведёт куда надо
  await page.route('**/api/seo/notify-indexing', r => r.fulfill({ json: { success: true, indexnow: { submitted: false, urls_count: 0 }, yandex_ping: { submitted: false }, bing_ping: { submitted: false } } }))
  // Персонаж (27.11.2026): тема-франшиза по названию товара — второй темой в блоке СПРОС. Спрос у неё меньше,
  // чем у темы «низкий» (100), — иначе по признакам первой выбралась бы она сама
  psql(`INSERT INTO public.market_demand_topics (name, kind, keywords, match_terms) VALUES ('Проверка спроса персонаж', 'franchise', '{"проверка персонажа po-1013"}', '{"po-1013"}');
INSERT INTO public.market_demand_keywords (keyword, search_volume) VALUES ('проверка персонажа po-1013', 50) ON CONFLICT (keyword) DO UPDATE SET search_volume = 50;`)
  // «Прокачать ИИ» (3.12.2026): запросы, по которым Google показывает сайт, — по теме товара, только последнего
  // обновления, без «не использовать», без уже ушедших в СПРОС, без слов чужой темы («Проверка спроса средний» —
  // po-1014 — к PO-1013 не подходит) и без запросов с одним показом; правило владельца — в системном промпте
  const knowledge = psql(`SELECT to_regclass('public.ai_knowledge_phrases') IS NOT NULL;`) === 't'
  if (knowledge) {
    psql(`
INSERT INTO public.ai_knowledge_refreshes (source, window_start, window_end, phrases, pages) VALUES ('search_console', current_date - 95, current_date - 6, 1, 1) RETURNING id AS old \\gset
INSERT INTO public.ai_knowledge_refreshes (source, window_start, window_end, phrases, pages) VALUES ('search_console', current_date - 92, current_date - 3, 5, 3) RETURNING id AS cur \\gset
INSERT INTO public.ai_knowledge_phrases (source, phrase, page, page_kind, impressions, clicks, position, refresh_id) VALUES
  ('search_console', 'po-1013 прошлое обновление', '/catalog/a', 'category', 900, 0, 5, :old),
  ('search_console', 'проверка спроса po-1013', '/catalog/a', 'category', 500, 9, 3, :cur),
  ('search_console', 'po-1013 купить', '/catalog/a', 'category', 140, 2, 7.5, :cur),
  ('search_console', 'po-1013 купить', '/catalog/products/b', 'product', 10, 0, 12, :cur),
  ('search_console', 'po-1013 алматы', '/catalog/a', 'category', 60, 0, 25, :cur),
  ('search_console', 'po-1013 и po-1014 вместе', '/catalog/a', 'category', 300, 0, 4, :cur),
  ('search_console', 'po-1013 один показ', '/catalog/a', 'category', 1, 0, 2, :cur),
  ('search_console', 'po-1013 каспи', '/catalog/a', 'category', 90, 0, 9, :cur),
  ('search_console', 'совсем другое', '/catalog/z', 'category', 999, 0, 5, :cur);
INSERT INTO public.ai_knowledge_rules (kind, text) VALUES ('rule', 'Проверка правила: пиши «машинка», а не «авто»'), ('stop', 'po-1013 каспи'), ('stop', 'кукла');`)
  }
  // С 13.12.2026 у товара с разбором ИИ ПОИСК ПО САЙТУ — по виду товара (check-admin-offer-kind.mjs); здесь —
  // по теме, как прежде: разбор PO-1013 на время текста убран, потом возвращён
  const guess13 = psql(`SELECT coalesce(demand_guess::text, '') FROM public.supplier_offers WHERE id = :'o';`, { o: offerIdOf(1013) })
  psql(`UPDATE public.supplier_offers SET demand_guess = '[{"v": 2}]' WHERE id = :'o';`, { o: offerIdOf(1013) })
  await page.locator('[data-testid=offer-card]', { hasText: 'PO-1013' }).locator('[data-testid=offer-to-site]').click()
  await page.waitForURL(u => u.pathname === '/admin/products/new' && u.searchParams.get('offer') === offerIdOf(1013), { timeout: 30000 })
  const t13 = TEXTS['PO-1013']
  await appeared(page.locator('[data-testid=ai-writer-start]'))
  await clickIf(page.locator('[data-testid=ai-writer-start]'))
  const wrote13 = await appeared(page.locator('[data-testid=ai-writer-filled]'))
  await page.locator('img[src^="blob:"]').first().waitFor({ timeout: 30000 })
  const filled = await page.evaluate(() => ({
    name: document.querySelector('#name')?.value,
    description: document.querySelector('#description')?.value,
    seo: document.querySelector('#seo_description')?.value,
    sku: document.querySelector('#sku')?.value,
    slug: document.querySelector('#slug')?.value,
    cost: document.querySelector('#cost_price')?.value,
    price: document.querySelector('#price')?.value,
    photos: document.querySelectorAll('img[src^="blob:"]').length,
  }))
  const supplierShown = await page.getByRole('combobox').filter({ hasText: SUPPLIER_OPEN }).count()
  check(wrote13 && filled.name === t13.name && filled.description === t13.description && filled.seo === t13.seo_description, `ИИ — название, описание и SEO-описание в форме: «${filled.name}»`)
  const category13 = await textOf(page.locator('[data-testid=ai-writer-category]'))
  check(await textOf(page.locator('[data-testid=ai-writer-filled]')) === 'Подставлено в форму: название, описание, SEO-описание, раздел.' && category13 === `Раздел: ${CATEGORY_PATH}` && await page.getByRole('combobox').filter({ hasText: CATEGORY_CHILD }).count() === 1, `раздел — по номеру из списка сайта, выбран в форме: «${category13}»`)
  check(filled.sku === 'PO-1013' && filled.slug && filled.cost === '1013' && supplierShown === 1, `форма — артикул, закупочная цена, поставщик: ${filled.sku} · ${filled.cost} · поставщик ${supplierShown ? 'выбран' : 'нет'} · слаг ${filled.slug}`)
  check(filled.photos >= 1 && filled.price === '0', `фото поста — в галерее (${filled.photos}), розничная цена не подставлена: ${filled.price}`)
  check(sp(await page.locator('[data-testid=draft-source]').textContent()).startsWith(`Из поста поставщика — ${SUPPLIER_OPEN}`) && await page.locator('[data-testid=draft-duplicate]').count() === 0, 'над формой — откуда товар; дубля нет')
  const w13 = ai.writes.find(w => w.article === 'PO-1013')
  check(w13?.model === WRITER && w13.effort === 'low' && w13.format === 'json_schema' && w13.fields === 'name,description,seo_description,category,brand,new_brand' && w13.cache === 'ephemeral', `запрос — ${WRITER}, низкий уровень рассуждений, ответ по схеме, правила в кеше: ${JSON.stringify(w13 && { model: w13.model, effort: w13.effort, format: w13.format, cache: w13.cache })}`)
  check(w13?.rules && !w13.clipboardAnswer && w13.listed, 'в промпте — правила и задание кнопки «Скопировать промпт», без строк «Имя поля:», со списками разделов и брендов сайта')
  check(JSON.stringify(w13?.images) === '["base64 image/png как отдано"]' && w13.data.includes('- Код модели (артикул с коробки): PO-1013') && !/₸|Цена \d/.test(w13.data), `модели — фото поста из бакета и подпись без цены: ${JSON.stringify(w13?.images)}`)
  // Тексты по спросу (27.11.2026): фразы товара и его темы с поисками в месяц — в сообщении модели и строкой в карточке
  const demand13 = /СПРОС \(что покупатели ищут в Google по Казахстану, запросов в месяц\):\n([\s\S]*?)(?:\n\nПОИСК ПО САЙТУ|$)/.exec(w13?.data ?? '')?.[1] ?? ''
  check(w13?.demandRule && /^Запросы про этот товар:\n(?:- [^\n]+\n)*- игрушка po 1013 [^\n]+ — 30\n/.test(demand13) && demand13.includes('Частые запросы темы «Проверка спроса низкий»:\n- проверка спроса po-1013 — 100'), `модели — правило про спрос и блок СПРОС: фразы товара (30) и темы (100): ${JSON.stringify(demand13)}`)
  check(w13?.demandSpecific, 'правило про спрос: тип в названии — точный запрос, а не общее слово раздела; числа поисков — не в текст')
  check(demand13.endsWith('Частые запросы темы «Проверка спроса низкий»:\n- проверка спроса po-1013 — 100\nЧастые запросы темы «Проверка спроса персонаж»:\n- проверка персонажа po-1013 — 50'), `персонаж из названия товара — второй темой после темы товара: ${JSON.stringify(demand13)}`)
  const demandLine13 = await textOf(page.locator('[data-testid=ai-writer-demand]'))
  // С 14.12.2026 — сверка сервера: что вошло в текст, что нет («Написано под запросы» обещало то, чего не проверяли)
  // Текст заглушки — «Машинка на пульте Probetoys PO-1013»: слова «игрушка» в нём нет, и с 14.12.2026 сверка
  // это видит (прежде «игрушка» считалась общим словом, и «игрушка po 1013 купить» засчитывалась по одному «po 1013»)
  const warn13 = await textOf(page.locator('[data-testid=ai-writer-warnings]'))
  check(demandLine13.startsWith('Не вошли в текст: «') && /po 1013[^»]*» — 30 в мес\./.test(demandLine13) && demandLine13.includes('«проверка спроса po-1013» — 100 в мес.')
    && /Главный запрос «игрушка po 1013 [^»]+» \(30 в мес\.\) в текст не вошёл/.test(warn13), `в карточке — что не вошло, и предупреждение о главном запросе: ${demandLine13} / ${warn13}`)
  check(demandLine13.endsWith('«проверка персонажа po-1013» — 50 в мес.'), `в карточке — и запрос персонажа: ${demandLine13}`)
  if (knowledge) {
    const site13 = /ПОИСК ПО САЙТУ \(запросы, по которым Google уже показывает uhti\.kz: показов за 3 месяца и среднее место сайта\):\n([\s\S]*)$/.exec(w13?.data ?? '')?.[1] ?? ''
    check(site13 === 'Тема «Проверка спроса низкий»:\n- po-1013 купить — 150 показов, место 8\n- po-1013 алматы — 60 показов, место 25', `модели — ПОИСК ПО САЙТУ: запросы темы последнего обновления, без «не использовать», ушедших в СПРОС, чужой темы и одного показа: ${JSON.stringify(site13)}`)
    check(w13?.siteRule && w13.ownerRules === '- Проверка правила: пиши «машинка», а не «авто»', `в системном промпте — как читать ПОИСК ПО САЙТУ и правило владельца: ${JSON.stringify(w13?.ownerRules)}`)
    check(!/^- кукла —/m.test(demand13), `«не использовать» — и в СПРОС, «кукла» модели не ушла: ${JSON.stringify(demand13)}`)
    const siteHead13 = await textOf(page.locator('[data-testid=ai-writer-site] p'))
    const siteLines13 = (await page.locator('[data-testid=ai-writer-site] li').allTextContents()).map(sp)
    check(siteHead13 === 'По этим запросам Google уже показывает сайт:' && siteLines13.join(' | ') === '«po-1013 купить» — 150 показов за 3 мес. | «po-1013 алматы» — 60 показов за 3 мес.', `в карточке — запросы сайта: ${siteHead13} ${siteLines13.join(' | ')}`)
    check(await textOf(page.locator('[data-testid=ai-writer-rules]')) === 'Правил из «Прокачать ИИ» учтено: 1', 'в карточке — сколько правил учтено')
    psql(`DELETE FROM public.ai_knowledge_phrases; DELETE FROM public.ai_knowledge_refreshes; DELETE FROM public.ai_knowledge_rules;`)
  }
  else {
    check(!(w13?.data ?? '').includes('ПОИСК ПО САЙТУ') && !w13?.ownerRules, 'без миграции «Прокачать ИИ» — тексты пишутся как прежде, без знаний')
  }
  psql(`DELETE FROM public.market_demand_topics WHERE name = 'Проверка спроса персонаж'; DELETE FROM public.market_demand_keywords WHERE keyword = 'проверка персонажа po-1013';`)
  psql(`UPDATE public.supplier_offers SET demand_guess = NULLIF(:'g', '')::jsonb WHERE id = :'o';`, { g: guess13, o: offerIdOf(1013) })
  check(ai.writerRetrieved <= 1, `справка о модели текстов — не больше одной на сервер: ${ai.writerRetrieved}`)
  const lines13 = await usageLines(page)
  check(ai.rates <= 1 && lines13[0] === SPENT_LINE && lines13.at(-1) === RATE_LINE, `курс — не больше одного запроса за день на сервер (${ai.rates}), расход второго описания — той же строкой`)
  // Ждём: $1 минус весь журнал с сегодняшнего дня по ценам Haiku 5.5 и Sonnet 5.5. Описаний — по цене после перерыва:
  // 4 500 токенов начала запроса пишутся в кеш заново — $0,01925; подряд они читаются из кеша — $0,00845
  const AFTER_PAUSE = 0.01925
  const IN_ROW = 0.00845
  const CACHE_LINE = 'Описание после перерыва больше 5 минут ≈ 8,7 ₸, а подряд ≈ 3,8 ₸ — ИИ ещё помнит правила, разделы и бренды сайта'
  const PRICES = { 'anthropic/claude-haiku-5-5': [0.1, 0.5], 'anthropic/claude-sonnet-5-5': [2, 10] }
  const journal = JSON.parse(psql(`SELECT coalesce(json_agg(json_build_object('m', model, 'i', input_tokens, 'o', output_tokens)), '[]') FROM public.ai_usage_daily WHERE day >= '${almatyToday}';`))
  const rest = 1 - journal.reduce((sum, r) => sum + (r.i * (PRICES[r.m]?.[0] ?? Number.NaN) + r.o * (PRICES[r.m]?.[1] ?? Number.NaN)) / 1e6, 0)
  const left13 = /^Бюджет ИИ: осталось ≈ ([\d ]+) ₸ \(\$0,(\d{3}) из \$1,00\) — примерно на (\d+) (?:такое описание|таких описани[йя]), подряд — на ([\d ]+)$/.exec(lines13[2] ?? '')
  check(lines13.length === 5 && writerLineOk(lines13[1], `с ${todayWords}`) && left13 && Math.abs(Number(left13[1].replace(/ /g, '')) - rest * 450) <= 0.6 && Math.abs(Number(`0.${left13[2]}`) - rest) < 0.0006 && Number(left13[3]) === Math.floor(rest / AFTER_PAUSE) && Number(left13[4].replace(/ /g, '')) === Math.floor(rest / IN_ROW) && lines13[3] === CACHE_LINE, `бюджет $1 — на описания с сегодняшнего дня, осталось ≈ $${rest.toFixed(3)} по журналу (${journal.map(r => r.m.split('/')[1]).join(', ')}): ${Math.floor(rest / AFTER_PAUSE)} описаний после перерыва, ${Math.floor(rest / IN_ROW)} подряд и строка цен: ${JSON.stringify(lines13.slice(1, 4))}`)
  psql(`DELETE FROM public.ai_settings WHERE key = 'ai_budget';`)

  console.log('\n== бренда на сайте нет — заполняется вручную')
  const brandLine = await textOf(page.locator('[data-testid=ai-writer-brand]'))
  const brandBox = await textOf(page.locator('[data-testid=ai-brand]'))
  const createBrand = page.locator('[data-testid=ai-brand-create]')
  check(brandLine === `Бренд: «${NEW_BRAND}» — такого на сайте нет` && brandBox.includes('ИИ бренды в интернете не ищет') && await textOf(createBrand) === `Создать бренд «${NEW_BRAND}»`, `бренд с коробки, которого на сайте нет, — назван, рядом «Создать бренд»: «${brandLine}» · «${brandBox.slice(0, 120)}»`)
  // Дать карточке время: прежняя сборка сама шла искать бренд
  await sleep(1500)
  check(!ai.searches.length && ai.writes.filter(w => w.article === 'PO-1013').length === 1, `в интернете бренд не ищется — запросов поиска и страницы бренда: ${ai.searches.length}, текстов: ${ai.writes.filter(w => w.article === 'PO-1013').length}`)
  if (SHOTS)
    await page.locator('[data-testid=ai-writer]').screenshot({ path: `${SHOTS}/ai-writer-1366.png` })
  // Телефон: карточка с кнопкой «Создать бренд» — в ширину экрана
  await page.setViewportSize({ width: 390, height: 844 })
  const phoneCard = await page.locator('[data-testid=ai-writer]').evaluate((el) => {
    const button = el.querySelector('[data-testid=ai-brand-create]')?.getBoundingClientRect()
    return { fits: el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= window.innerWidth + 0.5, page: document.documentElement.scrollWidth <= window.innerWidth, button: Boolean(button) && button.right <= el.getBoundingClientRect().right + 0.5 }
  }).catch(() => ({}))
  check(phoneCard.fits && phoneCard.page && phoneCard.button, `«Тексты от ИИ» на телефоне 390 px — карточка и «Создать бренд» в ширину экрана, страница без горизонтальной прокрутки: ${JSON.stringify(phoneCard)}`)
  if (SHOTS)
    await page.locator('[data-testid=ai-writer]').screenshot({ path: `${SHOTS}/ai-writer-390.png` })
  await page.setViewportSize({ width: 1366, height: 900 })
  // «Создать бренд» — окно формы с названием от ИИ и слагом; страницу бренда человек пишет сам — «Промпт для нейросети» в окне
  await clickIf(createBrand)
  const brandDialog = page.getByRole('dialog')
  const prefilled = await appeared(brandDialog.locator('#brand-slug'), 10000)
    ? { name: await brandDialog.locator('#brand-name').inputValue(), slug: await brandDialog.locator('#brand-slug').inputValue(), prompt: await brandDialog.getByRole('button', { name: 'Промпт для нейросети' }).count() }
    : null
  check(prefilled?.name === NEW_BRAND && prefilled.slug === 'probetoys' && prefilled.prompt === 1, `«Создать бренд» — окно бренда с названием от ИИ и слагом, «Промпт для нейросети» в нём: ${JSON.stringify(prefilled)}`)
  await brandDialog.getByRole('button', { name: 'Сохранить бренд' }).click({ timeout: 10000 }).catch(() => {})
  const brandMade = await appeared(page.locator('[data-testid=ai-brand]', { hasText: 'создан и выбран в форме' }))
  // Окно уходит с анимацией — ждать, пока его не станет
  await page.getByRole('dialog').first().waitFor({ state: 'detached', timeout: 5000 }).catch(() => {})
  const madeState = { card: await textOf(page.locator('[data-testid=ai-brand]')), picked: await page.locator('button[role=combobox]').filter({ hasText: NEW_BRAND }).count(), dialogs: await page.getByRole('dialog').count(), left: (await textOf(page.getByRole('dialog'))).slice(0, 80) }
  check(brandMade && madeState.card === `Бренд «${NEW_BRAND}» создан и выбран в форме.` && madeState.picked === 1 && !madeState.dialogs, `бренд сохранён в окне — выбран в форме, карточка говорит «создан и выбран»: ${JSON.stringify(madeState)}`)
  // Перезагрузка (26.11.2026): сохранённый ответ называл бренд «новым» — теперь он есть, выбран и уходит в товар
  const writes13 = ai.writes.filter(w => w.article === 'PO-1013').length
  await page.reload({ waitUntil: 'networkidle' })
  const back13 = await appeared(page.locator('[data-testid=ai-writer-filled]'))
  await page.locator('img[src^="blob:"]').first().waitFor({ timeout: 30000 }).catch(() => {})
  const brandBack = await textOf(page.locator('[data-testid=ai-writer-brand]'))
  check(back13 && brandBack === `Бренд: ${NEW_BRAND}` && await page.locator('[data-testid=ai-brand]').count() === 0 && await page.locator('button[role=combobox]').filter({ hasText: NEW_BRAND }).count() === 1 && await page.locator('#name').inputValue() === t13.name && ai.writes.filter(w => w.article === 'PO-1013').length === writes13, `после перезагрузки бренд, созданный кнопкой, — уже не «новый» и выбран, тексты на месте, к модели не ходили: «${brandBack}»`)
  // Остаток — только с приёмкой (30.11.2026): владелец вписывал остаток, и «Оприходовать»
  // прибавляла пришедшее сверху — на бою 6 + 5 = 11. Товар ляжет в заказ — поле закрыто и стоит 0
  const stockInput = page.locator('#stock')
  const orderQty = page.locator('[data-testid=supplier-order-qty]')
  const stockNote = page.locator('[data-testid=stock-from-receipt]')
  check(await stockInput.isDisabled() && await stockInput.inputValue() === '0' && await textOf(stockNote) === 'Остаток придёт с приёмкой: в заказ поставщику — 5 шт. Товар уже на руках — поставьте «В заказ поставщику» 0.', `остаток закрыт — придёт с приёмкой: ${await stockInput.isDisabled() ? 'закрыт' : 'открыт'}, «${await stockInput.inputValue()}», «${await textOf(stockNote)}»`)
  if (SHOTS)
    await stockInput.locator('xpath=..').screenshot({ path: `${SHOTS}/stock-from-receipt-1366.png` })
  // Товар на руках — «В заказ поставщику» 0: остаток вписывается; снова 5 — поле закрыто, вписанное обнулено
  await orderQty.fill('0')
  const openWhenZero = await stockInput.isEnabled() && !(await stockNote.count())
  await stockInput.fill('6')
  await orderQty.fill('5')
  await sleep(300)
  check(openWhenZero && await stockInput.isDisabled() && await stockInput.inputValue() === '0', `«В заказ» 0 — остаток открыт (${openWhenZero}); снова 5 — вписанные 6 обнулены: «${await stockInput.inputValue()}»`)
  // «В эталоны» (16.12.2026): из «На сайт» отметка видна и снята; поставил — после «Создать» текст ляжет в эталоны
  const goldBox = page.locator('[data-testid=gold-on-save-check]')
  const goldShown = await appeared(goldBox, 10000)
  check(goldShown && await goldBox.getAttribute('aria-checked') === 'false' && (await textOf(page.locator('[data-testid=gold-on-save]'))).includes('лягут в эталоны'), `«В эталоны» в форме — видна и снята: ${goldShown ? await goldBox.getAttribute('aria-checked') : 'отметки нет'}`)
  await clickIf(goldBox)
  check(goldShown && await goldBox.getAttribute('aria-checked') === 'true', 'отметка «В эталоны» ставится')
  if (SHOTS && goldShown)
    await page.locator('[data-testid=gold-on-save]').screenshot({ path: `${SHOTS}/gold-on-save-1366.png` })
  await page.locator('#price').fill('1990')
  await page.getByRole('button', { name: 'Создать товар' }).click()
  await page.waitForURL(u => u.pathname === '/admin/products', { timeout: 60000 })
  const brandRow = JSON.parse(psql(`SELECT coalesce((SELECT json_build_object('id', id, 'slug', slug, 'logo', logo_url) FROM public.brands WHERE name = :'n'), 'null');`, { n: NEW_BRAND }))
  check(brandRow?.slug === 'probetoys' && brandRow.logo === null, `бренд, созданный в окне, — в базе с названием от ИИ и слагом: ${brandRow ? brandRow.slug : 'бренда нет'}`)
  const made = JSON.parse(psql(`SELECT json_build_object('n', count(*), 'cost', max(cost_price), 'price', max(price), 'supplier', max(supplier_id::text), 'category', max(category_id::text), 'brand', max(brand_id::text), 'description', max(description), 'seo', max(seo_description), 'images', (SELECT count(*) FROM public.product_images i JOIN public.products p ON p.id = i.product_id WHERE p.sku = 'PO-1013' AND p.name = :'n')) FROM public.products WHERE sku = 'PO-1013' AND name = :'n';`, { n: t13.name }))
  const supplierOpenId = psql(`SELECT id FROM public.suppliers WHERE name = '${SUPPLIER_OPEN}';`)
  check(made.n === 1 && Number(made.cost) === 1013 && Number(made.price) === 1990 && made.supplier === supplierOpenId && made.images === 1, `товар создан: закупочная ${made.cost}, розничная ${made.price}, поставщик свой, фото ${made.images}`)
  check(made.category === categoryId && Boolean(made.brand) && made.brand === brandRow?.id && made.description === t13.description && made.seo === t13.seo_description, `у товара — раздел, новый бренд и тексты ИИ: раздел ${made.category === categoryId ? 'свой' : made.category}, бренд ${made.brand && made.brand === brandRow?.id ? 'новый' : made.brand}`)
  check(psql(`SELECT status FROM public.supplier_offers WHERE id = '${offerIdOf(1013)}';`) === 'added', 'у поставщика товар отмечен «Добавлен»')
  // С 26.11.2026 созданный из «На сайт» ложится в формирующийся заказ своему поставщику и скрыт до приёмки («Поставки»)
  const drafted = JSON.parse(psql(`SELECT json_build_object('active', p.is_active, 'stock', p.stock_quantity, 'qty', (SELECT i.quantity FROM public.supplier_order_items i JOIN public.supplier_orders o ON o.id = i.order_id WHERE i.product_id = p.id AND o.status = 'draft' AND o.supplier_id = p.supplier_id)) FROM public.products p WHERE p.sku = 'PO-1013' AND p.name = :'n';`, { n: t13.name }))
  check(drafted.active === false && drafted.qty === 5 && drafted.stock === 0, `товар — в формирующемся заказе поставщику (${drafted.qty} шт.), скрыт с сайта до приёмки, остаток ${drafted.stock} — придёт с приёмкой`)
  // В эталонах — то, с чем товар сохранён: описание, SEO-описание (meta_description нет — seo_description), кто отметил
  const gold13 = psql(`SELECT count(*) || '|' || coalesce(string_agg(entity_type || '|' || entity_name || '|' || (body_text = :'d')::text || '|' || (meta_description = :'s')::text || '|' || (meta_title IS NULL)::text || '|' || (source_draft_id IS NULL)::text || '|' || coalesce(created_by::text, '-') || '|' || is_active::text || '|' || (notes LIKE 'Владелец отметил «В эталоны» % при создании товара из поста поставщика')::text, ';'), '') FROM public.ai_gold_examples;`, { d: t13.description, s: t13.seo_description })
  check(gold13 === `1|product|${t13.name}|true|true|true|true|${adminId}|true|true`, `«В эталоны» — текст сохранённого товара в эталонах: ${gold13}`)
  check(await appeared(toastWith(page, 'Текст товара — в эталонах'), 10000), 'после «Создать» — «Текст товара — в эталонах»')
  // Из списка Описателя «В эталоны» открывает «На сайт» с ?gold=1 — отметка уже стоит; на телефоне без прокрутки вбок
  const goldForm = await newPage({ width: 390, height: 844 }, `/admin/products/new?offer=${offerIdOf(1013)}&item=0&gold=1`, false)
  const preBox = goldForm.locator('[data-testid=gold-on-save-check]')
  const preShown = await appeared(preBox)
  check(preShown && await preBox.getAttribute('aria-checked') === 'true' && await noScroll(goldForm), `?gold=1 — «В эталоны» уже отмечено, 390 px без прокрутки вбок: ${preShown ? await preBox.getAttribute('aria-checked') : 'отметки нет'}`)
  if (SHOTS && preShown)
    await goldForm.locator('[data-testid=gold-on-save]').screenshot({ path: `${SHOTS}/gold-on-save-390.png` })
  await goldForm.context().close()

  // Варианты в посте (1.12.2026). Владелец: «поставщики не упариваются с вариантами — выкладывают один пост,
  // и в нём может быть несколько вариантов или цветов». ИИ выписывает их списком, «На сайт» заводит по товару на вариант
  console.log('\n== варианты в посте: по товару на вариант')
  // Ждём саму карточку, а не тишину сети: networkidle здесь однажды не наступил за 120 с, причина не найдена
  await page.goto(`${BASE}/admin/supplier-offers`, { waitUntil: 'load', timeout: 120000 })
  const card25 = page.locator('[data-testid=offer-card]', { hasText: 'PO-1025' })
  await card25.waitFor({ timeout: 60000 })
  await painted(page)
  const variants25 = await textOf(card25.locator('[data-testid=offer-variants]'))
  const variantLines = await page.locator('[data-testid=offer-variants]').count()
  check(variants25 === 'Варианты: красный · синий · зелёный' && variantLines === 1, `на карточке — строка вариантов, у товаров без вариантов её нет: «${variants25}», строк ${variantLines}`)
  if (SHOTS)
    await card25.screenshot({ path: `${SHOTS}/offer-variants-1366.png` })
  const phone25 = await newPage({ width: 390, height: 844 })
  const phoneCard25 = phone25.locator('[data-testid=offer-card]', { hasText: 'PO-1025' })
  await phoneCard25.scrollIntoViewIfNeeded()
  check(await noScroll(phone25) && await phoneCard25.locator('[data-testid=offer-variants]').evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'строка вариантов на телефоне — в ширину карточки')
  if (SHOTS)
    await phoneCard25.screenshot({ path: `${SHOTS}/offer-variants-390.png` })
  // Варианты — лентой над формой (14.12.2026, components/admin/products/ProductVariantsStrip.vue)
  const tilesOf = async pg => pg.locator('[data-testid=variant-tile]').evaluateAll(els => els.map(e => ({
    kind: e.dataset.kind,
    label: e.querySelector('.variant-tile__label')?.textContent.trim(),
    qty: e.querySelector('.variant-tile__qty')?.textContent.replace(/\s+/g, ' ').trim() ?? '',
  })))
  await phone25.goto(`${BASE}/admin/products/new?offer=${offerIdOf(1025)}`, { waitUntil: 'load', timeout: 120000 })
  await phone25.locator('[data-testid=variant-tile][data-kind=draft]').first().waitFor({ timeout: 30000 })
  const stripFits = await phone25.locator('[data-testid=variants-strip]').evaluate(el => el.getBoundingClientRect().right <= document.documentElement.clientWidth + 1)
  check(await noScroll(phone25) && stripFits && (await tilesOf(phone25)).length === 3, 'лента вариантов на телефоне — без прокрутки страницы вбок, три плитки')
  if (SHOTS)
    await phone25.locator('[data-testid=variants-strip]').screenshot({ path: `${SHOTS}/variants-card-390.png` })
  await phone25.context().close()
  // ИИ вариантов не нашёл (или пост прочитан до 1.12.2026) — плиток нет, «+ Вариант» добавляет
  const manual = await newPage({ width: 1366, height: 900 }, `/admin/products/new?offer=${offerIdOf(1016)}`, false)
  const manualStrip = manual.locator('[data-testid=variants-strip]')
  await manualStrip.waitFor({ timeout: 30000 })
  const manualOff = (await tilesOf(manual)).length === 1 && await manual.getByRole('button', { name: 'Создать товар' }).count() === 1
  const manualPanel = manual.locator('[data-testid=variant-panel]')
  await manual.click('[data-testid=variant-add]')
  const askedOwn = await manualPanel.getAttribute('data-kind') === 'current'
  await manualPanel.locator('[data-testid=variant-color]').fill('розовый')
  await manual.locator('[data-testid=variant-tile][data-kind=draft]').click()
  await manualPanel.locator('[data-testid=variant-color]').fill('голубой')
  const manualTiles = await tilesOf(manual)
  const manualOn = await manual.getByRole('button', { name: 'Завести 2 варианта' }).count() === 1 && await manual.locator('[data-testid=supplier-order]').count() === 0
  check(manualOff && askedOwn && JSON.stringify(manualTiles.map(t => [t.label, t.qty])) === '[["розовый","5 шт."],["голубой","новый · 5 шт."]]' && manualOn, `ИИ вариантов не нашёл — один товар; «+ Вариант» сначала спрашивает цвет этого, по 5 шт.; вписаны — «Завести 2 варианта»: ${manualOff} · ${askedOwn} · ${JSON.stringify(manualTiles)} · ${manualOn}`)
  if (SHOTS)
    await manualStrip.screenshot({ path: `${SHOTS}/variants-manual-1366.png` })
  await manual.context().close()

  await card25.locator('[data-testid=offer-to-site]').first().click()
  await page.waitForURL(u => u.pathname === '/admin/products/new' && u.searchParams.get('offer') === offerIdOf(1025), { timeout: 30000 })
  const variantsCard = page.locator('[data-testid=variants-strip]')
  const panel25 = page.locator('[data-testid=variant-panel]')
  const variantsShown = await appeared(page.locator('[data-testid=variant-tile][data-kind=draft]').first())
  await page.locator('img[src^="blob:"]').first().waitFor({ timeout: 30000 }).catch(() => {})
  const variantsState = async () => ({ tiles: (await tilesOf(page)).map(t => `${t.label} ${t.qty}`), total: await textOf(page.locator('[data-testid=variants-total]')) })
  const vs0 = await variantsState()
  check(variantsShown && JSON.stringify(vs0.tiles) === '["красный 5 шт.","синий новый · 5 шт.","зелёный новый · 5 шт."]' && vs0.total === 'В заказ поставщику — 3 варианта, всего 15 шт. До приёмки варианты скрыты с сайта.', `варианты из поста — плитками, что прочитал ИИ, по 5 шт.: ${vs0.tiles.join(', ')} · «${vs0.total}»`)
  // Число не отрывается от слова: на 390 «15» уезжало в конец строки, «шт.» — на следующую
  const rawTotal = await page.locator('[data-testid=variants-total]').textContent()
  const rawNote = await page.locator('[data-testid=stock-from-receipt]').textContent()
  check(rawTotal.includes('3 варианта') && rawTotal.includes('15 шт.') && rawNote.includes('15 шт.'), 'число и «шт.» / «варианта» — неразрывно, переносом не разрываются')
  const stockNote25 = await textOf(page.locator('[data-testid=stock-from-receipt]'))
  check(await page.locator('[data-testid=supplier-order]').count() === 0 && await page.getByRole('button', { name: 'Завести 3 варианта' }).count() === 1 && await page.locator('#stock').isDisabled() && stockNote25 === 'Остаток придёт с приёмкой: у каждого варианта своё количество в заказ поставщику, всего 15 шт.', `общего «В заказ поставщику» нет, кнопка «Завести 3 варианта», остаток закрыт: «${stockNote25}»`)
  // Поставщик не даёт выбрать цвет — плитки убирают, и заводится один товар, как раньше
  const draftAt = i => page.locator('[data-testid=variant-tile][data-kind=draft]').nth(i)
  for (let i = 0; i < 2; i++) {
    await draftAt(0).click()
    await panel25.locator('[data-testid=variant-remove]').click()
  }
  const asOne = await appeared(page.locator('[data-testid=supplier-order]'), 5000) && await page.getByRole('button', { name: 'Создать товар' }).count() === 1 && await page.locator('[data-testid=variants-total]').count() === 0
  check(asOne, 'плитки убраны — один товар и общее «В заказ поставщику»')
  // ИИ ошибся: «зелёный» на фото — жёлтый, синего нет, зато есть тигр; у каждого своё количество
  await page.click('[data-testid=variant-add]')
  await panel25.locator('[data-testid=variant-color]').fill('жёлтый')
  await panel25.locator('[data-testid=variant-qty]').fill('3')
  await page.click('[data-testid=variant-add]')
  await panel25.locator('[data-testid=variant-color]').fill('тигр')
  await panel25.locator('[data-testid=variant-qty]').fill('1')
  await page.locator('[data-testid=variant-tile][data-kind=current]').click()
  await panel25.locator('[data-testid=variant-qty]').fill('2')
  const vs1 = await variantsState()
  check(JSON.stringify(vs1.tiles) === '["красный 2 шт.","жёлтый новый · 3 шт.","тигр новый · 1 шт."]' && vs1.total === 'В заказ поставщику — 3 варианта, всего 6 шт. До приёмки варианты скрыты с сайта.', `варианты правятся — убрать, добавить, своё количество: ${vs1.tiles.join(', ')} · «${vs1.total}»`)
  // «Подтвердить варианты» — текст на группу по посту поставщика, с цветами
  const writes25 = ai.writes.filter(w => w.article === 'PO-1025').length
  await page.locator('[data-testid=variants-confirm]').click()
  const groupDone = await appeared(page.locator('[data-testid=variants-confirm-note]', { hasText: 'Текст Описателя' }), 30000)
  const w25 = ai.writes.filter(w => w.article === 'PO-1025')
  check(groupDone && w25.length === writes25 + 1 && w25.at(-1).data.includes('- Варианты: красный, жёлтый, тигр. Каждый станет отдельным товаром с одним текстом на всех') && w25.at(-1).images.length === 1, `«Подтвердить 3 варианта» — Описатель писал по посту с этими цветами и фото поста: ${groupDone} · ${w25.length - writes25}`)
  check((await page.locator('#description').inputValue()).includes('в трёх видах') && psql(`SELECT task || ':' || status FROM public.ai_agent_log WHERE task = 'buy_group';`) === 'buy_group:done', 'текст на группу — в описании, расход — в журнале закупа')
  if (SHOTS)
    await variantsCard.screenshot({ path: `${SHOTS}/variants-card-1366.png` })
  // Варианты «В эталоны» — один эталон на группу
  await clickIf(page.locator('[data-testid=gold-on-save-check]'))
  await page.locator('#price').fill('2490')
  await page.getByRole('button', { name: 'Завести 3 варианта' }).click()
  await page.waitForURL(u => u.pathname === '/admin/products', { timeout: 60000 })
  const v25 = JSON.parse(psql(`SELECT coalesce(json_agg(json_build_object('name', p.name, 'sku', p.sku, 'slug', p.slug, 'group', p.model_group_id, 'colorName', p.color_name, 'active', p.is_active, 'stock', p.stock_quantity, 'cost', p.cost_price, 'price', p.price, 'supplier', p.supplier_id::text, 'desc', p.description,
    'images', (SELECT count(*) FROM public.product_images i WHERE i.product_id = p.id),
    'color', (SELECT o.value FROM public.product_attribute_values v JOIN public.attribute_options o ON o.id = v.option_id JOIN public.attributes a ON a.id = v.attribute_id WHERE v.product_id = p.id AND a.slug = 'color'),
    'qty', (SELECT i.quantity FROM public.supplier_order_items i JOIN public.supplier_orders o ON o.id = i.order_id WHERE i.product_id = p.id AND o.status = 'draft' AND o.supplier_id = p.supplier_id)) ORDER BY p.created_at), '[]') FROM public.products p WHERE p.sku LIKE 'PO-1025-%';`))
  check(JSON.stringify(v25.map(p => p.name)) === JSON.stringify(['Игрушка PO-1025, красный', 'Игрушка PO-1025, жёлтый', 'Игрушка PO-1025, тигр']) && JSON.stringify(v25.map(p => p.sku)) === JSON.stringify(['PO-1025-красный', 'PO-1025-жёлтый', 'PO-1025-тигр']), `по товару на вариант — вариант в названии и артикуле: ${v25.map(p => `${p.name} (${p.sku})`).join('; ')}`)
  const groups25 = [...new Set(v25.map(p => p.group))]
  const gold25 = psql(`SELECT count(*) || '|' || coalesce(string_agg(entity_name || '|' || (body_text LIKE '%в трёх видах%')::text, ';'), '') FROM public.ai_gold_examples WHERE entity_name LIKE 'Игрушка PO-1025%';`)
  check(gold25 === '1|Игрушка PO-1025, красный|true', `варианты — в эталонах один раз, с текстом группы: ${gold25}`)
  check(groups25.length === 1 && Boolean(groups25[0]) && new Set(v25.map(p => p.slug)).size === 3, `одна группа вариаций, адреса разные: группа ${groups25.join(', ')}`)
  // Цвет сайта — как записан в его списке: на бою «Жёлтый», в локальной базе из миграции «Желтый» (12.12.2026)
  check(JSON.stringify(v25.map(p => p.colorName)) === '["Красный","Жёлтый","Тигр"]' && JSON.stringify(v25.map(p => p.color?.replace(/ё/g, 'е') ?? null)) === '["Красный","Желтый",null]', `вариант — в color_name, цвет — в «Цвете» сайта, у тигра «Цвета» нет: ${v25.map(p => `${p.colorName}/${p.color}`).join(', ')}`)
  check(v25.length === 3 && v25.every(p => p.active === false && p.stock === 0 && p.images === 1 && Number(p.price) === 2490 && Number(p.cost) === 1025 && p.supplier === supplierOpenId && p.desc?.includes('в трёх видах')), `общее у всех: цена 2490, закупочная 1025, поставщик, фото поста, текст на группу; скрыты до приёмки, остаток 0: ${v25.map(p => `${p.active}/${p.stock}/${p.images}/${p.price}/${p.cost}`).join(', ')}`)
  check(JSON.stringify(v25.map(p => p.qty)) === '[2,3,1]', `в заказе поставщику — свои количества: ${v25.map(p => p.qty).join(', ')}`)
  check(psql(`SELECT status FROM public.supplier_offers WHERE id = '${offerIdOf(1025)}';`) === 'added', 'у поставщика пост отмечен «Добавлен»')
  const variantsToast = toastWith(page, 'Заведено 3 варианта: красный, жёлтый, тигр')
  const variantsToastText = await appeared(variantsToast, 10000) ? await textOf(variantsToast) : ''
  check(/В заказ №\d+ поставщику: красный — 2, жёлтый — 3, тигр — 1 шт\. До приёмки варианты скрыты с сайта\./.test(variantsToastText) && await page.locator('[data-sonner-toast]', { hasText: 'Игрушка PO-1025' }).count() === 0, `одно уведомление на все варианты, без «Товар … создан» на каждый: «${variantsToastText}»`)
  // Второй раз те же варианты — ни одного: адрес и артикул «красного» уже заняты
  const again25 = await newPage({ width: 1366, height: 900 }, `/admin/products/new?offer=${offerIdOf(1025)}`, false)
  await again25.locator('[data-testid=variant-tile][data-kind=draft]').first().waitFor({ timeout: 30000 })
  // «Есть у нас» (2.12.2026): заведённые варианты — «похожие» на артикул поста: PO-1025 ↔ PO-1025-жёлтый
  const similar25 = await textOf(again25.locator('[data-testid=draft-similar]'))
  const similar25Id = (await again25.locator('[data-testid=draft-similar] a').getAttribute('href').catch(() => ''))?.split('/').pop() ?? ''
  check(similar25.startsWith('Похожий товар у нас: «Игрушка PO-1025, жёлтый», арт. PO-1025-жёлтый, на складе нет.') && /^[0-9a-f-]{36}$/.test(similar25Id) && psql(`SELECT sku FROM public.products WHERE id = :'p';`, { p: similar25Id }) === 'PO-1025-жёлтый', `повтор поста с вариантами — «Похожий товар у нас» со ссылкой на вариант: ${similar25}`)
  // Сохранённый текст писан под «красный, жёлтый, тигр», а ИИ прочитал «красный, синий, зелёный» — сам не подставился под новые цвета
  check(await again25.locator('[data-testid=variants-confirm]').count() === 1, 'повтор: цвета другие — «Подтвердить» снова предлагается')
  await again25.locator('img[src^="blob:"]').first().waitFor({ timeout: 30000 }).catch(() => {})
  await again25.locator('#price').fill('2490')
  await again25.getByRole('button', { name: 'Завести 3 варианта' }).click()
  const takenToast = toastWith(again25, 'Такие товары уже есть на сайте')
  const takenText = await appeared(takenToast, 15000) ? await textOf(takenToast) : ''
  check(takenText.includes('Игрушка PO-1025, красный') && new URL(again25.url()).pathname === '/admin/products/new' && psql(`SELECT count(*) FROM public.products WHERE sku LIKE 'PO-1025%';`) === '3', `повтор — «Такие товары уже есть на сайте», новых нет: «${takenText}»`)
  await again25.context().close()

  await page.unroute('**/api/seo/notify-indexing')

  // «Есть у нас» (2.12.2026). Владелец: «бывает такое что такой товар уже есть на складе основном — как он будет
  // добавляться, и почему в товарах от поставщиков нет прописи, что на складе такой товар есть». Тот же артикул —
  // «Дозаказать»: в заказ поставщику ложится наш товар, второй карточки нет
  console.log('\n== «Есть у нас»: товар поставщика уже на складе — «Дозаказать»')
  const supplierClosedId = psql(`SELECT id FROM public.suppliers WHERE name = '${SUPPLIER_CLOSED}';`)
  const insertOurs = (name, sku, stock, supplier) => psql(`INSERT INTO public.products (name, slug, price, sku, stock_quantity, restock_quantity, supplier_id) VALUES (:'n', :'s', 100, :'k', ${stock}, 4, ${supplier ? `'${supplier}'` : 'NULL'}) RETURNING id;`, { n: name, s: `probe-offer-ours-${stock}-${stamp}`, k: sku }).split('\n')[0]
  const ours16 = insertOurs('Проверка есть у нас PO-1016', 'PO-1016', 7, supplierOpenId)
  // Артикул записан иначе — тот же товар; поставщик у него другой: дозаказ ушёл бы не тому
  const ours21 = insertOurs('Проверка есть у нас PO-1021', 'po 1021', 2, supplierClosedId)
  // Хвост варианта — «похожий»: «На сайт» остаётся, решает человек
  const ours18 = insertOurs('Проверка похожий PO-1018/B', 'PO-1018/B', 3, supplierOpenId)
  const openDraft = () => JSON.parse(psql(`SELECT coalesce((SELECT json_build_object('number', o.number, 'positions', (SELECT count(*) FROM public.supplier_order_items i WHERE i.order_id = o.id)) FROM public.supplier_orders o WHERE o.supplier_id = :'s' AND o.status = 'draft'), 'null');`, { s: supplierOpenId }))
  const itemOf = id => JSON.parse(psql(`SELECT coalesce((SELECT json_build_object('qty', i.quantity, 'number', o.number, 'show', i.show_on_receipt) FROM public.supplier_order_items i JOIN public.supplier_orders o ON o.id = i.order_id WHERE i.product_id = :'p' AND o.status = 'draft'), 'null');`, { p: id }))
  const offerStatus = m => psql(`SELECT status FROM public.supplier_offers WHERE id = :'o';`, { o: offerIdOf(m) })
  // Описание тоста режется до двух строк (toast.css): hasText видит и срезанное — мерить высоту
  const clamped = toastLocator => toastLocator.locator('[data-description]').evaluate(d => d.scrollHeight > d.clientHeight + 1).catch(() => true)
  // Заголовок и описание — по отдельности: textContent тоста склеивает их без пробела
  const toastParts = async toastLocator => ({ title: await textOf(toastLocator.locator('[data-title]')), desc: await textOf(toastLocator.locator('[data-description]')) })

  const ourPage = await newPage({ width: 1366, height: 900 })
  const ourCard = article => ourPage.locator('[data-testid=offer-card]', { hasText: article })
  const oursOf = article => ourCard(article).evaluate((el) => {
    const t = s => el.querySelector(`[data-testid=${s}]`)?.textContent.replace(/\s+/g, ' ').trim() ?? null
    return {
      kind: el.querySelector('[data-testid=offer-ours]')?.dataset.kind ?? null,
      title: t('offer-ours-title'),
      link: t('offer-ours-link'),
      href: el.querySelector('[data-testid=offer-ours-link]')?.getAttribute('href') ?? null,
      supplier: t('offer-ours-supplier'),
      ordered: t('offer-ours-ordered'),
      reorder: t('offer-reorder'),
      open: el.querySelector('[data-testid=offer-open-ours]')?.getAttribute('href') ?? null,
      toSite: el.querySelectorAll('[data-testid=offer-to-site]').length,
    }
  })
  const o16 = await oursOf('PO-1016')
  check(o16.kind === 'same' && o16.title === 'Есть у нас · на складе 7 шт.' && o16.link === '«Проверка есть у нас PO-1016»' && o16.href === `/admin/products/${ours16}` && !o16.supplier && !o16.ordered, `тот же артикул — «Есть у нас», остаток и ссылка на наш товар: ${JSON.stringify(o16)}`)
  check(o16.reorder === 'Дозаказать 4 шт.' && !o16.toSite, `вместо «На сайт» — «Дозаказать» по «Дозаказать (шт)» товара: «${o16.reorder}», «На сайт» — ${o16.toSite}`)
  const o14 = await oursOf('PO-1014')
  check(o14.kind === 'same' && o14.title === 'Есть у нас · на складе нет' && o14.link === '«Проверка дубля»' && o14.reorder === 'Дозаказать 5 шт.' && !o14.toSite && !o14.supplier, `у нашего товара поставщик не указан — тоже «Дозаказать»; остатка нет: ${JSON.stringify(o14)}`)
  const o21 = await oursOf('PO-1021')
  check(o21.kind === 'same' && o21.title === 'Есть у нас · на складе 2 шт.' && o21.supplier === `Поставщик у нас — «${SUPPLIER_CLOSED}»` && o21.open === `/admin/products/${ours21}` && !o21.reorder && !o21.toSite, `артикул записан иначе («po 1021») — тот же товар; поставщик другой — «Открыть товар», не «Дозаказать»: ${JSON.stringify(o21)}`)
  const o18 = await oursOf('PO-1018')
  check(o18.kind === 'similar' && o18.title === 'Похожий у нас · на складе 3 шт.' && o18.link === '«Проверка похожий PO-1018/B», арт. PO-1018/B' && o18.toSite === 1 && !o18.reorder && !o18.open, `хвост варианта — «Похожий у нас», «На сайт» остаётся: ${JSON.stringify(o18)}`)
  const o24 = await oursOf('PO-1024')
  check(!o24.kind && !o24.reorder && o24.toSite === 1, 'нашего товара нет — пометки нет, «На сайт» как было')
  // Карточка на 1366 узкая (~254 px): «Дозаказать 4 шт.» рядом с «В заказ» срезалась до «Дозаказать 4 ш»
  const deskFits = await ourPage.locator('[data-testid=offer-reorder], [data-testid=offer-open-ours]').evaluateAll(els => els.map((e) => {
    const card = e.closest('[data-testid=offer-card]').getBoundingClientRect()
    const r = e.getBoundingClientRect()
    return e.scrollWidth <= e.clientWidth + 1 && r.left >= card.left - 0.5 && r.right <= card.right + 0.5
  }))
  check(deskFits.length >= 3 && deskFits.every(Boolean), `1366 px — «Дозаказать» и «Открыть товар» целиком, в карточке: ${deskFits.length} шт., срезано ${deskFits.filter(f => !f).length}`)
  if (SHOTS) {
    await ourCard('PO-1016').screenshot({ path: `${SHOTS}/offer-ours-1366.png` })
    await ourCard('PO-1021').screenshot({ path: `${SHOTS}/offer-ours-other-1366.png` })
    await ourCard('PO-1018').screenshot({ path: `${SHOTS}/offer-ours-similar-1366.png` })
  }
  await ourPage.locator('[data-testid=offers-view-list]').click()
  const row16 = await textOf(ourPage.locator('[data-testid=offer-row]', { hasText: 'PO-1016' }).locator('[data-testid=offer-row-ours]'))
  const row18 = await ourPage.locator('[data-testid=offer-row]', { hasText: 'PO-1018' }).locator('[data-testid=offer-row-ours]').getAttribute('data-kind').catch(() => null)
  check(row16 === 'Есть у нас · на складе 7 шт. · «Проверка есть у нас PO-1016»' && row18 === 'similar', `«Список» — та же пометка строкой: ${row16} · ${row18}`)
  if (SHOTS)
    await ourPage.locator('[data-testid=offer-row]', { hasText: 'PO-1016' }).screenshot({ path: `${SHOTS}/offer-ours-row-1366.png` })
  await ourPage.locator('[data-testid=offers-view-grid]').click()
  await ourCard('PO-1016').waitFor({ timeout: 15000 })

  // Телефон: пометка и кнопки — в ширину карточки
  const ourPhone = await newPage({ width: 390, height: 844 })
  const phoneFits = await ourPhone.locator('[data-testid=offer-ours], [data-testid=offer-reorder], [data-testid=offer-open-ours]').evaluateAll(els => els.map(e => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().right <= window.innerWidth + 0.5))
  check(phoneFits.length >= 7 && phoneFits.every(Boolean) && await noScroll(ourPhone), `телефон 390 px — пометка, «Дозаказать» и «Открыть товар» в ширину, без прокрутки вбок: ${phoneFits.length} шт., ${phoneFits.filter(f => !f).length} не влезли`)
  if (SHOTS) {
    const phone16 = ourPhone.locator('[data-testid=offer-card]', { hasText: 'PO-1016' })
    await phone16.scrollIntoViewIfNeeded()
    await phone16.screenshot({ path: `${SHOTS}/offer-ours-390.png` })
    await ourPhone.locator('[data-testid=offer-card]', { hasText: 'PO-1021' }).screenshot({ path: `${SHOTS}/offer-ours-other-390.png` })
  }
  await ourPhone.context().close()

  // «Дозаказать» — сколько отмечено «В заказ»
  const [nNewOurs, nAddedOurs] = [await statusCount(ourPage, 'new'), await statusCount(ourPage, 'added')]
  await ourCard('PO-1016').locator('[data-testid=offer-order-add]').click()
  await ourCard('PO-1016').locator('[data-testid=offer-order-qty]').fill('6')
  await painted(ourPage)
  const byPick = await textOf(ourCard('PO-1016').locator('[data-testid=offer-reorder]'))
  check(byPick === 'Дозаказать 6 шт.', `отмечено «В заказ» 6 шт. — «Дозаказать 6 шт.»: ${byPick}`)
  const draftBefore = openDraft()
  const reread16 = listed(ourPage)
  await ourCard('PO-1016').locator('[data-testid=offer-reorder]').click()
  const toast16 = toastWith(ourPage, 'Дозаказано: «Проверка есть у нас PO-1016»')
  const toast16Text = await appeared(toast16, 15000) ? await toastParts(toast16) : {}
  await reread16
  await painted(ourPage)
  const draft16 = openDraft()
  const i16 = itemOf(ours16)
  const ourRow16 = JSON.parse(psql(`SELECT json_build_object('active', is_active, 'stock', stock_quantity, 'supplier', supplier_id::text) FROM public.products WHERE id = :'p';`, { p: ours16 }))
  check(i16?.qty === 6 && i16.number === draft16?.number && i16.show === false && ourRow16.active === true && ourRow16.stock === 7 && ourRow16.supplier === supplierOpenId, `наш товар — в формирующемся заказе поставщику, 6 шт.; на сайте остаётся, остаток прежний: ${JSON.stringify({ i16, ourRow16 })}`)
  check(toast16Text.title === `Дозаказано: «Проверка есть у нас PO-1016» — 6 шт. в заказ №${draft16?.number}` && new RegExp(`^${draftBefore ? 'Заказ формируется' : 'Новый заказ'}: ${draft16?.positions} позици[яий]\\.$`).test(toast16Text.desc ?? '') && await toast16.getByRole('button', { name: 'Поставки' }).count() === 1 && !(await clamped(toast16)), `уведомление — что, сколько, в какой заказ, «Поставки»; описание не срезано: ${JSON.stringify(toast16Text)}`)
  check(offerStatus(1016) === 'added' && await ourCard('PO-1016').count() === 0 && await statusCount(ourPage, 'new') === nNewOurs - 1 && await statusCount(ourPage, 'added') === nAddedOurs + 1, 'пост — «Добавлен», карточка ушла из «Новых», счётчики сдвинулись')
  const picksLeft = await ourPage.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('admin-supplier-order') || '{}')))
  check(!picksLeft.some(k => k.startsWith(`${offerIdOf(1016)}:`)), `отметка «В заказ» снята — товар уже в заказе: осталось ${picksLeft.length}`)
  if (SHOTS)
    await toast16.screenshot({ path: `${SHOTS}/offer-reorder-toast-1366.png` }).catch(() => {})

  // Поставщик у нашего товара не указан — записывается поставщик поста
  const reread14 = listed(ourPage)
  await ourCard('PO-1014').locator('[data-testid=offer-reorder]').click()
  const toast14 = toastWith(ourPage, 'Дозаказано: «Проверка дубля»')
  const toast14Text = await appeared(toast14, 15000) ? await toastParts(toast14) : {}
  await reread14
  await painted(ourPage)
  const dup14 = JSON.parse(psql(`SELECT json_build_object('supplier', supplier_id::text, 'active', is_active) FROM public.products WHERE id = :'p';`, { p: dupId }))
  const i14 = itemOf(dupId)
  check(dup14.supplier === supplierOpenId && dup14.active === true && i14?.qty === 5 && i14.number === draft16?.number && offerStatus(1014) === 'added', `поставщика у товара не было — записан поставщик поста, товар в его заказе, 5 шт.: ${JSON.stringify({ dup14, i14 })}`)
  check(toast14Text.title === `Дозаказано: «Проверка дубля» — 5 шт. в заказ №${draft16?.number} поставщику «${SUPPLIER_OPEN}»` && toast14Text.desc?.endsWith(' Поставщик указан и в товаре.') && !(await clamped(toast14)), `уведомление — и про поставщика; описание не срезано: ${JSON.stringify(toast14Text)}`)

  // «Добавленные» — «Уже в заказе»
  const addedOurs = listed(ourPage)
  await ourPage.locator('[data-testid=offers-status-added]').click()
  await addedOurs
  await painted(ourPage)
  const a16 = await oursOf('PO-1016')
  const a14 = await oursOf('PO-1014')
  check(a16.ordered === `Уже в заказе №${draft16?.number} — 6 шт.` && a14.ordered === `Уже в заказе №${draft16?.number} — 5 шт.` && !a16.reorder && !a14.reorder, `во «Добавленных» — «Уже в заказе»: ${a16.ordered} · ${a14.ordered}`)
  if (SHOTS)
    await ourCard('PO-1016').screenshot({ path: `${SHOTS}/offer-ours-ordered-1366.png` })
  await ourPage.context().close()

  // Сервер дозаказывает только тот же артикул у поставщика поста
  const api21 = await api('/api/admin/supplier-offers/reorder', adminToken, { offerId: offerIdOf(1021), item: 0, productId: ours21, quantity: 3 })
  check(api21.status === 409 && api21.json?.message === `У товара «Проверка есть у нас PO-1021» записан поставщик «${SUPPLIER_CLOSED}» — дозаказать его можно в «К закупке»` && !itemOf(ours21), `другой поставщик — 409, в заказ не легло: ${api21.status} «${api21.json?.message}»`)
  const api18 = await api('/api/admin/supplier-offers/reorder', adminToken, { offerId: offerIdOf(1018), item: 0, productId: ours18, quantity: 3 })
  check(api18.status === 409 && api18.json?.message === 'Артикул товара поставщика больше не совпадает с нашим — обновите страницу' && !itemOf(ours18), `похожий артикул — не дозаказ, 409: ${api18.status} «${api18.json?.message}»`)
  const apiZero = await api('/api/admin/supplier-offers/reorder', adminToken, { offerId: offerIdOf(1021), item: 0, productId: ours21, quantity: 0 })
  const apiAnon = await api('/api/admin/supplier-offers/reorder', null, { offerId: offerIdOf(1016), item: 0, productId: ours16, quantity: 1 })
  check(apiZero.status === 400 && apiAnon.status === 401 && itemOf(ours16)?.qty === 6 && offerStatus(1021) === 'new' && offerStatus(1018) === 'new', `0 шт. — 400, без входа — 401; заказ и посты не тронуты: ${apiZero.status} · ${apiAnon.status}`)

  // Форма «На сайт»: похожий — предупреждение; тот же — сохранить нельзя, и отказ по-русски
  const f18 = await newPage({ width: 1366, height: 900 }, `/admin/products/new?offer=${offerIdOf(1018)}`, false)
  const similar18 = await appeared(f18.locator('[data-testid=draft-similar]'))
  check(similar18 && await textOf(f18.locator('[data-testid=draft-similar]')) === 'Похожий товар у нас: «Проверка похожий PO-1018/B», арт. PO-1018/B, на складе 3 шт. Если это тот же товар — откройте его, а не заводите второй. Открыть товар' && await f18.locator(`[data-testid=draft-similar] a[href="/admin/products/${ours18}"]`).count() === 1 && await f18.locator('[data-testid=draft-duplicate]').count() === 0, 'форма «На сайт» — «Похожий товар у нас» со ссылкой')
  if (SHOTS)
    await f18.locator('[data-testid=draft-similar]').screenshot({ path: `${SHOTS}/draft-similar-1366.png` })
  await f18.context().close()
  const f16 = await newPage({ width: 1366, height: 900 }, `/admin/products/new?offer=${offerIdOf(1016)}`, false)
  const dup16 = await appeared(f16.locator('[data-testid=draft-duplicate]'))
  check(dup16 && await textOf(f16.locator('[data-testid=draft-duplicate]')) === 'Этот товар уже есть у нас: «Проверка есть у нас PO-1016», арт. PO-1016, на складе 7 шт. Второй карточкой его заводить не нужно. Открыть товар', 'форма «На сайт» — «Этот товар уже есть у нас» с остатком')
  await f16.locator('img[src^="blob:"]').first().waitFor({ timeout: 30000 }).catch(() => {})
  if (!(await f16.locator('#slug').inputValue()))
    await f16.locator('#slug').fill(`probe-offer-ours-dup-${stamp}`)
  await f16.locator('#price').fill('1990')
  await f16.getByRole('button', { name: 'Создать товар' }).click()
  const dupToast = toastWith(f16, 'Ошибка создания товара')
  const dupToastText = await appeared(dupToast, 15000) ? await toastParts(dupToast) : {}
  check(dupToastText.title === 'Ошибка создания товара' && dupToastText.desc === 'Артикул «PO-1016» занят другим товаром — поменяйте его' && !(await clamped(dupToast)) && new URL(f16.url()).pathname === '/admin/products/new' && psql(`SELECT count(*) FROM public.products WHERE sku = 'PO-1016';`) === '1', `сохранить второй товар с тем же артикулом — отказ по-русски, второй карточки нет: ${JSON.stringify(dupToastText)}`)
  if (SHOTS)
    await dupToast.screenshot({ path: `${SHOTS}/draft-duplicate-toast-1366.png` }).catch(() => {})
  await f16.context().close()
  // Отказ базы на вставку выше — ожидаемый, не сбой страницы
  failedResponses.splice(0, failedResponses.length, ...failedResponses.filter(r => !/^409 \S*\/rest\/v1\/products\?/.test(r)))

  // Как было до раздела: посты — в «Новых», у «Проверки дубля» нет поставщика, заказ без дозаказанного
  psql(`DELETE FROM public.supplier_order_items WHERE product_id IN (:'a', :'d');
UPDATE public.supplier_offers SET status = 'new', status_at = NULL, status_by = NULL WHERE id IN (:'o16', :'o14');
UPDATE public.products SET supplier_id = NULL WHERE id = :'d';
DELETE FROM public.products WHERE id IN (:'a', :'b', :'c');`, { a: ours16, b: ours21, c: ours18, d: dupId, o16: offerIdOf(1016), o14: offerIdOf(1014) })

  console.log('\n== «Тексты для сайта»: отказ модели и «Написать заново»')
  const f24 = await newPage({ width: 1366, height: 900 }, `/admin/products/new?offer=${offerIdOf(1024)}`)
  const t24 = TEXTS['PO-1024']
  await appeared(f24.locator('[data-testid=ai-writer-start]'))
  await clickIf(f24.locator('[data-testid=ai-writer-start]'))
  const refused = await appeared(f24.locator('[data-testid=ai-writer-error]'))
  check(refused && await textOf(f24.locator('[data-testid=ai-writer-error]')) === 'Модель отказалась писать текст для этого товара — заполните вручную' && await f24.locator('#name').inputValue() === 'Игрушка PO-1024' && await textOf(f24.locator('[data-testid=ai-writer-retry]')) === 'Повторить', 'отказ модели — причина над формой, в форме прочитанное с фото, кнопка «Повторить»')
  await clickIf(f24.locator('[data-testid=ai-writer-retry]'))
  const retried = await appeared(f24.locator('[data-testid=ai-writer-filled]'))
  check(retried && await f24.locator('#name').inputValue() === t24.name && await textOf(f24.locator('[data-testid=ai-writer-category]')) === 'Раздел: ИИ не подобрал — выберите в форме', '«Повторить» — тексты в форме; раздела не подобрал — «выберите в форме»')
  check(await textOf(f24.locator('[data-testid=ai-writer-brand]')) === `Бренд: «${FACTORY_BRAND}» — такого на сайте нет` && await f24.locator('[data-testid=ai-brand-create]').count() === 1 && !ai.searches.length, 'и этот бренд — «Создать бренд», в интернете не ищется')
  const writesBefore = ai.writes.length
  await clickIf(f24.locator('[data-testid=ai-writer-retry]'))
  for (let i = 0; i < 100 && ai.writes.length === writesBefore; i++)
    await sleep(100)
  const rewrote = await appeared(f24.locator('[data-testid=ai-writer-filled]'))
  await sleep(1000)
  check(rewrote && ai.writes.length === writesBefore + 1 && !ai.searches.length, `«Написать заново» — тексты заново одним запросом, без поиска: запросов текстов +${ai.writes.length - writesBefore}, поиска ${ai.searches.length}`)

  // Форма товара (24.11.2026): выбор и поиск бренда и линейки. Было: Command держал выбранный пункт в той же
  // ref, что и поиск, — после выбора список сужался до одного бренда, окно «Создать…» получало прошлый
  // выбор вместо набранного, а слаг в окне оставался пустым («Сохранить» — «обязательные поля»)
  console.log('\n== форма товара: выбор и создание бренда и линейки')
  // Список закрылся: ни списка, ни его обёртки — PopoverContent тоже role=dialog
  const listGone = () => f24.locator('[role=listbox]').first().waitFor({ state: 'detached', timeout: 3000 }).then(() => true, () => false)
  await f24.locator('button[role=combobox]').filter({ hasText: 'Выберите бренд' }).click()
  const brandOptions = f24.locator('[role=option]')
  await appeared(brandOptions.first(), 10000)
  const optionsBefore = await brandOptions.count()
  await brandOptions.filter({ hasText: PROBE_BRAND }).first().click()
  // Было: выбранный пункт оставлял список открытым — закрывался он только кликом мимо
  const brandListClosed = await listGone()
  check(brandListClosed && await f24.locator('button[role=combobox]').filter({ hasText: PROBE_BRAND }).count() === 1, `выбранный бренд — в поле, список брендов закрылся: ${brandListClosed ? 'закрыт' : 'открыт'}`)
  // Открытый заново список — все бренды, а не один выбранный (не закрылся — считать в нём же)
  await sleep(500)
  if (brandListClosed)
    await f24.locator('button[role=combobox]').filter({ hasText: PROBE_BRAND }).click()
  await appeared(brandOptions.first(), 10000)
  const optionsAfter = await brandOptions.count()
  check(optionsBefore >= 3 && optionsAfter === optionsBefore, `список брендов после выбора не сужается до выбранного: пунктов ${optionsBefore} → ${optionsAfter}`)
  // Кнопку окна можно нажать: прокруткой окна она доходит до экрана, и сверху её ничто не закрывает
  const reachable = async (button) => {
    await button.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {})
    return button.evaluate((b) => {
      const r = b.getBoundingClientRect()
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      return r.top >= 0 && r.bottom <= window.innerHeight && Boolean(hit && (hit === b || b.contains(hit)))
    }).catch(() => false)
  }
  const typedIn = async (trigger, placeholder, value, create, nameId, slugId, save) => {
    if (!await f24.getByPlaceholder(placeholder).count())
      await trigger.click()
    await f24.getByPlaceholder(placeholder).fill(value)
    // Не нажалось — проверка ниже скажет «null», а не оборвёт страж
    await f24.getByText(create).first().click({ timeout: 10000 }).catch(() => {})
    const dialog = f24.getByRole('dialog')
    // Ширина окна: содержимое не шире окна, окно и его кнопки и поля — в экране
    const width = () => dialog.filter({ has: f24.locator(slugId) }).evaluate((d) => {
      const r = d.getBoundingClientRect()
      const out = [...d.querySelectorAll('button, input, textarea, h2')].map(el => el.getBoundingClientRect()).filter(b => b.width > 0 && (b.right > r.right + 0.5 || b.left < r.left - 0.5)).length
      return { fits: d.scrollWidth <= d.clientWidth + 1 && r.left >= 0 && r.right <= window.innerWidth + 0.5 && !out, wide: `${d.scrollWidth}/${d.clientWidth}`, out }
    }).catch(() => ({ fits: false }))
    const opened = await appeared(dialog.locator(slugId), 10000)
    // Список под окном закрылся, а курсор остался в окне: список, уходя, возвращает фокус своей кнопке за окном
    const listClosed = opened && await listGone()
    await sleep(300)
    const focus = await f24.evaluate(sel => Boolean(document.activeElement?.closest('[role=dialog]')?.querySelector(sel)), slugId)
    const shown = opened
      ? { name: await dialog.locator(nameId).inputValue(), slug: await dialog.locator(slugId).inputValue(), listClosed, focus, ...await width(), save: await reachable(dialog.getByRole('button', { name: save })) }
      : null
    // Окно и список уходят с анимацией и потом возвращают фокус своей кнопке: список, открытый раньше, тут же
    // закрылся бы, а закрытый бывает, что открывается снова (телефон) — закрывать по одному, пока не уйдёт всё
    for (let i = 0; i < 6 && await f24.locator('[role=dialog], [role=listbox]').count(); i++) {
      await f24.keyboard.press('Escape')
      await f24.locator('[role=dialog], [role=listbox]').first().waitFor({ state: 'detached', timeout: 2000 }).catch(() => {})
      await sleep(500)
    }
    return shown
  }
  const newBrandForm = await typedIn(f24.locator('button[role=combobox]').filter({ hasText: PROBE_BRAND }), 'Поиск или создание бренда...', TYPED_BRAND, '➕ Создать новый бренд', '#brand-name', '#brand-slug', 'Сохранить бренд')
  check(newBrandForm?.name === TYPED_BRAND && newBrandForm.slug === 'probe-typed-brand', `«➕ Создать новый бренд» — набранное название и слаг по нему: ${JSON.stringify(newBrandForm)}`)
  check(newBrandForm?.save === true, `окно бренда выше экрана прокручивается — «Сохранить бренд» можно нажать: ${JSON.stringify(newBrandForm)}`)
  check(newBrandForm?.listClosed === true && newBrandForm.focus === true, `«➕ Создать новый бренд» — список брендов закрылся, курсор в окне: ${JSON.stringify({ listClosed: newBrandForm?.listClosed, focus: newBrandForm?.focus })}`)
  const newLineForm = await typedIn(f24.locator('button[role=combobox]').filter({ hasText: 'Выберите линейку' }), 'Поиск или создание линейки...', TYPED_LINE, '➕ Создать новую линейку', '#line-name', '#line-slug', 'Сохранить линейку')
  check(newLineForm?.name === TYPED_LINE && newLineForm.slug === 'probe-typed-line', `«➕ Создать новую линейку» — набранное название и слаг по нему: ${JSON.stringify(newLineForm)}`)
  check(newLineForm?.save === true, `«Сохранить линейку» в окне можно нажать: ${JSON.stringify(newLineForm)}`)
  check(newLineForm?.listClosed === true && newLineForm.focus === true, `«➕ Создать новую линейку» — список линеек закрылся, курсор в окне: ${JSON.stringify({ listClosed: newLineForm?.listClosed, focus: newLineForm?.focus })}`)
  // Выбор в списке линеек тоже закрывает его
  await f24.locator('button[role=combobox]').filter({ hasText: 'Выберите линейку' }).click()
  await appeared(f24.locator('[role=option]').first(), 10000)
  await f24.locator('[role=option]').filter({ hasText: 'Без линейки' }).first().click()
  const lineListClosed = await listGone()
  check(lineListClosed, `выбор в списке линеек закрывает список: ${lineListClosed ? 'закрыт' : 'открыт'}`)
  for (let i = 0; i < 6 && await f24.locator('[role=dialog], [role=listbox]').count(); i++) {
    await f24.keyboard.press('Escape')
    await f24.locator('[role=dialog], [role=listbox]').first().waitFor({ state: 'detached', timeout: 2000 }).catch(() => {})
    await sleep(500)
  }
  // Телефон. Было: колонку сетки окна бренда распирала неразрывная строка формы — окно 356 px, содержимое 457,
  // «Промпт для нейросети» уезжала за край
  await f24.setViewportSize({ width: 390, height: 844 })
  const phoneBrandForm = await typedIn(f24.locator('button[role=combobox]').filter({ hasText: PROBE_BRAND }), 'Поиск или создание бренда...', TYPED_BRAND, '➕ Создать новый бренд', '#brand-name', '#brand-slug', 'Сохранить бренд')
  check(phoneBrandForm?.fits === true && phoneBrandForm.save === true, `окно бренда на телефоне 390 px — в ширину экрана, «Сохранить бренд» можно нажать: ${JSON.stringify(phoneBrandForm)}`)
  const phoneLineForm = await typedIn(f24.locator('button[role=combobox]').filter({ hasText: 'Выберите линейку' }), 'Поиск или создание линейки...', TYPED_LINE, '➕ Создать новую линейку', '#line-name', '#line-slug', 'Сохранить линейку')
  check(phoneLineForm?.fits === true && phoneLineForm.save === true, `окно линейки на телефоне 390 px — в ширину экрана: ${JSON.stringify(phoneLineForm)}`)
  check(psql(`SELECT (SELECT count(*) FROM public.brands WHERE name = :'b') + (SELECT count(*) FROM public.product_lines WHERE name = :'l');`, { b: TYPED_BRAND, l: TYPED_LINE }) === '0', 'окна закрыты без сохранения — ни бренда, ни линейки не создано')
  // Страница правки бренда на телефоне. Было: строка «SEO оптимизация» без переноса — «Сгенерировать» уезжала
  // за правый край (до 550 px при ширине 390), а прокрутки вбок у страницы нет
  await f24.goto(`${BASE}/admin/brands/${probeBrandId}`, { waitUntil: 'networkidle', timeout: 120000 })
  const seoRow = f24.locator('h3', { hasText: 'SEO оптимизация' }).locator('xpath=..')
  const measureRow = row => row.evaluate((el) => {
    const buttons = [...el.querySelectorAll('button')].map(b => b.getBoundingClientRect())
    return { buttons: buttons.length, fits: el.scrollWidth <= el.clientWidth + 1 && buttons.every(b => b.left >= 0 && b.right <= window.innerWidth + 0.5), rights: buttons.map(b => Math.round(b.right)) }
  }).catch(() => null)
  const rowWidth = await appeared(seoRow, 30000) ? await measureRow(seoRow) : null
  check(rowWidth?.fits === true && rowWidth.buttons >= 2, `страница бренда на телефоне 390 px — кнопки строки «SEO оптимизация» на экране: ${JSON.stringify(rowWidth)}`)
  await f24.context().close()
  // Отказ модели выше — ожидаемый ответ, а не сбой страницы
  failedResponses.splice(0, failedResponses.length, ...failedResponses.filter(r => r !== '502 /api/admin/content-writer/product'))
  const textUsage = JSON.parse(psql(`SELECT json_build_object('rows', count(*), 'in', coalesce(sum(input_tokens), 0), 'out', coalesce(sum(output_tokens), 0), 'posts', coalesce(sum(posts), 0)) FROM public.ai_usage_daily WHERE model = 'anthropic/${WRITER}';`))
  check(textUsage.rows === 1 && textUsage.posts === 0 && ai.textSpent.in > 0 && textUsage.in === ai.textSpent.in && textUsage.out === ai.textSpent.out, `журнал расхода — тексты и отказ модели своей строкой, вход вместе с кешем, постов не прибавляют: ${textUsage.in}/${textUsage.out}, заглушка отдала ${ai.textSpent.in}/${ai.textSpent.out}`)

  console.log('\n== заказ поставщику')
  await page.goto(`${BASE}/admin/supplier-offers`, { waitUntil: 'networkidle', timeout: 120000 })
  await painted(page)
  check(await page.locator('[data-testid=offer-card]', { hasText: 'PO-1013' }).count() === 0 && await page.locator('[data-testid=order-bar]').count() === 0, 'добавленный ушёл из «Новых»; заказа ещё нет — панели нет')
  const pick16 = page.locator('[data-testid=offer-card]', { hasText: 'PO-1016' })
  await pick16.locator('[data-testid=offer-order-add]').click()
  await pick16.locator('[data-testid=offer-order-qty]').fill('5')
  const pick23 = page.locator('[data-testid=offer-card]', { hasText: 'PO-1023' })
  await pick23.locator('[data-testid=offer-order-add]').nth(0).click()
  await pick23.locator('[data-testid=offer-order-add]').nth(0).click()
  const pick22 = page.locator('[data-testid=offer-card]', { hasText: 'PO-1022' })
  check(await pick22.locator('[data-testid=offer-order-post] [data-testid=offer-order-add]').count() === 1, 'непрочитанный пост — «В заказ» на весь пост')
  await pick22.locator('[data-testid=offer-order-add]').click()
  await page.locator('[data-testid=offer-card]', { hasText: 'ЗК-50' }).locator('[data-testid=offer-order-add]').first().click()
  const bar = async () => ({ head: sp(await page.locator('[data-testid=order-bar] p').first().textContent()), rows: (await page.locator('[data-testid=order-supplier]').allTextContents()).map(sp) })
  const b1 = await bar()
  check(b1.head === 'В заказе 5 товаров · 2 поставщика', `панель заказа: «${b1.head}»`)
  check(b1.rows.some(r => r.startsWith(SUPPLIER_OPEN) && r.includes('4 товара, 8 шт.') && r.includes('без цены: 1')) && b1.rows.some(r => r.startsWith(SUPPLIER_CLOSED) && r.includes('1 товар, 1 шт.')), `по поставщикам — товары, штуки, сумма, без цены: ${b1.rows.join(' | ')}`)
  await reload(page)
  check((await bar()).head === b1.head && await pick16.locator('[data-testid=offer-order-qty]').inputValue() === '5', 'выбранное и количество — пережили перезагрузку')

  const got = page.waitForEvent('download', { timeout: 60000 })
  await page.locator('[data-testid=order-download]').click()
  const file = await got
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Almaty' }).format(new Date())
  check(file.suggestedFilename() === `zakaz-${today}.xlsx`, `имя файла: ${file.suggestedFilename()}`)
  const book = new ExcelJS.Workbook()
  const parts = []
  for await (const c of await file.createReadStream())
    parts.push(c)
  await book.xlsx.load(Buffer.concat(parts))
  const sheets = book.worksheets.map(w => ({ name: w.name, rows: w.rowCount, images: w.getImages().length, title: w.getCell('A1').value, qty: w.getCell('F4').value, names: [4, 5, 6, 7].map(r => w.getCell(`C${r}`).value) }))
  const open = sheets.find(w => SUPPLIER_OPEN.startsWith(w.name))
  check(sheets.length === 2 && open && sheets.some(w => w.name === SUPPLIER_CLOSED.slice(0, 31)), `листы — по поставщику, имена до 31 знака: ${sheets.map(w => w.name).join(' | ')}`)
  check(open?.title?.startsWith(`Заказ магазина «Ухтышка» — ${SUPPLIER_OPEN}, `) && open.qty === 5 && open.names.includes('Игрушка PO-1016'), `лист открытого: заголовок, количество 5, товары: ${open?.names.join(' / ')}`)
  check(open?.images === 4 && sheets.find(w => w !== open)?.images === 1, `фото в таблице — у каждой строки: ${sheets.map(w => w.images).join(' и ')}`)
  check(await toastWith(page, 'Таблица скачана').count() >= 1, 'уведомление «Таблица скачана»')
  if (SHOTS)
    await page.locator('[data-testid=order-bar]').screenshot({ path: `${SHOTS}/order-bar.png` })

  await pick16.locator('[data-testid=offer-order-remove]').click()
  check((await bar()).head === 'В заказе 4 товара · 2 поставщика' && await pick16.locator('[data-testid=offer-order-add]').count() === 1, '«Убрать» — строка ушла из заказа')
  await page.locator('[data-testid=order-clear]').click()
  check(await page.locator('[data-testid=order-bar]').count() === 0 && await page.locator('[data-testid=offer-order-qty]').count() === 0, '«Очистить» — заказ пуст, панели нет')

  console.log('\n== дашборд')
  await page.goto(`${BASE}/admin/purchasing`, { waitUntil: 'load', timeout: 120000 })
  await page.locator('[data-testid=purchasing-steps]').waitFor({ timeout: 30000 })
  const dash = await page.evaluate(() => {
    const el = document.querySelector('[data-testid=purchasing-steps] > li[data-testid=step-offers]')
    const t = s => el?.querySelector(`[data-testid=${s}]`)?.textContent.replace(/\s+/g, ' ').trim()
    return { state: el?.dataset.state, facts: t('step-facts'), href: el?.querySelector('[data-testid=step-link]')?.getAttribute('href') }
  })
  const fresh = Number(psql(`SELECT count(*) FROM public.supplier_offers WHERE status = 'new' AND posted_at > now() - interval '30 days';`))
  check(dash.state === 'action' && dash.facts?.includes(`не разобрано: ${fresh} `) && dash.href === '/admin/supplier-offers', `шаг 4 — «Нужно ваше действие»: «${dash.facts}», кнопка на страницу`)
  check(await page.locator('[data-testid=purchasing-pages] a[href="/admin/supplier-offers"]').count() === 1, 'кнопка «Товары поставщиков» среди страниц закупа')
  const spent = JSON.parse(psql(`SELECT json_build_object('posts', count(*), 'in', coalesce(sum(read_input_tokens), 0), 'out', coalesce(sum(read_output_tokens), 0), 'models', coalesce(json_agg(DISTINCT read_model), '[]')) FROM public.supplier_offers WHERE read_items IS NOT NULL AND read_at >= now() - interval '30 days';`))
  const aiStep = await stepAi(page)
  check(aiStep.state === 'done' && aiStep.facts?.includes(`прочитано за 30 дней: ${spent.posts} `) && aiStep.next?.startsWith('ИИ читает артикул и цену'), `шаг «ИИ читает посты» — «Готово»: «${aiStep.facts}»`)
  // Haiku 5.5: $0,10 за миллион токенов входа, $0,50 — выхода
  const usd = (spent.in * 0.10 + spent.out * 0.50) / 1e6
  const cost = spent.models.length === 1 && spent.models[0] === `anthropic/${VISION}` ? (usd < 0.01 ? 'меньше $0,01' : `≈ $${usd.toFixed(2).replace('.', ',')}`) : null
  // Расход на чтение и «батарейки» с 18.12.2026 — в «Платных сервисах»
  await page.goto(`${BASE}/admin/services`, { waitUntil: 'load', timeout: 120000 })
  await page.locator('[data-testid=usage-card]').waitFor({ timeout: 30000 })
  aiStep.spend = sp(await page.locator('[data-testid=usage-ai-spend]').textContent())
  check(aiStep.spend?.startsWith(`за 30 дней — ${spent.posts} `) && (!cost || aiStep.spend.endsWith(cost)), `расход на чтение: «${aiStep.spend}»${cost ? `, ждали ${cost}` : ''}`)

  console.log('\n== батарейки')
  const battery = id => page.evaluate((id) => {
    const el = document.querySelector(`[data-testid=battery-${id}]`)
    const t = s => el?.querySelector(`[data-testid=${s}]`)?.textContent.replace(/\s+/g, ' ').trim() ?? null
    return { state: el?.dataset.state, value: t('battery-value'), reset: t('battery-reset'), note: t('battery-note'), width: el?.querySelector('[data-testid=battery-bar]')?.style.width, now: el?.querySelector('[role=meter]')?.getAttribute('aria-valuenow') }
  }, id)
  const usage = JSON.parse(psql(`SELECT json_build_object('posts', coalesce(sum(posts), 0), 'in', coalesce(sum(input_tokens), 0), 'out', coalesce(sum(output_tokens), 0), 'rows', count(*)) FROM public.ai_usage_daily WHERE model = 'anthropic/${VISION}';`))
  // «Тексты для сайта» (23.11) — своей строкой по Sonnet 5.5, сверена выше
  const texts = JSON.parse(psql(`SELECT json_build_object('in', coalesce(sum(input_tokens), 0), 'out', coalesce(sum(output_tokens), 0)) FROM public.ai_usage_daily WHERE model = 'anthropic/${WRITER}';`))
  const readNow = Number(psql(`SELECT count(*) FROM public.supplier_offers WHERE read_items IS NOT NULL;`))
  // Подбор запросов покупателя (18.11) и разбор ИИ (22.11) — в тот же журнал, постов не прибавляют:
  // 800/400 и 600/200 токенов на запрос заглушки
  check(usage.posts === readNow && usage.in === readNow * 2000 + ai.queries.length * 800 + ai.guesses.length * 600 && usage.out === readNow * 300 + ai.queries.length * 400 + ai.guesses.length * 200 && usage.rows === 1, `журнал расхода — все удачные чтения, подборы запросов (${ai.queries.length}) и разборы (${ai.guesses.length}), одной строкой за день: ${usage.posts} из ${readNow}, токены ${usage.in}/${usage.out}`)
  const lim = await battery('ai_limits')
  check(lim.state === 'ok' && lim.value === '40 000 из 50 000 токенов входа' && lim.now === '80' && /^сброс в \d\d:\d\d$/.test(lim.reset ?? ''), `лимит ИИ — по слабому месту, со сбросом: ${lim.value} · ${lim.reset} · ${lim.now}%`)
  const noBudget = await battery('ai_budget')
  check(noBudget.state === 'off' && noBudget.value === 'не задан' && await page.locator('[data-testid=budget-edit]').textContent().then(sp) === 'Задать бюджет', 'бюджет не задан — «Задать бюджет»')
  await page.locator('[data-testid=budget-edit]').click()
  await page.locator('[data-testid=budget-usd]').fill('1')
  await page.locator('[data-testid=budget-reset]').fill('1')
  const saved = page.waitForResponse(r => r.url().includes('/api/admin/ai-settings/budget'))
  await page.locator('[data-testid=budget-save]').click()
  await saved
  await toastWith(page, 'Бюджет ИИ сохранён').waitFor({ timeout: 15000 })
  await page.locator('[data-testid=battery-ai_budget][data-state=ok]').waitFor({ timeout: 15000 })
  // Бюджет считает весь журнал: чтение по цене Haiku 5.5 ($0,10 и $0,50 за миллион), тексты — Sonnet 5.5 ($2 и $10)
  const left = 1 - (usage.in * 0.10 + usage.out * 0.50 + texts.in * 2 + texts.out * 10) / 1e6
  const budget = await battery('ai_budget')
  const nextMonth = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Almaty', day: 'numeric', month: 'long' }).format(new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + 1, 1, 12)))
  check(budget.value === `$${left.toFixed(2).replace('.', ',')} из $1,00` && budget.reset === `сброс ${nextMonth}` && budget.note?.includes(`${usage.posts} чтени`), `бюджет $1 со сбросом 1-го: ${budget.value} · ${budget.reset} · ${budget.note}`)
  const stored = JSON.parse(psql(`SELECT value FROM public.ai_settings WHERE key = 'ai_budget';`))
  check(stored.usd === 1 && stored.resetDay === 1 && stored.since === new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Almaty' }).format(new Date()), `бюджет в ai_settings — с сегодняшнего дня: ${JSON.stringify(stored)}`)
  const badBudget = await Promise.all([{ usd: -1 }, { usd: 'x' }, { usd: 5, resetDay: 31 }, { usd: 5, resetDay: 1.5 }].map(b => api('/api/admin/ai-settings/budget', adminToken, b, 'PUT')))
  check(badBudget.every(r => r.status === 400), `негодный бюджет — 400: ${badBudget.map(r => r.status).join(', ')}`)
  check((await api('/api/admin/ai-settings/budget', buyerToken, { usd: 5 }, 'PUT')).status === 403, 'бюджет — только администратору')

  const channelsAll = JSON.parse(psql(`SELECT json_build_object('n', count(*), 'today', count(*) FILTER (WHERE (collected_at AT TIME ZONE 'Asia/Almaty')::date = (now() AT TIME ZONE 'Asia/Almaty')::date)) FROM public.supplier_channels;`))
  const tg = await battery('telegram')
  check(tg.state === 'ok' && tg.value?.startsWith(`сегодня ${channelsAll.today} из ${channelsAll.n} `) && tg.note?.startsWith('Ограничений Telegram нет; последний сбор в '), `сбор Telegram: ${tg.value} · ${tg.note}`)
  const floodId = psql(`INSERT INTO public.supplier_channels (supplier_id, invite_hash, title, chat_type) VALUES ((SELECT id FROM public.suppliers WHERE name = '${SUPPLIER_CLOSED}'), 'FloodProbe_offers', 'Проверка — ограничение', 'channel') RETURNING id;`).split('\n')[0]
  const flood = await api('/api/admin/supplier-offers/collect', adminToken, { channelId: floodId })
  const floodRow = JSON.parse(psql(`SELECT value FROM public.service_meters WHERE key = 'telegram_flood';`) || 'null')
  const floodLeft = floodRow ? Date.parse(floodRow.until) - Date.now() : 0
  check(flood.status === 400 && /подождать/.test(flood.json?.message ?? '') && floodRow?.channel === 'Проверка — ограничение' && floodLeft > 880_000 && floodLeft <= 900_000, `FLOOD_WAIT — запомнено, до какого времени: ${flood.status} «${flood.json?.message}», осталось ${Math.round(floodLeft / 1000)} с`)
  await page.reload({ waitUntil: 'load' })
  await page.locator('[data-testid=battery-telegram][data-state=empty]').waitFor({ timeout: 30000 })
  const tgFlood = await battery('telegram')
  check(tgFlood.value === 'Telegram просит подождать' && /^можно в \d\d:\d\d$/.test(tgFlood.reset ?? '') && tgFlood.note?.startsWith('Канал «Проверка — ограничение».'), `ограничение — на батарейке: ${tgFlood.value} · ${tgFlood.reset}`)
  psql(`DELETE FROM public.supplier_channels WHERE id = '${floodId}'; DELETE FROM public.service_meters WHERE key = 'telegram_flood';`)
  check((await battery('dataforseo')).value === 'ключа нет', 'DataForSEO без ключа — «ключа нет»')
  if (SHOTS)
    await page.locator('[data-testid=usage-card]').screenshot({ path: `${SHOTS}/batteries-1366.png` })
  await page.locator('[data-testid=budget-edit]').click()
  await page.locator('[data-testid=budget-remove]').click()
  await toastWith(page, 'Бюджет ИИ убран').waitFor({ timeout: 15000 })
  await page.locator('[data-testid=battery-ai_budget][data-state=off]').waitFor({ timeout: 15000 })
  check(psql(`SELECT count(*) FROM public.ai_settings WHERE key = 'ai_budget';`) === '0', '«Убрать» — бюджета нет и в базе')

  console.log('\n== телефон 390 px')
  const phone = await newPage({ width: 390, height: 844 })
  check(await noScroll(phone), 'без горизонтальной прокрутки')
  const box = await cards(phone).first().boundingBox()
  check(box && box.width > 300 && box.width < 370, `карточки в один столбец, как в макете: ${Math.round(box?.width ?? 0)} px`)
  const buttons = await cards(phone).locator('button, a[data-testid=offer-to-site]').evaluateAll(bs => bs.slice(0, 24).map(b => b.scrollWidth <= b.clientWidth + 1))
  check(buttons.length === 24 && buttons.every(Boolean), `надписи кнопок помещаются — «На сайт», «В заказ», «Добавил», «Не брать»: ${buttons.filter(Boolean).length} из ${buttons.length}`)
  const prices = await cards(phone).locator('[data-testid=offer-price]').evaluateAll(ps => ps.slice(0, 12).map(p => p.getClientRects().length === 1 && p.getBoundingClientRect().right <= p.closest('[data-testid=offer-card]').getBoundingClientRect().right + 0.5))
  check(prices.length === 12 && prices.every(Boolean), `цена с ₸ — одной строкой и в карточке: ${prices.filter(Boolean).length} из ${prices.length}`)
  check(await phone.locator('[data-testid=offers-reread]').evaluate(b => b.scrollWidth <= b.clientWidth + 1), '«Прочитать» помещается в кнопку')
  // Блок каналов на телефоне (макет «SupplierChannels.dc.html»): ничего не вылезает за карточку блока
  const channelsBox = await phone.locator('[data-testid=offers-channels]').evaluate((sec) => {
    const r = sec.getBoundingClientRect()
    const out = [...sec.querySelectorAll('*')].filter((e) => {
      const b = e.getBoundingClientRect()
      return b.width && (b.left < r.left - 0.5 || b.right > r.right + 0.5)
    }).map(e => e.dataset.testid || e.className.toString().slice(0, 40))
    return { width: Math.round(r.width), out }
  })
  check(channelsBox.out.length === 0, `блок каналов на 390 px — всё внутри (${channelsBox.width} px): ${channelsBox.out.join(', ')}`)
  if (SHOTS)
    await phone.locator('[data-testid=offers-channels]').screenshot({ path: `${SHOTS}/channels-390.png` })
  if (SHOTS) {
    await phone.screenshot({ path: `${SHOTS}/offers-390.png` })
    // Прочитанное в узкой карточке — второй кадр, ниже строки чтения
    await cards(phone).nth(2).scrollIntoViewIfNeeded()
    await phone.screenshot({ path: `${SHOTS}/offers-390-cards.png` })
  }
  await phone.goto(`${BASE}/admin/services`, { waitUntil: 'load', timeout: 120000 })
  await phone.locator('[data-testid=usage-card] [data-testid=battery-ai_limits]').waitFor({ timeout: 30000 })
  check(await noScroll(phone), '«Платные сервисы» с батарейками на телефоне — без горизонтальной прокрутки')
  if (SHOTS)
    await phone.locator('[data-testid=usage-card]').screenshot({ path: `${SHOTS}/batteries-390.png` })
  await phone.context().close()

  console.log('\n== секреты')
  const leaked = SECRETS.filter(s => bodies.some(b => b.includes(s)))
  check(!leaked.length, `ни один ответ маршрутов не несёт секретов${leaked.length ? ` — нашлось: ${leaked.join(', ')}` : ''}`)
  check(offerBodies.length && !offerBodies.some(b => b.includes('last4')), `ответы «Товаров поставщиков» и «Текстов для сайта» — без последних знаков ключа ИИ: ${offerBodies.length} ответов`)

  console.log('\n== без миграции текстов для сайта')
  renameTexts(false)
  textsRenamed = true
  await new Promise(r => setTimeout(r, 1500))
  const draftOff = await api(`/api/admin/supplier-offers/draft?id=${offerIdOf(1024)}`, adminToken)
  check(draftOff.status === 200 && JSON.stringify(draftOff.json?.written) === '{}' && draftOff.json.items?.length > 0, `черновик без миграции текстов — прочитанное есть, сохранённых текстов нет, не 500: ${draftOff.status}`)
  const offTexts = await newPage({ width: 1366, height: 900 }, `/admin/products/new?offer=${offerIdOf(1024)}`)
  const writesOff = ai.writes.length
  const offIdle = await appeared(offTexts.locator('[data-testid=ai-writer-start]'))
  await clickIf(offTexts.locator('[data-testid=ai-writer-start]'))
  const offWrote = await appeared(offTexts.locator('[data-testid=ai-writer-filled]'))
  check(offIdle && offWrote && ai.writes.length === writesOff + 1 && await offTexts.locator('#name').inputValue() === t24.name && await offTexts.locator('[data-testid=ai-writer-saved]').count() === 0, `без миграции «Сгенерировать» пишет тексты в форму, строки «сохранено» нет: запросов +${ai.writes.length - writesOff}`)
  await offTexts.context().close()
  renameTexts(true)
  textsRenamed = false
  await new Promise(r => setTimeout(r, 1500))
  const draftBack = await api(`/api/admin/supplier-offers/draft?id=${offerIdOf(1024)}`, adminToken)
  check(draftBack.status === 200 && draftBack.json?.written?.['0']?.name === t24.name, 'миграция на месте — сохранённый раньше ответ снова в черновике')

  console.log('\n== без миграции разбора ИИ')
  guessOff(true)
  guessRenamed = true
  await new Promise(r => setTimeout(r, 1500))
  const unguessed = await api('/api/admin/supplier-offers', adminToken)
  check(unguessed.status === 200 && unguessed.json?.narrow?.withoutGuess === null && JSON.stringify(unguessed.json.narrow.guessVolumes) === '{}' && unguessed.json.offers?.length > 0 && unguessed.json.offers.every(o => o.guess === null) && unguessed.json.offers.some(o => o.queries), `список без миграции разбора — точный спрос как был, разбора нет, не 500: ${unguessed.status}`)
  const guessOffReply = await api('/api/admin/supplier-offers/guess', adminToken, {})
  check(guessOffReply.status === 200 && guessOffReply.json?.off === 'migration' && guessOffReply.json.done === 0, `разбор без миграции — off: migration: ${JSON.stringify(guessOffReply.json)}`)
  const guessedNow = ai.guesses.length
  await page.goto(`${BASE}/admin/supplier-offers`, { waitUntil: 'networkidle', timeout: 120000 })
  await painted(page)
  check(await page.locator('[data-testid=offers-guess-about]').count() === 0 && await page.locator('[data-testid=offer-guess]').count() === 0 && await page.locator('[data-testid=offer-card]').count() === await page.locator('[data-testid=offer-demand-level]').count() && ai.guesses.length === guessedNow, 'страница без миграции разбора — как прежде: ни строки, ни «как такое ищут», уровни на месте, к модели не ходили')
  guessOff(false)
  guessRenamed = false
  await new Promise(r => setTimeout(r, 1500))
  const reguess = await api('/api/admin/supplier-offers', adminToken)
  check(reguess.status === 200 && reguess.json?.narrow?.withoutGuess != null && reguess.json.offers.some(o => o.guess), 'миграция на месте — разбор вернулся')

  console.log('\n== без миграции чтения')
  renameRead(false)
  readRenamed = true
  await new Promise(r => setTimeout(r, 1500))
  const unread = await api('/api/admin/supplier-offers', adminToken)
  check(unread.status === 200 && unread.json?.installed === true && unread.json.reading === null && unread.json.offers?.length > 0 && unread.json.offers.every(o => o.items === null && o.readError === null), `список без миграции чтения — товары есть, прочитанного нет, не 500: ${unread.status}`)
  const rereadOff = await api('/api/admin/supplier-offers/read', adminToken, { before: new Date().toISOString() })
  check(rereadOff.status === 409 && /20261105120000/.test(rereadOff.json?.message ?? ''), `«Прочитать» без миграции — 409: «${rereadOff.json?.message}»`)
  await page.goto(`${BASE}/admin/supplier-offers`, { waitUntil: 'networkidle', timeout: 120000 })
  check(/после миграции базы 20261105120000_supplier_offers_read/.test(await readLine(page)) && await page.locator('[data-testid=offer-items]').count() === 0, 'страница без миграции чтения — про миграцию, карточки без прочитанного')
  asked = ai.requests.length
  addPost(1083, Date.now() - 2 * 60_000)
  addPost(1084, Date.now() - 60_000)
  const offToast = await collect(page, 'Новых товаров: 2')
  check(!offToast.includes('ИИ') && ai.requests.length === asked, `сбор без миграции чтения — собрано, к модели не ходили: «${offToast}»`)
  await page.goto(`${BASE}/admin/purchasing`, { waitUntil: 'load', timeout: 120000 })
  await page.locator('[data-testid=purchasing-steps]').waitFor({ timeout: 30000 })
  const aiOff = await stepAi(page)
  await page.goto(`${BASE}/admin/services`, { waitUntil: 'load', timeout: 120000 })
  await page.locator('[data-testid=usage-ai-spend]').waitFor({ timeout: 30000 })
  aiOff.spend = sp(await page.locator('[data-testid=usage-ai-spend]').textContent())
  check(aiOff.state === 'later' && aiOff.next === 'Ключ есть. Чтение при сборе «Товаров поставщиков» заработает после миграции базы.' && aiOff.spend === 'появится после миграции базы', `дашборд без миграции чтения — «${aiOff.next}», расход: «${aiOff.spend}»`)
  renameRead(true)
  readRenamed = false
  await new Promise(r => setTimeout(r, 1500))

  console.log('\n== без миграции')
  psql(`ALTER TABLE public.supplier_offers RENAME TO supplier_offers_check_off;
NOTIFY pgrst, 'reload schema';`)
  renamed = true
  await new Promise(r => setTimeout(r, 1500))
  const off = await api('/api/admin/supplier-offers', adminToken)
  check(off.status === 200 && off.json?.installed === false, 'список без миграции — installed: false, не 500')
  await page.goto(`${BASE}/admin/supplier-offers`, { waitUntil: 'networkidle', timeout: 120000 })
  check(/после миграции базы 20261104160000/.test(sp(await page.locator('[data-testid=offers-not-installed]').textContent())), 'страница без миграции — говорит про миграцию')
  await page.goto(`${BASE}/admin/purchasing`, { waitUntil: 'load', timeout: 120000 })
  await page.locator('[data-testid=purchasing-steps]').waitFor({ timeout: 30000 })
  const bare = await page.evaluate(() => {
    const el = document.querySelector('[data-testid=purchasing-steps] > li[data-testid=step-offers]')
    return { state: el?.dataset.state, next: el?.querySelector('[data-testid=step-next]')?.textContent.replace(/\s+/g, ' ').trim() }
  })
  check(bare.state === 'later' && bare.next === 'Заработает после миграции базы.', `дашборд без миграции — шаг 4: «${bare.next}»`)

  check(!errors.length, `без ошибок консоли${errors.length ? ` — ${errors[0].slice(0, 160)}` : ''}`)
  check(!failedResponses.length, `без ответов с ошибкой${failedResponses.length ? ` — ${failedResponses[0]}` : ''}`)
}
finally {
  await browser.close()
  server.close()
  ai.release?.()
  aiServer.close()
  dfsServer.close()
  if (gucSet) {
    psqlSuper(`ALTER ROLE authenticator IN DATABASE postgres RESET app.market_demand_api;`)
    await restartRest()
  }
  if (renamed) {
    psql(`ALTER TABLE public.supplier_offers_check_off RENAME TO supplier_offers;
NOTIFY pgrst, 'reload schema';`)
  }
  if (readRenamed)
    renameRead(true)
  if (textsRenamed) {
    try {
      renameTexts(true)
    }
    catch (e) {
      console.error(`колонка written_texts не вернулась — верните руками: ${e.message}`)
    }
  }
  // Не вернулось — сказать и всё равно убрать данные стража: секреты не должны остаться
  if (guessRenamed) {
    try {
      guessOff(false)
    }
    catch (e) {
      console.error(`разбор ИИ не вернулся на место — верните руками: ${e.message}`)
    }
  }
  await cleanup()
  for (const id of users)
    await fetch(`${SUPA}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: serviceHeaders })
}

console.log(fails.length ? `\nКРАСНЫЙ: ${fails.length} провал(ов)` : '\nвсё зелено')
process.exit(fails.length ? 1 : 0)
