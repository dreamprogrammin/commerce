import type { ScNames, ScProduct } from '../../utils/searchConsole'
import { describe, expect, it } from 'vitest'
import {
  scClicks,
  scDays,
  scImpressions,
  scMergePages,
  scPageLines,
  scPageRef,
  scParseKeyFile,
  scPath,
  scPeriod,
  scPlace,
  scProductLines,
  scShiftDay,
  scTotals,
} from '../../utils/searchConsole'

/**
 * «Сайт в Google» (2.12.2026): адреса Search Console → страницы сайта, окно
 * дат по последнему дню с данными, списки карточки и файл ключа. Адреса и
 * порядок цифр — как в выгрузке боя 2.12.
 */

describe('scPath — путь страницы из адреса Search Console', () => {
  it('без домена, запроса, якоря и «/» в конце', () => {
    expect(scPath('https://uhti.kz/')).toBe('/')
    expect(scPath('https://uhti.kz')).toBe('/')
    expect(scPath('https://uhti.kz/catalog/girls/')).toBe('/catalog/girls')
    expect(scPath('http://www.uhti.kz/brand/cada?utm=1#top')).toBe('/brand/cada')
    expect(scPath('https://uhti.kz/catalog/%D0%BA%D1%83%D0%BA%D0%BB%D1%8B')).toBe('/catalog/куклы')
  })

  it('чужой адрес и похожий домен — мимо', () => {
    expect(scPath('https://example.com/catalog')).toBeNull()
    expect(scPath('https://uhti.kz.evil.com/')).toBeNull()
    expect(scPath('https://notuhti.kz/')).toBeNull()
  })
})

describe('scPageRef — что за страница', () => {
  it('главная, каталог, раздел, раздел с брендом, бренд, бренды, товар', () => {
    expect(scPageRef('/')).toEqual({ kind: 'home', slug: null, brand: null })
    expect(scPageRef('/catalog')).toEqual({ kind: 'catalog', slug: null, brand: null })
    expect(scPageRef('/catalog/girls/kukly/kukly-lol')).toEqual({ kind: 'category', slug: 'kukly-lol', brand: null })
    expect(scPageRef('/catalog/constructors-root/konstruktory-malchikam/brand/sluban')).toEqual({ kind: 'category-brand', slug: 'konstruktory-malchikam', brand: 'sluban' })
    expect(scPageRef('/brand/zuru')).toEqual({ kind: 'brand', slug: null, brand: 'zuru' })
    expect(scPageRef('/brands')).toEqual({ kind: 'brands', slug: null, brand: null })
    expect(scPageRef('/catalog/products/kvadrokopter-e88')).toEqual({ kind: 'product', slug: 'kvadrokopter-e88', brand: null })
  })

  it('непонятное — «страница»', () => {
    expect(scPageRef('/privacy-policy').kind).toBe('other')
    expect(scPageRef('/catalog/products/a/b').kind).toBe('other')
    expect(scPageRef('/catalog/girls/brand').kind).toBe('other')
    expect(scPageRef('/catalog/brand/sluban').kind).toBe('other')
    expect(scPageRef('/brand/a/b').kind).toBe('other')
  })
})

describe('scMergePages — по пути', () => {
  it('http, www и «/» в конце — одна страница: клики и показы складываются, позиция — средняя по показам', () => {
    const pages = scMergePages([
      { keys: ['https://uhti.kz/brand/lego'], clicks: 4, impressions: 300, position: 10 },
      { keys: ['http://uhti.kz/brand/lego/'], clicks: 1, impressions: 100, position: 30 },
      { keys: ['https://other.kz/brand/lego'], clicks: 9, impressions: 900, position: 1 },
      { keys: [], clicks: 1, impressions: 1, position: 1 },
    ])
    expect([...pages.keys()]).toEqual(['/brand/lego'])
    expect(pages.get('/brand/lego')).toEqual({ clicks: 5, impressions: 400, position: 15 })
  })

  it('без показов — позиции нет', () => {
    expect(scMergePages([{ keys: ['https://uhti.kz/'], clicks: 0, impressions: 0, position: 3 }]).get('/')!.position).toBeNull()
  })
})

