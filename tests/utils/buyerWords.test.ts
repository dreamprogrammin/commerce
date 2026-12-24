import { describe, expect, it } from 'vitest'
import { buyerWordsBlock, eyesLine, mainQueryWarning, phraseFitsProduct, phrasesInText, productStems, siteFitsProduct, topicPhraseFits, wordsFromSerp } from '@/utils/buyerWords'

// Робот-собака с бою (14.12.2026): вид — «робот собака», в данных — пульт
const dog = productStems('робот собака', 'Робот-собака на пульте управления Smart, ходит и лает', 'Smart')

describe('phraseFitsProduct', () => {
  it('робот трансформер — про другую вещь, робот игрушка — подходит', () => {
    expect(phraseFitsProduct('робот трансформер', dog)).toBe(false)
    expect(phraseFitsProduct('робот игрушка', dog)).toBe(true)
    expect(phraseFitsProduct('робот собака на пульте', dog)).toBe(true)
  })
  it('собака на пульте управления — слова из данных товара', () => {
    expect(phraseFitsProduct('собака на пульте управления', dog)).toBe(true)
    expect(phraseFitsProduct('собаки на пульте управления купить в алматы', dog)).toBe(true)
  })
  it('свойство, которого у товара нет, — не подходит', () => {
    expect(phraseFitsProduct('робот собака светится', dog)).toBe(false)
    expect(phraseFitsProduct('лего роботы', dog)).toBe(false)
  })
  it('фраза из одних общих слов — не подходит', () => {
    expect(phraseFitsProduct('игрушки для детей', dog)).toBe(false)
  })
})

describe('topicPhraseFits — фразы темы (на 407 товарах боя 14.12.2026)', () => {
  const robots = { name: 'Роботы', kind: 'type', match_terms: ['робот'] }
  it('робот трансформер в теме «Роботы» — не для робота-собаки; робот игрушка — да', () => {
    expect(topicPhraseFits('робот трансформер', dog, robots)).toBe(false)
    expect(topicPhraseFits('робот игрушка', dog, robots)).toBe(true)
  })
  it('слова из имени темы — подходят: не уже, чем ищут', () => {
    const bus = productStems('игрушечный автобус', 'Автобус инерционный')
    expect(topicPhraseFits('машинки', bus, { name: 'Машинки', kind: 'type' })).toBe(true)
    const rc = productStems('машинка на радиоуправлении', 'Машинка р/у')
    expect(topicPhraseFits('машинка на пульте', rc, { name: 'Машинка на пульте', kind: 'type' })).toBe(true)
    expect(topicPhraseFits('игровой набор доктора', productStems('набор доктора'), { name: 'Набор доктора', kind: 'type' })).toBe(true)
  })
  it('другая вещь в той же теме — нет', () => {
    expect(topicPhraseFits('игрушечный экскаватор', productStems('игрушечный кран', 'Кран башенный'), { name: 'Спецтехника', kind: 'type' })).toBe(false)
    expect(topicPhraseFits('питомец сюрприз', productStems('адвент календарь'), { name: 'Игрушки-сюрпризы', kind: 'type' })).toBe(false)
  })
  it('персонаж — все его запросы', () => {
    expect(topicPhraseFits('спайдермен игрушка', productStems('маска человека паука'), { name: 'Человек-паук', kind: 'franchise' })).toBe(true)
  })
})

describe('siteFitsProduct — запросы Search Console (14.12.2026)', () => {
  const ph = (phrase: string) => ({ phrase, impressions: 5, clicks: 0, position: 12, pages: 1 })
  // Робот sondr 22011 с боя: вид «робот игрушка», управление жестами
  const gesture = productStems('робот игрушка', 'Робот-игрушка sondr 22011, управление жестами, пульт, танцы')
  it('роботу на жестах — не «кибер собака», не «гидроэлектрический робот», не «сколько стоит»', () => {
    const site = [{ name: 'робот игрушка', kind: true, phrases: ['кибер собака', 'гидроэлектрический робот', 'сколько стоит', 'робот на пульте', 'робот игрушка купить'].map(ph) }]
    expect(siteFitsProduct(site as any, gesture, []).flatMap(t => t.phrases.map(p => p.phrase))).toEqual(['робот на пульте', 'робот игрушка купить'])
  })
  it('«кибер собака», «кибер дог» — робособаке да (так её и зовут), роботу на жестах — нет', () => {
    const site = [{ name: 'робот собака', kind: true, phrases: ['кибер собака', 'кибер дог', 'гидроэлектрический робот'].map(ph) }]
    const kept = (a: Set<string>) => siteFitsProduct(site as any, a, []).flatMap(t => t.phrases.map(p => p.phrase))
    expect(kept(dog)).toEqual(['кибер собака', 'кибер дог'])
    expect(kept(gesture)).toEqual([])
  })
  it('блок темы — и по имени темы; пустой блок убирается; товар без данных — как есть', () => {
    const site = [{ name: 'Роботы', phrases: ['роботы', 'робот трансформер'].map(ph) }, { name: 'Конструкторы', phrases: ['конструктор лего'].map(ph) }]
    expect(siteFitsProduct(site as any, gesture, [{ name: 'Роботы', kind: 'type' }, { name: 'Конструкторы', kind: 'type' }]).map(t => [t.name, t.phrases.map(p => p.phrase)])).toEqual([['Роботы', ['роботы']]])
    expect(siteFitsProduct(site as any, new Set(), [])).toBe(site)
  })
})

