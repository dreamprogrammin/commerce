import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { buildAdminPrompt, PROMPT_SHOP_RULES } from '@/constants/adminPrompts'

/*
 * Промпт из кнопки в форме: правила магазина, ДАННЫЕ с тем, что уже есть в
 * форме, и поля ответа под подписями формы — чтобы ответ вставлялся по полям.
 */
describe('buildAdminPrompt', () => {
  it('товар: известное подставлено, HTML описания снят, поля как в форме', () => {
    const text = buildAdminPrompt('product', { name: 'Робот BG1544', brand: 'SuboTech', price: 13390, description: '<h2>Робот</h2><p>Умный</p>' })
    expect(text).toContain('- Бренд: SuboTech')
    expect(text).toContain('- Цена (₸): 13390')
    expect(text).toContain('- Текущее описание (если переписываем): Робот Умный')
    expect(text).toContain('- Код модели (артикул с коробки): \n')
    for (const field of ['Название товара:', 'Описание:', 'SEO описание:'])
      expect(text).toContain(field)
    expect(text.indexOf('ДАННЫЕ:')).toBeLessThan(text.indexOf('ПОЛЯ:'))
  })

  it('правила магазина — условия с /terms и запреты', () => {
    const text = buildAdminPrompt('brand', { name: 'CaDA' })
    expect(text).toContain('Доставка по Алматы — 1–3 рабочих дня')
    expect(text).toContain('широкий выбор')
    expect(text).not.toMatch(/за 1 день при заказе/)
  })

  it('запрет писать покупателю, что данных нет (ChatGPT так делал, 14 октября 2026)', () => {
    expect(buildAdminPrompt('product')).toContain('НИКОГДА не пиши, что каких-то данных нет')
  })

  it('«Прокачать ИИ» (3.12.2026): «Как люди ищут» у всех трёх видов, правила владельца — после правил магазина', () => {
    const queries = 'толокар (323), толкалки (141) — запросы из Google Search Console, в скобках показов за 3 месяца'
    for (const kind of ['product', 'category', 'brand'] as const) {
      const text = buildAdminPrompt(kind, { queries }, ['Пиши «толокар», а не «каталка»'])
      expect(text).toMatch(/- Как люди ищут \([^)]*\): толокар \(323\), толкалки \(141\)/)
      expect(text).toContain('ПРАВИЛА ВЛАДЕЛЬЦА МАГАЗИНА (выполняй их; если правило спорит с правдой о товаре — правда важнее):\n- Пиши «толокар», а не «каталка»')
      expect(text.indexOf('ПРАВИЛА ВЛАДЕЛЬЦА')).toBeLessThan(text.indexOf('ДАННЫЕ:'))
    }
    expect(buildAdminPrompt('category')).toContain('- Как люди ищут (запросы, другие названия — «толокар», «толкалка»): \n')
    expect(buildAdminPrompt('brand')).not.toContain('ПРАВИЛА ВЛАДЕЛЬЦА')
  })

  it('раздел и бренд — подписи полей как в формах', () => {
    const category = buildAdminPrompt('category', { name: 'Толокар', parent: '/catalog/kiddy', children: '' })
    for (const field of ['SEO заголовок (Title):', 'H1 заголовок на странице:', 'Ключевые слова:', 'Описание ПОД товарами (SEO текст):'])
      expect(category).toContain(field)
    const brand = buildAdminPrompt('brand', { name: 'CaDA' })
    for (const field of ['Заголовок страницы (title):', 'Заголовок на странице (H1):', 'SEO описание:', 'Описание:'])
      expect(brand).toContain(field)
  })

  it('правила SEO-стандарта (16.12.2026): факты в начало, без воды, возраст и безопасность, эмоция через игру, слова темы — у всех трёх видов', () => {
    for (const kind of ['product', 'category', 'brand'] as const) {
      const text = buildAdminPrompt(kind)
      expect(text).toContain('SEO-СТАНДАРТ')
      expect(text).toContain('Факты — в начало')
      expect(text).toContain('Без воды')
      expect(text).toContain('Возраст и безопасность')
      expect(text).toContain('Эмоция — через игру')
      expect(text).toContain('Слова темы')
    }
  })

  it('стандарт SEO не разрешает выдумывать: он ниже главного правила, «безопасный» и «экологичный» — только с фактом из ДАННЫХ', () => {
    expect(PROMPT_SHOP_RULES.indexOf('ГЛАВНОЕ ПРАВИЛО')).toBeLessThan(PROMPT_SHOP_RULES.indexOf('SEO-СТАНДАРТ'))
    expect(PROMPT_SHOP_RULES.indexOf('SEO-СТАНДАРТ')).toBeLessThan(PROMPT_SHOP_RULES.indexOf('ЗАПРЕЩЕНО:'))
    expect(PROMPT_SHOP_RULES).toContain('«безопасный», «экологичный», «гипоаллергенный», «нетоксичный» без факта в ДАННЫХ не пиши')
    expect(PROMPT_SHOP_RULES).toContain('если возраст есть в ДАННЫХ')
  })

  it('задания: первое предложение — готовый ответ (товар — что это, возраст, что делает ребёнок; раздел — что это и для какого возраста)', () => {
    expect(buildAdminPrompt('product')).toContain('2) <p> 700–1 100 знаков: первое предложение — готовый ответ')
    expect(buildAdminPrompt('category')).toContain('<p> 300–500 знаков: первое предложение — готовый ответ')
  })
})

