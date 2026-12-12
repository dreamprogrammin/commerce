/**
 * Описатель (11.12.2026): текст для сайта самой ходовой новинке поставщика
 * без текста — до 5 в день. Текст ложится к товару поставщика
 * (written_texts) и ждёт владельца в «На одобрение»: на сайт товар попадает
 * только через «На сайт».
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  return buyDescribe(db, event.context.adminId ?? null)
})
