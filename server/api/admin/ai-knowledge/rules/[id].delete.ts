/**
 * Убрать правило или вернуть запрос из «Не использовать». Запрос, который
 * спрятал агент (4.12.2026), помечается «владелец вернул» — второй раз агент
 * его не спрячет.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const id = Number(getRouterParam(event, 'id'))
  if (!Number.isInteger(id) || id <= 0)
    throw createError({ statusCode: 400, message: 'Нет такого правила' })
  const { data, error } = await db.from('ai_knowledge_rules').delete().eq('id', id).select('id, kind, text')
  if (error)
    aiKnowledgeWriteFailure(error)
  if (!data?.length)
    throw createError({ statusCode: 404, message: 'Уже убрано — обновите страницу' })
  const row = data[0] as { kind: string, text: string }
  if (row.kind === 'stop') {
    const { error: checkError } = await db.from('ai_knowledge_checks')
      .upsert({ phrase: row.text, verdict: 'returned', checked_by: 'owner', reason: null, checked_at: new Date().toISOString() }, { onConflict: 'phrase' })
    if (checkError && !cleanupNotInstalled(checkError))
      console.error('[ai-knowledge] «вернул» не записалось:', checkError.message)
  }
  return { ok: true }
})
