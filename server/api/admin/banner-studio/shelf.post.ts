import { moveOnShelf, SHELF_MOVES } from '~/utils/studio/phrases'

/** Решение владельца о фразе: взять приём, запомнить как образец, больше не предлагать, забыть. */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const body = await readBody<{ move?: unknown, phrase?: unknown }>(event)
  const move = SHELF_MOVES.find(m => m === body?.move)
  const phrase = typeof body?.phrase === 'string' ? body.phrase.replace(/\s+/g, ' ').trim().slice(0, 80) : ''
  if (!move || !phrase)
    throw createError({ statusCode: 400, message: 'Не понять, что сделать с фразой' })
  return savePhraseShelf(db, moveOnShelf(await readPhraseShelf(db), move, phrase), event.context.adminId ?? null)
})
