import type { SerpCheck } from '../../utils/serpCheck'
import { describe, expect, it } from 'vitest'
import { serpCard, serpDue, serpFewShops, serpFresh, serpOursText, serpParse, serpRelatedText, serpShop, serpShopsText, serpWriterBlock } from '../../utils/serpCheck'

function organic(rank: number, domain: string, title: string, url = `https://${domain}/page-${rank}`, extra: Record<string, unknown> = {}) {
  return { type: 'organic', rank_group: rank, rank_absolute: rank + 2, position: 'left', domain, title, url, description: '', ...extra }
}

// Как отвечает DataForSEO serp/google/organic/live/advanced: обычные результаты вперемешку с блоками
const ROBOT_DOG = {
  keyword: 'робот собака',
  items: [
    { type: 'paid', rank_group: 1, domain: 'ads.example.kz', title: 'Реклама', url: 'https://ads.example.kz' },
    organic(1, 'kaspi.kz', 'Робот-собака на радиоуправлении — купить в Алматы', 'https://kaspi.kz/shop/c/robots/'),
    { type: 'people_also_ask', rank_group: 1, items: [
      { type: 'people_also_ask_element', title: 'Сколько стоит робот собака?' },
      { type: 'people_also_ask_element', title: 'Как включить робота собаку?' },
      { type: 'people_also_ask_element', title: 'Сколько стоит робот собака?' },
    ] },
    organic(2, 'www.youtube.com', 'Робот собака — обзор и распаковка'),
    organic(3, 'robotoys.kz', 'Интерактивная собака-робот', 'https://robotoys.kz/product/dog-1'),
    organic(4, 'uhti.kz', 'S-Cyber Dog — робот-собака', 'https://uhti.kz/catalog/products/s-cyber-dog'),
    organic(5, 'blog.example.kz', 'Как выбрать робота для ребёнка', 'https://blog.example.kz/stati/kak-vybrat'),
    organic(6, 'toys-shop.kz', 'Собака робот', 'https://toys-shop.kz/dog', { price: { current: 6500, currency: 'KZT' } }),
    organic(7, 'ozon.kz', 'Робот собака', 'https://ozon.kz/category/roboty/'),
    { type: 'shopping', rank_group: 1, items: [{ title: 'Робот' }] },
    organic(8, 'ru.wikipedia.org', 'Робот-собака — Википедия'),
    organic(9, 'kaspi.kz', 'Робот собака Essa Toys', 'https://kaspi.kz/shop/p/essa-1/'),
    organic(10, 'detskiy.kz', 'Робот собака на пульте: цена в Алматы', 'https://detskiy.kz/robot-sobaka'),
    organic(11, 'late.kz', 'Одиннадцатый', 'https://late.kz/shop/x/'),
    { type: 'related_searches', rank_group: 1, items: ['робот собака на пульте', 'робот собака интерактивная', 'Робот собака на пульте', '  робот собака   купить ', 'робот собака цена'] },
  ],
}

describe('serpShop — магазин или нет', () => {
  it('площадки — магазины, видео и энциклопедии — нет, даже со словом «купить»', () => {
    expect(serpShop('kaspi.kz', 'https://kaspi.kz/', '')).toBe(true)
    expect(serpShop('www.wildberries.kz', 'https://wildberries.kz/', '')).toBe(true)
    expect(serpShop('m.youtube.com', 'https://m.youtube.com/watch', 'где купить робота')).toBe(false)
    expect(serpShop('ru.wikipedia.org', 'https://ru.wikipedia.org/wiki/x', 'цена')).toBe(false)
  })
  it('незнакомый сайт — по цене, адресу товара или словам «купить», «цена», ₸', () => {
    expect(serpShop('a.kz', 'https://a.kz/x', 'Собака', true)).toBe(true)
    expect(serpShop('a.kz', 'https://a.kz/catalog/roboty/', 'Роботы')).toBe(true)
    expect(serpShop('a.kz', 'https://a.kz/x', 'Робот собака — 6 500 ₸')).toBe(true)
    expect(serpShop('a.kz', 'https://a.kz/stati/x', 'Как выбрать робота')).toBe(false)
    expect(serpShop('a.kz', 'не адрес', 'Обзор')).toBe(false)
  })
})

