import type { CouncilSeatId } from '@/utils/council'
import { COUNCIL_TITLE_MAX } from '@/utils/council'

/*
 * Раскладка сцены «Совета» — макет CouncilBoard.dc.html (Claude Design, 22.12.2026).
 * Числа — в условных пикселях сцены: компьютер 640 × 736, телефон 390 × 376. Сцена
 * целиком масштабируется под своё место: min(ширина / width, высота / height).
 *
 * Точка робота — где он касается подставки (центр её верха). Ширина — robot.seat,
 * высота — ширина × COUNCIL_ROBOT_RATIO, верх — точка минус 98 % высоты.
 */
export type CouncilTeamId = 'seo' | 'buy' | 'shop'

/** color — подставка и стол, top — их верхняя грань; те же цвета у фартуков и точек под сценой */
export const COUNCIL_TEAM: Record<CouncilTeamId, { name: string, color: string, top: string }> = {
  seo: { name: 'SEO', color: '#2F80ED', top: '#7FB2F6' },
  buy: { name: 'Закуп', color: '#27AE60', top: '#79D3A0' },
  shop: { name: 'Магазин', color: '#F2994A', top: '#F9C795' },
}
export const COUNCIL_SEAT_TEAM: Record<CouncilSeatId, CouncilTeamId> = { main: 'seo', counter: 'seo', checker: 'seo', reader: 'buy', assessor: 'buy', describer: 'buy', seller: 'shop' }

/** Стикер идеи — бледный цвет того, кто предложил. У Главного и Оценщика стикеров в макете нет: подобраны так же */
export const COUNCIL_STICKER: Record<CouncilSeatId, string> = { main: '#FFF1C9', counter: '#E4DCFF', checker: '#CFF3F5', reader: '#FFE0EC', assessor: '#E9F6C9', describer: '#F8E3CF', seller: '#FFDAD2' }

/** Высота робота к ширине */
export const COUNCIL_ROBOT_RATIO = 230 / 160
/** Кто за кем садится */
export const COUNCIL_ENTER_ORDER: CouncilSeatId[] = ['main', 'reader', 'seller', 'describer', 'counter', 'assessor', 'checker']

type Point = [x: number, y: number]
type Tilted = [x: number, y: number, deg: number]
/** Центр по x, верх по y, ширина */
type Hung = [x: number, y: number, width: number]

/**
 * Облачко: левый край и ширина; хвостик — откуда и куда. Держится тем краем, откуда выходит
 * хвостик, — top или bottom: сколько бы строк ни было, хвостик виден. Сбоку — middle, середина
 */
export interface CouncilBubble { left: number, width: number, top?: number, bottom?: number, middle?: number, tail: [x0: number, y0: number, x1: number, y1: number] }

export interface CouncilSceneLayout {
  width: number
  height: number
  /** Ширина робота за столом и во сколько раз: Главный; Главный говорит владельцу; Главный, пока работают; остальные за рабочим столом. workLift — на сколько поднят над столом */
  robot: { seat: number, main: number, ask: number, mainWork: number, work: number, workLift: number }
  /** edge — толщина столешницы, workScale — во сколько раз меньше, пока работают */
  table: { x: number, y: number, rx: number, ry: number, edge: number, workScale: number }
  rug: { x: number, y: number, rx: number, ry: number }
  seat: Record<CouncilSeatId, Point>
  /** Откуда приходит; Главный уже на месте */
  enter: Partial<Record<CouncilSeatId, Point>>
  /** Рабочие места после «Одобрить» */
  work: Record<CouncilSeatId, Point>
  /** «Ваше место» */
  owner: { x: number, y: number, width: number }
  bubble: Record<CouncilSeatId, CouncilBubble>
  /** Кегль и высота строки */
  bubbleFont: [size: number, line: number]
  /** Табличка с именем: на сколько ниже точки робота */
  name: { offset: number, font: number }
  /** Стикеры идей: центры и наклон */
  sticker: { width: number, height: number, font: number, at: Tilted[] }
  /** Пункты плана на столе и слово «Договорились» */
  plan: { width: number, height: number, font: number, at: Point[], title: Point, titleFont: number }
  /** Листок с планом на столе, пока работают */
  sheet: { x: number, y: number, width: number }
  /** Табличка с делом под рабочим столом */
  station: { width: number, font: number }
  poster: { at: Hung, work: Hung }
  /** Коробка с игрушками; пока работают — скрыта */
  toybox: Hung
  /** Кружки: сдвиг от центра стола */
  mugs: { scale: number, at: Point[] }
}

