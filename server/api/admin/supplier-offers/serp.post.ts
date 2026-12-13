import { serpCard } from '~/utils/serpCheck'

/**
 * «Посмотреть выдачу Google» на карточке товара поставщика (13.12.2026):
 * что Google показывает по запросу вида товара — магазины или статьи, наше
 * место, подсказки. Свежая (до 30 дней) — отдаётся без нового запроса;
 * иначе — живой запрос DataForSEO, $0,002 с баланса DataForSEO.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const body = await readBody<{ phrase?: unknown }>(event).catch(() => null)
  const phrase = serpPhrase(body?.phrase)
  if (phrase.length < 2)
    throw createError({ statusCode: 400, message: 'Нет фразы' })
  const fresh = await serpFreshCheck(db, phrase)
  const check = fresh ?? await serpCheckPhrase(db, phrase, event.context.adminId ?? null)
  return { phrase, card: serpCard(check), fresh: !!fresh }
})
