import type { Rgb } from './tint'

/**
 * Сцены для баннеров: где стоят игрушки. Снимки — пустые декорации, их сняли
 * один раз (`public/studio/sets`), а красит, расставляет игрушки и кладёт тени
 * студия. Поэтому игрушка на баннере всегда настоящая, с фото товара.
 *
 * Добавить сцену: снять оба кадра, описать её здесь и дать роботу `hint`.
 */

/** Кадр: l — слайд на компьютере и карточки, s — телефон, пост, Stories, листовка. */
export type Shot = 'l' | 's'

/** Лист кадра в точках баннера. Видимая часть слайда начинается в нуле: 1320 × 548 и 358 × 505. */
export const SHOTS: Record<Shot, { x: number, y: number, w: number, h: number }> = {
  l: { x: -220, y: -212, w: 1760, h: 830 },
  s: { x: -101, y: -230, w: 560, h: 830 },
}

/** Площадка: игрушка стоит на ней, от `x0` до `x1` на высоте `y`; `high` — выше не поместится. */
export interface Spot { x0: number, x1: number, y: number, high?: number }

/** Черновой серый → цвет: из чего сделаны предметы сцены. */
export type SetPaint = 'accent' | 'white' | 'sand'

export interface StageSet {
  id: string
  name: string
  /** Роботу: что это за место и каким игрушкам подходит. */
  hint: string
  /** Сколько игрушек сюда встаёт. */
  toys: readonly [least: number, most: number]
  /**
   * whole — снимок во весь кадр, красится в цвет баннера; part — предметы, за
   * ними стена; color — предметы своих цветов; code — рисует студия.
   */
  art: 'whole' | 'part' | 'color' | 'code'
  paint?: SetPaint
  /** Стена: ровная, небо или ночь со звёздами. У `whole` она уже на снимке. */
  wall: 'flat' | 'sky' | 'night'
  /** Есть вещи и перед игрушками. */
  front?: boolean
  /** own — у каждой игрушки своя площадка (`spots`); group — стоят кучкой; row — в ряд; trick — ставит сам приём (`tricks/`). */
  stand: 'own' | 'group' | 'row' | 'trick'
  /** Пол блестит: под игрушками отражение. */
  mirror?: boolean
  /** Одинокой игрушке здесь лучше взлететь. */
  fly?: boolean
  /** Второй цвет выбирает робот. */
  duo?: boolean
  /** За игрушками белое: белая здесь пропадёт. */
  pale?: boolean
  /** За игрушкой не стена, а круг, дыра, снимок: потеряться на цвете стены она не может. */
  apart?: boolean
  /** Приём сам показывает лицо игрушки: под лупой, в луче, на настоящей половине. */
  focus?: boolean
  /** Рисунок зависит от того, куда игрушка смотрит: дым — сзади, дорога — впереди. */
  turn?: boolean
  /** Светлое и мелкое заходит под слова: на слайде его там приглушаем. */
  busy?: boolean
  /** Стена темнее выбранного цвета: во столько раз. Край баннера — такой же. */
  edge?: number
  /** Серый стены на снимке — он станет цветом баннера. */
  mid: Record<Shot, number>
  spots?: Record<Shot, readonly Spot[]>
  /** Где пол у переднего и у заднего ряда; нет — как у всех, `ROWS`. */
  rows?: Record<Shot, readonly [front: number, back: number]>
  /** Насколько ещё выше можно поднять задний ряд: пола за игрушками хватает. */
  deep?: Record<Shot, number>
  /** Какие стены этой сцене к лицу; нет — любые из цветов магазина. */
  walls?: readonly string[]
  /** Второй цвет: свои пары вместо `DUOS`. */
  duos?: readonly string[]
  /** Мебель, на которую слова не кладём: левый верхний угол и размер. */
  solid?: Record<Shot, readonly (readonly [x: number, y: number, w: number, h: number])[]>
}

/** Пол у переднего и заднего ряда. */
export const ROWS: Record<Shot, readonly [front: number, back: number]> = { l: [524, 486], s: [486, 462] }

