import type { GiftFacts } from '@/constants/giftPages'
import type { GiftCandidate, GiftCategory, GiftRules } from '@/utils/giftPages'
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { GIFT_LINKS, GIFT_TONES } from '@/constants/giftLinks'
import { GIFT_PAGES, giftPageBySlug, giftPagePath } from '@/constants/giftPages'
import { formatTenge } from '@/utils/formatPrice'
import { ageLabel, allGifts, classGifts, giftCandidates, orderLimit, pickVaried, selectGifts, shortGiftName } from '@/utils/giftPages'

/**
 * Подборки подарков (`/podarki/**`), 27 декабря 2026. Товары на страницу
 * попадают правилом, поэтому проверяем само правило, а не список.
 */

const categories: GiftCategory[] = [
  { id: 'girls', slug: 'girls', parent_id: null },
  { id: 'dolls', slug: 'kukly', parent_id: 'girls' },
  { id: 'boys', slug: 'boys', parent_id: null },
  { id: 'cars', slug: 'mashinki', parent_id: 'boys' },
  { id: 'art', slug: 'creativity', parent_id: null },
]
const rules: GiftRules = {
  gender: 'female',
  sections: ['girls', 'creativity'],
  excludedSlugs: ['lishniy'],
  ageFrom: 36,
  ageTo: 144,
}

let n = 0
function gift(over: Partial<GiftCandidate> = {}): GiftCandidate {
  n++
  return { id: `id-${n}`, slug: `slug-${String(n).padStart(3, '0')}`, price: 2000, final_price: null, stock_quantity: 20, gender: 'female', min_age_months: 36, category_id: 'dolls', brand_id: 'b1', ...over }
}
const slugs = (list: GiftCandidate[]) => list.map(p => p.slug)

describe('orderLimit — сколько штук можно заказать', () => {
  it('80 % остатка вниз, но хотя бы одна', () => {
    expect([null, undefined, 0, -3, 1, 2, 10, 15, 118].map(orderLimit)).toEqual([0, 0, 0, 0, 1, 1, 8, 12, 94])
  })

  /* Правило живёт в четырёх местах: разойдутся — страница пообещает больше, чем даст корзина. */
  it('то же правило у карточки, выбора количества и корзины', () => {
    for (const file of ['components/global/ProductCard.vue', 'components/global/QuantitySelector.vue', 'pages/cart.vue'])
      expect(/Math\.floor\((?:stock|\([\w.]+ \|\| 0\)) \* 0\.8\)/.test(readFileSync(file, 'utf8')), file).toBe(true)
  })
})

describe('giftCandidates — кто годится в подарок', () => {
  const pick = (over: Partial<GiftCandidate>) => giftCandidates([gift(over)], categories, rules).length === 1

  it('товар «девочке» — из любого раздела, «для всех» — только из перечисленных и всего под ними', () => {
    expect(pick({ category_id: 'cars' })).toBe(true)
    expect(pick({ gender: 'unisex', category_id: 'dolls' })).toBe(true)
    expect(pick({ gender: 'unisex', category_id: 'art' })).toBe(true)
    expect(pick({ gender: 'unisex', category_id: 'cars' })).toBe(false)
    expect(pick({ gender: 'unisex', category_id: null })).toBe(false)
    expect(pick({ gender: 'male', category_id: 'dolls' })).toBe(false)
    expect(pick({ gender: null, category_id: 'dolls' })).toBe(false)
  })

  it('подарок и мальчику, и девочке (`gender: null`) — любой пол, но только из своих разделов', () => {
    const forAll = (over: Partial<GiftCandidate>) => giftCandidates([gift(over)], categories, { ...rules, gender: null }).length === 1
    for (const gender of ['female', 'male', 'unisex', null] as const) {
      expect(forAll({ gender, category_id: 'dolls' }), String(gender)).toBe(true)
      expect(forAll({ gender, category_id: 'cars' }), String(gender)).toBe(false)
    }
  })

  it('возраст — в границах включительно; не указан — не показываем', () => {
    expect(pick({ min_age_months: 36 })).toBe(true)
    expect(pick({ min_age_months: 144 })).toBe(true)
    expect(pick({ min_age_months: 18 })).toBe(false)
    expect(pick({ min_age_months: 168 })).toBe(false)
    expect(pick({ min_age_months: null })).toBe(false)
  })

  it('без остатка, без цены, без адреса и из списка лишних — нет', () => {
    expect(pick({ stock_quantity: 0 })).toBe(false)
    expect(pick({ price: 0 })).toBe(false)
    expect(pick({ slug: null })).toBe(false)
    expect(pick({ slug: 'lishniy' })).toBe(false)
  })

  it('лишний раздел закрывает всё, что под ним', () => {
    expect(giftCandidates([gift({ category_id: 'dolls' })], categories, { ...rules, excludedSections: ['girls'] })).toEqual([])
  })

  it('петля parent_id в данных не зацикливает', () => {
    const loop: GiftCategory[] = [{ id: 'a', slug: 'a', parent_id: 'b' }, { id: 'b', slug: 'girls', parent_id: 'a' }]
    expect(giftCandidates([gift({ gender: 'unisex', category_id: 'a' })], loop, rules)).toHaveLength(1)
  })
})

