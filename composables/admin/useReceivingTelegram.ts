import { plural } from '@/utils/restockOrder'

/**
 * Задание приёмки — в Telegram (29.11.2026). Бот пишет владельцу «Приёмка:
 * Поставщик» с кнопкой «Открыть приёмку» (эдж-функция receiving-telegram,
 * action notify; мини-приложение — pages/tg/receiving.vue). Зовётся после
 * «Выгрузить на телефон» и ссылкой «В Telegram» у задания.
 *
 * Через `functions.invoke`: клиент подставляет токен сессии, по нему функция
 * проверяет роль и берёт Telegram, привязанный к этому профилю. Публичный
 * ключ в заголовке не годится — он лежит в разметке сайта.
 *
 * Ответ — описание для тоста. Отправка в бот — не главное: задание уже на
 * телефоне и без неё (страница счёта в браузере работает как раньше).
 *
 * Описание тоста на сайте режется до двух строк (assets/css/toast.css), на
 * ноутбуке это около 65 знаков. Поэтому тексты короткие, а «не отправлено» —
 * в заголовке тоста: «Telegram не подключён к вашему профилю — …» обрезалось
 * раньше, чем доходило до того, где его подключить (30.11.2026).
 */
export interface TelegramNotifyResult {
  ok: boolean
  sent: number
  text: string
}

interface NotifyAnswer {
  sent?: number
  reason?: string
  error?: string
}

const REASON_TEXT: Record<string, string> = {
  not_linked: 'Telegram не подключён — «Профиль → Настройки → Telegram»',
  blocked: 'Бот остановлен — откройте его в Telegram и нажмите «Начать»',
  origin: 'С этого адреса бот приёмку не открывает — выгружайте с uhti.kz',
  telegram: 'Telegram не принял сообщение — нажмите «В Telegram» ещё раз',
  no_tasks: 'Задание уже не на телефоне',
}

export function useReceivingTelegram() {
  const supabase = useSupabaseClient()

  async function notifyTelegram(taskIds: string[]): Promise<TelegramNotifyResult> {
    if (!taskIds.length)
      return { ok: false, sent: 0, text: '' }
    try {
      const { data, error } = await supabase.functions.invoke<NotifyAnswer>('receiving-telegram', {
        body: { action: 'notify', taskIds, appUrl: window.location.origin },
      })
      if (error) {
        const context = (error as { context?: unknown }).context
        if (context instanceof Response) {
          if (context.status === 404)
            return { ok: false, sent: 0, text: 'Функция receiving-telegram ещё не выкачена' }
          const detail = await context.json().catch(() => null) as NotifyAnswer | null
          return { ok: false, sent: 0, text: detail?.error || error.message }
        }
        // Запрос не дошёл (FunctionsFetchError). Так и выглядит невыкаченная функция:
        // шлюз Supabase отвечает 404 уже на предварительный запрос CORS, и браузер
        // ответ не отдаёт — проверено на бою 29.11.2026
        return { ok: false, sent: 0, text: 'Функция receiving-telegram не выкачена или нет сети' }
      }
      const sent = data?.sent ?? 0
      const reason = data?.reason ? REASON_TEXT[data.reason] ?? data.reason : ''
      if (sent && !reason)
        return { ok: true, sent, text: `Бот прислал в Telegram ${sent} ${plural(sent, 'задание', 'задания', 'заданий')} — в сообщении «Открыть приёмку»` }
      if (sent && data?.reason === 'telegram')
        return { ok: false, sent, text: `Отправлено ${sent} из ${taskIds.length} — остальным нажмите «В Telegram»` }
      if (sent)
        return { ok: false, sent, text: `Отправлено ${sent} из ${taskIds.length}: ${reason}` }
      return { ok: false, sent: 0, text: reason || 'Бот не ответил' }
    }
    catch (err) {
      return { ok: false, sent: 0, text: (err as Error)?.message || String(err) }
    }
  }

  return { notifyTelegram }
}
