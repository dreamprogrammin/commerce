import type { TeamStepId } from './aiAgentTeam'
import type { LibraryLoad } from './libraryArt'
import type { LibraryJob, LibraryLayout, LibraryMode, LibraryRobotId, LibraryStop, LibraryTubeId, LibraryVisit } from './libraryScene'
import { isLibraryVisit, LIBRARY_RESIDENTS, LIBRARY_ROBOTS, LIBRARY_SPEED, LIBRARY_STEP_IDS, LIBRARY_STEPS, LIBRARY_VISIT_IDS, LIBRARY_VISITS, libraryRobotOf } from './libraryScene'

/*
 * «Библиотека Ухтышки» (Claude Design, 23.12.2026): движок сцены.
 *
 * Решает, где сейчас каждый робот, что у него на тележке, кто едет в лифте и что
 * светится. Сам ничего не рисует: меняет числа и зовёт changed(). Каждый переход —
 * новая точка и время до неё, едет CSS (transition: transform), поэтому между
 * остановками главный поток свободен.
 *
 * Шаг длится, сколько идёт настоящая работа: робот дошёл до полки — и «метёт»,
 * «считает», «проверяет», «печатает» по кругу, пока шаг не кончится.
 */

export type LibraryMood = 'calm' | 'talk' | 'happy' | 'think' | 'work' | 'sleep'
export type LibraryPose = 'rest' | 'vote' | 'open' | 'point' | 'wave'
/** Движение по кругу у места работы */
export type LibraryAct = 'mail' | 'sweep' | 'count' | 'check' | 'type'
/** Капсула: ещё не пришла, летят одна за другой, лежит в трубе */
export type LibraryMail = 'gone' | 'flow' | 'in'
/** Трубы, которые наливает Главный; DataForSEO — платная, её встречает Оценщик */
export type LibraryPour = Exclude<LibraryTubeId, 'dfs'>

export interface LibraryBot {
  id: LibraryRobotId
  /** Точка, где робот стоит: середина ног и пол */
  x: number
  y: number
  z: number
  floor: number
  /** Сколько мс идёт до этой точки и как */
  ms: number
  ease: 'line' | 'lift' | 'hop'
  mood: LibraryMood
  pose: LibraryPose
  walk: boolean
  /** Бежит к работе, а не идёт домой: подпрыгивает чаще */
  fast: boolean
  look: { x: number, y: number }
  act: LibraryAct | null
  /** Дома: в кресле, за стойкой, за столом */
  home: boolean
  shown: boolean
  /** Тележка: груз, левый край от робота; null — без тележки */
  cart: { load: LibraryLoad, dx: number } | null
}

export interface LibraryFx {
  /** Рычаг почты опущен */
  lever: boolean
  mail: Record<LibraryTubeId, LibraryMail>
  /** Номер вспышки: сменился — карточки, бумажки или книга летят заново */
  burst: Partial<Record<LibraryStop | 'old', number>>
  /** Карточки «Запросов из Google» меняются: старые улетели, новые ещё не встали */
  swap: boolean
  /** Шкаф «Не использовать» заперт */
  locked: boolean
  /** На столе Писателя: список от Счётчика, стопка с полок */
  list: boolean
  pile: boolean
  /** Книгу сняли с полки «Одобренные тексты» */
  taken: boolean
  /** Рассмотрел: было — стало */
  verdict: boolean
  /** Готовый лист летит в лоток */
  sheet: boolean
  /** Дверь «Умный закуп» открыта */
  door: boolean
  /** Дверь «Студия баннеров» открыта */
  studio: boolean
}

/** Дело сделано на сцене: карточки встали, бумажки в шкафу, лист в лотке */
export type LibraryEvent = LibraryPour | 'stops' | 'list' | 'examples' | 'draft' | 'words' | 'paid' | 'banners'

/** Чем кончилась работа: fail — не вышло, empty — вышло, но нести нечего; mail — по каким трубам почта и правда пришла */
export interface LibraryDone { fail?: boolean, empty?: boolean, mail?: readonly LibraryPour[] }

/** Никто не работает: какое состояние, у кого сбой, кто на совете */
export interface LibraryRest { mode: LibraryMode, failed: LibraryRobotId | null, away: readonly LibraryRobotId[] }

/** Что происходит на самом деле — по этому роботы ходят */
export interface LibraryLive {
  busy: Record<LibraryJob, boolean>
  /** Шаги обхода, которые кончились сбоем */
  fail: Partial<Record<TeamStepId, boolean>>
  /** Идёт обход; нет — работу запустили кнопкой или в другой вкладке */
  round: boolean
  /** По каким трубам идёт почта */
  pour: Record<LibraryPour, boolean>
  /** По чему видно, что вышло: время почты, бумажек в шкафу, образцов, листов в лотке */
  marks: Record<LibraryPour, string | null> & { stops: number, examples: number, tray: number }
  rest: LibraryRest
}

