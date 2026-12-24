import type { WrittenOfferProduct } from '../../utils/aiWriter'
import { describe, expect, it } from 'vitest'
import { briefLines, savedOfferTexts, toSavedOfferProduct } from '../../utils/aiWriter'

/*
 * Тексты ИИ сохраняются у товара поставщика (26.11.2026): после перезагрузки
 * форма «Новый товар» берёт сохранённое, а не просит ИИ снова.
 */

const answer: WrittenOfferProduct = {
  name: 'Машинка на радиоуправлении — внедорожник 1:16',
  description: '<p>Внедорожник для мальчиков от 6 лет.</p>',
  seoDescription: 'Радиоуправляемый внедорожник 1:16 в Алматы.',
  category: { id: 'cat-1', path: 'Мальчикам › Машинки' },
  brand: null,
  newBrand: 'Rastar',
  warnings: ['SEO-описание короче 120 знаков'],
  model: 'anthropic/claude-sonnet-5-5',
  photo: true,
  usage: { input: 900, cacheWrite: 0, cacheRead: 5200, output: 700, rate: { kzt: 512.3, date: '26.11.2026' } },
  budget: { since: '2026-11-01', budgetUsd: 10, spentUsd: 1.2, writer: { input: 1000, output: 700 } },
  savedAt: '2026-11-26T09:00:00.000Z',
}

describe('что сохраняется из ответа ИИ', () => {
  it('всё, кроме остатка бюджета и отметки о сохранении', () => {
    const saved = toSavedOfferProduct(answer, '2026-11-26T09:00:00.000Z')
    expect(saved).not.toHaveProperty('budget')
    expect(saved).not.toHaveProperty('savedAt')
    expect(saved.writtenAt).toBe('2026-11-26T09:00:00.000Z')
    expect(saved.usage).toEqual(answer.usage)
    expect(saved.newBrand).toBe('Rastar')
  })

  it('прочитанное из базы — то же, что сохранили', () => {
    const saved = toSavedOfferProduct(answer, '2026-11-26T09:00:00.000Z')
    const back = savedOfferTexts(JSON.parse(JSON.stringify({ 0: saved })))
    expect(back['0']).toEqual(saved)
  })

  it('запросы сайта и число правил из «Прокачать ИИ» (3.12.2026) — сохраняются и читаются обратно; битые фразы — мимо', () => {
    const withSite = { ...answer, site: [{ phrase: 'толокар машинка', impressions: 147 }], rules: 2 }
    const saved = toSavedOfferProduct(withSite, '2026-12-03T09:00:00.000Z')
    expect(saved.site).toEqual([{ phrase: 'толокар машинка', impressions: 147 }])
    expect(saved.rules).toBe(2)
    expect(savedOfferTexts(JSON.parse(JSON.stringify({ 0: saved })))['0']).toEqual(saved)
    const broken = savedOfferTexts({ 1: { ...saved, site: [{ phrase: 'ок', impressions: 3 }, { phrase: 'нет числа' }, 'строка'], rules: -1 } })
    expect(broken['1']!.site).toEqual([{ phrase: 'ок', impressions: 3 }])
    expect(broken['1']).not.toHaveProperty('rules')
    expect(toSavedOfferProduct(answer, '2026-12-03T09:00:00.000Z')).not.toHaveProperty('site')
  })

  it('ответ сервера старой сборки без расхода — без строки расхода', () => {
    const { usage: _usage, ...old } = answer
    const back = savedOfferTexts({ 2: toSavedOfferProduct(old, '2026-11-26T09:00:00.000Z') })
    expect(back['2']).toBeDefined()
    expect(back['2']).not.toHaveProperty('usage')
  })
})

describe('сохранённое из базы — только целые ответы', () => {
  const good = { name: 'Кукла', description: '<p>Кукла</p>', seoDescription: 'Кукла', model: 'm', writtenAt: '2026-11-26T09:00:00Z' }

  it('не объект, массив, null — пусто', () => {
    expect(savedOfferTexts(null)).toEqual({})
    expect(savedOfferTexts([good])).toEqual({})
    expect(savedOfferTexts('текст')).toEqual({})
  })

  it('битые записи пропускаются, целые остаются', () => {
    const texts = savedOfferTexts({
      0: good,
      1: { ...good, name: 5 },
      x: good,
      3: { ...good, writtenAt: 'вчера' },
      4: [good],
    })
    expect(Object.keys(texts)).toEqual(['0'])
  })

  it('раздел, бренд, предупреждения — только правильной формы', () => {
    const t = savedOfferTexts({ 0: { ...good, category: { id: 1 }, brand: { id: 'b', name: 'LEGO' }, warnings: ['a', 2], newBrand: '' } })['0']!
    expect(t.category).toBeNull()
    expect(t.brand).toEqual({ id: 'b', name: 'LEGO' })
    expect(t.warnings).toEqual(['a'])
    expect(t.newBrand).toBeNull()
    expect(t.photo).toBe(false)
  })

  it('расход без входа или выхода не показывается; без курса — курс null', () => {
    expect(savedOfferTexts({ 0: { ...good, usage: { output: 5 } } })['0']).not.toHaveProperty('usage')
    expect(savedOfferTexts({ 0: { ...good, usage: { input: 5, output: 6, rate: { kzt: 0, date: 'x' } } } })['0']!.usage)
      .toEqual({ input: 5, cacheWrite: 0, cacheRead: 0, output: 6, rate: null })
  })
})

describe('что Описателю передали другие роботы (24.12.2026)', () => {
  const full = { read: { name: 'Робот-собака', article: '6601' }, demand: [{ phrase: 'робот собака', volume: 590 }, { phrase: 'робот игрушка', volume: 320 }], serp: { total: 10, shops: 7 }, words: 24, site: 1, rules: 4, gold: 2 }

  it('строка на каждого, главный запрос первым', () => {
    expect(briefLines(full).map(l => `${l.name}: ${l.text}`)).toEqual([
      'Читатель: Из поста: «Робот-собака», арт. 6601',
      'Оценщик: «робот собака» ищут 590 раз в месяц, и ещё 1 запрос. В выдаче Google магазинов 7 из 10',
      'Библиотека: 24 слова покупателей и 1 запрос, по которому нас видно в Google',
      'Вы: 4 правила и 2 эталона',
    ])
  })

  it('заведённый товар: Продавец говорит про корзины и избранное', () => {
    const seller = (interest: { carts: number, wishes: number }) => briefLines({ ...full, interest }).find(l => l.who === 'seller')?.text
    expect(seller({ carts: 1, wishes: 5 })).toBe('В корзине у 1 человека, в избранном у 5 человек')
    expect(seller({ carts: 0, wishes: 2 })).toBe('В избранном у 2 человек')
    expect(seller({ carts: 0, wishes: 0 })).toBe('В корзинах и избранном этого товара сейчас нет')
  })

  it('пусто — так и сказано', () => {
    expect(briefLines({ read: { name: 'Кукла', article: null }, demand: [], serp: null, words: 0, site: 0, rules: 0, gold: 0 }).map(l => l.text)).toEqual([
      'Из поста: «Кукла»',
      'Сколько ищут этот товар, пока неизвестно',
      'О таком товаре пока ничего не накоплено',
      'Правил и эталонов пока нет',
    ])
  })
})
