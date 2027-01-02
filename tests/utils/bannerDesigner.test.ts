import type { StudioSection } from '@/utils/studio/subject'
import { describe, expect, it } from 'vitest'
import { toPosterCard } from '@/utils/bannerPoster'
import { compose, emptyLook } from '@/utils/studio/compose'
import { plainIdeas, readDrafts, readLooks, readPicks, toIdeaRequest } from '@/utils/studio/ideas'
import { FIRST_LESSONS } from '@/utils/studio/lessons'
import { addFound, emptyShelf, moveOnShelf, parseShelf, phraseProblem, provenBy, samePhrase } from '@/utils/studio/phrases'
import { homePlace } from '@/utils/studio/places'
import { mapToy } from '@/utils/studio/scene'
import { sectionTree, shortName } from '@/utils/studio/subject'

const FACTS = 'Робот-собака S-Cyber Dog, 24,5 см, голосовые команды на русском языке, поёт песни'

describe('что программа вычёркивает сама', () => {
  it.each([
    ['Гулять не надо', null],
    ['Нива, как у деда', null],
    ['Уберу комнату. Шучу', null],
    ['', 'пустая'],
    ['Самая умная собака на всём белом свете', 'длинная'],
    ['Собака за 5 000 ₸', 'цену и скидку ставит сайт'],
    ['Знает 50 команд', 'числа 50 нет в карточке'],
    ['Лучший друг ребёнка', 'обещание без доказательства'],
    ['Не надо гулять!', 'такая уже была'],
  ])('«%s» — %s', (phrase, why) => {
    expect(phraseProblem(phrase, FACTS, ['Гулять — не надо'].filter(() => why === 'такая уже была'))).toBe(why)
  })

  it('число из карточки — можно', () => {
    expect(phraseProblem('Рост 24 сантиметра', FACTS, [])).toBeNull()
    expect(phraseProblem('Шутит лучше папы', FACTS, [])).toBeNull()
  })

  it('опора фразы должна быть в карточке', () => {
    expect(provenBy('голосовые команды', FACTS)).toBe(true)
    expect(provenBy('светится в темноте', FACTS)).toBe(false)
    expect(provenBy('', FACTS)).toBe(false)
  })

  it('та же фраза чуть иначе — та же', () => {
    expect(samePhrase('Уберу комнату. Шучу', 'Уберу комнаты… Шучу!')).toBe(true)
    expect(samePhrase('Гулять не надо', 'Ну что, гуляем?')).toBe(false)
  })
})