export const COUNCIL_SCENE: Record<'desk' | 'phone', CouncilSceneLayout> = {
  desk: {
    width: 640,
    height: 736,
    robot: { seat: 108, main: 1.16, ask: 1.32, mainWork: 1.18, work: 0.86, workLift: 11 },
    table: { x: 320, y: 446, rx: 206, ry: 148, edge: 22, workScale: 0.68 },
    rug: { x: 320, y: 470, rx: 300, ry: 236 },
    seat: { main: [320, 276], counter: [490, 322], checker: [573, 500], reader: [150, 322], assessor: [64, 500], describer: [139, 656], seller: [502, 656] },
    enter: { counter: [760, 300], checker: [760, 494], reader: [-120, 300], assessor: [-120, 494], describer: [-120, 690], seller: [760, 690] },
    work: { main: [320, 326], counter: [538, 156], checker: [538, 397], reader: [102, 156], assessor: [102, 397], describer: [102, 638], seller: [538, 638] },
    owner: { x: 320, y: 656, width: 116 },
    bubble: {
      main: { left: 214, width: 352, bottom: 90, tail: [338, 90, 324, 99] },
      counter: { left: 272, width: 352, bottom: 92, tail: [476, 92, 493, 168] },
      checker: { left: 142, width: 352, middle: 420, tail: [494, 420, 515, 426] },
      reader: { left: 16, width: 372, bottom: 92, tail: [164, 92, 151, 172] },
      assessor: { left: 146, width: 352, middle: 420, tail: [146, 420, 124, 426] },
      describer: { left: 128, width: 352, bottom: 482, tail: [158, 482, 142, 502] },
      seller: { left: 160, width: 352, bottom: 482, tail: [482, 482, 500, 504] },
    },
    bubbleFont: [16, 22],
    name: { offset: 24, font: 13 },
    sticker: { width: 132, height: 78, font: 14, at: [[320, 386, -2], [182, 420, -5], [458, 422, 4], [250, 512, 3], [392, 512, -3]] },
    plan: { width: 282, height: 44, font: 16.5, at: [[320, 427], [320, 477], [320, 527]], title: [320, 380], titleFont: 26 },
    sheet: { x: 320, y: 448, width: 116 },
    station: { width: 178, font: 13.5 },
    poster: { at: [114, 29, 182], work: [320, 10, 182] },
    toybox: [600, 606, 70],
    mugs: { scale: 1, at: [[-90, -111], [88, -111], [-72, 130], [68, 131]] },
  },
  phone: {
    width: 390,
    height: 376,
    robot: { seat: 50, main: 1.14, ask: 1.14, mainWork: 1.18, work: 0.82, workLift: 4.5 },
    table: { x: 195, y: 206, rx: 112, ry: 112, edge: 7, workScale: 0.5 },
    rug: { x: 195, y: 206, rx: 186, ry: 168 },
    seat: { main: [195, 86], counter: [338, 136], checker: [354, 232], reader: [52, 136], assessor: [36, 232], describer: [52, 328], seller: [338, 328] },
    enter: { counter: [450, 110], checker: [450, 232], reader: [-60, 110], assessor: [-60, 232], describer: [-60, 350], seller: [450, 350] },
    work: { main: [195, 142], counter: [321, 65], checker: [321, 191], reader: [69, 65], assessor: [69, 191], describer: [69, 317], seller: [321, 317] },
    owner: { x: 195, y: 346, width: 88 },
    bubble: {
      main: { left: 66, width: 258, top: 156, tail: [195, 156, 195, 109] },
      counter: { left: 66, width: 258, top: 170, tail: [300, 170, 324, 157] },
      checker: { left: 65, width: 254, middle: 200, tail: [319, 200, 332, 204] },
      reader: { left: 66, width: 258, top: 170, tail: [90, 170, 66, 157] },
      assessor: { left: 72, width: 256, middle: 200, tail: [72, 200, 58, 204] },
      describer: { left: 66, width: 258, bottom: 228, tail: [144, 228, 86, 274] },
      seller: { left: 66, width: 258, bottom: 228, tail: [246, 228, 304, 274] },
    },
    bubbleFont: [13, 18],
    name: { offset: 12, font: 11 },
    sticker: { width: 106, height: 46, font: 12, at: [[195, 138, -2], [138, 200, -3], [254, 200, 3], [140, 264, 3], [250, 264, -2]] },
    plan: { width: 194, height: 32, font: 12, at: [[195, 188], [195, 224], [195, 260]], title: [195, 151], titleFont: 17.5 },
    sheet: { x: 195, y: 205, width: 58 },
    station: { width: 130, font: 11.5 },
    poster: { at: [106, 10, 94], work: [195, 7, 94] },
    toybox: [279, 6, 46],
    mugs: { scale: 0.62, at: [[-70, -75], [66, -77], [-27, 105], [27, 105]] },
  },
}

/**
 * Кегль строки плана. Заголовок входит целиком: самый длинный — чуть мельче. Длиннее
 * COUNCIL_TITLE_MAX — это фраза старого вывода без заголовка, её обрежет многоточие.
 */
export function councilRowFont(text: string, { plan }: Pick<CouncilSceneLayout, 'plan'>, taken: number): number {
  return text.length > COUNCIL_TITLE_MAX ? plan.font : Math.min(plan.font, (plan.width - taken) / (text.length * 0.58))
}

/** Кнопки «Совета»: главная — с тенью, вторая — с обводкой 1,5 px */
export const COUNCIL_BUTTON = {
  main: 'h-[52px] rounded-[14px] text-[19px] font-extrabold shadow-[0_8px_18px_rgba(47,128,237,.32)] active:scale-[.985] disabled:shadow-none md:h-14',
  second: 'h-[46px] rounded-xl border-[1.5px] border-[#D3DAE6] text-base font-bold shadow-none hover:border-[#A9C8F5] hover:bg-[#F3F7FE]',
}
