import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import { goldCounts, goldExamplesFor, goldNotInstalled, requireGold, saveDraftGold, saveProductGold } from '../../server/utils/aiGoldExamples'
import { GOLD_HEADER } from '../../utils/aiGoldExamples'

/*
 * «Золотые эталоны» (16.12.2026) — работа с базой. Превью `dev` смотрит в
 * боевую базу, а миграция 20261216130000 доезжает отдельно: до неё писатели
 * пишут как раньше, кнопки нет, а «В эталоны» через API — 409 без одобрения.
 */

vi.stubGlobal('createError', (o: { statusCode: number, message: string }) => Object.assign(new Error(o.message), o))

const NO_FUNCTION = { code: 'PGRST202', message: 'Could not find the function public.get_random_gold_examples' }
const NO_TABLE = { code: 'PGRST205', message: 'Could not find the table public.ai_gold_examples' }

/** Подставная база: ответы по таблице и rpc; запоминает вставки */
function fakeDb(answers: { rpc?: { data: unknown, error: unknown }, table?: Record<string, { data: unknown, error: unknown }>, insert?: { error: unknown } }) {
  const inserted: unknown[] = []
  const query = (table: string) => {
    const result = answers.table?.[table] ?? { data: null, error: null }
    const chain: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'limit'])
      chain[m] = () => chain
    chain.single = async () => result
    chain.maybeSingle = async () => result
    chain.then = (ok: (v: unknown) => unknown) => Promise.resolve(result).then(ok)
    chain.insert = async (row: unknown) => {
      inserted.push(row)
      return answers.insert ?? { error: null }
    }
    return chain
  }
  const db = { rpc: async () => answers.rpc ?? { data: [], error: null }, from: query } as unknown as SupabaseClient
  return { db, inserted }
}

describe('до миграции эталонов', () => {
  it('нет функции или таблицы — «не установлено», прочие ошибки — нет', () => {
    expect(goldNotInstalled(NO_FUNCTION)).toBe(true)
    expect(goldNotInstalled(NO_TABLE)).toBe(true)
    expect(goldNotInstalled({ code: '42P01' })).toBe(true)
    expect(goldNotInstalled({ code: '57014' })).toBe(false)
    expect(goldNotInstalled(null)).toBe(false)
  })

  it('писатель пишет без эталонов: пустой блок, без ошибки и без шума в логе', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await goldExamplesFor(fakeDb({ rpc: { data: null, error: NO_FUNCTION } }).db, 'product')).toBe('')
    expect(log).not.toHaveBeenCalled()
    // Сбой базы — тоже без эталонов, но в лог
    expect(await goldExamplesFor(fakeDb({ rpc: { data: null, error: { code: '57014', message: 'timeout' } } }).db, 'product')).toBe('')
    expect(log).toHaveBeenCalledTimes(1)
    log.mockRestore()
  })

  it('«На одобрение» без счётчика — кнопки нет; «В эталоны» через API — 409', async () => {
    expect(await goldCounts(fakeDb({ table: { ai_gold_examples: { data: null, error: NO_TABLE } } }).db)).toBeNull()
    await expect(requireGold(fakeDb({ table: { ai_gold_examples: { data: null, error: NO_TABLE } } }).db)).rejects.toMatchObject({ statusCode: 409 })
  })
})

