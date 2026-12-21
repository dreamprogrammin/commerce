/** «Да, это я» или «Нет» по ссылке из Telegram. Без входа: доказательство — сама ссылка */
export default defineEventHandler(async (event) => {
  const b = await readBody<{ t?: unknown, approve?: unknown }>(event)
  return decideLink(b?.t, b?.approve === true)
})