const STOPPED = Symbol('library-stopped')
const GAP = 34
const POURS = ['gsc', 'merchant'] as const satisfies readonly LibraryPour[]
/** Где стоит робот, у которого сбой */
const POST: Record<(typeof LIBRARY_RESIDENTS)[number], LibraryStop | 'main'> = { main: 'main', cleaner: 'phrases', counter: 'demand', checker: 'approved', writer: 'desk' }
const lives = (id: LibraryRobotId): id is keyof typeof POST => id in POST

export class LibraryStage {
  bots: Record<LibraryRobotId, LibraryBot>
  cabin: { y: number, floor: number, ms: number }
  fx: LibraryFx
  /** Кто говорит и где стоит облако */
  say: { who: LibraryRobotId, at: LibraryStop | 'main' } | null = null
  /** Кто сейчас работает: у него тёмная табличка */
  worker: LibraryRobotId | null = null
  /** Во сколько раз быстрее обычного */
  pace = 1
  /** Дело на сцене и очередь: пилюля, строка и доска идут за сценой */
  job: LibraryJob | null = null
  later: LibraryJob[] = []
  /** Дело не из обхода: кнопкой */
  byHand = false

  private idle: LibraryRest = { mode: 'tour', failed: null, away: [] }
  /** Обрывает все сценарии разом; turns — сценарий одного робота, когда ему дали новое дело */
  private life = 0
  private turns: Partial<Record<LibraryRobotId, number>> = {}
  private lift: Promise<void> = Promise.resolve()

  constructor(public L: LibraryLayout, private changed: () => void) {
    this.bots = Object.fromEntries((Object.keys(LIBRARY_ROBOTS) as LibraryRobotId[]).map(id => [id, this.resting(id)])) as Record<LibraryRobotId, LibraryBot>
    this.cabin = { y: L.floor[1]!.y, floor: 1, ms: 0 }
    this.fx = this.quiet()
  }

  // ---------- покой ----------

  private quiet(): LibraryFx {
    return { lever: false, mail: { gsc: 'in', merchant: 'in', dfs: 'in' }, burst: {}, swap: false, locked: true, list: false, pile: false, taken: false, verdict: false, sheet: false, door: false, studio: false }
  }

  /** Как держится дома: спит, машет владельцу, показывает на рычаг */
  private manner(id: LibraryRobotId): Pick<LibraryBot, 'mood' | 'pose' | 'look'> {
    const { mode, failed } = this.idle
    const as = (mood: LibraryMood, x = 0, y = 0, pose: LibraryPose = 'rest') => ({ mood, pose, look: { x, y } })
    if (id === 'main')
      return mode === 'done' ? as('sleep') : mode === 'first' ? as('calm', 0.8, 0.4, 'point') : as('calm', 0.7, -0.7)
    if (mode === 'waiting' && id === 'writer')
      return as('happy', 0.5, 0, 'wave')
    const awake = !lives(id) || id === failed || mode === 'first' || (mode === 'council' && (id === 'cleaner' || id === 'writer'))
    return as(awake ? 'calm' : 'sleep')
  }

  private resting(id: LibraryRobotId): LibraryBot {
    const home = this.L.homes[id]
    return {
      id,
      x: home.x,
      y: this.L.floor[home.floor ?? 1]!.y - home.up,
      z: home.z,
      floor: home.floor ?? 1,
      ms: 0,
      ease: 'line',
      ...this.manner(id),
      walk: false,
      fast: false,
      act: null,
      home: true,
      shown: lives(id),
      cart: null,
    }
  }

  /** Все по местам сразу, без движения; старые сценарии замолкают */
  reset() {
    this.stop()
    for (const id of Object.keys(this.bots) as LibraryRobotId[])
      Object.assign(this.bots[id], this.resting(id))
    this.cabin = { y: this.L.floor[1]!.y, floor: 1, ms: 0 }
    this.fx = this.quiet()
    this.say = null
    this.worker = null
    this.changed()
  }

  /** Остановить всё, что идёт */
  stop() {
    this.life++
    this.lift = Promise.resolve()
    this.job = null
    this.later = []
    this.ends = {}
    this.sheets = 0
    this.stuck.clear()
    this.toured = false
    this.cheers = false
    this.pace = 1
  }

