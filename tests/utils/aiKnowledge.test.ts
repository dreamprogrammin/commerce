import type { AkSiteIds, AkStoredRow } from '../../utils/aiKnowledge'
import { describe, expect, it } from 'vitest'
import {
  akEntities,
  akForeignTopics,
  akMerge,
  akPageIds,
  akPhrase,
  akPourStale,
  akPromptLine,
  akRows,
  akRulesBlock,
  akRuleText,
  akScopeRows,
  akSentPhrases,
  akSiteBlock,
  akSiteTopics,
  akStopText,
  akSubtree,
  akWindow,
} from '../../utils/aiKnowledge'

const ids: AkSiteIds = {
  categories: new Map([['tolokar', 'cat-tolokar'], ['kiddy', 'cat-kiddy'], ['konstruktory-malchikam', 'cat-konstr']]),
  brands: new Map([['lego', 'brand-lego'], ['sluban', 'brand-sluban']]),
  products: new Map([['tolokar-sport', { id: 'prod-1', categoryId: 'cat-tolokar', brandId: null }]]),
}

const tree = [
  { id: 'cat-kiddy', parent_id: null },
  { id: 'cat-tolokar', parent_id: 'cat-kiddy' },
  { id: 'cat-konstr', parent_id: null },
]

function stored(phrase: string, page: string, impressions: number, extra: Partial<AkStoredRow> = {}): AkStoredRow {
  return { phrase, page, page_kind: 'category', product_id: null, category_id: null, brand_id: null, impressions, clicks: 0, position: 10, first_seen: '2026-12-03', ...extra }
}

describe('запрос и окно', () => {
  it('запрос — нижний регистр, одиночные пробелы', () => {
    expect(akPhrase('  Толокар   ДЛЯ детей ')).toBe('толокар для детей')
  })
  it('окно — 90 дней, кончается за 3 дня до сегодня', () => {
    expect(akWindow('2026-12-03')).toEqual({ start: '2026-09-02', end: '2026-11-30' })
  })
})

describe('страница → товар, раздел, бренд', () => {
  it('товар — со своим разделом и брендом; неизвестный слаг — без ссылок', () => {
    expect(akPageIds('/catalog/products/tolokar-sport', ids)).toEqual({ page_kind: 'product', product_id: 'prod-1', category_id: 'cat-tolokar', brand_id: null })
    expect(akPageIds('/catalog/products/net-takogo', ids)).toEqual({ page_kind: 'product', product_id: null, category_id: null, brand_id: null })
  })
  it('раздел — по последнему слагу; раздел · бренд — оба', () => {
    expect(akPageIds('/catalog/kiddy/tolokar', ids)).toMatchObject({ page_kind: 'category', category_id: 'cat-tolokar' })
    expect(akPageIds('/catalog/boys/konstruktory-malchikam/brand/sluban', ids)).toMatchObject({ page_kind: 'category-brand', category_id: 'cat-konstr', brand_id: 'brand-sluban' })
  })
  it('бренд и линейка бренда — бренд; главная и прочее — без ссылок', () => {
    expect(akPageIds('/brand/lego', ids)).toMatchObject({ page_kind: 'brand', brand_id: 'brand-lego' })
    expect(akPageIds('/brand/lego/city', ids)).toMatchObject({ page_kind: 'brand', brand_id: 'brand-lego' })
    expect(akPageIds('/', ids)).toEqual({ page_kind: 'home', product_id: null, category_id: null, brand_id: null })
    expect(akPageIds('/about', ids)).toMatchObject({ page_kind: 'other', category_id: null })
  })
})

describe('строки Search Console → хранилище', () => {
  it('http, www, «/» на конце и ?… — одна страница; место — по показам; чужой сайт и длинный запрос — мимо', () => {
    const rows = akRows([
      { keys: ['Толокар', 'https://uhti.kz/catalog/kiddy/tolokar'], impressions: 300, clicks: 4, position: 7 },
      { keys: ['толокар', 'http://www.uhti.kz/catalog/kiddy/tolokar/?page=2'], impressions: 100, clicks: 1, position: 11 },
      { keys: ['толокар', 'https://other.kz/catalog/kiddy/tolokar'], impressions: 999, clicks: 9, position: 1 },
      { keys: ['я'.repeat(201), 'https://uhti.kz/'], impressions: 5, clicks: 0, position: 3 },
      { keys: ['lego kz', 'https://uhti.kz/brand/lego'], impressions: 125, clicks: 2, position: 16 },
    ], ids)
    expect(rows).toEqual([
      { phrase: 'толокар', page: '/catalog/kiddy/tolokar', page_kind: 'category', product_id: null, category_id: 'cat-tolokar', brand_id: null, impressions: 400, clicks: 5, position: 8 },
      { phrase: 'lego kz', page: '/brand/lego', page_kind: 'brand', product_id: null, category_id: null, brand_id: 'brand-lego', impressions: 125, clicks: 2, position: 16 },
    ])
  })
})

