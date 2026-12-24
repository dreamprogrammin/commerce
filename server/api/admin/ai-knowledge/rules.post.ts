import { AK_RULES_LIMIT, AK_STOPS_LIMIT, akRuleText, akStopText } from '~/utils/aiKnowledge'

/**
 * Новое правило для текстов ИИ (kind: rule) или запрос «не использовать»
 * (kind: stop) — в «Прокачать ИИ».
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const body = await readBody<{ kind?: unknown, text?: unknown }>(event)
  const kind = body?.kind === 'stop' ? 'stop' : body?.kind === 'rule' ? 'rule' : null
  if (!kind)
    throw createError({ statusCode: 400, message: 'Нужно правило или запрос' })
  const text = kind === 'rule' ? akRuleText(body?.text) : akStopText(body?.text)
  if (typeof text !== 'string')
    throw createError({ statusCode: 400, message: text.error })

  // Счёт — обычным чтением, не head: HEAD к несуществующей таблице отвечает 204 без ошибки
  const limit = kind === 'rule' ? AK_RULES_LIMIT : AK_STOPS_LIMIT
  // Лимит — на ручные: что спрятал агент (4.12.2026), не считается; без миграции колонки source нет
  let counted = await db.from('ai_knowledge_rules').select('id').eq('kind', kind).eq('source', 'owner').limit(limit)
  if (counted.error?.code === '42703')
    counted = await db.from('ai_knowledge_rules').select('id').eq('kind', kind).limit(limit)
  const { data: present, error: countError } = counted
  if (countError)
    aiKnowledgeWriteFailure(countError)
  if ((present?.length ?? 0) >= limit)
    throw createError({ statusCode: 400, message: kind === 'rule' ? `Правил уже ${limit} — уберите лишние: длинный список модель читает хуже` : `В «Не использовать» уже ${limit} запросов` })

  const { data, error } = await db.from('ai_knowledge_rules')
    .insert({ kind, text, created_by: event.context.adminId })
    .select('id, text, created_at')
    .single()
  if (error?.code === '23505')
    throw createError({ statusCode: 409, message: kind === 'rule' ? 'Такое правило уже есть' : `«${text}» уже в «Не использовать»` })
  if (error)
    aiKnowledgeWriteFailure(error)
  return { id: Number(data.id), text: data.text, createdAt: data.created_at }
})