/*
 * Иконки из списка в промпте сайт рисует набором fluent-emoji-flat из
 * node_modules. Имени, которого в наборе нет, на странице нет: пустое место
 * 20–24 px перед заголовком или пунктом. Так было с пятью именами из 30 —
 * doll, bulldozer, superhero, mermaid, direct-hit: Писатель брал их из этого
 * списка, и 7–9 декабря 2026 они легли в тексты 15 разделов и товара.
 */
describe('список иконок в промпте', () => {
  const fluent = createRequire(import.meta.url)('@iconify-json/fluent-emoji-flat/icons.json') as { icons: Record<string, unknown>, aliases?: Record<string, unknown> }
  const known = new Set([...Object.keys(fluent.icons), ...Object.keys(fluent.aliases ?? {})])
  const listed = PROMPT_SHOP_RULES.match(/Иконки — только из этого списка, по смыслу: ([^.]+)\./)?.[1]?.split(',').map(name => name.trim()) ?? []

  it('каждая иконка из списка есть в наборе сайта (16.12.2026: пять рисовались пустым местом)', () => {
    expect(listed.length).toBeGreaterThan(20)
    expect(listed.filter(name => !known.has(name))).toEqual([])
  })

  it('без повторов', () => {
    expect(listed.length).toBe(new Set(listed).size)
  })

  it('транспорт (16.12.2026): у железной дороги была иконка гоночной машины — поезда в списке не было', () => {
    expect(listed).toEqual(expect.arrayContaining(['locomotive', 'railway-car', 'automobile', 'police-car', 'fire-engine', 'articulated-lorry', 'tractor', 'airplane', 'helicopter', 'kick-scooter']))
  })
})

/*
 * 16.12.2026 Описатель написал про железную дорогу: «Длина пути больше 6 метров,
 * поэтому детскую железную дорогу можно разложить на полу целой комнаты». 6 м
 * рельсов — круг около 1,9 м: вывод из числа стал обещанием, которого в ДАННЫХ
 * нет. Главное правило такое запрещает, но модель проскочила — теперь это
 * сказано прямо, с примерами.
 */
describe('число — без выводов', () => {
  it('правило у всех трёх видов', () => {
    for (const kind of ['product', 'category', 'brand'] as const)
      expect(buildAdminPrompt(kind)).toContain('Число — без выводов')
  })

  it('с примерами обещаний и в пределах главного правила', () => {
    expect(PROMPT_SHOP_RULES).toContain('«разложить на всю комнату»')
    expect(PROMPT_SHOP_RULES).toContain('Вывод из числа — только если он сам есть в ДАННЫХ')
    expect(PROMPT_SHOP_RULES.indexOf('SEO-СТАНДАРТ')).toBeLessThan(PROMPT_SHOP_RULES.indexOf('Число — без выводов'))
    expect(PROMPT_SHOP_RULES.indexOf('Число — без выводов')).toBeLessThan(PROMPT_SHOP_RULES.indexOf('ЗАПРЕЩЕНО:'))
  })
})
