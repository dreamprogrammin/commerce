import type { AkScope } from '~/utils/aiKnowledge'

const SCOPES: AkScope[] = ['category', 'brand', 'product']
/** Больше в списке не прочесть; у верхнего раздела на бою 3.12.2026 — сотни */
const MAX = 1000
const UUID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i

/** Все запросы раздела (со всеми подразделами), бренда или товара — без «Не использовать» */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const q = getQuery(event)
  const scope = SCOPES.find(s => s === q.scope)
  const id = typeof q.id === 'string' && UUID.test(q.id) ? q.id : null
  if (!scope || !id)
    throw createError({ statusCode: 400, message: 'Нужен раздел, бренд или товар' })
  const phrases = await aiKnowledgeScope(db, scope, id)
  return { phrases: phrases.slice(0, MAX), total: phrases.length }
})
