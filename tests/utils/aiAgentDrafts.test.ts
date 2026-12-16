import { describe, expect, it } from 'vitest'
import { agentDayStart, agentQueue, categoryDemand, draftSystem, pageKey, parseDraftReply, productData, skippedPages } from '../../utils/aiAgentDrafts'

/** Агент «Прокачать ИИ», шаг 2 (5.12.2026): очередь «что переписать» и черновики */

function row(phrase: string, page: string, kind: string, id: string, impressions: number, position: number) {
  return {
    phrase,
    page,
    page_kind: kind,
    product_id: kind === 'product' ? id : null,
    category_id: kind === 'category' ? id : null,
    impressions,
    position,
  }
}

describe('agentQueue — страницы на 8–25 месте, частые первыми', () => {
  const rows = [
    row('толокар', '/catalog/products/t', 'product', 'p1', 300, 10),
    row('толокар детский', '/catalog/products/t', 'product', 'p1', 100, 14),
    row('кукла', '/catalog/products/k', 'product', 'p2', 900, 3),
    row('машинки', '/catalog/boys/mashinki', 'category', 'c1', 500, 18),
    row('машинки на каспи', '/catalog/boys/mashinki', 'category', 'c1', 20, 40),
    row('lego', '/brand/lego', 'brand', 'b1', 2000, 12),
    row('робот', '/catalog/products/r', 'product', 'p3', 50, 30),
  ]
  it('место по показам, без брендов, вне 8–25 — мимо', () => {
    const q = agentQueue(rows, new Set(), new Set(['машинки на каспи']))
    expect(q.map(p => `${p.kind}:${p.id}:${p.impressions}:${p.position}`)).toEqual(['category:c1:520:18.85', 'product:p1:400:11'])
    expect(q[0]!.phrases.map(p => p.phrase)).toEqual(['машинки'])
    expect(q[1]!.phrases.map(p => p.phrase)).toEqual(['толокар', 'толокар детский'])
  })
  it('пропущенные страницы не берёт', () => {
    expect(agentQueue(rows, new Set([pageKey('category', 'c1')]), new Set()).map(p => p.id)).toEqual(['p1'])
  })
})

describe('спрос (шаг 4)', () => {
  const rows = [
    row('толокар', '/catalog/products/t', 'product', 'p1', 300, 10),
    row('кукла', '/catalog/products/k', 'product', 'p2', 50, 12),
    row('мяч', '/catalog/products/m', 'product', 'p3', 900, 12),
    row('машинки', '/catalog/boys/mashinki', 'category', 'c1', 100, 18),
  ]
  it('вперёд — с бо́льшим спросом, без цифры — после, при равном — по показам', () => {
    const demand = new Map([['product:p1', 1200], ['product:p2', 5000], ['category:c1', 1200]])
    expect(agentQueue(rows, new Set(), new Set(), demand).map(p => `${p.id}:${p.demand}`)).toEqual(['p2:5000', 'p1:1200', 'c1:1200', 'p3:null'])
  })
  it('страница меньше 30 показов за 3 месяца — мимо, какой бы ни был спрос (проверка 6.12)', () => {
    // Бой 6.12: поезд с 2 показами и спросом 22 520 стоял впереди «Машинок» с 509
    const few = [row('поезд', '/catalog/products/p', 'product', 'tiny', 2, 10), row('машинки', '/catalog/boys/mashinki', 'category', 'big', 509, 24), row('кукла', '/catalog/products/k', 'product', 'edge', 30, 12)]
    const demand = new Map([['product:tiny', 22520], ['category:big', 13200], ['product:edge', 100]])
    expect(agentQueue(few, new Set(), new Set(), demand).map(p => p.id)).toEqual(['big', 'edge'])
  })
  it('спрос раздела — тема большинства товаров в нём и в подразделах, а не наибольший', () => {
    const cats = [{ id: 'root', parent_id: null }, { id: 'child', parent_id: 'root' }, { id: 'other', parent_id: null }]
    // Бой 6.12: один поезд-трансформер с темой «Трансформеры» отдавал «Конструкторам» 22 520
    const topics = new Map([['a', { topic: 'constructor', volume: 3780 }], ['b', { topic: 'constructor', volume: 3780 }], ['c', { topic: 'transformers', volume: 22520 }], ['d', { topic: 'doll', volume: 19800 }]])
    const d = categoryDemand(cats, [{ id: 'a', category_id: 'child' }, { id: 'b', category_id: 'child' }, { id: 'c', category_id: 'child' }, { id: 'd', category_id: 'root' }, { id: 'e', category_id: 'other' }], topics)
    expect([...d.entries()].sort()).toEqual([['child', 3780], ['root', 3780]])
  })
  it('поровну — тема с бо́льшим спросом; у темы большинства нет числа — спрос раздела неизвестен', () => {
    const cats = [{ id: 'c1', parent_id: null }, { id: 'c2', parent_id: null }]
    const topics = new Map([['a', { topic: 't1', volume: 500 }], ['b', { topic: 't2', volume: 900 }], ['x', { topic: 't3', volume: null }], ['y', { topic: 't3', volume: null }], ['z', { topic: 't4', volume: 7000 }]])
    const d = categoryDemand(cats, [{ id: 'a', category_id: 'c1' }, { id: 'b', category_id: 'c1' }, { id: 'x', category_id: 'c2' }, { id: 'y', category_id: 'c2' }, { id: 'z', category_id: 'c2' }], topics)
    expect([...d.entries()].sort()).toEqual([['c1', 900], ['c2', null]])
  })
})

