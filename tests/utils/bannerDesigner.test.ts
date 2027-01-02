import type { StudioSection } from '@/utils/studio/subject'
import { describe, expect, it } from 'vitest'
import { toPosterCard } from '@/utils/bannerPoster'
import { compose, emptyLook } from '@/utils/studio/compose'
import { firstIdeas, readDrafts, readLooks, readPicks, toIdeaRequest, toLookPictures } from '@/utils/studio/ideas'
import { FIRST_LESSONS } from '@/utils/studio/lessons'
import { ideaOf, IDEAS } from '@/utils/studio/library'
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
  const draft = (idea: string, phrase: string, more: object = {}) => ({ idea, phrase, voice: 'игрушка', proof: 'робот-собака', word: '', sketch: 'нет', ...more })
  const drafts = readDrafts({ drafts: [
    draft('shadow', '«Вырасту обязательно»', { voice: 'дом' }),
    draft('closeup', 'Знает 50 команд', { proof: 'голосовые команды' }),
    draft('sound', 'Спою, если попросишь', { proof: 'поёт песни', word: 'ля-ля', sketch: 'корона' }),
    draft('torch', 'Светит в темноте', { proof: 'ночник с подсветкой' }),
    draft('shadow', 'Вырасту обязательно!'),
    draft('beach', 'А море где?'),
    draft('lens', 'Кто разлил компот?'),
    'мусор',
  ] }, FACTS, ['Ну что, гуляем?'], IDEAS.filter(i => i.id !== 'lens'))

  it('остаются только годные фразы на тех идеях, что предлагали, без повторов', () => {
    expect(drafts.map(d => [d.idea, d.phrase])).toEqual([['shadow', 'Вырасту обязательно'], ['sound', 'Спою, если попросишь']])
  })

  it('звук и рисунок — только там, где их рисуют, и только буквами', () => {
    expect(drafts[1]).toMatchObject({ word: 'ЛЯ-ЛЯ', sketch: '' })
    const one = (idea: string, more: object) => readDrafts({ drafts: [draft(idea, 'Ну что, едем?', more)] }, FACTS, [], IDEAS)[0]!
    expect(one('sound', { word: 'в-ж-ж-ж 200%' }).word).toBe('В-Ж')
    expect(one('sound', { word: 'Boom!' }).word).toBe('')
    expect(one('chalk', { word: 'гав', sketch: 'крылья' })).toMatchObject({ word: '', sketch: 'крылья' })
    expect(one('chalk', { sketch: 'дракон' }).sketch).toBe('')
  })

  const A = '0b5f3a52-1d3c-4e0f-9a55-3c6f0a1b2c3d'
  const B = '1b5f3a52-1d3c-4e0f-9a55-3c6f0a1b2c3d'
  const C = '2b5f3a52-1d3c-4e0f-9a55-3c6f0a1b2c3d'
  /** На листе по два фото трёх игрушек. */
  const cells = [A, A, B, B, C, C]
  const pick = { n: 1, toys: [{ photo: 2, spare: 1 }], faces: 'right', show: 'whole', tilt: 6, color: 'синий', accent: 'auto', sticker: 'discount', label: 'Робот-собака с очень длинным именем', why: 'Сразу понятно' }
  /** Баннер на такой идее. */
  const on = (idea: string, change: object = {}) => readPicks({ picks: [{ ...pick, ...change }] }, [{ idea, phrase: 'Ну что, едем?', voice: '', proof: '', word: '', sketch: '' } as typeof drafts[number]], cells)[0]!

  it('номера с листа переводим в свои, чужие номера и цвета не берём', () => {
    const ideas = readPicks({ picks: [pick, { ...pick, n: 9 }, { ...pick, n: 1 }, { ...pick, n: 2, toys: [{ photo: 7, spare: 7 }, { photo: 3, spare: 3 }], faces: '?', color: 'auto', tilt: 90, sticker: 'text', show: '?' }] }, drafts, cells)
    expect(ideas).toHaveLength(2)
    expect(ideas[0]).toMatchObject({ phrase: 'Вырасту обязательно', set: 'shadow', twist: { word: '', sketch: '', faces: 'right' }, photo: 1, spare: 0, crew: [], show: 'whole', tilt: 6, bg: '#2f6fff', sticker: 'discount' })
    expect(ideas[0]!.label.length).toBeLessThanOrEqual(20)
    expect(ideas[1]).toMatchObject({ phrase: 'Спою, если попросишь', set: 'sound', twist: { word: 'ЛЯ-ЛЯ', faces: 'left' }, photo: 2, spare: null, bg: null, tilt: 0, sticker: 'none', show: 'auto' })
  })

  it('игрушек ровно столько, сколько берёт идея: лишние не встают, недостающие берём с листа', () => {
    const toys = [{ photo: 1, spare: 2 }, { photo: 3, spare: 3 }, { photo: 5, spare: 6 }]
    expect(on('cubes', { toys })).toMatchObject({ set: 'cubes', photo: 0, spare: 1, crew: [{ photo: 2, spare: null }, { photo: 4, spare: 5 }] })
    expect(on('gifts', { toys }).crew).toHaveLength(1)
    expect(on('plain', { toys })).toMatchObject({ set: null, crew: [] })
    // Качелям нужны двое, а редактор назвал одну
    expect(on('seesaw', { toys: toys.slice(1, 2) })).toMatchObject({ photo: 2, crew: [{ photo: 0, spare: 1 }] })
    // Четверых на листе нет — и баннера нет
    expect(on('shelf', { toys })).toBeUndefined()
  })

  it('одна игрушка дважды на картинку не встаёт', () => {
    const idea = on('arc', { toys: [{ photo: 1, spare: 1 }, { photo: 2, spare: 2 }, { photo: 1, spare: 1 }, { photo: 6, spare: 6 }] })
    expect([idea.photo, ...idea.crew.map(c => c.photo)]).toEqual([0, 5])
  })

  it('второй цвет — из пары к стене', () => {
    expect(on('arc', { accent: 'жёлтый' }).accent).toBe('#ffd300')
    expect(on('arc', { accent: 'светлый' }).accent).toBe('#bfe0ff')
    expect(on('arc', { accent: 'жёлтый', color: 'auto' }).accent).toBeNull()
    expect(on('plain', { accent: 'жёлтый' }).accent).toBeNull()
  })

  it('пять баннеров на пяти разных идеях; выбрал идею владелец — можно все на ней', () => {
    const many = readDrafts({ drafts: ['Сама дошла', 'Ну что, едем?', 'Мама не узнает', 'Кто там?', 'Ещё кружок', 'Спать? Рано', 'Тихий час потом'].map((phrase, i) => draft(i < 2 ? 'shadow' : ['lens', 'city', 'sound', 'chalk', 'parcel'][i - 2]!, phrase)) }, FACTS, [], IDEAS)
    expect(many).toHaveLength(7)
    const picks = { picks: many.map((_, i) => ({ ...pick, n: i + 1 })) }
    expect(readPicks(picks, many, cells).map(i => i.set)).toEqual(['shadow', 'lens', 'city', 'sound', 'chalk'])
    expect(readPicks(picks, many, cells, true).map(i => i.set)).toEqual(['shadow', 'shadow', 'lens', 'city', 'sound'])
  })

  it('редактор не ответил — баннеры автора не пропадают', () => {
    expect(readPicks(undefined, drafts, cells)).toEqual([])
    expect(firstIdeas(drafts, cells, true)).toMatchObject([{ phrase: 'Вырасту обязательно', set: 'shadow', photo: 0, spare: 1, sticker: 'discount' }, { phrase: 'Спою, если попросишь', set: 'sound' }])
  })

  it('взгляд на картинки: лишние номера не ломают', () => {
    const { looks, best } = readLooks({
      banners: [
        { n: 2, dirty: [2, 2, 9], sticker: 'ok', stage: 'lost', face: { x: 300.4, y: 120 } },
        { n: 2, dirty: [] },
        { n: 5, dirty: [1] },
        { n: 3, sticker: 'hides', stage: 'ok', face: { x: 0, y: 0 } },
      ],
      best: [3, 9, 1, 3, 'два'],
    }, 3)
    expect(looks).toEqual([
      { n: 1, dirty: [1], hides: false, fault: 'lost', face: [300, 120] },
      { n: 2, dirty: [], hides: true, fault: null, face: null },
    ])
    expect(best).toEqual([2, 0])
    expect(readLooks(null, 3)).toEqual({ looks: [], best: [] })
  })
})

