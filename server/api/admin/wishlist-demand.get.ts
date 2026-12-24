import type { WishRow } from '~~/server/utils/adminWishlist'

/**
 * «Избранное» на странице «Корзины» (24.12.2026): какие товары добавили, кто и
 * когда. Вошедшие — с именем, гости — «Гость». Администраторы не считаются.
 */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const { rows, guests } = await loadWishlist(db)

  const byProduct = new Map<string, WishRow[]>()
  for (const r of rows)
    byProduct.set(r.productId, [...byProduct.get(r.productId) ?? [], r])
  const productIds = [...byProduct.keys()]
  const userIds = [...new Set(rows.flatMap(r => r.userId ? [r.userId] : []))]

  // Номера уходят в адрес запроса — по сотне, иначе он не поместится
  const inChunks = async <T>(ids: string[], read: (part: string[]) => PromiseLike<{ data: T[] | null, error: { message: string } | null }>): Promise<T[]> => {
    const parts = await Promise.all(Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) => read(ids.slice(i * 100, (i + 1) * 100))))
    const failed = parts.find(p => p.error)
    if (failed)
      throw createError({ statusCode: 500, message: failed.error!.message })
    return parts.flatMap(p => p.data ?? [])
  }
  const [products, profiles] = await Promise.all([
    inChunks<{ id: string, name: string, slug: string | null, price: number, final_price: number | null, stock_quantity: number | null, is_active: boolean, product_images: { image_url: string }[] }>(productIds, ids => db.from('products')
      .select('id, name, slug, price, final_price, stock_quantity, is_active, product_images(image_url)')
      .in('id', ids)
      .order('display_order', { referencedTable: 'product_images' })
      .limit(1, { referencedTable: 'product_images' })),
    inChunks<{ id: string, first_name: string | null, last_name: string | null }>(userIds, ids => db.from('profiles').select('id, first_name, last_name').in('id', ids)),
  ])
  const nameById = new Map(profiles.map(p => [p.id, [p.first_name, p.last_name].filter(Boolean).join(' ') || null]))

  return {
    /** false — гости не считаются: миграция ещё не применена */
    guests,
    products: products.map((p) => {
      const people = byProduct.get(p.id)!.sort((a, b) => b.addedAt.localeCompare(a.addedAt))
      return {
        id: p.id,
        name: p.name.trim(),
        // Снятый с продажи на сайте не откроется
        slug: p.is_active ? p.slug : null,
        imageUrl: p.product_images[0]?.image_url ?? null,
        price: Number(p.final_price || p.price || 0),
        stock: p.stock_quantity ?? 0,
        lastAt: people[0]!.addedAt,
        guests: people.filter(r => !r.userId).length,
        customers: people.flatMap(r => r.userId ? [{ id: r.userId, name: nameById.get(r.userId) ?? null }] : []),
      }
    }).sort((a, b) => (b.guests + b.customers.length) - (a.guests + a.customers.length) || b.lastAt.localeCompare(a.lastAt)),
  }
})
