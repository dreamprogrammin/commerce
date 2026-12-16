/**
 * «В эталоны» у текстов Описателя (16.12.2026): `{ id }` — товар, только что
 * созданный на «На сайт» с отметкой «В эталоны». Его описание и SEO-описание
 * ложатся в эталоны, им подражают Писатель и Описатель. Ответ — `{ saved, error }`:
 * товар уже создан, поэтому «не легло» — не ошибка запроса. Без миграции
 * эталонов — 409.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const body = await readBody<{ id?: unknown }>(event)
  const id = body?.id
  if (!isUuid(id))
    throw createError({ statusCode: 400, message: 'Не указан товар' })
  await requireGold(db)
  return saveProductGold(db, id, event.context.adminId ?? null)
})
