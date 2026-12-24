import type { AiRequestUsage, WriterBudget } from './aiCost'
import type { AkSentPhrase } from './aiKnowledge'
import type { DemandPhrase } from './writerDemand'
import { plural } from './restockOrder'

/**
 * «Тексты для сайта» (23 ноября 2026) — что отвечает сервер
 * (server/utils/contentWriter.ts) форме нового товара
 * (pages/admin/products/new.vue) после «На сайт» в «Товарах поставщиков».
 */

export interface WriterCategory {
  id: string
  /** «Мальчикам › Машинки › Радиоуправляемые машинки» */
  path: string
}

export interface WrittenProduct {
  name: string
  /** HTML по формату сайта — разметка уже проверена на сервере */
  description: string
  seoDescription: string
  category: WriterCategory | null
  brand: { id: string, name: string } | null
  /** Бренд с товара, которого на сайте нет: ИИ его не ищет — человек создаёт его в окне формы (24.11.2026) */
  newBrand: string | null
  /** Что поправить руками: длины, вырезанная разметка, вода */
  warnings: string[]
}

export interface WrittenOfferProduct extends WrittenProduct {
  /** «anthropic/claude-sonnet-5-5» */
  model: string
  /** Фото поста ушло модели */
  photo: boolean
  /** Токены и курс — строка «Расход» в карточке (24.11.2026); нет — ответ сервера старой сборки */
  usage?: AiRequestUsage
  /** Бюджет ИИ после этого ответа (24.11.2026); null — журнала нет или база не ответила */
  budget?: WriterBudget | null
  /**
   * Когда ответ сохранён у товара поставщика (26.11.2026) — после перезагрузки
   * форма возьмёт его, а не попросит ИИ снова. null — не сохранился (до
   * миграции 20261126120000 колонки нет); нет поля — сервер старой сборки.
   */
  savedAt?: string | null
  /**
   * Запросы покупателей, которые ушли модели вместе с товаром (27.11.2026):
   * фраза и поисков в месяц. Пусто — спроса по товару нет, текст написан без
   * него; нет поля — ответ сервера старой сборки.
   */
  demand?: DemandPhrase[]
  /**
   * Запросы, по которым Google уже показывает сайт, — ушли модели из
   * «Прокачать ИИ» (3.12.2026): фраза и показов за 3 месяца. Нет поля —
   * ответ сервера старой сборки.
   */
  site?: AkSentPhrase[]
  /** Правил владельца из «Прокачать ИИ», которые ушли модели */
  rules?: number
  /**
   * Варианты группы, под которые написан текст (14.12.2026): форма берёт
   * готовый текст, только если подтверждены те же цвета. Нет поля — текст
   * на один товар.
   */
  colors?: string[]
  /**
   * Какие из отданных модели запросов (СПРОС и ПОИСК ПО САЙТУ) есть в тексте —
   * сверка сервера по словам (14.12.2026). Нет поля — ответ старой сборки.
   */
  inText?: string[]
  /** Выдача Google по виду товара перед текстом (server/utils/writerEyes.ts) */
  eyes?: 'fresh' | 'checked' | 'no_money' | 'off' | 'limit' | 'failed' | 'none'
  /** Ушли ли модели слова из базы знаний «Как ищут покупатели» */
  knowledge?: boolean
}

/** Что Описатель знает о товаре до нажатия «Сгенерировать» (24.12.2026) */
export interface WriterBrief {
  /** Читатель: что прочитано в посте; form — поста нет, взято вписанное в форму */
  read: { name: string, article: string | null, form?: boolean }
  /** Оценщик: запросы покупателей и поисков в месяц — главный первым */
  demand: DemandPhrase[]
  /** Свежая выдача Google по виду товара; не смотрели 30 дней — null */
  serp: { total: number, shops: number } | null
  /** Слов о таком товаре в базе «Как ищут покупатели» */
  words: number
  /** Запросов, по которым Google уже показывает сайт */
  site: number
  /** Правил владельца и эталонов товаров */
  rules: number
  gold: number
  /** Продавец: у скольких человек этот товар в корзине и в избранном; товар ещё не заведён — нет */
  interest?: { carts: number, wishes: number } | null
}

export interface BriefLine { who: 'reader' | 'assessor' | 'main' | 'seller' | 'you', name: string, text: string }

