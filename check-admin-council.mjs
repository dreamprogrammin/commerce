/**
 * Страж «Совета», шаги 1–2 (18.12.2026): доклады, протокол, разговор и выводы.
 * Владелец: «штаб, где они собираются каждый день и делятся данными… я
 * должен видеть, как они совещаются». Здесь — кнопка «Собрать совет»,
 * семь докладов фактами из базы, повторный сбор в тот же день, вчерашний
 * несостоявшийся совет, телефон и состояние без миграции. Шаг 2: «Начать
 * совет», реплики по одной, «пишет…», сбой модели и «Продолжить», вторая
 * вкладка не шлёт вторую реплику, итог только на фактах, выводы в «Умном
 * закупе» с «Сделано» / «Не то», отклонённое — в памяти следующего совета,
 * бюджет совета на месяц.
 * Сцена (22.12.2026, вместо стола шага 3) — семеро за круглым столом, ведёт
 * Главный. Роботы садятся по одному; говорит один, вопрос — «Главный →
 * Продавец», три точки у того, кто пишет; стенограмма идёт за сценой, итог
 * раньше сцены не показываем. Совета нет — ждут за столом; «Собрать совет» —
 * уходят за докладами и возвращаются. Дальше идеи стикерами с «за», «Договорились»,
 * Главный говорит владельцу: справа карточкой, на телефоне нижним листом —
 * один раз. Закрыт — все радуются, перенесён — задумались. Гуляющих роботов
 * и кнопки «Спрятать роботов» на этой странице нет.
 * План (22.12.2026, миграция 20261224120000): «Изменить» снимает пункты,
 * «Одобрить» — роботы за своими столами и план с отметками, «Не делать» —
 * «Сегодня ничего не меняем» и «Вернуть план»; до миграции — прежняя кнопка.
 * Шаг 4 (21.12.2026) — пока совет идёт, участники уходят со своих мест на
 * «Прокачать ИИ» и «Умном закупе» (стул с табличкой «На совете»), гуляющие —
 * в пункт меню «Совет агентов»; брошенный дольше 5 минут — все возвращаются.
 * Шаг 5 (21.12.2026) — расписание: адрес сайта в админке, база в 10:00 зовёт
 * сайт с секретом из Vault, сайт собирает совет, база пишет владельцу через
 * send-user-telegram (здесь — заглушка 0.0.0.0:8795, настоящий Telegram не
 * зовётся), в 20:00 несостоявшийся — «не состоялся», брошенный — «перенесён».
 * База видит WSL только по адресу eth0, а Mac — по host.docker.internal:
 * страж подставляет сам. Нет владельца с Telegram — заводит пробного.
 *
 * Пробные — админ, запись журнала агента, корзина гостя, вопрос покупателя,
 * ключ Anthropic (заглушка 127.0.0.1:8788, настоящая модель не зовётся);
 * всё убирается в finally.
 *
 *   SHOTS=<папка> node check-admin-council.mjs --base=http://localhost:3142
 *   (сервер — с AI_STUB_URL=http://127.0.0.1:8788)
 */
import { Buffer } from 'node:buffer'
import { execFileSync } from 'node:child_process'
import http from 'node:http'
import process from 'node:process'
import { chromium } from 'playwright'

const BASE = process.argv.find(a => a.startsWith('--base='))?.slice(7) || 'http://localhost:3142'
const SUPA = 'http://127.0.0.1:54321'
const DB_CONTAINER = 'supabase_db_gvsdevsvzgcivpphcuai'
// Локальные демо-ключи Supabase CLI — общие для всех, не секрет
const SERVICE = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU'
const PASSWORD = 'ProbaPassword123!'
const SHOTS = process.env.SHOTS
const STAMP = Date.now()
const FAIL_TEXT = `Проба совета: на счёте DataForSEO не хватает денег ${STAMP}`

const AI_KEY = `sk-ant-api03-PROBEcouncil${'x'.repeat(24)}Q7zX`

// ---------- заглушка модели: Главный ведёт, агенты отвечают ----------

const SEAT_BY_NAME = { 'Главный': 'main', 'Счётчик спроса': 'counter', 'Проверяющий': 'checker', 'Читатель': 'reader', 'Оценщик': 'assessor', 'Описатель': 'describer', 'Продавец': 'seller' }
const ai = { calls: [], hold: null, failAssessor: 0 }
function holdNext(key) {
  let release
  const gate = new Promise(r => (release = r))
  ai.hold = { key, gate, release, seen: false }
  return ai.hold
}
function whoAsks(system) {
  if (system.includes('Сейчас — итог'))
    return 'conclude'
  if (system.includes('Сейчас — открытие'))
    return 'open'
  if (system.includes('Сейчас — между кругами'))
    return 'review'
  const name = /^Ты — ([^,]+),/.exec(system)?.[1]
  return SEAT_BY_NAME[name] ?? 'unknown'
}
const REPLY = {
  open: { say: 'Начнём с корзин и сбоя Оценщика.', questions: [{ to: 'seller', question: 'Что лежит в брошенных корзинах?' }, { to: 'assessor', question: 'Почему сбой?' }, { to: 'host', question: 'сам себе' }, { to: 'main', question: 'сам себе' }] },
  review: { say: 'Картина ясна, подводим итог.', questions: [] },
  seller: { say: 'В корзинах лежит конструктор, 4 штуки.', refs: [{ label: 'Брошенных корзин' }, { label: 'Выдумка продавца' }] },
  assessor: { say: 'На счёте DataForSEO не хватает денег.', refs: [{ label: 'Сбои' }] },
  conclude: {
    say: 'Итог: одно действие, одна тема на потом, один вопрос вам.',
    conclusions: [
      { title: 'Напомнить о корзинах', text: 'Проба: напомнить покупателям о брошенных корзинах', refs: [{ speaker: 'seller', label: 'Брошенных корзин' }] },
      { text: 'Проба: выдуманный вывод без фактов', refs: [{ speaker: 'main', label: 'Нет такого факта' }] },
    ],
    postponed: [{ topic: 'Проба: сезон', why: 'нет данных о сезоне' }],
    owner: [{ topic: 'Проба: пополнить DataForSEO', question: 'Пополнить счёт DataForSEO?' }],
  },
}
const aiStub = http.createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://x')
  const send = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  const chunks = []
  if (process.env.DEBUG)
    console.error('stub:', req.method, pathname)
  req.on('data', c => chunks.push(c))
  req.on('end', async () => {
    if (req.headers['x-api-key'] !== AI_KEY)
      return send(401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } })
    if (req.method === 'GET' && pathname.startsWith('/v1/models/'))
      return send(200, { type: 'model', id: pathname.slice(11), display_name: 'Claude', created_at: '2026-01-01T00:00:00Z', capabilities: { effort: { low: { supported: true } } } })
    if (req.method !== 'POST' || pathname !== '/v1/messages')
      return send(404, { type: 'error', error: { type: 'not_found_error', message: pathname } })
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
    const system = Array.isArray(body.system) ? body.system.map(b => b.text ?? '').join('\n') : String(body.system ?? '')
    const user = typeof body.messages?.[0]?.content === 'string' ? body.messages[0].content : ''
    const who = whoAsks(system)
    ai.calls.push({ who, system, user, effort: body.output_config?.effort ?? null })
    if (who === 'assessor' && ai.failAssessor > 0) {
      ai.failAssessor--
      return send(500, { type: 'error', error: { type: 'api_error', message: `secret-ish provider text ${AI_KEY.slice(0, 12)}` } })
    }
    if (ai.hold && ai.hold.key === who) {
      const h = ai.hold
      h.seen = true
      ai.hold = null
      await h.gate
    }
    const reply = REPLY[who]
    if (!reply)
      return send(400, { type: 'error', error: { type: 'invalid_request_error', message: `страж не ждёт ${who}` } })
    send(200, {
      id: `msg_${STAMP}_${ai.calls.length}`,
      type: 'message',
      role: 'assistant',
      model: body.model,
      content: [{ type: 'text', text: JSON.stringify(reply) }],
      stop_reason: 'end_turn',
      stop_sequence: null,
      usage: { input_tokens: 3000, output_tokens: 300, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
    })
  })
})

