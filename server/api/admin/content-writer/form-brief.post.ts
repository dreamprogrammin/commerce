/**
 * «Что мне передали» у товара без поста поставщика (24.12.2026): что уйдёт
 * Описателю по вписанному в форму. Только чтение, модель не зовёт. POST —
 * описание товара в адрес не помещается.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const body = await readBody<{ product?: unknown }>(event)
  const product = formProductInput(body?.product)
  if (!product)
    throw createError({ statusCode: 400, message: 'Впишите название товара' })
  return formWriterBrief(db, product)
})