describe('skippedPages', () => {
  const now = new Date('2026-12-05T10:00:00Z')
  it('ждущие, отклонённые и одобренные за 4 недели; просроченные и давние — снова в очередь', () => {
    const d = (id: string, status: 'pending' | 'approved' | 'rejected' | 'expired' | 'outdated', decided: string | null) => ({ page_kind: 'product' as const, product_id: id, category_id: null, status, decided_at: decided })
    const s = skippedPages([
      d('a', 'pending', null),
      d('b', 'rejected', '2026-01-01T00:00:00Z'),
      d('c', 'approved', '2026-11-20T00:00:00Z'),
      d('e', 'approved', '2026-10-01T00:00:00Z'),
      d('f', 'expired', null),
      d('g', 'outdated', null),
    ], now)
    expect([...s].sort()).toEqual(['product:a', 'product:b', 'product:c'])
  })
})

describe('parseDraftReply', () => {
  const clean = (html: string) => ({ html: html.replace(/<script.*?<\/script>/g, ''), warnings: [] as string[] })
  it('товар: описание и SEO описание; короткое SEO — предупреждение', () => {
    const r = parseDraftReply('product', '{"description":"<p>Толокар</p><script>x</script>","seo_description":"Толокар для детей"}', clean)
    expect(r.fields).toEqual({ description: '<p>Толокар</p>', seo_description: 'Толокар для детей' })
    expect(r.warnings[0]).toMatch(/SEO описание — 17 знаков/)
  })
  it('раздел: текст и заголовок; длинный заголовок и вода — предупреждения', () => {
    const r = parseDraftReply('category', JSON.stringify({ seo_title: 'Машинки для детей — купить в Алматы с доставкой по Казахстану | Ухтышка', seo_text: '<p>Широкий выбор машинок</p>' }), clean)
    expect(Object.keys(r.fields)).toEqual(['seo_text', 'seo_title'])
    expect(r.warnings.join(' ')).toMatch(/Google обрежет после 60.*Шаблонная вода/)
  })
  it('пустой текст или не JSON — ошибка', () => {
    expect(() => parseDraftReply('product', '{"description":"","seo_description":"x"}', clean)).toThrow('пустое описание')
    expect(() => parseDraftReply('category', 'нет', clean)).toThrow('не разобрался')
  })
})

describe('задание модели', () => {
  it('товар — название не меняем, правила владельца и формат', () => {
    const s = draftSystem('product', ['Пиши «толокар»'])
    expect(s).toContain('Название товара НЕ меняем')
    expect(s).toContain('ПРАВИЛА ВЛАДЕЛЬЦА МАГАЗИНА')
    expect(s).toContain('- Пиши «толокар»')
    expect(s).toContain('ЗАДАНИЕ: тексты для карточки товара')
  })
  it('правила SEO-стандарта (16.12.2026) — у Писателя в обоих видах, правила владельца — после него', () => {
    for (const kind of ['product', 'category'] as const)
      expect(draftSystem(kind)).toContain('SEO-СТАНДАРТ')
    const s = draftSystem('product', ['Пиши «толокар»'])
    expect(s.indexOf('SEO-СТАНДАРТ')).toBeLessThan(s.indexOf('ПРАВИЛА ВЛАДЕЛЬЦА'))
  })
  it('дАННЫЕ товара — без пустых строк, описание текстом', () => {
    expect(productData({ name: 'Толокар', brand: null, category: 'Толокары', sku: 'T1', price: 15990, age: null, color: null, description: '<h2>Был</h2><p>текст</p>' }))
      .toBe('ДАННЫЕ:\n- Название товара (не менять): Толокар\n- Раздел каталога: Толокары\n- Код модели: T1\n- Цена (₸): 15990\n- Текущее описание (переписываем): Был текст')
  })
  it('день по Алматы', () => {
    expect(agentDayStart(new Date('2026-12-04T19:30:00Z'))).toBe('2026-12-05T00:00:00+05:00')
  })
})
