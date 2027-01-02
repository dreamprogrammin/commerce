import type { SupabaseClient } from '@supabase/supabase-js'
import type { IdeaRequest } from '@/utils/studio/ideas'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { designBanners, learnFromPicture, lookAtBanners } from '@/server/utils/bannerDesigner'
import { CHECKER, EDITOR, TEACHER, WRITER } from '@/server/utils/designerPrompts'
import { FIRST_LESSONS } from '@/utils/studio/lessons'
import { ideaOf, IDEAS, ideasFor } from '@/utils/studio/library'
import { emptyShelf } from '@/utils/studio/phrases'

/**
 * Разговор робота «Дизайнер» с моделью: что уходит в запросах и что из ответов
 * доходит до студии. Модель и база — подставные.
 */

type Json = Record<string, any>

const asked: Json[] = []
const logged: Json[] = []
let answers: unknown[] = []
let shelf: unknown = emptyShelf()

/** Январь: праздничные идеи, которым не сезон, не предлагаются. */
const MONTH = 1
vi.useFakeTimers({ now: new Date('2027-01-15T06:00:00Z'), toFake: ['Date'] })

const DOG = '0b5f3a52-1d3c-4e0f-9a55-3c6f0a1b2c3d'
const CAR = '1b5f3a52-1d3c-4e0f-9a55-3c6f0a1b2c3d'
const ROWS: Json = {
  ai_agent_log: [],
  banners: [],
  categories: [{ id: 'c', name: 'Роботы', slug: 'roboty', href: null, parent_id: null }],
  products: [
    { id: DOG, name: 'Робот-собака на пульте', slug: 'dog', sku: 'D', description: '<p>Сама гуляет и лает</p>', price: 9990, final_price: 8990, discount_percentage: 10, min_age_years: 3, piece_count: null, stock_quantity: 3, is_active: true, sales_count: 2, category_id: 'c', brands: null, categories: { name: 'Роботы' }, product_images: [{ image_url: 'a', display_order: 0 }] },
    { id: CAR, name: 'Робот-машинка', slug: 'car', sku: 'C', description: 'Ездит и поёт', price: 5990, final_price: null, discount_percentage: null, min_age_years: 3, piece_count: null, stock_quantity: 3, is_active: true, sales_count: 1, category_id: 'c', brands: null, categories: { name: 'Роботы' }, product_images: [{ image_url: 'b', display_order: 0 }] },
  ],
}

const db = {
  from: (table: string) => {
    const result = table === 'ai_settings' ? { data: { value: shelf }, error: null } : { data: ROWS[table] ?? [], error: null }
    const chain: Json = {
      upsert: async (row: Json) => {
        shelf = row.value
        return { error: null }
      },
      maybeSingle: async () => table === 'ai_settings' ? result : { data: result.data[0] ?? null, error: null },
      single: async () => ({ data: result.data[0] ?? null, error: null }),
      then: (ok: (v: unknown) => unknown) => Promise.resolve(result).then(ok),
    }
    for (const m of ['select', 'eq', 'in', 'or', 'gt', 'is', 'not', 'order', 'limit', 'range'])
      chain[m] = () => chain
    return chain
  },
} as unknown as SupabaseClient

vi.stubGlobal('createError', (o: { statusCode: number, message: string }) => Object.assign(new Error(o.message), o))
/** Вместо картинки идеи — её имя: видно, какие ушли модели. */
vi.stubGlobal('useStorage', (base: string) => ({ getItemRaw: async (name: string) => base === 'assets:ideas' ? new TextEncoder().encode(name) : null }))
vi.stubGlobal('recordWriterUsage', async () => {})
vi.stubGlobal('writerProviderFailure', (e: Error) => {
  throw e
})
vi.stubGlobal('usdKztRate', async () => ({ kzt: 500 }))
vi.stubGlobal('logEntry', async (_: unknown, entry: Json) => logged.push(entry))
vi.stubGlobal('aiKnowledgeForWriter', async () => ({ rules: [] }))
const models: string[] = []
vi.stubGlobal('claudeFor', async (_: unknown, __: number, task: string) => models.push(task) && ({
  model: 'claude-test',
  effort: true,
  spec: { provider: 'anthropic', model: 'claude-test' },
  client: {
    messages: {
      create: async (body: Json) => {
        asked.push(body)
        const answer = answers.shift()
        if (answer instanceof Error)
          throw answer
        if (answer === 'мимо схемы')
          return { content: [{ type: 'text', text: '{}' }], stop_reason: 'schema_enforcement_failed', usage: { input_tokens: 10, output_tokens: 5 } }
        return { content: [{ type: 'text', text: JSON.stringify(answer) }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 5 } }
      },
    },
  },
}))

