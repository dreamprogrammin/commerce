import { councilSiteUrl } from '~/utils/council'

/**
 * Адрес сайта для сбора совета по расписанию (21.12.2026, шаг 5). Владелец:
 * адрес — настройкой в админке: код совета пока только на dev.uhti.kz, а
 * uhti.kz крутит master. Пусто — расписание не собирает.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const body = await readBody<{ url?: unknown }>(event)
  const r = councilSiteUrl(typeof body?.url === 'string' ? body.url : '')
  if (!r.ok)
    throw createError({ statusCode: 400, message: r.error })
  if (!(await councilSchedule(db)).installed)
    throw createError({ statusCode: 409, message: 'Сначала миграция 20261221120000_ai_council_schedule (CI «Миграции Supabase», APPLY)' })
  await setCouncilSiteUrl(db, r.url)
  return { url: r.url }
})
