import type { TeamStepId, TeamStepStatus } from './aiAgentTeam'
import type { LibraryThingName, LibraryThingOptions } from './libraryArt'
import type { LibraryLayout, LibraryMode, LibraryRobotId, LibraryShelfId, LibraryTubeId } from './libraryScene'
import type { LibraryBot, LibraryStage } from './libraryStage'
import { LIBRARY_ROBOTS, LIBRARY_SHELF_IDS, LIBRARY_SHELVES, LIBRARY_STEP_IDS, LIBRARY_STEPS, LIBRARY_TUBES, libraryFill, libraryPath } from './libraryScene'
import { plural } from './restockOrder'

/*
 * «Библиотека Ухтышки» (Claude Design, 23.12.2026): что нарисовать сейчас.
 *
 * Чистая функция: раскладка + движок + данные → списки для разметки. Порядок в
 * списках постоянный, лишнее не удаляется, а гаснет: иначе переходы CSS сбились
 * бы. Размеры — строками с px, их одинаково понимают Vue и макет.
 */

/** Данные: всё, что на сайте приходит из базы */
export interface LibraryFacts {
  mode: LibraryMode
  counts: Record<LibraryShelfId, number>
  /** Фраз всего на «Спросе»: полка полна, когда у всех есть цифра */
  phrases: number
  /** Когда пришла почта: «сегодня, 05:12»; null — ещё не было. У DataForSEO вместо времени — сколько фраз с цифрой */
  mail: Record<'gsc' | 'merchant', string | null>
  /** Лампа свежести: 1 — почта сегодня, за неделю тускнеет (akFreshLevel) */
  lamp: { gsc: number, merchant: number }
  /** Ключа Search Console нет — труба закрыта */
  noKey: boolean
  plan: Record<TeamStepId, TeamStepStatus>
  /** Листов в лотке «На одобрение» */
  tray: number
  /** Сбой сегодня: красный сигнал у робота */
  failed: LibraryRobotId | null
  /** Главный, Счётчик и Проверяющий на совете */
  away: readonly LibraryRobotId[]
  /** Облако: что делает сейчас и что дальше */
  words: Partial<Record<LibraryRobotId, { now: string, next: string }>>
  /** Числа на корешках папок, даты на закладках и дата книги в руках у Проверяющего */
  numbers: readonly string[]
  dates: readonly string[]
  due: string
  /** Проверяющий рассмотрел книгу */
  verdict: { was: string, now: string } | null
  /** Какие числа только что поменялись: они «подпрыгнут» */
  pop?: readonly (LibraryShelfId | 'tray')[]
  /** Время Алматы */
  hour: number
  minute: number
}

/** На что навели: полка — видно, кто к ней ходит; робот — видно его полки */
export interface LibraryFocus {
  shelf: LibraryShelfId | null
  robot: LibraryRobotId | null
}

type Style = Record<string, string | number>
export interface LibraryPiece {
  key: string
  name: LibraryThingName
  w: number
  h: number
  options: LibraryThingOptions
  style: Style
  css: string
  /** Внутри едет ещё одно движение: качается книга, крутится рычаг */
  inner: string
}

const px = (v: number) => `${+v.toFixed(2)}px`
const EASE = { line: 'linear', lift: 'cubic-bezier(.45,.05,.35,1)', hop: 'cubic-bezier(.3,.8,.4,1)' }
const place = (x: number, y: number, w: number, h: number, z: number): Style => ({ left: px(x), top: px(y), width: px(w), height: px(h), zIndex: z })
const go = (x: number, y: number, ms: number, ease: keyof typeof EASE): Style => ({ transform: `translate(${px(x)}, ${px(y)})`, transition: ms ? `transform ${Math.round(ms)}ms ${EASE[ease]}, opacity .3s ease` : 'opacity .3s ease' })