  /** Никто не работает: все по местам сразу. still — «уменьшить движение» */
  rest(idle: LibraryRest, still = false) {
    this.idle = idle
    if (still && idle.mode !== 'done' && idle.mode !== 'loading')
      this.stand(idle.away)
    else
      this.reset()
    const { failed } = idle
    if (idle.mode === 'failed' && failed && lives(failed)) {
      const at = POST[failed]
      if (at !== 'main' && at !== 'desk')
        Object.assign(this.put(failed, at, null), { mood: 'calm', look: { x: 0, y: 0 } })
      this.stuck.add(failed)
      this.say = { who: failed, at }
    }
    this.changed()
  }

  // ---------- кадр без движения ----------

  private put(id: LibraryRobotId, stop: LibraryStop, load: LibraryLoad | null, look = 0) {
    const s = this.L.stops[stop]
    return Object.assign(this.bots[id], { x: s.x, y: this.L.floor[s.floor]!.y, floor: s.floor, z: GAP, home: false, shown: true, mood: 'work', look: { x: look, y: 0.3 }, cart: load ? { load, dx: this.reach(id, true) } : null })
  }

  /** «Уменьшить движение»: каждый у своей главной полки, Писатель за столом — никто не бегает и не спит */
  private stand(away: readonly LibraryRobotId[] = []) {
    this.reset()
    for (const [id, stop] of [['cleaner', 'phrases'], ['counter', 'demand'], ['checker', 'approved']] as const) {
      if (!away.includes(id))
        Object.assign(this.put(id, stop, null), { mood: 'calm', look: { x: 0, y: 0 } })
    }
    if (this.bots.writer.mood === 'sleep')
      this.bots.writer.mood = 'calm'
  }

  /** Робот сразу у места работы: страницу открыли посреди шага */
  place(step: TeamStepId, still = false, pour: readonly LibraryPour[] = POURS) {
    if (still)
      this.stand()
    else
      this.reset()
    const { L, fx } = this
    const put = this.put.bind(this)
    this.worker = LIBRARY_STEPS[step].robot
    if (step === 'pour') {
      Object.assign(this.bots.main, { mood: 'work', pose: 'point', look: { x: 0.8, y: 0.5 }, act: 'mail' })
      fx.lever = true
      for (const tube of pour)
        fx.mail[tube] = 'flow'
      this.say = { who: 'main', at: 'main' }
    }
    if (step === 'clean') {
      put('cleaner', 'phrases', 'papers', -0.6).act = 'sweep'
      this.say = { who: 'cleaner', at: 'phrases' }
      this.cabin = { y: L.floor[L.stops.phrases.floor]!.y, floor: L.stops.phrases.floor, ms: 0 }
    }
    if (step === 'demand') {
      put('counter', 'demand', 'empty', 0.5).act = 'count'
      this.say = { who: 'counter', at: 'demand' }
      this.cabin = { y: L.floor[L.stops.demand.floor]!.y, floor: L.stops.demand.floor, ms: 0 }
    }
    if (step === 'results') {
      put('checker', 'approved', 'empty', -0.6).act = 'check'
      // Вживую итога ещё нет: «было — стало» появится, когда шаг кончится
      Object.assign(fx, { taken: true, verdict: !this.real })
      this.say = { who: 'checker', at: 'approved' }
      this.cabin = { y: L.floor[L.stops.approved.floor]!.y, floor: L.stops.approved.floor, ms: 0 }
    }
    if (step === 'drafts') {
      Object.assign(this.bots.writer, { mood: 'work', look: { x: 0, y: 0.6 }, act: 'type' })
      Object.assign(fx, { list: true, pile: true })
      this.say = { who: 'writer', at: 'desk' }
    }
    this.changed()
  }

  /** Оценщик у полки «Как ищут покупатели» */
  placeGuest(still = false) {
    if (still)
      this.stand()
    else
      this.reset()
    const s = this.L.stops.words
    Object.assign(this.put('assessor', 'words', 'cards', -0.4), { look: { x: -0.4, y: 0.2 } })
    this.say = { who: 'assessor', at: 'words' }
    this.worker = 'assessor'
    this.cabin = { y: this.L.floor[s.floor]!.y, floor: s.floor, ms: 0 }
    this.changed()
  }

  // ---------- движение ----------

  /** Левый край тележки от робота: у Чистильщика между ними метла */
  private reach(id: LibraryRobotId, stand: boolean) {
    const { cart } = this.L
    return id === 'cleaner' ? cart.broom : stand ? cart.stand : cart.walk
  }

