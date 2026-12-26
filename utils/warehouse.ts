import type { BuyAgentId, BuyFacts, BuyView } from './buyTeam'
import type { DraftEdits, DraftRow, OrderTotals, RestockItem } from './restockOrder'
import { orderText, orderTotals, plural, whatsappUrl } from './restockOrder'

/*
 * «Склад Ухтышки» на «Умном закупе» (24.12.2026). Владелец: «дизайн для
 * умного закупа», на макет — «да, нравится». Здесь — что показать: пилюля,
 * чьё облако, цены на товар. Рисунок — utils/warehouseArt.ts.
 */

/** Цена на наш товар в посте поставщика — последняя */
export interface WarehouseOffer {
  supplierId: string
  supplier: string
  price: number
  /** «опт», «за упаковку» — дословно: цена может быть не за штуку */
  note: string | null
  postedAt: string
  postUrl: string
}

/** Товар, который пора заказать */
export interface WarehouseGood extends RestockItem {
  imageUrl: string | null
  /** Цена на сайте со скидкой */
  price: number
  supplierId: string | null
  sold30: number
  /** У скольких человек в корзине и в избранном */
  carts: number
  wishes: number
  offers: WarehouseOffer[]
}

export interface WarehouseData {
  /** Товаров на сайте */
  active: number
  suppliers: { id: string, name: string, phone: string | null }[]
  goods: WarehouseGood[]
  /** Заказано и ещё не пришло; null — миграции заказов нет */
  coming: { id: string, number: number, supplierId: string, expectedAt: string | null, units: number }[] | null
}

/** Ящиков на стеллаже: остальные товары — в списке под сценой */
export const WAREHOUSE_BAYS = 6

export function stockLeft(stock: number): string {
  return stock > 0 ? `осталось ${stock}` : 'закончился'
}

/** «осталось 2, на 6 дней» — на сколько хватит, если товар продаётся */
export function stockLeftDays(g: Pick<WarehouseGood, 'stock' | 'sold30'>): string {
  if (g.stock <= 0 || g.sold30 <= 0)
    return stockLeft(g.stock)
  const days = Math.max(1, Math.floor(g.stock / g.sold30 * 30))
  return `${stockLeft(g.stock)}, на ${days} ${plural(days, 'день', 'дня', 'дней')}`
}

/** «в корзинах 3, в избранном 5»; никто не хочет — пусто */
export function interestText(g: { carts: number, wishes: number }): string {
  return [g.carts ? `в корзинах ${g.carts}` : '', g.wishes ? `в избранном ${g.wishes}` : ''].filter(Boolean).join(', ')
}

/** Кончается то, что покупатели уже выбрали, — подсказка Главного; таких нет — null */
export function wantedHint(goods: readonly WarehouseGood[]): { think: string, next: string } | null {
  const wanted = goods.filter(g => g.carts + g.wishes > 0).sort((a, b) => (b.carts + b.wishes) - (a.carts + a.wishes))
  const first = wanted[0]
  if (!first)
    return null
  const more = wanted.length - 1
  const name = first.name.length > 40 ? `${first.name.slice(0, 39).trimEnd()}…` : first.name
  return {
    think: first.stock > 0 ? 'Кончается то, что хотят покупатели' : 'Закончилось то, что хотят покупатели',
    next: `«${name}»: ${interestText(first)}${more ? `, и ещё ${more} ${plural(more, 'такой товар', 'таких товара', 'таких товаров')}` : ''}`,
  }
}

export interface PriceLine {
  supplier: string
  price: number
  /** Своя закупочная из карточки товара или цена из поста */
  own: boolean
  note: string | null
  postedAt: string | null
  postUrl: string | null
  best: boolean
  /** На сколько дороже самой низкой */
  over: number
}

/**
 * Цены на товар: закупочная у своего поставщика и цены из постов, дешёвые
 * выше. Свежая цена своего поставщика — отдельной строкой, если изменилась.
 */
