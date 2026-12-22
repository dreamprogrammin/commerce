<script setup lang="ts">
import type { TeamMood, TeamRobot, TeamRobotId, TeamStepId } from '@/utils/aiAgentTeam'
import { gsap } from 'gsap'
import { useInjectedAgentWork } from '@/composables/admin/useAgentWork'
import { TEAM_ROBOTS } from '@/utils/aiAgentTeam'
import { COUNCIL_SEAT_SET } from '@/utils/council'

/*
 * Роботы по всей админке (8.12.2026). Владелец: «чтобы эти роботы могли ходить
 * передвигаться по всей странице … бегать по вкладкам … ходить в другие разделы,
 * имитировать действие какое-либо, но при этом работа должна в действительности
 * идти, а это так просто визуал, чтобы сайт казался живым».
 *
 * Слой поверх админки: клики проходят сквозь роботов, окна и уведомления — выше
 * (z-40 против z-50). Ходьба — для вида, облака — правда из обхода Главного
 * (useAgentWork): что робот думает, то и в «Команде агентов».
 * - Работы нет — гуляют по низу экрана, прыгают по пунктам меню, заходят в
 *   разделы и выходят, изображают дело своей роли. На телефоне — по верхнему
 *   краю нижнего меню и в его кнопки.
 * - Работа идёт (настроение робота в обходе рабочее — и в этой вкладке, и по
 *   пульсу из других) — робот бежит к месту работы. На «Прокачать ИИ» — к
 *   канистрам, складу и дороге; на остальных — к пункту «Прокачать ИИ» в меню,
 *   если он виден, иначе работает, где стоит.
 * - На «Прокачать ИИ» дом — «Команда агентов». Страницу роботы не листают: место
 *   работы выше или ниже экрана отмечает плашка у края, по ней страница листается.
 * - Идёт совет (21.12.2026, «Совет», шаг 4) — его участники (Главный, Счётчик,
 *   Проверяющий) идут в пункт меню «Совет» и сидят там, пункт светится; на
 *   телефоне — в кнопку «Меню». Это важнее работы: владелец выбрал, что работа
 *   идёт, а роботы нарисованы на совете. Кончился совет — выходят.
 */

const work = useInjectedAgentWork()
const route = useRoute()

type Id = TeamRobotId
type Mode = 'idle' | 'home' | 'work' | 'inside'
const IDS: Id[] = ['main', 'cleaner', 'counter', 'checker', 'writer']
/** Рабочее настроение в обходе → шаг: робот работает, пока оно рабочее */
const WORK_STEP: Partial<Record<TeamMood, TeamStepId>> = { drink: 'pour', clean: 'clean', count: 'demand', check: 'results', type: 'drafts' }
/** Работы нет — изображает дело своей роли */
const PLAY: Record<Id, TeamMood> = { main: 'wake', cleaner: 'clean', counter: 'count', checker: 'check', writer: 'type' }
const KNOWLEDGE = '/admin/ai-knowledge'
const COUNCIL = '/admin/council'
const DRAFTS = '/admin/ai-drafts'
/** Ниже md — телефон: бокового меню нет, внизу меню высотой 64 */
const PHONE_BELOW = 768
const BAR = 64
/** Ниже этой линии — шапка админки: место работы над ней не видно */
const HEADER = 64

// Главный один на всех (11.12.2026): пока будит закуп — его облака про закуп
const robotOf = (id: Id): TeamRobot => id === 'main' ? work.main.value : work.view.value.agents.find(a => a.id === id)!

interface BotUi {
  id: Id
  name: string
  mood: TeamMood
  walk: 'walk' | 'run' | null
  face: 1 | -1
  mode: Mode
  task: TeamStepId | null
  /** Где стоит — для стража: floor, nav, home или data-testid места работы */
  spot: string
  cloud: boolean
}
const ui = reactive<BotUi[]>(IDS.map(id => ({ id, name: TEAM_ROBOTS[id].name, mood: 'ready', walk: null, face: 1, mode: 'idle', task: null, spot: 'floor', cloud: false })))

interface Spot { x: number, y: number, s: number }
/** Где ноги робота сейчас (центр подошв) и его масштаб; null — опора пропала со страницы */
type Surface = () => Spot | null
interface Motion { fx: number, fy: number, fs: number, to: Surface, last: Spot, t: number, dur: number, arc: number, ease: (t: number) => number, done: () => void }
interface Bot {
  ui: BotUi
  el: HTMLElement | null
  cloudEl: HTMLElement | null
  glowEl: HTMLElement | null
  x: number
  y: number
  s: number
  on: Surface
  motion: Motion | null
  /** Поколение плана: сменилось — текущее действие брошено */
  gen: number
  cloudUntil: number
  /** Пункт меню, в который зашёл, — подсвечен, пока робот внутри */
  inside: Element | null
  spotEl: Element | null
  spotAt: Surface | null
  where: string
}
const bots: Bot[] = ui.map(u => ({ ui: u, el: null, cloudEl: null, glowEl: null, x: -200, y: -200, s: 1, on: () => null, motion: null, gen: 0, cloudUntil: 0, inside: null, spotEl: null, spotAt: null, where: '' }))
const bot = (id: Id) => bots.find(b => b.ui.id === id)!

