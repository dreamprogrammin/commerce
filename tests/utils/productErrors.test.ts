import { describe, expect, it } from 'vitest'
import { productSaveErrorText } from '../../utils/productErrors'

/** Отказ базы при сохранении товара — по-русски (2.12.2026), а не текст PostgreSQL */
describe('productSaveErrorText', () => {
  it('занятый артикул — что поменять, со значением из ответа базы', () => {
    expect(productSaveErrorText({
      code: '23505',
      message: 'duplicate key value violates unique constraint "products_sku_key"',
      details: 'Key (sku)=(PO-1014) already exists.',
    })).toBe('Артикул «PO-1014» занят другим товаром — поменяйте его')
  })

  it('занятый слаг — тоже по-русски, без значения: слаг длинный; артикул без значения — без кавычек', () => {
    expect(productSaveErrorText({ code: '23505', message: 'duplicate key value violates unique constraint "products_slug_key"', details: 'Key (slug)=(igrushka-po-1025-krasnyj) already exists.' }))
      .toBe('Слаг занят другим товаром — поменяйте поле «Слаг (URL)»')
    expect(productSaveErrorText({ code: '23505', message: 'duplicate key value violates unique constraint "products_sku_key"' }))
      .toBe('Артикул занят другим товаром — поменяйте его')
  })

  it('влезает в две строки тоста — до 65 знаков с длинным артикулом', () => {
    const long = productSaveErrorText({ code: '23505', message: 'duplicate key value violates unique constraint "products_sku_key"', details: 'Key (sku)=(M12-M/U/P-2409) already exists.' })
    expect(long.length).toBeLessThanOrEqual(65)
  })

  it('база спрятала значение (RLS) — артикул из формы', () => {
    expect(productSaveErrorText({ code: '23505', message: 'duplicate key value violates unique constraint "products_sku_key"', details: null }, { sku: ' PO-1016 ' }))
      .toBe('Артикул «PO-1016» занят другим товаром — поменяйте его')
  })

  it('прочие ошибки — как есть', () => {
    expect(productSaveErrorText({ code: '42501', message: 'permission denied for table products' })).toBe('permission denied for table products')
    expect(productSaveErrorText(null)).toBe('Неизвестная ошибка')
  })
})
