/**
 * Тексты Описателя за 30 дней — для «На одобрение» (11.12.2026). Владелец:
 * тексты — «черновиком в „На одобрение“», на сайт — только после «Одобрить»:
 * «Одобрить» открывает «На сайт» с готовым текстом.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  return { texts: await buyTexts(db) }
})
