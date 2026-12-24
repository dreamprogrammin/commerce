import { describe, expect, it } from 'vitest'
import {
  emptyVariantRow,
  variantAttributeValues,
  variantProductName,
  variantProducts,
  variantRows,
  variantSku,
  variantTotal,
} from '../../utils/offerVariants'
import { slugify } from '../../utils/slugify'

/*
 * «На сайт» для поста с вариантами (1.12.2026): по товару на вариант в одной
 * группе вариаций — общие тексты, вариант в названии, своё количество в заказ.
 */

describe('название и артикул варианта', () => {
  it('вариант — в конце названия через запятую; хвостовые знаки общего названия не двоятся', () => {
    expect(variantProductName('Мусоровоз City Series', 'красный')).toBe('Мусоровоз City Series, красный')
    expect(variantProductName('Мусоровоз City Series, ', ' синий ')).toBe('Мусоровоз City Series, синий')
    expect(variantProductName('Фигурка —', 'тигр')).toBe('Фигурка, тигр')
    expect(variantProductName('  ', 'лев')).toBe('лев')
  })

  it('артикул уникален: к общему — вариант через дефис; артикула нет — нет и у варианта', () => {
    expect(variantSku('RJ2819', 'красный')).toBe('RJ2819-красный')
    expect(variantSku(' RJ2819 ', 'светло синий')).toBe('RJ2819-светло-синий')
    expect(variantSku(null, 'красный')).toBeNull()
    expect(variantSku('  ', 'красный')).toBeNull()
  })
})

describe('что заводить', () => {
  const base = { name: 'Мусоровоз City Series', sku: 'RJ2819' }

  it('по товару на вариант: название, адрес, артикул, цвет и количество', () => {
    const { products, problems } = variantProducts(base, variantRows(['красный', 'синий', 'тигр'], 5))
    expect(problems).toEqual([])
    expect(products).toEqual([
      { variant: 'красный', name: 'Мусоровоз City Series, красный', slug: slugify('Мусоровоз City Series, красный'), sku: 'RJ2819-красный', colorName: 'Красный', color: 'Красный', quantity: 5 },
      { variant: 'синий', name: 'Мусоровоз City Series, синий', slug: slugify('Мусоровоз City Series, синий'), sku: 'RJ2819-синий', colorName: 'Синий', color: 'Синий', quantity: 5 },
      // Вид серии — не цвет: «Цвета» у него не будет
      { variant: 'тигр', name: 'Мусоровоз City Series, тигр', slug: slugify('Мусоровоз City Series, тигр'), sku: 'RJ2819-тигр', colorName: 'Тигр', color: null, quantity: 5 },
    ])
    expect(new Set(products.map(p => p.slug)).size).toBe(3)
    expect(products[0]!.slug).toMatch(/^musorovoz-city-series-krasn/)
  })

  it('стёртая строка не в счёт; своё количество у каждой', () => {
    const rows = variantRows(['красный', 'синий'], 2)
    rows[1]!.quantity = 3
    const { products, problems } = variantProducts(base, [...rows, emptyVariantRow()])
    expect(problems).toEqual([])
    expect(products.map(p => [p.variant, p.quantity])).toEqual([['красный', 2], ['синий', 3]])
    expect(variantTotal([...rows, emptyVariantRow()])).toBe(5)
  })

  it('повтор варианта, нет количества и меньше двух вариантов — ошибки, а не товары', () => {
    expect(variantProducts(base, variantRows(['красный', 'Красный '], 1)).problems).toEqual(['Вариант «Красный» указан дважды'])
    const noQty = variantRows(['красный', 'синий'], '')
    noQty[0]!.quantity = 2
    expect(variantProducts(base, noQty).problems).toEqual(['Сколько заказать «синий»? Впишите от 1 до 9999 шт.'])
    expect(variantProducts(base, variantRows(['красный', 'синий'], 0)).problems).toHaveLength(2)
    expect(variantProducts(base, variantRows(['красный', 'синий'], 2.5)).problems).toHaveLength(2)
    expect(variantProducts(base, variantRows(['красный'], 1)).problems).toEqual([
      'Вариантов меньше двух — снимите «Завести вариантами», и заведётся один товар',
    ])
    expect(variantTotal(variantRows(['красный', 'синий'], ''))).toBe(0)
  })

  it('без артикула у поста — варианты без артикула', () => {
    expect(variantProducts({ name: 'Кукла', sku: null }, variantRows(['розовая', 'голубая'], 1)).products.map(p => [p.sku, p.color]))
      .toEqual([[null, 'Розовый'], [null, 'Голубой']])
  })
})

describe('«Цвет» варианта', () => {
  const colorAttribute = { id: 1, attribute_options: [{ id: 11, value: 'Красный' }, { id: 12, value: 'Синий' }] }
  const formValues = [{ attribute_id: 1, option_id: 12 }, { attribute_id: 7, option_id: 70 }]

  it('свой цвет вместо угаданного по общему названию', () => {
    expect(variantAttributeValues(formValues, colorAttribute, 'Красный')).toEqual([{ attribute_id: 7, option_id: 70 }, { attribute_id: 1, option_id: 11 }])
  })

  it('не цвет или такого цвета нет на сайте — «Цвета» нет совсем', () => {
    expect(variantAttributeValues(formValues, colorAttribute, null)).toEqual([{ attribute_id: 7, option_id: 70 }])
    expect(variantAttributeValues(formValues, colorAttribute, 'Бирюзовый')).toEqual([{ attribute_id: 7, option_id: 70 }])
  })

  it('«Цвета» на сайте нет — характеристики как в форме', () => {
    expect(variantAttributeValues(formValues, null, 'Красный')).toEqual(formValues)
  })

  // Цвет варианта всегда с «ё» («Жёлтый» — по названию), а в списке сайта он бывает
  // и через «е»: в локальной базе из миграции «Желтый», и вариант оставался без «Цвета» (12.12.2026)
  it('«ё» и «е» — один цвет', () => {
    const plainE = { id: 1, attribute_options: [{ id: 13, value: 'Желтый' }] }
    expect(variantAttributeValues(formValues, plainE, 'Жёлтый')).toEqual([{ attribute_id: 7, option_id: 70 }, { attribute_id: 1, option_id: 13 }])
    const withYo = { id: 1, attribute_options: [{ id: 14, value: 'Зелёный' }] }
    expect(variantAttributeValues(formValues, withYo, 'зеленый')).toEqual([{ attribute_id: 7, option_id: 70 }, { attribute_id: 1, option_id: 14 }])
  })
})