describe('словарь', () => {
  const rows = [
    stored('толокар', '/catalog/kiddy/tolokar', 300, { category_id: 'cat-tolokar', position: 7, first_seen: '2026-12-01' }),
    stored('толокар', '/catalog/products/tolokar-sport', 40, { page_kind: 'product', product_id: 'prod-1', category_id: 'cat-tolokar', position: 12 }),
    stored('толкалки', '/catalog/kiddy/tolokar', 141, { category_id: 'cat-tolokar' }),
    stored('игрушка', '/catalog/kiddy', 88, { category_id: 'cat-kiddy' }),
    stored('lego kz', '/brand/lego', 125, { page_kind: 'brand', brand_id: 'brand-lego', clicks: 2 }),
  ]

  it('запрос со всех страниц вместе: показы — сумма, место — по показам, день — самый ранний', () => {
    const [top] = akMerge(rows)
    expect(top).toEqual({ phrase: 'толокар', impressions: 340, clicks: 0, position: 7.6, pages: 2, firstSeen: '2026-12-01' })
  })
  it('«не использовать» — мимо словаря', () => {
    expect(akMerge(rows, new Set(['игрушка'])).map(p => p.phrase)).toEqual(['толокар', 'толкалки', 'lego kz'])
  })
  it('раздел — со всеми подразделами; петля в родителях не вешает', () => {
    expect([...akSubtree(tree, 'cat-kiddy')].sort()).toEqual(['cat-kiddy', 'cat-tolokar'])
    expect([...akSubtree([{ id: 'a', parent_id: 'b' }, { id: 'b', parent_id: 'a' }], 'a')].sort()).toEqual(['a', 'b'])
    expect(akScopeRows(rows, 'category', 'cat-kiddy', tree).map(r => r.phrase)).toEqual(['толокар', 'толокар', 'толкалки', 'игрушка'])
    expect(akScopeRows(rows, 'category', 'cat-tolokar', tree)).toHaveLength(3)
    expect(akScopeRows(rows, 'brand', 'brand-lego').map(r => r.phrase)).toEqual(['lego kz'])
    expect(akScopeRows(rows, 'product', 'prod-1')).toHaveLength(1)
  })
  it('список разделов — по показам, первые запросы, пустые не идут', () => {
    const names = new Map([['cat-tolokar', 'Толокар'], ['cat-kiddy', 'Малышам'], ['cat-konstr', 'Конструкторы']])
    expect(akEntities(rows, 'category', names, tree)).toEqual([
      { id: 'cat-kiddy', name: 'Малышам', impressions: 569, phrases: 3, top: ['толокар', 'толкалки', 'игрушка'] },
      { id: 'cat-tolokar', name: 'Толокар', impressions: 481, phrases: 2, top: ['толокар', 'толкалки'] },
    ])
  })
})

