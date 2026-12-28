import { describe, expect, it } from 'vitest'
import { PRODUCT_TILE_SELECT, PRODUCT_TILE_SELECT_BELOW_FOLD, TILE_BLUR_LIMIT, toProductTiles } from '@/utils/productTiles'

function row(id: string) {
  return {
    id,
    product_images: [
      { id: `${id}-1`, image_url: 'a.webp', display_order: 0 },
      { id: `${id}-2`, image_url: 'b.webp', display_order: 1 },
    ],
    cover: [{ blur_placeholder: `data:${id}` }],
  }
}

describe('toProductTiles', () => {
  const tiles = toProductTiles(Array.from({ length: 6 }, (_, i) => row(`p${i}`)))

  it('превью — только у первого кадра первых карточек', () => {
    expect(tiles.map(t => t.product_images.map(i => i.blur_placeholder))).toEqual([
      ...Array.from({ length: TILE_BLUR_LIMIT }, (_, i) => [`data:p${i}`, null]),
      [null, null],
      [null, null],
    ])
  })

  it('служебное поле cover в плитку не попадает', () => {
    expect(tiles.every(t => !('cover' in t))).toBe(true)
  })

  /*
   * 27 декабря 2026: рядом с `cover:product_images(...)` база порядок у самой
   * галереи не соблюдает — на бою у 26 из 50 карточек «Акций» первым стояло не
   * то фото. Порядок наводит эта функция, а не запрос.
   */
  it('фото — в порядке display_order, даже если база отдала вразнобой', () => {
    const mixed = {
      id: 'x',
      product_images: [
        { image_url: 'второе', display_order: 1 },
        { image_url: 'главное', display_order: 0 },
        { image_url: 'третье', display_order: 2 },
      ],
      cover: [{ blur_placeholder: 'data:главное' }],
    }
    const [tile] = toProductTiles([mixed])
    expect(tile!.product_images).toMatchObject([{ image_url: 'главное' }, { image_url: 'второе' }, { image_url: 'третье' }])
    // Размытое превью — того же фото, что стоит первым
    expect(tile!.product_images[0]!.blur_placeholder).toBe('data:главное')
    // Исходную строку не трогаем
    expect(mixed.product_images[0]!.image_url).toBe('второе')
  })

  it('выборка «ниже первого экрана» — та же плитка, только без размытого превью', () => {
    expect(`${PRODUCT_TILE_SELECT_BELOW_FOLD}, cover:product_images(blur_placeholder)`).toBe(PRODUCT_TILE_SELECT)
    // Без `cover` превью просто нет ни у кого
    const { cover: _, ...plain } = row('p')
    expect(toProductTiles([plain])[0]!.product_images.map(i => i.blur_placeholder)).toEqual([null, null])
  })

  it('товар без картинок — пустой список, не падение', () => {
    expect(toProductTiles([{ id: 'x', product_images: null, cover: null }])[0]!.product_images).toEqual([])
  })
})