describe('ответ робота', () => {
  const drafts = readDrafts({ drafts: [
    { phrase: '«Гулять не надо»', voice: 'дом', proof: 'робот-собака' },
    { phrase: 'Знает 50 команд', voice: 'игрушка', proof: 'голосовые команды' },
    { phrase: 'Спою, если попросишь', voice: 'игрушка', proof: 'поёт песни' },
    { phrase: 'Светит в темноте', voice: 'дом', proof: 'ночник с подсветкой' },
    { phrase: 'Гулять не надо!', voice: 'дом', proof: 'робот-собака' },
    'мусор',
  ] }, FACTS, ['Ну что, гуляем?'])

  it('остаются только годные фразы, без повторов', () => {
    expect(drafts.map(d => d.phrase)).toEqual(['Гулять не надо', 'Спою, если попросишь'])
  })

  const A = '0b5f3a52-1d3c-4e0f-9a55-3c6f0a1b2c3d'
  const B = '1b5f3a52-1d3c-4e0f-9a55-3c6f0a1b2c3d'
  const C = '2b5f3a52-1d3c-4e0f-9a55-3c6f0a1b2c3d'
  /** На листе по два фото трёх игрушек. */
  const cells = [A, A, B, B, C, C]
  const pick = { n: 1, set: 'plain', toys: [{ photo: 2, spare: 1 }], show: 'whole', tilt: 6, color: 'синий', accent: 'auto', sticker: 'discount', label: 'Робот-собака с очень длинным именем', why: 'Сразу понятно' }

  it('номера с листа переводим в свои, чужие номера и цвета не берём', () => {
    const ideas = readPicks({ picks: [pick, { ...pick, n: 9 }, { ...pick, toys: [{ photo: 7, spare: 7 }] }, { ...pick, n: 1 }, { ...pick, n: 2, toys: [{ photo: 2, spare: 2 }], color: 'auto', tilt: 90, sticker: 'text', show: '?' }] }, drafts, cells)
    expect(ideas).toHaveLength(2)
    expect(ideas[0]).toMatchObject({ phrase: 'Гулять не надо', set: null, photo: 1, spare: 0, crew: [], show: 'whole', tilt: 6, bg: '#2f6fff', sticker: 'discount' })
    expect(ideas[0]!.label.length).toBeLessThanOrEqual(20)
    expect(ideas[1]).toMatchObject({ phrase: 'Спою, если попросишь', spare: null, bg: null, tilt: 0, sticker: 'none', show: 'auto' })
  })

  it('на сцену встаёт столько игрушек, сколько на ней мест', () => {
    const toys = [{ photo: 1, spare: 2 }, { photo: 3, spare: 3 }, { photo: 5, spare: 6 }]
    const stage = (set: string, list = toys) => readPicks({ picks: [{ ...pick, set, toys: list }] }, drafts, cells)[0]!
    expect(stage('cubes')).toMatchObject({ set: 'cubes', photo: 0, spare: 1, crew: [{ photo: 2, spare: null }, { photo: 4, spare: 5 }] })
    // Подарков хватает на двоих, ровному цвету нужен один
    expect(stage('gifts').crew).toHaveLength(1)
    expect(stage('plain').crew).toHaveLength(0)
    // Троих на кубы не набралось, а такой сцены нет вовсе
    expect(stage('cubes', toys.slice(0, 2))).toMatchObject({ set: 'arc', crew: [{ photo: 2 }] })
    expect(stage('beach')).toMatchObject({ set: null, crew: [] })
  })

  it('одна игрушка дважды на сцену не встаёт', () => {
    const [idea] = readPicks({ picks: [{ ...pick, set: 'arc', toys: [{ photo: 1, spare: 1 }, { photo: 2, spare: 2 }, { photo: 1, spare: 1 }, { photo: 6, spare: 6 }] }] }, drafts, cells)
    expect([idea!.photo, ...idea!.crew.map(c => c.photo)]).toEqual([0, 5])
  })

  it('второй цвет — из пары к стене', () => {
    const accent = (change: object) => readPicks({ picks: [{ ...pick, set: 'arc', ...change }] }, drafts, cells)[0]!.accent
    expect(accent({ accent: 'жёлтый' })).toBe('#ffd300')
    expect(accent({ accent: 'светлый' })).toBe('#bfe0ff')
    expect(accent({ accent: 'жёлтый', color: 'auto' })).toBeNull()
    expect(accent({ accent: 'жёлтый', set: 'plain' })).toBeNull()
  })

  it('редактор не ответил — фразы не пропадают', () => {
    expect(readPicks(undefined, drafts, cells)).toEqual([])
    expect(plainIdeas(drafts, true)).toMatchObject([{ phrase: 'Гулять не надо', photo: 0, set: null, sticker: 'discount' }, { phrase: 'Спою, если попросишь' }])
  })

  it('взгляд на картинки: лишние номера не ломают', () => {
    expect(readLooks({ banners: [{ n: 2, dirty: [2, 2, 9], sticker: 'ok', stage: 'lost' }, { n: 2, dirty: [] }, { n: 5, dirty: [1] }, { n: 3, sticker: 'hides', stage: 'ok' }] }, 3)).toEqual([
      { n: 1, dirty: [1], hides: false, fault: 'lost' },
      { n: 2, dirty: [], hides: true, fault: null },
    ])
    expect(readLooks(null, 3)).toEqual([])
  })
})

