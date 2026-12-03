import type { SupabaseClient } from '@supabase/supabase-js'
import type { H3Event } from 'h3'
import { createHash } from 'node:crypto'

/**
 * Приёмка в Telegram (29.11.2026): кто пришёл из мини-приложения бота.
 *
 * Страница pages/tg/receiving.vue шлёт данные запуска Telegram (initData)
 * заголовком X-Telegram-Init-Data. Подпись проверяет эдж-функция
 * receiving-telegram (action verify): токен бота есть только у неё, сюда
 * приходит лишь id человека в Telegram. Пускается только администратор, к
 * профилю которого этот Telegram привязан (profiles.telegram_chat_id: в личном
 * чате с ботом id чата равен id человека) — так решил владелец: «только вы».
 *
 * Права узкие: маршруты /api/tg/receiving/** только читают задания и
 * отправляют счёт. Остаток прибавляет ноутбук — «Оприходовать» после сверки.
 */

export const NO_TG_FUNCTION_MESSAGE = 'Приёмка в Telegram заработает после выкатки функции receiving-telegram'

/** Проверенные данные запуска — 10 минут: в каждом запросе мини-приложения они одни и те же */
const CACHE_MS = 10 * 60 * 1000
const verified = new Map<string, { userId: number, until: number }>()

interface VerifyAnswer {
  ok?: boolean
  userId?: number
  reason?: string
}

async function telegramUserId(initData: string): Promise<number> {
  const key = createHash('sha256').update(initData).digest('hex')
  const now = Date.now()
  const hit = verified.get(key)
  if (hit && hit.until > now)
    return hit.userId
  const config = useRuntimeConfig()
  const url = config.public.supabase?.url
  const apikey = config.public.supabase?.key
  if (!url)
    throw createError({ statusCode: 500, message: 'Нет адреса Supabase' })
  let res: Awaited<ReturnType<typeof $fetch.raw<VerifyAnswer>>>
  try {
    res = await $fetch.raw<VerifyAnswer>(`${url}/functions/v1/receiving-telegram`, {
      method: 'POST',
      body: { action: 'verify', initData },
      headers: apikey ? { apikey } : {},
      ignoreResponseError: true,
      timeout: 15000,
    })
  }
  catch {
    throw createError({ statusCode: 502, message: 'Не удалось проверить вход через Telegram — попробуйте ещё раз' })
  }
  // Функции нет (не выкачена): Supabase отвечает 404
  if (res.status === 404)
    throw createError({ statusCode: 409, message: NO_TG_FUNCTION_MESSAGE })
  const answer = res._data
  if (res.status === 401 || (res.ok && !answer?.ok)) {
    throw createError({
      statusCode: 401,
      message: answer?.reason === 'expired'
        ? 'Приёмка открыта больше суток назад — откройте её заново кнопкой в сообщении бота'
        : 'Telegram не подтвердил вход — откройте приёмку кнопкой «Открыть приёмку» в сообщении бота',
    })
  }
  if (!res.ok || typeof answer?.userId !== 'number')
    throw createError({ statusCode: 502, message: 'Не удалось проверить вход через Telegram — попробуйте ещё раз' })
  if (verified.size > 200) {
    for (const [k, v] of verified) {
      if (v.until <= now)
        verified.delete(k)
    }
  }
  verified.set(key, { userId: answer.userId, until: now + CACHE_MS })
  return answer.userId
}

/** Администратор из мини-приложения: id его профиля — для «кто прислал счёт» в функциях приёмки */
export async function requireTelegramAdmin(event: H3Event): Promise<{ db: SupabaseClient, adminId: string }> {
  const initData = getRequestHeader(event, 'x-telegram-init-data')
  if (!initData || initData.length > 4096)
    throw createError({ statusCode: 401, message: 'Откройте приёмку в Telegram — кнопкой «Открыть приёмку» в сообщении бота' })
  const userId = await telegramUserId(initData)
  const db = serviceSupabase()
  const { data, error } = await db.from('profiles').select('id').eq('role', 'admin').eq('telegram_chat_id', userId).limit(1)
  if (error)
    throw createError({ statusCode: 500, message: error.message })
  const adminId = (data?.[0] as { id: string } | undefined)?.id
  if (!adminId)
    throw createError({ statusCode: 403, message: 'Этот Telegram не привязан к администратору магазина' })
  return { db, adminId }
}