describe('окно дат', () => {
  it('scShiftDay — через месяц и год', () => {
    expect(scShiftDay('2026-12-01', -1)).toBe('2026-11-30')
    expect(scShiftDay('2026-12-31', 1)).toBe('2027-01-01')
    expect(scShiftDay('2026-03-01', -1)).toBe('2026-02-28')
  })

  it('scPeriod — по последний день с данными (задержка Google) и такое же окно перед ним', () => {
    const dates = ['2026-11-27', '2026-11-29', '2026-11-28', 'мусор', '']
    expect(scPeriod(dates, 28)).toEqual({ start: '2026-11-02', end: '2026-11-29', prevStart: '2026-10-05', prevEnd: '2026-11-01' })
    expect(scPeriod(dates, 90)).toEqual({ start: '2026-09-01', end: '2026-11-29', prevStart: '2026-06-03', prevEnd: '2026-08-31' })
    expect(scPeriod([], 28)).toBeNull()
  })

  it('scTotals — только дни окна, позиция по показам', () => {
    const rows = [
      { keys: ['2026-11-01'], clicks: 9, impressions: 900, position: 1 },
      { keys: ['2026-11-02'], clicks: 2, impressions: 100, position: 10 },
      { keys: ['2026-11-29'], clicks: 3, impressions: 300, position: 20 },
    ]
    expect(scTotals(rows, '2026-11-02', '2026-11-29')).toEqual({ clicks: 5, impressions: 400, position: 17.5 })
    expect(scTotals(rows, '2026-12-01', '2026-12-28')).toEqual({ clicks: 0, impressions: 0, position: null })
  })

  it('scDays — 90 или 28', () => {
    expect(scDays('90')).toBe(90)
    expect(scDays(90)).toBe(90)
    expect(scDays('28')).toBe(28)
    expect(scDays(undefined)).toBe(28)
    expect(scDays('365')).toBe(28)
  })
})

function product(slug: string, patch: Partial<ScProduct> = {}): ScProduct {
  return { id: `id-${slug}`, name: `Товар ${slug}`, slug, stock: 10, minStock: 2, pending: 0, forming: 0, ...patch }
}
const pagesOf = (rows: [string, number, number, number][]) => scMergePages(rows.map(([path, clicks, impressions, position]) => ({ keys: [`https://uhti.kz${path}`], clicks, impressions, position })))

describe('scProductLines — что из наших товаров видят в Google', () => {
  it('по показам, с остатком; у порога — с учётом заказанного', () => {
    const pages = pagesOf([
      ['/catalog/products/advent', 3, 109, 9.9],
      ['/catalog/products/keycap', 0, 111, 4.8],
      ['/catalog/products/ordered', 0, 50, 6],
      ['/catalog/products/gone', 0, 3, 20],
      ['/catalog/products/hidden', 5, 500, 2],
      ['/catalog/girls', 0, 482, 11],
    ])
    const lines = scProductLines(pages, [
      product('advent', { stock: 1 }),
      product('keycap', { stock: 118 }),
      product('ordered', { stock: 1, pending: 5 }),
      product('gone', { stock: 0 }),
    ])
    expect(lines.map(l => [l.name, l.impressions, l.stock, l.low])).toEqual([
      ['Товар keycap', 111, 118, false],
      ['Товар advent', 109, 1, true],
      ['Товар ordered', 50, 1, false],
      ['Товар gone', 3, 0, true],
    ])
    expect(lines[1]).toMatchObject({ id: 'id-advent', path: '/catalog/products/advent', clicks: 3 })
  })

  it('не больше десяти; товар без показов не идёт', () => {
    const rows: [string, number, number, number][] = Array.from({ length: 12 }, (_, i) => [`/catalog/products/p${i}`, 0, i, 5])
    const lines = scProductLines(pagesOf(rows), rows.map((_, i) => product(`p${i}`)))
    expect(lines).toHaveLength(10)
    expect(lines[0]!.impressions).toBe(11)
    expect(lines.some(l => l.impressions === 0)).toBe(false)
  })
})