function setRef(kind: 'el' | 'cloudEl' | 'glowEl', i: number, el: unknown) {
  bots[i]![kind] = el instanceof HTMLElement ? el : null
}

// ---------- размеры и опоры ----------

let vw = 1366
let vh = 900
let phone = false
/** Для разметки: размер робота и телефон ли (для движка — vw, vh, phone без реактивности) */
const size = reactive({ w: 60, h: 86, phone: false })
function measureViewport() {
  vw = window.innerWidth
  vh = window.innerHeight
  phone = vw < PHONE_BELOW
  const w = phone ? 44 : 60
  if (size.w !== w) {
    size.w = w
    // Поле нового робота (CouncilRobot, 22.12.2026) — 160 × 230
    size.h = Math.round(w * 23 / 16)
    size.phone = phone
  }
}
const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b)
const rand = (a: number, b: number) => a + Math.random() * (b - a)

function shown(el: Element | null | undefined): DOMRect | null {
  if (!el?.isConnected)
    return null
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0 ? r : null
}

/** Пол: низ экрана; на телефоне — верхний край нижнего меню. Слева на компьютере — до бокового меню */
let range: [number, number] | null = null
function floorRange(): [number, number] {
  if (range)
    return range
  const half = size.w / 2 + 6
  const side = phone ? null : shown(document.querySelector('[data-testid=admin-sidebar]'))
  const left = side ? side.right + 6 : 0
  range = [left + half, Math.max(left + half, vw - half)]
  return range
}
const floorY = () => vh - (phone ? BAR : 2)
function floorAt(x: number): Surface {
  return () => {
    const [a, b] = floorRange()
    return { x: clamp(x, a, b), y: floorY(), s: 1 }
  }
}
/** Стоять, где стоит: опору бросили посреди движения */
function fixed(b: Bot): Surface {
  const p = { x: b.x, y: b.y, s: b.s }
  return () => p
}

/** Пункты бокового меню, которые сейчас видно целиком */
function navItems(): HTMLElement[] {
  const card = phone ? null : shown(document.querySelector('[data-testid=admin-sidebar]'))
  if (!card)
    return []
  const top = Math.max(card.top, 0) + 2
  const bottom = Math.min(card.bottom, vh) - 2
  return [...document.querySelectorAll<HTMLElement>('[data-testid=admin-sidebar] [data-testid=admin-nav-link]')].filter((el) => {
    const r = shown(el)
    return !!r && r.top >= top && r.bottom <= bottom
  })
}
/** Стоит на пункте меню у правого края, ростом с пункт; k — во сколько раз меньше (заходит внутрь) */
function perch(el: Element, k = 1): Surface {
  return () => {
    const r = shown(el)
    if (!r)
      return null
    const s = (r.height + 2) / size.h
    return { x: r.right - 12 - size.w * s / 2, y: r.bottom - 1, s: s * k }
  }
}
/** Кнопки нижнего меню на телефоне */
const barItems = () => [...document.querySelectorAll<HTMLElement>('[data-testid=admin-bottom-bar] a, [data-testid=admin-bottom-bar] button')].filter(el => !!shown(el))
/** Под нижним меню (оно выше слоя роботов): робот за ним не виден */
function underBar(el: Element): Surface {
  return () => {
    const r = shown(el)
    return r ? { x: r.left + r.width / 2, y: floorY() + size.h + 8, s: 1 } : null
  }
}

// ---------- дом и места работы ----------

/**
 * Дом — место робота в сцене команды на открытой странице: на «Прокачать ИИ»
 * у всех пятерых, на «Умном закупе» (11.12.2026) — у Главного. Место
 * отмечает сама сцена (AkTeam, data-robot-home) — и прячет своего робота:
 * без похода домой там стояла бы дыра
 */
function homeOf(id: Id): Element | null {
  const el = document.querySelector(`[data-robot-home="${id}"]`)
  return shown(el) ? el : null
}
function homeAt(el: Element): Surface {
  return () => {
    const r = shown(el)
    return r ? { x: r.left + r.width / 2, y: r.bottom, s: r.width / size.w } : null
  }
}