/** Где стоять кучке: от слов до правого края; на телефоне — под словами. */
export const ROOM: Record<Shot, { x0: number, x1: number, top: number }> = {
  l: { x0: 600, x1: 1300, top: 20 },
  s: { x0: 8, x1: 350, top: 176 },
}

const SPOTS = {
  cubes: {
    l: [
      { x0: 544, x1: 863, y: 506 },
      { x0: 847, x1: 1098, y: 395 },
      { x0: 1103, x1: 1379, y: 455 },
    ],
    s: [
      { x0: 3, x1: 122, y: 495 },
      { x0: 121, x1: 236, y: 430 },
      { x0: 240, x1: 355, y: 465 },
    ],
  },
  arch: {
    l: [
      { x0: 768, x1: 1133, y: 433 },
      { x0: 618, x1: 838, y: 521 },
      { x0: 1079, x1: 1299, y: 521 },
    ],
    s: [
      { x0: 87, x1: 267, y: 444 },
      { x0: 25, x1: 121, y: 490 },
      { x0: 240, x1: 336, y: 490 },
    ],
  },
  shelf: {
    l: [
      { x0: 649, x1: 930, y: 543, high: 218 },
      { x0: 977, x1: 1258, y: 543, high: 218 },
      { x0: 648, x1: 930, y: 290, high: 218 },
      { x0: 977, x1: 1260, y: 290, high: 218 },
    ],
    s: [
      { x0: 28, x1: 166, y: 487, high: 120 },
      { x0: 190, x1: 329, y: 487, high: 120 },
      { x0: 27, x1: 167, y: 348, high: 120 },
      { x0: 190, x1: 330, y: 348, high: 120 },
    ],
  },
} as const satisfies Record<string, Record<Shot, readonly Spot[]>>

const NO_MID = { l: 0, s: 0 }
/** Небо и ночь: холодные цвета. */
const COOL = ['#6b4eff', '#2f6fff', '#0094b8', '#0f9d8a'] as const

