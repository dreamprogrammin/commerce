import { tgTaskSummaries } from '~/utils/receiveTelegram'

/**
 * Мини-приложение бота (29.11.2026): задания на телефоне — выгруженные и
 * посчитанные. Только владелец: его Telegram привязан к админ-аккаунту.
 */
export default defineEventHandler(async (event) => {
  const { db } = await requireTelegramAdmin(event)
  const data = await loadReceivingData(db)
  if (!data.tasksReady)
    throw createError({ statusCode: 409, message: NO_TASKS_MESSAGE })
  const names = new Map(data.suppliers.map(s => [s.id, s.name]))
  return { tasks: tgTaskSummaries(data.tasks, data.orders, id => names.get(id) ?? 'Поставщик') }
})
