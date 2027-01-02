import type { ColorFit } from './colors'
import type { StudioPlace } from './places'
import type { Measure, Nudge, Scene, SceneId, ToyMap, ToyPose } from './scene'
import type { SetId, Shot } from './sets'
import type { Moves, Room, Staged } from './stage'
import type { StudioSubject } from './subject'
import type { Twist } from './tricks/kit'
import type { PosterCard, PosterDesign, PosterPlace, PosterSticker } from '@/utils/bannerPoster'
import { drawPosterCard, posterInk } from '@/utils/bannerPoster'
import { edgeColor } from './backdrop'
import { losesToy, pickColor, rankTogether } from './colors'
import { homePlace, placeOf } from './places'
import { arrange, breakPhrase, toPlace, wordsOf } from './scene'
import { DUOS, fitsSet, setOf, SHOTS } from './sets'
import { arrangeStage, breakForStage, fartherRooms, roomFor, shotOf, stageToys } from './stage'
import { toBannerRow } from './subject'
import { noTwist } from './tricks/kit'

/** Что на баннере написано и как он выглядит. Одно на все места. */
export interface StudioLook extends ToyPose {
  phrase: string
  /** Как назвать игрушку или раздел; пусто — имя из каталога. */
  label: string
  /** `null` — цвет подбирается под игрушку. */
  bg: string | null
  /** Сцена; `null` — ровный цвет и одна игрушка. */
  set: SetId | null
  /** Второй цвет сцены; `null` — подбирается к первому. */
  accent: string | null
  /** Звук, рисунок мелом и куда смотрит игрушка — для приёмов, которым это нужно. */
  twist: Twist
  sticker: PosterSticker
  stickerText: string
}

export const emptyLook = (): StudioLook => ({ phrase: '', label: '', bg: null, set: null, accent: null, twist: noTwist(), sticker: 'discount', stickerText: '', show: 'auto', tilt: 0, face: null })

/** Вырезанная игрушка: размер, карта и подходящие цвета. */
export interface ToyFacts {
  size: [number, number]
  map: ToyMap
  rank: ColorFit[]
  /** То же для вторых цветов сцен, `ACCENTS`. */
  duo: ColorFit[]
}

export type Nudges = Partial<Record<SceneId, Nudge>>

/** Что владелец подвинул на листе: по кадру и по игрушке. */
export type StageMoves = Partial<Record<Shot, Moves>>

export interface Composed {
  place: StudioPlace
  bg: string
  /** Баннер для сайта и предпросмотра. */
  card: PosterCard
  scenes: Partial<Record<SceneId, Scene>>
  /** Баннер со сценой: что и какими цветами рисовать на листах. */
  stage?: { set: SetId, wall: string, accent: string, sheets: Partial<Record<Shot, Staged>> }
}

/** Лист сцены на сайте, в точках: у телефонного верх обрезан — он нужен только Stories. */
export const SITE_SHEET: Record<Shot, [w: number, h: number]> = { l: [SHOTS.l.w, SHOTS.l.h], s: [SHOTS.s.w, 640] }

const NOWHERE: PosterPlace = { fs: 1, w: 1, x: 0, b: 0, r: 0, mx: 0, my: 0 }

/** Планшетный вид в студии не показываем: он повторяет сдвиги компьютера в своём масштабе. */
function tabletNudge(nudge: Nudge | undefined): Nudge | undefined {
  return nudge && { dx: nudge.dx * 0.55, dy: nudge.dy * 0.95, zoom: nudge.zoom, mark: null }
}

/** На слайде лежит белая шапка сайта: на жёлтом её не видно. */
const fitsPlace = (hex: string, place: StudioPlace) => place !== 'slide' || posterInk(hex) === 'light'