const fails = []
function check(ok, text) {
  console.log(`${ok ? '  ok  ' : ' ПРОВАЛ '} ${text}`)
  if (!ok)
    fails.push(text)
}
function psql(sql, vars = {}) {
  const args = ['exec', '-i', DB_CONTAINER, 'psql', '-U', 'postgres', '-X', '-q', '-At', '-F', '|', '-v', 'ON_ERROR_STOP=1']
  for (const [k, v] of Object.entries(vars))
    args.push('-v', `${k}=${v}`)
  return execFileSync('docker', args, { input: sql, encoding: 'utf8' }).trim()
}
const sp = t => (t ?? '').replace(/\s+/g, ' ').trim()
const SEAT_ORDER = 'main,counter,checker,reader,assessor,describer,seller'
/** Сцена: кадр, места, настроения, кто говорит, облачко и его рамка относительно сцены и окна, стикеры, пилюля */
function tableState(page) {
  return page.evaluate(() => {
    const scene = document.querySelector('[data-testid=council-table]')
    if (!scene)
      return null
    const seats = [...scene.querySelectorAll('[data-testid=council-seat]')]
    const who = mark => seats.filter(e => e.hasAttribute(mark)).map(e => e.dataset.speaker)
    const text = (id, root = document) => root.querySelector(`[data-testid=${id}]`)?.textContent.replace(/\s+/g, ' ').trim() ?? null
    const b = scene.querySelector('[data-testid=council-bubble]')
    const sr = scene.getBoundingClientRect()
    const br = b?.getBoundingClientRect()
    return {
      phase: scene.dataset.phase,
      order: seats.map(e => e.dataset.speaker).join(),
      moods: Object.fromEntries(seats.map(e => [e.dataset.speaker, e.dataset.mood])),
      talks: who('data-talks'),
      late: who('data-late'),
      // Кто ещё идёт, а в карточке его уже видно (ноги, половина робота у края)
      peeks: seats.filter(e => e.hasAttribute('data-late')).filter((e) => {
        const r = e.querySelector('svg').getBoundingClientRect()
        return r.right > sr.left + 1 && r.left < sr.right - 1
      }).map(e => e.dataset.speaker),
      bubble: b ? { speaker: b.dataset.speaker, kind: b.dataset.kind, name: text('council-bubble-name', b), text: text('council-bubble-text', b), inScene: br.left >= sr.left - 0.5 && br.right <= sr.right + 0.5 && br.top >= sr.top - 0.5, inView: br.left >= -0.5 && br.right <= window.innerWidth + 0.5 } : null,
      typing: scene.querySelector('[data-testid=council-seat-typing]')?.dataset.speaker ?? null,
      ideas: [...scene.querySelectorAll('[data-testid=council-idea][data-shown]')].map(e => ({ text: e.textContent.replace(/\s+/g, ' ').trim(), votes: Number(e.dataset.votes), row: e.hasAttribute('data-row'), weak: e.hasAttribute('data-weak') })),
      agreed: !!scene.querySelector('[data-testid=council-agreed]'),
      pill: text('council-pill'),
      line: text('council-strip-line'),
      lines: [...document.querySelectorAll('[data-testid=council-line]')].map(e => `${e.dataset.speaker}:${e.dataset.kind}`).join(),
      verdict: !!document.querySelector('[data-testid=council-conclusions]'),
      gather: !!document.querySelector('[data-testid=council-gather]'),
      // Низ карточки со сценой — видно ли её целиком без прокрутки
      bottom: Math.round(scene.closest('section').getBoundingClientRect().bottom + window.scrollY),
      pageWidth: document.documentElement.scrollWidth,
    }
  })
}
/** Снимок стола: под липкой строкой админки и над нижней панелью телефона */
async function shotTable(page, name) {
  if (!SHOTS)
    return
  const el = page.locator('[data-testid=council-table]').locator('xpath=..')
  await el.evaluate((e) => {
    e.scrollIntoView({ block: 'start' })
    window.scrollBy(0, -140)
  })
  // Нижняя панель телефона прибита к низу окна — на время снимка окно выше
  const vp = page.viewportSize()
  if (vp.width < 500)
    await page.setViewportSize({ width: vp.width, height: 1800 })
  const box = await el.boundingBox()
  await page.screenshot({ path: `${SHOTS}/${name}.png`, clip: box })
  await page.setViewportSize(vp)
}
/** Места команды и гуляющие роботы: кто ушёл на совет */
function awayState(page, team = '') {
  return page.evaluate((team) => {
    const root = team ? document.querySelector(team) : document
    if (!root)
      return null
    const seats = [...root.querySelectorAll('[data-testid=ak-team-main], [data-testid=ak-team-robot]')]
    return {
      away: seats.filter(e => e.hasAttribute('data-away')).map(e => e.dataset.robot ?? 'main'),
      here: seats.filter(e => !e.hasAttribute('data-away')).map(e => e.dataset.robot ?? 'main'),
      signs: [...root.querySelectorAll('[data-testid=ak-team-away]')].map(e => `${e.dataset.robot}:${e.getAttribute('href')}:${e.textContent.trim()}`),
      thinks: seats.filter(e => e.hasAttribute('data-away')).map(e => e.querySelector('[data-testid=ak-team-think]')?.textContent.trim()),
      labels: seats.filter(e => e.hasAttribute('data-away')).map(e => e.querySelector('[data-testid=ak-team-label]')?.textContent.trim()),
      walkers: Object.fromEntries([...document.querySelectorAll('[data-testid=robots-bot]')].map(e => [e.dataset.robot, `${e.dataset.spot}:${e.dataset.mode}`])),
    }
  }, team)
}
/** «Библиотека» на «Прокачать ИИ» (23.12.2026): кто в зале, у чьего места табличка «на совете» */
function libraryState(page) {
  return page.evaluate(() => {
    const flat = e => e?.textContent.replace(/\s+/g, ' ').trim() ?? ''
    const bots = [...document.querySelectorAll('[data-testid=library-robot]')]
    const link = document.querySelector('[data-testid=library-board] a[href="/admin/council"]')
    return {
      mode: document.querySelector('[data-testid=library-board]')?.dataset.mode ?? '',
      pill: flat(document.querySelector('[data-testid=library-pill]')),
      line: flat(document.querySelector('[data-testid=library-line]')),
      here: bots.filter(e => !e.disabled).map(e => e.dataset.robot),
      signs: [...document.querySelectorAll('[data-testid=library] .lb-away')].map(flat),
      link: flat(link),
      walkers: document.querySelectorAll('[data-testid=admin-robots], [data-testid=admin-robots-toggle]').length,
    }
  })
}
async function waitFor(fn, test, timeout = 20000) {
  const until = Date.now() + timeout
  let v = null
  while (Date.now() < until) {
    v = await fn()
    if (v && test(v))
      return v
    await new Promise(r => setTimeout(r, 250))
  }
  return v
}
async function waitTable(page, test, timeout = 30000) {
  const until = Date.now() + timeout
  let st = null
  while (Date.now() < until) {
    st = await tableState(page)
    if (st && test(st))
      return st
    await new Promise(r => setTimeout(r, 200))
  }
  return st
}
const serviceHeaders = { 'apikey': SERVICE, 'Authorization': `Bearer ${SERVICE}`, 'Content-Type': 'application/json' }
const email = `probe-council-admin-${STAMP}@example.com`
let adminId = null
let renamed = false
let started = false
const ids = { log: [], cart: null, question: null }
const errors = []

