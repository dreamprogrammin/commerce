import type { Database } from '@/types'
import { formatTenge } from '@/utils/formatPrice'
import { pluralRu } from '@/utils/seoDescription'

/**
 * Живой баннер: одноцветный фон, крупная игрушка, фраза, цена и наклейка
 * «ух ты!». Рисует его сайт (`components/banner/Poster.vue`), картинкой
 * остаётся только игрушка — поэтому цена, скидка и число товаров на баннере
 * всегда те же, что в каталоге.
 *
 * Здесь — что на баннере написано и когда он прячется сам. Данные приходят из
 * функции базы `get_banner_cards`: строка `banners` и факты о товарах раздела,
 * бренда или одной игрушки.
 */

type CardRow = Database['public']['Functions']['get_banner_cards']['Returns'][number]
/** Генератор типов не знает, что столбцы функции бывают пустыми, — вот они. */
type EmptyColumn = 'label' | 'image_url' | 'design' | 'cta_link' | 'category_id' | 'brand_id' | 'product_id'
  | 'target_name' | 'target_href' | 'logo_url' | 'min_price' | 'max_price' | 'min_discount' | 'max_discount'
export type BannerCardRow = { [K in keyof CardRow]: K extends EmptyColumn ? CardRow[K] | null : CardRow[K] }

/** Где баннер стоит на главной. Значения — колонка `banners.placement`. */
export const HOME_BANNER_PLACES = ['homepage_hero', 'homepage_sections', 'homepage_brands'] as const
export type HomeBannerPlace = typeof HOME_BANNER_PLACES[number]

/** Восемь цветов магазина. Всегда один ровный цвет: без переходов и узоров. */
export const POSTER_COLORS = [
  { hex: '#f4502f', name: 'Оранжевый' },
  { hex: '#ee3d86', name: 'Розовый' },
  { hex: '#6b4eff', name: 'Фиолетовый' },
  { hex: '#2f6fff', name: 'Синий' },
  { hex: '#0094b8', name: 'Голубой' },
  { hex: '#0f9d8a', name: 'Изумрудный' },
  { hex: '#ffd300', name: 'Жёлтый' },
  { hex: '#ff8fbf', name: 'Светло-розовый' },
] as const

export const POSTER_STICKERS = ['discount', 'price', 'text', 'none'] as const
export type PosterSticker = typeof POSTER_STICKERS[number]

/** Скидку меньше этой наклейка не кричит: «ух ты! −5%» — это не «ух ты». */
export const POSTER_MIN_DISCOUNT = 10

/**
 * Где стоят игрушка и наклейка, в точках макета. Точку в пиксели переводит
 * `--u` в Poster.vue. Поперёк считаем от правого края, а в телефонном слайде —
 * от середины; вверх — от низа.
 */
export interface PosterPlace {
  /** размер фразы */
  fs: number
  /** ширина игрушки */
  w: number
  /** середина игрушки */
  x: number
  /** низ игрушки */
  b: number
  /** наклон, градусы */
  r: number
  /** середина наклейки */
  mx: number
  my: number
}
const PLACE_KEYS = ['fs', 'w', 'x', 'b', 'r', 'mx', 'my'] as const

/** Колонка `banners.design`. */
export interface PosterDesign {
  bg: string
  /** Вырезанная игрушка в пикселях: из неё считаются размеры файлов. */
  size: [number, number]
  /** Логотип бренда с вырезанным фоном; нет — берётся из карточки бренда. */
  logo?: string
  sticker?: PosterSticker
  stickerText?: string
  /** s — телефон, m — планшет (у карточки — компьютер), l — слайд на компьютере */
  places: { s: PosterPlace, m: PosterPlace, l?: PosterPlace }
  stage?: PosterStage
}

