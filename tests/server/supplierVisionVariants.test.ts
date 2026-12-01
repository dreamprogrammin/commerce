import { describe, expect, it } from 'vitest'
import { offerItemsReader } from '../../server/utils/supplierVision'
import { normVariants, parseItems, READ_SCHEMA, SYSTEM_PROMPT } from '../../supabase/functions/_shared/supplierVisionCore'

/**
 * Варианты одного товара в посте (1.12.2026). Владелец: «поставщики не
 * упариваются с вариантами — выкладывают один пост, и в нём может быть
 * несколько вариантов или цветов». ИИ выписывает их списком `variants`.
 */
function answer(variants?: unknown): string {
  return JSON.stringify({
    items: [{
      name: 'Мусоровоз City Series',
      article: 'RJ2819',
      brand: null,
      price_text: 5100,
      price_image: null,
      price_note: null,
      age: null,
      confidence: 'high',
      doubt: null,
      ...(variants === undefined ? {} : { variants }),
    }],
  })
}
const variantsOf = (variants?: unknown) => parseItems(answer(variants))[0]!.variants

describe('варианты товара в ответе модели', () => {
  it('цвета с фото — списком: без пробелов по краям и без повторов', () => {
    expect(variantsOf([' красный', 'синий  ', 'Красный', 'зелёный'])).toEqual(['красный', 'синий', 'зелёный'])
    // «зелёный» и «зеленый» — один вариант
    expect(variantsOf(['зелёный', 'зеленый', 'жёлтый'])).toEqual(['зелёный', 'жёлтый'])
    expect(variantsOf(['тигр', 'лев'])).toEqual(['тигр', 'лев'])
  })

  it('один вариант — не выбор, а просто цвет товара: пусто', () => {
    expect(variantsOf(['красный'])).toEqual([])
    expect(variantsOf(['красный', ' Красный '])).toEqual([])
  })

  it('ответ без поля (прочитан до 1.12.2026) и мусор вместо списка — пусто', () => {
    expect(variantsOf()).toEqual([])
    expect(variantsOf('красный, синий')).toEqual([])
    expect(variantsOf(null)).toEqual([])
    expect(variantsOf([1, null, '', '   ', {}])).toEqual([])
  })

  it('длинная фраза — не вариант; больше 12 — первые 12', () => {
    expect(variantsOf(['красный', 'синий', 'это не вариант, а целое описание товара с фото'])).toEqual(['красный', 'синий'])
    const many = Array.from({ length: 15 }, (_, i) => `вид ${i + 1}`)
    expect(variantsOf(many)).toEqual(many.slice(0, 12))
  })

  it('normVariants — то же для сохранённых ответов', () => {
    expect(normVariants(['синий', 'красный'])).toEqual(['синий', 'красный'])
    expect(normVariants(undefined)).toEqual([])
  })

  it('схема требует variants — список строк', () => {
    const item = READ_SCHEMA.properties.items.items
    expect(item.required).toContain('variants')
    expect(item.properties.variants).toEqual({ type: 'array', items: { type: 'string' } })
  })

  it('промпт: один товар в нескольких цветах — одна строка с вариантами; у каждого цвета свой артикул — разные строки', () => {
    expect(SYSTEM_PROMPT).toContain('Один товар в нескольких цветах или видах — одна строка')
    expect(SYSTEM_PROMPT).toContain('свой артикул')
  })
})

describe('карточка поставщика: варианты из read_items', () => {
  it('сохранённые варианты — в товаре; прочитанное до 1.12.2026 — пустой список', async () => {
    const read = await offerItemsReader()
    const saved = JSON.parse(answer(['красный', 'синий'])).items
    const old = JSON.parse(answer()).items
    expect(read(saved)![0]!.variants).toEqual(['красный', 'синий'])
    expect(read(old)![0]!.variants).toEqual([])
  })
})