interface Place { el: Element, key: string, where: string, at: Surface, face?: 1 | -1 }
/** right — справа от канистры (трубка Главного — к ней), left — слева, top — на верхнем краю */
function place(testid: string, where: string, stand: 'right' | 'left' | 'top'): Place | null {
  const el = document.querySelector(`[data-testid="${testid}"]`)
  if (!el || !shown(el))
    return null
  const at: Surface = () => {
    const r = shown(el)
    if (!r)
      return null
    const w = size.w
    const x = stand === 'right' ? r.right + w * 0.4 : stand === 'left' ? r.left - w * 0.4 : Math.max(r.left + w / 2 + 8, r.right - 24 - w / 2)
    return { x: clamp(x, w / 2 + 4, vw - w / 2 - 4), y: stand === 'top' ? r.top + 2 : r.bottom, s: 1 }
  }
  return { el, key: testid, where, at, face: stand === 'top' ? undefined : 1 }
}
function knowledgePlace(task: TeamStepId): Place | null {
  const flow = () => place('ak-flow', 'у «Как это работает»', 'top')
  switch (task) {
    case 'pour': {
      const note = work.steps.value.find(s => s.id === 'pour')?.note ?? ''
      const merchantOnly = note.includes('Merchant') && !note.includes('Search Console')
      return (merchantOnly ? place('ak-can-merchant-body', 'у канистры Merchant Center', 'right') : place('ak-can-gsc-body', 'у канистры Search Console', 'right')) ?? flow()
    }
    case 'clean':
      return place('ak-known', 'в «Что ИИ знает о запросах»', 'top')
    case 'demand':
      return place('ak-can-dfs-body', 'у канистры DataForSEO', 'left') ?? flow()
    case 'results':
      return place('ak-step-6', 'у шага «Итог»', 'top') ?? flow()
    case 'drafts':
      return place('ak-step-3', 'у шага «ИИ пишет черновик»', 'top') ?? flow()
  }
}
function navPlace(): Place | null {
  const el = navItems().find(e => e.getAttribute('href') === KNOWLEDGE)
  return el ? { el, key: 'nav', where: '', at: perch(el) } : null
}

// ---------- часы, ожидания, движение ----------

class Stop extends Error {}
let dead = false
/** Свои часы: идут только с кадрами — во фоновой вкладке всё стоит, а не проскакивает */
let clock = 0
const waits: { at: number, b: Bot | null, resolve: () => void }[] = []

function check(b: Bot, g: number) {
  if (dead || b.gen !== g)
    throw new Stop()
}
function wait(b: Bot, g: number, sec: number) {
  check(b, g)
  return new Promise<void>(resolve => waits.push({ at: clock + sec, b, resolve })).then(() => check(b, g))
}
const frame = () => new Promise<void>(resolve => waits.push({ at: clock + 0.05, b: null, resolve }))

function move(b: Bot, g: number, to: Surface, o: { dur?: number, speed?: number, arc?: number, walk?: 'walk' | 'run', ease?: string }) {
  check(b, g)
  const p = to()
  if (!p)
    return Promise.resolve()
  const dist = Math.hypot(p.x - b.x, p.y - b.y)
  if (Math.abs(p.x - b.x) > 2)
    b.ui.face = p.x >= b.x ? 1 : -1
  b.ui.walk = o.walk ?? null
  return new Promise<void>((resolve) => {
    b.motion = {
      fx: b.x,
      fy: b.y,
      fs: b.s,
      to,
      last: p,
      t: 0,
      dur: o.dur ?? Math.max(0.2, dist / (o.speed ?? 80)),
      arc: o.arc ?? 0,
      ease: gsap.parseEase(o.ease ?? (o.walk ? 'none' : 'power1.inOut')) as (t: number) => number,
      done: resolve,
    }
  }).then(() => {
    b.ui.walk = null
    check(b, g)
  })
}

/** Бросить текущее действие: работа началась или кончилась, сменилась страница */
function interrupt(b: Bot) {
  b.gen++
  for (let i = waits.length - 1; i >= 0; i--) {
    if (waits[i]!.b === b)
      waits.splice(i, 1)[0]!.resolve()
  }
  const m = b.motion
  if (m) {
    b.motion = null
    b.on = fixed(b)
    m.done()
  }
  b.ui.walk = null
}

// ---------- поведение ----------

function restMood(b: Bot): TeamMood {
  const m = robotOf(b.ui.id).mood
  return WORK_STEP[m] || m === 'wake' ? 'ready' : m
}
function workMood(b: Bot): TeamMood {
  const m = robotOf(b.ui.id).mood
  return WORK_STEP[m] ? m : PLAY[b.ui.id]
}
const walkMood = (b: Bot): TeamMood => robotOf(b.ui.id).mood === 'happy' ? 'happy' : 'ready'

