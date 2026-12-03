import type { AkScope } from '~/utils/aiKnowledge'

const SCOPES: AkScope[] = ['category', 'brand', 'product']
const UUID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i
const uuid = (v: unknown) => (typeof v === 'string' && UUID.test(v) ? v : null)

/**
 * Кнопка «Скопировать промпт»: «Как люди ищут» и правила владельца из
 * хранилища знаний. Новый товар (id ещё нет) — по выбранному разделу.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const q = getQuery(event)
  const kind = SCOPES.find(s => s === q.kind)
  const id = uuid(q.id)
  const category = uuid(q.category)
  if (!kind)
    throw createError({ statusCode: 400, message: 'Нужен вид: раздел, бренд или товар' })
  if (id)
    return aiKnowledgePrompt(db, kind, id, category)
  if (kind === 'product' && category)
    return aiKnowledgePrompt(db, 'category', category)
  return { queries: '', rules: (await aiKnowledgeForWriter(db)).rules }
})
