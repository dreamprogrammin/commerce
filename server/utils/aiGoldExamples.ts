import type { SupabaseClient } from '@supabase/supabase-js'
import type { GoldExample, GoldKind } from '~/utils/aiGoldExamples'
import { goldBlock, goldFromDraft, goldFromProduct } from '~/utils/aiGoldExamples'

/**
 * «Золотые эталоны» (16.12.2026) — то, что ходит в базу: выборка для промпта,
 * счётчики для «На одобрение», запись эталона из одобренного черновика.
 * Блок для модели и сборка промпта — utils/aiGoldExamples.ts. Эталон приходит
 * двумя путями: одобренный черновик Писателя («На одобрение») и товар,
 * созданный на «На сайт» с отметкой «В эталоны» (тексты Описателя).
 *
 * Превью `dev` смотрит в боевую базу, а миграция 20261216130000 доезжает
 * отдельно: до неё писатели пишут без эталонов, кнопки «В эталоны» нет.
 */

/** Миграции 20261216130000 нет: функции или таблицы эталонов в базе ещё нет */
export function goldNotInstalled(error: { code?: string } | null | undefined): boolean {
  return ['PGRST202', 'PGRST205', '42883', '42P01'].includes(error?.code ?? '')
}

/**
 * Блок эталонов для промпта — два случайных активных того же вида. До
 * миграции и при сбое базы — пусто: текст пишется и без эталонов, а сбой
 * чтения не должен стоить владельцу текста.
 */
export async function goldExamplesFor(db: SupabaseClient, kind: GoldKind, limit = 2): Promise<string> {
  const { data, error } = await db.rpc('get_random_gold_examples', { p_entity_type: kind, p_limit: limit })
  if (error) {
    if (!goldNotInstalled(error))
      console.error('[gold] эталоны не прочитались:', error.message)
    return ''
  }
  return goldBlock((data ?? []) as GoldExample[])
}

export interface GoldCounts { product: number, category: number, brand: number }

/** Активные эталоны по видам — строка в «На одобрение»; null — миграции нет или база не ответила */
export async function goldCounts(db: SupabaseClient): Promise<GoldCounts | null> {
  const { data, error } = await db.from('ai_gold_examples').select('entity_type').eq('is_active', true)
  if (error) {
    if (!goldNotInstalled(error))
      console.error('[gold] эталоны не посчитались:', error.message)
    return null
  }
  const out: GoldCounts = { product: 0, category: 0, brand: 0 }
  for (const r of (data ?? []) as { entity_type: GoldKind }[]) {
    if (r.entity_type in out)
      out[r.entity_type]++
  }
  return out
}

/** Перед «В эталоны»: без таблицы не одобряем — кнопка обещает и одно, и другое */
export async function requireGold(db: SupabaseClient): Promise<void> {
  const { error } = await db.from('ai_gold_examples').select('id', { head: true, count: 'exact' }).limit(1)
  if (goldNotInstalled(error))
    throw createError({ statusCode: 409, message: 'Эталоны заработают после миграции 20261216130000_ai_gold_examples' })
  if (error)
    throw createError({ statusCode: 500, message: error.message })
}

export interface GoldSave {
  saved: boolean
  /** Почему не легло — текст уже на сайте, эталона нет */
  error: string | null
}

/**
 * Одобренный черновик → эталон. Зовётся после одобрения: текст уже на сайте,
 * поэтому сбой здесь не ошибка запроса, а ответ «на сайте, но не в эталонах».
 * Тот же черновик второй раз (двойное нажатие) — уже эталон, не сбой.
 */
export async function saveDraftGold(db: SupabaseClient, draftId: number, adminId: string | null, now = new Date()): Promise<GoldSave> {
  const { data, error } = await db.from('ai_agent_drafts')
    .select('id, page_kind, product_id, category_id, page, after, queries')
    .eq('id', draftId)
    .single()
  if (error || !data)
    return { saved: false, error: error?.message ?? 'Черновика нет' }
  const d = data as { id: number, page_kind: 'product' | 'category', product_id: string | null, category_id: string | null, page: string, after: Record<string, unknown> | null, queries: unknown }
  const named = d.page_kind === 'product'
    ? await db.from('products').select('name').eq('id', d.product_id ?? '').maybeSingle()
    : await db.from('categories').select('name').eq('id', d.category_id ?? '').maybeSingle()
  const name = (named.data as { name?: string } | null)?.name?.trim() || d.page
  const queries = Array.isArray(d.queries) ? (d.queries as { phrase?: unknown }[]).filter((q): q is { phrase: string } => typeof q?.phrase === 'string') : []
  const row = goldFromDraft({ id: Number(d.id), kind: d.page_kind, name, after: d.after ?? {}, queries }, now)
  const ins = await db.from('ai_gold_examples').insert({ ...row, source_draft_id: draftId, created_by: adminId })
  if (ins.error && ins.error.code !== '23505')
    return { saved: false, error: ins.error.message }
  return { saved: true, error: null }
}

/**
 * Товар, созданный на «На сайт» с отметкой «В эталоны» (16.12.2026), → эталон.
 * Зовётся после создания: товар уже сохранён, поэтому сбой здесь — ответ
 * «создан, но не в эталонах», а не ошибка запроса. Тот же текст того же
 * товара уже среди активных эталонов (повтор запроса) — второго нет.
 */
export async function saveProductGold(db: SupabaseClient, productId: string, adminId: string | null, now = new Date()): Promise<GoldSave> {
  const { data, error } = await db.from('products')
    .select('name, description, seo_description, meta_description')
    .eq('id', productId)
    .maybeSingle()
  if (error)
    return { saved: false, error: error.message }
  if (!data)
    return { saved: false, error: 'Товара нет' }
  const row = goldFromProduct(data as { name: string, description: string | null, seo_description: string | null, meta_description: string | null }, now)
  if (!row.body_text && !row.meta_description)
    return { saved: false, error: 'У товара нет описания — класть в эталоны нечего' }
  const same = await db.from('ai_gold_examples')
    .select('body_text, meta_description')
    .eq('entity_type', 'product')
    .eq('entity_name', row.entity_name)
    .eq('is_active', true)
  if (same.error)
    return { saved: false, error: same.error.message }
  if (((same.data ?? []) as { body_text: string | null, meta_description: string | null }[]).some(r => r.body_text === row.body_text && r.meta_description === row.meta_description))
    return { saved: true, error: null }
  const ins = await db.from('ai_gold_examples').insert({ ...row, created_by: adminId })
  if (ins.error)
    return { saved: false, error: ins.error.message }
  return { saved: true, error: null }
}
