import { keyExpiryInput } from '~/utils/claudeCost'

/** До какого дня действует ключ администратора Anthropic — вписывает владелец; пусто — срок не указан */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const body = await readBody<{ expiresOn?: unknown }>(event)
  const expiry = keyExpiryInput(body?.expiresOn)
  if (!expiry.ok)
    throw createError({ statusCode: 400, message: expiry.error })
  const { data } = await db.rpc('anthropic_admin_key_status')
  if (!(data as unknown[] | null)?.length)
    throw createError({ statusCode: 409, message: 'Сначала сохраните ключ' })
  await setClaudeKeyExpiry(db, expiry.date)
  return { expiresOn: expiry.date }
})