// Расписание (шаг 5): заглушка send-user-telegram и прежние настройки
const tgCalls = []
const tgStub = http.createServer((req, res) => {
  const chunks = []
  req.on('data', c => chunks.push(c))
  req.on('end', () => {
    tgCalls.push({ path: new URL(req.url, 'http://x').pathname, secret: req.headers['x-internal-secret'] ?? '', body: JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') })
    res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}')
  })
})
let settingsSaved = null
function settingsBack() {
  if (settingsSaved === null)
    return
  psql(`DELETE FROM public.app_settings WHERE key IN ('functions_url', 'council_site_url');`)
  for (const [k, v] of Object.entries(settingsSaved))
    psql(`INSERT INTO public.app_settings (key, value) VALUES (:'k', :'v');`, { k, v })
  settingsSaved = null
}

let tempOwner = null
let planOff = false
function planBack() {
  if (planOff) {
    psql(`ALTER TABLE public.ai_council_meetings RENAME COLUMN approved_at_probe_off TO approved_at; NOTIFY pgrst, 'reload schema';`)
    planOff = false
  }
}

function tablesBack() {
  if (renamed) {
    psql(`ALTER TABLE public.ai_council_meetings_probe_off RENAME TO ai_council_meetings; NOTIFY pgrst, 'reload schema';`)
    renamed = false
  }
}

async function main() {
  if (psql(`SELECT to_regclass('public.ai_council_meetings') IS NOT NULL;`) !== 't')
    throw new Error('На локальной базе нет ai_council_meetings — примените миграцию 20261218120000')
  if (psql(`SELECT to_regclass('public.ai_council_conclusions') IS NOT NULL;`) !== 't')
    throw new Error('На локальной базе нет ai_council_conclusions — примените миграцию 20261218140000')
  if (psql(`SELECT to_regprocedure('public.council_plan(bigint,bigint[],boolean,uuid)') IS NOT NULL;`) !== 't')
    throw new Error('На локальной базе нет council_plan — примените миграцию 20261224120000')
  if (psql(`SELECT count(*) FROM public.ai_council_meetings;`) !== '0')
    throw new Error('На локальной базе уже есть советы — страж их не трогает')
  if (psql(`SELECT (SELECT count(*) FROM public.ai_usage_daily) + (SELECT count(*) FROM vault.secrets WHERE name LIKE 'ai\\_key\\_%');`) !== '0')
    throw new Error('На локальной базе уже есть расход ИИ или ключи — страж их не трогает')
  await new Promise(r => aiStub.listen(8788, '127.0.0.1', r))
  started = true
  psql(`SELECT vault.create_secret(:'k', 'ai_key_anthropic');`, { k: AI_KEY })

  // Факты за период: сбой Оценщика, текст Описателя, корзина гостя, вопрос без ответа
  const product = psql(`SELECT id || '|' || split_part(name, ' — ', 1) FROM public.products WHERE is_active ORDER BY created_at LIMIT 1;`).split('|')
  ids.log = psql(`INSERT INTO public.ai_agent_log (task, status, summary) VALUES ('buy_serp', 'failed', :'f'), ('buy_describe', 'done', 'Проба совета: текст') RETURNING id;`, { f: FAIL_TEXT }).split('\n')
  ids.cart = psql(`INSERT INTO public.guest_carts (id, items, total_amount, item_count) VALUES (gen_random_uuid(), jsonb_build_array(jsonb_build_object('product_id', :'p', 'quantity', 4)), 99999, 4) RETURNING id;`, { p: product[0] })
  // Избранное гостя — если миграция 20261224130000 применена: Продавец называет и его
  const wishes = psql(`SELECT to_regclass('public.guest_wishlist') IS NOT NULL;`) === 't'
  if (wishes)
    ids.wish = psql(`INSERT INTO public.guest_wishlist (guest_id, product_id) VALUES (gen_random_uuid(), :'p') RETURNING guest_id;`, { p: product[0] })
  ids.question = psql(`INSERT INTO public.product_questions (product_id, question_text, is_published, is_auto_generated) VALUES (:'p', 'Проба совета: есть ли батарейки?', false, false) RETURNING id;`, { p: product[0] })
  const unanswered = psql(`SELECT count(*) FROM public.product_questions WHERE answer_text IS NULL AND NOT is_auto_generated;`)

  const res = await fetch(`${SUPA}/auth/v1/admin/users`, { method: 'POST', headers: serviceHeaders, body: JSON.stringify({ email, password: PASSWORD, email_confirm: true }) })
  adminId = (await res.json()).id
  psql(`
SELECT tgname AS t FROM pg_trigger
WHERE tgrelid = 'public.profiles'::regclass AND tgfoid = 'public.protect_profile_role_update()'::regprocedure \\gset
BEGIN;
ALTER TABLE public.profiles DISABLE TRIGGER :"t";
UPDATE public.profiles SET role = 'admin' WHERE id = :'admin';
ALTER TABLE public.profiles ENABLE TRIGGER :"t";
COMMIT;
`, { admin: adminId })

  check((await fetch(`${BASE}/api/admin/council`)).status === 401, 'протокол без входа — 401')
  check((await fetch(`${BASE}/api/admin/council/gather`, { method: 'POST' })).status === 401, 'сбор без входа — 401')

  const browser = await chromium.launch()
  try {
    const open = async (viewport, path = '/admin/council', o = {}) => {
      const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: viewport.width < 500, reducedMotion: o.calm ? 'reduce' : 'no-preference' })
      await ctx.addInitScript(() => localStorage.setItem('tg_modal_dismissed_at', String(Date.now())))
      // Роботы админки работы не делают: страж только смотрит
      if (o.teams) {
        // Команды видны (сводки настоящие), но работа не идёт: её запросы отвечают отказом
        await ctx.route(/\/api\/admin\/(?:ai-agent|buy-agent|ai-knowledge)\//, route => route.request().method() === 'GET' ? route.continue() : route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ message: 'проба: без работы' }) }))
      }
      else {
        await ctx.route(/\/api\/admin\/(?:ai-agent|buy-agent)\/facts/, route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ state: null }) }))
      }
      const page = await ctx.newPage()
      page.on('pageerror', e => errors.push(e.message))
      page.on('console', m => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && !m.text().includes('[nuxt-gtag]') && errors.push(m.text()))
      await page.goto(`${BASE}/about`, { waitUntil: 'load', timeout: 120000 })
      await page.waitForFunction(() => document.querySelector('#__nuxt')?.__vue_app__, null, { timeout: 30000 })
      const loginError = await page.evaluate(async ({ email, password }) => {
        const nuxt = document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$nuxt
        const { error } = await nuxt.$supabase.client.auth.signInWithPassword({ email, password })
        return error?.message ?? null
      }, { email, password: PASSWORD })
      if (loginError)
        throw new Error(`вход: ${loginError}`)
      const token = await page.evaluate(async () => (await document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$nuxt.$supabase.client.auth.getSession()).data.session.access_token)
      await page.goto(`${BASE}${path}`, { waitUntil: 'load', timeout: 120000 })
      return { ctx, page, token }
    }
    const api = (token, path, method = 'GET') => fetch(`${BASE}${path}`, { method, headers: { Authorization: `Bearer ${token}` } }).then(async r => ({ status: r.status, json: await r.json().catch(() => null) }))

    // 1) 1366: советов нет — пусто; «Собрать совет» — семь докладов
    const desk = await open({ width: 1366, height: 900 })
    const p = desk.page
    await p.locator('[data-testid=council-empty]').waitFor({ timeout: 30000 })
    check(await p.locator('[data-testid=council-list-empty]').count() === 1, 'советов ещё не было — пустой список протоколов')
    const idle = await waitTable(p, st => st.phase === 'idle')
    check(idle?.order === SEAT_ORDER && !idle.late.length && idle.pill === 'Ждём совета' && idle.line === 'Советов ещё не было' && await p.locator('[data-testid=council-gather]').count() === 1, `советов не было — роботы ждут за столом, кнопка «Собрать совет» одна («${idle?.pill}», «${idle?.line}»)`)
    await shotTable(p, 'table-idle-1366')
    if (SHOTS)
      await p.screenshot({ path: `${SHOTS}/idle-1366.png` })
    const navLink = p.locator('nav[aria-label="Разделы админки"] a[href="/admin/council"]')
    check(await navLink.count() >= 1 && sp(await navLink.first().textContent()) === 'Совет агентов', 'пункт меню «Совет агентов»')
    const gathered = p.waitForResponse(r => r.url().includes('/api/admin/council/gather'), { timeout: 60000 })
    await p.locator('[data-testid=council-gather]').click()
    const gone = await waitTable(p, st => st.phase === 'gather', 5000)
    check(gone?.line === 'Роботы пошли за докладами' && gone.pill === 'Совет собирается' && gone.late.length === 6 && !gone.late.includes('main'), `нажали «Собрать совет» — шестеро ушли за докладами, Главный ждёт («${gone?.pill}», «${gone?.line}»)`)
    check((await gathered).status() === 200, 'сбор — 200')
    const came = await waitTable(p, st => st.phase === 'gather' && st.late.length > 0 && st.late.length < 6)
    check(/^За столом \d из 7$/.test(came?.line) && !came.late.includes('main'), `доклады готовы — возвращаются по одному: «${came?.line}»`)
    await p.locator('[data-testid=council-report]').first().waitFor({ timeout: 30000 })
    const speakers = await p.locator('[data-testid=council-report]').evaluateAll(els => els.map(e => e.dataset.speaker))
    check(speakers.join() === 'main,counter,checker,reader,assessor,describer,seller', `семь докладов по порядку: ${speakers.join(', ')}`)
    check(await p.locator('[data-testid=council-head]').getAttribute('data-status') === 'gathered' && sp(await p.locator('[data-testid=council-status]').textContent()) === 'Собрался, ждёт вас', 'совет — «Собрался, ждёт вас»')
    check(await p.locator('[data-testid=council-next]').count() === 1 && await p.locator('[data-testid=council-start]').isEnabled(), 'справа от стола — «Начать совет»')
    check(await p.locator('[data-testid=council-gather]').count() === 0, 'совет собран — второй раз собирать не предлагаем')

    const report = id => p.locator(`[data-testid=council-report][data-speaker=${id}]`)
    const facts = async id => (await report(id).locator('[data-testid=council-fact]').allInnerTexts()).map(sp)
    const assessor = await facts('assessor')
    check(assessor.some(f => f.startsWith('Сбои: ') && f.includes(FAIL_TEXT)), `Оценщик — сбой с причиной: ${assessor.join(' | ')}`)
    const describer = await facts('describer')
    check(describer.some(f => /^Написал текстов: \d+$/.test(f)), `Описатель — тексты из журнала: ${describer.join(' | ')}`)
    const seller = await facts('seller')
    check(seller.some(f => f.startsWith('Брошенных корзин: ')) && seller.some(f => f.includes(`${product[1]} — 4`)), `Продавец — корзина и товар в ней: ${seller.join(' | ')}`)
    check(!wishes || seller.some(f => f.startsWith('Чаще всего добавляли в избранное: ') && f.includes(`${product[1]} — `)), 'Продавец — что добавляли в избранное')
    check(seller.includes(`Вопросы покупателей без ответа: ${unanswered}`), `Продавец — вопросы без ответа (${unanswered})`)
    const quiet = await p.locator('[data-testid=council-quiet]').allInnerTexts()
    check(quiet.every(t => sp(t).endsWith('.')), `тихие доклады — честной строкой: ${quiet.length}`)
    const avatars = await p.locator('[data-testid=council-report] svg').count()
    check(avatars >= 7, `у каждого докладчика — аватар (${avatars} svg)`)

    // В базе — то же; персональных данных в ответе нет
    const meeting = JSON.parse(psql(`SELECT json_build_object('id', id, 'status', status, 'by', gathered_by, 'msgs', (SELECT count(*) FROM public.ai_council_messages WHERE meeting_id = m.id AND kind = 'report')) FROM public.ai_council_meetings m;`))
    check(meeting.status === 'gathered' && meeting.by === adminId && meeting.msgs === 7, `в базе: совет собран администратором, 7 докладов (${JSON.stringify(meeting)})`)
    const page1 = await api(desk.token, '/api/admin/council')
    check(!JSON.stringify(page1.json).includes('@') && !/guest_phone|customer_phone/.test(JSON.stringify(page1.json)), 'в протоколе нет почт и телефонов')

    // 2) повторный сбор в тот же день — тот же совет
    const again = await api(desk.token, '/api/admin/council/gather', 'POST')
    check(again.status === 200 && again.json?.created === false && again.json?.id === meeting.id, `повторный сбор сегодня — тот же совет (${JSON.stringify(again.json)})`)
    check((await api(desk.token, '/api/admin/council?id=abc')).status === 400 && (await api(desk.token, '/api/admin/council?id=999999999')).status === 404, 'чужой номер совета — 400 и 404')

    if (SHOTS)
      await p.screenshot({ path: `${SHOTS}/council-1366.png`, fullPage: true })

    // 2б) последний совет не состоялся — стол на месте, собрать новый можно отсюда
    psql(`UPDATE public.ai_council_meetings SET status = 'cancelled' WHERE id = ${meeting.id};`)
    await p.reload({ waitUntil: 'load' })
    const missed = await waitTable(p, st => st.phase === 'idle')
    // Кнопка оживает, когда протокол дочитан: на занятой машине это позже стола
    const canGather = await waitFor(() => p.locator('[data-testid=council-gather]').isEnabled(), Boolean, 10000)
    const reports = await p.locator('[data-testid=council-report]').count()
    check(missed?.order === SEAT_ORDER && !missed.late.length && /^Совет \d+ \S+ не состоялся$/.test(missed.line) && canGather && reports === 7, `последний не состоялся — роботы за столом: «${missed?.pill}», «${missed?.line}», опоздавших ${missed?.late.length}, докладов ${reports}, собрать ${canGather ? 'можно' : 'нельзя'}`)
    if (SHOTS) {
      const small = await open({ width: 390, height: 844 })
      await waitTable(small.page, st => st.phase === 'idle')
      await small.page.screenshot({ path: `${SHOTS}/idle-390.png` })
      await small.ctx.close()
    }
    psql(`UPDATE public.ai_council_meetings SET status = 'gathered' WHERE id = ${meeting.id};`)

    // 3) вчерашний совет так и не начался — «не состоялся», доклады уходят в новый
    psql(`UPDATE public.ai_council_meetings SET gathered_at = now() - interval '1 day' WHERE id = ${meeting.id};`)
    await p.reload({ waitUntil: 'load' })
    await p.locator('[data-testid=council-report]').first().waitFor({ timeout: 30000 })
    const second = await api(desk.token, '/api/admin/council/gather', 'POST')
    const old = JSON.parse(psql(`SELECT json_build_object('status', status, 'summary', summary) FROM public.ai_council_meetings WHERE id = ${meeting.id};`))
    check(second.json?.created === true && second.json.id !== meeting.id && old.status === 'cancelled' && /вас не было/.test(old.summary), `вчерашний — «не состоялся», собран новый (${old.status}: «${old.summary}»)`)
    const fromSame = psql(`SELECT (SELECT period_from FROM public.ai_council_meetings WHERE id = ${second.json.id}) <= (SELECT period_from FROM public.ai_council_meetings WHERE id = ${meeting.id}) + interval '1 day';`)
    check(fromSame === 't', 'новый совет — снова за сутки: несостоявшийся период не теряется, состоявшихся ещё не было')
    await p.reload({ waitUntil: 'load' })
    await p.locator('[data-testid=council-meeting]').nth(1).waitFor({ timeout: 30000 })
    const list = await p.locator('[data-testid=council-meeting]').evaluateAll(els => els.map(e => e.dataset.status))
    check(list.join() === 'gathered,cancelled', `протоколы: свежий сверху, вчерашний — «не состоялся» (${list.join(', ')})`)
    await p.locator('[data-testid=council-meeting][data-status=cancelled]').click()
    await p.locator('[data-testid=council-head][data-status=cancelled]').waitFor({ timeout: 15000 })
    check(/вас не было/.test(sp(await p.locator('[data-testid=council-summary]').textContent())) && await p.locator('[data-testid=council-report]').count() === 7, 'старый протокол открывается: причина и его доклады')
    check(await p.locator('[data-testid=council-table]').count() === 0 && await p.locator('[data-testid=council-latest]').count() === 1, 'старый несостоявшийся — без сцены, есть «К последнему совету»')
    // Планшет: рядом меню админки и две кнопки
    await p.setViewportSize({ width: 768, height: 1024 })
    const name = await p.locator('h1').evaluate(e => ({ text: e.textContent.trim(), cut: e.scrollWidth - e.clientWidth }))
    check(name.text === 'Совет агентов' && name.cut === 0, `768: имя страницы в строке админки целиком (${JSON.stringify(name)})`)
    await desk.ctx.close()

    // 4) 390: без прокрутки вбок, доклады в один столбец
    const phone = await open({ width: 390, height: 844 })
    await phone.page.locator('[data-testid=council-report]').first().waitFor({ timeout: 30000 })
    const fit = await phone.page.evaluate(() => ({
      page: document.documentElement.scrollWidth,
      inside: [...document.querySelectorAll('[data-testid=council-fact]')].every(f => f.getBoundingClientRect().right <= window.innerWidth + 0.5),
    }))
    check(fit.page <= 390 && fit.inside, `390: без прокрутки вбок, факты внутри экрана (${JSON.stringify(fit)})`)
    const phoneTable = await waitTable(phone.page, st => st.phase === 'gather' && !st.late.length)
    await shotTable(phone.page, 'table-gathered-390')
    check(phoneTable?.order === SEAT_ORDER && !phoneTable.late.length && phoneTable.pageWidth <= 390 && /^Совет собирается · \d\d:\d\d$/.test(phoneTable.pill) && phoneTable.line === 'Все за столом', `390: семеро сели за стол, вбок не прокручивается (${JSON.stringify(phoneTable && { order: phoneTable.order, pill: phoneTable.pill, line: phoneTable.line, page: phoneTable.pageWidth })})`)
    if (SHOTS)
      await phone.page.screenshot({ path: `${SHOTS}/council-390.png`, fullPage: true })
    // Safari с адресной строкой на том же телефоне: сцена чуть меньше, «Начать совет» — над нижней панелью
    await phone.page.setViewportSize({ width: 390, height: 664 })
    await phone.page.waitForTimeout(400)
    const short = await phone.page.evaluate(() => {
      const box = id => document.querySelector(`[data-testid=${id}]`).getBoundingClientRect()
      return { room: Math.round(box('admin-bottom-bar').top - box('council-start').bottom), scene: Math.round(box('council-table').height) }
    })
    check(short.room >= 0 && short.scene >= 340, `390×664: «Начать совет» целиком над нижней панелью (${JSON.stringify(short)})`)
    if (SHOTS)
      await phone.page.screenshot({ path: `${SHOTS}/council-390-short.png` })
    await phone.page.setViewportSize({ width: 390, height: 844 })

    // 4б) окно владельца: сцена видна целиком; карточка шире сцены — кто ещё не подошёл, ждёт за её краем
    const own = await open({ width: 1680, height: 853 })
    const wait6 = await waitTable(own.page, st => st.phase === 'gather' && st.late.length > 1 && st.late.length < 6)
    check(wait6?.bottom <= 853, `1680×853: сцена видна целиком без прокрутки (низ карточки — ${wait6?.bottom})`)
    check(wait6?.late.length > 1 && wait6.peeks.length <= 1, `1680×853: в карточке видно только того, кто подходит (ещё идут ${wait6?.late.join(', ')}; видно ${wait6?.peeks.join(', ') || 'никого'})`)
    if (SHOTS)
      await own.page.screenshot({ path: `${SHOTS}/gather-1680.png` })
    await own.ctx.close()

    // 5) шаг 2: разговор. Совет сегодняшний, собран, ждёт владельца
    const todayId = second.json.id
    check(await (async () => (await api(phone.token, '/api/admin/council/start', 'POST')).status)() === 400, 'старт без номера — 400')
    ai.failAssessor = 2 // SDK повторяет один раз: обе попытки падают
    const hold = holdNext('seller')
    const talkPage = await open({ width: 1366, height: 900 })
    const t = talkPage.page
    await t.locator('[data-testid=council-start]').waitFor({ timeout: 30000 })
    check(ai.calls.length === 0, 'пока владелец не нажал «Начать совет», модель не зовётся')
    const entering = await waitTable(t, st => st.phase === 'gather' && st.late.length > 0 && st.late.length < 6)
    check(entering && !entering.late.includes('main') && /^За столом \d из 7$/.test(entering.line), `роботы садятся по одному, Главный уже за столом: ${entering?.line}, ещё идут ${entering?.late.join(', ')}`)
    const before = await waitTable(t, st => st.phase === 'gather' && !st.late.length)
    check(before?.order === SEAT_ORDER && !before.bubble && !before.talks.length && !before.typing && before.line === 'Все за столом', `до начала: все семеро за столом и молчат (${JSON.stringify(before?.moods)})`)
    check(await t.locator('[data-testid=robots-bot]').count() === 0 && await t.locator('[data-testid=admin-robots-toggle]').count() === 0, 'на «Совете» нет гуляющих роботов и кнопки, которая их прячет')
    await shotTable(t, 'table-gathered-1366')
    await t.locator('[data-testid=council-start]').click()
    const first = await waitTable(t, st => st.phase === 'talk' && st.bubble?.kind === 'note')
    check(first?.bubble?.speaker === 'host' && first.bubble.text === 'Начнём с корзин и сбоя Оценщика.' && first.talks.join() === 'main' && first.moods.main === 'talk', `первым — слово Главного (${JSON.stringify(first?.bubble)})`)
    check(first && Object.entries(first.moods).every(([id, m]) => id === 'main' || m === 'calm') && /^Совет идёт · \d\d:\d\d$/.test(first.pill) && first.line === 'Начнём с корзин и сбоя Оценщика.', `остальные слушают; наверху — о чём говорят: «${first?.pill}», «${first?.line}»`)
    check(first?.lines === 'host:note', `стенограмма идёт за сценой: пока одно слово (${first?.lines})`)
    await t.locator('[data-testid=council-typing][data-speaker=seller]').waitFor({ timeout: 30000 })
    for (let i = 0; i < 100 && !hold.seen; i++)
      await new Promise(r => setTimeout(r, 100))
    check(hold.seen, 'Главный открыл, Продавец пишет ответ — «Продавец пишет…»')
    const asked = await waitTable(t, st => st.bubble?.kind === 'question' && st.typing === 'seller', 15000)
    check(asked?.bubble?.name === 'Главный → Продавец' && asked.bubble.text === 'Что лежит в брошенных корзинах?', `вопрос — облачко «Главный → Продавец» (${JSON.stringify(asked?.bubble)})`)
    check(asked?.typing === 'seller' && asked.talks.join() === 'main' && asked.lines === 'host:note,host:question', `Продавец пишет — три точки у него, говорит Главный (${asked?.lines})`)
    check(asked?.bubble?.inScene, 'облачко не выходит за сцену')
    await shotTable(t, 'table-asked-1366')
    await phone.page.goto(`${BASE}/admin/council`, { waitUntil: 'load' })
    await waitTable(phone.page, st => st.phase === 'talk' && st.bubble)
    const fold = await phone.page.evaluate(() => {
      const box = e => e.getBoundingClientRect()
      const one = id => document.querySelector(`[data-testid=${id}]`)
      const title = [...document.querySelectorAll('h1, h1 *')].filter(e => e.offsetWidth && !e.childElementCount)
      return {
        title: title.map(e => e.textContent.trim()).join('|'),
        gap: Math.round(box(one('council-table').closest('section')).top - box(title[0].closest('header')).bottom),
        room: Math.round(box(one('admin-bottom-bar')).top - box(one('council-talk')).bottom),
      }
    })
    check(fold.title === 'Совет агентов' && fold.gap === 0 && fold.room >= 0 && fold.room < 40, `390: имя страницы в строке админки, сцена сразу под ней, стенограмма над нижней панелью (${JSON.stringify(fold)})`)
    if (SHOTS)
      await phone.page.screenshot({ path: `${SHOTS}/talk-390.png` })
    // Страница того же сайта, но без админки: телефон больше не просит реплик
    await phone.page.goto(`${BASE}/robots.txt`)
    const questions = psql(`SELECT string_agg(addressee, ',' ORDER BY id) FROM public.ai_council_messages WHERE meeting_id = ${todayId} AND kind = 'question';`)
    check(questions === 'seller,assessor', `Главный: два вопроса, вопросы самому себе отброшены (${questions})`)
    // Вторая вкладка не шлёт вторую реплику, пока пишется первая
    const busy = await fetch(`${BASE}/api/admin/council/step`, { method: 'POST', headers: { 'Authorization': `Bearer ${talkPage.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ id: todayId }) }).then(async r => ({ status: r.status, json: await r.json().catch(() => null) }))
    check(busy.status === 409 && busy.json?.message === 'busy', `вторая вкладка — 409 «busy» (${busy.status})`)
    // Ушли на другую страницу админки (она держит «Совет» в памяти), пока Продавец пишет:
    // он договорит, а следующую реплику никто не просит. Вернулись — совет идёт дальше
    const menu = href => t.locator(`nav[aria-label="Разделы админки"] a[href="${href}"]`).first()
    await menu('/admin/brands').click()
    await t.waitForURL('**/admin/brands')
    hold.release()
    const turnsNow = async () => psql(`SELECT turns || '|' || (lock_until IS NULL) FROM public.ai_council_meetings WHERE id = ${todayId};`)
    await waitFor(turnsNow, v => v === '2|true')
    // Дольше, чем держится его реплика: без владельца сцена стоит, и он её не пропустит
    await new Promise(r => setTimeout(r, 5500))
    check(await turnsNow() === '2|true' && !ai.calls.some(c => c.who === 'assessor'), `ушли на другую страницу — совет на паузе: Продавец договорил, Оценщика не спросили (${await turnsNow()})`)
    // Облачка пишет наблюдатель в самой странице: опрос снаружи короткое проскакивал
    await t.evaluate(() => {
      const seen = window.__bubbles = []
      const note = () => {
        const b = document.querySelector('[data-testid=council-bubble]')
        const id = b && `${b.dataset.speaker}:${b.dataset.kind}`
        if (id && seen.at(-1) !== id)
          seen.push(id)
      }
      new MutationObserver(note).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-speaker', 'data-kind'] })
    })
    await menu('/admin/council').click()
    await t.locator('[data-testid=council-table]').waitFor({ timeout: 15000 })
    // Оценщик: модель падает — пауза с причиной и «Продолжить»
    await t.locator('[data-testid=council-paused]').waitFor({ timeout: 60000 })
    const pausedText = sp(await t.locator('[data-testid=council-paused]').textContent())
    check(/Модель не ответила/.test(pausedText) && !pausedText.includes('secret-ish') && !pausedText.includes('sk-ant'), `сбой модели — пауза с понятной причиной, без текста провайдера: «${pausedText}»`)
    const stopped = await tableState(t)
    check(stopped?.pill?.startsWith('Совет на паузе · ') && !stopped.typing, `пилюля — «${stopped?.pill}»`)
    const sellerCall = ai.calls.find(c => c.who === 'seller')
    check(sellerCall && sellerCall.user.includes('[seller]') && !sellerCall.user.includes('[assessor]') && !sellerCall.user.includes('[main]'), 'агент получает только свой доклад')
    check(sellerCall?.user.includes('Что лежит в брошенных корзинах?'), 'агент получает вопрос Главного')
    check(ai.calls.every(c => c.effort === 'low'), 'реплики — на низком уровне рассуждений (дешевле)')
    const midTurns = psql(`SELECT turns FROM public.ai_council_meetings WHERE id = ${todayId};`)
    check(midTurns === '2', `реплик до сбоя — 2 (${midTurns}), неудачная не засчитана`)
    await t.locator('[data-testid=council-resume]').click()
    // Сервер договорил, а сцена ещё играет: облачка идут очередью, итог вперёд не выдаём
    const phases = []
    let early = false
    let ideas = null
    let plan = null
    const asks = await waitTable(t, (st) => {
      if (phases.at(-1) !== st.phase)
        phases.push(st.phase)
      early ||= st.phase !== 'ask' && (st.verdict || st.gather)
      if (st.phase === 'ideas' && st.ideas.length === 2)
        ideas = st
      if (st.phase === 'agree' && st.agreed)
        plan = st
      return st.phase === 'ask'
    }, 90000)
    check(phases.join() === 'talk,ideas,agree,ask' && !early, `кадры по порядку, итог и «Собрать совет» — только в конце: ${phases.join(' → ')}`)
    const bubbles = await t.evaluate(() => window.__bubbles)
    check(bubbles.join().includes('seller:answer,host:question,assessor:answer,host:note'), `вернулись — сцена играет с того места, где ушли, ни одно облачко не проскочило: ${bubbles.join(', ')}`)
    check(ideas?.ideas[0].votes === 1 && !ideas.ideas[0].weak && ideas.ideas[1].votes === 0 && ideas.ideas[1].weak && ideas.moods.seller === 'happy' && ideas.moods.reader === 'calm' && ideas.line === 'Предлагаем идеи и голосуем', `идеи: «за» — тот, чей факт, перенесённая бледнеет (${JSON.stringify(ideas?.ideas)})`)
    check(plan?.ideas.length === 1 && plan.ideas[0].row && plan.ideas[0].text === '1Напомнить о корзинах' && plan.talks.join() === 'main' && plan.line === 'Договорились: 1 дело на сегодня', `вывод: «Договорились», на столе — план (${JSON.stringify(plan?.ideas)}, «${plan?.line}»)`)
    check(/^Совет ждёт вас · \d\d:\d\d$/.test(asks?.pill) && asks.line === 'Нужно ваше решение: 1 дело на сегодня' && asks.talks.join() === 'main' && !asks.bubble && !asks.typing, `Главный говорит владельцу: «${asks?.pill}», «${asks?.line}»`)
    check(sp(await t.locator('[data-testid=council-ask-item]').textContent()) === '1Проба: напомнить покупателям о брошенных корзинах' && sp(await t.locator('[data-testid=council-ask-owner]').textContent()).includes('Пополнить счёт DataForSEO?'), 'в карточке — дело целиком и вопрос владельцу')
    check(await t.locator('[data-testid=council-approve]').count() === 1 && await t.locator('[data-testid=council-edit]').isEnabled() && await t.locator('[data-testid=council-refuse]').isEnabled(), 'в карточке — «Одобрить», «Изменить» и «Не делать»')
    await t.locator('[data-testid=council-conclusions]').waitFor({ timeout: 15000 })
    await t.locator('[data-testid=council-head][data-status=done]').waitFor({ timeout: 15000 })
    await shotTable(t, 'table-ask-1366')
    check(asks?.lines === 'host:note,host:question,seller:answer,host:question,assessor:answer,host:note,host:conclusion', `весь разговор по порядку, вопрос — перед ответом: ${asks?.lines}`)
    const sellerRefs = sp(await t.locator('[data-testid=council-line][data-speaker=seller] [data-testid=council-line-refs]').textContent())
    check(sellerRefs === 'Брошенных корзин', `ссылка агента — только на настоящий факт (${sellerRefs})`)
    const groups = await t.locator('[data-testid=council-conclusion-group]').evaluateAll(els => els.map(e => `${e.dataset.kind}:${e.querySelectorAll('[data-testid=council-conclusion]').length}`))
    check(groups.join() === 'action:1,owner:1,postponed:1', `итог: действие, вопрос вам, перенесённое; выдуманный вывод отброшен (${groups.join(', ')})`)
    check(sp(await t.locator('[data-testid=council-summary]').textContent()) === 'Выводов: 1, перенесено тем: 1, вам решить: 1.', 'строка итога в шапке')
    check(/Круг 1 из 3 · реплик 5 из 15 · потрачено \$0\.\d\d/.test(sp(await t.locator('[data-testid=council-progress]').textContent())), `счётчик: ${sp(await t.locator('[data-testid=council-progress]').textContent())}`)
    const done = JSON.parse(psql(`SELECT json_build_object('cost', cost_usd, 'lock', lock_until, 'fin', finished_at IS NOT NULL, 'usage', (SELECT count(*) FROM public.ai_usage_daily)) FROM public.ai_council_meetings WHERE id = ${todayId};`))
    check(done.cost > 0 && done.lock === null && done.fin && done.usage > 0, `в базе: расход совета ${done.cost}, замок снят, расход в общем журнале ИИ`)
    check(!JSON.stringify((await api(talkPage.token, '/api/admin/council')).json).includes('@'), 'в разговоре нет почт')
    if (SHOTS)
      await t.screenshot({ path: `${SHOTS}/council-talk-1366.png`, fullPage: true })
    const again2 = await api(talkPage.token, '/api/admin/council/start', 'POST')
    check(again2.status === 400 || again2.status === 409, 'закрытый совет не начать заново')

    // 5б) телефон: законченный совет сразу на последнем кадре, Главный — нижним листом один раз
    const sheet = phone.page.locator('[data-slot=drawer-content]')
    await phone.page.goto(`${BASE}/admin/council`, { waitUntil: 'load' })
    const jumped = await waitTable(phone.page, () => true)
    check(jumped?.phase === 'ask', `открыли законченный — прошлое не проигрывается (${jumped?.phase})`)
    await sheet.waitFor({ timeout: 15000 })
    await new Promise(r => setTimeout(r, 1200))
    const up = await sheet.evaluate((e) => {
      const r = e.getBoundingClientRect()
      // Первый svg листа — крестик «Закрыть»; Главный — в блоке без озвучки
      const bot = e.querySelector('[aria-hidden=true] svg').getBoundingClientRect()
      const link = e.querySelector('[data-testid=council-approve]').getBoundingClientRect()
      return { bottom: Math.round(innerHeight - r.bottom), width: r.width, botAbove: bot.bottom <= r.top + 14 && bot.top >= 0, link: link.bottom <= innerHeight && link.height >= 46, items: e.querySelectorAll('[data-testid=council-ask-item]').length }
    })
    check(up.bottom === 0 && up.width <= 390 && up.botAbove && up.link && up.items === 1, `390: лист снизу, Главный стоит на его крае, кнопка в экране (${JSON.stringify(up)})`)
    if (SHOTS)
      await phone.page.screenshot({ path: `${SHOTS}/sheet-390.png` })
    await phone.page.touchscreen.tap(195, 60)
    await sheet.waitFor({ state: 'detached', timeout: 15000 })
    check(await phone.page.locator('[data-testid=council-ask]').count() === 1, 'тап мимо закрывает лист, карточка остаётся под сценой')
    await phone.page.reload({ waitUntil: 'load' })
    await waitTable(phone.page, st => st.phase === 'ask')
    await new Promise(r => setTimeout(r, 1500))
    check(await sheet.count() === 0, 'второй раз лист сам не открывается')

    // 5в) план: ещё два дела — «Изменить», «Одобрить», «Работаем», «Не делать», «Вернуть план»
    const plan3 = async body => fetch(`${BASE}/api/admin/council/plan`, { method: 'POST', headers: { 'Authorization': `Bearer ${talkPage.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ id: todayId, reject: [], approve: true, ...body }) }).then(r => r.status)
    const extra = psql(`INSERT INTO public.ai_council_conclusions (meeting_id, kind, text) VALUES (${todayId}, 'action', 'Проба: ответить на вопрос о батарейках у конструктора'), (${todayId}, 'action', 'Проба: пересмотреть цены на куклы') RETURNING id;`).split('\n').map(Number)
    const firstId = Number(psql(`SELECT id FROM public.ai_council_conclusions WHERE meeting_id = ${todayId} AND kind = 'action' ORDER BY id LIMIT 1;`))
    const ownerId = Number(psql(`SELECT id FROM public.ai_council_conclusions WHERE meeting_id = ${todayId} AND kind = 'owner';`))
    const dbPlan = () => psql(`SELECT (SELECT (approved_at IS NOT NULL) || '|' || coalesce(approved_by = :'a', false) FROM public.ai_council_meetings WHERE id = ${todayId}) || '|' || string_agg(status, ',' ORDER BY id) FROM public.ai_council_conclusions WHERE meeting_id = ${todayId} AND kind = 'action';`, { a: adminId })
    check((await fetch(`${BASE}/api/admin/council/plan`, { method: 'POST' })).status === 401, 'план без входа — 401')
    const bad = [await plan3({ reject: 'все' }), await plan3({ approve: 'да' }), await plan3({ reject: [ownerId] }), await plan3({ reject: [firstId, ...extra] }), await plan3({ id: 999999999 })]
    check(bad.join() === '400,400,400,400,404' && dbPlan() === 'false|false|open,open,open', `негодный план не принят: ${bad.join(', ')}; в базе ничего не изменилось`)
    await t.goto(`${BASE}/admin/council`, { waitUntil: 'load' })
    await waitTable(t, st => st.phase === 'ask')
    const item = t.locator('[data-testid=council-ask-item]')
    await t.locator('[data-testid=council-edit]').click()
    check(await t.locator('[data-testid=council-ask-item] input').count() === 3 && sp(await t.locator('[data-testid=council-edit]').textContent()) === 'Готово', '«Изменить» — у трёх дел галочки')
    for (const i of [0, 1, 2])
      await item.nth(i).locator('input').click()
    check(await t.locator('[data-testid=council-approve]').isDisabled(), 'сняты все — «Одобрить» выключена')
    await item.nth(0).locator('input').click()
    await item.nth(1).locator('input').click()
    if (SHOTS)
      await t.screenshot({ path: `${SHOTS}/plan-edit-1366.png` })
    await t.locator('[data-testid=council-edit]').click()
    check(await item.count() === 2 && dbPlan() === 'false|false|open,open,open', '«Готово» — в карточке два дела, на сервер ещё ничего не ушло')
    await t.locator('[data-testid=council-approve]').click()
    const going = await waitTable(t, st => st.phase === 'work')
    check(/^Работаем · \d\d:\d\d$/.test(going?.pill) && going.line === 'Вы одобрили план. Готово 0 из 2', `одобрено — «${going?.pill}», «${going?.line}»`)
    check(dbPlan() === 'true|true|open,open,rejected', `в базе: кто и когда одобрил, снятое — «не то» (${dbPlan()})`)
    const stations = () => t.locator('[data-testid=council-station]').evaluateAll(els => els.map(e => ({ id: e.dataset.robot, state: e.dataset.state, task: e.querySelector('[data-testid=council-station-task]').textContent.trim() })))
    const at6 = await waitFor(stations, v => v.length === 6)
    check(at6?.length === 6 && at6.every(s => s.task) && at6.find(s => s.id === 'seller')?.task === 'Следит за корзинами', `шестеро за своими столами: ${at6?.map(s => `${s.id} — ${s.task}`).join('; ')}`)
    check(await t.locator('[data-testid=council-sheet] [data-done], [data-testid=council-plan-item][data-status=done]').count() === 0 && sp(await t.locator('[data-testid=council-plan-count]').textContent()) === '0 из 2', 'план рядом и листок на столе — без отметок')
    const said = sp(await t.locator('[data-testid=council-owner-line]').textContent())
    check(/\d\d:\d\d ?Одобрили план: 2 из 3$/.test(said), `последней строкой стенограммы — «${said}»`)
    check(await t.locator('[data-testid=council-to-purchasing]').count() === 1, 'ссылка «Отметить в «Умном закупе»» одна — под планом')
    await new Promise(r => setTimeout(r, 1500))
    const solid = () => t.evaluate(() => [...document.querySelectorAll('[data-testid=council-station] > span, [data-testid=council-sheet], [data-testid=council-seat] > svg')].map(e => getComputedStyle(e).opacity).join())
    const opaque = await solid()
    check(opaque.split(',').length === 13 && opaque.split(',').every(o => o === '1'), `столы, таблички и листок появились целиком (${opaque})`)
    if (SHOTS) {
      await t.evaluate(() => window.scrollTo(0, 76))
      await t.screenshot({ path: `${SHOTS}/plan-work-1366.png` })
    }
    // Настоящие сводки агентов: подписи под столами — из обхода, а не выдуманы
    const real = await open({ width: 1366, height: 900 }, '/admin/council', { teams: true })
    await waitTable(real.page, st => st.phase === 'work')
    await new Promise(r => setTimeout(r, 4000))
    await shotTable(real.page, 'table-work-real-1366')
    await real.ctx.close()
    await phone.page.goto(`${BASE}/admin/council`, { waitUntil: 'load' })
    const workPhone = await waitTable(phone.page, st => st.phase === 'work')
    await new Promise(r => setTimeout(r, 1500))
    const cut = await phone.page.evaluate(() => {
      const s = document.querySelector('[data-testid=council-table]').getBoundingClientRect()
      return [...document.querySelectorAll('[data-testid=council-station] > span')].filter((e) => {
        const r = e.getBoundingClientRect()
        return r.left < s.left - 0.5 || r.right > s.right + 0.5 || r.bottom > s.bottom + 0.5
      }).length
    })
    check(workPhone?.pageWidth <= 390 && cut === 0 && await sheet.count() === 0, `390: таблички столов внутри сцены, листа нет (вылезло ${cut}, ширина ${workPhone?.pageWidth})`)
    if (SHOTS)
      await phone.page.screenshot({ path: `${SHOTS}/plan-work-390.png`, fullPage: true })
    // Сделано одно — работаем; сделано всё — закрыт, за своими столами
    psql(`UPDATE public.ai_council_conclusions SET status = 'done', decided_at = now() WHERE id = ${firstId};`)
    await t.goto(`${BASE}/admin/council`, { waitUntil: 'load' })
    const half = await waitTable(t, st => st.phase === 'work')
    check(half?.line === 'Вы одобрили план. Готово 1 из 2' && await t.locator('[data-testid=council-sheet] [data-done]').count() === 1 && await t.locator('[data-testid=council-plan-item][data-status=done]').count() === 1, `сделано одно — «${half?.line}», отметка в плане и на листке`)
    psql(`UPDATE public.ai_council_conclusions SET status = 'done', decided_at = now() WHERE id = ${extra[0]};`)
    await t.goto(`${BASE}/admin/council`, { waitUntil: 'load' })
    const all = await waitTable(t, st => st.phase === 'closed')
    check(all?.pill.startsWith('Совет закрыт · ') && all.line === 'Готово 2 из 2' && Object.values(all.moods).every(m => m === 'happy') && await t.locator('[data-testid=council-station]').count() === 6, `сделано всё — «${all?.pill}», «${all?.line}», рады за своими столами`)
    if (SHOTS) {
      await new Promise(r => setTimeout(r, 1500))
      await t.evaluate(() => window.scrollTo(0, 76))
      await t.screenshot({ path: `${SHOTS}/plan-closed-1366.png` })
    }
    // «Не делать» и «Вернуть план»
    psql(`UPDATE public.ai_council_meetings SET approved_at = NULL, approved_by = NULL WHERE id = ${todayId}; UPDATE public.ai_council_conclusions SET status = 'open', decided_at = NULL WHERE meeting_id = ${todayId} AND kind = 'action';`)
    await t.goto(`${BASE}/admin/council`, { waitUntil: 'load' })
    await t.locator('[data-testid=council-refuse]').click()
    const no = await waitTable(t, st => st.phase === 'closed')
    check(no?.line === 'Сегодня ничего не меняем' && Object.values(no.moods).every(m => m === 'calm') && await t.locator('[data-testid=council-station]').count() === 0 && dbPlan() === 'false|false|rejected,rejected,rejected', `«Не делать» — «${no?.line}», спокойно за круглым столом (${dbPlan()})`)
    check(sp(await t.locator('[data-testid=council-owner-line]').textContent()).endsWith('Сегодня ничего не делаем') && await t.locator('[data-testid=council-plan][data-empty]').count() === 1, 'в стенограмме — «Сегодня ничего не делаем», карточка — с «Вернуть план»')
    if (SHOTS) {
      await new Promise(r => setTimeout(r, 1500))
      await t.evaluate(() => window.scrollTo(0, 76))
      await t.screenshot({ path: `${SHOTS}/plan-refused-1366.png` })
    }
    await t.locator('[data-testid=council-plan-back]').click()
    const again3 = await waitTable(t, st => st.phase === 'ask')
    check(again3?.phase === 'ask' && await item.count() === 3 && dbPlan() === 'false|false|open,open,open', `«Вернуть план» — снова спрашивает, дел три (${dbPlan()})`)
    // До миграции плана (превью собирается раньше APPLY) — прежняя кнопка
    psql(`ALTER TABLE public.ai_council_meetings RENAME COLUMN approved_at TO approved_at_probe_off; NOTIFY pgrst, 'reload schema';`)
    planOff = true
    await new Promise(r => setTimeout(r, 1500))
    await t.goto(`${BASE}/admin/council`, { waitUntil: 'load' })
    await waitTable(t, st => st.phase === 'ask')
    check(await t.locator('[data-testid=council-approve]').count() === 0 && await t.locator('[data-testid=council-ask] [data-testid=council-to-purchasing]').count() === 1, 'без миграции плана — прежняя «Отметить в «Умном закупе»»')
    planBack()
    await new Promise(r => setTimeout(r, 1500))
    psql(`DELETE FROM public.ai_council_conclusions WHERE id IN (${extra.join()});`)
    await t.goto(`${BASE}/admin/council`, { waitUntil: 'load' })
    await t.locator('[data-testid=council-approve]').click()
    await waitTable(t, st => st.phase === 'work')

    // 6) «Умный закуп» → «Что сделать сейчас»: действие и вопрос владельцу, перенесённое — нет
    await t.locator('[data-testid=council-to-purchasing]').click()
    await t.locator('[data-testid=council-todo]').waitFor({ timeout: 60000 })
    const todo = await t.locator('[data-testid=council-todo-item]').evaluateAll(els => els.map(e => e.dataset.kind))
    check(todo.sort().join() === 'action,owner', `в «Что сделать сейчас» — действие и вопрос вам (${todo.join(', ')})`)
    check(sp(await t.locator('[data-testid=council-todo-refs]').first().textContent()).includes('Продавец: Брошенных корзин'), 'у действия — на каких фактах стоит')
    if (SHOTS)
      await t.locator('[data-testid=steps-card]').screenshot({ path: `${SHOTS}/council-todo-1366.png` })
    await t.locator('[data-testid=council-todo-item][data-kind=action] [data-testid=council-todo-reject]').click()
    await t.locator('[data-testid=council-todo-item][data-kind=action]').waitFor({ state: 'detached', timeout: 15000 })
    await t.locator('[data-testid=council-todo-item][data-kind=owner] [data-testid=council-todo-done]').click()
    await t.locator('[data-testid=council-todo]').waitFor({ state: 'detached', timeout: 15000 })
    const decided = psql(`SELECT string_agg(kind || ':' || status || ':' || (decided_by = :'a')::text, ',' ORDER BY kind) FROM public.ai_council_conclusions WHERE status <> 'open';`, { a: adminId })
    check(decided === 'action:rejected:true,owner:done:true', `ответы владельца в базе: ${decided}`)
    check((await api(talkPage.token, '/api/admin/council/conclusions/999999999', 'POST')).status === 400, 'ответ без «Сделано»/«Не то» — 400')
    await t.goto(`${BASE}/admin/council`, { waitUntil: 'load' })
    const shut = await waitTable(t, st => st.phase === 'closed')
    check(shut?.phase === 'closed' && Object.values(shut.moods).every(m => m === 'calm') && shut.pill.startsWith('Совет закрыт · ') && shut.line === 'Сегодня ничего не меняем', `всё решено — «${shut?.pill}», «${shut?.line}», от единственного дела отказались — за столом спокойно`)
    await shotTable(t, 'table-closed-1366')
    await talkPage.ctx.close()

    // 7) бюджет совета на месяц кончился — не начать
    psql(`UPDATE public.ai_council_meetings SET cost_usd = 10 WHERE id = ${todayId};`)
    const third = await api(phone.token, '/api/admin/council/gather', 'POST')
    const startBroke = await fetch(`${BASE}/api/admin/council/start`, { method: 'POST', headers: { 'Authorization': `Bearer ${phone.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ id: third.json?.id }) }).then(async r => ({ status: r.status, json: await r.json().catch(() => null) }))
    check(third.json?.created === true && startBroke.status === 409 && /Бюджет совета/.test(startBroke.json?.message ?? ''), `бюджет $10 кончился — «${startBroke.json?.message}»`)

    // 8) следующий совет помнит: отклонённое не повторять, перенесённое — второй раз владельцу
    psql(`UPDATE public.ai_council_meetings SET cost_usd = 0.05 WHERE id = ${todayId};`)
    const callsBefore = ai.calls.length
    const held = holdNext('open')
    const startOk = fetch(`${BASE}/api/admin/council/start`, { method: 'POST', headers: { 'Authorization': `Bearer ${phone.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ id: third.json.id }) }).then(r => r.status)
    check(await startOk === 200, 'второй совет начат')
    const stepping = fetch(`${BASE}/api/admin/council/step`, { method: 'POST', headers: { 'Authorization': `Bearer ${phone.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ id: third.json.id }) }).then(r => r.status)
    for (let i = 0; i < 100 && !held.seen; i++)
      await new Promise(r => setTimeout(r, 100))
    held.release()
    check(await stepping === 200, 'реплика без страницы — тем же шагом')
    const memo = ai.calls.slice(callsBefore).find(c => c.who === 'open')?.user ?? ''
    check(memo.includes('не повторять:\n- Проба: напомнить покупателям о брошенных корзинах') && memo.includes('Владелец сделал:\n- Проба: пополнить DataForSEO') && memo.includes('второй раз — владельцу):\n- Проба: сезон'), 'Главный видит ответы владельца и перенесённое')
    const paused = psql(`SELECT status || ':' || turns FROM public.ai_council_meetings WHERE id = ${third.json.id};`)
    await new Promise(r => setTimeout(r, 2000))
    check(psql(`SELECT status || ':' || turns FROM public.ai_council_meetings WHERE id = ${third.json.id};`) === paused && paused === 'running:1', `страницы нет — реплик никто не просит, совет стоит (${paused})`)
    // Вчерашний недоговорённый — «перенесён», новый собирается
    psql(`UPDATE public.ai_council_meetings SET gathered_at = now() - interval '1 day' WHERE id = ${third.json.id};`)
    const fourth = await api(phone.token, '/api/admin/council/gather', 'POST')
    const stale = psql(`SELECT status FROM public.ai_council_meetings WHERE id = ${third.json.id};`)
    check(fourth.json?.created === true && stale === 'postponed', `вчерашний недоговорённый — «перенесён», собран новый (${stale})`)
    await phone.page.goto(`${BASE}/admin/council?id=${third.json.id}`)
    const sad = await waitTable(phone.page, st => st.phase === 'postponed')
    check(sad?.phase === 'postponed' && Object.values(sad.moods).every(m => m === 'think') && sad.pill.startsWith('Совет перенесён · '), `совет перенесён — за столом задумались (${sad?.pill}, «${sad?.line}»)`)
    await shotTable(phone.page, 'table-postponed-390')
    await phone.ctx.close()

    // 8б) шаг 4: пока совет идёт — места участников пустые, табличка «На совете»
    const live = `UPDATE public.ai_council_meetings SET status = 'running', started_at = now(), last_turn_at = now() WHERE id = ${fourth.json.id};`
    psql(live)
    // «Прокачать ИИ» — «Библиотека»: в зале двое, у пустых мест — таблички, наверху — ссылка на совет
    for (const vp of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
      const ak = await open(vp, '/admin/ai-knowledge', { teams: true })
      const during = await waitFor(() => libraryState(ak.page), st => st.mode === 'council', 30000)
      check(during?.pill === 'Идёт совет' && during.line === 'Главный, Счётчик спроса и Проверяющий на совете' && during.here.join() === 'cleaner,writer', `«Прокачать ИИ» ${vp.width}: ушли Главный, Счётчик, Проверяющий; Чистильщик и Писатель на месте (${JSON.stringify(during && { pill: during.pill, here: during.here })})`)
      check(during?.signs.length === 3 && during.signs.every(t => /^на совете$/i.test(t)) && during.link === 'Смотреть совет →', `${vp.width}: у трёх пустых мест — «на совете», наверху — ссылка на совет (${during?.signs.join(' | ')}; «${during?.link}»)`)
      check(during?.walkers === 0, `${vp.width}: гуляющих роботов на странице нет`)
      const fits = await ak.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && [...document.querySelectorAll('[data-testid=library] .lb-away')].every(e => e.getBoundingClientRect().left >= 0 && e.getBoundingClientRect().right <= window.innerWidth + 0.5))
      check(fits, `${vp.width}: таблички в экране, вбок не прокручивается`)
      if (SHOTS)
        await ak.page.locator('[data-testid=library]').screenshot({ path: `${SHOTS}/away-ai-knowledge-${vp.width}.png` })
      // Совет брошен дольше 5 минут — роботы возвращаются (пульс «Прокачать ИИ» — раз в 5 с)
      psql(`UPDATE public.ai_council_meetings SET started_at = now() - interval '10 minutes', last_turn_at = now() - interval '6 minutes' WHERE id = ${fourth.json.id};`)
      const back = await waitFor(() => libraryState(ak.page), st => st.mode !== 'council' && st.here.length === 5, 30000)
      check(back?.here.length === 5 && !back.signs.length && !back.link, `${vp.width}: совет брошен — пятеро снова в библиотеке (${JSON.stringify(back && { mode: back.mode, here: back.here })})`)
      await ak.ctx.close()
      psql(live)
    }
    // Гуляющие по админке участники — в пункте «Совет», а брошен совет — выходят
    const sales = await open({ width: 1366, height: 900 }, '/admin/products', { teams: true })
    const sat = await waitFor(() => awayState(sales.page), st => ['main', 'counter', 'checker'].every(id => st.walkers[id] === 'council:inside'), 70000)
    /** Пульс здесь — раз в минуту, а вернулись на вкладку браузера — сразу */
    const lookBack = pg => pg.evaluate(async () => {
      for (const v of ['hidden', 'visible']) {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v })
        document.dispatchEvent(new Event('visibilitychange'))
        await new Promise(r => setTimeout(r, 100))
      }
    })
    check(['main', 'counter', 'checker'].every(id => sat?.walkers[id] === 'council:inside'), `гуляющие участники — в пункте «Совет» (${JSON.stringify(sat?.walkers)})`)
    psql(`UPDATE public.ai_council_meetings SET started_at = now() - interval '10 minutes', last_turn_at = now() - interval '6 minutes' WHERE id = ${fourth.json.id};`)
    await lookBack(sales.page)
    // Вышел — виден; постоять у пункта «Совет» перед прогулкой он может
    const out = await waitFor(() => awayState(sales.page), st => !Object.values(st.walkers).includes('council:inside'), 70000)
    check(out && Object.keys(out.walkers).length === 5 && !Object.values(out.walkers).includes('council:inside'), `совет брошен — гуляющие вышли из «Совета» (${JSON.stringify(out?.walkers)})`)
    await sales.ctx.close()
    // «Умный закуп»: команда закупа — Главный и трое, все на совете
    psql(live)
    for (const vp of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
      const pu = await open(vp, '/admin/purchasing', { teams: true })
      const buy = await waitFor(() => awayState(pu.page, '[data-testid=buy-team]'), st => st.away.length === 4, 30000)
      check(buy?.away.join() === 'reader,assessor,describer,main' && buy.signs.length === 4, `«Умный закуп» ${vp.width}: на совете Главный, Читатель, Оценщик, Описатель (${JSON.stringify(buy && { away: buy.away, signs: buy.signs.length })})`)
      const fits = await pu.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && [...document.querySelectorAll('[data-testid=ak-team-away]')].every(e => e.getBoundingClientRect().right <= window.innerWidth + 0.5))
      check(fits, `${vp.width}: табличка в экране, вбок не прокручивается`)
      const gone = await waitFor(() => awayState(pu.page), st => st.walkers.main === 'council:inside', 30000)
      check(gone?.walkers.main === 'council:inside', `${vp.width}: гуляющий Главный ушёл ${vp.width < 768 ? 'в «Меню»' : 'в пункт «Совет»'} (${gone?.walkers.main})`)
      if (SHOTS) {
        if (vp.width < 500)
          await pu.page.setViewportSize({ width: vp.width, height: 1800 })
        await pu.page.locator('[data-testid=buy-team]').screenshot({ path: `${SHOTS}/away-purchasing-${vp.width}.png` })
      }
      await pu.ctx.close()
    }
    psql(`UPDATE public.ai_council_meetings SET status = 'gathered', started_at = NULL, last_turn_at = NULL WHERE id = ${fourth.json.id};`)

    // 8в) «Уменьшить движение»: все сразу за столом, ничего не едет
    const calm = await open({ width: 1366, height: 900 }, '/admin/council', { calm: true })
    const at = await waitTable(calm.page, () => true)
    const moves = await calm.page.evaluate(() => document.querySelector('[data-testid=council-table]').getAnimations({ subtree: true }).length)
    check(at?.phase === 'gather' && !at.late.length && moves === 0, `«Уменьшить движение»: сидят сразу, анимаций ${moves}`)
    await calm.ctx.close()

    // 9) миграции нет (превью dev до APPLY): строка про миграцию, сбор — 409
    psql(`ALTER TABLE public.ai_council_meetings RENAME TO ai_council_meetings_probe_off; NOTIFY pgrst, 'reload schema';`)
    renamed = true
    await new Promise(r => setTimeout(r, 1500))
    const off = await open({ width: 1366, height: 900 })
    await off.page.locator('[data-testid=council-not-installed]').waitFor({ timeout: 30000 })
    check(await off.page.locator('[data-testid=council-gather]').count() === 0, 'без миграции: строка про миграцию, кнопки нет')
    const gOff = await api(off.token, '/api/admin/council/gather', 'POST')
    check(gOff.status === 409 && /20261218120000/.test(gOff.json?.message ?? ''), `без миграции сбор — 409: «${gOff.json?.message}»`)
    await off.ctx.close()
    tablesBack()

    // 10) шаг 5: расписание
    const eth0 = process.platform === 'darwin' ? 'host.docker.internal' : execFileSync('sh', ['-c', 'ip -4 addr show eth0 | grep -oP \'inet \\K[\\d.]+\''], { encoding: 'utf8' }).trim()
    settingsSaved = Object.fromEntries(psql(`SELECT key || '|' || value FROM public.app_settings WHERE key IN ('functions_url', 'council_site_url');`).split('\n').filter(Boolean).map(l => l.split('|')))
    psql(`DELETE FROM public.app_settings WHERE key = 'council_site_url';`)
    await new Promise(r => tgStub.listen(8795, '0.0.0.0', r))
    if (psql(`SELECT count(*) FROM public.staff WHERE role = 'owner' AND status = 'approved' AND telegram_user_id IS NOT NULL;`) === '0')
      tempOwner = psql(`INSERT INTO public.staff (telegram_user_id, full_name, role, status, approved_at) VALUES (:'tg', 'Страж «Совет»', 'owner', 'approved', now()) RETURNING id;`, { tg: String(9_000_000_000 + (STAMP % 1_000_000)) })
    const sch = await open({ width: 1366, height: 900 })
    await sch.page.locator('[data-testid=council-schedule-state]').waitFor({ timeout: 30000 })
    check(sp(await sch.page.locator('[data-testid=council-schedule-state]').textContent()).startsWith('Выключено') && await sch.page.locator('[data-testid=council-site-save]').isDisabled(), 'расписание: адреса нет — «Выключено», сохранять нечего')
    const badSite = await fetch(`${BASE}/api/admin/council/site`, { method: 'POST', headers: { 'Authorization': `Bearer ${sch.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'http://dev.uhti.kz' }) }).then(async r => ({ status: r.status, json: await r.json().catch(() => null) }))
    check(badSite.status === 400 && badSite.json?.message === 'Нужен адрес с https://', `адрес без https — 400 «${badSite.json?.message}»`)
    await sch.page.locator('[data-testid=council-site-input]').fill('https://Dev.Uhti.kz/admin/council')
    await sch.page.locator('[data-testid=council-site-save]').click()
    await sch.page.locator('[data-testid=council-schedule-state][data-on]').waitFor({ timeout: 15000 })
    const savedSite = psql(`SELECT value FROM public.app_settings WHERE key = 'council_site_url';`)
    check(savedSite === 'https://dev.uhti.kz' && await sch.page.locator('[data-testid=council-site-input]').inputValue() === 'https://dev.uhti.kz', `«Сохранить» — адрес без пути: ${savedSite}`)
    check(/10:00.*Telegram.*20:00/.test(sp(await sch.page.locator('[data-testid=council-schedule-state]').textContent())), 'расписание включено: «10:00 … Telegram … до 20:00»')
    if (SHOTS)
      await sch.page.locator('[data-testid=council-schedule]').screenshot({ path: `${SHOTS}/council-schedule-1366.png` })
    // Вызов расписания без секрета или с чужим — 403, совет не собирается
    const countBefore = psql(`SELECT count(*) FROM public.ai_council_meetings;`)
    const noSecret = await fetch(`${BASE}/api/cron/council-gather`, { method: 'POST' }).then(r => r.status)
    const wrongSecret = await fetch(`${BASE}/api/cron/council-gather`, { method: 'POST', headers: { 'x-internal-secret': 'x'.repeat(64) } }).then(r => r.status)
    check(noSecret === 403 && wrongSecret === 403 && psql(`SELECT count(*) FROM public.ai_council_meetings;`) === countBefore, `без секрета и с чужим — 403, совета нет (${noSecret}, ${wrongSecret})`)
    // 10:00: база зовёт сайт стенда, сайт собирает, база пишет владельцу в заглушку
    psql(`UPDATE public.ai_council_meetings SET status = 'cancelled' WHERE status IN ('gathered', 'running', 'paused');`)
    psql(`DELETE FROM public.app_settings WHERE key IN ('functions_url', 'council_site_url'); INSERT INTO public.app_settings (key, value) VALUES ('functions_url', :'f'), ('council_site_url', :'s');`, { f: `http://${eth0}:8795`, s: `http://${eth0}:${new URL(BASE).port}` })
    psql(`SELECT public.council_tick();`)
    // Совет и доклады пишутся двумя запросами: ждать строку мало, ждём все семь докладов
    const auto = await waitFor(async () => psql(`SELECT coalesce((SELECT id || '|' || (gathered_by IS NULL) || '|' || (SELECT count(*) FROM public.ai_council_messages m WHERE m.meeting_id = c.id) FROM public.ai_council_meetings c WHERE status = 'gathered'), '')`), v => v.endsWith('|7'), 40000)
    const [autoId, autoNoAdmin, autoMsgs] = (auto ?? '').split('|')
    check(!!autoId && autoNoAdmin === 'true' && autoMsgs === '7', `10:00 — совет собран расписанием: без администратора, 7 докладов (${auto})`)
    const told = await waitFor(async () => tgCalls.find(c => c.path === '/send-user-telegram') ?? null, v => !!v, 20000)
    const realSecret = psql(`SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'internal_functions_secret';`)
    check(told?.body.title === 'Совет агентов собран' && /до 20:00/.test(told.body.body) && told.secret === realSecret && typeof told.body.chat_id === 'number', `владельцу — «Совет агентов собран … до 20:00», с секретом (${told?.body.title})`)
    check(Array.isArray(told?.body.buttons) && told.body.buttons.length === 0, 'адрес сайта без https — без кнопки (Telegram открывает только https)')
    // Кнопка — на совет по https
    tgCalls.length = 0
    psql(`UPDATE public.app_settings SET value = 'https://dev.uhti.kz' WHERE key = 'council_site_url'; UPDATE public.ai_council_meetings SET status = 'cancelled' WHERE status = 'gathered';`)
    const manualId = psql(`INSERT INTO public.ai_council_meetings (status, period_from, period_to) VALUES ('gathered', now() - interval '1 day', now()) RETURNING id;`).split('\n')[0]
    const told2 = await waitFor(async () => tgCalls[0] ?? null, v => !!v, 20000)
    check(told2?.body.buttons?.[0]?.text === 'Открыть совет' && told2.body.buttons[0].url === `https://dev.uhti.kz/admin/council?id=${manualId}`, `кнопка «Открыть совет» → ${told2?.body.buttons?.[0]?.url}`)
    // Собранный администратором — без сообщения: он и так на странице
    tgCalls.length = 0
    psql(`UPDATE public.ai_council_meetings SET status = 'cancelled' WHERE status = 'gathered';`)
    const byHand = await api(sch.token, '/api/admin/council/gather', 'POST')
    await new Promise(r => setTimeout(r, 3000))
    check(byHand.json?.created === true && tgCalls.length === 0, `собран кнопкой — в Telegram не пишем (${tgCalls.length})`)
    // 20:00: не начатый — «не состоялся»; брошенный — «перенесён»; идущий — не трогаем (открытый совет один — по очереди)
    const row = id => psql(`SELECT status || '|' || coalesce(summary, '') FROM public.ai_council_meetings WHERE id = ${id};`).split('|')
    const closed1 = psql(`SELECT public.council_close_day();`)
    const [st1, sum1] = row(byHand.json.id)
    check(st1 === 'cancelled' && /до 20:00/.test(sum1) && closed1 === '1', `20:00 — не начатый «не состоялся»: «${sum1}»`)
    psql(`UPDATE public.ai_council_meetings SET status = 'running', started_at = now() - interval '30 minutes', last_turn_at = now() - interval '10 minutes', summary = NULL WHERE id = ${manualId};`)
    psql(`SELECT public.council_close_day();`)
    const [st2, sum2] = row(manualId)
    check(st2 === 'postponed' && /до 20:00/.test(sum2), `20:00 — брошенный «перенесён»: «${sum2}»`)
    psql(`UPDATE public.ai_council_meetings SET status = 'running', started_at = now() - interval '30 minutes', last_turn_at = now() - interval '1 minute', summary = NULL, finished_at = NULL WHERE id = ${byHand.json.id};`)
    const closed3 = psql(`SELECT public.council_close_day();`)
    check(row(byHand.json.id)[0] === 'running' && closed3 === '0', `20:00 — идущий прямо сейчас не трогаем (закрыто ${closed3})`)
    await sch.ctx.close()
    settingsBack()

    check(!errors.length, `ошибок в консоли нет${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`)
  }
  finally {
    await browser.close()
  }
}

