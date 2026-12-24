import type { AgentResultData, DayRow, ResultExample } from '../../utils/aiAgentResults'
import { describe, expect, it } from 'vitest'
import { draftSystem, skippedPages } from '../../utils/aiAgentDrafts'
import { pickExamples, resultDue, resultDueDay, resultExamplesBlock, resultVerdict, resultWindows, windowSum } from '../../utils/aiAgentResults'

/** Агент «Прокачать ИИ», шаг 3 (7.12.2026): проверка результата через 4 недели */

const w = (clicks: number, impressions: number, position: number | null) => ({ clicks, impressions, position })
function data(b: ReturnType<typeof w>, a: ReturnType<typeof w>, site: [number, number] = [100, 100]): AgentResultData {
  return {
    before: { start: '2026-11-08', end: '2026-12-05', ...b },
    after: { start: '2026-12-09', end: '2027-01-05', ...a },
    site: { before: w(site[0], 1000, 20), after: w(site[1], 1000, 20) },
  }
}

describe('окна и срок проверки', () => {
  it('«до» — 28 дней перед днём одобрения по Алматы, «после» — 28 дней с третьего дня', () => {
    // 6.12 в 20:00 UTC — уже 7.12 в Алматы
    expect(resultWindows('2026-12-06T20:00:00Z')).toEqual({
      before: { start: '2026-11-09', end: '2026-12-06' },
      after: { start: '2026-12-10', end: '2027-01-06' },
    })
  })
  it('проверка — когда окно «после» целиком есть в Search Console (3 дня задержки)', () => {
    const decided = '2026-12-06T06:00:00Z' // 6.12, «после» — 9.12–5.01
    expect(resultDueDay(decided)).toBe('2027-01-08')
    expect(resultDue(decided, new Date('2027-01-07T12:00:00Z'))).toBe(false)
    expect(resultDue(decided, new Date('2027-01-08T12:00:00Z'))).toBe(true)
  })
})

describe('windowSum', () => {
  it('место — средневзвешенное по показам, дни вне окна не в счёт', () => {
    const rows: DayRow[] = [
      { date: '2026-12-01', clicks: 1, impressions: 30, position: 10 },
      { date: '2026-12-02', clicks: 2, impressions: 10, position: 20 },
      { date: '2026-12-20', clicks: 9, impressions: 99, position: 1 },
    ]
    expect(windowSum(rows, { start: '2026-11-08', end: '2026-12-05' })).toEqual({ clicks: 3, impressions: 40, position: 12.5 })
    expect(windowSum(rows, { start: '2027-01-01', end: '2027-01-28' })).toEqual({ clicks: 0, impressions: 0, position: null })
  })
})

describe('resultVerdict', () => {
  it('место выше на 1+ — поднял', () => {
    expect(resultVerdict(data(w(2, 200, 14.2), w(5, 260, 9.8)))).toBe('better')
  })
  it('место выше, но показы упали больше чем вдвое — не поднял', () => {
    expect(resultVerdict(data(w(2, 200, 14.2), w(2, 80, 12)))).toBe('same')
  })
  it('клики выросли вместе с сезоном сайта — не заслуга текста', () => {
    // сайт ×2 в декабре, страница ×2 — без изменений
    expect(resultVerdict(data(w(5, 200, 12), w(10, 210, 12.3), [100, 200]))).toBe('same')
  })
  it('клики выросли сильнее сайта в 1,5 раза — поднял', () => {
    expect(resultVerdict(data(w(5, 200, 12), w(16, 210, 12.3), [100, 200]))).toBe('better')
  })
  it('место ниже на 1+ — опустилась', () => {
    expect(resultVerdict(data(w(3, 200, 11), w(3, 200, 13)))).toBe('worse')
  })
  it('место выше, а клики упали вдвое сильнее сайта — без изменений', () => {
    expect(resultVerdict(data(w(10, 200, 14), w(2, 200, 12)))).toBe('same')
  })
  it('мало показов в обоих окнах — судить не по чему', () => {
    expect(resultVerdict(data(w(0, 4, 30), w(0, 6, 20)))).toBe('no-data')
  })
  it('до текста Google страницу не показывал, после — показывает', () => {
    expect(resultVerdict(data(w(0, 0, null), w(1, 40, 18)))).toBe('better')
  })
  it('после текста страница пропала из выдачи — опустилась', () => {
    expect(resultVerdict(data(w(2, 120, 12), w(0, 3, 40)))).toBe('worse')
  })
})

describe('образцы', () => {
  const ex = (name: string, kind: 'product' | 'category', b: number, a: number): ResultExample => ({
    kind,
    name,
    queries: [{ phrase: `${name} купить`, impressions: 50, position: 12 }],
    after: kind === 'product' ? { description: `<p>Описание <b>${name}</b></p>`, meta_description: `SEO ${name}` } : { seo_text: `<p>Раздел ${name}</p>`, seo_title: `Заголовок ${name}` },
    result: data(w(2, 200, b), w(5, 200, a)),
  })
  it('только тот же вид страниц, сильнее всего поднявшие место — первыми', () => {
    const picked = pickExamples([ex('А', 'product', 14, 12), ex('Б', 'product', 20, 9), ex('В', 'category', 30, 5), ex('Г', 'product', 15, 10)], 'product')
    expect(picked.map(e => e.name)).toEqual(['Б', 'Г'])
  })
  it('блок: итог, запросы, SEO и текст без разметки; пусто — пустая строка', () => {
    const block = resultExamplesBlock([ex('Толокар', 'product', 14.2, 9.8)])
    expect(block).toContain('ПРИМЕРЫ, КОТОРЫЕ СРАБОТАЛИ')
    expect(block).toContain('«Толокар» — после текста: 14,2-е место → 9,8-е место')
    expect(block).toContain('Запросы: «Толокар купить»')
    expect(block).toContain('SEO: SEO Толокар')
    expect(block).toContain('Текст: Описание Толокар')
    expect(block).not.toContain('<p>')
    expect(resultExamplesBlock([])).toBe('')
  })
  it('образцы встают в задание модели между правилами и форматом ответа', () => {
    const s = draftSystem('product', ['Пиши «толокар»'], 'ПРИМЕРЫ, КОТОРЫЕ СРАБОТАЛИ …')
    expect(s.indexOf('толокар')).toBeLessThan(s.indexOf('ПРИМЕРЫ, КОТОРЫЕ СРАБОТАЛИ'))
    expect(s.indexOf('ПРИМЕРЫ, КОТОРЫЕ СРАБОТАЛИ')).toBeLessThan(s.indexOf('ЧТО ДЕЛАЕМ'))
    expect(draftSystem('product', [])).not.toContain('ПРИМЕРЫ')
  })
})

describe('skippedPages после проверки', () => {
  const now = new Date('2027-02-10T10:00:00Z')
  const d = (id: string, verdict: string | null, resultAt: string | null) => ({ page_kind: 'product' as const, product_id: id, category_id: null, status: 'approved' as const, decided_at: '2026-12-06T06:00:00Z', result_verdict: verdict, result_at: resultAt })
  it('поднятую страницу не трогаем 90 дней после проверки; не помог или давно — снова в очереди', () => {
    const s = skippedPages([
      d('better', 'better', '2027-01-08T06:00:00Z'),
      d('same', 'same', '2027-01-08T06:00:00Z'),
      d('worse', 'worse', '2027-01-08T06:00:00Z'),
      d('old', 'better', '2026-10-01T06:00:00Z'),
      d('unchecked', null, null),
    ], now)
    expect([...s]).toEqual(['product:better'])
  })
})
