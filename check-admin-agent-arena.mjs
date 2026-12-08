/**
 * Страж «ИИ-агенты» (8.12.2026): мультфильм-арена на /admin/agents.
 * Постановка владельца: Босс-Оркестратор «раздаёт пинки» Копирайтеру и будит
 * Закупщика, над головами облака мыслей; «Полный цикл за день» — 10 секунд.
 *
 * Проверяется запуском, кадр за кадром (requestAnimationFrame в странице):
 * пинок — нога Босса бьёт, Копирайтер улетает вправо и возвращается, облако
 * «Ай! Понял, пишу SEO для CADA!»; подъём — ноты, подскок, радар крутится,
 * «Парсю Telegram MokaToys…»; день — 10 с, часы 09:00 → 18:00. Сцены не
 * ходят в сеть. Вёрстка на 1366, 800 и 390: облака в пределах сцены и не
 * наезжают друг на друга. «Уменьшить движение» — роботы стоят, тексты
 * сменяются. Уход со страницы и возврат (keepalive) — арена живая.
 *
 *   SHOTS=<папка> node check-admin-agent-arena.mjs --base=http://localhost:3142
 */
import { execFileSync } from 'node:child_process'
import process from 'node:process'
import { chromium } from 'playwright'

const BASE = process.argv.find(a => a.startsWith('--base='))?.slice(7) || 'http://localhost:3142'
const SUPA = 'http://127.0.0.1:54321'
const DB_CONTAINER = 'supabase_db_gvsdevsvzgcivpphcuai'
// Стандартные демо-ключи локального Supabase — публичные
const SERVICE = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU'
const PASSWORD = 'ProbaPassword123!'
const SHOTS = process.env.SHOTS

if (!/localhost|127\.0\.0\.1/.test(BASE))
  throw new Error('Только локальный стенд: страж заводит пользователя')

const LINE = {
  copyLazy: 'Вдохновения нет… может, кофе? ☕',
  kicked: 'Ай! Понял, пишу SEO для CADA!',
  kickedAgain: 'Ай! За что?! Я же пишу! 😤',
  parsing: 'Парсю Telegram MokaToys…',
  asleep: 'Zzz…',
  morning: 'Доброе утро! План: тексты и закупка 📋',
  closed: 'День закрыт ✅ Всем спасибо!',
}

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

/**
 * Нажать кнопку и снимать кадры, пока сцена не кончится (кнопки снова
 * доступны) или не выйдет время. Нажатие — из страницы: замер начинается
 * в тот же кадр
 */