/**
 * Баннер со сценой: вместо одной игрушки — готовый лист, на нём фон и игрушки с
 * тенями. Слова, цена и наклейка по-прежнему живые. Лист стоит на тех же местах,
 * что и игрушка: `w`, `x`, `b` в `places` — его ширина, середина и низ.
 */
export interface PosterStage {
  /** Какая сцена и какого цвета: их знает только студия. */
  set: string
  wall: string
  /** Остальные игрушки на листе: кончится любая — баннер прячется. */
  toys: string[]
  /** Размер листа в точках: l — компьютер, планшет и карточка, s — телефонный слайд. */
  l: [number, number]
  s?: [number, number]
  /** Студия: лист только что нарисован, на хранилище его ещё нет. */
  draft?: { l: string, s?: string }
}

/** Всё, что нужно для отрисовки. Едет в payload главной — лишнего не класть. */
export interface PosterCard {
  id: string
  href: string
  phrase: string
  /** Раздел, бренд или игрушка. */
  name: string
  /** Строка под фразой на слайде: «Малышам от 1 190 ₸». */
  label: string
  /** «от 5 890 ₸»; пусто, если баннер не о товарах или цена уже на наклейке. */
  price: string
  /** «32 товара»; пусто у одной игрушки. */
  count: string
  sticker: { top: string, big: string } | null
  /** Знак бренда: путь файла. Пусто — название буквами. */
  logo: string | null
  image: string
  design: PosterDesign
}

const HEX = /^#[0-9a-f]{6}$/i

/**
 * Белые буквы, пока контраст с фоном не ниже 3 (порог WCAG для крупных), иначе
 * тёмные: на жёлтом и светло-розовом белое не читается.
 */
