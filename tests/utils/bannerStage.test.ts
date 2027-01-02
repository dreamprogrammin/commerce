import type { SetId, StageSet } from '@/utils/studio/sets'
import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CHECKER, EDITOR, ideaBrief, ideaPlan, tasteBlock, TEACHER, WRITER } from '@/server/utils/designerPrompts'
import { parsePosterDesign, POSTER_COLORS, posterInk, stageFiles, toPosterCard } from '@/utils/bannerPoster'
import { hushOf } from '@/utils/studio/backdrop'
import { stageColors } from '@/utils/studio/compose'
import { FIRST_LESSONS } from '@/utils/studio/lessons'
import { ideaOf, IDEAS } from '@/utils/studio/library'
import { DUOS, setFiles, setOf, SHOTS, STAGE_SETS } from '@/utils/studio/sets'
import { pointOn } from '@/utils/studio/stage'
import { clayRamp, parseHex, recolorWall, shadeHex } from '@/utils/studio/tint'
import { trickOf } from '@/utils/studio/tricks'
import { focusOf, noTwist } from '@/utils/studio/tricks/kit'
import { bannerOf, casesOf, CAST, expectPlaced, toyOf } from '../mocks/stageCast'

/** Баннеры со сценой: расстановка игрушек, цвета, файлы и задания роботу. */

const sets = STAGE_SETS as readonly StageSet[]

describe('каталог сцен', () => {
  it('у каждой есть место для каждой игрушки и файлы снимков', () => {
    for (const set of sets) {
      expect(set.toys[0]).toBeGreaterThan(0)
      expect(set.toys[1]).toBeLessThanOrEqual(4)
      for (const shot of ['l', 's'] as const) {
        if (set.stand === 'own')
          expect(set.spots![shot].length).toBeGreaterThanOrEqual(set.toys[1])
        const files = setFiles(set, shot)
        for (const file of files ? [files.base, files.front] : [])
          expect(!file || existsSync(`public${file}`), `нет ${file}`).toBe(true)
      }
      expect(existsSync(`public/studio/sets/${set.id}-mini.webp`), `нет картинки «${set.name}» для студии`).toBe(true)
    }
  })
  it('одну игрушку есть куда поставить, четырёх — тоже', () => {
    for (const n of [1, 2, 3, 4])
      expect(sets.filter(s => n >= s.toys[0] && n <= s.toys[1]).length).toBeGreaterThanOrEqual(3)
  })
  it('уроки говорят о сценах, которые есть', () => {
    for (const { set, idea } of FIRST_LESSONS) {
      expect(set === null || setOf(set)).toBeTruthy()
      expect(idea.length).toBeLessThanOrEqual(200)
    }
  })
})

describe('расстановка', () => {
  it.each(casesOf(sets.filter(s => !trickOf(s.id))))('$set.name, $who, игрушек $toys.length: на местах, крупно и не под словами', expectPlaced)

  it.each(sets.map(set => [set.name, set] as const))('«%s»: длинная подпись не ложится на игрушку', (_, set) => {
    const toys = [toyOf(190, 200, [60, 60, 70]), ...CAST.всякие.slice(1, set.toys[0])]
    const { scenes } = bannerOf(set.id as SetId, 'slide', toys, 'Сам привезу', { label: 'Робот-собака S-Cyber' })
    for (const [id, { tight, lines }] of Object.entries(scenes)) {
      expect(tight, id).toBe(false)
      // Цена остаётся целой, на две строки не рвётся
      expect(lines.at(-1)!.text.replaceAll('\u00A0', ' '), id).toMatch(/от 1 190 ₸$/)
    }
  })

  it('главная крупнее соседок', () => {
    const { l } = bannerOf('arc', 'slide', CAST.всякие.slice(0, 3)).stage!.sheets
    const area = (n: number) => l!.toys.filter(t => t.n === n).map(t => t.w * t.h)[0]!
    expect(area(0)).toBeGreaterThan(area(1))
    expect(area(0)).toBeGreaterThan(area(2))
  })

  it('одна широкая в небе летит, на трассе — стоит', () => {
    const [car] = CAST.машины
    expect(bannerOf('planet', 'slide', [car!]).stage!.sheets.l!.toys[0]!.up).toBeGreaterThan(0)
    expect(bannerOf('road', 'slide', [car!]).stage!.sheets.l!.toys[0]!.up).toBe(0)
  })

  it('игрушек не хватает — ровный цвет, а не пустые кубы', () => {
    const done = bannerOf('cubes', 'slide', CAST.машины.slice(0, 2))
    expect(done.stage).toBeUndefined()
    expect(done.card.design.stage).toBeUndefined()
  })
})

