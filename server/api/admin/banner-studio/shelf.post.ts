import { isIdea, moveOnShelf, SHELF_MOVES } from '~/utils/studio/phrases'

/** Решение владельца: о фразе или приёме — взять, запомнить как образец, не предлагать, забыть; об идее — не предлагать и вернуть. */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const body = await readBody<{ move?: unknown, phrase?: unknown, set?: unknown }>(event)
  const move = SHELF_MOVES.find(m => m === body?.move)
  const phrase = typeof body?.phrase === 'string' ? body.phrase.replace(/\s+/g, ' ').trim().slice(0, 200) : ''
  const set = isIdea(body?.set) ? body.set : ''
  if (!move || (move === 'hide' || move === 'show' ? !set : !phrase))
    throw createError({ statusCode: 400, message: 'Не понять, что сделать с фразой или идеей' })
  return savePhraseShelf(db, moveOnShelf(await readPhraseShelf(db), move, phrase, set), event.context.adminId ?? null)
})
