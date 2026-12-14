import type { FormProductInput } from '~~/server/utils/contentWriter'
import { aiRequestUsd } from '~/utils/aiCost'
import { BUY_GROUP_TASK } from '~/utils/buyTeam'

/**
 * «Подтвердить варианты» в форме товара (14.12.2026): Описатель сразу пишет
 * один текст на всю группу вариантов, учитывая цвета. Ничего не сохраняет —
 * текст ложится в поля формы; «Создать»/«Сохранить» — одобрение владельца.
 * Платит бюджет закупа; расход — в журнале робота задачей buy_group.
 *
 * Тело: colors — подтверждённые цвета; дальше либо offer {id, item} — товар
 * из поста поставщика (данные и фото поста), либо product и photo — то, что
 * вписано в форму, и главное фото товара.
 */
const MAX_COLORS = 20
const MAX_PHOTO_CHARS = 3_000_000
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i

const str = (v: unknown, max: number): string | null => typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null

export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const body = await readBody<Record<string, unknown>>(event)
  const colors = Array.isArray(body?.colors)
    ? [...new Set(body.colors.map(c => str(c, 60)).filter((c): c is string => !!c))]
    : []
  if (colors.length < 2 || colors.length > MAX_COLORS)
    throw createError({ statusCode: 400, message: `Нужно от 2 до ${MAX_COLORS} вариантов с цветом` })

  const offer = body?.offer as { id?: unknown, item?: unknown } | undefined
  const offerId = typeof offer?.id === 'string' && uuid.test(offer.id) ? offer.id : null
  const item = typeof offer?.item === 'number' && Number.isInteger(offer.item) && offer.item >= 0 ? offer.item : null
  const p = body?.product as Record<string, unknown> | undefined
  const product: FormProductInput | null = p && str(p.name, 300)
    ? { name: str(p.name, 300)!, brand: str(p.brand, 120), article: str(p.article, 80), age: str(p.age, 80), notes: str(p.notes, 6000) }
    : null
  if (!(offerId && item !== null) && !product)
    throw createError({ statusCode: 400, message: 'Впишите название товара — Описателю не по чему писать' })

  const ph = body?.photo as { type?: unknown, data?: unknown } | undefined
  const photo = typeof ph?.type === 'string' && isPhotoType(ph.type) && typeof ph.data === 'string' && ph.data.length <= MAX_PHOTO_CHARS && /^[\w+/]+=*$/.test(ph.data.slice(0, 200))
    ? { mediaType: ph.type, data: ph.data }
    : null

  if (!await buyMoneyLeft(db))
    throw createError({ statusCode: 409, message: 'Бюджет закупа на этот месяц закончился — впишите текст сами или поднимите бюджет' })

  const summary = `Текст на ${colors.length} вариантов: ${colors.join(', ')}`
  try {
    const w = offerId && item !== null
      ? await writeOfferProduct(db, offerId, item, colors)
      : await writeFormProduct(db, product!, colors, photo)
    const u = w.usage ?? { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 }
    await logEntry(db, {
      task: BUY_GROUP_TASK,
      status: 'done',
      summary: `«${w.name}» — ${summary.charAt(0).toLowerCase()}${summary.slice(1)}`,
      details: { offer_id: offerId, item, colors, name: w.name },
      model: w.model,
      input: u.input + u.cacheWrite + u.cacheRead,
      output: u.output,
      cost: aiRequestUsd(w.model, u) ?? 0,
      adminId: event.context.adminId ?? null,
    })
    return w
  }
  catch (e) {
    const message = (e as { message?: string }).message ?? String(e)
    await logEntry(db, { task: BUY_GROUP_TASK, status: 'failed', summary: `${summary}: ${message}`, details: { offer_id: offerId, item, colors }, adminId: event.context.adminId ?? null })
    throw e
  }
})