/** Кто что передал Описателю — строками карточки; пустое названо прямо, а не спрятано */
export function briefLines(b: WriterBrief): BriefLine[] {
  const count = (n: number, one: string, few: string, many: string) => `${n.toLocaleString('ru-RU')} ${plural(n, one, few, many)}`
  const [main, ...more] = b.demand
  const demand = main
    ? `«${main.phrase}» ищут ${count(main.volume, 'раз', 'раза', 'раз')} в месяц${more.length ? `, и ещё ${count(more.length, 'запрос', 'запроса', 'запросов')}` : ''}`
    : 'Сколько ищут этот товар, пока неизвестно'
  const known = [b.words ? count(b.words, 'слово покупателей', 'слова покупателей', 'слов покупателей') : '', b.site ? count(b.site, 'запрос, по которому нас видно в Google', 'запроса, по которым нас видно в Google', 'запросов, по которым нас видно в Google') : ''].filter(Boolean)
  const yours = [b.rules ? count(b.rules, 'правило', 'правила', 'правил') : '', b.gold ? count(b.gold, 'эталон', 'эталона', 'эталонов') : ''].filter(Boolean)
  const wanted = [b.interest?.carts ? `В корзине у ${count(b.interest.carts, 'человека', 'человек', 'человек')}` : '', b.interest?.wishes ? `в избранном у ${count(b.interest.wishes, 'человека', 'человек', 'человек')}` : ''].filter(Boolean)
  if (wanted[0])
    wanted[0] = wanted[0][0]!.toUpperCase() + wanted[0].slice(1)
  return [
    { who: 'reader', name: 'Читатель', text: `${b.read.form ? 'Поста нет, беру из формы' : 'Из поста'}: «${b.read.name}»${b.read.article ? `, арт. ${b.read.article}` : ''}` },
    { who: 'assessor', name: 'Оценщик', text: `${demand}${b.serp ? `. В выдаче Google магазинов ${b.serp.shops} из ${b.serp.total}` : ''}` },
    { who: 'main', name: 'Библиотека', text: known.length ? known.join(' и ') : 'О таком товаре пока ничего не накоплено' },
    ...(b.interest ? [{ who: 'seller' as const, name: 'Продавец', text: wanted.length ? wanted.join(', ') : 'В корзинах и избранном этого товара сейчас нет' }] : []),
    { who: 'you', name: 'Вы', text: yours.length ? yours.join(' и ') : 'Правил и эталонов пока нет' },
  ]
}

/**
 * Ответ ИИ, сохранённый у товара поставщика (`supplier_offers.written_texts`,
 * 26.11.2026). Остатка бюджета в нём нет: он устаревает.
 */
export type SavedOfferProduct = Omit<WrittenOfferProduct, 'budget' | 'savedAt'> & {
  /** Когда ИИ написал — ISO */
  writtenAt: string
}

/** Что сохранить из ответа: всё, кроме остатка бюджета */
export function toSavedOfferProduct(result: WrittenOfferProduct, writtenAt: string): SavedOfferProduct {
  return {
    name: result.name,
    description: result.description,
    seoDescription: result.seoDescription,
    category: result.category,
    brand: result.brand,
    newBrand: result.newBrand,
    warnings: result.warnings,
    model: result.model,
    photo: result.photo,
    ...(result.usage ? { usage: result.usage } : {}),
    ...(result.demand ? { demand: result.demand } : {}),
    ...(result.site ? { site: result.site } : {}),
    ...(result.rules !== undefined ? { rules: result.rules } : {}),
    ...(result.colors?.length ? { colors: result.colors } : {}),
    ...(result.inText ? { inText: result.inText } : {}),
    ...(result.eyes ? { eyes: result.eyes } : {}),
    ...(result.knowledge !== undefined ? { knowledge: result.knowledge } : {}),
    writtenAt,
  }
}

const EYES = ['fresh', 'checked', 'no_money', 'off', 'limit', 'failed', 'none'] as const
const isObject = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v)

/**
 * Сохранённые тексты из базы по номерам товаров поста. Берутся только целые
 * ответы: запись не той формы молча пропускается — форма тогда предложит
 * «Сгенерировать», а не подставит обрывок.
 */
