import type { SetId, StageSet } from '@/utils/studio/sets'
import { describe, expect, it } from 'vitest'
import { ideaOf } from '@/utils/studio/library'
import { SHOTS, STAGE_SETS } from '@/utils/studio/sets'
import { trickOf, TRICKS } from '@/utils/studio/tricks'
import { noTwist } from '@/utils/studio/tricks/kit'
import { bannerOf, casesOf, CAST, expectPlaced } from '../mocks/stageCast'

/** Приёмы библиотеки идей: расстановка на всех местах. Отдельно от сцен — чтобы проверялись разом, а не по очереди. */

const tricks = (STAGE_SETS as readonly StageSet[]).filter(s => trickOf(s.id))

describe('приёмы', () => {
  it('каждый есть в каталоге сцен, и наоборот', () => {
    expect(tricks.map(s => s.id).sort()).toEqual(Object.keys(TRICKS).sort())
    for (const set of STAGE_SETS as readonly StageSet[])
      expect(set.stand !== 'trick' || !!trickOf(set.id)?.place, set.name).toBe(true)
  })

  it.each(casesOf(tricks))('$set.name, $who, игрушек $toys.length: на местах, крупно и не под словами', expectPlaced)

  it.each(tricks.map(set => [set.name, set] as const))('«%s»: длинное название раздела не ложится на картинку', (_, set) => {
    for (const toys of [CAST.машины, CAST.куклы]) {
      for (const place of ['slide', 'card'] as const) {
        const { scenes } = bannerOf(set.id as SetId, place, toys.slice(0, set.toys[1]), ideaOf(set.id)!.says[0], { label: 'Радиоуправляемые машинки' })
        for (const [id, { tight }] of Object.entries(scenes))
          expect(tight, `${place}/${id}`).toBe(false)
      }
    }
  })

  it.each(['корона', 'праздник'])('«Мелом», %s: наклейка не закрывает то, что на голове', (sketch) => {
    for (const toy of [...CAST.машины, ...CAST.куклы]) {
      const { scenes, stage } = bannerOf('chalk', 'slide', [toy], 'Я тут главная', { label: 'Радиоуправляемые машинки', twist: { ...noTwist(), sketch } })
      const { toy: sheet, spot, sticker } = scenes['hero-m']!
      const k = sheet.w / SHOTS.l.w
      const [x, y, r] = stage!.sheets.l!.joke!
      const [jx, jy] = [sheet.x + (x - SHOTS.l.x - SHOTS.l.w / 2) * k, sheet.y + (y - SHOTS.l.y - SHOTS.l.h / 2) * k]
      // Задеть сияние можно, саму корону — нет
      expect((sticker!.d / 2 + r * k - Math.hypot(spot.x - jx, spot.y - jy)) / r / k).toBeLessThan(0.3)
    }
  })
})
