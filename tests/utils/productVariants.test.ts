import { describe, expect, it } from 'vitest'
import { addToGroupPlan, emptyVariantDraft, groupSharedFields, newGroupPlan, ungroupIds, variantBaseName, variantDraftsFrom } from '@/utils/productVariants'

const draft = (color: string, quantity: number | '' = 3) => ({ ...emptyVariantDraft(quantity), color })

describe('variantBaseName', () => {
  it('снимает цвет с конца названия', () => {
    expect(variantBaseName('Ручка 3D, красный', 'Красный')).toBe('Ручка 3D')
  })
  it('ё и е — одна буква', () => {
    expect(variantBaseName('Ручка 3D, жёлтый', 'Желтый')).toBe('Ручка 3D')
  })
  it('цвета в конце нет — название как есть', () => {
    expect(variantBaseName('Ручка 3D', 'Красный')).toBe('Ручка 3D')
    expect(variantBaseName('Красный трактор', 'Красный')).toBe('Красный трактор')
    expect(variantBaseName('Ручка 3D', null)).toBe('Ручка 3D')
  })
})

describe('newGroupPlan', () => {
  it('сам товар — первый вариант, за ним новые плитки', () => {
    const { products, problems } = newGroupPlan({ name: 'Ручка 3D', sku: 'P3D' }, { color: 'красный', quantity: 5 }, [draft('синий'), draft('зелёный', 2)])
    expect(problems).toEqual([])
    expect(products.map(p => p.name)).toEqual(['Ручка 3D, красный', 'Ручка 3D, синий', 'Ручка 3D, зелёный'])
    expect(products.map(p => p.quantity)).toEqual([5, 3, 2])
    expect(new Set(products.map(p => p.slug)).size).toBe(3)
    expect(products.every(p => p.sku?.startsWith('P3D'))).toBe(true)
    expect(products[2]!.colorName).toBe('Зелёный')
  })
  it('без цвета у товара или плитки — не заводится', () => {
    expect(newGroupPlan({ name: 'Ручка', sku: null }, { color: '', quantity: 1 }, [draft('синий')]).problems.join(' ')).toMatch(/цвет этого товара/)
    expect(newGroupPlan({ name: 'Ручка', sku: null }, { color: 'красный', quantity: 1 }, [draft('')]).problems.join(' ')).toMatch(/не вписан цвет/)
  })
  it('повтор цвета и нет количества', () => {
    const { problems } = newGroupPlan({ name: 'Ручка', sku: null }, { color: 'Красный', quantity: 1 }, [draft('красный'), draft('синий', '')])
    expect(problems.join(' ')).toMatch(/дважды/)
    expect(problems.join(' ')).toMatch(/Сколько заказать «синий»/)
  })
})

describe('addToGroupPlan', () => {
  it('новые варианты — от общего названия группы', () => {
    const { products, problems } = addToGroupPlan({ name: 'Ручка 3D, красный', sku: 'P3D-KRASNYJ', colorName: 'Красный' }, [{ colorName: 'Синий' }], [draft('зелёный')])
    expect(problems).toEqual([])
    expect(products.map(p => p.name)).toEqual(['Ручка 3D, зелёный'])
  })
  it('цвет, который уже есть в группе, — ошибка', () => {
    const { problems } = addToGroupPlan({ name: 'Ручка 3D, красный', sku: null, colorName: 'Красный' }, [{ colorName: 'Синий' }], [draft('синий'), draft('красный')])
    expect(problems).toContain('Вариант «синий» уже есть в группе')
    expect(problems).toContain('Вариант «красный» уже есть в группе')
  })
  it('одна новая плитка — не «меньше двух»', () => {
    expect(addToGroupPlan({ name: 'Ручка', sku: null, colorName: null }, [], [draft('синий')]).problems).toEqual([])
  })
})

describe('groupSharedFields', () => {
  it('переносит общее и не трогает своё', () => {
    const shared = groupSharedFields({ name: 'X, красный', slug: 'x', sku: 'S', stock_quantity: 4, price: 5990, description: '<p>a</p>', category_id: 'c', is_active: false, seo_title: 't' })
    expect(shared).toEqual({ price: 5990, description: '<p>a</p>', category_id: 'c', seo_title: 't' })
  })
})

describe('ungroupIds', () => {
  it('в группе остался один — снимается и у него', () => {
    expect(ungroupIds(['a', 'b'], 'b')).toEqual(['b', 'a'])
    expect(ungroupIds(['a', 'b', 'c'], 'b')).toEqual(['b'])
  })
})

describe('variantDraftsFrom', () => {
  it('плитки из прочитанного ИИ', () => {
    const d = variantDraftsFrom(['синий', 'зелёный'], 5)
    expect(d.map(x => [x.color, x.quantity, x.images.length])).toEqual([['синий', 5, 0], ['зелёный', 5, 0]])
    expect(d[0]!.key).not.toBe(d[1]!.key)
  })
})