function runScene(page, testid, maxMs) {
  return page.evaluate(async ({ testid, maxMs }) => {
    const q = s => document.querySelector(s)
    const stage = q('[data-testid=arena]')
    const matrix = (el) => {
      const t = el ? getComputedStyle(el).transform : 'none'
      return new DOMMatrixReadOnly(t === 'none' ? undefined : t)
    }
    const svgMatrix = (el) => {
      const t = el?.transform.baseVal.consolidate()
      return t ? t.matrix : new DOMMatrixReadOnly()
    }
    const deg = m => Math.atan2(m.b, m.a) * 180 / Math.PI
    const opacity = el => el ? Number(getComputedStyle(el).opacity) : 0
    const think = id => q(`[data-testid=arena-cloud][data-agent=${id}] [data-testid=arena-think]`)?.textContent.trim().replace(/\s+/g, ' ')
    const disabled = () => [...document.querySelectorAll('[data-testid^=agents-]')].filter(b => b.tagName === 'BUTTON').every(b => b.disabled)
    const out = []
    const t0 = performance.now()
    q(`[data-testid=${testid}]`).click()
    let started = false
    while (performance.now() - t0 < maxMs) {
      await new Promise(r => requestAnimationFrame(r))
      const s = stage.getBoundingClientRect()
      const copyCloud = q('[data-testid=arena-cloud][data-agent=copy] [data-testid=arena-think]').getBoundingClientRect()
      const parserCloud = q('[data-testid=arena-cloud][data-agent=parser] [data-testid=arena-think]').getBoundingClientRect()
      const cross = Math.max(0, Math.min(copyCloud.right, parserCloud.right) - Math.max(copyCloud.left, parserCloud.left)) * Math.max(0, Math.min(copyCloud.bottom, parserCloud.bottom) - Math.max(copyCloud.top, parserCloud.top))
      const copy = matrix(q('[data-fly=copy]'))
      const parser = matrix(q('[data-fly=parser]'))
      const dish = svgMatrix(q('.parser-dish'))
      const frame = {
        t: performance.now() - t0,
        busy: disabled(),
        status: q('[data-testid=agents-status]')?.textContent.trim(),
        copyX: copy.e,
        copyY: copy.f,
        copyRot: deg(matrix(q('[data-testid=arena-robot][data-agent=copy]'))),
        parserY: parser.f,
        legRot: deg(svgMatrix(q('.boss-leg-r'))),
        bam: opacity(q('.arena-bam')),
        note: Math.max(...[...document.querySelectorAll('.arena-note')].map(opacity)),
        packet: opacity(q('.arena-packet')),
        sheet: opacity(q('.arena-sheet')),
        dishA: dish.a,
        glow: opacity(q('.boss-glow')),
        boss: think('boss'),
        copy: think('copy'),
        parser: think('parser'),
        clock: [...q('[data-testid=arena-clock]').children].map(c => c.textContent.trim()).join(' '),
        copyCloudRight: copyCloud.right - s.right,
        cloudHit: cross,
        bandHit: [q('[data-testid=arena-play]'), q('[data-testid=arena-clock]')].map(el => el.getBoundingClientRect()).some(b => b.left < copyCloud.right && b.right > copyCloud.left && b.top < copyCloud.bottom && b.bottom > copyCloud.top),
        gridX: matrix(q('[data-grid]')).e,
      }
      out.push(frame)
      if (frame.busy)
        started = true
      else if (started)
        break
    }
    return out
  }, { testid, maxMs })
}

/** Кадры без нажатия — петли и парение */
function watch(page, ms) {
  return page.evaluate(async (ms) => {
    const q = s => document.querySelector(s)
    const svgMatrix = (el) => {
      const t = el?.transform.baseVal.consolidate()
      return t ? t.matrix : new DOMMatrixReadOnly()
    }
    const out = []
    const t0 = performance.now()
    while (performance.now() - t0 < ms) {
      await new Promise(r => requestAnimationFrame(r))
      const float = getComputedStyle(q('[data-float=boss]')).transform
      out.push({
        float,
        dishA: svgMatrix(q('.parser-dish')).a,
        quill: svgMatrix(q('.copy-quill')).b,
        line: [...document.querySelectorAll('.copy-line')].map(l => getComputedStyle(l).strokeDashoffset).join(','),
        z: Math.max(...[...document.querySelectorAll('.parser-z')].map(el => Number(getComputedStyle(el).opacity))),
      })
    }
    return out
  }, ms)
}