/** Разложить баннер для одного места. `image` — путь игрушки без размера или `blob:`. */
export function compose(place: StudioPlace, options: {
  subject: StudioSubject
  toyId: string | null
  image: string
  toy: ToyFacts
  /** Остальные игрушки сцены, крупная — первой. */
  crew?: readonly ToyFacts[]
  /** Их товары: кончится любая — баннер спрячется. */
  crewIds?: readonly string[]
  look: StudioLook
  nudges?: Nudges
  moves?: StageMoves
  /** Знак бренда: картинка и её ширина к высоте. */
  logo?: { url: string, ratio: number } | null
  /** Цвета баннеров, которые уже стоят рядом. */
  taken?: readonly string[]
  measure: Measure
}): Composed | null {
  const { subject, toyId, image, toy, crew = [], look, nudges = {}, logo = null, taken = [], measure } = options
  const spot = placeOf(place)
  const set = look.set && setOf(look.set)
  if (set && fitsSet(set, crew.length + 1))
    return composeStage(place, options)
  const bg = look.bg && fitsPlace(look.bg, place) ? look.bg : pickColor(toy.rank, { dark: place === 'slide', taken })
  const lines = breakPhrase(look.phrase, spot.scenes, spot.look === 'picture' ? 3 : 2, toy.map, look.show, measure)
  const design: PosterDesign = {
    bg,
    size: toy.size,
    sticker: look.sticker,
    ...(look.sticker === 'text' ? { stickerText: look.stickerText.trim() } : {}),
    ...(logo ? { logo: logo.url } : {}),
    places: { s: NOWHERE, m: NOWHERE, l: NOWHERE },
  }
  // Знак не загрузился — на табличке будет название буквами
  const card = drawPosterCard(toBannerRow({ ...subject, logo: null }, {
    place: homePlace(place, subject.about) ?? 'homepage_hero',
    phrase: lines.join('\n'),
    label: look.label,
    toyId,
    image,
    design,
  }))
  if (!card)
    return null

  const words = wordsOf(card, spot.look, card.logo && logo ? logo.ratio : null)
  const scenes: Composed['scenes'] = {}
  for (const id of spot.scenes)
    scenes[id] = arrange(id, words, toy.map, look, measure, nudges[id] ?? (id === 'hero-m' ? tabletNudge(nudges['hero-l']) : undefined))

  const { 'hero-s': hs, 'hero-m': hm, 'hero-l': hl, 'card-s': cs, 'card-m': cm } = scenes
  if (hs && hm && hl)
    design.places = { s: toPlace(hs), m: toPlace(hm), l: toPlace(hl) }
  else if (cs && cm)
    design.places = { s: toPlace(cs), m: toPlace(cm) }
  return { place, bg, card: { ...card, design }, scenes }
}

/** Цвета сцены: стена — чтобы не терялись игрушки, второй цвет — в пару к ней. */
export function stageColors(set: SetId, place: StudioPlace, toys: readonly ToyFacts[], look: Pick<StudioLook, 'bg' | 'accent'>, taken: readonly string[]): { wall: string, accent: string } {
  const { walls, duos } = setOf(set)!
  const rank = rankTogether(toys.map(t => t.rank))
  const fits = (hex: string) => fitsPlace(hex, place) && (walls?.includes(hex) ?? true)
  const wall = look.bg && fits(look.bg) ? look.bg : pickColor(walls ? rank.filter(c => walls.includes(c.hex)) : rank, { dark: place === 'slide', taken })
  if (look.accent)
    return { wall, accent: look.accent }
  // Первая пара — лучшая на вид; уступает, только если игрушка на ней пропадёт
  const pairs = (duos ?? DUOS[wall]!).filter(hex => hex !== wall)
  const duo = rankTogether(toys.map(t => t.duo))
  return { wall, accent: pairs.find(hex => !losesToy(duo, hex)) ?? pairs[0]! }
}

/** На скольких видах слова легли на картинку. */
const crowded = (views: readonly Scene[]) => views.filter(scene => scene.tight).length