  /** Сценарий: stop() обрывает его на ближайшем ожидании */
  private cue(id: LibraryRobotId) {
    const life = this.life
    const turn = this.turns[id] = (this.turns[id] ?? 0) + 1
    const { L } = this
    const over = () => life !== this.life || turn !== this.turns[id]
    const show = () => this.changed()
    const pause = (ms: number) => new Promise<void>((resolve, reject) => {
      setTimeout(() => over() ? reject(STOPPED) : resolve(), ms)
    })
    const wait = (ms: number) => pause(ms / this.pace)
    const until = async <T>(work: Promise<T>): Promise<T> => {
      const out = await work
      if (over())
        throw STOPPED
      return out
    }
    // На телефоне робот меньше — и шаг короче
    const size = L.robot.h / 88

    /** До точки на своём этаже */
    const walk = async (b: LibraryBot, x: number, speed: number) => {
      const ms = Math.abs(x - b.x) / (speed * size) * 1000 / this.pace
      if (ms < 1)
        return
      Object.assign(b, { ms, ease: 'line', walk: true, fast: speed > LIBRARY_SPEED.walk, look: { x: x < b.x ? -0.8 : 0.8, y: 0 }, x })
      show()
      await pause(ms + 24)
    }

    /** Кабина едет на этаж, с роботом или за ним */
    const send = async (floor: number, rider?: LibraryBot) => {
      const y = L.floor[floor]!.y
      const ms = Math.max(700, Math.abs(y - this.cabin.y) / (LIBRARY_SPEED.lift * size) * 1000) / this.pace
      this.cabin = { y, floor, ms }
      if (rider)
        Object.assign(rider, { ms, ease: 'lift', y, floor, walk: false })
      show()
      await pause(ms + 40)
    }
    /** Лифт один на всех: очередь, кабина приезжает, едут вместе */
    const book = (floor: number) => {
      const turn = this.lift
      let free = () => {}
      this.lift = new Promise<void>(resolve => (free = resolve))
      const ready = turn.then(async () => {
        if (over())
          throw STOPPED
        if (this.cabin.floor !== floor)
          await send(floor)
      })
      ready.catch(() => {})
      return { ready, free: () => free() }
    }

    /** К месту: до лифта, на этаж и дальше; load — тележка, которую берёт у лифта */
    const go = async (b: LibraryBot, to: LibraryStop | { floor: number, x: number }, speed: number, load?: LibraryLoad) => {
      const goal = typeof to === 'string' ? L.stops[to] : to
      if (goal.floor !== b.floor) {
        const { door } = L.lift
        // Лифт вызывает за секунду до дверей, чтобы не держать его зря
        const lead = door - speed * size * this.pace
        // Гость на телефоне приезжает уже в кабине
        const aboard = b.x > door
        if (b.cart && !aboard)
          b.cart.dx = this.reach(b.id, false)
        if (b.x < lead)
          await walk(b, lead, speed)
        const trip = book(b.floor)
        try {
          if (!aboard)
            await walk(b, door, speed)
          b.walk = false
          show()
          await until(trip.ready)
          const loaded = !!(b.cart || load)
          if (b.cart)
            b.cart.dx = L.cart.lift
          await walk(b, loaded ? L.lift.loaded : L.lift.x, speed)
          if (load && !b.cart)
            b.cart = { load, dx: L.cart.lift }
          await send(goal.floor, b)
          // Кабина свободна, как только он вышел
          setTimeout(trip.free, Math.abs(b.x - door) / (speed * size) * 1000 / this.pace)
        }
        catch (stop) {
          trip.free()
          throw stop
        }
      }
      if (load && !b.cart)
        b.cart = { load, dx: 0 }
      if (b.cart)
        b.cart.dx = this.reach(b.id, true)
      await walk(b, goal.x, speed)
      b.walk = false
      show()
    }

    /** Просыпается и слезает с кресла: Главный машет ему */
    const wake = async (id: LibraryRobotId) => {
      const b = this.bots[id]
      this.worker = id
      this.stuck.delete(id)
      Object.assign(this.bots.main, { mood: 'calm', pose: 'wave', look: { x: 0.9, y: 0 } })
      show()
      await wait(350)
      if (!b.home)
        return b
      Object.assign(b, { mood: 'calm', pose: 'rest', look: { x: -0.6, y: 0 } })
      show()
      await wait(400)
      Object.assign(b, { z: GAP, home: false, y: L.floor[1]!.y, ms: 260 / this.pace, ease: 'hop' })
      show()
      await wait(280)
      return b
    }
    /** Садится на место; awake — ещё не спать */
    const settle = async (b: LibraryBot, awake = false) => {
      const home = L.homes[b.id]
      Object.assign(b, { ...this.manner(b.id), ...(awake ? { mood: 'calm' } : {}), walk: false, z: home.z, home: true, y: L.floor[1]!.y - home.up, ms: 260 / this.pace, ease: 'hop', act: null, cart: null })
      show()
      await wait(300)
    }
    /** Главный снова смотрит на почту */
    const attend = () => Object.assign(this.bots.main, { pose: 'rest', look: { x: 0.7, y: -0.7 } })
    return { id, show, wait, until, walk, go, wake, settle, attend }
  }

