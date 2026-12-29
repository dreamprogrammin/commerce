import type { ColorFit } from './colors'
import type { StudioPlace } from './places'
import type { Measure, Nudge, Scene, SceneId, ToyMap, ToyPose } from './scene'
import type { StudioSubject } from './subject'
import type { PosterCard, PosterDesign, PosterPlace, PosterSticker } from '@/utils/bannerPoster'
import { drawPosterCard, posterInk } from '@/utils/bannerPoster'
import { pickColor } from './colors'
import { homePlace, placeOf } from './places'
import { arrange, breakPhrase, toPlace, wordsOf } from './scene'
import { toBannerRow } from './subject'

/** Что на баннере написано и как он выглядит. Одно на все места. */
export interface StudioLook extends ToyPose {
  phrase: string
  /** Как назвать игрушку или раздел; пусто — имя из каталога. */
  label: string
  /** `null` — цвет подбирается под игрушку. */
  bg: string | null
  sticker: PosterSticker
  stickerText: string
}

export const emptyLook = (): StudioLook => ({ phrase: '', label: '', bg: null, sticker: 'discount', stickerText: '', show: 'auto', tilt: 0, face: null })

/** Вырезанная игрушка: размер, карта и подходящие цвета. */
export interface ToyFacts { size: [number, number], map: ToyMap, rank: ColorFit[] }

export type Nudges = Partial<Record<SceneId, Nudge>>

export interface Composed {
  place: StudioPlace
  bg: string
  /** Баннер для сайта и предпросмотра. */
  card: PosterCard
  scenes: Partial<Record<SceneId, Scene>>
}

const NOWHERE: PosterPlace = { fs: 1, w: 1, x: 0, b: 0, r: 0, mx: 0, my: 0 }

/** Планшетный вид в студии не показываем: он повторяет сдвиги компьютера в своём масштабе. */
function tabletNudge(nudge: Nudge | undefined): Nudge | undefined {
  return nudge && { dx: nudge.dx * 0.55, dy: nudge.dy * 0.95, zoom: nudge.zoom, mark: null }
}

/** На слайде лежит белая шапка сайта: на жёлтом её не видно. */
const fitsPlace = (hex: string, place: StudioPlace) => place !== 'slide' || posterInk(hex) === 'light'

/** Разложить баннер для одного места. `image` — путь игрушки без размера или `blob:`. */
export function compose(place: StudioPlace, { subject, toyId, image, toy, look, nudges = {}, logo = null, taken = [], measure }: {
  subject: StudioSubject
  toyId: string | null
  image: string
  toy: ToyFacts
  look: StudioLook
  nudges?: Nudges
  /** Знак бренда: картинка и её ширина к высоте. */
  logo?: { url: string, ratio: number } | null
  /** Цвета баннеров, которые уже стоят рядом. */
  taken?: readonly string[]
  measure: Measure
}): Composed | null {
  const spot = placeOf(place)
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
