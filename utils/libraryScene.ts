import type { TeamRobotId, TeamStepId } from './aiAgentTeam'
import type { BuyAgentId } from './buyTeam'
import type { LibraryHouse, LibraryThingName, LibraryThingOptions } from './libraryArt'

/*
 * «Библиотека Ухтышки» (Claude Design, 23.12.2026): кто где стоит и куда ходит.
 *
 * Всё числами, в пикселях от левого верхнего угла сцены. Сцен две: компьютер
 * 1062 × 620 (на больших экранах увеличивается целиком, до 1368) и телефон
 * 358 × 672. Имена роботов и шагов — те же, что в utils/aiAgentTeam.ts.
 */

export type LibraryShelfId = 'phrases' | 'shopping' | 'demand' | 'words' | 'rules' | 'stops' | 'gold' | 'examples' | 'approved' | 'banners'
export type LibraryTubeId = 'gsc' | 'merchant' | 'dfs'
/** Живут в библиотеке — Главный и четверо обхода; Оценщик, Описатель и Дизайнер приходят в гости */
export type LibraryRobotId = TeamRobotId | Exclude<BuyAgentId, 'reader'> | 'designer'
/** Где робот останавливается: у полки, у платной трубы, у стола Писателя, у двери */
export type LibraryStop = LibraryShelfId | 'paid' | 'desk' | 'door'
/** Гости: Оценщик несёт слова или встречает платную капсулу, Описатель забирает слова, правила и эталоны, Дизайнер приносит фразы */
export type LibraryVisit = 'words' | 'paid' | 'describe' | 'banners'
/** Дело: шаг обхода или визит гостя. На сцене всегда идёт одно */
export type LibraryJob = TeamStepId | LibraryVisit
/** Состояние библиотеки: пилюля и строка вверху */
export type LibraryMode = 'tour' | 'guests' | 'done' | 'waiting' | 'failed' | 'council' | 'first' | 'loading'
export type LibraryTone = readonly [string, string, string]

/** Скорость, пикселей сцены в секунду */
export const LIBRARY_SPEED = {
  /** Домой, после работы */
  walk: 80,
  /** К работе */
  run: 170,
  /** Лифт: два этажа — около полутора секунд */
  lift: 230,
  /** Всё вместе — в 1,35 раза быстрее: тогда весь обход укладывается в минуту с небольшим */
  pace: 1.35,
  /** …и ещё на столько за каждое дело, на которое настоящая работа ушла вперёд, до двух */
  behind: 0.5,
}

// ---------- полки, трубы, роботы ----------