  /** Домой — спокойным шагом, пока следующий уже идёт работать */
  private async goHome(id: LibraryRobotId, c = this.cue(id)) {
    const b = this.bots[id]
    this.stuck.delete(id)
    Object.assign(b, { cart: null, act: null, pose: 'rest', mood: 'calm' })
    await c.go(b, { floor: 1, x: this.L.homes[id].x }, LIBRARY_SPEED.walk)
    await c.settle(b)
  }

  burst(at: LibraryStop | 'old') {
    this.fx.burst = { ...this.fx.burst, [at]: (this.fx.burst[at] ?? 0) + 1 }
  }

  // ---------- шаги обхода ----------

  /**
   * Сыграть шаг: дойти, работать, пока не кончится work, отнести и поставить.
   * Кончается, когда сделано дело; домой робот идёт уже сам по себе. Не вышло —
   * остаётся, где стоял; вышло, но нести нечего — сразу домой. there — уже у места.
   */
  async play(step: TeamStepId, work: Promise<LibraryDone | void>, on: (event: LibraryEvent) => void = () => {}, { pour = POURS, there = false }: { pour?: readonly LibraryPour[], there?: boolean } = {}): Promise<void> {
    const c = this.cue(LIBRARY_STEPS[step].robot)
    const { fx, bots } = this
    const { run } = LIBRARY_SPEED
    const b = bots[LIBRARY_STEPS[step].robot]
    const speak = (at: LibraryStop | 'main' | null) => {
      this.say = at ? { who: b.id, at } : null
      c.show()
    }
    /** Работает не меньше ms: иначе быстрый шаг мелькнул бы */
    const during = async (ms: number): Promise<LibraryDone> => (await c.until(Promise.all([work, c.wait(ms)])))[0] ?? {}
    /** Не вышло: стоит, где стоял, руки пустые */
    const fail = () => {
      Object.assign(b, { act: null, mood: 'calm', cart: null, look: { x: 0, y: 0 } })
      Object.assign(fx, { taken: false, verdict: false, pile: false })
      this.stuck.add(b.id)
      this.worker = null
      speak(null)
    }

    if (step === 'pour') {
      this.cheers = false
      if (!there) {
        this.worker = 'main'
        Object.assign(b, { mood: 'work', pose: 'point', look: { x: 0.8, y: 0.5 }, act: 'mail' })
        speak('main')
        await c.wait(450)
        fx.lever = true
        c.show()
        await c.wait(350)
        for (const [i, tube] of pour.entries()) {
          if (i)
            await c.wait(450)
          fx.mail[tube] = 'flow'
          c.show()
        }
      }
      const { mail = pour } = await during(1300)
      for (const tube of mail)
        await this.land(tube, c.wait, on)
      Object.assign(fx.mail, { gsc: 'in', merchant: 'in' })
      await c.wait(700)
      fx.lever = false
      Object.assign(b, { mood: 'calm', act: null })
      c.attend()
      this.worker = null
      speak(null)
      return
    }

    if (!there)
      await c.wake(b.id)
    if (step === 'clean') {
      if (!there) {
        await c.go(b, 'phrases', run, 'empty')
        c.attend()
        Object.assign(b, { mood: 'work', act: 'sweep', look: { x: -0.6, y: 0.3 } })
        speak('phrases')
        await c.wait(1100)
        b.cart!.load = 'few'
        c.show()
      }
      const done = await during(1700)
      if (done.fail)
        return fail()
      Object.assign(b, { act: null, mood: 'calm' })
      speak(null)
      if (!done.empty) {
        b.cart!.load = 'papers'
        c.show()
        await c.go(b, 'stops', run)
        fx.locked = false
        Object.assign(b, { mood: 'work', look: { x: -0.5, y: 0 } })
        speak('stops')
        await c.wait(450)
        b.cart!.load = 'empty'
        this.burst('stops')
        c.show()
        await c.wait(750)
        on('stops')
        await c.wait(350)
        fx.locked = true
        c.show()
        await c.wait(700)
      }
    }
    if (step === 'demand') {
      fx.list = false
      if (!there) {
        await c.go(b, 'demand', run, 'empty')
        c.attend()
        Object.assign(b, { mood: 'work', act: 'count', look: { x: 0.5, y: -0.2 } })
        speak('demand')
      }
      const done = await during(2800)
      if (done.fail)
        return fail()
      Object.assign(b, { act: null, mood: 'calm' })
      b.cart!.load = 'list'
      speak(null)
      await c.go(b, 'desk', run)
      b.cart!.load = 'empty'
      b.look = { x: -0.7, y: 0 }
      this.burst('desk')
      c.show()
      await c.wait(550)
      fx.list = true
      on('list')
      c.show()
      await c.wait(250)
    }
    if (step === 'results') {
      if (!there) {
        await c.go(b, 'approved', run, 'empty')
        c.attend()
        Object.assign(b, { mood: 'work', act: 'check', look: { x: -0.6, y: 0.3 } })
        fx.taken = true
        speak('approved')
      }
      const done = await during(1300)
      if (done.fail || done.empty)
        fx.taken = false
      if (done.fail)
        return fail()
      if (!done.empty) {
        // Итог есть: рассматривает «было — стало» и несёт книгу в «Образцы»
        fx.verdict = true
        c.show()
        await c.wait(2100)
        Object.assign(b, { act: null, mood: 'calm' })
        b.cart!.load = 'book'
        speak(null)
        await c.go(b, 'examples', run)
        b.cart!.load = 'empty'
        this.burst('examples')
        c.show()
        await c.wait(600)
        Object.assign(fx, { taken: false, verdict: false })
        on('examples')
        Object.assign(b, { mood: 'happy', pose: 'vote' })
        c.show()
        await c.wait(1100)
      }
    }
    if (step === 'drafts') {
      if (!there) {
        for (const stop of LIBRARY_STEPS.drafts.route.slice(0, -1)) {
          await c.go(b, stop, run, 'empty')
          if (stop === 'shopping')
            c.attend()
          Object.assign(b, { mood: 'work', look: { x: 0, y: -0.2 } })
          b.cart!.load = stop === 'gold' || stop === 'examples' ? 'stack' : 'cards'
          c.show()
          await c.wait(480)
          b.mood = 'calm'
        }
        await c.go(b, 'desk', run)
        fx.pile = true
        b.cart = null
        c.show()
        await c.walk(b, this.L.homes.writer.x, run)
        await c.settle(b, true)
        Object.assign(b, { mood: 'work', act: 'type', pose: 'rest', look: { x: 0, y: 0.6 } })
        speak('desk')
      }
      let sent = 0
      const send = async () => {
        fx.sheet = true
        c.show()
        await c.wait(850)
        fx.sheet = false
        sent++
        on('draft')
        c.show()
      }
      // Черновиков за шаг бывает до пяти: каждый готовый лист летит в лоток, а Писатель печатает дальше
      const all = during(3400)
      all.catch(() => {})
      let done: LibraryDone | null = null
      while (!done) {
        for (; this.sheets; this.sheets--) {
          await send()
          await c.wait(400)
        }
        done = await c.until(Promise.race([all, new Promise<null>(resolve => (this.ring = () => resolve(null)))]))
      }
      // Вживую листов столько, сколько прибавилось в лотке; в макете — один
      const left = this.real ? this.sheets : 1
      this.sheets = 0
      if (done.fail && !sent && !left)
        return fail()
      Object.assign(b, { act: null, mood: sent || left ? 'happy' : 'calm' })
      speak(null)
      for (let i = 0; i < left; i++)
        await send()
      Object.assign(fx, { pile: false, list: false })
      this.worker = null
      c.show()
      await c.wait(900)
      Object.assign(b, this.manner('writer'))
      c.show()
      return
    }
    this.worker = null
    speak(null)
    this.goHome(b.id, c).catch(() => {})
  }

