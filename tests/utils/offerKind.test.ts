import { describe, expect, it } from 'vitest'
import { akKindPhrases, akSiteBlock } from '../../utils/aiKnowledge'
import { kindFits, kindOursText, kindStems, offerKindPhrase, offerKinds } from '../../utils/offerKind'

describe('kindStems — слова вида без окончаний', () => {
  it('робот-собака и роботы-собаки — одни и те же слова', () => {
    expect(kindStems('робот собака')).toEqual(['робот', 'собак'])
    expect(kindStems('Р/у Роботы-Собаки')).toEqual(['робот', 'собак'])
  })

  it('общие слова и предлоги вида не задают', () => {
    expect(kindStems('игрушка робот собака для детей')).toEqual(['робот', 'собак'])
    expect(kindStems('машинка на пульте')).toEqual(['машин', 'пульт'])
    expect(kindStems('детская игрушка')).toEqual([])
  })

  it('ё — как е', () => {
    expect(kindStems('Ёжик')).toEqual(kindStems('ежик'))
  })
})

describe('kindFits — все слова вида есть', () => {
  it('нужны все слова, порядок не важен', () => {
    expect(kindFits(['робот', 'собак'], kindStems('Собака-робот интерактивная'))).toBe(true)
    expect(kindFits(['робот', 'собак'], kindStems('Робот-ракета Space Rocket'))).toBe(false)
    expect(kindFits([], kindStems('что угодно'))).toBe(false)
  })
})

// Как на бою 13.12.2026: тема «Роботы» с признаком «робот» тянула под робота-собаку «лего роботы»
const PRODUCTS = [
  { id: 'essa-blue', text: 'Робот-собака Essa Toys 8213 синий · Роботы', inStock: true },
  { id: 'essa-pink', text: 'Робот-собака Essa Toys 8213A розовый · Роботы', inStock: true },
  { id: 'cyber', text: 'Робот-собака S-Cyber Dog BG1544 SuboTech · Роботы', inStock: false },
  { id: 'batman', text: 'Конструктор LEGO DC 76270 меха-броня Бэтмена — робот 12 см · LEGO', inStock: true },
  { id: 'table', text: 'Развивающий столик-робот HOLA HE8975', inStock: true },
]
const PHRASES = [
  { phrase: 'лего роботы', impressions: 7, productId: null },
  { phrase: 'гидроэлектрический робот', impressions: 3, productId: 'hydro' },
  { phrase: 'кибер собака', impressions: 10, productId: 'cyber' },
  { phrase: 'робот мини', impressions: 1, productId: 'cyber' },
  { phrase: 'мягкая собака', impressions: 4, productId: null },
  { phrase: 'робот собака купить', impressions: 2, productId: null },
  { phrase: 'робот собака купить', impressions: 3, productId: null },
]

describe('offerKinds — свои товары и показы Google по виду товара', () => {
  it('робот-собака: роботы-собаки сайта и их запросы, без LEGO и столика', () => {
    const kinds = offerKinds(['робот собака'], PRODUCTS, PHRASES)
    expect(kinds['робот собака']).toEqual({
      stems: ['робот', 'собак'],
      ourTotal: 3,
      ourInStock: 2,
      site: { impressions: 16, queries: 3, top: 'кибер собака' },
    })
  })

  it('«Не использовать» — мимо', () => {
    const kinds = offerKinds(['робот собака'], PRODUCTS, PHRASES, new Set(['кибер собака']))
    expect(kinds['робот собака']!.site).toEqual({ impressions: 6, queries: 2, top: 'робот собака купить' })
  })

  it('сайт в Google не показывался — site null; таких товаров нет — нули', () => {
    const kinds = offerKinds(['кукла пупс'], PRODUCTS, PHRASES)
    expect(kinds['кукла пупс']).toEqual({ stems: ['кукл', 'пупс'], ourTotal: 0, ourInStock: 0, site: null })
  })

  it('запрос из одних общих слов вида не даёт', () => {
    expect(offerKinds(['детская игрушка', ' '], PRODUCTS, PHRASES)).toEqual({})
  })
})

describe('offerKindPhrase — по какому запросу вид', () => {
  it('самый частый запрос разбора, иначе первый, иначе из разбора', () => {
    expect(offerKindPhrase({ phrase: 'робот собака', phrases: [] }, null)).toBe('робот собака')
    expect(offerKindPhrase({ phrase: null, phrases: [{ phrase: 'кукла пупс', volume: null, checked: false }] }, null)).toBe('кукла пупс')
    expect(offerKindPhrase(null, [null, { query: 'железная дорога', topic: null }])).toBe('железная дорога')
    expect(offerKindPhrase(null, null)).toBeNull()
  })
})

describe('akKindPhrases и akSiteBlock — Описателю запросы о таких же товарах', () => {
  const ROWS = PHRASES.map(p => ({ ...p, clicks: 0, position: 12, first_seen: '2026-12-01' }))

  it('робот-собака: «кибер собака» со страницы своей собаки и запрос со словами вида; LEGO, мягкая собака и один показ — мимо', () => {
    const got = akKindPhrases(ROWS, 'робот собака', PRODUCTS)
    expect(got.map(p => [p.phrase, p.impressions])).toEqual([['кибер собака', 10], ['робот собака купить', 5]])
  })

  it('уже в СПРОС и чужая тема — мимо; вида нет — пусто', () => {
    const lego = [{ keywords: ['лего'], match_terms: ['лего', 'lego'] }]
    expect(akKindPhrases(ROWS, 'робот собака', PRODUCTS, new Set(['робот собака купить'])).map(p => p.phrase)).toEqual(['кибер собака'])
    expect(akKindPhrases([...ROWS, { phrase: 'лего собака робот', impressions: 9, productId: null, clicks: 0, position: 3, first_seen: '2026-12-01' }], 'робот собака', PRODUCTS, new Set(), lego).map(p => p.phrase))
      .toEqual(['кибер собака', 'робот собака купить'])
    expect(akKindPhrases(ROWS, 'детская игрушка', PRODUCTS)).toEqual([])
  })

  it('блок вида подписан видом, а не темой', () => {
    const block = akSiteBlock([{ name: 'робот собака', kind: true, phrases: akKindPhrases(ROWS, 'робот собака', PRODUCTS) }])
    expect(block).toContain('Такие товары («робот собака»):')
    expect(block).toContain('- кибер собака — 10 показов, место 12')
    expect(block).not.toContain('Тема «')
  })
})

describe('kindStems — казахские слова целиком', () => {
  it('қуыршақ — одно слово, а не обрывки', () => {
    expect(kindStems('Қуыршақ үй')).toEqual(['қуырш', 'үй'])
  })
})

describe('kindOursText — строка своих товаров вида', () => {
  it('есть — сколько и в наличии; нет — «Таких на сайте нет»', () => {
    expect(kindOursText({ ourTotal: 3, ourInStock: 2 })).toBe('Таких на сайте 3, в наличии 2')
    expect(kindOursText({ ourTotal: 0, ourInStock: 0 })).toBe('Таких на сайте нет')
  })
})
