import type { StudioLook } from '@/utils/studio/compose'
import type { Pixels } from '@/utils/studio/cutout'
import type { Measure } from '@/utils/studio/scene'
import type { SetId, StageSet } from '@/utils/studio/sets'
import { expect } from 'vitest'
import { rankColors } from '@/utils/studio/colors'
import { compose, emptyLook } from '@/utils/studio/compose'
import { STUDIO_PLACES } from '@/utils/studio/places'
import { mapToy, SPECS } from '@/utils/studio/scene'
import { ACCENTS } from '@/utils/studio/sets'

/** Игрушки-пятна для проверки сцен и приёмов: расставить их можно и без картинок. */

/** Игрушка-пятно: эллипс с двумя ногами, чтобы было на чём стоять. */
export function toyOf(width: number, height: number, [r, g, b]: [number, number, number]) {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [u, v] = [(x + 0.5) / width * 2 - 1, (y + 0.5) / height * 2 - 1]
      const leg = v > 0.4 && Math.abs(Math.abs(u) - 0.55) < 0.16
      if (u * u + v * v < 1 || leg)
        data.set([r, g, b, 255], (y * width + x) * 4)
    }
  }
  const pixels: Pixels = { data, width, height }
  return { size: [width, height] as [number, number], map: mapToy(pixels), rank: rankColors(pixels), duo: rankColors(pixels, ACCENTS) }
}
export const RED: [number, number, number] = [214, 40, 34]
export const CAST = {
  машины: [toyOf(240, 110, RED), toyOf(200, 150, [40, 40, 44]), toyOf(220, 120, [240, 180, 30]), toyOf(160, 120, [30, 90, 200])],
  куклы: [toyOf(90, 240, [240, 180, 160]), toyOf(80, 230, RED), toyOf(100, 240, [60, 60, 70]), toyOf(150, 160, [250, 250, 250])],
  всякие: [toyOf(180, 180, [30, 160, 120]), toyOf(240, 90, RED), toyOf(80, 240, [120, 60, 200]), toyOf(150, 130, [250, 210, 40])],
}

/** Ширина строки, как у Onest 800: в среднем 0,61 размера букв на знак. */
const measure: Measure = text => text.length * 0.61
const subject = { about: 'category', id: 'c', name: 'Машинки', href: '/catalog/x', logo: null, count: 20, minPrice: 1190, maxPrice: 9900, minDiscount: 0, maxDiscount: 25, toys: [] } as const

export function bannerOf(set: SetId, place: typeof STUDIO_PLACES[number]['id'], toys: ReturnType<typeof toyOf>[], phrase = 'Кто первый к бабушке?', more: Partial<StudioLook> = {}) {
  const [toy, ...crew] = toys
  return compose(place, { subject: { ...subject, toys: [] }, toyId: 't', image: 'x', toy: toy!, crew, crewIds: crew.map((_, i) => `t${i}`), look: { ...emptyLook(), phrase, set, ...more }, measure })!
}

/** Приёмы, у которых игрушка нарочно уходит за край: крупный план не помещается в кадр, а низ прячется за холмом, в коробке, за бортом автомата. */
const BEYOND: Partial<Record<SetId, 'sides' | 'foot'>> = { closeup: 'sides', peek: 'foot', claw: 'foot', torn: 'foot', parcel: 'foot' }

/** Все случаи для этих сцен: каждая компания, от самой маленькой до самой большой. */
export function casesOf(sets: readonly StageSet[]) {
  return sets.flatMap(set => Object.entries(CAST).flatMap(([who, toys]) =>
    Array.from({ length: set.toys[1] - set.toys[0] + 1 }, (_, i) => ({ set, who, toys: toys.slice(0, set.toys[0] + i) }))))
}

/** На всех местах: игрушки в кадре, крупно и не под словами. */
export function expectPlaced({ set, toys }: ReturnType<typeof casesOf>[number]) {
  for (const { id: place, scenes } of STUDIO_PLACES) {
    const done = bannerOf(set.id as SetId, place, toys)
    expect(done.stage?.set).toBe(set.id)
    for (const id of scenes) {
      const scene = done.scenes[id]!
      const spec = SPECS[id]
      expect(scene.tight, `${place}/${id}: слова на игрушках`).toBe(false)
      // Одну игрушку приём может поставить и трижды, а вторую — показать только тенью
      expect(new Set(scene.toys!.map(t => t.n)).size).toBe(set.id === 'shadow' ? 1 : toys.length)
      const beyond = BEYOND[set.id as SetId]
      const main = scene.toys!.find(t => t.n === 0)!
      // Главная видна вся; соседка у края может уйти за него, но не больше чем на четверть
      for (const t of beyond === 'sides' ? [] : scene.toys!) {
        const slack = t === main ? 0.06 : 0.27
        expect(t.x - t.w / 2, `${id}: слева`).toBeGreaterThan(-t.w * slack)
        expect(t.x + t.w / 2, `${id}: справа`).toBeLessThan(spec.w + t.w * slack + (spec.w > 700 && spec.w < 1400 ? 50 : 0))
        expect(t.y - t.h / 2, `${id}: сверху`).toBeGreaterThan(-t.h * 0.06)
        expect(t.y + t.h * (beyond ? 0 : 0.5), `${id}: снизу`).toBeLessThan(spec.h - (spec.band ?? 0) + 14)
      }
      if (beyond === 'sides')
        expect(main.w * main.h, `${id}: план не крупный`).toBeGreaterThan(spec.w * spec.h * 0.2)
      // Буквы не мельче половины самых крупных
      expect(scene.size, `${id}: мелкая фраза`).toBeGreaterThan(spec.head * 0.42)
      // Лист достаёт до краёв: на картинке иначе вышла бы пустая полоса
      if (['post', 'story', 'print'].includes(id)) {
        expect(scene.toy.x - scene.toy.w / 2).toBeLessThanOrEqual(0.5)
        expect(scene.toy.x + scene.toy.w / 2).toBeGreaterThanOrEqual(spec.w - 0.5)
        expect(scene.toy.y - scene.toy.h / 2).toBeLessThanOrEqual(0.5)
        expect(scene.toy.y + scene.toy.h / 2).toBeGreaterThanOrEqual(spec.h - (spec.band ?? 0) - 0.5)
      }
    }
  }
}
