import type { VaultPage } from '~/utils/secretVault'

/** Шифры записей и соль мастер-пароля — только открытому разделу; расшифровка — в браузере */
export default defineEventHandler(async (event): Promise<VaultPage> => {
  const { db, openUntil } = await requireVault(event)
  const [meta, items] = await Promise.all([
    db.from('vault_meta').select('salt, iterations, verifier_iv, verifier').maybeSingle(),
    db.from('vault_items').select('id, iv, ciphertext, updated_at').order('created_at'),
  ])
  if (meta.error || items.error)
    throw createError({ statusCode: 500, message: (meta.error ?? items.error)!.message })
  return {
    meta: meta.data ? { salt: meta.data.salt, iterations: meta.data.iterations, verifierIv: meta.data.verifier_iv, verifier: meta.data.verifier } : null,
    items: (items.data ?? []).map(r => ({ id: r.id, iv: r.iv, ciphertext: r.ciphertext, updatedAt: r.updated_at })),
    openUntil,
  }
})