export const STAGE_SETS = [
  {
    id: 'cubes',
    name: 'Кубы',
    hint: 'три куба в цвет стены, на каждом игрушка. Для трёх разных игрушек одного раздела или бренда: роботы, фигурки, куклы, зверята',
    toys: [3, 3],
    art: 'whole',
    wall: 'flat',
    stand: 'own',
    mid: { l: 175, s: 165 },
    spots: SPOTS.cubes,
    solid: { l: [[540, 512, 330, 120], [842, 402, 262, 230], [1100, 462, 290, 170]], s: [[0, 500, 122, 60], [118, 434, 120, 126], [237, 469, 120, 90]] },
  },
  {
    id: 'arch',
    name: 'Арка',
    hint: 'арка в стене и круглые ступени, как сцена театра. Для кукол, принцесс, мягких игрушек, для одной главной новинки',
    toys: [1, 3],
    art: 'whole',
    wall: 'flat',
    stand: 'own',
    mid: { l: 204, s: 189 },
    spots: SPOTS.arch,
    solid: { l: [[590, 500, 740, 130], [700, 420, 500, 80]], s: [[8, 470, 342, 60]] },
  },
  {
    id: 'shelf',
    name: 'Полка',
    hint: 'полка с четырьмя ячейками, в каждой по игрушке. Показать выбор: мягкие игрушки, машинки, фигурки, наборы. Мелкие детали здесь не видны',
    toys: [4, 4],
    art: 'whole',
    wall: 'flat',
    stand: 'own',
    mid: { l: 197, s: 181 },
    spots: SPOTS.shelf,
    solid: { l: [[620, 30, 670, 540]], s: [[10, 212, 338, 300]] },
  },
  {
    id: 'arc',
    name: 'Дуга',
    hint: 'два цвета: стена и большой круг, игрушки выходят за его край. Подходит всему, особенно яркой игрушке с понятным силуэтом',
    toys: [1, 4],
    art: 'code',
    wall: 'flat',
    stand: 'group',
    duo: true,
    apart: true,
    mid: NO_MID,
    deep: { l: 210, s: 96 },
  },
  {
    id: 'stand',
    name: 'Ряд',
    hint: 'блестящий пол, сзади крупные кольцо и куб. Для ряда похожих вещей: одна игрушка в разных цветах, серия машинок, пара роботов',
    toys: [2, 4],
    art: 'whole',
    wall: 'flat',
    stand: 'row',
    mirror: true,
    mid: { l: 137, s: 134 },
  },
  {
    id: 'road',
    name: 'Трасса',
    hint: 'гоночная трасса с бордюрами и стартом в шашечку. Для машинок, радиоуправления, мотоциклов, самокатов',
    toys: [1, 3],
    art: 'whole',
    wall: 'flat',
    stand: 'group',
    busy: true,
    mid: { l: 181, s: 182 },
    rows: { l: [536, 488], s: [488, 456] },
    deep: { l: 84, s: 40 },
  },
  {
    id: 'bricks',
    name: 'Кубики',
    hint: 'пол и лесенка из деталей конструктора. Для конструкторов и всего, что собирают',
    toys: [1, 3],
    art: 'whole',
    wall: 'flat',
    stand: 'group',
    busy: true,
    mid: { l: 178, s: 175 },
    deep: { l: 34, s: 18 },
  },
  {
    id: 'planet',
    name: 'Планета',
    hint: 'ночное небо и планета из деталей конструктора. Для космоса, роботов, звездолётов, фантастических наборов',
    toys: [1, 3],
    art: 'part',
    paint: 'accent',
    wall: 'night',
    stand: 'group',
    fly: true,
    duo: true,
    mid: NO_MID,
    rows: { l: [508, 452], s: [452, 418] },
    walls: COOL,
    duos: ['#f4502f', '#ff8fbf', '#ffd300'],
  },
  {
    id: 'stars',
    name: 'Ночное небо',
    hint: 'тёмное небо, звёзды и золотые искры у ног. Для волшебного и таинственного: ночники, единороги, феи, сюрпризы, наборы опытов',
    toys: [1, 4],
    art: 'code',
    wall: 'night',
    stand: 'group',
    mid: NO_MID,
    deep: { l: 36, s: 18 },
    walls: COOL,
  },
  {
    id: 'clouds',
    name: 'Облака',
    hint: 'игрушка среди облаков. Для летающих игрушек, малышей, погремушек, игрушек для сна. Белая игрушка здесь пропадёт',
    toys: [1, 3],
    art: 'part',
    paint: 'white',
    wall: 'sky',
    front: true,
    stand: 'group',
    fly: true,
    pale: true,
    apart: true,
    mid: NO_MID,
    rows: { l: [540, 500], s: [496, 474] },
    deep: { l: 60, s: 30 },
    walls: ['#2f6fff', '#0094b8', '#6b4eff', '#ee3d86'],
  },
  {
    id: 'sand',
    name: 'Песок',
    hint: 'песчаные дюны и куличи. Для экскаваторов, самосвалов, стройки, динозавров, игр во дворе и на пляже',
    toys: [1, 3],
    art: 'part',
    paint: 'sand',
    wall: 'sky',
    stand: 'group',
    mid: NO_MID,
    deep: { l: 50, s: 26 },
    walls: ['#0094b8', '#2f6fff', '#6b4eff', '#0f9d8a'],
  },
  {
    id: 'gifts',
    name: 'Гора подарков',
    hint: 'ровный цвет и куча подарочных коробок, игрушка между ними. Для подарков к празднику, скидок, дня рождения',
    toys: [1, 2],
    art: 'color',
    wall: 'flat',
    front: true,
    stand: 'group',
    mid: NO_MID,
    rows: { l: [534, 500], s: [494, 472] },
    solid: { l: [[552, 452, 760, 120]], s: [[-40, 440, 440, 80]] },
  },
  {
    id: 'snow',
    name: 'Снежный городок',
    hint: 'вечер, снег, домики с огнями и ёлки. Только для Нового года и зимы. Белая игрушка на снегу теряется',
    toys: [1, 3],
    art: 'color',
    wall: 'night',
    stand: 'group',
    apart: true,
    mid: NO_MID,
    deep: { l: 40, s: 20 },
    walls: ['#2f6fff', '#6b4eff', '#0f9d8a', '#0094b8'],
  },
  {
    id: 'shadow',
    name: 'Тень великана',
    hint: 'маленькая игрушка, а на стене за ней огромная тень. Одна игрушка — тень своя, две — у первой тень второй. Для динозавров, зверят, машинок, роботов: всех, кто мал, но грозен',
    toys: [1, 2],
    art: 'code',
    wall: 'flat',
    stand: 'trick',
    edge: 0.86,
    mid: NO_MID,
  },
  {
    id: 'city',
    name: 'Великан в городе',
    hint: 'бумажный город с огнями в окнах, игрушка ростом с дом. Для роботов, динозавров, монстр-траков, кранов, пожарных машин',
    toys: [1, 1],
    art: 'code',
    wall: 'flat',
    stand: 'trick',
    duo: true,
    apart: true,
    mid: NO_MID,
  },
  {
    id: 'torn',
    name: 'Сквозь бумагу',
    hint: 'игрушка прорывается наружу через рваную бумагу. Для новинок и сюрпризов, для всех, кто быстрый, сильный или нетерпеливый',
    toys: [1, 1],
    art: 'code',
    wall: 'flat',
    stand: 'trick',
    duo: true,
    apart: true,
    mid: NO_MID,
  },
  {
    id: 'parcel',
    name: 'Посылка',
    hint: 'игрушка выпрыгивает из коробки с нашим знаком, вокруг конфетти. О доставке, подарке, сюрпризе',
    toys: [1, 1],
    art: 'code',
    wall: 'flat',
    stand: 'trick',
    mid: NO_MID,
  },
  {
    id: 'balloons',
    name: 'На шариках',
    hint: 'игрушка улетает на связке воздушных шаров. Чем тяжелее она на вид, тем смешнее. День рождения и праздники',
    toys: [1, 1],
    art: 'code',
    wall: 'flat',
    stand: 'trick',
    mid: NO_MID,
  },
  {
    id: 'chalk',
    name: 'Мелом',
    hint: 'игрушка настоящая, а вокруг нарисовано мелом: корона, крылья, огонь, волны, домик. Рисунок продолжает шутку. Подходит всему',
    toys: [1, 1],
    art: 'code',
    wall: 'flat',
    stand: 'trick',
    duo: true,
    turn: true,
    mid: NO_MID,
  },
  {
    id: 'sound',
    name: 'Громкий звук',
    hint: 'за игрушкой во всю стену буквы её звука: «ВЖУХ», «ГАВ», «БИП». Для машин, роботов, зверей, музыкальных',
    toys: [1, 1],
    art: 'code',
    wall: 'flat',
    stand: 'trick',
    duo: true,
    mid: NO_MID,
    duos: ['#ffd300', '#ffffff', '#2f6fff'],
  },
  {
    id: 'postage',
    name: 'Почтовая марка',
    hint: 'игрушка выходит из почтовой марки со штемпелем. О доставке, подарке издалека, письме бабушке',
    toys: [1, 1],
    art: 'code',
    wall: 'flat',
    stand: 'trick',
    duo: true,
    apart: true,
    mid: NO_MID,
  },
  {
    id: 'lens',
    name: 'Под лупой',
    hint: 'игрушка целиком, а лицо или смешная деталь — крупно, под лупой. Для тех, у кого есть на что посмотреть: глаза, нос, фары',
    toys: [1, 1],
    art: 'code',
    wall: 'flat',
    stand: 'trick',
    duo: true,
    focus: true,
    mid: NO_MID,
  },
  {
    id: 'blueprint',
    name: 'Чертёж',
    hint: 'игрушка наполовину чертёж, наполовину настоящая. Для конструкторов, роботов, машин: придумал и собрал',
    toys: [1, 1],
    art: 'code',
    wall: 'flat',
    stand: 'trick',
    edge: 0.92,
    focus: true,
    mid: NO_MID,
    walls: ['#2f6fff', '#6b4eff', '#0094b8', '#0f9d8a'],
  },
  {
    id: 'stickers',
    name: 'Лист наклеек',
    hint: 'игрушки как наклейки: белая кромка, вразброс, между ними сердечки и звёзды. Для компании, для девочек и мальчиков сразу, для раздела целиком',
    toys: [2, 4],
    art: 'code',
    wall: 'flat',
    stand: 'trick',
    apart: true,
    mid: NO_MID,
  },
  {
    id: 'tiles',
    name: 'Цветные клетки',
    hint: 'каждой игрушке своя яркая клетка. Одна игрушка — четыре раза в разных красках, как на афише. Для хита, для коллекции, для раздела',
    toys: [1, 4],
    art: 'code',
    wall: 'flat',
    stand: 'trick',
    apart: true,
    mid: NO_MID,
  },
  {
    id: 'growing',
    name: 'Растёт на глазах',
    hint: 'одна игрушка пять раз: от крошечной до большой. Про рост, про размер, про «ещё одну»',
    toys: [1, 1],
    art: 'code',
    wall: 'flat',
    stand: 'trick',
    mid: NO_MID,
  },
  {
    id: 'claw',
    name: 'Хваталка',
    hint: 'автомат с игрушками: клешня тащит главную, остальные ждут внизу. Для мягких, сюрпризов, мелочей, для «выбирай»',
    toys: [2, 4],
    art: 'code',
    wall: 'flat',
    stand: 'trick',
    duo: true,
    mid: NO_MID,
  },
  {
    id: 'tower',
    name: 'Башня',
    hint: 'игрушки стоят друг на друге и качаются. Для смешной компании: чем они разнее, тем лучше',
    toys: [2, 4],
    art: 'code',
    wall: 'flat',
    stand: 'trick',
    duo: true,
    mid: NO_MID,
  },
  {
    id: 'photos',
    name: 'Фотографии',
    hint: 'моментальные снимки: у каждой игрушки своя карточка. Одна — три снимка, как на паспорт. Для семьи игрушек, для кукол и зверят',
    toys: [1, 4],
    art: 'code',
    wall: 'flat',
    stand: 'trick',
    duo: true,
    apart: true,
    focus: true,
    mid: NO_MID,
  },
  {
    id: 'cake',
    name: 'Именинный торт',
    hint: 'игрушка вместо фигурки на торте со свечами, две другие — на нижнем ярусе. Дни рождения',
    toys: [1, 3],
    art: 'code',
    wall: 'flat',
    stand: 'trick',
    mid: NO_MID,
  },
  {
    id: 'podium',
    name: 'Пьедестал',
    hint: 'первое, второе и третье место. Для хитов: что берут чаще',
    toys: [3, 3],
    art: 'code',
    wall: 'flat',
    stand: 'trick',
    duo: true,
    mid: NO_MID,
  },
  {
    id: 'closeup',
    name: 'Крупный план',
    hint: 'игрушка во весь кадр, не помещается. Для красивых вблизи: с глазами, с фарами, с мелкими деталями',
    toys: [1, 1],
    art: 'code',
    wall: 'flat',
    stand: 'trick',
    duo: true,
    turn: true,
    apart: true,
    mid: NO_MID,
  },
  {
    id: 'torch',
    name: 'В темноте',
    hint: 'ночь, фонарик выхватил только лицо. Для новинки, загадки, ночника, монстра',
    toys: [1, 1],
    art: 'code',
    wall: 'flat',
    stand: 'trick',
    duo: true,
    edge: 0.3,
    apart: true,
    focus: true,
    mid: NO_MID,
  },
  {
    id: 'pixels',
    name: 'Вышел из игры',
    hint: 'половина из квадратиков, как в старой игре, половина настоящая. Вместо телефона: для роботов, машин, героев игр',
    toys: [1, 1],
    art: 'code',
    wall: 'flat',
    stand: 'trick',
    duo: true,
    focus: true,
    mid: NO_MID,
  },
  {
    id: 'theatre',
    name: 'Премьера',
    hint: 'занавес и круг прожектора. Для новинки, звезды, главной игрушки месяца',
    toys: [1, 3],
    art: 'code',
    wall: 'flat',
    stand: 'group',
    edge: 0.8,
    mid: NO_MID,
  },
  {
    id: 'marquee',
    name: 'Цирковая афиша',
    hint: 'лучи во всю стену и вывеска с лампочками. Громко и празднично: праздник, хит, большая компания',
    toys: [1, 4],
    art: 'code',
    wall: 'flat',
    stand: 'group',
    duo: true,
    apart: true,
    mid: NO_MID,
  },
  {
    id: 'globe',
    name: 'Снежный шар',
    hint: 'игрушки внутри стеклянного шара со снегом. Зима и Новый год',
    toys: [1, 2],
    art: 'code',
    wall: 'flat',
    stand: 'trick',
    duo: true,
    mid: NO_MID,
  },
  {
    id: 'dream',
    name: 'Мечта',
    hint: 'первая игрушка думает о второй: вторая — в облаке над ней. Смешно, когда маленький мечтает о большом',
    toys: [2, 2],
    art: 'code',
    wall: 'flat',
    stand: 'trick',
    mid: NO_MID,
  },
  {
    id: 'seesaw',
    name: 'Качели',
    hint: 'две игрушки на доске: первая внизу, вторая взлетела. Смешно, когда маленький перевесил большого',
    toys: [2, 2],
    art: 'code',
    wall: 'flat',
    stand: 'trick',
    duo: true,
    mid: NO_MID,
  },
  {
    id: 'peek',
    name: 'Ку-ку',
    hint: 'из-за холма видны только макушки. Для зверят, кукол, роботов: для всех, у кого есть лицо',
    toys: [1, 4],
    art: 'code',
    wall: 'flat',
    stand: 'trick',
    duo: true,
    mid: NO_MID,
  },
] as const satisfies readonly StageSet[]

