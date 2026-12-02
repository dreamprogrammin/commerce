import type { StockContext, StockProduct } from '../../utils/offerStock'
import { describe, expect, it } from 'vitest'
import { articleParts, matchStock, REORDER_DEFAULT, stockIndex, stockMatchesFor, stockSentence, stockText } from '../../utils/offerStock'

/**
 * «Есть у нас» (2.12.2026): товар поставщика уже есть у нас — сверка по
 * артикулу. Пары — с боя 2.12: настоящие совпадения и два ложных, которые
 * давал поиск артикула в названии («6035» в «60355», «9201» в «92017-B»).
 */
function product(sku: string, patch: Partial<StockProduct> = {}): StockProduct {
  return { id: `id-${sku}`, name: `Товар ${sku}`, sku, stock: 5, supplierId: null, restock: 0, ...patch }
}
function kinds(article: string, products: StockProduct[]) {
  return matchStock(article, stockIndex(products)).map(m => `${m.kind}:${m.product.sku}`)
}

describe('articleParts — артикул по частям', () => {
  it('цифры и буквы отдельно, строчными, знаки не в счёт', () => {
    expect(articleParts('HW-31/B')).toEqual(['hw', '31', 'b'])
    expect(articleParts('2409-13IC')).toEqual(['2409', '13', 'ic'])
    expect(articleParts('  M12-M/U ')).toEqual(['m', '12', 'm', 'u'])
  })

  it('русские буквы, похожие на латинские, — латинские: ИИ читает «НW31» вместо «HW31»', () => {
    expect(articleParts('НW31')).toEqual(articleParts('HW31'))
    expect(articleParts('ВК-12')).toEqual(['bk', '12'])
    expect(articleParts('ДЛ-7')).toEqual(['дл', '7'])
  })

  it('пусто — без частей', () => {
    expect(articleParts(null)).toEqual([])
    expect(articleParts('')).toEqual([])
    expect(articleParts('—')).toEqual([])
  })
})

describe('matchStock — тот же и похожий артикул', () => {
  it('тот же — без учёта регистра, знаков и похожих букв', () => {
    expect(kinds('HW-31', [product('HW31')])).toEqual(['same:HW31'])
    expect(kinds('hw31', [product('HW 31')])).toEqual(['same:HW 31'])
    expect(kinds('НW31', [product('HW31')])).toEqual(['same:HW31'])
    expect(kinds('078-1', [product('078-1')])).toEqual(['same:078-1'])
  })

  it('похожий — у одного из артикулов хвост варианта: пары с боя', () => {
    expect(kinds('HW31', [product('HW31/B')])).toEqual(['similar:HW31/B'])
    expect(kinds('2409-13', [product('2409-13IC')])).toEqual(['similar:2409-13IC'])
    expect(kinds('M12-M/U', [product('M12-M/U/P')])).toEqual(['similar:M12-M/U/P'])
    expect(kinds('JM9198', [product('JM9198/B')])).toEqual(['similar:JM9198/B'])
    // И наоборот: хвост — у поставщика
    expect(kinds('HW31/B', [product('HW31')])).toEqual(['similar:HW31'])
  })

  it('число, продолженное цифрой, — другой товар: ложные совпадения боя', () => {
    expect(kinds('6035', [product('60355')])).toEqual([])
    expect(kinds('9201', [product('92017-B')])).toEqual([])
    expect(kinds('BL-35', [product('BL-358')])).toEqual([])
  })

  it('короткий артикул: тот же — от трёх знаков, похожий — от четырёх', () => {
    expect(kinds('806', [product('806')])).toEqual(['same:806'])
    expect(kinds('A1', [product('A1')])).toEqual([])
    expect(kinds('B-2', [product('B-2/R')])).toEqual([])
    expect(kinds('806', [product('806/B')])).toEqual([])
  })

  it('сначала тот же, потом похожие — у кого больше на складе; не больше трёх', () => {
    const list = [
      product('PO-1018/R', { stock: 1 }),
      product('PO-1018/B', { stock: 9 }),
      product('PO-1018', { stock: 0 }),
      product('PO-1018/G', { stock: 4 }),
      product('PO-1019', { stock: 50 }),
    ]
    expect(kinds('PO-1018', list)).toEqual(['same:PO-1018', 'similar:PO-1018/B', 'similar:PO-1018/G'])
  })

  it('без артикула — ничего', () => {
    expect(kinds('', [product('HW31')])).toEqual([])
    expect(matchStock(null, stockIndex([product('HW31')]))).toEqual([])
  })
})

describe('stockMatchesFor — что видит карточка', () => {
  const ctx = (products: StockProduct[]): StockContext => ({
    index: stockIndex(products),
    supplierNames: new Map([['post', 'Поставщик поста'], ['other', 'Другой поставщик']]),
    ordered: new Map([['id-PO-1', { number: 12, quantity: 3 }]]),
  })

  it('поставщик нашего товара против поставщика поста: тот же, не указан, другой — с именем', () => {
    const c = ctx([
      product('PO-1', { supplierId: 'post' }),
      product('PO-2', { supplierId: null }),
      product('PO-3', { supplierId: 'other' }),
    ])
    expect(stockMatchesFor('PO-1', c, 'post')[0]).toMatchObject({ supplier: 'same', supplierName: null })
    expect(stockMatchesFor('PO-2', c, 'post')[0]).toMatchObject({ supplier: 'none', supplierName: null })
    expect(stockMatchesFor('PO-3', c, 'post')[0]).toMatchObject({ supplier: 'other', supplierName: 'Другой поставщик' })
  })

  it('дозаказ — «Дозаказать (шт)» товара, не задано — по умолчанию; строка формирующегося заказа', () => {
    const c = ctx([product('PO-1', { restock: 4 }), product('PO-2')])
    expect(stockMatchesFor('PO-1', c, 'post')[0]).toMatchObject({ reorder: 4, ordered: { number: 12, quantity: 3 } })
    expect(stockMatchesFor('PO-2', c, 'post')[0]).toMatchObject({ reorder: REORDER_DEFAULT, ordered: null })
  })
})

describe('stockText', () => {
  it('остаток словами', () => {
    expect(stockText(7)).toBe('на складе 7 шт.')
    expect(stockText(0)).toBe('на складе нет')
    expect(stockText(-2)).toBe('на складе нет')
  })

  it('в конце предложения — одна точка: «шт.», а не «шт..»', () => {
    expect(stockSentence(3)).toBe('на складе 3 шт.')
    expect(stockSentence(0)).toBe('на складе нет.')
  })
})