/** Сидел в пункте меню — вылезти там же */
async function emerge(b: Bot, g: number) {
  if (b.ui.mode !== 'inside')
    return
  const el = b.inside
  b.ui.mode = 'idle'
  if (el && shown(el))
    await move(b, g, phone ? floorAt(shown(el)!.left + shown(el)!.width / 2) : perch(el), { dur: 0.3, ease: 'back.out(2)' })
  b.inside = null
}

/** На пол: с меню, из дома, с места работы — прыжком; из-за края экрана — пешком */
async function toFloor(b: Bot, g: number) {
  await emerge(b, g)
  const f = floorAt(b.x)()!
  const dy = f.y - b.y
  if (Math.abs(dy) < 3 && Math.abs(f.x - b.x) < 3 && Math.abs(b.s - 1) < 0.02) {
    b.on = floorAt(f.x)
    return
  }
  b.ui.mood = walkMood(b)
  if (Math.abs(dy) < 3 && Math.abs(b.s - 1) < 0.02)
    await move(b, g, floorAt(f.x), { speed: 90, walk: 'walk' })
  else
    await move(b, g, floorAt(b.x + rand(-40, 40)), { dur: clamp(0.45 + Math.abs(dy) / 1400, 0.45, 1.1), arc: dy > 0 ? 30 : 60, ease: 'power1.in' })
}

async function stroll(b: Bot, g: number) {
  await toFloor(b, g)
  const [a, c] = floorRange()
  let x = rand(a, c)
  if (Math.abs(x - b.x) < 60)
    x = clamp(b.x + (Math.random() < 0.5 ? -1 : 1) * rand(90, 200), a, c)
  const run = Math.random() < 0.2
  b.ui.mood = walkMood(b)
  await move(b, g, floorAt(x), { speed: run ? 160 : 70, walk: run ? 'run' : 'walk' })
  b.ui.mood = restMood(b)
  await wait(b, g, rand(0.6, 2))
}

async function play(b: Bot, g: number) {
  await toFloor(b, g)
  b.ui.mood = PLAY[b.ui.id]
  await wait(b, g, rand(2.5, 5))
  b.ui.mood = restMood(b)
}

async function rest(b: Bot, g: number) {
  await toFloor(b, g)
  b.ui.mood = restMood(b)
  if (Math.random() < 0.5)
    b.cloudUntil = clock + 4.5
  await wait(b, g, rand(2, 4.5))
}

/** Компьютер: допрыгнуть до меню, пройтись по пунктам, зайти в раздел, выйти из другого, спрыгнуть */
async function sidebarTrip(b: Bot, g: number) {
  let items = navItems()
  if (items.length < 3)
    return stroll(b, g)
  await toFloor(b, g)
  const [a] = floorRange()
  b.ui.mood = walkMood(b)
  await move(b, g, floorAt(a + rand(0, 60)), { speed: 110, walk: 'walk' })
  let k = Math.floor(rand(0, items.length))
  await move(b, g, perch(items[k]!), { dur: 0.85, arc: 70, ease: 'power2.out' })
  b.ui.spot = 'nav'
  for (let i = Math.floor(rand(1, 4)); i > 0; i--) {
    await wait(b, g, rand(0.3, 0.8))
    k = clamp(k + (k === 0 ? 1 : k === items.length - 1 ? -1 : Math.random() < 0.5 ? -1 : 1), 0, items.length - 1)
    await move(b, g, perch(items[k]!), { dur: 0.32, arc: 14 })
  }
  if (Math.random() < 0.65) {
    // Зашёл в раздел — пункт светится, пока он там
    b.inside = items[k]!
    await move(b, g, perch(items[k]!, 0.05), { dur: 0.3, ease: 'power2.in' })
    b.ui.mode = 'inside'
    await wait(b, g, rand(2, 5))
    items = navItems()
    if (!items.length)
      return
    const out = items[Math.floor(rand(0, items.length))]!
    b.inside = out
    const p = perch(out, 0.05)()
    if (p) {
      b.x = p.x
      b.y = p.y
      b.s = p.s
    }
    b.ui.mode = 'idle'
    await move(b, g, perch(out), { dur: 0.3, ease: 'back.out(2)' })
    b.inside = null
  }
  await wait(b, g, rand(0.4, 1))
  await move(b, g, floorAt(a + rand(20, 240)), { dur: 0.75, arc: 40, ease: 'power1.in' })
  b.ui.spot = 'floor'
}

