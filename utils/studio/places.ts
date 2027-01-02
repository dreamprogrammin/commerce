import type { SceneId } from './scene'
import type { StudioAbout } from './subject'
import type { HomeBannerPlace } from '@/utils/bannerPoster'

/** Куда делаем баннер. Содержание одно и то же — меняется только раскладка. */
export const STUDIO_PLACES = [
  { id: 'slide', name: 'Слайд', where: 'Большой слайдер вверху главной', look: 'hero', scenes: ['hero-l', 'hero-m', 'hero-s'] },
  { id: 'card', name: 'Карточка', where: 'Слайдер в разделах или брендах на главной', look: 'card', scenes: ['card-m', 'card-s'] },
  { id: 'post', name: 'Пост', where: 'Квадрат для Instagram и Telegram, 1080 × 1080', look: 'picture', scenes: ['post'] },
  { id: 'story', name: 'Stories', where: 'Во весь экран телефона, 1080 × 1920', look: 'picture', scenes: ['story'] },
  { id: 'print', name: 'Листовка', where: 'Для печати, А5 с полями под обрез', look: 'picture', scenes: ['print'] },
] as const satisfies readonly { id: string, name: string, where: string, look: 'hero' | 'card' | 'picture', scenes: readonly SceneId[] }[]

export type StudioPlace = typeof STUDIO_PLACES[number]['id']

export const placeOf = (id: StudioPlace) => STUDIO_PLACES.find(p => p.id === id)!

/** Место на главной: карточка о бренде листается в «Популярных брендах», остальные — в «Популярных категориях». */
export function homePlace(id: StudioPlace, about: StudioAbout): HomeBannerPlace | null {
  if (id === 'slide')
    return 'homepage_hero'
  if (id === 'card')
    return about === 'brand' ? 'homepage_brands' : 'homepage_sections'
  return null
}