describe('serpParse — ответ DataForSEO', () => {
  const p = serpParse(ROBOT_DOG)!
  it('первые 10 обычных результатов по порядку; реклама и «Товары» — мимо', () => {
    expect(p.total).toBe(10)
    expect(p.results.map(r => r.position)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(p.results[1]).toEqual({ position: 2, domain: 'youtube.com', url: 'https://www.youtube.com/page-2', title: 'Робот собака — обзор и распаковка', shop: false })
    expect(p.results.some(r => r.domain === 'ads.example.kz' || r.domain === 'late.kz')).toBe(false)
  })
  it('магазины: Kaspi, Ozon, наш сайт, адрес товара, цена, «цена» в заголовке', () => {
    expect(p.results.filter(r => r.shop).map(r => r.domain)).toEqual(['kaspi.kz', 'robotoys.kz', 'uhti.kz', 'toys-shop.kz', 'ozon.kz', 'kaspi.kz', 'detskiy.kz'])
    expect(p.shops).toBe(7)
  })
  it('подсказки и вопросы — без повторов и лишних пробелов', () => {
    expect(p.related).toEqual(['робот собака на пульте', 'робот собака интерактивная', 'робот собака купить', 'робот собака цена'])
    expect(p.questions).toEqual(['Сколько стоит робот собака?', 'Как включить робота собаку?'])
  })
  it('пустая выдача — нули; не тот ответ — null', () => {
    expect(serpParse({ items: [] })).toEqual({ total: 0, shops: 0, results: [], related: [], questions: [] })
    expect(serpParse({ items: null })?.total).toBe(0)
    expect(serpParse({ items: 'нет' })).toBeNull()
  })
})

describe('serpDue — что Оценщику смотреть', () => {
  const now = new Date('2026-12-13T10:00:00Z')
  const volumes = { 'робот собака': 720, 'детский зонт': 300, 'кукла пупс': 99, 'робот паук': 140, 'непроверенная': null }
  it('от 100 поисков, выдача не свежая; сначала ходовые', () => {
    const checked = new Map([['детский зонт', '2026-12-01T00:00:00Z'], ['робот паук', '2026-11-01T00:00:00Z']])
    expect(serpDue(['робот паук', 'детский зонт', 'кукла пупс', 'робот собака', 'робот собака', 'непроверенная'], volumes, checked, now))
      .toEqual([{ phrase: 'робот собака', volume: 720 }, { phrase: 'робот паук', volume: 140 }])
  })
  it('свежая — младше 30 дней', () => {
    expect(serpFresh('2026-11-14T10:00:01Z', now)).toBe(true)
    expect(serpFresh('2026-11-13T09:59:59Z', now)).toBe(false)
    expect(serpFresh(null, now)).toBe(false)
  })
})

describe('карточка', () => {
  const p = serpParse(ROBOT_DOG)!
  const card = serpCard({ ...p, checkedAt: '2026-12-13T10:00:00Z' })
  it('первые три магазина без нашего сайта и без повторов; наше место — отдельно', () => {
    expect(card.shopDomains).toEqual(['kaspi.kz', 'robotoys.kz', 'toys-shop.kz'])
    expect(card.ours).toBe(4)
    expect(card.related).toEqual(['робот собака на пульте', 'робот собака интерактивная', 'робот собака купить'])
  })
  it('строки карточки', () => {
    expect(serpShopsText(card)).toBe('В Google из 10 — 7 магазинов: kaspi.kz, robotoys.kz, toys-shop.kz')
    expect(serpOursText(card)).toBe('uhti.kz — 4-е место')
    expect(serpOursText({ ...card, ours: null })).toBe('uhti.kz в первой десятке нет')
    expect(serpRelatedText(card)).toBe('Google подсказывает: «робот собака на пульте», «робот собака интерактивная», «робот собака купить»')
    expect(serpShopsText({ total: 10, shops: 1, shopDomains: ['kaspi.kz'] })).toBe('В Google из 10 — 1 магазин: kaspi.kz')
    expect(serpShopsText({ total: 0, shops: 0, shopDomains: [] })).toBe('Google по этой фразе ничего не нашёл')
    expect(serpRelatedText({ related: [] })).toBeNull()
  })
  it('магазинов меньше половины — ищут узнать, а не купить', () => {
    expect(serpFewShops(card)).toBe(false)
    expect(serpFewShops({ total: 10, shops: 4 })).toBe(true)
    expect(serpFewShops({ total: 10, shops: 5 })).toBe(false)
    expect(serpFewShops({ total: 0, shops: 0 })).toBe(false)
  })
})

describe('serpWriterBlock — для Описателя', () => {
  const check: SerpCheck = { ...serpParse(ROBOT_DOG)!, phrase: 'робот собака', checkedAt: '2026-12-13T10:00:00Z', cost: 0.002 }
  it('результаты с пометками, подсказки, вопросы', () => {
    const block = serpWriterBlock(check)
    expect(block.split('\n')[0]).toBe('ВЫДАЧА GOOGLE по запросу «робот собака» (Казахстан; первые 10 обычных результатов, магазинов — 7):')
    expect(block).toContain('1. kaspi.kz — «Робот-собака на радиоуправлении — купить в Алматы» (магазин)')
    expect(block).toContain('2. youtube.com — «Робот собака — обзор и распаковка»\n')
    expect(block).toContain('4. uhti.kz — «S-Cyber Dog — робот-собака» (наш сайт)')
    expect(block).toContain('ПОДСКАЗКИ GOOGLE (с этим ещё ищут): робот собака на пульте; робот собака интерактивная; робот собака купить; робот собака цена')
    expect(block.split('\n').at(-1)).toBe('ВОПРОСЫ В GOOGLE: Сколько стоит робот собака? | Как включить робота собаку?')
  })
  it('выдачи нет или в ней пусто — блока нет', () => {
    expect(serpWriterBlock(null)).toBe('')
    expect(serpWriterBlock({ ...check, total: 0, shops: 0, results: [], related: [], questions: [] })).toBe('')
  })
})