/** Телефон: дойти до кнопки нижнего меню, нырнуть в неё, вынырнуть из другой */
async function hatch(b: Bot, g: number) {
  const items = barItems()
  if (items.length < 2)
    return stroll(b, g)
  await toFloor(b, g)
  const into = items[Math.floor(rand(0, items.length))]!
  const r = shown(into)!
  b.ui.mood = walkMood(b)
  await move(b, g, floorAt(r.left + r.width / 2), { speed: 70, walk: 'walk' })
  b.inside = into
  await move(b, g, underBar(into), { dur: 0.35, ease: 'power2.in' })
  b.ui.mode = 'inside'
  await wait(b, g, rand(1.5, 4))
  const out = items[Math.floor(rand(0, items.length))]!
  const p = underBar(out)()
  if (p) {
    b.x = p.x
    b.y = p.y
  }
  b.inside = out
  b.ui.mode = 'idle'
  const o = shown(out)
  await move(b, g, floorAt(o ? o.left + o.width / 2 : b.x), { dur: 0.35, ease: 'back.out(2)' })
  b.inside = null
}

/** Главный, пока идёт обход: стоит и смотрит на того, кто работает */
async function supervise(b: Bot, g: number) {
  await toFloor(b, g)
  const worker = bots.find(o => o.ui.mode === 'work')
  if (worker && Math.abs(worker.x - b.x) > 8)
    b.ui.face = worker.x > b.x ? 1 : -1
  b.ui.mood = robotOf('main').mood === 'wake' ? 'wake' : 'ready'
  await wait(b, g, 1)
}

async function idle(b: Bot, g: number) {
  b.ui.mode = b.ui.mode === 'inside' ? 'inside' : 'idle'
  b.spotEl = null
  b.spotAt = null
  if (b.ui.id === 'main' && work.busy.value)
    return supervise(b, g)
  const r = Math.random()
  if (r < 0.3)
    return stroll(b, g)
  if (r < 0.6)
    return phone ? hatch(b, g) : sidebarTrip(b, g)
  if (r < 0.82)
    return play(b, g)
  return rest(b, g)
}

async function stayHome(b: Bot, g: number, el: Element) {
  await emerge(b, g)
  b.ui.mode = 'home'
  b.ui.spot = 'home'
  b.spotEl = null
  b.spotAt = null
  b.cloudUntil = 0
  const p = homeAt(el)()
  if (p && Math.hypot(p.x - b.x, p.y - b.y) + Math.abs(p.s - b.s) * 50 > 3) {
    b.ui.mood = walkMood(b)
    await move(b, g, homeAt(el), { dur: clamp(0.5 + Math.hypot(p.x - b.x, p.y - b.y) / 1200, 0.5, 1.3), arc: 50 })
  }
  b.on = homeAt(el)
  b.ui.face = 1
  while (homeOf(b.ui.id) === el) {
    // Дома — как велит своя сцена (AkTeam, data-robot-mood): с её облаком и проводом.
    // Главный один на две команды, и на «Умном закупе» он дома у закупа
    b.ui.mood = ((el as HTMLElement).dataset.robotMood as TeamMood | undefined) ?? robotOf(b.ui.id).mood
    await wait(b, g, 0.4)
  }
}

async function doWork(b: Bot, g: number) {
  const task = b.ui.task!
  await emerge(b, g)
  b.ui.mode = 'work'
  const pl = route.path === KNOWLEDGE ? knowledgePlace(task) : navPlace()
  b.spotEl = pl?.el ?? null
  b.spotAt = pl?.at ?? null
  b.where = pl?.where ?? ''
  b.ui.spot = pl?.key ?? 'floor'
  if (pl) {
    const p = pl.at()!
    b.ui.mood = walkMood(b)
    if (Math.abs(p.y - b.y) < 30 && Math.abs(p.s - b.s) < 0.1)
      await move(b, g, pl.at, { speed: 170, walk: 'run' })
    else
      await move(b, g, pl.at, { dur: clamp(0.5 + Math.hypot(p.x - b.x, p.y - b.y) / 1200, 0.5, 1.3), arc: 50 })
    if (pl.face)
      b.ui.face = pl.face
  }
  else {
    await toFloor(b, g)
  }
  for (;;) {
    b.ui.mood = workMood(b)
    await wait(b, g, 0.5)
  }
}

const atCouncil = (b: Bot) => work.atCouncil.value && COUNCIL_SEAT_SET.has(b.ui.id)