const systemOf = (body: Json) => body.system[0].text as string
const textOf = (body: Json) => body.messages[0].content.filter((p: Json) => p.type === 'text').map((p: Json) => p.text).join('\n')
/** Лист с фото — как есть, картинки идей — именами. */
const picturesOf = (body: Json): string[] => body.messages[0].content.filter((p: Json) => p.type === 'image').map((p: Json) => p.source.media_type === 'image/webp' ? atob(p.source.data) : p.source.data)
const shownIdeas = (body: Json) => picturesOf(body).filter(name => name.endsWith('.webp')).map(name => name.replace('.webp', ''))

const SHEET = '/9j/AAAA'
const request: IdeaRequest = { about: 'category', id: 'c', name: 'Роботы', href: '/x', place: 'slide', cells: [DOG, CAR], sheet: SHEET, wish: 'смешнее', now: '', shown: [], only: null }
const draft = (idea: string, phrase: string, more: Json = {}) => ({ idea, phrase, voice: 'игрушка', proof: 'Робот-собака', word: '', sketch: 'нет', ...more })
const DRAFTS = { drafts: [
  draft('shadow', 'Кто тут главный?'),
  draft('seesaw', 'Ты первый слезай', { voice: 'дом', proof: 'сама гуляет' }),
  draft('sound', 'Это я шёпотом', { word: 'гав' }),
  draft('closeup', 'Самая лучшая игрушка на свете', { proof: 'лает' }),
] }
const pick = (more: Json) => ({ n: 2, toys: [{ photo: 1, spare: 1 }, { photo: 2, spare: 2 }], faces: 'right', color: 'синий', accent: 'жёлтый', show: 'auto', tilt: 0, sticker: 'none', label: '', why: 'Спорят двое', ...more })

beforeEach(() => {
  asked.length = logged.length = models.length = 0
  shelf = emptyShelf()
  ROWS.ai_agent_log = []
  ROWS.banners = []
})

