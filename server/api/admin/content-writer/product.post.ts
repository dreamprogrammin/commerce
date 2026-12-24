import { BUY_FORM_TASK } from '~/utils/buyTeam'

/**
 * «На сайт» из «Товаров поставщиков»: название, описание, SEO-описание,
 * раздел и бренд товара — моделью «Тексты для сайта» (server/utils/contentWriter.ts).
 * Ответ подставляется в форму нового товара и остаётся у товара поставщика.
 * В журнал робота — без цены: платит общий бюджет ИИ (utils/buyTeam.ts, BUY_FORM_TASK).
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const body = await readBody<{ id?: unknown, item?: unknown }>(event)
  const id = typeof body?.id === 'string' ? body.id : ''
  const item = typeof body?.item === 'number' && Number.isInteger(body.item) && body.item >= 0 ? body.item : -1
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id) || item < 0)
    throw createError({ statusCode: 400, message: 'Нужны товар поставщика и номер товара в посте' })
  const written = await writeOfferProduct(db, id, item)
  await logEntry(db, {
    task: BUY_FORM_TASK,
    status: 'done',
    summary: `«${written.name}» — по кнопке в форме`,
    details: { offer_id: id, item, name: written.name },
    model: written.model,
    adminId: event.context.adminId ?? null,
  })
  return written
})
