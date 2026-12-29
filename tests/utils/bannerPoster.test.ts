import type { BannerCardRow, PosterDesign } from '@/utils/bannerPoster'
import { describe, expect, it } from 'vitest'
import {
  groupHomeBanners,
  parsePosterDesign,
  POSTER_COLORS,
  posterHiddenReason,
  posterInk,
  posterSrcset,
  posterSteps,
  posterSticker,
  posterStickerScale,
  posterVars,
  refitPhrase,
  toPosterCard,
} from '@/utils/bannerPoster'

const place = { fs: 28, w: 196, x: -84, b: 2, r: -6, mx: -58, my: 118 }
const design: PosterDesign = { bg: '#f4502f', size: [1200, 631], places: { s: place, m: { ...place, fs: 48 } } }

function row(over: Partial<BannerCardRow> = {}): BannerCardRow {
  return {
    id: '1',
    placement: 'homepage_sections',
    display_order: 1,
    is_active: true,
    about: 'category',
    phrase: 'Мама,\nне наступи!',
    label: null,
    image_url: '/banners/korabl',
    design: design as never,
    cta_link: null,
    category_id: 'c',
    brand_id: null,
    product_id: 'p',
    target_name: 'Конструкторы',
    target_href: '/catalog/constructors-root',
    logo_url: null,
    product_count: 32,
    min_price: 5890,
    max_price: 79990,
    min_discount: 0,
    max_discount: 40,
    toy_on_sale: true,
    ...over,
  }
}
/** Неразрывные пробелы → обычные: так сравнивать проще. */
const text = (s?: string | null) => s?.replaceAll('\u00A0', ' ')

describe('что написано на баннере', () => {
  it('раздел: название, число товаров, «от» и наибольшая скидка', () => {
    const card = toPosterCard(row())!
    expect(card).toMatchObject({ href: '/catalog/constructors-root', name: 'Конструкторы', phrase: 'Мама,\nне наступи!', logo: null })
    expect([card.count, card.price, card.label].map(text)).toEqual(['32 товара', 'от 5 890 ₸', 'Конструкторы от 5 890 ₸'])
    expect(card.sticker).toEqual({ top: 'ух ты! до', big: '−40%' })
  })

  it('бренд: знак из оформления, а нет его — логотип бренда', () => {
    const brand = { about: 'brand', brand_id: 'b', category_id: null, target_name: 'MokaToys', logo_url: 'uhti-brand-moka' }
    expect(toPosterCard(row(brand))?.logo).toBe('uhti-brand-moka')
    expect(toPosterCard(row({ ...brand, design: { ...design, logo: '/banners/znak-moka.webp' } as never }))?.logo).toBe('/banners/znak-moka.webp')
  })

  it('одна игрушка: цена без «от», числа товаров нет, скидка без «до»', () => {
    const card = toPosterCard(row({ about: 'product', category_id: null, label: 'Робот-собака', target_name: null, target_href: '/catalog/products/dog', product_count: 1, min_price: 4990, max_price: 4990, min_discount: 10, max_discount: 10 }))!
    expect([card.count, card.price, card.label].map(text)).toEqual(['', '4 990 ₸', 'Робот-собака, 4 990 ₸'])
    expect(card.sticker).toEqual({ top: 'ух ты!', big: '−10%' })
  })

  it('цена на наклейке — в подписи её уже нет', () => {
    const priced = { design: { ...design, sticker: 'price' } as never }
    const section = toPosterCard(row(priced))!
    expect([section.sticker!.big, section.label, section.price, section.count].map(text)).toEqual(['5 890 ₸', 'Конструкторы', '', '32 товара'])
    const toy = toPosterCard(row({ ...priced, about: 'product', category_id: null, label: 'Робот-собака', product_count: 1, max_price: 5890 }))!
    expect([toy.sticker!.big, toy.label, toy.price, toy.count].map(text)).toEqual(['5 890 ₸', 'Робот-собака', '', ''])
  })

  it('просто ссылка: ни цены, ни товаров', () => {
    const card = toPosterCard(row({ about: 'link', category_id: null, product_id: null, label: 'Подбор по возрасту', cta_link: '/podbor', product_count: 0, min_price: null, max_price: null, min_discount: null, max_discount: null, toy_on_sale: false }))!
    expect(card).toMatchObject({ href: '/podbor', label: 'Подбор по возрасту', price: '', count: '', sticker: null })
  })

  it('своя подпись важнее названия раздела, своя ссылка — адреса раздела', () => {
    expect(toPosterCard(row({ label: ' LEGO ', cta_link: '/brand/lego' }))).toMatchObject({ name: 'LEGO', href: '/brand/lego' })
  })
})

