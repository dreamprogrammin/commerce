import { akRuleText } from '~/utils/aiKnowledge'

/** Поправить текст правила; запрос «не использовать» не правится — только убирается */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const id = Number(getRouterParam(event, 'id'))
  if (!Number.isInteger(id) || id <= 0)
    throw createError({ statusCode: 400, message: 'Нет такого правила' })
  const body = await readBody<{ text?: unknown }>(event)
  const text = akRuleText(body?.text)
  if (typeof text !== 'string')
    throw createError({ statusCode: 400, message: text.error })
  const { data, error } = await db.from('ai_knowledge_rules')
    .update({ text, updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('kind', 'rule')
    .select('id, text, created_at')
  if (error?.code === '23505')
    throw createError({ statusCode: 409, message: 'Такое правило уже есть' })
  if (error)
    aiKnowledgeWriteFailure(error)
  if (!data?.length)
    throw createError({ statusCode: 404, message: 'Правило уже убрали — обновите страницу' })
  return { id: Number(data[0]!.id), text: data[0]!.text, createdAt: data[0]!.created_at }
})