describe('classGifts — одинаковые на весь класс', () => {
  it('не дороже потолка и не меньше нужного числа штук — от того, сколько можно ЗАКАЗАТЬ', () => {
    const list = [
      gift({ slug: 'rovno', price: 3000, stock_quantity: 10 }), // 80 % от 10 — ровно 8
      gift({ slug: 'malo', price: 1000, stock_quantity: 9 }), // 7 штук
      gift({ slug: 'dorogo', price: 3001, stock_quantity: 50 }),
    ]
    expect(slugs(classGifts(list, { maxPrice: 3000, minPieces: 8, size: 12 }))).toEqual(['rovno'])
  })

  it('цена — со скидкой, как её увидит покупатель', () => {
    expect(classGifts([gift({ price: 3300, final_price: 2990 })], { maxPrice: 3000, minPieces: 8, size: 12 })).toHaveLength(1)
  })

  it('первыми — те, которых хватает на обычный класс, внутри — от дешёвых', () => {
    const list = [
      gift({ slug: 'dorozhe', price: 2900, stock_quantity: 40 }),
      gift({ slug: 'deshevo-no-malo', price: 900, stock_quantity: 12 }), // можно 9
      gift({ slug: 'deshevle', price: 1900, stock_quantity: 40 }),
    ]
    expect(slugs(classGifts(list, { maxPrice: 3000, minPieces: 8, size: 12 }))).toEqual(['deshevle', 'dorozhe', 'deshevo-no-malo'])
  })
})

describe('pickVaried — разные подарки, а не десять кукол', () => {
  it('по очереди из разных разделов и марок; на выходе — по цене', () => {
    const list = [
      gift({ slug: 'kukla-1', price: 1000, stock_quantity: 90 }),
      gift({ slug: 'kukla-2', price: 1100, stock_quantity: 80 }),
      gift({ slug: 'kukla-3', price: 1200, stock_quantity: 70 }),
      gift({ slug: 'kukla-drugoy-marki', price: 1300, stock_quantity: 2, brand_id: 'b2' }),
      gift({ slug: 'nabor', price: 500, stock_quantity: 1, category_id: 'art' }),
    ]
    expect(slugs(pickVaried(list, 3, 'female'))).toEqual(['nabor', 'kukla-1', 'kukla-drugoy-marki'])
    expect(slugs(list)).toEqual(['kukla-1', 'kukla-2', 'kukla-3', 'kukla-drugoy-marki', 'nabor'])
  })

  it('сначала «девочке», потом «для всех» — даже если тех больше на складе', () => {
    const list = [
      gift({ slug: 'vsem', gender: 'unisex', category_id: 'art', stock_quantity: 99 }),
      gift({ slug: 'ey', stock_quantity: 1 }),
    ]
    expect(slugs(pickVaried(list, 1, 'female'))).toEqual(['ey'])
  })

  /* `null === null` поставил бы вперёд товары, у которых пол просто не заполнен. */
  it('подарок всем: незаполненный пол вперёд не выходит, решает остаток', () => {
    const list = [
      gift({ slug: 'pol-ne-ukazan', gender: null, stock_quantity: 1 }),
      gift({ slug: 'mnogo', gender: 'unisex', stock_quantity: 9 }),
    ]
    expect(slugs(pickVaried(list, 1, null))).toEqual(['mnogo'])
  })
})