/** Вёрстка: облака в сцене, никто ни на кого не наезжает, нет горизонтальной прокрутки */
function layout(page) {
  return page.evaluate(() => {
    const q = s => document.querySelector(s)
    const r = el => el.getBoundingClientRect()
    const stage = r(q('[data-testid=arena]'))
    const ids = ['boss', 'copy', 'parser']
    const cloud = id => r(q(`[data-testid=arena-cloud][data-agent=${id}] .arena-cloud-body`))
    const robot = id => r(q(`[data-testid=arena-robot][data-agent=${id}]`))
    const plate = id => r(q(`[data-testid=arena-agent][data-agent=${id}] [data-testid=arena-name]`))
    const cross = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
    const inside = (a, b) => a.left >= b.left - 0.5 && a.right <= b.right + 0.5 && a.top >= b.top - 0.5 && a.bottom <= b.bottom + 0.5
    const hits = []
    const band = [q('[data-testid=arena-play]'), q('[data-testid=arena-clock]')].map(r)
    for (const a of ids) {
      if (band.some(x => cross(cloud(a), x) > 0))
        hits.push(`облако ${a} × кнопка дня или часы`)
      for (const b of ids) {
        if (a === b)
          continue
        if (a < b && cross(cloud(a), cloud(b)) > 0)
          hits.push(`облако ${a} × облако ${b}`)
        if (cross(cloud(a), robot(b)) > 0)
          hits.push(`облако ${a} × робот ${b}`)
        if (cross(cloud(a), plate(b)) > 0)
          hits.push(`облако ${a} × подпись ${b}`)
        if (a < b && cross(robot(a), robot(b)) > 0)
          hits.push(`робот ${a} × робот ${b}`)
      }
    }
    const texts = [...document.querySelectorAll('[data-testid=arena-think]')]
    const clipped = texts.filter(p => p.scrollWidth > p.clientWidth + 1 || p.scrollHeight > p.clientHeight + 1).map(p => p.textContent.trim())
    return {
      scroll: document.documentElement.scrollWidth - window.innerWidth,
      stageW: Math.round(stage.width),
      stageH: Math.round(stage.height),
      stageInView: stage.left >= 0 && stage.right <= window.innerWidth,
      outside: ids.filter(id => !inside(cloud(id), stage) || !inside(robot(id), stage)),
      hits,
      clipped,
      bandOverlap: cross(band[0], band[1]) > 0,
      playInside: inside(band[0], stage),
      clouds: Object.fromEntries(ids.map(id => [id, [Math.round(cloud(id).width), Math.round(cloud(id).height)]])),
    }
  })
}

/**
 * Снимок сцены. Сперва поднять её к верху экрана: на телефоне низ иначе
 * закрывает нижнее меню админки
 */
async function shot(page, name) {
  if (!SHOTS)
    return
  await page.evaluate(() => {
    const el = document.querySelector('[data-testid=arena]')
    window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 64)
  })
  await page.locator('[data-testid=arena]').screenshot({ path: `${SHOTS}/${name}.png` })
}

/** Запросы данных; шрифты и картинки — статика, их браузер догружает сам */
const DATA = new Set(['fetch', 'xhr', 'document', 'websocket', 'eventsource'])
const seen = (frames, key, text) => frames.some(f => f[key] === text)
const last = frames => frames.at(-1) ?? {}
function span(frames) {
  const busy = frames.filter(f => f.busy)
  return busy.length ? busy.at(-1).t - busy[0].t : 0
}