export interface LibraryShelfInfo {
  title: string
  /** Табличка на телефоне — в две строки */
  short: readonly string[]
  /** Что здесь лежит */
  what: string
  /** Кто приносит и кто берёт: роботы и слова рядом */
  bring: { who: readonly LibraryRobotId[], text: string }
  take: { who: readonly LibraryRobotId[], text: string }
}
export const LIBRARY_SHELVES: Record<LibraryShelfId, LibraryShelfInfo> = {
  phrases: {
    title: 'Запросы из Google',
    short: ['Запросы', 'из Google'],
    what: 'По каким словам Google показывал наш сайт за 3 месяца. С новой почтой карточки меняются целиком.',
    bring: { who: ['main'], text: 'Главный — почтой Search Console, раз в сутки' },
    take: { who: ['cleaner', 'writer'], text: 'Чистильщик и Писатель' },
  },
  shopping: {
    title: 'Товары в «Покупках»',
    short: ['Товары в', '«Покупках»'],
    what: 'Сколько раз Google показал каждый товар в «Покупках» и сколько раз по нему нажали.',
    bring: { who: ['main'], text: 'Главный — почтой Merchant Center, раз в сутки' },
    take: { who: ['writer'], text: 'Писатель' },
  },
  demand: {
    title: 'Цифры спроса',
    short: ['Цифры', 'спроса'],
    what: 'Сколько раз в месяц это ищут по всему Казахстану.',
    bring: { who: ['assessor'], text: 'Оценщик — про новинки, раз в день; остальное — ваша кнопка на «Спросе»' },
    take: { who: ['counter'], text: 'Счётчик спроса' },
  },
  words: {
    title: 'Как ищут покупатели',
    short: ['Как ищут', 'покупатели'],
    what: 'Какими словами люди называют игрушки. Копится, ничего не стирается.',
    bring: { who: ['assessor'], text: 'Оценщик' },
    take: { who: ['describer'], text: 'Описатель' },
  },
  rules: {
    title: 'Ваши правила',
    short: ['Ваши', 'правила'],
    what: 'Как писать тексты. Эти правила пишете только вы, роботы выполняют их в каждом тексте.',
    bring: { who: [], text: 'Вы' },
    take: { who: ['writer', 'describer'], text: 'Писатель и Описатель' },
  },
  stops: {
    title: 'Не использовать',
    short: ['Не', 'использовать'],
    what: 'Мусор и чужие магазины: такие запросы роботы не видят. Любой можно вернуть.',
    bring: { who: ['cleaner'], text: 'Чистильщик — после каждой почты; вы — кнопкой у запроса' },
    take: { who: [], text: 'Никто, шкаф заперт' },
  },
  gold: {
    title: 'Золотые эталоны',
    short: ['Золотые', 'эталоны'],
    what: 'Тексты, которые вы отметили как лучшие.',
    bring: { who: [], text: 'Вы — отметкой «В эталоны»' },
    take: { who: ['writer', 'describer'], text: 'Писатель и Описатель' },
  },
  examples: {
    title: 'Образцы',
    short: ['Образцы'],
    what: 'Тексты, которые подняли страницу в Google.',
    bring: { who: ['checker'], text: 'Проверяющий — если страница поднялась' },
    take: { who: ['writer'], text: 'Писатель' },
  },
  approved: {
    title: 'Одобренные тексты',
    short: ['Одобренные', 'тексты'],
    what: 'Тексты, которые вы одобрили. Стоят 4 недели, потом их проверяют.',
    bring: { who: [], text: 'Вы — кнопкой «Одобрить»' },
    take: { who: ['checker'], text: 'Проверяющий' },
  },
  banners: {
    title: 'Фразы для баннеров',
    short: ['Фразы для', 'баннеров'],
    what: 'По ней учится робот «Дизайнер». Чужую фразу он не повторяет — берёт только приём.',
    bring: { who: ['designer'], text: 'Дизайнер — из магазинов; вы — снимком чужого баннера' },
    take: { who: ['designer'], text: 'Дизайнер — когда придумывает баннер' },
  },
}
export const LIBRARY_SHELF_IDS = Object.keys(LIBRARY_SHELVES) as LibraryShelfId[]

export const LIBRARY_TUBES: Record<LibraryTubeId, { title: string, short: readonly string[], shelf: LibraryShelfId, what: string, tone: LibraryTone }> = {
  gsc: {
    title: 'Search Console',
    short: ['Search', 'Console'],
    shelf: 'phrases',
    what: 'Как Google уже показывал наш сайт: по каким словам, сколько раз и на каком месте. Бесплатно, приходит само раз в сутки.',
    tone: ['#57B6EA', '#3C97CB', '#CFE8F7'],
  },
  merchant: {
    title: 'Merchant Center',
    short: ['Merchant', 'Center'],
    shelf: 'shopping',
    what: 'Сколько раз Google показал каждый товар в «Покупках» и сколько раз по нему нажали. Бесплатно, приходит само раз в сутки.',
    tone: ['#5CC48F', '#3FA473', '#D3F2DF'],
  },
  dfs: {
    title: 'DataForSEO',
    short: ['DataForSEO'],
    shelf: 'demand',
    what: 'Сколько раз в месяц ищут фразу по всему Казахстану. Платно: про новинки раз в день спрашивает Оценщик, остальное — когда вы сами нажмёте кнопку на «Спросе».',
    tone: ['#F2B63C', '#D0922A', '#FFF0C8'],
  },
}