describe('просьба студии', () => {
  const ID = '0b5f3a52-1d3c-4e0f-9a55-3c6f0a1b2c3d'
  const body = { about: 'product', id: ID, name: 'Робот', href: '/x', place: 'slide', cells: [ID, ''], sheet: `/9j/${'A'.repeat(40)}`, wish: '  смешнее  ', shown: ['Гулять не надо', 5] }
  it('целая — проходит', () => {
    expect(toIdeaRequest(body)).toMatchObject({ about: 'product', place: 'slide', cells: [ID, ''], wish: 'смешнее', shown: ['Гулять не надо'] })
    expect(toIdeaRequest({ ...body, about: 'link', id: null })).toMatchObject({ about: 'link', id: null })
  })
  it.each([
    ['без товара', { id: null }],
    ['без фото', { cells: [] }],
    ['с чужим номером', { cells: ['1 or 1=1'] }],
    ['место выдумано', { place: 'billboard' }],
    ['вместо картинки текст', { sheet: '<svg>' }],
  ])('%s — нет', (_, change) => {
    expect(toIdeaRequest({ ...body, ...change })).toBeNull()
  })
})

describe('полка', () => {
  const found = { phrase: 'Маме не говорите', who: 'Марвин', trick: 'секрет с ребёнком', why: 'улыбка' }
  it('принёс — взяли — забыли', () => {
    const fresh = addFound(emptyShelf(), [found, { ...found, phrase: 'Маме не говори' }])
    expect(fresh.found).toHaveLength(1)
    const taken = moveOnShelf(fresh, 'take', found.phrase)
    expect(taken).toMatchObject({ found: [], taken: [found] })
    expect(moveOnShelf(taken, 'forget', found.phrase)).toEqual(emptyShelf())
  })
  it('от чего отказались, второй раз не приносит', () => {
    const shelf = moveOnShelf(addFound(emptyShelf(), [found]), 'reject', found.phrase)
    expect(shelf.rejected).toEqual([found.phrase])
    expect(addFound(shelf, [found]).found).toEqual([])
  })
  it('передумали: из удачных — в «не предлагать», а не в оба списка', () => {
    const shelf = moveOnShelf(moveOnShelf(emptyShelf(), 'like', 'Гулять не надо'), 'reject', 'Гулять не надо')
    expect(shelf).toMatchObject({ liked: [], rejected: ['Гулять не надо'] })
  })
  it('испорченная строка в базе — пустая полка, а не ошибка', () => {
    expect(parseShelf(null)).toEqual(emptyShelf())
    expect(parseShelf({ found: [{ phrase: 'без приёма' }], taken: 'нет', liked: [1, ' Да '], rejected: {}, sets: { arc: 'много', beach: [1, 1] } })).toEqual({ ...emptyShelf(), liked: ['Да'], sets: { arc: [0, 0] } })
  })
  it('на прежней полке уроков о сценах нет — кладём первые; убранные владельцем не возвращаются', () => {
    const old = parseShelf({ found: [], taken: [], liked: ['Да'], rejected: [] })
    expect(old.scenes).toEqual(FIRST_LESSONS)
    const less = moveOnShelf(old, 'forget', FIRST_LESSONS[0]!.idea)
    expect(less.scenes).toEqual(FIRST_LESSONS.slice(1))
    expect(parseShelf(JSON.parse(JSON.stringify({ ...less, scenes: [] }))).scenes).toEqual([])
  })
  it('вкус владельца: какие сцены берёт, от каких отказывается', () => {
    let shelf = moveOnShelf(emptyShelf(), 'like', 'Гулять не надо', 'arc')
    shelf = moveOnShelf(shelf, 'like', 'Накорми меня', 'arc')
    shelf = moveOnShelf(shelf, 'reject', 'Мир детства', 'snow')
    shelf = moveOnShelf(shelf, 'forget', 'Накорми меня', 'arc')
    expect(shelf.sets).toEqual({ arc: [2, 0], snow: [0, 1] })
  })
})

