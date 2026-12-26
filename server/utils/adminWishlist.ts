import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Избранное покупателей для админки и роботов (24.12.2026). Владелец: «агенты
 * должны знать, какие товары добавляются в корзину и в избранное, и я должен
 * видеть, какие товары добавили в избранное».
 *
 * Вошедшие — из `wishlist`, гости — из `guest_wishlist`: без имени, по
 * случайному номеру браузера. Администраторы не считаются: их сердечки — проба
 * сайта, а не спрос. Только с клиентом сервиса после `requireAdmin`.
 */
export interface WishRow {
  productId: string
  /** null — гость */
  userId: string | null
  addedAt: string
}

/** Таблицы гостей нет — миграция `20261224130000_guest_wishlist` не применена */
const NO_TABLE = new Set(['PGRST205', '42P01'])

export async function loadWishlist(db: SupabaseClient, period?: { from: string, to: string }): Promise<{ rows: WishRow[], guests: boolean }> {
  const within = (q: any) => period ? q.gte('created_at', period.from).lt('created_at', period.to) : q
  let guests = true
  const [admins, users, guestRows] = await Promise.all([
    fetchAll<{ id: string }>((from, to) => db.from('profiles').select('id').eq('role', 'admin').order('id').range(from, to)),
    fetchAll<{ user_id: string, product_id: string, created_at: string }>((from, to) =>
      within(db.from('wishlist').select('user_id, product_id, created_at')).order('product_id').order('user_id').range(from, to)),
    fetchAll<{ product_id: string, created_at: string }>(async (from, to) => {
      const { data, error } = await within(db.from('guest_wishlist').select('product_id, created_at')).order('product_id').order('guest_id').range(from, to)
      if (!NO_TABLE.has(error?.code))
        return { data, error }
      guests = false
      return { data: [], error: null }
    }),
  ])
  const staff = new Set(admins.map(a => a.id))
  return {
    guests,
    rows: [
      ...users.filter(r => !staff.has(r.user_id)).map(r => ({ productId: r.product_id, userId: r.user_id, addedAt: r.created_at })),
      ...guestRows.map(r => ({ productId: r.product_id, userId: null, addedAt: r.created_at })),
    ],
  }
}

/** У скольких человек товар в избранном: один человек — одна строка */
export function wishCounts(rows: readonly Pick<WishRow, 'productId'>[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const r of rows)
    counts.set(r.productId, (counts.get(r.productId) ?? 0) + 1)
  return counts
}

/** Интерес к одному товару: у скольких человек в корзине и в избранном */
export async function productInterest(db: SupabaseClient, productId: string): Promise<{ carts: number, wishes: number }> {
  const [carts, wishlist] = await Promise.all([loadCarts(db, { guests: true }), loadWishlist(db)])
  return {
    carts: carts.filter(c => c.items.some(i => i.productId === productId)).length,
    wishes: wishCounts(wishlist.rows).get(productId) ?? 0,
  }
}
