import type { SupabaseClient } from '@supabase/supabase-js'
import type { IdeaRequest } from '@/utils/studio/ideas'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { designBanners, learnFromPicture, lookAtBanners } from '@/server/utils/bannerDesigner'
import { CHECKER, EDITOR, TEACHER, WRITER } from '@/server/utils/designerPrompts'
import { FIRST_LESSONS } from '@/utils/studio/lessons'
import { emptyShelf } from '@/utils/studio/phrases'
import { STAGE_SETS } from '@/utils/studio/sets'

/**
 * Разговор робота «Дизайнер» с моделью: что уходит в запросах и что из ответов
 * доходит до студии. Модель и база — подставные.
 */

type Json = Record<string, any>

const asked: Json[] = []
const logged: Json[] = []
let answers: unknown[] = []
let shelf: unknown = emptyShelf()

const DOG = '0b5f3a52-1d3c-4e0f-9a55-3c6f0a1b2c3d'
const CAR = '1b5f3a52-1d3c-4e0f-9a55-3c6f0a1b2c3d'
const ROWS: Json = {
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
vi.stubGlobal('useStorage', () => ({ getItemRaw: async (name: string) => name === 'studio-scenes.jpg' ? new Uint8Array([255, 216, 255, 1]) : null }))
vi.stubGlobal('recordWriterUsage', async () => {})
vi.stubGlobal('writerProviderFailure', (e: Error) => {
  throw e
})
vi.stubGlobal('usdKztRate', async () => ({ kzt: 500 }))
vi.stubGlobal('logEntry', async (_: unknown, entry: Json) => logged.push(entry))
vi.stubGlobal('aiKnowledgeForWriter', async () => ({ rules: [] }))
vi.stubGlobal('claudeFor', async () => ({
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
        return { content: [{ type: 'text', text: JSON.stringify(answer) }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 5 } }
      },
    },
  },
}))

const systemOf = (body: Json) => body.system[0].text as string
const textOf = (body: Json) => body.messages[0].content.filter((p: Json) => p.type === 'text').map((p: Json) => p.text).join('\n')
const picturesOf = (body: Json) => body.messages[0].content.filter((p: Json) => p.type === 'image').map((p: Json) => p.source.data)

const request: IdeaRequest = { about: 'category', id: 'c', name: 'Роботы', href: '/x', place: 'slide', cells: [DOG, CAR], sheet: '/9j/AAAA', wish: 'смешнее', now: '', shown: [] }
const DRAFTS = { drafts: [
  { phrase: 'Гулять не надо', voice: 'дом', proof: 'сама гуляет' },
  { phrase: 'Кто тут главный?', voice: 'игрушка', proof: 'Робот-собака' },
  { phrase: 'Самая лучшая игрушка на свете', voice: 'дом', proof: 'лает' },
] }
const pick = (more: Json) => ({ n: 2, set: 'arc', toys: [{ photo: 1, spare: 1 }, { photo: 2, spare: 2 }], color: 'синий', accent: 'жёлтый', show: 'auto', tilt: 0, sticker: 'none', label: '', why: 'Спорят двое', ...more })

beforeEach(() => {
  asked.length = logged.length = 0
  shelf = emptyShelf()
})

describe('придумать', () => {
  it('сначала фразы, потом сцена: постановщик видит каталог, приёмы и вкус владельца, но не доводы автора', async () => {
    shelf = { ...emptyShelf(), sets: { arc: [3, 0], snow: [0, 2] } }
    answers = [DRAFTS, { picks: [pick({})] }]
    const { ideas } = await designBanners(db, null, request)

    expect(asked.map(systemOf)).toEqual([WRITER, EDITOR])
    expect(picturesOf(asked[0]!)).toEqual(['/9j/AAAA'])
    // Каталог сцен — первым, за ним лист с фото
    expect(picturesOf(asked[1]!)).toEqual(['/9j/AQ==', '/9j/AAAA'])
    const task = textOf(asked[1]!)
    expect(task).toContain(FIRST_LESSONS[0]!.idea)
    expect(task).toContain('«Дуга» — 3')
    expect(task).toMatch(/Сегодня \d+ \p{L}+\./u)
    expect(task).toContain('1. Гулять не надо\n2. Кто тут главный?')
    expect(task).not.toContain('на свете')
    expect(JSON.stringify(asked[1]!.messages)).not.toContain('сама гуляет"')

    expect(ideas).toMatchObject([{ phrase: 'Кто тут главный?', set: 'arc', photo: 0, crew: [{ photo: 1 }], bg: '#2f6fff', accent: '#ffd300' }])
    expect(logged[0]).toMatchObject({ task: 'banner_idea', details: { sets: ['arc'], wish: 'смешнее' } })
  })

  it('постановщик промолчал — фразы остаются, на ровном цвете', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    answers = [DRAFTS, new Error('сбой')]
    const { ideas } = await designBanners(db, null, request)
    expect(ideas.map(i => [i.phrase, i.set])).toEqual([['Гулять не надо', null], ['Кто тут главный?', null]])
  })

  it('каждую сцену из ответа модель обязана взять из каталога', async () => {
    answers = [DRAFTS, { picks: [] }]
    await designBanners(db, null, request)
    const { set, toys } = asked[1]!.output_config.format.schema.properties.picks.items.properties
    expect(set.enum).toContain('plain')
    expect(set.enum).toHaveLength(STAGE_SETS.length + 1)
    expect(toys.items.required).toEqual(['photo', 'spare'])
  })
})

describe('посмотреть на готовое', () => {
  it('к каждой картинке — игрушки слева направо; ответ — по номерам', async () => {
    answers = [{ banners: [{ n: 1, dirty: [2], sticker: 'ok', stage: 'ok' }, { n: 2, dirty: [], sticker: 'hides', stage: 'air' }] }]
    const { looks } = await lookAtBanners(db, [{ data: 'AAA', toys: ['Собака', 'Машинка'] }, { data: 'BBB', toys: ['Кукла'] }])
    expect(systemOf(asked[0]!)).toBe(CHECKER)
    expect(textOf(asked[0]!)).toContain('Баннер 1. Игрушки слева направо: 1 — Собака; 2 — Машинка')
    expect(looks).toEqual([{ n: 0, dirty: [1], hides: false, fault: null }, { n: 1, dirty: [], hides: true, fault: 'air' }])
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
    // И следующий баннер робот ставит уже с этим приёмом
    answers = [DRAFTS, { picks: [] }]
    await designBanners(db, null, request)
    expect(textOf(asked[2]!)).toContain('Игрушка стоит на стопке книг')
  })
  it('ничего полезного — полка прежняя', async () => {
    answers = [{ phrases: [], scene: { idea: '  ', toys: 0, set: 'plain' } }]
    const before = JSON.stringify(shelf)
    expect(await learnFromPicture(db, null, photo)).toMatchObject({ found: null, lesson: null })
    expect(JSON.stringify(shelf)).toBe(before)
  })
})
