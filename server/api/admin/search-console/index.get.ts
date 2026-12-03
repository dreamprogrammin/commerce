import type { ScNames, SearchConsolePanel } from '~/utils/searchConsole'
import { scDays, scPageLines, scProductLines } from '~/utils/searchConsole'

/**
 * «Сайт в Google» на «Умном закупе» (2 декабря 2026): что из наших товаров
 * видят в Google и какие страницы у порога первой страницы выдачи. Цифры —
 * Search Console (держатся 6 часов), остатки и названия — из базы при каждом
 * открытии. Отказ Google карточку не роняет: приходит состояние с причиной.
 */
export default defineEventHandler(async (event): Promise<SearchConsolePanel> => {
  const db = await requireAdmin(event)
  const days = scDays(getQuery(event).days)
  const key = await searchConsoleKey(db)
  if (key === 'not-installed')
    return { state: 'not-installed' }
  if (!key)
    return { state: 'no-key' }

  let data: Awaited<ReturnType<typeof searchConsoleData>>
  try {
    data = await searchConsoleData(key, days)
  }
  catch (e: any) {
    if (e instanceof ScAccessError)
      return { state: 'no-access', email: key.email, message: e.message }
    return { state: 'error', email: key.email, message: e?.message ?? 'Search Console не ответил' }
  }
  if (!data)
    return { state: 'error', email: key.email, message: 'У Google пока нет данных по сайту за последние недели' }

  const [restock, categories, brands] = await Promise.all([
    loadRestock(db),
    db.from('categories').select('name, slug'),
    db.from('brands').select('id, name, slug'),
  ])
  if (categories.error || brands.error)
    throw createError({ statusCode: 500, message: (categories.error ?? brands.error)!.message })
  const names: ScNames = {
    categories: new Map(categories.data.map(c => [c.slug, c.name.trim()])),
    brands: new Map(brands.data.map(b => [b.slug, { id: b.id, name: b.name.trim() }])),
    products: new Map(restock.products.flatMap(p => p.slug ? [[p.slug, { id: p.id, name: p.name }] as const] : [])),
  }
  return {
    state: 'ok',
    email: key.email,
    site: data.site,
    days,
    period: data.period,
    totals: data.totals,
    prev: data.prev,
    products: scProductLines(data.pages, restock.products),
    pages: scPageLines(data.pages, names),
  }
})