/** Ушёл на совет: в пункт меню «Совет» (телефон — в «Меню») и сидит там, пока совет идёт */
async function attend(b: Bot, g: number) {
  b.spotEl = null
  b.spotAt = null
  b.cloudUntil = 0
  b.ui.spot = 'council'
  const door = phone
    ? barItems().find(e => /Меню/.test(e.textContent ?? '')) ?? barItems().at(-1) ?? null
    : navItems().find(e => e.getAttribute('href') === COUNCIL) ?? null
  if (b.ui.mode !== 'inside' || b.inside !== door) {
    await toFloor(b, g)
    b.ui.mood = walkMood(b)
    if (door && phone) {
      const r = shown(door)!
      await move(b, g, floorAt(r.left + r.width / 2), { speed: 110, walk: 'walk' })
      b.inside = door
      await move(b, g, underBar(door), { dur: 0.35, ease: 'power2.in' })
      b.ui.mode = 'inside'
    }
    else if (door) {
      const [a] = floorRange()
      await move(b, g, floorAt(a + rand(0, 40)), { speed: 130, walk: 'run' })
      await move(b, g, perch(door), { dur: 0.85, arc: 70, ease: 'power2.out' })
      b.inside = door
      await move(b, g, perch(door, 0.05), { dur: 0.3, ease: 'power2.in' })
      b.ui.mode = 'inside'
    }
    else {
      // Пункта «Совет» не видно (меню пролистано) — ждёт на полу
      b.ui.mood = 'wait'
    }
  }
  while (atCouncil(b))
    await wait(b, g, 0.5)
}

async function life(b: Bot) {
  for (;;) {
    if (dead)
      return
    const g = b.gen
    try {
      const home = b.ui.task ? null : homeOf(b.ui.id)
      if (atCouncil(b))
        await attend(b, g)
      else if (b.ui.task)
        await doWork(b, g)
      else if (home)
        await stayHome(b, g, home)
      else
        await idle(b, g)
    }
    catch (e) {
      if (!(e instanceof Stop))
        console.error(e)
    }
    await frame()
  }
}

// Работа началась или кончилась — по настроению робота в обходе
function assign() {
  for (const b of bots) {
    const task = WORK_STEP[robotOf(b.ui.id).mood] ?? null
    if (task === b.ui.task)
      continue
    if (b.ui.task && !task)
      b.cloudUntil = clock + 5
    b.ui.task = task
    interrupt(b)
  }
}
watch(() => IDS.map(id => robotOf(id).mood).join(), assign)
// Совет начался или кончился — участники уходят в «Совет» или выходят из него
watch(() => work.atCouncil.value, () => bots.filter(b => COUNCIL_SEAT_SET.has(b.ui.id)).forEach(interrupt))
// Другая страница — другие опоры: дом, места работы, пол
watch(() => route.path, () => bots.forEach(interrupt))

// ---------- лист черновика летит к «Вы одобряете» ----------

const sheet = ref(0)
const sheetEl = ref<HTMLElement | null>(null)
const sheetEase = gsap.parseEase('power1.inOut') as (t: number) => number
let sheetFly: { fx: number, fy: number, to: Surface, t: number } | null = null
watch(() => work.steps.value.find(s => s.id === 'drafts')?.status, (s, was) => {
  if (s !== 'done' || was !== 'run')
    return
  const w = bot('writer')
  const target = route.path === KNOWLEDGE ? document.querySelector('[data-testid="ak-step-4"]') : navItems().find(e => e.getAttribute('href') === DRAFTS) ?? null
  sheetFly = {
    fx: w.x,
    fy: w.y - size.h * w.s * 0.6,
    t: 0,
    // Некуда — вверх и прочь
    to: () => {
      const r = shown(target)
      return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2, s: 1 } : { x: w.x, y: -60, s: 1 }
    },
  }
  sheet.value++
})

// ---------- плашки у края: работа выше или ниже экрана ----------

