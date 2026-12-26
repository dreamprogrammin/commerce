import type { SupabaseClient } from '@supabase/supabase-js'
import type { WarehouseData, WarehouseOffer } from '~/utils/warehouse'
import { matchStock, stockIndex } from '~/utils/offerStock'
import { needsRestock } from '~/utils/restockOrder'

/**
 * «Склад Ухтышки» на «Умном закупе» (24.12.2026): что кончается, у кого и почём,
 * что едет. Товары и заказы — те же, что у «К закупке» (loadRestock), поэтому
 * списки не разойдутся.
 */
const OFFER_DAYS = 60
/** Артикулов в одном запросе: каждый — условие в адресе */
const SKUS_PER_QUERY = 20

interface OfferRow {
  read_items: unknown
  posted_at: string
  post_url: string
  supplier_channels: { supplier_id: string, suppliers: { name: string } | null } | null
}

/**
 * Цены на эти товары в постах поставщиков: последняя у каждого. Ищет база по
 * точному артикулу — всех постов по сети не гоняем; на бою 24.12 точный
 * артикул нашёл те же 35 товаров, что и сверка без учёта знаков.
 */
async function offersBySku(db: SupabaseClient, products: { id: string, name: string, sku: string | null }[], now: Date): Promise<Map<string, WarehouseOffer[]>> {
  const found = new Map<string, WarehouseOffer[]>()
  const wanted = products.filter(p => p.sku?.trim())
  const chunks = Array.from({ length: Math.ceil(wanted.length / SKUS_PER_QUERY) }, (_, i) => wanted.slice(i * SKUS_PER_QUERY, (i + 1) * SKUS_PER_QUERY))
  const since = new Date(now.getTime() - OFFER_DAYS * 86_400_000).toISOString()
  const [read, ...answers] = await Promise.all([
    offerItemsReader(),
    ...chunks.map(chunk => db.from('supplier_offers')
      .select('read_items, posted_at, post_url, supplier_channels(supplier_id, suppliers(name))')
      .gte('posted_at', since)
      .or(chunk.map(p => `read_items.cs.${JSON.stringify(JSON.stringify([{ article: p.sku!.trim() }]))}`).join(','))
      .order('posted_at', { ascending: false })
      .limit(200)),
  ])
  const index = stockIndex(wanted.map(p => ({ id: p.id, name: p.name, sku: p.sku!, stock: 0, supplierId: null, restock: 0 })))
  for (const { data, error } of answers) {
    // Цены — подсказка: без них склад работает
    if (error) {
      console.warn('[warehouse] цены из постов не прочитаны', error.code, error.message)
      continue
    }
    for (const row of (data ?? []) as unknown as OfferRow[]) {
      const channel = row.supplier_channels
      if (!channel)
        continue
      for (const item of read(row.read_items) ?? []) {
        if (item.price == null)
          continue
        for (const m of matchStock(item.article, index)) {
          if (m.kind !== 'same')
            continue
          const list = found.get(m.product.id) ?? []
          // Посты идут от свежих: у поставщика берём первую цену
          if (!list.some(o => o.supplierId === channel.supplier_id))
            list.push({ supplierId: channel.supplier_id, supplier: channel.suppliers?.name ?? 'Поставщик', price: item.price, note: item.priceNote, postedAt: row.posted_at, postUrl: row.post_url })
          found.set(m.product.id, list)
        }
      }
    }
  }
  return found
}

export async function loadWarehouse(db: SupabaseClient, now = new Date()): Promise<WarehouseData> {
  const { suppliers, products, orders } = await loadRestock(db, now)
  const low = products.filter(needsRestock).sort((a, b) => a.stock - b.stock || a.name.localeCompare(b.name, 'ru'))
  const offers = await offersBySku(db, low, now)
  return {
    active: products.length,
    suppliers: suppliers.map(s => ({ id: s.id, name: s.name, phone: s.phone })),
    goods: low.map(p => ({
      id: p.id,
      name: p.name,
      sku: p.sku,
      imageUrl: p.imageUrl,
      price: p.price,
      costPrice: p.costPrice,
      stock: p.stock,
      minStock: p.minStock,
      restockQty: p.restockQty,
      supplierId: p.supplierId,
      sold30: p.sold30,
      pending: p.pending,
      forming: p.forming,
      carts: p.cartCustomers,
      wishes: p.wishlist,
      offers: offers.get(p.id) ?? [],
    })),
    coming: orders && orders
      .filter(o => o.status === 'ordered' || o.status === 'in_transit')
      .map(o => ({ id: o.id, number: o.number, supplierId: o.supplierId, expectedAt: o.expectedAt ?? null, units: o.lines.reduce((n, l) => n + Math.max(l.quantity - l.received, 0), 0) }))
      .sort((a, b) => (a.expectedAt ?? '9999').localeCompare(b.expectedAt ?? '9999') || a.number - b.number),
  }
}