  /** Почта пришла: капсула в трубе, карточки встают на полку */
  async land(tube: LibraryPour, wait: (ms: number) => Promise<void>, on: (event: LibraryEvent) => void = () => {}, swap = tube === 'gsc') {
    const { fx } = this
    fx.mail[tube] = 'in'
    // «Запросы» меняются целиком: старые карточки улетают, новые встают
    if (swap) {
      this.burst('old')
      fx.swap = true
    }
    this.changed()
    await wait(620)
    this.burst(tube === 'gsc' ? 'phrases' : 'shopping')
    this.changed()
    await wait(420)
    fx.swap = false
    on(tube)
    this.changed()
  }

  /** План выполнен: Главный ставит последнюю галочку, все по местам и засыпают */
  async finish(): Promise<void> {
    const c = this.cue('main')
    this.cheers = true
    Object.assign(this.bots.main, { mood: 'happy', pose: 'vote', look: { x: 0.8, y: 0 } })
    c.show()
    await c.wait(1500)
    this.cheers = false
    this.idle = this.real?.rest ?? { ...this.idle, mode: 'done' }
    Object.assign(this.bots.main, this.manner('main'))
    c.show()
    while (LIBRARY_RESIDENTS.some(id => !this.bots[id].home && !this.stuck.has(id)))
      await c.wait(400)
  }