async function main() {
  const stamp = Date.now()
  const email = `arena-admin-${stamp}@probe.local`
  const adminId = await createUser(email)
  const errors = []
  const failed = []
  const net = []
  try {
    makeAdmin(adminId)
    const browser = await chromium.launch()
    try {
      const watchPage = (page) => {
        page.on('pageerror', e => page.url().startsWith(BASE) && errors.push(e.message))
        page.on('console', m => m.type() === 'error' && page.url().startsWith(BASE) && !m.text().startsWith('Failed to load resource') && !m.text().includes('[nuxt-gtag]') && errors.push(`${new URL(page.url()).pathname}: ${m.text()}`))
        page.on('response', r => r.status() >= 400 && failed.push(`${r.status()} ${r.url().replace(/\?.*$/, '')}`))
        page.on('request', r => net.push({ at: Date.now(), url: r.url().replace(/\?.*$/, ''), type: r.resourceType() }))
      }
      const ctx = await browser.newContext({ viewport: { width: 1366, height: 1000 }, deviceScaleFactor: 1 })
      await ctx.addInitScript(() => localStorage.setItem('tg_modal_dismissed_at', String(Date.now())))
      ctx.on('page', watchPage)
      const page = await ctx.newPage()
      await page.goto(`${BASE}/about`, { waitUntil: 'load', timeout: 120000 })
      await page.waitForFunction(() => document.querySelector('#__nuxt')?.__vue_app__, null, { timeout: 30000 })
      const loginError = await page.evaluate(async ({ email, password }) => {
        const nuxt = document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$nuxt
        const { error } = await nuxt.$supabase.client.auth.signInWithPassword({ email, password })
        return error?.message ?? null
      }, { email, password: PASSWORD })
      if (loginError)
        throw new Error(`вход: ${loginError}`)

      // ---------- 1. Страница и пункт меню ----------
      const res = await page.goto(`${BASE}/admin/agents`, { waitUntil: 'load', timeout: 60000 })
      check(res?.status() === 200, `/admin/agents отвечает 200 (${res?.status()})`)
      await page.waitForFunction(() => !document.querySelector('[data-testid=agents-kick]')?.disabled, null, { timeout: 20000 })
      check((await page.locator('h1').allTextContents()).some(t => t.trim() === 'Центр управления ИИ-агентами'), 'заголовок «Центр управления ИИ-агентами»')
      const labels = await page.locator('button[data-testid^=agents-]').allTextContents()
      check(JSON.stringify(labels.map(l => l.trim())) === JSON.stringify(['💥 Пнуть Копирайтера', '📡 Разбудить Закупщика', '🎬 Запустить рабочий день']), `пульт: три кнопки из постановки (${labels.map(l => l.trim()).join(' | ')})`)
      const nav = page.locator('[data-testid=admin-nav-link][href="/admin/agents"]').first()
      check(await nav.count() === 1 && await nav.getAttribute('aria-current') === 'page', 'пункт меню «ИИ-агенты» есть и горит на странице')
      check(await page.locator('[data-testid=arena-play]').textContent().then(t => t.trim()) === '▶️ Полный цикл за день', 'в арене кнопка «▶️ Полный цикл за день»')
      const robots = await page.locator('[data-testid=arena-robot]').evaluateAll(els => els.map(e => `${e.dataset.agent}:${Math.round(e.getBoundingClientRect().height)}`))
      check(robots.length === 3, `три робота: ${robots.join(', ')}`)
      const start = await page.locator('[data-testid=arena-think]').allTextContents()
      check(start.map(t => t.trim()).join(' | ') === ['Кто сегодня работает? 🤔', LINE.copyLazy, LINE.asleep].join(' | '), `облака до сцен: ${start.map(t => t.trim()).join(' | ')}`)
      const svgDump = await page.locator('[data-testid=arena]').evaluate(el => el.querySelectorAll('img, image, foreignObject').length)
      check(svgDump === 0, 'роботы — чистый SVG, без картинок')

      const idleL = await layout(page)
      check(idleL.scroll <= 0 && idleL.stageInView, `1366: нет горизонтальной прокрутки, сцена в экране (${idleL.stageW}×${idleL.stageH})`)
      check(!idleL.outside.length && !idleL.hits.length && !idleL.clipped.length && !idleL.bandOverlap && idleL.playInside, `1366: облака и роботы в сцене, без наездов${[...idleL.outside, ...idleL.hits, ...idleL.clipped].map(x => ` [${x}]`).join('')}`)
      const idle = await watch(page, 900)
      check(new Set(idle.map(f => f.float)).size > 5, 'облака парят (transform меняется)')
      check(idle.every(f => f.z > 0) || new Set(idle.map(f => f.z)).size > 3, 'Закупщик спит: «Z» видны и плывут')
      await shot(page, 'arena-1366-idle')

      // ---------- 2. Пинок ----------
      // Снимки — только во втором прогоне: снимок останавливает кадры, а GSAP
      // долгий кадр считает за 33 мс, и сцена по часам растягивается
      const netFrom = Date.now()
      const k = await runScene(page, 'agents-kick', 6000)
      const kMaxX = Math.max(...k.map(f => f.copyX))
      check(k[0]?.busy && /пинок/.test(k[0]?.status ?? ''), `кнопки заняты с первого кадра, статус «${k[0]?.status}»`)
      check(Math.min(...k.map(f => f.legRot)) < -60, `Босс бьёт ногой: поворот до ${Math.round(Math.min(...k.map(f => f.legRot)))}°`)
      check(kMaxX > 60, `Копирайтер улетает вправо на ${Math.round(kMaxX)} px`)
      check(Math.max(...k.map(f => f.cloudHit)) === 0, `его облако в полёте не налетает на облако Закупщика (${Math.round(Math.max(...k.map(f => f.cloudHit)))} px²)`)
      const peak = k.findIndex(f => f.copyX === kMaxX)
      check(k.slice(peak).some(f => f.copyX < kMaxX - 20) && k.slice(peak).some((f, i, a) => i > 0 && f.copyX > a[i - 1].copyX + 0.5), 'после пика — пружинит (elastic: туда-обратно)')
      check(k.some(f => f.bam > 0.9), '«БАЦ!» вспыхивает')
      check(k.some(f => Math.abs(f.gridX) > 2), 'комната вздрагивает от удара')
      check(seen(k, 'copy', LINE.kicked), `облако Копирайтера: «${LINE.kicked}»`)
      check(Math.abs(last(k).copyX) < 1 && Math.abs(last(k).copyRot) < 1 && Math.abs(last(k).legRot) < 1, 'к концу сцены все на местах')
      check(!last(k).busy && span(k) > 2800 && span(k) < 4200, `сцена ${Math.round(span(k))} мс, кнопки снова доступны`)
      check(last(k).copy === LINE.kicked, 'Копирайтер так и пишет — облако осталось')
      const writing = await watch(page, 1600)
      check(new Set(writing.map(f => f.line)).size > 3 && new Set(writing.map(f => f.quill.toFixed(3))).size > 3, 'пишет: перо ходит, строки в блокноте появляются')
      const kickingAgain = runScene(page, 'agents-kick', 8000)
      if (SHOTS) {
        await page.waitForTimeout(1000)
        await shot(page, 'arena-1366-kick')
      }
      const again = await kickingAgain
      check(seen(again, 'copy', LINE.kickedAgain), `второй пинок по пишущему: «${LINE.kickedAgain}»`)

      // ---------- 3. Подъём Закупщика ----------
      const w = await runScene(page, 'agents-wake', 5000)
      check(w.some(f => f.note > 0.5), 'ноты свистка летят')
      check(w.some(f => f.glow > 0.5), 'лампа на антенне Босса мигает')
      check(Math.min(...w.map(f => f.parserY)) < -15, `Закупщик подпрыгивает (${Math.round(Math.min(...w.map(f => f.parserY)))} px)`)
      check(seen(w, 'parser', LINE.parsing), `облако Закупщика: «${LINE.parsing}»`)
      check(!last(w).busy && span(w) > 2400 && span(w) < 3800, `сцена ${Math.round(span(w))} мс`)
      const radar = await watch(page, 1400)
      check(Math.min(...radar.map(f => f.dishA)) < -0.5 && Math.max(...radar.map(f => f.dishA)) > 0.5, 'радар крутится (тарелка разворачивается)')
      check(radar.every(f => f.z === 0), '«Z» пропали')
      const awake = await runScene(page, 'agents-wake', 5000)
      check(awake.some(f => /Парсю MokaToys/.test(f.parser ?? '')), `второй свисток по не спящему: «${last(awake).parser}»`)
      const netKick = net.filter(n => n.at >= netFrom && DATA.has(n.type))
      check(netKick.length === 0, `пинки и свистки не ходят в сеть${netKick.map(n => ` [${n.url}]`).join('')}`)

      // ---------- 4. Рабочий день — кнопкой в самой арене ----------
      const dayFrom = Date.now()
      const d = await runScene(page, 'arena-play', 13000)
      check(Math.abs(span(d) - 10000) < 600, `рабочий день длится ${(span(d) / 1000).toFixed(2)} с (≈10)`)
      check(d.some(f => f.clock?.startsWith('09:00')) && last(d).clock === '18:00 вечер', `часы: 09:00 → ${last(d).clock}`)
      check([LINE.morning, 'Закупщик, подъём! 📣', 'Копирайтер, а ты чего? 😠', 'Принято! В план закупки ✅', LINE.closed].every(t => seen(d, 'boss', t)), 'Босс ведёт день: утро → подъём → пинок → принято → день закрыт')
      check(seen(d, 'parser', LINE.parsing) && seen(d, 'copy', LINE.kicked), 'в дне те же реплики Закупщика и Копирайтера')
      check(d.some(f => f.packet > 0.9) && d.some(f => f.sheet > 0.9), 'посылка и лист летят к Боссу')
      check(Math.max(...d.map(f => f.copyX)) > 60 && Math.min(...d.map(f => f.parserY)) < -15, 'в дне и пинок, и подскок')
      check(last(d).parser === LINE.asleep && last(d).boss === LINE.closed, 'вечером Закупщик спит, Босс закрыл день')
      check(d.filter(f => f.t < 9800).every(f => f.busy), 'кнопки заняты весь день')
      const netDay = net.filter(n => n.at >= dayFrom && DATA.has(n.type))
      check(netDay.length === 0, `день не ходит в сеть${netDay.map(n => ` [${n.url}]`).join('')}`)
      const eveningL = await layout(page)
      check(!eveningL.outside.length && !eveningL.hits.length && !eveningL.clipped.length, `1366 вечером: без наездов${[...eveningL.outside, ...eveningL.hits, ...eveningL.clipped].map(x => ` [${x}]`).join('')}`)
      const night = await watch(page, 1200)
      check(night.some(f => f.z > 0.5), 'после дня Закупщик снова храпит')
      // Тот же день кнопкой пульта — ради снимков; длительность тут не мерим
      if (SHOTS) {
        const t0 = Date.now()
        const shotDay = runScene(page, 'agents-day', 16000)
        for (const [at, name] of [[4100, 'kick'], [6900, 'packet'], [9900, 'evening']]) {
          await page.waitForTimeout(Math.max(0, at - (Date.now() - t0)))
          await shot(page, `arena-1366-day-${name}`)
        }
        await shotDay
      }

      // ---------- 5. Ушли и вернулись (keepalive) ----------
      // Страница уходит в keepalive целиком: держим ссылки на её узлы и смотрим,
      // стоят ли они. Читаем то, что пишет GSAP (style и атрибут transform):
      // getComputedStyle у узла вне документа пуст и «стоял» бы всегда
      const probe = () => page.evaluate(async () => {
        const read = () => window.__arenaProbe.map(el => `${el.style.transform}|${el.getAttribute('transform')}|${el.style.opacity}`).join(';')
        const frames = []
        for (let i = 0; i < 20; i++) {
          frames.push(read())
          await new Promise(r => setTimeout(r, 40))
        }
        return { changes: new Set(frames).size, attached: window.__arenaProbe[0].isConnected }
      })
      await page.evaluate(() => {
        window.__arenaProbe = [document.querySelector('[data-float=boss]'), ...document.querySelectorAll('.parser-z')]
      })
      const here = await probe()
      await page.locator('[data-testid=admin-nav-link][href="/admin/brands"]').first().click()
      await page.waitForURL(/\/admin\/brands/)
      await page.waitForTimeout(800)
      const away = await probe()
      check(here.attached && here.changes > 3 && !away.attached && away.changes === 1, `ушли на «Бренды»: арена скрыта, её петли на паузе (на странице кадров ${here.changes}, вне — ${away.changes})`)
      await page.locator('[data-testid=admin-nav-link][href="/admin/agents"]').first().click()
      await page.waitForURL(/\/admin\/agents/)
      await page.waitForFunction(() => !document.querySelector('[data-testid=agents-kick]')?.disabled, null, { timeout: 10000 })
      const back = await watch(page, 700)
      check(new Set(back.map(f => f.float)).size > 5, 'вернулись на страницу — облака снова парят')
      const k2 = await runScene(page, 'agents-kick', 6000)
      check(Math.max(...k2.map(f => f.copyX)) > 60 && !last(k2).busy, 'и пинок после возврата работает')

      // ---------- 6. 800 и 390 ----------
      for (const [w, h, dpr, mobile] of [[800, 1024, 2, false], [390, 844, 2, true]]) {
        const narrow = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, isMobile: mobile, hasTouch: true, storageState: await ctx.storageState() })
        narrow.on('page', watchPage)
        const p = await narrow.newPage()
        await p.goto(`${BASE}/admin/agents`, { waitUntil: 'load', timeout: 60000 })
        await p.waitForFunction(() => !document.querySelector('[data-testid=agents-kick]')?.disabled, null, { timeout: 20000 })
        const l = await layout(p)
        check(l.scroll <= 0 && l.stageInView, `${w}: нет горизонтальной прокрутки (сцена ${l.stageW}×${l.stageH})`)
        check(!l.outside.length && !l.hits.length && !l.clipped.length && !l.bandOverlap && l.playInside, `${w}: облака, роботы и кнопка дня в сцене, без наездов${[...l.outside, ...l.hits, ...l.clipped].map(x => ` [${x}]`).join('')}${l.bandOverlap ? ' [кнопка × часы]' : ''}`)
        await shot(p, `arena-${w}-idle`)
        const nk = runScene(p, 'agents-kick', 8000)
        if (SHOTS) {
          await p.waitForTimeout(1100)
          await shot(p, `arena-${w}-kick`)
        }
        const kk = await nk
        check(Math.max(...kk.map(f => f.copyX)) > 15, `${w}: Копирайтер улетает (${Math.round(Math.max(...kk.map(f => f.copyX)))} px)`)
        check(Math.max(...kk.map(f => f.copyCloudRight)) <= 0.5 && Math.max(...kk.map(f => f.cloudHit)) === 0 && !kk.some(f => f.bandHit), `${w}: его облако в полёте не вылезает за край и не налетает на соседа (${Math.round(Math.max(...kk.map(f => f.copyCloudRight)))} px)`)
        const ddd = await runScene(p, 'agents-day', 13000)
        const le = await layout(p)
        await shot(p, `arena-${w}-evening`)
        check(Math.abs(span(ddd) - 10000) < 600 && !le.outside.length && !le.hits.length && !le.clipped.length, `${w}: день ${(span(ddd) / 1000).toFixed(2)} с, вечером без наездов${[...le.outside, ...le.hits, ...le.clipped].map(x => ` [${x}]`).join('')}`)
        await narrow.close()
      }

      // ---------- 7. «Уменьшить движение» ----------
      const still = await browser.newContext({ viewport: { width: 1366, height: 1000 }, reducedMotion: 'reduce', storageState: await ctx.storageState() })
      still.on('page', watchPage)
      const sp = await still.newPage()
      await sp.goto(`${BASE}/admin/agents`, { waitUntil: 'load', timeout: 60000 })
      await sp.waitForFunction(() => !document.querySelector('[data-testid=agents-kick]')?.disabled, null, { timeout: 20000 })
      const calm = await watch(sp, 900)
      check(new Set(calm.map(f => f.float)).size === 1, 'без движения: облака не парят')
      const sk = await runScene(sp, 'agents-kick', 6000)
      check(sk.every(f => f.copyX === 0 && f.copyY === 0) && sk.every(f => Math.abs(f.legRot) < 0.01), 'без движения: никто не летает и не машет ногой')
      check(seen(sk, 'copy', LINE.kicked) && !last(sk).busy, `без движения: облако «${LINE.kicked}», сцена кончается (${Math.round(span(sk))} мс)`)
      const sw = await runScene(sp, 'agents-wake', 5000)
      check(sw.every(f => f.note === 0 && f.parserY === 0) && seen(sw, 'parser', LINE.parsing), 'без движения: ноты не летают, Закупщик не прыгает, облако сменилось')
      const sd = await runScene(sp, 'agents-day', 13000)
      check(Math.abs(span(sd) - 10000) < 600 && last(sd).clock === '18:00 вечер' && sd.every(f => f.copyX === 0), `без движения: день ${(span(sd) / 1000).toFixed(2)} с, часы дошли до 18:00`)
      await shot(sp, 'arena-1366-still-evening')
      await still.close()

      check(!errors.length, `ошибок в консоли нет${errors.map(e => `\n      ${e}`).join('')}`)
      check(!failed.length, `ответов ≥400 нет${failed.map(e => `\n      ${e}`).join('')}`)
    }
    finally {
      await browser.close()
    }
  }
  finally {
    await fetch(`${SUPA}/auth/v1/admin/users/${adminId}`, { method: 'DELETE', headers: serviceHeaders })
  }
}

await main().catch((e) => {
  console.error(e)
  fails.push(String(e?.message ?? e))
})
console.log(fails.length ? `\nПРОВАЛОВ: ${fails.length}` : '\nВсё зелёное')
process.exit(fails.length ? 1 : 0)