describe('цвета сцены', () => {
  it('стена на снимке становится ровно цветом магазина, темнее — темнее', () => {
    for (const { hex } of POSTER_COLORS) {
      const ramp = clayRamp(hex, 180)
      const at = (g: number) => [...ramp.slice(g * 3, g * 3 + 3)]
      parseHex(hex).forEach((v, i) => expect(Math.abs(at(180)[i]! - v)).toBeLessThanOrEqual(2))
      const light = (g: number) => at(g).reduce((a, b) => a + b, 0)
      for (let g = 20; g <= 250; g += 10)
        expect(light(g)).toBeGreaterThanOrEqual(light(g - 10))
    }
  })
  it('на слайде стена тёмная: поверх лежит белая шапка', () => {
    for (const set of sets) {
      const { wall } = stageColors(set.id as SetId, 'slide', [CAST.машины[0]!], { bg: '#ffd300', accent: null }, [])
      expect(posterInk(wall), set.name).toBe('light')
      expect(set.walls?.includes(wall) ?? true).toBe(true)
    }
  })
  it('у каждой стены есть пара, и сама с собой она не спорит', () => {
    for (const { hex } of POSTER_COLORS) {
      expect(DUOS[hex]!.length).toBeGreaterThanOrEqual(3)
      expect(DUOS[hex]).not.toContain(hex)
    }
  })
  it('темнее и светлее — в нужную сторону', () => {
    const sum = (hex: string) => parseHex(hex).reduce((a, b) => a + b, 0)
    expect(sum(shadeHex('#2f6fff', 0.5))).toBeLessThan(sum('#2f6fff'))
    expect(sum(shadeHex('#2f6fff', 1.5))).toBeGreaterThan(sum('#2f6fff'))
  })
  it('белые слова читаются и на светлом бордюре, а у игрушек он как снят', () => {
    const [width, height] = [176, 83]
    const linear = (v: number) => v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4
    /** Контраст с белым. */
    const white = ([r, g, b]: readonly number[]) => 1.05 / (0.2126 * linear(r!) + 0.7152 * linear(g!) + 0.0722 * linear(b!) + 0.05)
    for (const set of sets.filter(s => s.busy)) {
      for (const { hex } of POSTER_COLORS.filter(c => posterInk(c.hex) === 'light')) {
        const data = new Uint8ClampedArray(width * height * 4).fill(250)
        recolorWall(data, width, clayRamp(hex, set.mid.l), 1, hushOf(set, 'l', hex, width, height))
        const at = (x: number, y: number) => {
          const from = (Math.round((y - SHOTS.l.y) / 10) * width + Math.round((x - SHOTS.l.x) / 10)) * 4
          return white([...data.slice(from, from + 3)])
        }
        for (const [x, y] of [[60, 300], [300, 330], [560, 420]] as const)
          expect(at(x, y), `${set.name}, ${hex}`).toBeGreaterThan(white(parseHex(hex)) * 0.8)
        expect(at(1000, 330)).toBeLessThan(1.7)
        expect(at(300, 600)).toBeLessThan(1.7)
      }
      // Чёрным словам светлое не мешает, а на телефоне слова наверху
      expect(hushOf(set, 'l', '#ffd300', width, height)).toBeUndefined()
      expect(hushOf(set, 's', '#f4502f', width, height)).toBeUndefined()
    }
    expect(sets.filter(s => s.busy).map(s => s.id)).toEqual(['road', 'bricks'])
  })
})

describe('баннер со сценой на сайте', () => {
  const { card } = bannerOf('gifts', 'slide', CAST.всякие.slice(0, 2))
  const row = {
    id: 'b',
    placement: 'homepage_hero',
    display_order: 1,
    is_active: true,
    about: 'category',
    phrase: card.phrase,
    label: null,
    image_url: 'uhti-x',
    design: JSON.parse(JSON.stringify(card.design)),
    cta_link: null,
    category_id: 'c',
    brand_id: null,
    product_id: 't',
    target_name: 'Машинки',
    target_href: '/x',
    logo_url: null,
    product_count: 8,
    min_price: 1190,
    max_price: 9900,
    min_discount: 0,
    max_discount: 25,
    toy_on_sale: true,
  }
  it('из базы приходит тем же, что туда ушло', () => {
    expect(toPosterCard(row)).toMatchObject({ phrase: card.phrase, design: card.design })
    expect(card.design.stage).toMatchObject({ set: 'gifts', toys: ['t0'], l: [SHOTS.l.w, SHOTS.l.h], s: [560, 640] })
  })
  it('лист стоит там же, где стояла бы игрушка: по середине, низом к низу', () => {
    const { s, l } = card.design.places
    expect(s.r).toBe(0)
    expect(s.w).toBeGreaterThan(358)
    expect(l!.w).toBeGreaterThan(1320)
    // Низ листа ниже края баннера: на него наезжает белый лист страницы
    expect(s.b).toBeLessThan(0)
    expect(l!.b).toBeLessThan(0)
  })
  it('лист испорчен — баннер на сайт не идёт', () => {
    for (const stage of [{}, { ...card.design.stage, l: [0, 5] }, { ...card.design.stage, s: 'нет' }])
      expect(parsePosterDesign({ ...card.design, stage })).toBeNull()
  })
  it('файлы: у слайда два листа, у карточки один', () => {
    expect(stageFiles('uhti-x', card.design.stage!)).toEqual(['uhti-x-l-1100.webp', 'uhti-x-l-1760.webp', 'uhti-x-l-2400.webp', 'uhti-x-s-600.webp', 'uhti-x-s-900.webp', 'uhti-x-s-1120.webp'])
    expect(stageFiles('uhti-x', bannerOf('gifts', 'card', CAST.всякие.slice(0, 1)).card.design.stage!)).toHaveLength(3)
  })
})

