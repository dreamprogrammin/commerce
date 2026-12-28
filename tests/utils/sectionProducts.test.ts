import { describe, expect, it } from 'vitest'
import { sectionProductLinks } from '../../utils/sectionProducts'

/** Строка товара из общей выборки раздела: лишние поля в список не уходят. */
function row(n: number, price: number, finalPrice: number | null = null) {
  return { name: ` Машинка ${n} `, slug: `mashinka-${n}`, price, final_price: finalPrice, stock_quantity: 3, brand_id: 'b' }
}

/*
 * Сетка раздела показывает 12 товаров, остальные — по кнопке «Показать ещё»,
 * а Google кнопки не нажимает. На бою 26 декабря 2026 робот видел у
 * «Мальчикам» 12 товаров из 53.
 */
describe('sectionProductLinks', () => {
  it('больше, чем помещается в сетку, — список на ВСЕ товары раздела', () => {
    const links = sectionProductLinks(Array.from({ length: 13 }, (_, i) => row(i, 1000 + i)), 12)

    expect(links).toHaveLength(13)
    expect(links[0]).toEqual({ name: 'Машинка 0', slug: 'mashinka-0', price: 1000 })
  })

  it('все товары и так в сетке — списка нет', () => {
    expect(sectionProductLinks(Array.from({ length: 12 }, (_, i) => row(i, 1000)), 12)).toEqual([])
    expect(sectionProductLinks([], 12)).toEqual([])
  })

  it('данных нет — списка нет, страница не падает', () => {
    expect(sectionProductLinks(null, 12)).toEqual([])
    expect(sectionProductLinks(undefined, 12)).toEqual([])
  })

  it('цена — та, что платит покупатель: со скидкой', () => {
    const links = sectionProductLinks([row(1, 4400, 3990), row(2, 2490)], 1)

    expect(links.map(l => l.price)).toEqual([3990, 2490])
  })

  it('порядок — как пришёл из базы: сервер и браузер обязаны рисовать одно и то же', () => {
    const links = sectionProductLinks([row(3, 1), row(1, 1), row(2, 1)], 1)

    expect(links.map(l => l.slug)).toEqual(['mashinka-3', 'mashinka-1', 'mashinka-2'])
  })
})
