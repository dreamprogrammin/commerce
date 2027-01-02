import { moveOnShelf, PLAIN, SHELF_MOVES } from '~/utils/studio/phrases'
import { setOf } from '~/utils/studio/sets'

/** Решение владельца о фразе или приёме: взять, запомнить как образец, больше не предлагать, забыть. */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const body = await readBody<{ move?: unknown, phrase?: unknown, set?: unknown }>(event)
  const move = SHELF_MOVES.find(m => m === body?.move)
  const phrase = typeof body?.phrase === 'string' ? body.phrase.replace(/\s+/g, ' ').trim().slice(0, 200) : ''
  const set = typeof body?.set === 'string' && (body.set === PLAIN || setOf(body.set)) ? body.set : ''
  if (!move || !phrase)
    throw createError({ statusCode: 400, message: 'Не понять, что сделать с фразой' })
  return savePhraseShelf(db, moveOnShelf(await readPhraseShelf(db), move, phrase, set), event.context.adminId ?? null)
})