export function savedOfferTexts(raw: unknown): Record<string, SavedOfferProduct> {
  const texts: Record<string, SavedOfferProduct> = {}
  if (!isObject(raw))
    return texts
  for (const [key, v] of Object.entries(raw)) {
    if (!/^\d{1,3}$/.test(key) || !isObject(v))
      continue
    const { name, description, seoDescription, model, writtenAt, category, brand, usage } = v
    const whole = typeof name === 'string' && typeof description === 'string' && typeof seoDescription === 'string'
      && typeof model === 'string' && typeof writtenAt === 'string' && !Number.isNaN(Date.parse(writtenAt))
    if (!whole)
      continue
    texts[key] = {
      name,
      description,
      seoDescription,
      category: isObject(category) && typeof category.id === 'string' && typeof category.path === 'string'
        ? { id: category.id, path: category.path }
        : null,
      brand: isObject(brand) && typeof brand.id === 'string' && typeof brand.name === 'string'
        ? { id: brand.id, name: brand.name }
        : null,
      newBrand: typeof v.newBrand === 'string' && v.newBrand ? v.newBrand : null,
      warnings: Array.isArray(v.warnings) ? v.warnings.filter((w): w is string => typeof w === 'string') : [],
      model,
      photo: v.photo === true,
      ...(savedUsage(usage) ? { usage: savedUsage(usage)! } : {}),
      ...(Array.isArray(v.demand) ? { demand: savedDemand(v.demand) } : {}),
      ...(Array.isArray(v.site) ? { site: savedSite(v.site) } : {}),
      ...(typeof v.rules === 'number' && Number.isInteger(v.rules) && v.rules >= 0 ? { rules: v.rules } : {}),
      ...(Array.isArray(v.colors) && v.colors.every(c => typeof c === 'string') ? { colors: v.colors as string[] } : {}),
      ...(Array.isArray(v.inText) && v.inText.every(c => typeof c === 'string') ? { inText: v.inText as string[] } : {}),
      ...(typeof v.eyes === 'string' && EYES.includes(v.eyes as never) ? { eyes: v.eyes as WrittenOfferProduct['eyes'] } : {}),
      ...(typeof v.knowledge === 'boolean' ? { knowledge: v.knowledge } : {}),
      writtenAt,
    }
  }
  return texts
}

function savedSite(raw: unknown[]): AkSentPhrase[] {
  return raw.filter((p): p is AkSentPhrase => isObject(p) && typeof p.phrase === 'string' && typeof p.impressions === 'number' && Number.isFinite(p.impressions))
    .map(p => ({ phrase: p.phrase, impressions: p.impressions }))
}

function savedDemand(raw: unknown[]): DemandPhrase[] {
  return raw.filter((p): p is DemandPhrase => isObject(p) && typeof p.phrase === 'string' && typeof p.volume === 'number' && Number.isFinite(p.volume))
    .map(p => ({ phrase: p.phrase, volume: p.volume }))
}

const count = (x: unknown): number | null => typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : null

/** Расход сохранённого ответа — для строки «Расход»; без входа и выхода строки нет */
function savedUsage(raw: unknown): AiRequestUsage | null {
  if (!isObject(raw))
    return null
  const input = count(raw.input)
  const output = count(raw.output)
  if (input === null || output === null)
    return null
  const rate = raw.rate
  return {
    input,
    cacheWrite: count(raw.cacheWrite) ?? 0,
    cacheRead: count(raw.cacheRead) ?? 0,
    output,
    rate: isObject(rate) && count(rate.kzt) && typeof rate.date === 'string'
      ? { kzt: rate.kzt as number, date: rate.date, ...(rate.stale === true ? { stale: true } : {}) }
      : null,
  }
}

/** Что подставить в форму товара: поле получает значение, пока его не трогали */
export interface AiProductFill {
  name: string
  description: string
  seoDescription: string
  categoryId: string | null
  brandId: string | null
}

const colorKey = (c: string) => c.trim().toLowerCase().replace(/ё/g, 'е')

/** Текст написан под эти же варианты — набор цветов совпал без учёта порядка и регистра */
export function sameWrittenColors(written: readonly string[] | undefined, colors: readonly string[]): boolean {
  if (!written?.length)
    return false
  const a = [...new Set(written.map(colorKey))].sort()
  const b = [...new Set(colors.map(colorKey))].sort()
  return a.length === b.length && a.every((c, i) => c === b[i])
}
