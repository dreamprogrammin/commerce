/** «Это не я» по ссылке из Telegram: код гаснет. Без входа: доказательство — сама ссылка */
export default defineEventHandler(async (event) => {
  const b = await readBody<{ t?: unknown }>(event)
  return denyLink(b?.t)
})