try {
  await main()
}
catch (e) {
  console.error(e)
  if (process.env.DEBUG) {
    console.error('calls:', ai.calls.map(c => c.who).join(','))
    console.error(psql(`SELECT id, status, round, turns, queue, lock_until, cost_usd FROM public.ai_council_meetings ORDER BY id;`))
  }
  fails.push(String(e?.message ?? e))
}
finally {
  tablesBack()
  planBack()
  settingsBack()
  tgStub.close()
  if (tempOwner)
    psql(`DELETE FROM public.staff WHERE id = :'i';`, { i: tempOwner })
  if (started) {
    psql(`DELETE FROM public.ai_council_meetings; DELETE FROM public.ai_usage_daily; DELETE FROM vault.secrets WHERE name = 'ai_key_anthropic';`)
    if (ids.log.length)
      psql(`DELETE FROM public.ai_agent_log WHERE id IN (${ids.log.join(',')});`)
    if (ids.wish)
      psql(`DELETE FROM public.guest_wishlist WHERE guest_id = :'g';`, { g: ids.wish })
    if (ids.cart)
      psql(`DELETE FROM public.guest_carts WHERE id = :'c';`, { c: ids.cart })
    if (ids.question)
      psql(`DELETE FROM public.product_questions WHERE id = :'q';`, { q: ids.question })
  }
  if (adminId)
    await fetch(`${SUPA}/auth/v1/admin/users/${adminId}`, { method: 'DELETE', headers: serviceHeaders })
}
aiStub.close()
console.log(fails.length ? `\nПРОВАЛОВ: ${fails.length}` : '\nВсё зелёное')
process.exit(fails.length ? 1 : 0)
