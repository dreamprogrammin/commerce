import { BUY_FORM_TASK } from '~/utils/buyTeam'

/**
 * Описатель в самой форме товара (24.12.2026): владелец — «описателя можно
 * добавить в producform». Текст одного товара без поста поставщика — по
 * вписанному и главному фото. Ничего не сохраняет: ложится в поля формы.
 * В журнал робота — без цены: платит общий бюджет ИИ, как и у «На сайт».
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const body = await readBody<{ product?: unknown, photo?: unknown }>(event)
  const product = formProductInput(body?.product)
  if (!product)
    throw createError({ statusCode: 400, message: 'Впишите название товара — Описателю не по чему писать' })
  const written = await writeFormProduct(db, product, [], formProductPhoto(body?.photo))
  await logEntry(db, {
    task: BUY_FORM_TASK,
    status: 'done',
    summary: `«${written.name}» — по кнопке в форме`,
    details: { name: written.name },
    model: written.model,
    adminId: event.context.adminId ?? null,
  })
  return written
})
