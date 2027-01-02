import type { StageSet } from '@/utils/studio/sets'
import { describe, expect, it } from 'vitest'
import { STAGE_SETS } from '@/utils/studio/sets'
import { trickOf, TRICKS } from '@/utils/studio/tricks'
import { casesOf, expectPlaced } from '../mocks/stageCast'

/** Приёмы библиотеки идей: расстановка на всех местах. Отдельно от сцен — чтобы проверялись разом, а не по очереди. */

const tricks = (STAGE_SETS as readonly StageSet[]).filter(s => trickOf(s.id))

describe('приёмы', () => {
  it('каждый есть в каталоге сцен, и наоборот', () => {
    expect(tricks.map(s => s.id).sort()).toEqual(Object.keys(TRICKS).sort())
    for (const set of STAGE_SETS as readonly StageSet[])
      expect(set.stand !== 'trick' || !!trickOf(set.id)?.place, set.name).toBe(true)
  })

  it.each(casesOf(tricks))('$set.name, $who, игрушек $toys.length: на местах, крупно и не под словами', expectPlaced)
})