describe('selectGifts — вся страница', () => {
  const page = {
    rules,
    forClass: { maxPrice: 3000, minPieces: 8, size: 12 },
    perShelf: 10,
    blocks: [{ shelves: [{ id: 'a', to: 5000 }, { id: 'b', from: 5000, to: 10000 }, { id: 'c', from: 10000 }] }],
  }
  const shelvesOf = (list: GiftCandidate[], over: object) =>
    selectGifts(list, categories, { ...page, forClass: undefined, ...over }).shelves.map(s => [s.id, slugs(s.products)])

  it('граница бюджета — в нижнем: 5 000 это «до 5 000», 5 001 — уже следующий', () => {
    const list = [5000, 5001, 10000, 10001].map(price => gift({ slug: `p${price}`, price }))
    expect(selectGifts(list, categories, page).shelves.map(b => slugs(b.products))).toEqual([['p5000'], ['p5001', 'p10000'], ['p10001']])
  })

  it('товар стоит на странице один раз; пустую полку не показываем', () => {
    const picked = selectGifts([gift({ slug: 'vsem', price: 1500 }), gift({ slug: 'odin', price: 1500, stock_quantity: 1 })], categories, page)
    expect(slugs(picked.forClass)).toEqual(['vsem'])
    expect(picked.shelves.map(b => [b.id, slugs(b.products)])).toEqual([['a', ['odin']]])
    expect(slugs(allGifts(picked))).toEqual(['vsem', 'odin'])
  })

  it('страница без «всему классу»: дешёвое и многочисленное остаётся на полке', () => {
    expect(shelvesOf([gift({ slug: 'vsem', price: 1500, stock_quantity: 99 })], {})).toEqual([['a', ['vsem']]])
  })

  it('полка по разделу берёт и всё под ним, и названные поимённо из других разделов', () => {
    const list = [
      gift({ slug: 'kukla', category_id: 'dolls' }),
      gift({ slug: 'kraski', category_id: 'art' }),
      gift({ slug: 'kraski-s-kukloy', category_id: 'art' }),
    ]
    const blocks = [{ shelves: [{ id: 'kukly', sections: ['girls'], slugs: ['kraski-s-kukloy'] }] }, { shelves: [{ id: 'ostalnoe' }] }]
    expect(shelvesOf(list, { blocks })).toEqual([['kukly', ['kraski-s-kukloy', 'kukla']], ['ostalnoe', ['kraski']]])
  })

  it('полка по возрасту: границы включительно', () => {
    const list = [36, 72, 73].map(months => gift({ slug: `m${months}`, min_age_months: months }))
    const blocks = [{ shelves: [{ id: 'malyshu', ageTo: 72 }] }, { shelves: [{ id: 'na-vyrost', ageFrom: 73 }] }]
    expect(shelvesOf(list, { blocks })).toEqual([['malyshu', ['m36', 'm72']], ['na-vyrost', ['m73']]])
  })

  it('не влез на свою полку — дальше не идёт: третий толокар не «развивающая игрушка»', () => {
    const list = ['a', 'b', 'c'].map(slug => gift({ slug }))
    const blocks = [{ shelves: [{ id: 'kukly', sections: ['kukly'] }] }, { shelves: [{ id: 'ostalnoe' }] }]
    expect(shelvesOf(list, { blocks, perShelf: 2 })).toEqual([['kukly', ['a', 'b']]])
  })

  it('подарков нет — пусто, а не падение', () => {
    expect(selectGifts([], [], page)).toEqual({ forClass: [], shelves: [] })
  })
})

