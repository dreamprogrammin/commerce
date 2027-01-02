import { existsSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { IDEA_GROUPS, ideaName, ideaOf, IDEAS, ideasFor } from '@/utils/studio/library'
import { phraseProblem } from '@/utils/studio/phrases'
import { PLAIN, STAGE_SETS } from '@/utils/studio/sets'

/** Библиотека идей: у каждой идеи есть всё, что нужно владельцу и роботу. */

const picture = (path: string) => `public/studio/${path}.webp`

describe('библиотека идей', () => {
  it('идея есть у каждой сцены, у каждого приёма и у ровного цвета', () => {
    expect(IDEAS.map(i => i.id).sort()).toEqual([PLAIN, ...STAGE_SETS.map(s => s.id)].sort())
    expect(new Set(IDEAS.map(i => i.name)).size).toBe(IDEAS.length)
    for (const { id, name } of IDEA_GROUPS)
      expect(IDEAS.filter(i => i.group === id).length, name).toBeGreaterThan(2)
  })

  it.each(IDEAS.map(i => [i.name, i] as const))('«%s»: картинка на месте, образцы годятся в дело', (_, idea) => {
    expect(existsSync(picture(`ideas/${idea.id}`))).toBe(true)
    // Робот смотрит на все картинки сразу: тяжёлые раздули бы сборку сервера
    expect(statSync(picture(`ideas/${idea.id}`)).size).toBeLessThan(40_000)
    for (const phrase of idea.says)
      expect(phraseProblem(phrase, '', []), phrase).toBeNull()
    expect(idea.joke).toMatch(/[^.]$/)
  })

  it('предлагаем только то, на что хватает игрушек, и по сезону', () => {
    const july = ideasFor(1, 7).map(i => i.id)
    expect(july).toContain('shadow')
    expect(july).not.toContain('globe')
    expect(july).not.toContain('dream')
    expect(ideasFor(1, 12).map(i => i.id)).toContain('globe')
    expect(ideasFor(4, 12)).toHaveLength(IDEAS.length)
  })

  it('без сцены — ровный цвет; чужого имени не знаем', () => {
    expect(ideaOf(null)?.id).toBe(PLAIN)
    expect(ideaName('shadow')).toBe('Тень великана')
    expect(ideaOf('нет такой')).toBeNull()
  })
})