describe('чему научен робот', () => {
  it('кто учится на чужих баннерах, знает всю библиотеку', () => {
    for (const { id, name } of IDEAS)
      expect(TEACHER).toContain(`- ${id} — «${name}»`)
  })
  it('идеи в заданиях названы так же, как в библиотеке', () => {
    const part = WRITER.slice(WRITER.indexOf('Как это выходило на образцах'), WRITER.indexOf('Это ход мысли'))
    const examples = [...part.matchAll(/^- «([^»]+)», /gm)].map(([, name]) => name)
    expect(examples).toHaveLength(8)
    expect(IDEAS.map(i => i.name)).toEqual(expect.arrayContaining(examples))
    // Где лицо показывает сам приём, робот на проверке ищет его мимо лупы; на снимках лицо у каждого своё
    for (const { id, name, focus } of sets)
      expect(CHECKER.includes(`«${name}»`), name).toBe(!!focus && id !== 'photos')
  })
  it('приёмы и вкус владельца доходят до робота словами', () => {
    const text = tasteBlock(FIRST_LESSONS, { arc: [4, 1], snow: [0, 2], plain: [1, 0] })
    expect(text).toContain(`- ${FIRST_LESSONS[0]!.idea} («Кубы»)`)
    expect(text).toContain('«Дуга» — 4, «Ровный цвет» — 1')
    expect(text).toContain('«Снежный городок» — 2, «Дуга» — 1')
    expect(tasteBlock([], {})).toBe('')
  })
  it('автору идею объясняем целиком, редактору — только картинку', () => {
    const idea = ideaOf('chalk')!
    expect(ideaBrief(idea)).toContain(idea.joke)
    expect(ideaBrief(idea)).toMatch(/Что можно нарисовать: .*корона/)
    expect(ideaPlan(idea)).toBe(`chalk — «${idea.name}»: ${idea.hint}. Игрушек: 1.`)
    for (const each of IDEAS)
      expect(ideaBrief(each)).toContain(`«${each.says[0]}»`)
  })
  it('в уроках нет чужих названий, в заданиях — чужих адресов', () => {
    for (const { idea } of FIRST_LESSONS)
      expect(idea).not.toMatch(/[a-z«»"]/i)
    for (const text of [WRITER, EDITOR, CHECKER, TEACHER])
      expect(text).not.toMatch(/https?:|\.(?:kz|ru|com)\b/i)
  })
})

it('лицо, которое робот увидел в стекле лупы, находим на самой игрушке', () => {
  const scene = bannerOf('lens', 'slide', [toyOf(240, 200, [214, 40, 34])]).scenes['hero-l']!
  const [glass, main, cue] = [scene.glass!, scene.toys![0]!, { ...noTwist(), face: null }]
  // Лупа встала наугад, а лицо чуть выше и левее: в стекле оно видно, но крупнее и у края
  const [fx, fy] = focusOf(main, cue)
  const face = [fx - 0.07, fy - 0.12] as const
  const seen = [glass.x + (face[0] - fx) * main.w * glass.zoom, glass.y + (face[1] - fy) * main.h * glass.zoom] as const
  expect(Math.hypot(seen[0] - glass.x, seen[1] - glass.y)).toBeLessThan(glass.r)
  const found = pointOn(scene, cue, ...seen)
  expect(found.x).toBeCloseTo(face[0], 3)
  expect(found.y).toBeCloseTo(face[1], 3)
  // Мимо стекла игрушка такая, как есть
  expect(pointOn(scene, cue, main.x + main.w * 0.4, main.y).x).toBeCloseTo(0.9, 3)
})