describe('придумать', () => {
  it('автор видит библиотеку с картинками и вкус владельца; редактор — только выбранное и без доводов', async () => {
    shelf = { ...emptyShelf(), sets: { arc: [3, 0], snow: [0, 2] } }
    answers = [DRAFTS, { picks: [pick({})] }]
    const { ideas } = await designBanners(db, null, request)

    expect(asked.map(systemOf)).toEqual([WRITER, EDITOR])
    expect(models).toEqual(['banner_designer_model'])

    const offered = ideasFor(2, MONTH).map(i => i.id)
    expect(shownIdeas(asked[0]!)).toEqual(offered)
    // Игрушек две, а на пьедестал нужны трое
    expect(offered).not.toContain('podium')
    expect(picturesOf(asked[0]!).at(-1)).toBe(SHEET)
    const brief = textOf(asked[0]!)
    expect(brief).toContain(`О чём шутить: ${ideaOf('shadow')!.joke}`)
    expect(brief).toContain(FIRST_LESSONS[0]!.idea)
    expect(brief).toContain('«Дуга» — 3')
    expect(brief).toContain('Сколько раз отказывался: «Снежный городок» — 2')
    expect(brief).toMatch(/Сегодня 15 января\./)
    expect(brief).toContain('смешнее')

    // Редактору не подсказываем, где смеяться: покупателю этого тоже никто не скажет
    expect(shownIdeas(asked[1]!)).toEqual(['shadow', 'seesaw', 'sound'].sort((a, b) => offered.indexOf(a as never) - offered.indexOf(b as never)))
    const task = textOf(asked[1]!)
    expect(task).toContain('1. shadow, «Тень великана»: «Кто тут главный?»\n2. seesaw, «Качели»: «Ты первый слезай»\n3. sound, «Громкий звук»: «Это я шёпотом». Звук: «ГАВ»')
    expect(task).not.toContain('на свете')
    expect(task).not.toContain('О чём шутить')
    expect(JSON.stringify(asked[1]!.messages)).not.toContain('сама гуляет"')

    expect(ideas).toMatchObject([{ phrase: 'Ты первый слезай', set: 'seesaw', twist: { word: '', sketch: '', faces: 'right' }, photo: 0, crew: [{ photo: 1 }], bg: '#2f6fff', accent: '#ffd300' }])
    expect(logged[0]).toMatchObject({ task: 'banner_idea', details: { drafts: ['shadow: Кто тут главный?', 'seesaw: Ты первый слезай', 'sound: Это я шёпотом'], sets: ['seesaw'], wish: 'смешнее', only: null } })
  })

  it('редактор промолчал — баннеры автора остаются, каждый на своей идее', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    answers = [DRAFTS, new Error('сбой')]
    const { ideas } = await designBanners(db, null, request)
    expect(ideas.map(i => [i.phrase, i.set, i.crew.length])).toEqual([['Кто тут главный?', 'shadow', 0], ['Ты первый слезай', 'seesaw', 1], ['Это я шёпотом', 'sound', 0]])
  })

  it('идею и рисунок модель обязана взять из наших', async () => {
    answers = [DRAFTS, { picks: [] }]
    await designBanners(db, null, request)
    const { idea, sketch } = asked[0]!.output_config.format.schema.properties.drafts.items.properties
    expect(idea.enum).toEqual(IDEAS.map(i => i.id))
    expect(sketch.enum).toContain('корона')
    const { set, toys } = asked[1]!.output_config.format.schema.properties.picks.items.properties
    // Идею редактор не меняет — и поля такого у него нет
    expect(set).toBeUndefined()
    expect(toys.items.required).toEqual(['photo', 'spare'])
  })

  it('владелец выбрал идею сам — остальных автору не показываем и чужие не берём', async () => {
    answers = [{ drafts: [draft('lens', 'Кто разлил компот?'), draft('shadow', 'Вырасту обязательно'), draft('lens', 'Улика найдена')] }, { picks: [pick({ n: 2 }), pick({ n: 1 })] }]
    const { ideas } = await designBanners(db, null, { ...request, only: 'lens' })
    expect(shownIdeas(asked[0]!)).toEqual(['lens'])
    expect(textOf(asked[0]!)).toContain('Идею выбрал сам владелец: lens, «Под лупой»')
    expect(ideas.map(i => [i.phrase, i.set])).toEqual([['Улика найдена', 'lens'], ['Кто разлил компот?', 'lens']])
  })

  it('выбранной идее мало игрушек — говорим сразу, денег не тратим', async () => {
    await expect(designBanners(db, null, { ...request, only: 'podium' })).rejects.toMatchObject({ statusCode: 400 })
    expect(asked).toHaveLength(0)
  })

  it('«не предлагать» — робот этой идеи больше не видит', async () => {
    shelf = { ...emptyShelf(), off: ['shadow', 'seesaw'] }
    answers = [DRAFTS, { picks: [] }]
    const { ideas } = await designBanners(db, null, request)
    expect(shownIdeas(asked[0]!)).not.toContain('shadow')
    expect(ideas.map(i => i.set)).toEqual(['sound'])

    asked.length = 0
    shelf = { ...emptyShelf(), off: IDEAS.map(i => i.id) }
    await expect(designBanners(db, null, request)).rejects.toMatchObject({ statusCode: 409 })
    expect(asked).toHaveLength(0)
  })

  it('что стоит на сайте и недавно показывали — без нужды не повторять', async () => {
    ROWS.ai_agent_log = [{ details: { sets: ['lens', 'plain'] } }, { details: null }]
    ROWS.banners = [{ design: { stage: { set: 'city' } } }, { design: {} }, { design: { stage: { set: 'выдумка' } } }]
    answers = [DRAFTS, { picks: [] }]
    await designBanners(db, null, request)
    expect(textOf(asked[0]!)).toContain('без нужды не берите: «Под лупой», «Ровный цвет», «Великан в городе».')
  })

  it('ответ не уложился в схему — это не ответ', async () => {
    answers = ['мимо схемы']
    await expect(designBanners(db, null, request)).rejects.toMatchObject({ statusCode: 502, message: expect.stringContaining('попробуйте ещё раз') })
  })
})