export interface LibraryRobotInfo {
  name: string
  job: string
  /** Половина таблички с именем, 12 px: чтобы у стены она не уходила за край */
  half: number
  /** Цвет дорожки и рамки полки */
  color: string
  /** Полки, к которым ходит, — по порядку */
  shelves: readonly LibraryShelfId[]
}
export const LIBRARY_ROBOTS: Record<LibraryRobotId, LibraryRobotInfo> = {
  main: { name: 'Главный', half: 32, job: 'Принимает почту и по очереди будит остальных', color: '#F2A91E', shelves: ['phrases', 'shopping'] },
  cleaner: { name: 'Чистильщик', half: 45, job: 'Убирает мусор из запросов', color: '#7C8CA8', shelves: ['phrases', 'stops'] },
  counter: { name: 'Счётчик спроса', half: 56, job: 'Считает, что ищут чаще', color: '#8C74F0', shelves: ['demand'] },
  checker: { name: 'Проверяющий', half: 52, job: 'Смотрит, поднялась ли страница', color: '#2BB1BA', shelves: ['approved', 'examples'] },
  writer: { name: 'Писатель', half: 36, job: 'Пишет черновики текстов', color: '#B04FA0', shelves: ['shopping', 'phrases', 'rules', 'gold', 'examples'] },
  assessor: { name: 'Оценщик', half: 36, job: 'Узнаёт, ищут ли новинки', color: '#86B428', shelves: ['words', 'demand'] },
  describer: { name: 'Описатель', half: 41, job: 'Пишет тексты по вашей кнопке', color: '#B97F50', shelves: ['words', 'rules', 'gold'] },
  designer: { name: 'Дизайнер', half: 38, job: 'Придумывает баннеры', color: '#3F97E8', shelves: ['banners'] },
}
/** Дома всегда; остальные роботы здесь гости */
export const LIBRARY_RESIDENTS = ['main', 'cleaner', 'counter', 'checker', 'writer'] as const satisfies readonly LibraryRobotId[]

/** Шаги обхода: кто идёт, где работает и куда относит */
export const LIBRARY_STEPS: Record<TeamStepId, { title: string, robot: LibraryRobotId, route: readonly LibraryStop[] }> = {
  pour: { title: 'Налить свежее из Google', robot: 'main', route: [] },
  clean: { title: 'Почистить новые запросы', robot: 'cleaner', route: ['phrases', 'stops'] },
  demand: { title: 'Пересчитать спрос', robot: 'counter', route: ['demand', 'desk'] },
  results: { title: 'Проверить итоги', robot: 'checker', route: ['approved', 'examples'] },
  drafts: { title: 'Написать черновики', robot: 'writer', route: ['shopping', 'phrases', 'rules', 'gold', 'examples', 'desk'] },
}
export const LIBRARY_STEP_IDS = Object.keys(LIBRARY_STEPS) as TeamStepId[]

/** Гости из «Умного закупа»: приходят через дверь, на телефоне — на лифте. Дизайнер — через свою дверь, внизу */
export const LIBRARY_VISITS: Record<LibraryVisit, { robot: LibraryRobotId, route: readonly LibraryStop[] }> = {
  words: { robot: 'assessor', route: ['words'] },
  paid: { robot: 'assessor', route: ['paid'] },
  describe: { robot: 'describer', route: ['words', 'rules', 'gold'] },
  banners: { robot: 'designer', route: ['banners'] },
}
export const LIBRARY_VISIT_IDS = Object.keys(LIBRARY_VISITS) as LibraryVisit[]
export const isLibraryVisit = (job: LibraryJob): job is LibraryVisit => job in LIBRARY_VISITS
export const libraryRobotOf = (job: LibraryJob): LibraryRobotId => isLibraryVisit(job) ? LIBRARY_VISITS[job].robot : LIBRARY_STEPS[job].robot

/** Насколько полка полна: 0 — пусто, 1 — полная. Книги и правила рисуются поштучно */
export function libraryFill(id: LibraryShelfId, n: number, of?: number): number {
  const full: Partial<Record<LibraryShelfId, number>> = { phrases: 3000, shopping: 180, words: 240, stops: 165 }
  const max = id === 'demand' ? of : full[id]
  return n <= 0 || !max ? 0 : Math.min(1, Math.max(0.08, n / max))
}

// ---------- раскладка ----------

/** С какой ширины места — дом с тремя этажами; уже — здание телефона, увеличенное до полутора раз */
export const LIBRARY_WIDE = 956

/** Вещь на своём месте: что, x, y, ширина, высота, слой, параметры, поле рисунка */
export type LibraryPlaced = readonly [name: LibraryThingName, x: number, y: number, w: number, h: number, z: number, options?: LibraryThingOptions, art?: readonly [number, number]]