/** Время суток для окна и света */
export function libraryTime(hour: number): 'morning' | 'day' | 'evening' | 'night' {
  return hour >= 5 && hour < 11 ? 'morning' : hour >= 11 && hour < 17 ? 'day' : hour >= 17 && hour < 22 ? 'evening' : 'night'
}

/** Неразрывные пробелы: тире, короткие предлоги, числа и названия в кавычках не рвутся по строкам */
export function libraryGlue(text: string): string {
  const short = /(^|[\s(])([виксуоа]|на|из|за|не|по|до|от) /gi
  return text
    .replace(/«[^»]{1,22}»/g, q => q.replace(/ /g, '\u00A0'))
    .replace(/ (—|–) /g, '\u00A0$1 ')
    // Дважды: в «до и после» пробел между предлогами общий
    .replace(short, '$1$2\u00A0')
    .replace(short, '$1$2\u00A0')
    .replace(/(\d) (?=\p{L})/gu, '$1\u00A0')
}

/** Сколько лежит на полке, словами — в заголовке панели */
const UNITS: Record<LibraryShelfId, readonly [string, string, string]> = {
  phrases: ['запрос', 'запроса', 'запросов'],
  shopping: ['товар', 'товара', 'товаров'],
  demand: ['фраза с цифрой', 'фразы с цифрой', 'фраз с цифрой'],
  words: ['слово', 'слова', 'слов'],
  rules: ['правило', 'правила', 'правил'],
  stops: ['запрос', 'запроса', 'запросов'],
  gold: ['текст', 'текста', 'текстов'],
  examples: ['текст', 'текста', 'текстов'],
  approved: ['текст', 'текста', 'текстов'],
  banners: ['фраза', 'фразы', 'фраз'],
}
/** «1 661 из 4 795»: фраз на бою — тысячи */
export const libraryOf = (n: number, all: number) => `${n.toLocaleString('ru-RU')} из ${all.toLocaleString('ru-RU')}`
/** Подпись DataForSEO. На телефоне она 88 px: пятизначные числа в одну строку не встают */
function demandLines(n: number, all: number, phone: boolean): string[] {
  if (phone && all >= 10_000)
    return [`${n.toLocaleString('ru-RU')} из`, `${all.toLocaleString('ru-RU')} фраз`]
  return [libraryOf(n, all), phone ? 'с цифрой' : 'фраз с цифрой']
}
export function libraryCount(id: LibraryShelfId, n: number): string {
  return `${n.toLocaleString('ru-RU')} ${plural(n, ...UNITS[id])}`
}

/** «28 ноября, 05:12» → «28 ноя, 05:12»: на телефоне подпись трубы шириной 88 px */
const shortDay = (when: string) => when.replace(/^(\d+ \p{Ll}{3})\p{Ll}+/u, '$1')

/** Имена роботов в рисунке из Claude Design */
export const LIBRARY_ROLE: Record<LibraryRobotId, string> = { main: 'chief', cleaner: 'cleaner', counter: 'demand', checker: 'checker', writer: 'author', assessor: 'valuer', describer: 'writer', designer: 'designer' }
const CAST = ['main', 'cleaner', 'counter', 'checker', 'writer', 'assessor', 'describer', 'designer'] as const satisfies readonly LibraryRobotId[]

/** up — во сколько раз увеличить мелкий текст, если сцена меньше 1062 px: он не должен стать мельче 12 px */
export function libraryView(L: LibraryLayout, stage: LibraryStage, facts: LibraryFacts, focus: LibraryFocus, up = 1) {
  const phone = L.id === 'phone'
  const { fx, bots, say } = stage
  const { mode, counts } = facts
  const loading = mode === 'loading'
  const time = libraryTime(facts.hour)
  const dim = mode === 'done' && (time === 'evening' || time === 'night')
  const floorY = (b: LibraryBot) => L.floor[b.floor]!.y

  // ---------- вещи ----------

  const pieces: LibraryPiece[] = []
  const add = (key: string, name: LibraryThingName, x: number, y: number, w: number, h: number, z: number, options: LibraryThingOptions = {}, art: readonly [number, number] = [w, h], more: { style?: Style, css?: string, inner?: string } = {}) =>
    pieces.push({ key, name, w: art[0], h: art[1], options, style: { ...place(x, y, w, h, z), ...more.style }, css: more.css ?? '', inner: more.inner ?? '' })
  /** Вещь в обычном размере рисунка */
  const small = (key: string, name: LibraryThingName, x: number, y: number, w: number, h: number, z: number, options: LibraryThingOptions = {}, more: { style?: Style, css?: string, inner?: string } = {}) =>
    add(key, name, x, y, w * L.k, h * L.k, z, options, [w, h], more)
  const show = (on: boolean): Style => ({ opacity: on ? 1 : 0 })

  add('studio', 'cellar', ...L.studio.room, 0)
  add('house', 'house', 0, 0, L.w, L.h, 0, { house: L.house })
  add('window', 'window', ...L.window, 2, { time }, [L.window[2] / L.k, L.window[3] / L.k])
  small('clock', 'clock', ...L.clock, 42, 42, 2, { hour: facts.hour, minute: facts.minute })
  for (const [i, [name, x, y, w, h, z, options, art]] of L.things.entries())
    add(`thing-${i}`, name, x, y, w, h, z, options, art ?? (phone ? [w / L.k, h / L.k] : [w, h]))

  // Полки: сколько на них лежит, видно сразу
  for (const id of LIBRARY_SHELF_IDS) {
    const s = L.shelves[id]
    const n = counts[id] - (id === 'approved' && fx.taken ? 1 : 0)
    if (loading)
      add(`shelf-${id}`, 'ghost', s.x, s.y + (id === 'rules' ? s.h * 0.1 : 0), s.w, s.h * (id === 'rules' ? 0.9 : 1), 10, {}, [s.art[0], s.art[1] * (id === 'rules' ? 0.9 : 1)], { css: 'lb-wait' })
    else
      add(`shelf-${id}`, id, s.x, s.y, s.w, s.h, 10, { fill: libraryFill(id, n, facts.phrases) * (id === 'phrases' && fx.swap ? 0.45 : 1), n, lite: phone, ...(up > 1 ? { up } : {}), ...(id === 'demand' ? { numbers: facts.numbers } : id === 'approved' ? { dates: facts.dates } : {}) }, s.art)
  }
  const stops = L.shelves.stops
  small('lock-bow', 'lockBow', ...L.lock, 22, 32, 11, {}, { style: show(!loading), css: `lb-ease${fx.locked ? '' : ' lb-open'}` })
  small('lock-body', 'lockBody', ...L.lock, 22, 32, 11, {}, { style: show(!loading) })

  // Почта: стекло, капсула внутри, блик; облако — среди мебели
  for (const [id, t] of Object.entries(L.tubes) as [LibraryTubeId, typeof L.tubes.gsc][]) {
    const closed = id === 'gsc' && facts.noKey
    const w = 26 * L.k
    const x = t.dir > 0 ? t.x - 9 * L.k : t.x - 17 * L.k
    const art = [26, t.h / L.k] as const
    const came = id === 'dfs' ? counts.demand > 0 : !!facts.mail[id]
    const state = closed || loading || (!came && fx.mail[id] === 'in') ? 'gone' : fx.mail[id]
    add(`tube-${id}`, 'tube', x, t.y, w, t.h, 6, { dir: t.dir, part: 'glass' }, art)
    small(`capsule-${id}`, 'capsule', t.x - 6.5 * L.k, t.capsule, 13, 29, 7, { tone: LIBRARY_TUBES[id].tone }, { css: `lb-capsule lb-capsule-${state}`, style: { '--drop': px(t.y - t.capsule - 14 * L.k) } })
    add(`shine-${id}`, 'tube', x, t.y, w, t.h, 8, { dir: t.dir, part: 'shine' }, art)
    small(`flap-${id}`, 'flap', t.x - 15 * L.k, t.flap, 30, 16, 9, {}, { style: show(closed) })
  }

  // Лифт
  const { cabin } = L.lift
  add('cabin', 'cabin', cabin.x, 0, cabin.w, cabin.h, 9, {}, cabin.art, { style: go(0, stage.cabin.y - cabin.sill, stage.cabin.ms, 'lift') })

  // Зал: дверь, рычаг, кресла, лоток, бумаги на столе
  if (L.door) {
    small('doorway', 'doorway', ...L.door, 72, 116, 10)
    small('door-leaf', 'doorLeaf', ...L.door, 72, 116, 12, {}, { css: `lb-leaf${fx.door ? ' lb-open' : ''}` })
  }
  // Мастерская внизу: своя дверь, оттуда приходит Дизайнер
  small('studio-way', 'doorway', ...L.studio.door, 72, 116, 10)
  small('studio-leaf', 'doorLeaf', ...L.studio.door, 72, 116, 12, { tone: ['#A9D3F5', '#7FB6E6', '#C9E3F9'] }, { css: `lb-leaf${fx.studio ? ' lb-open' : ''}` })
  small('lever-arm', 'leverArm', ...L.lever, 30, 38, 23, {}, { css: `lb-lever${fx.lever ? ' lb-open' : ''}` })
  small('lever-box', 'leverBox', ...L.lever, 30, 38, 23)
  const seats = Object.entries(L.chairs) as [LibraryRobotId, { x: number, y: number, w: number, h: number, tone: readonly [string, string, string] }][]
  for (const [id, c] of seats) {
    add(`back-${id}`, 'chairBack', c.x, c.y, c.w, c.h, 12, { tone: c.tone }, [90, 97])
    add(`front-${id}`, 'chairFront', c.x, c.y, c.w, c.h, 24, { tone: c.tone }, [90, 97])
  }
  small('stool', 'stool', ...L.stool, 52, 66, 20, {}, { style: show(facts.away.includes('main')) })
  add('tray', 'tray', L.tray.x, L.tray.y, L.tray.w, L.tray.h, 20, { n: loading ? 0 : facts.tray }, L.tray.art)
  small('desk-list', 'list', L.onDesk[0] - 2, L.onDesk[1] - 12, 26, 32, 23, {}, { style: show(fx.list) })
  small('desk-pile', 'pile', L.onDesk[0] - 6, L.onDesk[1], 36, 17, 25, {}, { style: show(fx.pile) })

  // Тележки: у каждого своя, стоит слева от робота, ручкой к нему
  for (const id of CAST) {
    const b = bots[id]
    const dx = b.cart?.dx ?? L.cart.walk
    add(`cart-${id}`, 'cart', 0, 0, L.cart.w, L.cart.h, 35, { load: b.cart?.load ?? 'empty' }, [58, 50], { style: { ...go(b.x + dx, floorY(b) - L.cart.h + 1, b.ms, b.ease), ...show(!!b.cart && b.shown) } })
  }

  // Работа по кругу: бумажки прыгают из-под метлы, книгу качают в руках
  const at = (id: LibraryRobotId, dx: number, dy: number) => [bots[id].x + dx * L.robot.w, floorY(bots[id]) - dy * L.robot.h] as const
  const sweeping = bots.cleaner.act === 'sweep'
  small('litter', 'litter', at('cleaner', -0.735, 0)[0], floorY(bots.cleaner) - 12 * L.k, 24, 14, 33, {}, { style: show(sweeping) })
  for (let i = 0; i < 3; i++)
    small(`hop-${i}`, 'crumple', at('cleaner', -0.6, 0)[0], floorY(bots.cleaner) - 13 * L.k, 14, 14, 36, { n: 7 + i * 3 }, { style: { ...show(sweeping), animationDelay: `${i * -0.5}s` }, css: sweeping ? 'lb-hop-in' : '' })
  const checking = bots.checker.act === 'check'
  small('in-hand', 'datedBook', at('checker', -1.06, 0)[0], floorY(bots.checker) - 92 * L.k, 26, 50, 36, { dates: [phone ? '' : facts.due], ...(up > 1 ? { up } : {}) }, { style: show(checking), inner: checking ? 'lb-rock' : '' })

  // Вспышки: карточки, бумажки и книги летят на полку
  const burst = (key: string, at: keyof typeof fx.burst, name: LibraryThingName, w: number, h: number, options: LibraryThingOptions, from: readonly [number, number], paths: readonly (readonly [number, number])[], css = 'lb-fly', zoom = 1) => {
    const n = fx.burst[at] ?? 0
    for (const [i, [dx, dy]] of paths.entries())
      add(`${key}-${i}-${n}`, name, from[0], from[1], w * zoom * L.k, h * zoom * L.k, 38, { ...options, n: (options.n ?? 4) + i }, [w, h], { css: n ? css : 'lb-off', style: { '--dx': px(dx * L.k), '--dy': px(dy * L.k), 'animationDelay': `${i * 0.09}s` } })
  }
  const mouth = (id: LibraryTubeId) => {
    const t = L.tubes[id]
    return [t.x + t.dir * 14 * L.k - 8 * L.k, t.y + t.h - 16 * L.k] as const
  }
  const p = L.shelves.phrases
  burst('new-phrases', 'phrases', 'card', 16, 13, { tone: LIBRARY_TUBES.gsc.tone }, mouth('gsc'), [[34, -44], [66, -16], [48, 18], [98, -36], [124, -4], [84, 26]], 'lb-fly', 1.3)
  burst('old-phrases', 'old', 'card', 16, 13, { tone: ['#C493DE', '#A97CC6', '#E9D8F4'] }, [p.x + p.w * 0.46, p.y + p.h * 0.4], [[-62, -58], [-22, -74], [18, -78], [58, -66], [92, -46]], 'lb-fly lb-fly-out', 1.3)
  burst('new-shopping', 'shopping', 'card', 16, 13, { tone: LIBRARY_TUBES.merchant.tone }, mouth('merchant'), phone ? [[34, -44], [66, -16], [48, 18], [92, -30]] : [[-48, -42], [-88, -12], [-62, 20], [-124, -34], [-140, 6]], 'lb-fly', 1.3)
  burst('new-demand', 'demand', 'card', 16, 13, { tone: LIBRARY_TUBES.dfs.tone }, mouth('dfs'), phone ? [[34, -44], [66, -16], [48, 18], [92, -30]] : [[-48, -42], [-88, -12], [-62, 20], [-124, -34]], 'lb-fly', 1.3)
  const drop = (id: LibraryRobotId) => [bots[id].x + (bots[id].cart?.dx ?? L.cart.stand) + 20 * L.k, floorY(bots[id]) - 56 * L.k] as const
  burst('to-stops', 'stops', 'crumple', 14, 14, { n: 5 }, drop('cleaner'), [[stops.w / L.k * 0.02 - 30, -26], [-6, -34], [22, -30], [44, -20], [8, -14]])
  burst('to-words', 'words', 'card', 16, 13, { tone: ['#A584D2', '#8362B3', '#E4D8F5'] }, drop('assessor'), [[26, -56], [60, -42], [96, -54]], 'lb-fly', 1.3)
  burst('to-banners', 'banners', 'card', 16, 13, { tone: ['#63B3F5', '#2F7FD0', '#C6E2FB'] }, drop('designer'), [[40, -40], [72, -52], [108, -46], [146, -38]], 'lb-fly', 1.3)
  const e = L.shelves.examples
  const slot = [e.x + (11 + 2 * 22.4) * (e.w / e.art[0]), e.y + 23 * (e.h / e.art[1])] as const
  const [cx, cy] = drop('checker')
  burst('to-examples', 'examples', 'exampleBook', 22, 47, {}, [cx, cy - 10 * L.k], [[(slot[0] - cx) / L.k, (slot[1] - cy) / L.k + 10]], 'lb-fly lb-land')
  const [lx, ly] = drop('counter')
  burst('to-desk', 'desk', 'list', 26, 32, {}, [lx, ly - 8 * L.k], [[(L.onDesk[0] - 2 - lx) / L.k, (L.onDesk[1] - 4 - ly) / L.k]], 'lb-fly lb-land')

  // ---------- роботы ----------

  const cast = CAST.map((id) => {
    const b = bots[id]
    const off = loading || !b.shown || facts.away.includes(id)
    const speaks = say?.who === id
    const failed = facts.failed === id
    return {
      id,
      who: LIBRARY_ROLE[id],
      name: LIBRARY_ROBOTS[id].name,
      // Сбой в журнале сегодня — только лампочка; состояние «Сбой» — ещё и лицо
      mood: failed && mode === 'failed' ? 'think' as const : b.mood,
      pose: b.pose,
      move: b.walk ? 'hop' : '',
      look: b.look,
      failed,
      halo: speaks && !b.walk,
      act: b.act ? `lb-act-${b.act}` : b.walk && b.fast ? 'lb-quick' : '',
      style: { ...place(0, 0, L.robot.w, L.robot.h, b.z), ...go(b.x - L.robot.w / 2, b.y - L.robot.h + 1, b.ms, b.ease), ...show(!off), pointerEvents: off ? 'none' : 'auto' } as Style,
      hidden: off,
      tag: {
        css: `lb-name${stage.worker === id ? ' lb-name-on' : ''}`,
        // На телефоне имя — только у того, кто работает: у спящих оно в карточке
        // По залу идёт без таблички: иначе она наезжает на имена спящих. Кто на совете — видно по табличке под пустым стулом
        style: { ...go(Math.min(L.w - LIBRARY_ROBOTS[id].half - 4, Math.max(LIBRARY_ROBOTS[id].half + 4, b.x)), b.home ? L.homes[id].name : floorY(b) + (b.floor === 1 ? 0 : phone ? 7 : 9), b.ms, b.ease), ...show(phone ? !off && stage.worker === id : (!off && !(b.walk && b.floor === 1)) || (facts.away.includes(id) && !loading)) } as Style,
      },
    }
  })

  // ---------- подписи ----------

  const plates = LIBRARY_SHELF_IDS.map((id) => {
    const s = L.shelves[id]
    const info = LIBRARY_SHELVES[id]
    return { id, lines: phone ? info.short : [info.title], n: loading ? '' : counts[id].toLocaleString('ru-RU'), style: { left: px(s.plate[0]), top: px(s.plate[1]) } as Style, pop: facts.pop?.includes(id) ? 'lb-pop' : '' }
  })
  const tray = { lines: ['На одобрение'], n: loading ? '' : String(facts.tray), style: { left: px(L.tray.plate[0]), top: px(L.tray.plate[1]) } as Style, lit: mode === 'waiting', pop: facts.pop?.includes('tray') ? 'lb-pop' : '', glow: place(L.tray.x - 34 * L.k, L.tray.y - 44 * L.k, L.tray.w + 68 * L.k, L.tray.h + 72 * L.k, 19), hit: place(L.tray.x - 2, L.tray.y - 12, L.tray.w + 4, L.tray.h + 10, 30) }
  const tags = (Object.entries(L.tubes) as [LibraryTubeId, typeof L.tubes.gsc][]).map(([id, t]) => {
    const closed = id === 'gsc' && facts.noKey
    const info = LIBRARY_TUBES[id]
    const text = closed
      ? ['Нужен ключ', ...(phone ? [] : ['Search Console'])]
      : id === 'dfs'
        ? (counts.demand ? demandLines(counts.demand, facts.phrases, phone) : ['цифр ещё нет'])
        : facts.mail[id] ? [phone ? shortDay(facts.mail[id]) : facts.mail[id]] : [phone ? 'ещё не было' : 'почты ещё не было']
    return {
      id,
      closed,
      name: phone ? info.short : [info.title],
      text: loading ? [] : phone ? text : [text.join(' ')],
      lamp: id === 'dfs' || closed || loading ? null : facts.mail[id] ? facts.lamp[id] : 0,
      style: { top: px(t.tag.y), height: px(t.tag.h), ...(t.tag.right ? { right: px(L.w - t.tag.x) } : { left: px(t.tag.x) }), ...(t.tag.w ? { width: px(t.tag.w) } : {}) } as Style,
    }
  })
  const signs = L.signs.map(s => ({ text: s.text, css: `lb-sign${s.size ? ' lb-sign-big' : s.tight ? ' lb-sign-tight' : ''}`, style: { left: px(s.x), top: px(s.y), ...(s.size ? { fontSize: px(s.size), lineHeight: px(s.size + 4.5) } : {}) } as Style }))

  // ---------- доска, облако ----------

  const plan = LIBRARY_STEP_IDS.map((id) => {
    const status = loading ? 'wait' : facts.plan[id]
    return { id, text: LIBRARY_STEPS[id].title, status, css: `lb-row lb-row-${loading ? 'ghost' : status}` }
  })
  const allDone = !loading && LIBRARY_STEP_IDS.every(id => facts.plan[id] === 'done' || facts.plan[id] === 'skip')
  const words = say ? facts.words[say.who] : null
  const spot = say ? L.say[say.at] : null
  const bubble = {
    shown: !!(words && spot),
    now: libraryGlue(words?.now ?? ''),
    next: libraryGlue(words?.next ?? ''),
    verdict: fx.verdict && say?.who === 'checker' ? facts.verdict : null,
    side: spot?.side ?? 'right',
    style: spot ? { left: px(spot.x), top: px(spot.y), width: px(spot.w) } as Style : {},
    tail: { top: px((spot?.tail ?? 40)) } as Style,
    key: say ? `${say.who}-${say.at}` : 'none',
  }

  // Вечером темнее: полумрак и светлые пятна у ламп — один слой на этаж, он множится на рисунок
  const [left, right] = L.house.room
  const shade = time === 'night' ? '#AAA4D6' : '#C3BCE2'
  const pool = (x: number, y: number, rx: number, ry: number) => `radial-gradient(ellipse ${px(rx)} ${px(ry)} at ${px(x)} ${px(y)}, #FFF8E6, rgba(255, 246, 222, .7) 45%, rgba(255, 242, 212, 0))`
  const last = L.house.floors.length - 1
  const dusk = dim
    ? [
        ...L.house.floors.map(([top, bottom], i): Style => ({ left: px(left), top: px(top), width: px(right - left), height: px(bottom - top), background: [...(i === last ? L.lights.map(([x, y, rx, ry]) => pool(x - left, y - top, rx, ry)) : []), shade].join(', ') })),
        { left: px(right), top: px(L.house.floors[0]![0]), width: px(L.house.shaft[1] - right), height: px(L.house.floors[last]![1] - L.house.floors[0]![0]), background: [pool((L.house.shaft[0] + L.house.shaft[1]) / 2 - right, stage.cabin.y - L.house.floors[0]![0] - L.lift.cabin.h * 0.5, L.lift.cabin.w * 0.6, L.lift.cabin.h * 0.62), shade].join(', ') } as Style,
      ]
    : []

  if (dim)
    dusk.push({ left: px(L.studio.room[0]), top: px(L.studio.room[1] + 5), width: px(L.studio.room[2]), height: px(L.studio.room[3] - 11), background: shade })

  // ---------- на что навели ----------

  const lit = focus.shelf ? [focus.shelf] : focus.robot ? LIBRARY_ROBOTS[focus.robot].shelves : []
  const walkers = (Object.keys(LIBRARY_ROBOTS) as LibraryRobotId[]).filter(id => id !== 'main' && (focus.shelf ? LIBRARY_ROBOTS[id].shelves.includes(focus.shelf) : focus.robot === id))
  const paths = walkers.flatMap((id, i) => lit.map(shelf => ({ key: `${id}-${shelf}`, color: LIBRARY_ROBOTS[id].color, ...libraryPath(L, id, shelf, i) })))
  const frames = lit.map((id) => {
    const s = L.shelves[id]
    const colors = focus.shelf ? walkers.map(w => LIBRARY_ROBOTS[w].color) : [LIBRARY_ROBOTS[focus.robot!].color]
    return { key: id, style: { ...place(s.x - 5, s.y - 3, s.w + 10, s.h + 4, 13), borderColor: colors[0] ?? '#F2A91E' } as Style }
  })

  // ---------- что можно нажать ----------

  const hits = {
    shelves: LIBRARY_SHELF_IDS.map((id) => {
      const s = L.shelves[id]
      const top = L.floor[s.floor]!.top + 3
      return { id, label: `${LIBRARY_SHELVES[id].title}: ${counts[id].toLocaleString('ru-RU')}. Открыть полку`, style: place(phone ? s.plate[0] - 44 : s.x - 4, top, phone ? 88 : s.w + 8, L.floor[s.floor]!.y - top, 30) }
    }),
    tubes: tags.map(t => ({ id: t.id, label: `${LIBRARY_TUBES[t.id].title}: ${t.text.join(' ')}. Открыть карточку` })),
    robots: cast.filter(b => !b.hidden).map(b => ({ id: b.id, label: `${b.name}: три последних дела` })),
  }

  return {
    pieces,
    cast,
    plates,
    tray,
    tags,
    signs,
    plan,
    planTitle: allDone ? 'План выполнен' : 'План на сегодня',
    planStyle: L.plan ? { left: px(L.plan.x), top: px(L.plan.y), width: px(L.plan.w) } as Style : null,
    bubble,
    paths,
    frames,
    hits,
    counting: { shown: bots.counter.act === 'count', style: { '--run': px((Math.floor((L.shelves.demand.art[0] - 14) / 17.2) - 1) * 17.2 * L.shelves.demand.w / L.shelves.demand.art[0]), ...place(L.shelves.demand.x + 7 * (L.shelves.demand.w / L.shelves.demand.art[0]), L.shelves.demand.y + 25 * (L.shelves.demand.h / L.shelves.demand.art[1]), 17.4 * (L.shelves.demand.w / L.shelves.demand.art[0]), 55 * (L.shelves.demand.h / L.shelves.demand.art[1]), 12) } },
    draft: { typing: bots.writer.act === 'type', fly: fx.sheet, style: { 'left': px(L.typing[0]), 'top': px(L.typing[1]), '--dx': px(L.tray.x + L.tray.w / 2 - L.typing[0] - 13 * L.k), '--dy': px(L.tray.y - L.typing[1] - 6 * L.k) } as Style },
    empty: loading
      ? []
      : LIBRARY_SHELF_IDS.filter(id => !counts[id]).map((id) => {
          const s = L.shelves[id]
          return { id, style: { left: px(s.x + s.w / 2), top: px(s.y + s.h * (phone ? 0.52 : 0.31)) } as Style }
        }),
    away: facts.away.map((id, i) => {
      const y = L.floor[1]!.y - (id === 'main' ? 62 : 46) * L.k
      // На телефоне стулья тесно: табличка в две строки, соседние — на разной высоте
      return { id, text: phone ? 'На\nсовете' : 'На совете', style: { left: px(L.homes[id].x), top: px(phone ? y - (i % 2 ? 10 : 0) - 2 : y) } as Style }
    }),
    dusk,
    time,
    loading,
    size: { width: px(L.w), height: px(L.h) } as Style,
  }
}
export type LibraryViewModel = ReturnType<typeof libraryView>
