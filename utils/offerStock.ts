/**
 * «Есть у нас» на «Товарах поставщиков» (2 декабря 2026). Владелец: «бывает
 * такое что такой товар уже есть на складе основном — как он будет
 * добавляться, и почему в товарах от поставщиков нет прописи, что на складе
 * такой товар есть». На бою 2.12 (этот код по выгрузке): из 1 209 товаров в
 * 1 195 постах за 30 дней у 22 тот же артикул, что у нашего товара (это 17
 * наших товаров, 16 — с остатком на складе), ещё у 7 — артикул с хвостом
 * варианта. «На сайт» такой товар завести не давал, только если артикул
 * совпадал буква в букву; записанный чуть иначе (HW31 у поставщика, HW31/B
 * у нас, «po 1021» против «PO-1021») становился второй карточкой.
 *
 * Сверка — по артикулу. Названия у поставщика и у нас пишутся по-разному:
 * сходства названий от 0,6 на бою не нашлось ни разу.
 */

/** Наш товар для сверки — сервер берёт его из products */
export interface StockProduct {
  id: string
  name: string
  sku: string
  stock: number
  supplierId: string | null
  /** «Дозаказать (шт)» из карточки товара; 0 — не задано */
  restock: number
}

/** Наш товар у товара поставщика — что видят карточка и форма «На сайт» */
export interface StockMatch {
  id: string
  name: string
  sku: string
  stock: number
  /**
   * same — тот же артикул без учёта регистра, знаков и русских букв, похожих
   * на латинские; similar — у одного из артикулов лишний хвост варианта:
   * HW31 ↔ HW31/B, 2409-13 ↔ 2409-13IC
   */
  kind: 'same' | 'similar'
  /** Поставщик нашего товара против поставщика поста: тот же, не указан, другой */
  supplier: 'same' | 'none' | 'other'
  /** Имя поставщика нашего товара — когда он другой */
  supplierName: string | null
  /** Сколько дозаказать без отметки «В заказ»: «Дозаказать (шт)» товара, не задано — REORDER_DEFAULT */
  reorder: number
  /** Уже лежит в формирующемся заказе поставщику («Поставки») */
  ordered: { number: number, quantity: number } | null
}

/** Дозаказ, когда у товара не задано «Дозаказать (шт)», — как у «На сайт» */
export const REORDER_DEFAULT = 5
/** Наших товаров у одного товара поставщика — не больше */
export const STOCK_MATCH_LIMIT = 3
/** Короче тот же артикул не сверяем: «806» — да, «A1» совпадёт с чем попало */
const SAME_MIN = 3
/** Общее начало похожих артикулов — не короче: «HW31» ↔ «HW31/B» */
const SIMILAR_MIN = 4

/** Русские буквы, которые на фото не отличить от латинских: ИИ читает «НW31» вместо «HW31» */
const LOOKALIKE: Record<string, string> = { а: 'a', в: 'b', е: 'e', ё: 'e', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', с: 'c', т: 't', у: 'y', х: 'x' }

/** Артикул по частям — цифры и буквы отдельно, строчными: «HW-31/B» → hw · 31 · b */
export function articleParts(raw: string | null | undefined): string[] {
  if (!raw)
    return []
  const s = raw.toLowerCase().replace(/[авеёкмнорстух]/g, ch => LOOKALIKE[ch]!)
  return s.match(/\d+|\p{L}+/gu) ?? []
}

const joined = (parts: string[]) => parts.join('').length
const startsWith = (long: string[], short: string[]) => short.length < long.length && short.every((p, i) => p === long[i])

/** Наши товары, разобранные для сверки, — один раз на страницу */
export interface StockIndex {
  entries: { product: StockProduct, parts: string[] }[]
}

export function stockIndex(products: StockProduct[]): StockIndex {
  return { entries: products.map(product => ({ product, parts: articleParts(product.sku) })).filter(e => e.parts.length) }
}

/**
 * Наши товары с тем же или похожим артикулом: сначала тот же, потом похожие,
 * внутри — у кого больше на складе. Не цифра после общего начала — условие
 * похожего: «6035» и «60355», «9201» и «92017-B» — разные товары (на бою 2.12
 * это были говорящие птички против LEGO и тесто для лепки против куклы).
 */
export function matchStock(article: string | null | undefined, index: StockIndex): { product: StockProduct, kind: StockMatch['kind'] }[] {
  const a = articleParts(article)
  if (joined(a) < SAME_MIN)
    return []
  const out: { product: StockProduct, kind: StockMatch['kind'] }[] = []
  for (const { product, parts: b } of index.entries) {
    if (a.length === b.length && a.every((p, i) => p === b[i]))
      out.push({ product, kind: 'same' })
    else if ((startsWith(b, a) && joined(a) >= SIMILAR_MIN) || (startsWith(a, b) && joined(b) >= SIMILAR_MIN))
      out.push({ product, kind: 'similar' })
  }
  return out
    .sort((x, y) => (x.kind === y.kind ? 0 : x.kind === 'same' ? -1 : 1) || y.product.stock - x.product.stock || x.product.name.localeCompare(y.product.name, 'ru'))
    .slice(0, STOCK_MATCH_LIMIT)
}

/** Что сверка знает, кроме товаров: имена поставщиков и формирующиеся заказы */
export interface StockContext {
  index: StockIndex
  supplierNames: Map<string, string>
  /** id товара → его строка в формирующемся заказе */
  ordered: Map<string, { number: number, quantity: number }>
}

/** Наши товары у товара поставщика — с поставщиком поста `postSupplierId` */
export function stockMatchesFor(article: string | null | undefined, ctx: StockContext, postSupplierId: string | null): StockMatch[] {
  return matchStock(article, ctx.index).map(({ product: p, kind }) => {
    const supplier = !p.supplierId ? 'none' : p.supplierId === postSupplierId ? 'same' : 'other'
    return {
      id: p.id,
      name: p.name,
      sku: p.sku,
      stock: p.stock,
      kind,
      supplier,
      supplierName: supplier === 'other' ? ctx.supplierNames.get(p.supplierId!) ?? null : null,
      reorder: p.restock > 0 ? p.restock : REORDER_DEFAULT,
      ordered: ctx.ordered.get(p.id) ?? null,
    }
  })
}

/** «на складе 7 шт.» / «на складе нет» */
export function stockText(stock: number): string {
  return stock > 0 ? `на складе ${stock} шт.` : 'на складе нет'
}

/** Остаток в конце предложения: точка сокращения «шт.» закрывает и его — не «шт..» */
export function stockSentence(stock: number): string {
  const text = stockText(stock)
  return text.endsWith('.') ? text : `${text}.`
}