export interface LibraryShelfPlace {
  floor: number
  x: number
  y: number
  w: number
  h: number
  /** Поле рисунка: на телефоне рисунок уменьшен */
  art: readonly [number, number]
  /** Середина таблички и верх */
  plate: readonly [number, number]
}
export interface LibraryHome {
  x: number
  /** На сколько поднят над полом: сидит в кресле, стоит за стойкой */
  up: number
  z: number
  /** Где табличка с именем */
  name: number
  /** Этаж, если не зал: Дизайнер приходит из мастерской внизу */
  floor?: number
}
export interface LibrarySay {
  x: number
  y: number
  w: number
  /** С какой стороны от головы робота облако и где хвостик */
  side: 'left' | 'right'
  tail: number
}
export interface LibraryLayout {
  id: 'desk' | 'phone'
  w: number
  h: number
  /** Рисунки вещей относительно сцены 1062 px */
  k: number
  robot: { w: number, h: number }
  /** Во сколько раз быстрее ходят гости: зашёл и вышел — 8–10 секунд */
  guests: number
  house: LibraryHouse
  /** Этаж: потолок и пол; 1 — зал */
  floor: Record<number, { top: number, y: number }>
  lift: {
    /** Где стоит робот один и с тележкой, у дверей */
    x: number
    loaded: number
    door: number
    cabin: { x: number, w: number, h: number, sill: number, art: readonly [number, number] }
  }
  /** Тележка: левый край от робота в лифте, на ходу и у полки */
  cart: { w: number, h: number, lift: number, walk: number, stand: number, broom: number }
  shelves: Record<LibraryShelfId, LibraryShelfPlace>
  stops: Record<LibraryStop, { floor: number, x: number }>
  homes: Record<LibraryRobotId, LibraryHome>
  say: Partial<Record<LibraryStop | 'main', LibrarySay>>
  tubes: Record<LibraryTubeId, { x: number, y: number, h: number, dir: 1 | -1, capsule: number, tag: { x: number, y: number, w: number, h: number, right?: boolean }, flap: number }>
  /** Замок шкафа, рукоять рычага, створка двери, лоток, список и стопка на столе, лист над машинкой */
  lock: readonly [number, number]
  lever: readonly [number, number]
  door: readonly [number, number] | null
  /** Мастерская под домом: дверь «Студия баннеров» и сама комната — x, y, ширина, высота */
  studio: { door: readonly [number, number], room: readonly [number, number, number, number] }
  tray: { x: number, y: number, w: number, h: number, art: readonly [number, number], plate: readonly [number, number] }
  onDesk: readonly [number, number]
  typing: readonly [number, number]
  clock: readonly [number, number]
  window: readonly [x: number, y: number, w: number, h: number]
  /** Пятна света от ламп в зале: середина и радиусы — видны вечером */
  lights: readonly (readonly [x: number, y: number, rx: number, ry: number])[]
  /** Стул Главного на время совета и таблички «На совете» */
  stool: readonly [number, number]
  chairs: Partial<Record<LibraryRobotId, { x: number, y: number, w: number, h: number, tone: LibraryTone }>>
  plan: { x: number, y: number, w: number } | null
  /** Вывески; tight — узкие поля: надписи этажей в шахте лифта */
  signs: readonly { text: string, x: number, y: number, size?: number, tight?: boolean }[]
  /** Мебель, которая не двигается */
  things: readonly LibraryPlaced[]
}

const MINT = ['#9AD8B8', '#6FBE96', '#D3F1E1'] as const
const SUN = ['#F5CC74', '#DDAC46', '#FDEBBF'] as const
const CORAL = ['#F3A593', '#DD8571', '#FBD3C8'] as const

// ── компьютер: 1062 × 620 ──