  /** «Гости»: Оценщик приносит слова или встречает платную капсулу, Описатель забирает слова, правила и эталоны, Дизайнер — из своей двери внизу — приносит фразы */
  async visit(kind: LibraryVisit, on: (event: LibraryEvent) => void = () => {}): Promise<void> {
    const { robot, route } = LIBRARY_VISITS[kind]
    const c = this.cue(robot)
    const { L, fx } = this
    const { run } = LIBRARY_SPEED
    const b = this.bots[robot]
    const own = kind === 'banners'
    const byLift = !own && !L.door
    const home = L.homes[robot]
    // У полки не спешит: облако надо успеть прочесть
    const stay = (ms: number) => c.wait(ms * this.pace)
    if (own)
      fx.studio = true
    else
      fx.door = !byLift
    this.worker = robot
    c.show()
    await c.wait(byLift ? 0 : 450)
    Object.assign(b, { shown: true, home: false, z: GAP, mood: 'calm', pose: 'rest', x: byLift ? L.lift.loaded : home.x, y: L.floor[home.floor ?? 1]!.y, floor: home.floor ?? 1, ms: 0, cart: { load: kind === 'words' || own ? 'cards' : 'empty', dx: byLift ? L.cart.lift : L.cart.walk } })
    c.show()
    await c.wait(120)
    for (const [i, stop] of route.entries()) {
      await c.go(b, stop, run)
      Object.assign(b, { mood: 'work', look: kind === 'paid' ? { x: -0.7, y: -0.5 } : { x: -0.4, y: 0 } })
      if (!i)
        this.say = { who: robot, at: stop }
      if (kind === 'words' || kind === 'banners') {
        c.show()
        await stay(600)
        b.cart!.load = 'empty'
        this.burst(kind)
        c.show()
        await stay(700)
        on(kind)
      }
      else if (kind === 'paid') {
        fx.mail.dfs = 'flow'
        c.show()
        await stay(1500)
        fx.mail.dfs = 'in'
        c.show()
        await stay(500)
        this.burst('demand')
        c.show()
        await stay(700)
        on('paid')
      }
      else {
        c.show()
        await stay(i ? 450 : 2300)
        b.cart!.load = stop === 'gold' ? 'stack' : 'cards'
        b.mood = 'calm'
        this.say = null
        c.show()
        await stay(250)
      }
    }
    if (kind !== 'describe') {
      b.mood = 'happy'
      c.show()
      await stay(1000)
      this.say = null
      b.mood = 'calm'
    }
    if (byLift) {
      await c.go(b, { floor: 1, x: L.lift.loaded }, run)
    }
    else if (own) {
      await c.go(b, { floor: 0, x: home.x }, run)
      fx.studio = false
    }
    else {
      await c.go(b, 'door', run)
      fx.door = false
    }
    b.shown = false
    this.worker = null
    c.show()
    await c.wait(400)
  }

  // ---------- за настоящей работой ----------

  private real: LibraryLive | null = null
  private ends: Partial<Record<TeamStepId, (done: LibraryDone) => void>> = {}
  private done: Partial<Record<TeamStepId, LibraryDone>> = {}
  /** Что было на начало дела; шёл ли тогда обход */
  private was: Partial<Record<LibraryJob, LibraryLive>> = {}
  /** Готовые листы, которые ещё не долетели до лотка; ring будит Писателя */
  private sheets = 0
  private ring = () => {}
  /** Остались там, где не вышло */
  private stuck = new Set<LibraryRobotId>()
  /** Обход играли — в конце Главный ставит галочку */
  private toured = false
  private cheers = false

  /** Раскладку сменили, вкладка проснулась: следующий follow() покажет всё сразу как есть */
  forget() {
    this.stop()
    this.real = null
  }

  /**
   * Сюда приходит всё, что меняется на самом деле. Роботы играют дела по одному;
   * настоящая работа ушла вперёд — ходят быстрее. still — без движения: просто
   * показать, у какой полки идёт работа.
   */
  follow(live: LibraryLive, still = false) {
    const before = this.real
    this.real = live
    const here = (id: LibraryJob) => !live.rest.away.includes(libraryRobotOf(id))
    if (still || !before) {
      const step = LIBRARY_STEP_IDS.find(id => live.busy[id] && here(id))
      if (!step)
        return this.rest(live.rest, still)
      // Открыли посреди шага — робот сразу у места работы
      this.idle = { ...live.rest, mode: 'tour' }
      this.place(step, still, this.tubes())
      this.was[step] = live
      if (still)
        Object.assign(this, { job: step, byHand: !live.round })
      else
        this.start(step, true)
      this.changed()
      return
    }
    if (live.marks.tray > before.marks.tray && (this.job === 'drafts' || this.later.includes('drafts'))) {
      this.sheets += live.marks.tray - before.marks.tray
      this.ring()
    }
    // Налив идёт, а нажали ещё и на вторую трубу
    if (this.job === 'pour') {
      for (const tube of POURS) {
        if (live.pour[tube] && !before.pour[tube])
          this.fx.mail[tube] = 'flow'
      }
    }
    for (const id of LIBRARY_STEP_IDS) {
      if (!live.busy[id] && before.busy[id]) {
        const done = this.outcome(id, before, live)
        const end = this.ends[id]
        delete this.ends[id]
        if (end)
          end(done)
        else
          this.done[id] = done
      }
    }
    for (const id of [...LIBRARY_STEP_IDS, ...LIBRARY_VISIT_IDS]) {
      if (live.busy[id] && !before.busy[id] && here(id) && !this.later.includes(id)) {
        this.later.push(id)
        this.was[id] = { ...before, round: live.round }
        if (!isLibraryVisit(id))
          delete this.done[id]
      }
    }
    if (this.job && !isLibraryVisit(this.job))
      this.pace = this.haste()
    this.next()
    this.changed()
  }