describe('в задания ИИ', () => {
  const phrases = akMerge([
    stored('толокар', '/a', 323, { position: 7 }),
    stored('толокар машинка', '/a', 147, { position: 9.4 }),
    stored('толкалки', '/a', 141),
    stored('кукла барби', '/b', 60, { position: 21 }),
    stored('lego kz', '/c', 125),
  ])
  const tolokar = { name: 'Толокар', keywords: ['толокар'], match_terms: ['толокар'] }
  const barbie = { name: 'Барби', keywords: ['барби'], match_terms: ['барби', 'barbie'] }

  it('запросы темы — по словам темы; уже ушедшие в СПРОС и в прошлую тему — мимо', () => {
    const topics = akSiteTopics(phrases, [tolokar, barbie, { ...tolokar, name: 'Ещё толокар' }], new Set(['толокар']))
    expect(topics.map(t => [t.name, t.phrases.map(p => p.phrase)])).toEqual([
      ['Толокар', ['толокар машинка']],
      ['Барби', ['кукла барби']],
    ])
    expect(akSentPhrases(topics)).toEqual([{ phrase: 'толокар машинка', impressions: 147 }, { phrase: 'кукла барби', impressions: 60 }])
  })
  it('чужая тема — не выбрана и не подходит к тексту товара; её запросы и запросы с одним показом — мимо', () => {
    const cars = { topic_id: 'cars', name: 'Машинки', keywords: ['машинка'], match_terms: ['машинк*'] }
    const tolo = { topic_id: 'tolo', name: 'Толокар', keywords: ['толокар'], match_terms: ['толокар'] }
    const radio = { topic_id: 'radio', name: 'Радиоуправляемые', keywords: ['машинка на пульте'], match_terms: ['радиоуправл*', 'пульт'] }
    const foreign = akForeignTopics([cars, tolo, radio], [cars], 'пожарная машинка на пульте, металл')
    expect(foreign.map(t => t.topic_id)).toEqual(['tolo'])
    const site = akMerge([
      stored('толокар машинка', '/a', 149),
      stored('машинка для детей', '/a', 34),
      stored('машинка на пульте', '/a', 28),
      stored('машинка мини', '/a', 1),
      stored('машинка мини', '/b', 1),
      stored('машинка редкая', '/a', 1),
    ])
    expect(akSiteTopics(site, [cars], new Set(), foreign)[0]!.phrases.map(p => p.phrase)).toEqual(['машинка для детей', 'машинка на пульте', 'машинка мини'])
  })
  it('блок ПОИСК ПО САЙТУ — показы и место; нет запросов — пусто', () => {
    expect(akSiteBlock(akSiteTopics(phrases, [tolokar]))).toBe([
      'ПОИСК ПО САЙТУ (запросы, по которым Google уже показывает uhti.kz: показов за 3 месяца и среднее место сайта):',
      'Тема «Толокар»:',
      '- толокар — 323 показа, место 7',
      '- толокар машинка — 147 показов, место 9',
    ].join('\n'))
    expect(akSiteBlock([])).toBe('')
    expect(akSiteBlock(akSiteTopics(phrases, [{ name: 'Пусто', keywords: [], match_terms: ['самокат'] }]))).toBe('')
  })
  it('правила владельца — списком; нет — пусто', () => {
    expect(akRulesBlock(['Пиши «толокар», а не «каталка»'])).toBe('ПРАВИЛА ВЛАДЕЛЬЦА МАГАЗИНА (выполняй их; если правило спорит с правдой о товаре — правда важнее):\n- Пиши «толокар», а не «каталка»')
    expect(akRulesBlock([])).toBe('')
  })
  it('строка «Как люди ищут» для кнопки — частые первыми, с показами', () => {
    expect(akPromptLine(phrases, 2)).toBe('толокар (323), толокар машинка (147) — запросы из Google Search Console, в скобках показов за 3 месяца')
    expect(akPromptLine([])).toBe('')
  })
})

describe('правила и «не использовать»', () => {
  it('правило — одной строкой, от 3 до 300 знаков', () => {
    expect(akRuleText('  Пиши\n«толокар»  ')).toBe('Пиши «толокар»')
    expect(akRuleText('да')).toEqual({ error: 'Напишите правило — хотя бы несколько слов' })
    expect(akRuleText('я'.repeat(301))).toEqual({ error: 'Правило длиннее 300 знаков — разбейте на несколько' })
    expect(akRuleText(42)).toEqual({ error: 'Напишите правило — хотя бы несколько слов' })
  })
  it('«не использовать» — запрос в нижнем регистре', () => {
    expect(akStopText('  Игрушка  КЗ ')).toBe('игрушка кз')
    expect(akStopText('   ')).toEqual({ error: 'Нужен запрос' })
  })
})

describe('пора ли наливать (8.12.2026)', () => {
  const now = new Date('2026-12-08T10:00:00Z')
  it('не наливали — пора', () => {
    expect(akPourStale(null, now)).toBe(true)
    expect(akPourStale(undefined, now)).toBe(true)
  })

  it('старше 20 ч — пора; моложе — нет; Merchant — своим сроком', () => {
    expect(akPourStale('2026-12-07T13:59:00Z', now)).toBe(true)
    expect(akPourStale('2026-12-07T14:01:00Z', now)).toBe(false)
    expect(akPourStale('2026-12-08T09:00:00Z', now, 0.5)).toBe(true)
  })
})