describe('посмотреть на готовое', () => {
  it('к каждой картинке — что задумано и кто на ней; ответ — по номерам', async () => {
    answers = [{
      banners: [
        { n: 1, dirty: [2], sticker: 'ok', stage: 'ok', face: { x: 0, y: 0 } },
        { n: 2, dirty: [], sticker: 'hides', stage: 'lost', face: { x: 300, y: 120 } },
      ],
      best: [2, 1, 2, 7],
    }]
    const { looks, best } = await lookAtBanners(db, [
      { data: 'AAA', size: [900, 414], idea: 'seesaw', phrase: 'Ты первый слезай', toys: ['Собака', 'Машинка'] },
      { data: 'BBB', size: [900, 414], idea: 'lens', phrase: 'Кто разлил компот?', toys: ['Кукла'] },
    ])
    expect(systemOf(asked[0]!)).toBe(CHECKER)
    const task = textOf(asked[0]!)
    expect(task).toContain('Баннер 1, картинка 900 × 414.\nЗадумано: seesaw — «Качели»')
    expect(task).toContain('Фраза: «Ты первый слезай».\nИгрушки слева направо: 1 — Собака; 2 — Машинка.')
    expect(looks).toEqual([{ n: 0, dirty: [1], hides: false, fault: null, face: null }, { n: 1, dirty: [], hides: true, fault: 'lost', face: [300, 120] }])
    expect(best).toEqual([1, 0])
  })
})

describe('учиться на чужом баннере', () => {
  const photo = { mediaType: 'image/jpeg' as const, data: 'AAA' }
  it('фразы нет, а приём постановки есть — он и ложится на полку, первым', async () => {
    answers = [{ phrases: [], scene: { idea: 'Игрушка стоит на стопке книг, слева пусто', toys: 1, set: 'arch' } }]
    const { found, lesson } = await learnFromPicture(db, null, photo)
    expect(systemOf(asked[0]!)).toBe(TEACHER)
    expect(found).toBeNull()
    expect(lesson).toMatchObject({ set: 'arch', toys: 1 })
    expect((shelf as Json).scenes).toHaveLength(FIRST_LESSONS.length + 1)
    expect((shelf as Json).scenes[0]).toEqual(lesson)
    // И следующий баннер робот придумывает, уже зная об этом
    answers = [DRAFTS, { picks: [] }]
    await designBanners(db, null, request)
    expect(textOf(asked[1]!)).toContain('- Игрушка стоит на стопке книг, слева пусто («Арка»)')
  })
  it('такой идеи у студии ещё нет — так и записываем, а роботу не показываем: нарисовать её нечем', async () => {
    answers = [{ phrases: [], scene: { idea: 'Игрушка едет по рельсам через весь баннер', toys: 1, set: 'new' } }]
    const { lesson } = await learnFromPicture(db, null, photo)
    expect(asked[0]!.output_config.format.schema.properties.scene.properties.set.enum).toEqual(['new', ...IDEAS.map(i => i.id)])
    expect(lesson).toMatchObject({ set: 'new' })
    answers = [DRAFTS, { picks: [] }]
    await designBanners(db, null, request)
    expect(textOf(asked[1]!)).not.toContain('по рельсам')
  })
  it('ничего полезного — полка прежняя', async () => {
    answers = [{ phrases: [], scene: { idea: '  ', toys: 0, set: 'plain' } }]
    const before = JSON.stringify(shelf)
    expect(await learnFromPicture(db, null, photo)).toMatchObject({ found: null, lesson: null })
    expect(JSON.stringify(shelf)).toBe(before)
  })
})