export type SetId = typeof STAGE_SETS[number]['id']

/** Так зовётся баннер без сцены: ровный цвет и одна игрушка. */
export const PLAIN = 'plain'

export const setOf = (id: string): StageSet | null => (STAGE_SETS as readonly StageSet[]).find(s => s.id === id) ?? null

/** Встанет ли сюда столько игрушек. */
export const fitsSet = ({ toys: [least, most] }: Pick<StageSet, 'toys'>, count: number) => count >= least && count <= most

/** Файлы сцены: снимок и, если есть, то, что стоит перед игрушками. */
export function setFiles(set: StageSet, shot: Shot) {
  return set.art === 'code'
    ? null
    : { base: `/studio/sets/${set.id}-${shot}.webp`, front: set.front ? `/studio/sets/${set.id}-front-${shot}.webp` : null }
}

/**
 * Второй цвет к цвету стены: первым — тот, что смотрится лучше, вторым —
 * светлый тон той же стены, третьим — контрастный. В этом порядке их называет
 * и робот (`IDEA_ACCENTS`). Пары проверены глазом.
 */
export const DUOS: Record<string, readonly string[]> = {
  '#2f6fff': ['#ffd300', '#bfe0ff', '#ff8fbf'],
  '#6b4eff': ['#ffd300', '#d8ccff', '#ff8fbf'],
  '#f4502f': ['#ffd300', '#ffd2c4', '#6b4eff'],
  '#ee3d86': ['#ffd300', '#ffcfe2', '#6b4eff'],
  '#0f9d8a': ['#ffd300', '#c3f0e5', '#f4502f'],
  '#0094b8': ['#ffd300', '#bdeaf6', '#f4502f'],
  '#ffd300': ['#f4502f', '#fff3b8', '#2f6fff'],
  '#ff8fbf': ['#ee3d86', '#ffe3ef', '#ffd300'],
}

/** Все вторые цвета и белый: на них проверяем, не пропадёт ли игрушка. */
export const ACCENTS: readonly string[] = [...new Set(['#ffffff', '#f4502f', ...Object.values(DUOS).flat()])]

/** Из чего сделаны облака и песок. */
export const CLAY: Record<'sand', readonly (readonly [gray: number, color: Rgb])[]> = {
  sand: [[0, [74, 42, 18]], [70, [138, 84, 38]], [140, [214, 152, 82]], [205, [246, 202, 132]], [255, [255, 236, 190]]],
}