export function priceLines(g: Pick<WarehouseGood, 'costPrice' | 'supplierId' | 'offers'>, supplierName: string | null): PriceLine[] {
  const lines = [
    ...(g.costPrice ? [{ supplier: supplierName ?? 'Без поставщика', price: g.costPrice, own: true, note: null, postedAt: null, postUrl: null }] : []),
    ...g.offers.filter(o => o.supplierId !== g.supplierId || o.price !== g.costPrice)
      .map(o => ({ supplier: o.supplier, price: o.price, own: false, note: o.note, postedAt: o.postedAt, postUrl: o.postUrl })),
  ].sort((a, b) => a.price - b.price || Number(b.own) - Number(a.own))
  const low = lines[0]?.price ?? 0
  return lines.map(l => ({ ...l, best: lines.length > 1 && lines.at(-1)!.price > low && l.price === low, over: l.price - low }))
}

export type WarehouseTone = 'blue' | 'amber' | 'green' | 'red'
export interface WarehouseStatus {
  mode: 'work' | 'order' | 'low' | 'calm' | 'broke'
  tone: WarehouseTone
  pill: string
  line: string
  link: { to: string, text: string } | null
}

/** Пилюля над сценой: сбой важнее обхода, обход — того, что ждёт владельца */
export function warehouseStatus(o: { view: BuyView, running: boolean, facts: BuyFacts | null, low: number, ordering: boolean }): WarehouseStatus {
  const plan = o.view.main.plan
  const at = plan.findIndex(p => p.status === 'run')
  if (at >= 0)
    return { mode: 'work', tone: 'blue', pill: `Идёт обход · ${at + 1} из ${plan.length}`, line: `${plan[at]!.title}${plan[at]!.note ? `: ${plan[at]!.note}` : ''}`, link: null }
  if (o.ordering)
    return { mode: 'order', tone: 'amber', pill: 'Ждёт вас', line: 'Заказ собран: осталось отправить поставщикам', link: null }
  if (o.facts?.money.globalOut)
    return { mode: 'broke', tone: 'red', pill: 'Роботы стоят', line: 'Кончился общий бюджет ИИ: новые посты не читаются. Заказывать товар можно', link: { to: '/admin/services', text: 'Открыть «Платные сервисы»' } }
  if (o.running)
    return { mode: 'work', tone: 'blue', pill: 'Идёт обход', line: o.view.main.think, link: null }
  if (o.low)
    return { mode: 'low', tone: 'amber', pill: 'Пора заказать', line: `${o.low} ${plural(o.low, 'товар кончается', 'товара кончаются', 'товаров кончаются')}`, link: null }
  return { mode: 'calm', tone: 'green', pill: 'Всего хватает', line: 'Все товары выше своего порога', link: null }
}

/** Чьё облако открыто: кого будят; иначе Главный */
export function warehouseSpeaker(view: BuyView): BuyAgentId | 'main' {
  return view.main.target ?? 'main'
}

/** Заказ одному поставщику, собранный на складе */
export interface WarehouseOrder {
  supplier: WarehouseData['suppliers'][number]
  rows: DraftRow<WarehouseGood>[]
  totals: OrderTotals
  text: string
  whatsapp: string | null
  /** Добавлено вручную в «К закупке»: сюда не входит — товар не кончается */
  extra: number
}

/** Сколько берём: правка владельца, иначе правило товара. Без поставщика заказать нельзя */
export function warehouseQty(g: Pick<WarehouseGood, 'id' | 'supplierId' | 'restockQty'>, drafts: Record<string, DraftEdits>): number {
  return g.supplierId ? drafts[g.supplierId]?.[g.id] ?? g.restockQty : 0
}

/** Собранное — по поставщикам: каждому свой заказ. Правки те же, что в «К закупке» */
export function warehouseOrders(data: Pick<WarehouseData, 'suppliers' | 'goods'>, drafts: Record<string, DraftEdits>, now: Date): WarehouseOrder[] {
  const low = new Set(data.goods.map(g => g.id))
  return data.suppliers.flatMap((supplier) => {
    const edits = drafts[supplier.id] ?? {}
    const rows = data.goods.filter(g => g.supplierId === supplier.id)
      .map(item => ({ item, quantity: warehouseQty(item, drafts), manual: false }))
      .filter(r => r.quantity > 0)
    if (!rows.length)
      return []
    const text = orderText(rows, now)
    return [{ supplier, rows, totals: orderTotals(rows), text, whatsapp: whatsappUrl(supplier.phone, text), extra: Object.entries(edits).filter(([id, q]) => q > 0 && !low.has(id)).length }]
  })
}