describe('подписи', () => {
  it('возраст — как на коробке', () => {
    expect([36, 72, 18, 0, null].map(ageLabel)).toEqual(['3+', '6+', '1+', '', ''])
  })

  it('короткое имя — до тире или запятой, дефис внутри слова не режет', () => {
    expect(shortGiftName('Антистресс-брелок Кейкап HZJJ-9 — 9 механических клавиш')).toBe('Антистресс-брелок Кейкап HZJJ-9')
    expect(shortGiftName('Каталка-твистер Капибара KS105G зелёная, с ковшом')).toBe('Каталка-твистер Капибара KS105G зелёная')
    expect(shortGiftName('Мяч 1,5 л')).toBe('Мяч 1,5 л')
    expect(shortGiftName('Кукла  Little Milly')).toBe('Кукла Little Milly')
  })
})

describe.each(GIFT_PAGES.map(page => [page.slug, page] as const))('страница %s', (slug, page) => {
  const sample = [{ name: 'Антистресс-брелок Кейкап HZJJ-9', price: 1290 }, { name: 'Музыкальный кактус', price: 2190 }]
  const shelves = page.blocks.flatMap(block => block.shelves)
  const facts: GiftFacts = { minPrice: 1290, maxPrice: 2190, forClass: page.forClass ? sample : [], shelves: Object.fromEntries(shelves.map(shelf => [shelf.id, sample])) }
  const nothing: GiftFacts = { minPrice: 0, maxPrice: 0, forClass: [], shelves: {} }
  const texts = [page.html, page.lead, page.forClass?.title, page.forClass?.lead, ...page.blocks.flatMap(b => [b.title, b.lead])].join(' ')

  it('адрес постоянный: латиница и дефисы, без года', () => {
    expect(slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    expect(slug).not.toMatch(/20\d\d/)
    expect(`${page.h1} ${texts}`).not.toMatch(/20\d\d/)
    expect(giftPageBySlug(slug)).toBe(page)
    expect(giftPagePath(slug)).toBe(`/podarki/${slug}`)
  })

  it('заголовок влезает в выдачу: до 65 знаков с названием магазина, начинается с темы', () => {
    const title = `${page.title({ ...facts, minPrice: 11900 })} | Ухтышка`
    expect(title.length).toBeLessThanOrEqual(65)
    expect(title.startsWith(page.h1)).toBe(true)
    expect(title).toContain(formatTenge(11900))
    expect(page.title(null)).not.toMatch(/₸/)
  })

  it('описание влезает в выдачу: до 170 знаков, с ценой и доставкой', () => {
    const description = page.description(facts)
    expect(description.length).toBeGreaterThan(110)
    expect(description.length).toBeLessThanOrEqual(170)
    expect(description).toContain(formatTenge(1290))
    expect(description).toMatch(/доставка/i)
  })

  it('в тексте нет вписанных руками цен: они протухнут', () => {
    expect(page.html).not.toMatch(/₸|тенге/)
  })

  it('в вопросах — живые товары; товаров нет — нет ни цен, ни «в наличии»', () => {
    expect(page.faq(facts).map(f => f.a).join(' ')).toContain(`Антистресс-брелок Кейкап HZJJ-9 — ${formatTenge(1290)}`)
    const without = page.faq(nothing)
    expect(without.length).toBeGreaterThan(2)
    expect(new Set(without.map(f => f.q)).size).toBe(without.length)
    expect(without.map(f => `${f.q} ${f.a}`).join(' ')).not.toMatch(/класс|в наличии|на этой странице|undefined|NaN/i)
  })

  it.runIf(page.forClass)('«всему классу»: в ответе — сумма на обычный класс', () => {
    expect(page.faq(facts).map(f => f.a).join(' ')).toContain(formatTenge(1290 * page.forClass!.size))
  })

  it('ссылки — на разделы сайта, без хвостовой черты и повторов', () => {
    const links = [...page.html.matchAll(/href="([^"]+)"/g)].map(m => m[1]!)
    for (const href of [...links, ...page.sections.map(s => s.href), page.parent.href])
      expect(href).toMatch(/^\/catalog(?:\/[a-z0-9-]+)+$/)
    expect(new Set(page.sections.map(s => s.href)).size).toBe(page.sections.length)
    expect(new Set(page.heroSlugs).size).toBe(page.heroSlugs.length)
  })

  it('на подборку ссылаются её «родитель» и разделы, на которые она ведёт сама', () => {
    const link = GIFT_LINKS.find(l => l.path === giftPagePath(slug))
    expect([page.h1, page.crumb]).toContain(link?.name)
    expect(link?.tone).toBe(page.tone)
    expect([...link!.sections].sort()).toEqual([page.parent.href, ...page.sections.map(s => s.href)].sort())
  })

  it('каждому подходящему товару есть полка: ни цена, ни возраст не проваливаются в дыру', () => {
    const { gender, sections, ageFrom, ageTo } = page.rules
    const section: GiftCategory[] = [{ id: 'x', slug: sections[0]!, parent_id: null }]
    for (const price of [1, 4999, 5000, 5001, 10000, 10001, 999999]) {
      for (let months = ageFrom; months <= ageTo; months++) {
        const one = gift({ price, min_age_months: months, gender: gender ?? 'unisex', category_id: 'x', stock_quantity: 1 })
        expect(allGifts(selectGifts([one], section, page)), `${price} ₸, ${months} мес`).toHaveLength(1)
      }
    }
  })

  it('якоря на странице не повторяются, кнопки заставки ведут к её блокам', () => {
    const blockIds = [...(page.forClass ? ['klassu'] : []), ...page.blocks.map(b => b.id)]
    const ids = [...blockIds, ...shelves.filter(s => s.title).map(s => s.id)]
    expect(new Set(ids).size).toBe(ids.length)
    expect(new Set(shelves.map(s => s.id)).size).toBe(shelves.length)
    expect(page.jumps).toHaveLength(2)
    for (const { label, to } of page.jumps) {
      expect(blockIds).toContain(to)
      expect(label.length, label).toBeLessThanOrEqual(14)
    }
  })

  it('картинка превью лежит в public и она 1200×630', () => {
    const file = `public${page.ogImage}`
    expect(existsSync(file), file).toBe(true)
    const jpeg = readFileSync(file)
    // Размер — в заголовке кадра JPEG (SOF0/SOF2): высота, потом ширина
    let at = 2
    while (at < jpeg.length && ![0xC0, 0xC2].includes(jpeg[at + 1]!))
      at += 2 + jpeg.readUInt16BE(at + 2)
    expect([jpeg.readUInt16BE(at + 7), jpeg.readUInt16BE(at + 5)]).toEqual([1200, 630])
    expect(jpeg.length).toBeLessThan(200 * 1024)
  })
})

/** Контраст по WCAG: темы красят текст, а «на глаз видно» подводит. */
describe('цвета подборок', () => {
  const channel = (byte: number) => {
    const v = byte / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  const light = (hex: string) => {
    const [r, g, b] = hex.match(/[0-9a-f]{2}/gi)!.map(h => channel(Number.parseInt(h, 16)))
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
  }
  const contrast = (a: string, b: string) => {
    const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x)
    return (hi! + 0.05) / (lo! + 0.05)
  }

  it.each(Object.entries(GIFT_TONES))('%s: текст читается на своём фоне', (_, tone) => {
    // Заставка — градиент: проверяем на каждом его цвете
    for (const stop of tone['--gift-bg'].match(/#[0-9a-f]{6}/gi)!) {
      expect(contrast(tone['--gift-ink'], stop), `заголовок на ${stop}`).toBeGreaterThanOrEqual(7)
      expect(contrast(tone['--gift-ink-soft'], stop), `подзаголовок на ${stop}`).toBeGreaterThanOrEqual(4.5)
    }
    expect(contrast(tone['--gift-ink-dim'], '#ffffff')).toBeGreaterThanOrEqual(4.5)
    expect(contrast('#ffffff', tone['--gift-accent']), 'белое на кнопке').toBeGreaterThanOrEqual(4.5)
    expect(contrast(tone['--gift-accent-ink'], tone['--gift-tint']), 'ссылка в разделе').toBeGreaterThanOrEqual(4.5)
    expect(contrast(tone['--gift-accent-text'], '#ffffff'), 'надпись на белой кнопке').toBeGreaterThanOrEqual(4.5)
  })
})