export function posterInk(bg: string): 'light' | 'dark' {
  const channel = (i: number) => {
    const c = Number.parseInt(bg.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
  return 1.05 / (luminance + 0.05) >= 3 ? 'light' : 'dark'
}

const numeric = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

function parsePlace(raw: unknown): PosterPlace | null {
  const p = raw as Record<string, unknown> | null | undefined
  return p && PLACE_KEYS.every(k => numeric(p[k])) ? p as unknown as PosterPlace : null
}

const pair = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && v.every(n => numeric(n) && n > 0)

/** Лист со сценой из базы; `null` — без него баннер был бы пустым цветом. */
function parseStage(raw: unknown): PosterStage | null {
  const g = raw as Partial<PosterStage> | null
  if (!g || typeof g.set !== 'string' || typeof g.wall !== 'string' || !pair(g.l) || (g.s !== undefined && !pair(g.s)))
    return null
  return { ...g, set: g.set, wall: g.wall, l: g.l, toys: Array.isArray(g.toys) ? g.toys.filter(id => typeof id === 'string') : [] }
}

/** Оформление из базы; `null` — недоделано, такой баннер на сайт не идёт. */
export function parsePosterDesign(raw: unknown): PosterDesign | null {
  const d = raw as (Partial<PosterDesign> & { places?: Record<string, unknown> }) | null | undefined
  const s = parsePlace(d?.places?.s)
  const m = parsePlace(d?.places?.m)
  const l = parsePlace(d?.places?.l)
  if (!d || typeof d.bg !== 'string' || !HEX.test(d.bg) || !s || !m)
    return null
  const stage = d.stage === undefined ? undefined : parseStage(d.stage)
  if (!pair(d.size) || stage === null)
    return null
  return { ...d, bg: d.bg, size: d.size, places: l ? { s, m, l } : { s, m }, stage }
}

/** Ширина файлов листа: `uhti-roboty-l-1100.webp`… Самый крупный — для чётких экранов. */
export const STAGE_STEPS = { l: [1100, 1760, 2400], s: [600, 900, 1120] } as const

export const stageFile = (base: string, shot: 'l' | 's', width: number) => `${base}-${shot}-${width}.webp`

/** Все файлы листов баннера. */
export function stageFiles(base: string, stage: PosterStage): string[] {
  return (['l', 's'] as const).flatMap(shot => stage[shot] ? STAGE_STEPS[shot].map(width => stageFile(base, shot, width)) : [])
}

/**
 * Длинные стороны файлов игрушки: `korabl-400.webp`, `korabl-640.webp`…
 * Последний — исходный размер; ступенька вплотную к нему не нужна.
 */
export function posterSteps([w, h]: [number, number]): number[] {
  const max = Math.max(w, h)
  return [...[400, 640, 960].filter(n => n < max * 0.85), max]
}

/** `srcset` считается по настоящей ширине: у высокой куклы 640 — это высота. */
export function posterSrcset(base: string, size: [number, number], toUrl: (path: string) => string): string {
  const max = Math.max(...size)
  return posterSteps(size).map(n => `${toUrl(`${base}-${n}.webp`)} ${Math.round(size[0] * n / max)}w`).join(', ')
}

/** Наклейка «ух ты!». `null` — клеить нечего. */
export function posterSticker(row: BannerCardRow, design: PosterDesign): PosterCard['sticker'] {
  const kind = design.sticker ?? 'discount'
  if (kind === 'text')
    return design.stickerText?.trim() ? { top: 'ух ты!', big: design.stickerText.trim() } : null
  if (kind === 'price') {
    if (row.min_price == null)
      return null
    return { top: row.min_price === row.max_price ? 'ух ты!' : 'ух ты! от', big: formatTenge(row.min_price) }
  }
  const discount = Math.round(row.max_discount ?? 0)
  if (kind === 'none' || discount < POSTER_MIN_DISCOUNT)
    return null
  return { top: row.min_discount === row.max_discount ? 'ух ты!' : 'ух ты! до', big: `−${discount}%` }
}

/** Ширина знаков Onest 800 в долях размера буквы — чтобы слово влезло в круг. */
const WIDE: Record<string, number> = { '%': 0.9, '−': 0.6, '₸': 0.62, ' ': 0.25, '\u00A0': 0.25, '.': 0.3, ',': 0.3, '!': 0.32 }

export function posterStickerScale(big: string): number {
  const width = [...big].reduce((sum, c) => sum + (WIDE[c] ?? 0.64), 0)
  return Number(Math.min(0.37, 0.74 / Math.max(width, 1)).toFixed(3))
}

/**
 * Почему баннера сейчас нет на сайте. `null` — всё в порядке.
 *
 * Правило одно: баннер не обещает того, чего купить нельзя. Кончилась игрушка
 * с картинки или весь раздел — баннер уходит сам и сам возвращается.
 */
export function posterHiddenReason(row: BannerCardRow): string | null {
  const design = parsePosterDesign(row.design)
  if (!row.phrase?.trim() || !row.image_url || !design || (row.placement === 'homepage_hero' && !design.places.l))
    return 'баннер не доделан'
  if (row.about === 'link')
    return row.cta_link ? null : 'не указано, куда ведёт'
  if (row.about === 'category' && !row.category_id)
    return 'раздел удалён'
  if (row.about === 'brand' && !row.brand_id)
    return 'бренд удалён'
  if (!row.product_id)
    return 'игрушка с картинки удалена'
  if (!row.toy_on_sale)
    return 'игрушка с картинки закончилась или снята с продажи'
  if (!row.product_count)
    return row.about === 'brand' ? 'у бренда нет товаров в наличии' : 'в разделе нет товаров в наличии'
  return null
}

/** Баннер для сайта. `null` — показывать нельзя, почему — `posterHiddenReason`. */
export function toPosterCard(row: BannerCardRow): PosterCard | null {
  return posterHiddenReason(row) ? null : drawPosterCard(row)
}

/** Строка базы → баннер, даже если он спрятан: так его видит админка. */
export function drawPosterCard(row: BannerCardRow): PosterCard | null {
  const design = parsePosterDesign(row.design)
  if (!design || !row.image_url)
    return null

  const name = row.label?.trim() || row.target_name || ''
  // Дважды одну цену не пишем
  const price = row.min_price == null || design.sticker === 'price'
    ? ''
    : row.min_price === row.max_price ? formatTenge(row.min_price) : `от\u00A0${formatTenge(row.min_price)}`

  return {
    id: row.id,
    href: row.cta_link || row.target_href || '/',
    phrase: row.phrase.trim(),
    name,
    label: !price ? name : row.about === 'product' ? `${name}, ${price}` : `${name} ${price}`,
    price,
    count: row.about === 'product' || !row.product_count
      ? ''
      : `${row.product_count}\u00A0${pluralRu(row.product_count, 'товар', 'товара', 'товаров')}`,
    sticker: posterSticker(row, design),
    logo: row.about === 'brand' ? design.logo ?? row.logo_url ?? null : null,
    image: row.image_url,
    design,
  }
}

export type HomeBanners = Record<HomeBannerPlace, PosterCard[]>

export function emptyHomeBanners(): HomeBanners {
  return { homepage_hero: [], homepage_sections: [], homepage_brands: [] }
}

/** Разложить по местам. Порядок — как отдала база (`display_order`, затем `id`). */
export function groupHomeBanners(rows: BannerCardRow[]): HomeBanners {
  const groups = emptyHomeBanners()
  for (const row of rows) {
    const card = toPosterCard(row)
    if (card && row.placement in groups)
      groups[row.placement as HomeBannerPlace].push(card)
  }
  return groups
}

/** Переменные для Poster.vue: цвета и места игрушки в каждом виде. */
export function posterVars({ design, sticker }: Pick<PosterCard, 'design' | 'sticker'>): Record<string, string> {
  const onYellow = design.bg.toLowerCase() === '#ffd300'
  const vars: Record<string, string> = {
    '--bg': design.bg,
    '--ink': posterInk(design.bg) === 'light' ? '#fff' : '#17181c',
    // Наклейка жёлтая; на жёлтом фоне она бы пропала — там красная
    '--mark': onYellow ? '#e3262e' : '#ffd300',
    '--mark-ink': onYellow ? '#fff' : '#17181c',
  }
  if (sticker)
    vars['--mk'] = String(posterStickerScale(sticker.big))
  for (const [look, place] of Object.entries(design.places)) {
    for (const key of PLACE_KEYS)
      vars[`--${look}-${key}`] = String(place[key])
  }
  return vars
}

/**
 * Фраза в каждом виде: крупнее `max` букв не делаем, `width` — место от начала
 * строки до края. На телефонном слайде игрушка стоит под словами, в остальных
 * видах — сбоку, и место кончается у неё.
 */
const PHRASE = {
  hero: { s: { max: 57, width: 350 }, m: { max: 84, width: 688 }, l: { max: 134, width: 1296 } },
  card: { s: { max: 28, width: 290 }, m: { max: 48, width: 660 }, l: { max: 48, width: 660 } },
}

/**
 * Размер букв под новую фразу. `before` и `after` — ширина самой длинной
 * строки прежней и новой фразы в долях размера букв (меряет браузер).
 *
 * Прежняя подобрана руками и бывает шире: у игрушки пустой угол, и слова
 * заходят в него. Столько же места получает и новая.
 */
export function refitPhrase(design: PosterDesign, look: 'hero' | 'card', before: number, after: number): PosterDesign {
  const places = Object.fromEntries(Object.entries(design.places).map(([key, place]) => {
    const { max, width } = PHRASE[look][key as 's' | 'm' | 'l']
    const free = look === 'hero' && key === 's' ? width : width + place.x - place.w / 2
    const fs = Math.min(max, Math.max(free, place.fs * before) / after)
    return [key, { ...place, fs: Math.round(fs * 10) / 10 }]
  })) as PosterDesign['places']
  return { ...design, places }
}