describe('баннер целиком', () => {
  const data = new Uint8ClampedArray(100 * 100 * 4).fill(255)
  const toy = { size: [100, 100] as [number, number], map: mapToy({ data, width: 100, height: 100 }), duo: [], rank: [{ hex: '#ffd300', score: 1, lost: 0 }, { hex: '#6b4eff', score: 0.5, lost: 0 }] }
  const subject = { about: 'product' as const, id: 'p', name: 'Робот-собака S-Cyber Dog', href: '/catalog/products/x', logo: null, count: 1, minPrice: 13490, maxPrice: 13490, minDiscount: 15, maxDiscount: 15, toys: [] }
  const make = (place: 'slide' | 'card' | 'post', change = {}) => compose(place, { subject, toyId: 'p', image: 'x', toy, look: { ...emptyLook(), phrase: 'Гулять не надо', label: 'Робот-собака', ...change }, measure: t => t.length * 0.62 })!

  it('цена и скидка — из каталога, строка принимается сайтом', () => {
    const { card } = make('slide')
    expect(card.label.replace(/\s/g, ' ')).toBe('Робот-собака, 13 490 ₸')
    expect(card.sticker?.big).toBe('−15%')
    expect(card.design.places.s.fs).toBeGreaterThan(20)
    expect(card.design.places.l!.w).toBeGreaterThan(100)
  })
  it('жёлтый — только там, где нет белой шапки сайта', () => {
    expect(make('slide').bg).toBe('#6b4eff')
    expect(make('slide', { bg: '#ffd300' }).bg).toBe('#6b4eff')
    expect(make('card').bg).toBe('#ffd300')
    expect(make('post', { bg: '#6b4eff' }).bg).toBe('#6b4eff')
  })
  it('спрятанным на главную не попадает', () => {
    const row = { id: 'x', is_active: false } as Parameters<typeof toPosterCard>[0]
    expect(toPosterCard(row)).toBeNull()
  })
})

describe('предмет баннера', () => {
  it.each([
    ['Робот-собака S-Cyber Dog BG1544 SuboTech — 24,5 см', 'Робот-собака S-Cyber'],
    ['Плюшевый мишка, 30 см', 'Плюшевый мишка'],
    ['Кукла «Алиса» с аксессуарами', 'Кукла'],
    ['Суперпупердлинноназваниебезпробелов', 'Суперпупердлинноназв'],
    ['Радиоуправляемый робот Панда 22006A — 33 см', 'Робот Панда'],
    ['Кукла шарнирная DEFA Lucy 8493 — 10 шарниров', 'Кукла DEFA Lucy'],
    ['Настольная игра Ходилки-Бродилки 4 в 1 0134R-72', 'Настольная игра'],
    ['Развивающая пирамидка с уточкой HOLA HE2101', 'Пирамидка'],
    ['Адвент-календарь с косметикой LD6062', 'Адвент-календарь'],
    ['Набор кинетического песка 2 кг', 'Набор'],
    ['HUANGER HE0829 3 в 1', 'HUANGER 3 в 1'],
  ])('%s → %s', (name, short) => {
    expect(shortName(name)).toBe(short)
  })
  it('раздел — вместе с вложенными, и круг не зацикливает', () => {
    const s = (id: string, parentId: string | null) => ({ id, parentId, name: id, slug: id, href: '' }) satisfies StudioSection
    expect(sectionTree([s('a', 'c'), s('b', 'a'), s('c', 'b'), s('d', null)], 'a').sort()).toEqual(['a', 'b', 'c'])
  })
  it('карточка бренда встаёт под брендами, картинки для соцсетей на сайт не идут', () => {
    expect(homePlace('card', 'brand')).toBe('homepage_brands')
    expect(homePlace('card', 'product')).toBe('homepage_sections')
    expect(homePlace('slide', 'link')).toBe('homepage_hero')
    expect(homePlace('story', 'product')).toBeNull()
  })
})