function deskShelf(floor: number, x: number, w: number, h: number): LibraryShelfPlace {
  const { top, y } = { 3: { top: 117, y: 283 }, 2: { top: 297, y: 443 } }[floor]!
  return { floor, x, y: y - h + 1, w, h, art: [w, h], plate: [x + w / 2, top + 18] }
}
export const LIBRARY_DESK: LibraryLayout = {
  id: 'desk',
  w: 1062,
  h: 755,
  k: 1,
  robot: { w: 61.2, h: 88 },
  guests: 2.3,
  house: { floors: [[117, 283], [297, 443], [455, 606]], wall: [10, 1052], room: [18, 930], shaft: [938, 1044], roof: [58, 111], base: 615, panel: 550, doorway: 110 },
  floor: { 3: { top: 117, y: 283 }, 2: { top: 297, y: 443 }, 1: { top: 455, y: 606 }, 0: { top: 617, y: 738 } },
  lift: { x: 991, loaded: 1006, door: 896, cabin: { x: 940, w: 102, h: 112, sill: 103, art: [102, 112] } },
  cart: { w: 58, h: 50, lift: -59, walk: -78, stand: -80, broom: -96 },
  shelves: {
    phrases: deskShelf(3, 46, 204, 154),
    shopping: deskShelf(3, 258, 204, 154),
    demand: deskShelf(3, 488, 204, 154),
    words: deskShelf(3, 718, 208, 154),
    rules: deskShelf(2, 26, 142, 112),
    stops: deskShelf(2, 178, 196, 134),
    gold: deskShelf(2, 386, 176, 134),
    examples: deskShelf(2, 574, 126, 134),
    approved: deskShelf(2, 712, 214, 134),
    banners: { floor: 0, x: 470, y: 641, w: 350, h: 98, art: [350, 98], plate: [645, 636] },
  },
  stops: {
    phrases: { floor: 3, x: 139 },
    shopping: { floor: 3, x: 356 },
    demand: { floor: 3, x: 520 },
    paid: { floor: 3, x: 770 },
    words: { floor: 3, x: 772 },
    rules: { floor: 2, x: 172 },
    stops: { floor: 2, x: 300 },
    gold: { floor: 2, x: 492 },
    examples: { floor: 2, x: 676 },
    approved: { floor: 2, x: 772 },
    banners: { floor: 0, x: 440 },
    desk: { floor: 1, x: 893 },
    door: { floor: 1, x: 62 },
  },
  homes: {
    main: { x: 167, up: 17, z: 21, name: 592 },
    cleaner: { x: 489, up: 11, z: 20, name: 604 },
    counter: { x: 593, up: 11, z: 20, name: 604 },
    checker: { x: 703, up: 11, z: 20, name: 604 },
    writer: { x: 800, up: 27, z: 21, name: 598 },
    assessor: { x: 62, up: 0, z: 11, name: 604 },
    describer: { x: 62, up: 0, z: 11, name: 604 },
    designer: { x: 62, up: 0, z: 11, name: 734, floor: 0 },
  },
  say: {
    main: { x: 3, y: 493, w: 133, side: 'left', tail: 36 },
    phrases: { x: 177, y: 152, w: 240, side: 'right', tail: 58 },
    stops: { x: 338, y: 334, w: 240, side: 'right', tail: 54 },
    demand: { x: 558, y: 152, w: 224, side: 'right', tail: 62 },
    approved: { x: 810, y: 347, w: 238, side: 'right', tail: 43 },
    words: { x: 810, y: 152, w: 236, side: 'right', tail: 62 },
    paid: { x: 808, y: 152, w: 236, side: 'right', tail: 62 },
    desk: { x: 838, y: 490, w: 210, side: 'right', tail: 34 },
    banners: { x: 106, y: 662, w: 240, side: 'left', tail: 26 },
  },
  tubes: {
    gsc: { x: 30, y: 60, h: 133, dir: 1, capsule: 143, tag: { x: 46, y: 69, w: 0, h: 36 }, flap: 124 },
    merchant: { x: 474, y: 60, h: 133, dir: -1, capsule: 143, tag: { x: 460, y: 69, w: 0, h: 36, right: true }, flap: 124 },
    dfs: { x: 704, y: 60, h: 133, dir: -1, capsule: 143, tag: { x: 690, y: 69, w: 0, h: 36, right: true }, flap: 124 },
  },
  lock: [265, 368],
  lever: [195, 528],
  door: [26, 491],
  studio: { door: [26, 623], room: [10, 612, 1042, 143] },
  tray: { x: 848, y: 543, w: 80, h: 64, art: [80, 64], plate: [856, 474] },
  onDesk: [772, 560],
  typing: [741, 520],
  clock: [650, 461],
  window: [119, 461, 96, 50],
  lights: [[125, 552, 92, 78], [460, 540, 118, 104], [739, 540, 118, 104]],
  stool: [141, 506],
  chairs: {
    cleaner: { x: 444, y: 510, w: 90, h: 97, tone: MINT },
    counter: { x: 548, y: 510, w: 90, h: 97, tone: SUN },
    checker: { x: 658, y: 510, w: 90, h: 97, tone: CORAL },
  },
  plan: { x: 244, y: 472, w: 184 },
  signs: [
    { text: 'Библиотека Ухтышки', x: 827, y: 81, size: 17.5 },
    { text: 'Умный закуп', x: 66, y: 476 },
    { text: 'Тише, роботы читают', x: 558, y: 476 },
    { text: 'Что ищут люди', x: 991, y: 135, tight: true },
    { text: 'Правила и\nлучшие тексты', x: 991, y: 325, tight: true },
    { text: 'Зал', x: 991, y: 474 },
    { text: 'Студия баннеров', x: 176, y: 640 },
  ],
  things: [
    ['wheel', 976, 72, 30, 30, 3],
    ['cloud', 3, 46, 54, 22, 9],
    ['cloud', 447, 46, 54, 22, 9],
    ['cloud', 677, 46, 54, 22, 9],
    ['counter', 106, 565, 122, 42, 22],
    ['lamp', 109, 528, 32, 38, 23],
    ['board', 235, 463, 202, 144, 10],
    ['pendant', 444, 455, 32, 28, 3],
    ['pendant', 723, 455, 32, 28, 3],
    ['desk', 756, 576, 88, 31, 24],
    ['blanks', 818, 565, 24, 12, 25],
    ['studioEasel', 854, 640, 84, 99, 10, { fill: 1 }],
    ['studioEasel', 950, 640, 84, 99, 10, { fill: 0 }],
  ],
}