  private haste() {
    return LIBRARY_SPEED.pace + LIBRARY_SPEED.behind * Math.min(this.later.length, 2)
  }

  private tubes() {
    const pour = POURS.filter(t => this.real?.pour[t])
    return pour.length ? pour : POURS
  }

  /** Что вышло у шага — по тому, что поменялось в базе */
  private outcome(step: TeamStepId, before: LibraryLive, live: LibraryLive): LibraryDone {
    const was = (this.was[step] ?? before).marks
    const now = live.marks
    if (step === 'pour') {
      // После кнопки «Обновить» знания перечитываются в конце чистки: пошла чистка — почта пришла
      const swept = before.pour.gsc && live.busy.clean && !before.busy.clean
      return { mail: POURS.filter(t => now[t] !== was[t] || (t === 'gsc' && swept)) }
    }
    return {
      fail: !!live.fail[step],
      empty: step === 'clean' ? now.stops <= was.stops : step === 'results' ? now.examples <= was.examples : false,
    }
  }

  private start(job: LibraryJob, there = false) {
    const live = this.real!
    this.job = job
    this.byHand = !this.was[job]?.round
    this.idle = { ...live.rest, mode: 'tour' }
    this.pace = isLibraryVisit(job) ? this.L.guests : this.haste()
    const over = () => {
      this.job = null
      this.next()
    }
    if (isLibraryVisit(job)) {
      this.visit(job).then(over).catch(() => {})
      return
    }
    this.toured = true
    const work = live.busy[job]
      ? new Promise<LibraryDone>(resolve => (this.ends[job] = resolve))
      : Promise.resolve(this.done[job] ?? {})
    this.play(job, work, undefined, { there, pour: this.tubes() }).then(over).catch(() => {})
  }

  private next() {
    if (this.job)
      return
    const job = this.later.shift()
    if (job)
      this.start(job)
    else
      this.hush()
  }

  /** Дел больше нет: кто дома — спит, ждёт или показывает на рычаг; у кого сбой — стоит, где не вышло, и говорит почему */
  private hush() {
    const { rest } = this.real!
    this.idle = rest
    this.pace = 1
    const who = rest.mode === 'failed' && rest.failed && lives(rest.failed) ? rest.failed : null
    for (const id of [...this.stuck]) {
      if (id !== who && !this.bots[id].home)
        this.goHome(id).catch(() => {})
    }
    for (const id of LIBRARY_RESIDENTS) {
      if (this.bots[id].home && !(id === 'main' && this.cheers))
        Object.assign(this.bots[id], this.manner(id))
    }
    if (this.toured && rest.mode !== 'tour') {
      this.toured = false
      if (rest.mode === 'done' || rest.mode === 'waiting')
        this.finish().catch(() => {})
    }
    this.say = null
    if (who)
      this.confess(who)
    this.changed()
  }

  /** Идёт туда, где не вышло, и говорит, что случилось */
  private confess(who: keyof typeof POST) {
    const at = POST[who]
    const b = this.bots[who]
    const spot = at === 'main' || at === 'desk' ? null : this.L.stops[at]
    if (spot ? !b.walk && b.x === spot.x && b.floor === spot.floor : b.home) {
      this.stuck.add(who)
      this.say = { who, at }
      return
    }
    // Уже идёт
    if (this.stuck.has(who))
      return
    this.stuck.add(who)
    const c = this.cue(who)
    const come = async () => {
      if (b.home)
        Object.assign(b, { z: GAP, home: false, y: this.L.floor[1]!.y, ms: 260, ease: 'hop' })
      await c.go(b, spot ?? { floor: 1, x: this.L.homes[who].x }, LIBRARY_SPEED.walk)
      if (!spot)
        await c.settle(b)
      b.look = { x: 0, y: 0 }
      this.say = { who, at }
      c.show()
    }
    come().catch(() => {})
  }
}