/** Баннер со сценой: игрушки расставлены на листе, лист — на месте баннера. */
function composeStage(place: StudioPlace, { subject, toyId, image, toy, crew = [], crewIds = [], look, nudges = {}, moves = {}, logo = null, taken = [], measure }: Parameters<typeof compose>[1]): Composed | null {
  const spot = placeOf(place)
  const set = setOf(look.set!)!
  const toys = [toy, ...crew]
  const { wall, accent } = stageColors(look.set!, place, toys, look, taken)
  const lines = breakForStage(look.phrase, spot.scenes, measure, !!logo && spot.look !== 'card')
  const design: PosterDesign = {
    bg: edgeColor(set, wall),
    size: SITE_SHEET[spot.look === 'picture' ? 's' : 'l'],
    sticker: look.sticker,
    ...(look.sticker === 'text' ? { stickerText: look.stickerText.trim() } : {}),
    ...(logo ? { logo: logo.url } : {}),
    places: { s: NOWHERE, m: NOWHERE, l: NOWHERE },
    stage: { set: set.id, wall, toys: [...crewIds], l: SITE_SHEET.l, ...(place === 'slide' ? { s: SITE_SHEET.s } : {}) },
  }
  const card = drawPosterCard(toBannerRow({ ...subject, logo: null }, {
    place: homePlace(place, subject.about) ?? 'homepage_hero',
    phrase: lines.join('\n'),
    label: look.label,
    toyId,
    image,
    design,
  }))
  if (!card)
    return null

  const words = { ...wordsOf(card, spot.look, card.logo && logo ? logo.ratio : null), wrap: true as const }
  const maps = toys.map(t => t.map)
  const sheets: Partial<Record<Shot, Staged>> = {}
  const scenes: Composed['scenes'] = {}
  for (const shot of new Set(spot.scenes.map(shotOf))) {
    const views = spot.scenes.filter(id => shotOf(id) === shot)
    const own = moves[shot]?.some(Boolean) ? moves[shot] : undefined
    const stage = (room: Room, moved = own) => stageToys(set, shot, maps, { room, tilt: look.tilt, moves: moved, twist: look.twist, face: look.face })
    const show = (staged: Staged) => views.map(id => arrangeStage(id, words, staged, look.face, measure, nudges[id]))
    // Первый вид каждого листа — главный: по нему делим место между словами и игрушками
    const [main] = views
    let [sheet, best]: [Staged | null, number] = [null, -Infinity]
    for (const cap of [1, 0.88, 0.76]) {
      const staged = stage(roomFor(shot, main!, words, measure, cap))
      const scene = arrangeStage(main!, words, staged, look.face, measure, nudges[main!], cap)
      const area = staged.toys.reduce((sum, t) => sum + t.w * t.h, 0)
      const score = Math.log(scene.size) + 0.42 * Math.log(area) - (scene.tight ? 3 : 0)
      if (score > best)
        [sheet, best] = [staged, score]
    }
    // Длинное название легло на картинку — отодвинем её. Решаем по нетронутой
    // расстановке: иначе картинка прыгала бы, пока владелец двигает игрушку
    let calm = own ? stage(sheet!.room, []) : sheet!
    let ready = show(calm)
    for (const room of fartherRooms(shot, calm.room)) {
      if (!crowded(ready))
        break
      const staged = stage(room, [])
      const next = show(staged)
      if (crowded(next) < crowded(ready))
        [calm, ready] = [staged, next]
    }
    sheets[shot] = own ? stage(calm.room) : calm
    for (const scene of own ? show(sheets[shot]!) : ready)
      scenes[scene.id] = scene
  }

  const { 'hero-s': hs, 'hero-m': hm, 'hero-l': hl, 'card-s': cs, 'card-m': cm } = scenes
  if (hs && hm && hl)
    design.places = { s: toPlace(hs), m: toPlace(hm), l: toPlace(hl) }
  else if (cs && cm)
    design.places = { s: toPlace(cs), m: toPlace(cm) }
  return { place, bg: design.bg, card: { ...card, design }, scenes, stage: { set: look.set!, wall, accent, sheets } }
}