describe('просьба студии', () => {
  const ID = '0b5f3a52-1d3c-4e0f-9a55-3c6f0a1b2c3d'
  const body = { about: 'product', id: ID, name: 'Робот', href: '/x', place: 'slide', cells: [ID, ''], sheet: `/9j/${'A'.repeat(40)}`, wish: '  смешнее  ', shown: ['Гулять не надо', 5] }
  it('целая — проходит', () => {
    expect(toIdeaRequest(body)).toMatchObject({ about: 'product', place: 'slide', cells: [ID, ''], wish: 'смешнее', shown: ['Гулять не надо'] })
    expect(toIdeaRequest({ ...body, about: 'link', id: null })).toMatchObject({ about: 'link', id: null, only: null })
    expect(toIdeaRequest({ ...body, only: 'seesaw' })).toMatchObject({ only: 'seesaw' })
  })
  it.each([
    ['без товара', { id: null }],
    ['без фото', { cells: [] }],
    ['с чужим номером', { cells: ['1 or 1=1'] }],
    ['место выдумано', { place: 'billboard' }],
    ['вместо картинки текст', { sheet: '<svg>' }],
    ['такой идеи нет', { only: 'beach' }],
  ])('%s — нет', (_, change) => {
    expect(toIdeaRequest({ ...body, ...change })).toBeNull()
  })

  const ready = { data: body.sheet, size: [900, 414], idea: 'lens', phrase: 'Кто разлил компот?', toys: ['Робот'] }
  it('готовые баннеры на проверку — целиком, от одного до пяти', () => {
    expect(toLookPictures({ pictures: [ready, { ...ready, idea: 'plain' }] })).toMatchObject([ready, { idea: 'plain' }])
    expect(toLookPictures({ pictures: [] })).toBeNull()
    expect(toLookPictures({ pictures: Array.from({ length: 6 }).fill(ready) })).toBeNull()
    expect(toLookPictures(null)).toBeNull()
  })
  it.each([
    ['картинка не та', { data: 'AAA' }],
    ['без размера', { size: [0, 414] }],
    ['идея чужая', { idea: 'beach' }],
    ['игрушек нет', { toys: [] }],
  ])('%s — не смотрим ни на один', (_, change) => {
    expect(toLookPictures({ pictures: [ready, { ...ready, ...change }] })).toBeNull()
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
    expect(parseShelf({ found: [{ phrase: 'без приёма' }], taken: 'нет', liked: [1, ' Да '], rejected: {}, sets: { arc: 'много', beach: [1, 1] }, off: ['seesaw', 'beach', 5] })).toEqual({ ...emptyShelf(), liked: ['Да'], sets: { arc: [0, 0] }, off: ['seesaw'] })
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
  it('идею просили не предлагать — и вернули; фразы при этом не трогаем', () => {
    const shelf = moveOnShelf(emptyShelf(), 'like', 'Гулять не надо')
    const hidden = moveOnShelf(moveOnShelf(shelf, 'hide', '', 'seesaw'), 'hide', '', 'seesaw')
    expect(hidden).toEqual({ ...shelf, off: ['seesaw'] })
    expect(moveOnShelf(hidden, 'show', '', 'seesaw')).toEqual(shelf)
  })
  it('урок, которому у студии ещё нет идеи, так и помним', () => {
    const shelf = parseShelf({ scenes: [{ idea: 'Игрушка едет по рельсам', set: 'new', toys: 1 }, { idea: 'Игрушка в аквариуме', set: 'aquarium', toys: 1 }] })
    expect(shelf.scenes.map(l => l.set)).toEqual(['new', null])
    expect(ideaOf('new')).toBeNull()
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