interface Marker { id: Id, dir: 'up' | 'down', text: string }
const markers = ref<Marker[]>([])
let markerSig = ''
function scan() {
  const list: Marker[] = []
  for (const b of bots) {
    // Дом появился (страница дочитала знания) — домой; место работы появилось или пропало — заново
    if (!b.ui.task && b.ui.mode !== 'home' && homeOf(b.ui.id))
      interrupt(b)
    else if (b.ui.mode === 'work' && (b.spotEl ? !shown(b.spotEl) : route.path === KNOWLEDGE && !!knowledgePlace(b.ui.task!)))
      interrupt(b)
    if (b.ui.mode !== 'work' || !b.spotAt || route.path !== KNOWLEDGE)
      continue
    const p = b.spotAt()
    if (!p)
      continue
    if (p.y < HEADER + 8)
      list.push({ id: b.ui.id, dir: 'up', text: `${b.ui.name} — ${b.where}` })
    else if (p.y - size.h * p.s > vh - (phone ? BAR : 0))
      list.push({ id: b.ui.id, dir: 'down', text: `${b.ui.name} — ${b.where}` })
  }
  const sig = list.map(m => `${m.id}:${m.dir}:${m.text}`).join('|')
  if (sig !== markerSig) {
    markerSig = sig
    markers.value = list
  }
}
const up = computed(() => markers.value.filter(m => m.dir === 'up'))
const down = computed(() => markers.value.filter(m => m.dir === 'down'))
/** Долистать так, чтобы место робота встало на 60 % высоты экрана: у длинного раздела край — сверху, а не за экраном */
function goTo(id: Id) {
  const b = bot(id)
  const p = b.spotAt?.()
  if (p)
    window.scrollBy({ top: p.y - vh * 0.6, behavior: 'smooth' })
  else
    b.spotEl?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

// ---------- облака ----------

let nextCloud = 4
function wantCloud(b: Bot) {
  if (!work.known.value || b.ui.mode === 'home' || b.ui.mode === 'inside')
    return false
  if (b.ui.mode === 'work' || (b.ui.id === 'main' && work.busy.value))
    return true
  return clock < b.cloudUntil
}

// ---------- кадр ----------

let nextScan = 0
function tick(_time: number, deltaMs: number) {
  const dt = clamp(deltaMs, 0, 50) / 1000
  clock += dt
  measureViewport()
  range = null
  for (let i = waits.length - 1; i >= 0; i--) {
    if (clock >= waits[i]!.at)
      waits.splice(i, 1)[0]!.resolve()
  }
  if (clock >= nextScan) {
    nextScan = clock + 0.3
    scan()
  }
  if (clock >= nextCloud) {
    nextCloud = clock + rand(6, 10)
    const quiet = bots.filter(b => b.ui.mode === 'idle' && !b.ui.cloud && b.y > HEADER && b.y < vh + 4)
    if (quiet.length)
      quiet[Math.floor(rand(0, quiet.length))]!.cloudUntil = clock + 4.5
  }

  // Чтение: где опоры и размеры облаков
  const cloudSize = bots.map(b => b.ui.cloud && b.cloudEl ? [b.cloudEl.offsetWidth, b.cloudEl.offsetHeight] as const : null)
  // Свет в пункте меню — на компьютере; на телефоне кнопки нижнего меню выше слоя роботов
  const glows = bots.map(b => !phone && b.inside ? shown(b.inside) : null)
  for (const b of bots) {
    const m = b.motion
    if (m) {
      m.t = Math.min(1, m.t + dt / m.dur)
      const p = m.to() ?? m.last
      m.last = p
      const k = m.ease(m.t)
      b.x = m.fx + (p.x - m.fx) * k
      b.y = m.fy + (p.y - m.fy) * k - m.arc * 4 * m.t * (1 - m.t)
      b.s = m.fs + (p.s - m.fs) * k
      if (m.t >= 1) {
        b.motion = null
        b.on = m.to
        m.done()
      }
    }
    else {
      const p = b.on()
      if (p) {
        b.x = p.x
        b.y = p.y
        b.s = p.s
      }
      else {
        b.on = fixed(b)
      }
    }
  }
  const sheetTo = sheetFly ? sheetFly.to() : null

  // Запись
  bots.forEach((b, i) => {
    if (b.el) {
      const w = size.w * b.s
      const h = size.h * b.s
      b.el.style.transform = `translate3d(${(b.x - w / 2).toFixed(1)}px, ${(b.y - h).toFixed(1)}px, 0) scale(${b.s.toFixed(3)})`
    }
    const want = wantCloud(b)
    if (b.ui.cloud !== want)
      b.ui.cloud = want
    const cs = cloudSize[i]
    if (b.cloudEl && cs) {
      const top = b.y - size.h * b.s - cs[1] - 6
      b.cloudEl.style.transform = `translate3d(${clamp(b.x - cs[0] / 2, 8, vw - cs[0] - 8).toFixed(1)}px, ${Math.max(top, 8).toFixed(1)}px, 0)`
    }
    const gr = glows[i]
    if (b.glowEl) {
      b.glowEl.style.opacity = gr ? '1' : '0'
      if (gr) {
        b.glowEl.style.transform = `translate3d(${gr.left}px, ${gr.top}px, 0)`
        b.glowEl.style.width = `${gr.width}px`
        b.glowEl.style.height = `${gr.height}px`
      }
    }
  })
  if (sheetFly) {
    const f = sheetFly
    f.t = Math.min(1, f.t + dt / 1.1)
    const k = sheetEase(f.t)
    const to = sheetTo ?? { x: f.fx, y: -60 }
    const x = f.fx + (to.x - f.fx) * k
    const y = f.fy + (to.y - f.fy) * k - 90 * 4 * f.t * (1 - f.t)
    if (sheetEl.value) {
      sheetEl.value.style.transform = `translate3d(${(x - 9).toFixed(1)}px, ${(y - 12).toFixed(1)}px, 0) rotate(${Math.round(f.t * 30)}deg)`
      sheetEl.value.style.opacity = String(f.t > 0.85 ? (1 - f.t) / 0.15 : 1)
    }
    if (f.t >= 1) {
      sheetFly = null
      sheet.value = 0
    }
  }
}

onMounted(() => {
  measureViewport()
  // Входят справа, по одному
  bots.forEach((b, i) => {
    b.x = vw + 40 + i * 46
    b.y = floorY()
    b.on = fixed(b)
  })
  assign()
  gsap.ticker.add(tick)
  for (const b of bots)
    life(b)
})
onBeforeUnmount(() => {
  dead = true
  gsap.ticker.remove(tick)
  for (const w of waits.splice(0))
    w.resolve()
  for (const b of bots) {
    const m = b.motion
    b.motion = null
    m?.done()
  }
})
</script>

<template>
  <div class="pointer-events-none fixed inset-0 z-40 overflow-hidden" data-testid="admin-robots">
    <div aria-hidden="true">
      <!-- Свет в пункте меню, куда зашёл робот -->
      <div
        v-for="(b, i) in ui"
        :key="`glow-${b.id}`"
        :ref="el => setRef('glowEl', i, el)"
        class="robots-glow absolute left-0 top-0 rounded-xl opacity-0"
      />
      <div
        v-for="(b, i) in ui"
        :key="b.id"
        :ref="el => setRef('el', i, el)"
        class="absolute left-0 top-0 origin-top-left transition-opacity duration-200"
        :class="{ 'opacity-0': b.mode === 'inside' }"
        :style="{ width: `${size.w}px`, height: `${size.h}px` }"
        data-testid="robots-bot"
        :data-robot="b.id"
        :data-mode="b.mode"
        :data-task="b.task ?? ''"
        :data-spot="b.spot"
        :data-mood="b.mood"
      >
        <div class="h-full w-full" :class="{ '-scale-x-100': b.face < 0 }">
          <AdminAkRobot :role="b.id" :mood="b.mood" :walk="b.walk" :failed="robotOf(b.id).failed" />
        </div>
      </div>
      <!-- Облака: о чём робот думает — правда из обхода -->
      <div
        v-for="(b, i) in ui"
        v-show="b.cloud"
        :key="`cloud-${b.id}`"
        :ref="el => setRef('cloudEl', i, el)"
        class="absolute left-0 top-0 w-max max-w-[220px] rounded-2xl border bg-background px-2.5 py-1.5 text-xs leading-snug text-pretty shadow-md"
        data-testid="robots-cloud"
        :data-robot="b.id"
      >
        <span class="font-semibold">{{ b.name }}:</span> {{ robotOf(b.id).think }}
      </div>
      <!-- Лист черновика летит к «Вы одобряете» -->
      <div v-if="sheet" :key="sheet" ref="sheetEl" class="absolute left-0 top-0" data-testid="robots-sheet">
        <svg viewBox="0 0 18 24" class="h-6 w-[18px] drop-shadow-md">
          <path d="M 1 1 H 12 L 17 6 V 23 H 1 Z" class="fill-white stroke-slate-400" stroke-width="1.2" />
          <path d="M 4 9 H 14 M 4 13 H 14 M 4 17 H 11" class="stroke-violet-400" stroke-width="1.4" stroke-linecap="round" />
        </svg>
      </div>
    </div>

    <!-- Плашки у края: где работает робот, если это место выше или ниже экрана. По нажатию — туда -->
    <div v-if="up.length" class="absolute inset-x-0 flex flex-wrap justify-center gap-2 px-4" :style="{ top: `${HEADER + 8}px` }">
      <button
        v-for="m in up"
        :key="m.id"
        type="button"
        class="pointer-events-auto rounded-full border bg-background px-3 py-1.5 text-xs font-medium shadow-md hover:bg-muted"
        data-testid="robots-marker"
        :data-robot="m.id"
        :data-dir="m.dir"
        @click="goTo(m.id)"
      >
        ↑ {{ m.text }}
      </button>
    </div>
    <div v-if="down.length" class="absolute inset-x-0 flex flex-wrap justify-center gap-2 px-4" :style="{ bottom: `${(size.phone ? BAR : 0) + size.h + 12}px` }">
      <button
        v-for="m in down"
        :key="m.id"
        type="button"
        class="pointer-events-auto rounded-full border bg-background px-3 py-1.5 text-xs font-medium shadow-md hover:bg-muted"
        data-testid="robots-marker"
        :data-robot="m.id"
        :data-dir="m.dir"
        @click="goTo(m.id)"
      >
        ↓ {{ m.text }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.robots-glow {
  box-shadow:
    0 0 0 2px rgb(56 189 248 / 0.7),
    0 0 18px 2px rgb(56 189 248 / 0.45);
  transition: opacity 0.2s ease;
  animation: robots-glow 1.2s ease-in-out infinite;
}
@keyframes robots-glow {
  50% {
    box-shadow:
      0 0 0 2px rgb(56 189 248 / 0.35),
      0 0 10px 1px rgb(56 189 248 / 0.25);
  }
}
</style>
