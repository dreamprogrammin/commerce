import { describe, expect, it } from 'vitest'
import { clipGoldBody, GOLD_BODY_CHARS, GOLD_FACTS_RULE, GOLD_HEADER, goldBlock, goldFromDraft, goldFromProduct, writerSystem } from '../../utils/aiGoldExamples'

/*
 * «Золотые эталоны» (16.12.2026): владелец отмечает лучший черновик «В эталоны»,
 * а Писатель и Описатель получают два случайных эталона того же вида вторым
 * блоком системного промпта и подражают им.
 */

const product = { entity_type: 'product' as const, entity_name: 'Робот-собака BG1544', meta_title: null, meta_description: 'Робот-собака на пульте для детей от 6 лет', body_text: '<h2>Робот-собака</h2><p>Текст.</p>' }
const category = { entity_type: 'category' as const, entity_name: 'Толокары', meta_title: 'Толокары для детей в Алматы | Ухтышка', meta_description: null, body_text: '<h2>Толокары</h2><p>Раздел.</p>' }

describe('блок эталонов для модели', () => {
  it('нет эталонов — нет и блока: промпт как до эталонов', () => {
    expect(goldBlock([])).toBe('')
    expect(goldBlock([{ ...product, meta_description: ' ', body_text: null }])).toBe('')
  })

  it('пометка владельца дословно, эталоны по номерам, подписи полей как в заданиях', () => {
    const block = goldBlock([product, category])
    expect(block.startsWith(`${GOLD_HEADER}\n\n`)).toBe(true)
    expect(GOLD_HEADER).toBe('ВНИМАНИЕ! Вот примеры идеальных эталонных текстов нашего магазина. Строго подражай их стилю, тону и структуре:')
    expect(block).toContain('ЭТАЛОН 1 — товар «Робот-собака BG1544»\nSEO описание: Робот-собака на пульте для детей от 6 лет\nОписание:\n<h2>Робот-собака</h2><p>Текст.</p>')
    expect(block).toContain('ЭТАЛОН 2 — раздел каталога «Толокары»\nSEO заголовок (Title): Толокары для детей в Алматы | Ухтышка\nОписание ПОД товарами (SEO текст):\n<h2>Толокары</h2>')
    expect(block).not.toContain('Название товара:')
  })

  it('факты из эталона не переносить: правило — в конце блока, правила магазина важнее', () => {
    const block = goldBlock([product])
    expect(block.endsWith(GOLD_FACTS_RULE)).toBe(true)
    expect(GOLD_FACTS_RULE).toContain('Факты, названия, бренды, возраст, размеры, цифры и запросы эталонов в новый текст не переносить')
    expect(GOLD_FACTS_RULE).toContain('правила важнее')
  })

  it('длинный текст эталона режется по концу тега, короткий — как есть', () => {
    const long = `<p>${'а'.repeat(GOLD_BODY_CHARS)}</p><ul><li>пункт</li></ul>`
    const clipped = clipGoldBody(`<h2>Заголовок</h2>${long}`)
    expect(clipped).toBe('<h2>Заголовок</h2>\n…')
    expect(clipGoldBody('  <p>коротко</p> ')).toBe('<p>коротко</p>')
    expect(goldBlock([{ ...product, body_text: `<h2>Заголовок</h2>${long}` }]).length).toBeLessThan(GOLD_BODY_CHARS + 1000)
  })
})

describe('системный промпт писателя', () => {
  it('правила — первым блоком с кешем; эталоны — вторым, без кеша', () => {
    expect(writerSystem('ПРАВИЛА', '')).toEqual([{ type: 'text', text: 'ПРАВИЛА', cache_control: { type: 'ephemeral' } }])
    expect(writerSystem('ПРАВИЛА', 'ЭТАЛОНЫ')).toEqual([
      { type: 'text', text: 'ПРАВИЛА', cache_control: { type: 'ephemeral' } },
      { type: 'text', text: 'ЭТАЛОНЫ' },
    ])
  })
})

describe('эталон из черновика', () => {
  const now = new Date('2026-12-16T20:30:00Z')
  it('товар: описание и SEO-описание; заголовка нет — товару его Писатель не меняет', () => {
    const row = goldFromDraft({ id: 7, kind: 'product', name: ' Робот-собака BG1544 ', after: { description: '<p>Новый</p>', meta_description: 'SEO' }, queries: [{ phrase: 'робот собака' }, { phrase: 'собака на пульте' }, { phrase: 'робот для детей' }, { phrase: 'четвёртый' }] }, now)
    expect(row).toMatchObject({ entity_type: 'product', entity_name: 'Робот-собака BG1544', meta_title: null, meta_description: 'SEO', body_text: '<p>Новый</p>' })
    expect(row.notes).toBe('Владелец отметил «В эталоны» 17 декабря 2026 г., черновик №7; писался под запросы «робот собака», «собака на пульте», «робот для детей»')
  })
  it('раздел: заголовок и SEO-текст; без запросов — без хвоста в заметке', () => {
    const row = goldFromDraft({ id: 3, kind: 'category', name: 'Толокары', after: { meta_title: 'Толокары | Ухтышка', seo_text: '<h2>Т</h2>' }, queries: [] }, now)
    expect(row).toMatchObject({ entity_type: 'category', meta_title: 'Толокары | Ухтышка', meta_description: null, body_text: '<h2>Т</h2>' })
    expect(row.notes).toBe('Владелец отметил «В эталоны» 17 декабря 2026 г., черновик №3')
  })
})

describe('эталон из сохранённого товара («В эталоны» у текста Описателя)', () => {
  const now = new Date('2026-12-16T20:00:00Z')

  it('то, с чем товар сохранён: описание и SEO-описание, которое показывает сайт', () => {
    const row = goldFromProduct({ name: ' Робот-собака BG1544 ', description: ' <h2>Робот</h2><p>Текст с правкой владельца.</p> ', seo_description: 'SEO от Описателя', meta_description: null }, now)
    expect(row).toEqual({
      entity_type: 'product',
      entity_name: 'Робот-собака BG1544',
      meta_title: null,
      meta_description: 'SEO от Описателя',
      body_text: '<h2>Робот</h2><p>Текст с правкой владельца.</p>',
      notes: 'Владелец отметил «В эталоны» 17 декабря 2026 г. при создании товара из поста поставщика',
    })
  })

  it('ручное meta_description важнее seo_description — его и видит сайт; пустое — как нет', () => {
    expect(goldFromProduct({ name: 'Р', description: '<p>т</p>', seo_description: 'SEO', meta_description: 'Ручное' }, now).meta_description).toBe('Ручное')
    expect(goldFromProduct({ name: 'Р', description: '<p>т</p>', seo_description: 'SEO', meta_description: '  ' }, now).meta_description).toBe('SEO')
    expect(goldFromProduct({ name: 'Р', description: '  ', seo_description: null, meta_description: null }, now)).toMatchObject({ body_text: null, meta_description: null })
  })
})