describe('eyesLine', () => {
  it('нет денег — говорит, что делать, и что написано по базе знаний', () => {
    expect(eyesLine('no_money', true)).toBe('Выдачу Google не смотрел: на счёте DataForSEO нет денег. Пополните — посмотрит сам со следующего дня. Написано по базе знаний «Как ищут покупатели».')
    expect(eyesLine('checked', false)).toBe('Выдачу Google по виду товара Описатель посмотрел сейчас.')
    expect(eyesLine(undefined, undefined)).toBe('')
  })
})

describe('phrasesInText — «игрушка» не общее слово (14.12.2026)', () => {
  it('«робот игрушка» не входит в текст без игрушки; слова покупки не требуются', () => {
    const text = '<p>Робот собака на пульте управления, танцует.</p>'
    expect(phrasesInText([{ phrase: 'робот игрушка' }], text).used).toEqual([])
    expect(phrasesInText([{ phrase: 'робот игрушка' }], 'Интерактивная игрушка-робот').used.length).toBe(1)
    expect(phrasesInText([{ phrase: 'робот собака купить' }, { phrase: 'робот собака цена' }], text).used.length).toBe(2)
    expect(phrasesInText([{ phrase: 'робот собака алматы' }], text).used).toEqual([])
  })
})

describe('phrasesInText', () => {
  it('вошёл — все слова в любой форме; не вошёл — хоть одного нет', () => {
    const text = '<h2>Робот-собака на пульте</h2><p>Интерактивная собака-робот слушается пульта управления.</p>'
    const { used, unused } = phrasesInText([{ phrase: 'робот собака' }, { phrase: 'собака на пульте управления' }, { phrase: 'робот трансформер' }], text)
    expect(used.map(p => p.phrase)).toEqual(['робот собака', 'собака на пульте управления'])
    expect(unused.map(p => p.phrase)).toEqual(['робот трансформер'])
  })
})

describe('wordsFromSerp', () => {
  it('заголовки магазинов, подсказки и вопросы; статьи и наш сайт — нет', () => {
    const words = wordsFromSerp({
      phrase: 'Робот Собака',
      results: [
        { position: 1, domain: 'detmir.kz', url: 'https://detmir.kz/x', title: 'Собаки на пульте управления - Детский мир', shop: true },
        { position: 2, domain: 'youtube.com', url: 'https://youtube.com/x', title: 'Обзор робота', shop: false },
        { position: 3, domain: 'uhti.kz', url: 'https://uhti.kz/x', title: 'Робот собака', shop: true },
      ],
      related: ['робот собака на пульте', 'робот собака на пульте'],
      questions: ['Сколько стоит робот собака?'],
    })
    expect(words).toEqual([
      { kind: 'робот собака', phrase: 'собаки на пульте управления - детский мир', source: 'serp_title', volume: null, domain: 'detmir.kz' },
      { kind: 'робот собака', phrase: 'робот собака на пульте', source: 'serp_related', volume: null, domain: null },
      { kind: 'робот собака', phrase: 'сколько стоит робот собака?', source: 'serp_question', volume: null, domain: null },
    ])
  })
})

describe('buyerWordsBlock', () => {
  const at = '2026-12-10T10:00:00Z'
  const w = (phrase: string, source: any, volume: number | null = null, domain: string | null = null) => ({ kind: 'робот собака', phrase, source, volume, domain, lastSeen: at })
  it('отдаёт подходящее и с датой; синонимы без чисел и уже отданное — нет', () => {
    const block = buyerWordsBlock('робот собака', [
      w('собака на пульте управления', 'volume', 90),
      w('робот трансформер', 'volume', 170),
      w('робот собака', 'volume', 720),
      w('интерактивная собака', 'synonym'),
      w('собаки на пульте управления - детский мир', 'serp_title', null, 'detmir.kz'),
      w('робот собака на пульте', 'serp_related'),
    ], new Set(['робот собака']), dog)
    expect(block).toContain('- собака на пульте управления — 90')
    expect(block).not.toContain('трансформер')
    expect(block).not.toContain('интерактивная')
    expect(block).not.toContain('- робот собака — 720')
    expect(block).toContain('«собаки на пульте управления - детский мир» (detmir.kz, 10.12.2026)')
    expect(block).toContain('Google подсказывал (с этим ещё ищут): робот собака на пульте')
  })
  it('нечего отдать — пусто', () => {
    expect(buyerWordsBlock('робот собака', [w('интерактивная собака', 'synonym')], new Set(), dog)).toBe('')
    expect(buyerWordsBlock(null, [w('a b', 'volume', 5)], new Set(), dog)).toBe('')
  })
})

describe('mainQueryWarning — главный запрос в заголовке Google', () => {
  const main = { phrase: 'робот игрушка', volume: 590 }
  it('sondr: в тексте есть, в названии до « — » нет — предупреждение', () => {
    expect(mainQueryWarning(main, true, 'Робот на пульте sondr 22011 — 35 см, управление жестами, игрушка')).toBe('Главный запрос «робот игрушка» (590 в мес.) не в названии до « — » — в заголовке Google его не будет')
  })
  it('в названии до « — » — молчит; не в тексте — прежнее предупреждение', () => {
    expect(mainQueryWarning(main, true, 'Робот-игрушка sondr 22011 — 35 см')).toBeNull()
    expect(mainQueryWarning(main, false, 'Робот-игрушка sondr 22011')).toMatch(/в текст не вошёл/)
  })
})
