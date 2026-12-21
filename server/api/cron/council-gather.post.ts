/**
 * Сбор совета по расписанию (21.12.2026, «Совет», шаг 5). Зовёт база:
 * задача «Council Gather» в 10:00 по Алматы (миграция 20261221120000) — с
 * заголовком x-internal-secret из Vault. Без верного секрета — 403, ничего не
 * собирается. Совет уже собран сегодня — тот же, второй не создаётся.
 * Сообщение владельцу в Telegram шлёт сама база (триггер на новый совет).
 */
export default defineEventHandler(async (event) => {
  const db = serviceSupabase()
  if (!await councilCronAllowed(db, getHeader(event, 'x-internal-secret')))
    throw createError({ statusCode: 403, message: 'Forbidden' })
  return gatherCouncil(db, null)
})
