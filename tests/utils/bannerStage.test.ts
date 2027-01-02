import type { Pixels } from '@/utils/studio/cutout'
import type { Measure } from '@/utils/studio/scene'
import type { SetId, StageSet } from '@/utils/studio/sets'
import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CHECKER, EDITOR, stageBlock, TEACHER, WRITER } from '@/server/utils/designerPrompts'
import { parsePosterDesign, POSTER_COLORS, posterInk, stageFiles, toPosterCard } from '@/utils/bannerPoster'
import { hushOf } from '@/utils/studio/backdrop'
import { rankColors } from '@/utils/studio/colors'
import { compose, emptyLook, stageColors } from '@/utils/studio/compose'
import { FIRST_LESSONS } from '@/utils/studio/lessons'
import { STUDIO_PLACES } from '@/utils/studio/places'
import { mapToy, SPECS } from '@/utils/studio/scene'
import { ACCENTS, DUOS, setFiles, setOf, SHOTS, STAGE_SETS } from '@/utils/studio/sets'
import { clayRamp, parseHex, recolorWall, shadeHex } from '@/utils/studio/tint'

/** Баннеры со сценой: расстановка игрушек, цвета, файлы и задания роботу. */

const sets = STAGE_SETS as readonly StageSet[]

/** Игрушка-пятно: эллипс с двумя ногами, чтобы было на чём стоять. */
function toyOf(width: number, height: number, [r, g, b]: [number, number, number]) {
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
const RED: [number, number, number] = [214, 40, 34]
const CAST = {
  машины: [toyOf(240, 110, RED), toyOf(200, 150, [40, 40, 44]), toyOf(220, 120, [240, 180, 30]), toyOf(160, 120, [30, 90, 200])],
  куклы: [toyOf(90, 240, [240, 180, 160]), toyOf(80, 230, RED), toyOf(100, 240, [60, 60, 70]), toyOf(150, 160, [250, 250, 250])],
  всякие: [toyOf(180, 180, [30, 160, 120]), toyOf(240, 90, RED), toyOf(80, 240, [120, 60, 200]), toyOf(150, 130, [250, 210, 40])],
}

/** Ширина строки, как у Onest 800: в среднем 0,61 размера букв на знак. */
const measure: Measure = text => text.length * 0.61
const subject = { about: 'category', id: 'c', name: 'Машинки', href: '/catalog/x', logo: null, count: 8, minPrice: 1190, maxPrice: 9900, minDiscount: 0, maxDiscount: 25, toys: [] } as const

function bannerOf(set: SetId, place: typeof STUDIO_PLACES[number]['id'], toys: ReturnType<typeof toyOf>[], phrase = 'Кто первый к бабушке?') {
  const [toy, ...crew] = toys
  return compose(place, { subject: { ...subject, toys: [] }, toyId: 't', image: 'x', toy: toy!, crew, crewIds: crew.map((_, i) => `t${i}`), look: { ...emptyLook(), phrase, set }, measure })!
}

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
  const cases = sets.flatMap(set => Object.entries(CAST).flatMap(([who, toys]) =>
    Array.from({ length: set.toys[1] - set.toys[0] + 1 }, (_, i) => ({ set, who, toys: toys.slice(0, set.toys[0] + i) }))))

  it.each(cases)('$set.name, $who, игрушек $toys.length: на местах, крупно и не под словами', ({ set, toys }) => {
    for (const { id: place, scenes } of STUDIO_PLACES) {
      const done = bannerOf(set.id as SetId, place, toys)
      expect(done.stage?.set).toBe(set.id)
      for (const id of scenes) {
        const scene = done.scenes[id]!
        const spec = SPECS[id]
        expect(scene.tight, `${place}/${id}: слова на игрушках`).toBe(false)
        expect(scene.toys).toHaveLength(toys.length)
        const main = scene.toys!.find(t => t.n === 0)!
        // Главная видна вся; соседка у края может уйти за него, но не больше чем на четверть
        for (const t of scene.toys!) {
          const slack = t === main ? 0.06 : 0.27
          expect(t.x - t.w / 2, `${id}: слева`).toBeGreaterThan(-t.w * slack)
          expect(t.x + t.w / 2, `${id}: справа`).toBeLessThan(spec.w + t.w * slack + (spec.w > 700 && spec.w < 1400 ? 50 : 0))
          expect(t.y - t.h / 2, `${id}: сверху`).toBeGreaterThan(-t.h * 0.06)
          expect(t.y + t.h / 2, `${id}: снизу`).toBeLessThan(spec.h - (spec.band ?? 0) + 14)
        }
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
  it('каждую сцену знает и постановщик, и тот, кто учится на чужих баннерах', () => {
    for (const { id, name } of sets) {
      expect(EDITOR).toContain(`- ${id} — «${name}»`)
      expect(TEACHER).toContain(`- ${id} — «${name}»`)
    }
  })
  it('приёмы и вкус владельца доходят до робота словами', () => {
    const text = stageBlock(FIRST_LESSONS, { arc: [4, 1], snow: [0, 2], plain: [1, 0] })
    expect(text).toContain(FIRST_LESSONS[0]!.idea)
    expect(text).toContain('«Дуга» — 4, ровный цвет — 1')
    expect(text).toContain('«Снежный городок» — 2, «Дуга» — 1')
    expect(stageBlock([], {})).toBe('')
  })
  it('в уроках нет чужих названий, в заданиях — чужих адресов', () => {
    for (const { idea } of FIRST_LESSONS)
      expect(idea).not.toMatch(/[a-z«»"]/i)
    for (const text of [WRITER, EDITOR, CHECKER, TEACHER])
      expect(text).not.toMatch(/https?:|\.(?:kz|ru|com)\b/i)
  })
})