describe('после миграции', () => {
  it('эталоны есть — блок с пометкой владельца', async () => {
    const block = await goldExamplesFor(fakeDb({ rpc: { data: [{ entity_type: 'product', entity_name: 'Робот', meta_title: null, meta_description: 'SEO', body_text: '<p>т</p>' }], error: null } }).db, 'product')
    expect(block.startsWith(GOLD_HEADER)).toBe(true)
  })

  it('счётчики по видам', async () => {
    const rows = [{ entity_type: 'product' }, { entity_type: 'product' }, { entity_type: 'category' }]
    expect(await goldCounts(fakeDb({ table: { ai_gold_examples: { data: rows, error: null } } }).db)).toEqual({ product: 2, category: 1, brand: 0 })
    await expect(requireGold(fakeDb({ table: { ai_gold_examples: { data: null, error: null } } }).db)).resolves.toBeUndefined()
  })

  it('черновик → эталон: имя страницы, поля, ссылка на черновик; повтор того же черновика — не сбой', async () => {
    const draft = { id: 12, page_kind: 'product', product_id: 'p1', category_id: null, page: '/catalog/products/robot', after: { description: '<p>Новый</p>', meta_description: 'SEO' }, queries: [{ phrase: 'робот собака', impressions: 40 }] }
    const ok = fakeDb({ table: { ai_agent_drafts: { data: draft, error: null }, products: { data: { name: 'Робот-собака' }, error: null } } })
    expect(await saveDraftGold(ok.db, 12, 'admin-1', new Date('2026-12-16T10:00:00Z'))).toEqual({ saved: true, error: null })
    expect(ok.inserted[0]).toMatchObject({ entity_type: 'product', entity_name: 'Робот-собака', body_text: '<p>Новый</p>', meta_description: 'SEO', source_draft_id: 12, created_by: 'admin-1' })
    const twice = fakeDb({ table: { ai_agent_drafts: { data: draft, error: null }, products: { data: { name: 'Робот-собака' }, error: null } }, insert: { error: { code: '23505', message: 'duplicate key' } } })
    expect(await saveDraftGold(twice.db, 12, null)).toEqual({ saved: true, error: null })
    const broken = fakeDb({ table: { ai_agent_drafts: { data: draft, error: null }, products: { data: null, error: null } }, insert: { error: { code: '23514', message: 'нарушено ограничение' } } })
    expect(await saveDraftGold(broken.db, 12, null)).toEqual({ saved: false, error: 'нарушено ограничение' })
    expect(broken.inserted[0]).toMatchObject({ entity_name: '/catalog/products/robot' })
  })
})

describe('товар с «На сайт» с отметкой «В эталоны» → эталон', () => {
  const product = { name: 'Робот-собака BG1544', description: '<p>Сохранённый текст</p>', seo_description: 'SEO', meta_description: null }

  it('кладёт описание и SEO-описание сохранённого товара, кто отметил — тоже', async () => {
    const ok = fakeDb({ table: { products: { data: product, error: null }, ai_gold_examples: { data: [], error: null } } })
    expect(await saveProductGold(ok.db, 'p1', 'admin-1', new Date('2026-12-16T10:00:00Z'))).toEqual({ saved: true, error: null })
    expect(ok.inserted).toHaveLength(1)
    expect(ok.inserted[0]).toMatchObject({ entity_type: 'product', entity_name: 'Робот-собака BG1544', body_text: '<p>Сохранённый текст</p>', meta_description: 'SEO', meta_title: null, created_by: 'admin-1' })
    expect(ok.inserted[0]).not.toHaveProperty('source_draft_id')
  })

  it('тот же текст того же товара уже в эталонах (повтор запроса) — второго нет', async () => {
    const twice = fakeDb({ table: { products: { data: product, error: null }, ai_gold_examples: { data: [{ body_text: '<p>Сохранённый текст</p>', meta_description: 'SEO' }], error: null } } })
    expect(await saveProductGold(twice.db, 'p1', null)).toEqual({ saved: true, error: null })
    expect(twice.inserted).toHaveLength(0)
    // Текст другой (переписали и снова отметили) — новый эталон
    const changed = fakeDb({ table: { products: { data: product, error: null }, ai_gold_examples: { data: [{ body_text: '<p>Старый текст</p>', meta_description: 'SEO' }], error: null } } })
    expect(await saveProductGold(changed.db, 'p1', null)).toEqual({ saved: true, error: null })
    expect(changed.inserted).toHaveLength(1)
  })

  it('товара нет, текста нет, база не приняла — «не легло» с причиной, без вставки пустого', async () => {
    expect(await saveProductGold(fakeDb({ table: { products: { data: null, error: null } } }).db, 'p1', null)).toEqual({ saved: false, error: 'Товара нет' })
    const empty = fakeDb({ table: { products: { data: { ...product, description: ' ', seo_description: null }, error: null } } })
    expect(await saveProductGold(empty.db, 'p1', null)).toEqual({ saved: false, error: 'У товара нет описания — класть в эталоны нечего' })
    expect(empty.inserted).toHaveLength(0)
    const broken = fakeDb({ table: { products: { data: product, error: null }, ai_gold_examples: { data: [], error: null } }, insert: { error: { code: '23514', message: 'нарушено ограничение' } } })
    expect(await saveProductGold(broken.db, 'p1', null)).toEqual({ saved: false, error: 'нарушено ограничение' })
  })
})