describe('scPageLines — ближе всего к кликам', () => {
  const names: ScNames = {
    categories: new Map([['girls', 'Игрушки для девочек'], ['tolokar', 'Толокары'], ['konstruktory-malchikam', 'Конструкторы мальчикам']]),
    brands: new Map([['lego', { id: 'b-lego', name: 'LEGO' }], ['sluban', { id: 'b-sluban', name: 'Sluban' }]]),
    products: new Map([['keycap', { id: 'p-keycap', name: 'Антистресс-брелок' }]]),
  }

  it('с 4-го по 20-е место и не реже 20 показов — по показам; названия и где править', () => {
    const lines = scPageLines(pagesOf([
      ['/brand/lego', 4, 719, 16.4],
      ['/catalog/kiddy/tolokar', 4, 704, 7.4],
      ['/catalog/girls', 0, 482, 11],
      ['/brand/cada', 5, 96, 3.9],
      ['/catalog/products/keycap', 0, 111, 4.8],
      ['/catalog/constructors-root/konstruktory-malchikam/brand/sluban', 0, 76, 11.9],
      ['/catalog/new', 0, 30, 15],
      ['/brand/far', 0, 500, 20.5],
      ['/brand/rare', 0, 19, 8],
      ['/', 4, 348, 16.3],
    ]), names)
    expect(lines.map(l => [l.title, l.kind, l.admin])).toEqual([
      ['LEGO', 'brand', '/admin/brands/b-lego'],
      ['Толокары', 'category', null],
      ['Игрушки для девочек', 'category', null],
      ['Главная', 'home', null],
      ['Антистресс-брелок', 'product', '/admin/products/p-keycap'],
      ['Конструкторы мальчикам · Sluban', 'category-brand', null],
      ['/catalog/new', 'other', null],
    ])
  })

  it('не больше восьми', () => {
    const rows: [string, number, number, number][] = Array.from({ length: 10 }, (_, i) => [`/brand/b${i}`, 0, 100 + i, 9])
    expect(scPageLines(pagesOf(rows), names)).toHaveLength(8)
  })
})

describe('тексты', () => {
  it('scPlace — место по средней позиции; со второй страницы — с номером страницы', () => {
    expect(scPlace(1)).toBe('1-е место')
    expect(scPlace(0.4)).toBe('1-е место')
    expect(scPlace(7.4)).toBe('7-е место')
    expect(scPlace(10.4)).toBe('10-е место')
    expect(scPlace(10.6)).toBe('11-е место, 2-я страница')
    expect(scPlace(16.4)).toBe('16-е место, 2-я страница')
    expect(scPlace(21)).toBe('21-е место, 3-я страница')
  })

  it('клики и показы — по числу', () => {
    expect(scClicks(1)).toBe('1 клик')
    expect(scClicks(2)).toBe('2 клика')
    expect(scClicks(11)).toBe('11 кликов')
    expect(scClicks(21)).toBe('21 клик')
    expect(scImpressions(0)).toBe('0 показов')
    expect(scImpressions(4)).toBe('4 показа')
    expect(scImpressions(6857)).toBe(`${(6857).toLocaleString('ru-RU')} показов`)
  })
})

describe('scParseKeyFile — JSON-файл ключа из Google Cloud', () => {
  const PEM = `-----BEGIN PRIVATE KEY-----\n${'A'.repeat(64)}\n-----END PRIVATE KEY-----\n`
  const file = (patch: Record<string, unknown> = {}) => JSON.stringify({ type: 'service_account', project_id: 'proj', client_email: 'Bot@Proj-123.iam.gserviceaccount.com', private_key: PEM, ...patch })

  it('ключ сервисного аккаунта — адрес строчными и закрытый ключ без хвостового перевода строки', () => {
    expect(scParseKeyFile(file())).toEqual({ email: 'bot@proj-123.iam.gserviceaccount.com', privateKey: PEM.trim() })
  })

  it('не тот файл — понятная причина', () => {
    expect(scParseKeyFile('не json')).toEqual({ error: expect.stringContaining('не JSON') })
    expect(scParseKeyFile(JSON.stringify({ installed: { client_id: 'x' } }))).toEqual({ error: expect.stringContaining('OAuth-клиента') })
    expect(scParseKeyFile(file({ type: 'authorized_user' }))).toEqual({ error: expect.stringContaining('нет ключа сервисного аккаунта') })
    expect(scParseKeyFile(file({ private_key: undefined }))).toEqual({ error: expect.stringContaining('нет ключа сервисного аккаунта') })
    expect(scParseKeyFile(file({ client_email: 'owner@gmail.com' }))).toEqual({ error: expect.stringContaining('не похож') })
    expect(scParseKeyFile(file({ private_key: 'обрезано' }))).toEqual({ error: expect.stringContaining('повреждён') })
    expect(scParseKeyFile('null')).toEqual({ error: expect.stringContaining('нет ключа') })
  })
})