// ── телефон: 358 × 672, четыре этажа, полки по три ──

const PHONE_FLOOR = { 4: { top: 108, y: 236 }, 3: { top: 248, y: 376 }, 2: { top: 388, y: 516 }, 1: { top: 528, y: 654 }, 0: { top: 666, y: 782 } } as const
const PHONE_COLUMN = [8, 100, 192] as const
function phoneShelf(floor: 2 | 3 | 4, column: 0 | 1 | 2, tube = false): LibraryShelfPlace {
  const { top, y } = PHONE_FLOOR[floor]
  const c = PHONE_COLUMN[column]
  const w = tube ? 74 : 86
  const h = 94
  return { floor, x: tube ? c + 13 : c + 1, y: y - h + 1, w, h, art: [w / 0.61, h / 0.61], plate: [c + 44, top + 4] }
}
const phoneTube = (column: 0 | 1 | 2) => ({ x: PHONE_COLUMN[column] + 6, y: 38, h: 148, dir: 1, capsule: 162, tag: { x: PHONE_COLUMN[column], y: 48, w: 88, h: 50 }, flap: 158 }) as const
export const LIBRARY_PHONE: LibraryLayout = {
  id: 'phone',
  w: 358,
  h: 796,
  k: 0.61,
  robot: { w: 44.5, h: 64 },
  guests: 1.4,
  house: { floors: [[108, 236], [248, 376], [388, 516], [528, 654]], wall: [2, 356], room: [7, 283], shaft: [288, 351], roof: [36, 102], base: 663, panel: 610, doorway: 78 },
  floor: PHONE_FLOOR,
  lift: { x: 320, loaded: 329, door: 262, cabin: { x: 289, w: 61, h: 80, sill: 73, art: [61 / 0.61, 80 / 0.61] } },
  cart: { w: 36, h: 31, lift: -38, walk: -48, stand: -50, broom: -58 },
  shelves: {
    phrases: phoneShelf(4, 0, true),
    shopping: phoneShelf(4, 1, true),
    demand: phoneShelf(4, 2, true),
    words: phoneShelf(3, 0),
    rules: phoneShelf(3, 1),
    stops: phoneShelf(3, 2),
    gold: phoneShelf(2, 0),
    examples: phoneShelf(2, 1),
    approved: phoneShelf(2, 2),
    banners: { floor: 0, x: 108, y: 715, w: 172, h: 68, art: [172 / 0.61, 68 / 0.61], plate: [194, 670] },
  },
  stops: {
    phrases: { floor: 4, x: 73 },
    shopping: { floor: 4, x: 163 },
    demand: { floor: 4, x: 255 },
    paid: { floor: 4, x: 255 },
    words: { floor: 3, x: 70 },
    rules: { floor: 3, x: 162 },
    stops: { floor: 3, x: 256 },
    gold: { floor: 2, x: 70 },
    examples: { floor: 2, x: 162 },
    approved: { floor: 2, x: 254 },
    banners: { floor: 0, x: 100 },
    desk: { floor: 1, x: 262 },
    door: { floor: 1, x: 320 },
  },
  homes: {
    main: { x: 31, up: 10, z: 21, name: 645 },
    cleaner: { x: 79, up: 7, z: 20, name: 652 },
    counter: { x: 123, up: 7, z: 20, name: 652 },
    checker: { x: 167, up: 7, z: 20, name: 652 },
    writer: { x: 214, up: 17, z: 21, name: 649 },
    assessor: { x: 320, up: 0, z: 34, name: 652 },
    describer: { x: 320, up: 0, z: 34, name: 652 },
    designer: { x: 32, up: 0, z: 11, name: 775, floor: 0 },
  },
  say: {},
  tubes: { gsc: phoneTube(0), merchant: phoneTube(1), dfs: phoneTube(2) },
  lock: [228, 324],
  lever: [44, 605],
  door: null,
  studio: { door: [10, 712], room: [2, 661, 354, 133] },
  tray: { x: 242, y: 615, w: 40, h: 40, art: [40 / 0.61, 40 / 0.61], plate: [239, 532] },
  onDesk: [196, 626],
  typing: [207, 608],
  clock: [159, 536],
  window: [10, 536, 44, 26],
  lights: [[31, 590, 54, 60], [150, 596, 96, 66]],
  stool: [15, 590],
  chairs: {
    cleaner: { x: 56, y: 593, w: 46, h: 62, tone: MINT },
    counter: { x: 100, y: 593, w: 46, h: 62, tone: SUN },
    checker: { x: 144, y: 593, w: 46, h: 62, tone: CORAL },
  },
  plan: null,
  signs: [
    { text: 'Библиотека Ухтышки', x: 145, y: 17, size: 15 },
    { text: 'Тише,\nроботы читают', x: 106, y: 550, tight: true },
    { text: 'Студия\nбаннеров', x: 46, y: 690, tight: true },
  ],
  things: [
    ['wheel', 310, 48, 19, 19, 3],
    ['cloud', 1, 28, 30, 12, 9],
    ['cloud', 93, 28, 30, 12, 9],
    ['cloud', 185, 28, 30, 12, 9],
    ['counter', 7, 629, 48, 26, 22, undefined, [48 / 0.61, 26 / 0.61]],
    ['desk', 190, 636, 48, 19, 24, undefined, [48 / 0.61, 19 / 0.61]],
    ['studioEasel', 292, 722, 52, 61, 10, { fill: 1 }, [84, 99]],
  ],
}

/** Дорожка робота к полке: по полу до лифта, на этаж и к полке; i — чтобы соседние не слиплись */
export function libraryPath(L: LibraryLayout, robot: LibraryRobotId, shelf: LibraryShelfId, i = 0): { d: string, end: readonly [number, number] } {
  const gap = L.id === 'desk' ? 4 : 3
  const home = L.homes[robot]
  const s = L.shelves[shelf]
  const from = home.floor ?? 1
  const x = s.x + s.w / 2 + (i - 0.5) * gap * 2
  const lift = L.lift.x + (i - 0.5) * gap * 2
  const lane = (floor: number) => L.floor[floor]!.y + 3 + i * gap
  return {
    // У Дизайнера полка на его же этаже: лифт не нужен
    d: `M${home.x} ${lane(from)}${from === s.floor ? '' : `H${lift}V${lane(s.floor)}`}H${x}V${L.floor[s.floor]!.y - 6}`,
    end: [x, L.floor[s.floor]!.y - 6],
  }
}