describe('наклейка', () => {
  const sticker = (over: Partial<BannerCardRow>, d: Partial<PosterDesign> = {}) => posterSticker(row(over), { ...design, ...d })

  it('скидка меньше 10% — без наклейки', () => {
    expect(sticker({ max_discount: 9 })).toBeNull()
    expect(sticker({ max_discount: 10 })?.big).toBe('−10%')
    expect(sticker({ max_discount: null })).toBeNull()
  })

  it('цена и своё слово', () => {
    expect(text(sticker({}, { sticker: 'price' })?.big)).toBe('5 890 ₸')
    expect(sticker({}, { sticker: 'price' })?.top).toBe('ух ты! от')
    expect(sticker({}, { sticker: 'text', stickerText: ' новое ' })).toEqual({ top: 'ух ты!', big: 'новое' })
    expect(sticker({}, { sticker: 'text', stickerText: ' ' })).toBeNull()
    expect(sticker({}, { sticker: 'none' })).toBeNull()
  })

  it('длинное слово мельче, но в круг влезает', () => {
    expect(posterStickerScale('−40%')).toBeGreaterThan(posterStickerScale('новинка'))
    expect(posterStickerScale('−5%')).toBeLessThanOrEqual(0.37)
  })
})

describe('баннер прячется сам', () => {
  it.each([
    ['всё на месте', {}, null],
    ['игрушка кончилась', { toy_on_sale: false }, 'игрушка с картинки закончилась или снята с продажи'],
    ['игрушку удалили', { product_id: null, toy_on_sale: false }, 'игрушка с картинки удалена'],
    ['раздел удалили', { category_id: null }, 'раздел удалён'],
    ['раздел опустел', { product_count: 0 }, 'в разделе нет товаров в наличии'],
    ['бренд удалили', { about: 'brand' }, 'бренд удалён'],
    ['ссылка без адреса', { about: 'link' }, 'не указано, куда ведёт'],
    ['нет картинки', { image_url: null }, 'баннер не доделан'],
    ['нет фразы', { phrase: ' ' }, 'баннер не доделан'],
    ['слайд без вида для компьютера', { placement: 'homepage_hero' }, 'баннер не доделан'],
  ] as const)('%s', (_name, over, reason) => {
    expect(posterHiddenReason(row(over))).toBe(reason)
    expect(toPosterCard(row(over)) === null).toBe(reason !== null)
  })

  it('испорченное оформление на сайт не идёт', () => {
    expect(parsePosterDesign(design)).not.toBeNull()
    for (const bad of [null, {}, 'строка', { ...design, bg: 'red' }, { ...design, size: [0, 5] }, { ...design, size: [5] }, { ...design, places: { s: place } }, { ...design, places: { s: place, m: { ...place, x: '1' } } }])
      expect(parsePosterDesign(bad)).toBeNull()
  })

  it('по местам, в порядке базы; спрятанные и чужие места пропускаются', () => {
    const groups = groupHomeBanners([row({ id: 'a' }), row({ id: 'b', toy_on_sale: false }), row({ id: 'c' }), row({ id: 'd', placement: 'homepage_brands' }), row({ id: 'e', placement: 'homepage_gender' })])
    expect(groups.homepage_sections.map(c => c.id)).toEqual(['a', 'c'])
    expect(groups.homepage_brands.map(c => c.id)).toEqual(['d'])
    expect(groups.homepage_hero).toEqual([])
  })
})

describe('другая фраза на том же баннере', () => {
  const sizes = (d: PosterDesign) => Object.values(d.places).map(p => p.fs)

  it('короткая — не крупнее, чем в макете', () => {
    expect(sizes(refitPhrase(design, 'card', 6, 3))).toEqual([28, 48])
  })

  it('длинная — мельче: до игрушки или сколько занимала прежняя', () => {
    // s: до игрушки 108, прежняя занимала 168; m: до игрушки 478
    expect(sizes(refitPhrase(design, 'card', 6, 12))).toEqual([14, 39.8])
  })

  it('на телефонном слайде игрушка ниже слов — место во всю ширину', () => {
    expect(sizes(refitPhrase(design, 'hero', 4, 10))[0]).toBe(35)
  })
})

describe('цвета и картинка', () => {
  it('на жёлтом и светло-розовом буквы тёмные, на остальных белые', () => {
    expect(POSTER_COLORS.filter(c => posterInk(c.hex) === 'dark').map(c => c.hex)).toEqual(['#ffd300', '#ff8fbf'])
  })

  it('на жёлтом фоне наклейка красная', () => {
    expect(posterVars({ design: { ...design, bg: '#ffd300' }, sticker: null })['--mark']).toBe('#e3262e')
    expect(posterVars({ design, sticker: null })['--mark']).toBe('#ffd300')
  })

  it('размеры файлов — по длинной стороне, в srcset — настоящая ширина', () => {
    expect(posterSteps([1200, 631])).toEqual([400, 640, 960, 1200])
    expect(posterSteps([594, 997])).toEqual([400, 640, 997])
    expect(posterSteps([300, 200])).toEqual([300])
    expect(posterSrcset('/banners/robot', [594, 997], p => p)).toBe('/banners/robot-400.webp 238w, /banners/robot-640.webp 381w, /banners/robot-997.webp 594w')
  })
})
