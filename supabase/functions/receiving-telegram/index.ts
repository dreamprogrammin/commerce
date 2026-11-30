import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { checkInitData } from '../_shared/telegramInitData.ts'

/**
 * Приёмка в Telegram (29.11.2026). Владелец: «Выгрузить на телефон» — и задание
 * приходит в бот; там артикул, поиск с картинкой, количество, смахнуть вправо;
 * «загрузить в компьютер» — и сверка на ноутбуке. Считать в боте может только
 * владелец: его Telegram привязан к админ-аккаунту (profiles.telegram_chat_id).
 *
 * Токен бота есть только у эдж-функций, поэтому здесь два действия:
 *
 *  - notify — зовёт браузер админки после «Выгрузить на телефон», с токеном
 *    сессии администратора. Бот пишет ЕМУ ЖЕ в личку «Приёмка: Поставщик…» с
 *    кнопкой «Открыть приёмку» (мини-приложение `<сайт>/tg/receiving?task=<id>`).
 *    Кнопка мини-приложения работает только в личном чате с ботом
 *    (InlineKeyboardButton.web_app: «Available only in private chats»).
 *  - verify — зовёт сервер сайта: подпись данных запуска мини-приложения и их
 *    свежесть (_shared/telegramInitData.ts). Ответ — только id человека в
 *    Telegram; пускать ли его, решает сайт.
 *
 * Адрес Bot API — TELEGRAM_API_BASE (заглушка на локальном стенде). Сайты, на
 * которые может вести кнопка, — uhti.kz и dev.uhti.kz; для стенда — ещё
 * RECEIVING_APP_ORIGINS через запятую (в бою не задана).
 */

const APP_ORIGINS = ['https://uhti.kz', 'https://www.uhti.kz', 'https://dev.uhti.kz']
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}

function appOrigin(appUrl: unknown): string | null {
  if (typeof appUrl !== 'string')
    return null
  let origin: string
  try {
    origin = new URL(appUrl).origin
  }
  catch {
    return null
  }
  const extra = (Deno.env.get('RECEIVING_APP_ORIGINS') ?? '').split(',').map(s => s.trim()).filter(Boolean)
  return [...APP_ORIGINS, ...extra].includes(origin) ? origin : null
}

function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10
  const m100 = n % 100
  if (m10 === 1 && m100 !== 11)
    return one
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14))
    return few
  return many
}

interface OrderRow {
  id: string
  number: number
  supplier_order_items: { product_id: string | null, quantity: number, received_quantity: number }[]
}

/** Текст сообщения: поставщик, заказы, сколько ждём — как подзаголовок экрана счёта */
function taskText(supplier: string, orders: OrderRow[]): string {
  const numbers = orders.map(o => o.number).sort((a, b) => a - b).map(n => `№${n}`)
  const waiting = new Map<string, number>()
  for (const order of orders) {
    for (const item of order.supplier_order_items ?? []) {
      if (!item.product_id)
        continue
      const left = Math.max(0, item.quantity - item.received_quantity)
      if (left > 0)
        waiting.set(item.product_id, (waiting.get(item.product_id) ?? 0) + left)
    }
  }
  const units = [...waiting.values()].reduce((s, n) => s + n, 0)
  const ordersText = `${numbers.length === 1 ? 'Заказ' : 'Заказы'} ${numbers.join(', ')}`
  const waitText = units ? `ждём ${units} шт. по ${waiting.size} ${plural(waiting.size, 'позиции', 'позициям', 'позициям')}` : 'всё по заказу уже принято'
  return `Приёмка: ${supplier}\n${ordersText} · ${waitText}`
}

async function notify(req: Request, body: Record<string, unknown>, botToken: string): Promise<Response> {
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const jwt = req.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1]
  const user = jwt ? (await supabase.auth.getUser(jwt)).data.user : null
  if (!user)
    return json({ error: 'Нужен вход администратора' }, 401)
  const { data: profile } = await supabase.from('profiles').select('role, telegram_chat_id').eq('id', user.id).maybeSingle()
  if (profile?.role !== 'admin')
    return json({ error: 'Только для администратора' }, 403)

  const taskIds = body.taskIds
  if (!Array.isArray(taskIds) || !taskIds.length || taskIds.length > 50 || !taskIds.every(id => typeof id === 'string' && UUID.test(id)))
    return json({ error: 'Не переданы задания' }, 400)
  const origin = appOrigin(body.appUrl)
  if (!origin)
    return json({ sent: 0, reason: 'origin' })
  if (!profile.telegram_chat_id)
    return json({ sent: 0, reason: 'not_linked' })

  const { data: tasks, error: taskError } = await supabase.from('receiving_tasks')
    .select('id, supplier_id, order_ids')
    .in('id', taskIds)
    .in('status', ['sent', 'uploaded'])
  if (taskError)
    return json({ error: taskError.message }, 500)
  if (!tasks?.length)
    return json({ sent: 0, reason: 'no_tasks' })
  const supplierIds = [...new Set(tasks.map(t => t.supplier_id as string))]
  const orderIds = [...new Set(tasks.flatMap(t => t.order_ids as string[]))]
  const [{ data: suppliers }, { data: orders }] = await Promise.all([
    supabase.from('suppliers').select('id, name').in('id', supplierIds),
    supabase.from('supplier_orders').select('id, number, supplier_order_items(product_id, quantity, received_quantity)').in('id', orderIds),
  ])
  const nameOf = new Map((suppliers ?? []).map(s => [s.id as string, s.name as string]))
  const orderOf = new Map(((orders ?? []) as OrderRow[]).map(o => [o.id, o]))

  const apiBase = Deno.env.get('TELEGRAM_API_BASE') ?? 'https://api.telegram.org'
  let sent = 0
  let blocked = false
  for (const task of tasks) {
    const own = (task.order_ids as string[]).map(id => orderOf.get(id)).filter((o): o is OrderRow => Boolean(o))
    const res = await fetch(`${apiBase}/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: profile.telegram_chat_id,
        text: taskText(nameOf.get(task.supplier_id as string) ?? 'Поставщик', own),
        reply_markup: { inline_keyboard: [[{ text: 'Открыть приёмку', web_app: { url: `${origin}/tg/receiving?task=${task.id}` } }]] },
      }),
    })
    const result = await res.json().catch(() => null) as { ok?: boolean, error_code?: number, description?: string } | null
    if (result?.ok) {
      sent++
      continue
    }
    console.error('[receiving-telegram] sendMessage:', result?.error_code, result?.description)
    if (result?.error_code === 403) {
      blocked = true
      break
    }
  }
  return json(blocked ? { sent, reason: 'blocked' } : sent < tasks.length ? { sent, reason: 'telegram' } : { sent })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS')
    return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST')
    return json({ error: 'Только POST' }, 405)
  const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN')
  if (!botToken)
    return json({ error: 'Бот не настроен' }, 500)
  const body = await req.json().catch(() => null) as Record<string, unknown> | null
  if (!body || typeof body !== 'object')
    return json({ error: 'Пустой запрос' }, 400)

  if (body.action === 'verify') {
    const check = await checkInitData(typeof body.initData === 'string' ? body.initData : '', botToken, Math.floor(Date.now() / 1000))
    return check.ok ? json({ ok: true, userId: check.userId }) : json({ ok: false, reason: check.reason }, 401)
  }
  if (body.action === 'notify')
    return notify(req, body, botToken)
  return json({ error: 'Неизвестное действие' }, 400)
})
