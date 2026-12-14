import type { TopicSite } from './offerDemand'
import type { OfferGuess } from './offerGuess'
import type { OfferNarrow } from './offerQueries'

/**
 * Вид товара поставщика (13.12.2026). Владелец про карточку робота-собаки:
 * «клиент не ищет так». Под товаром стояли показы Google и «На сайте» всей
 * темы «Роботы»: «лего роботы» со страницы бренда LEGO и 12 роботов сайта
 * вместе с LEGO Бэтменом и развивающим столиком. Вид — слова запроса разбора
 * ИИ («робот собака», utils/offerGuess.ts), и по ним считается своё:
 *   • на сайте — активные товары, у которых в названии, бренде или разделе
 *     есть все слова вида (как у тем в market_demand_summary, только все);
 *   • Google — запросы Search Console со всеми словами вида и запросы, по
 *     которым Google показывал страницы этих товаров: «кибер собака» нашей
 *     S-Cyber Dog — слова «робот» в нём нет.
 * Тема остаётся фоном — её спрос и тренд.
 */

// Предлоги и слова, которые есть почти в любом запросе: вид по ним не различить
const STOP_WORDS = new Set(['для', 'и', 'в', 'во', 'с', 'со', 'на', 'по', 'от', 'из', 'к', 'ко', 'у', 'о', 'об', 'за', 'под', 'над', 'без', 'до', 'или', 'не'])
const STOP_STEMS = /^(?:игруш|детск|дет|ребен|малыш|набор|купит|цен|шт|см)$/

/**
 * Слова без регистра, ё → е, без окончаний, по 5 букв — как в сверке с
 * Kaspi (utils/kaspiMatch.ts): «роботы-собаки» → робот, собак. Казахские
 * буквы — часть слова, а не разделитель.
 */
export function kindStems(text: string): string[] {
  return wordStems(text, STOP_STEMS)
}

/** Основы слов без предлогов; skip — основы, которые не считать (у вида — общие слова вроде «игрушка») */
export function wordStems(text: string, skip: RegExp | null = null): string[] {
  const out: string[] = []
  for (const w of text.toLowerCase().replace(/ё/g, 'е').split(/[^\p{L}\p{N}]+/u)) {
    if (w.length < 2 || STOP_WORDS.has(w))
      continue
    const stem = /^\d+$/.test(w) || w.length <= 3 ? w : w.replace(/[аяыиеоуюйь]+$/, '').slice(0, 5)
    if (stem && !skip?.test(stem) && !out.includes(stem))
      out.push(stem)
  }
  return out
}

/** Все слова вида есть среди слов текста; пустой вид не подходит ничему */
export function kindFits(kind: readonly string[], stems: ReadonlySet<string> | readonly string[]): boolean {
  const has = (w: string) => ('has' in stems ? stems.has(w) : stems.includes(w))
  return kind.length > 0 && kind.every(has)
}

/** Свой товар для сверки: название, бренд и раздел одной строкой */
export interface KindProduct {
  id: string
  text: string
  inStock: boolean
}

/** Запрос Search Console последнего обновления знаний — по странице сайта */
export interface KindPhrase {
  phrase: string
  impressions: number
  /** Страница — карточка товара; иначе null */
  productId: string | null
}

export interface OfferKind {
  /** Слова вида */
  stems: string[]
  /** Своих активных товаров этого вида и сколько из них в наличии */
  ourTotal: number
  ourInStock: number
  /** Показы сайта в Google по запросам вида и страницам этих товаров за 3 месяца; null — не показывал */
  site: TopicSite | null
}

/**
 * Вид → свои товары и показы Google. `phrases` — запросы разбора ИИ;
 * запрос из одних общих слов вида не даёт. `stops` — «Не использовать».
 */
export function offerKinds(phrases: Iterable<string>, products: KindProduct[], scPhrases: KindPhrase[], stops: ReadonlySet<string> = new Set()): Record<string, OfferKind> {
  const productStems = products.map(p => ({ ...p, stems: new Set(kindStems(p.text)) }))
  const phraseStems = new Map<string, Set<string>>()
  const stemsOfPhrase = (phrase: string) => {
    let s = phraseStems.get(phrase)
    if (!s)
      phraseStems.set(phrase, s = new Set(kindStems(phrase)))
    return s
  }
  const out: Record<string, OfferKind> = {}
  for (const phrase of phrases) {
    const stems = kindStems(phrase)
    if (!stems.length || out[phrase])
      continue
    const ours = productStems.filter(p => kindFits(stems, p.stems))
    const ourIds = new Set(ours.map(p => p.id))
    const shows = new Map<string, number>()
    for (const p of scPhrases) {
      if (stops.has(p.phrase))
        continue
      if ((p.productId && ourIds.has(p.productId)) || kindFits(stems, stemsOfPhrase(p.phrase)))
        shows.set(p.phrase, (shows.get(p.phrase) ?? 0) + p.impressions)
    }
    let impressions = 0
    let top: [string, number] | null = null
    for (const [q, n] of shows) {
      impressions += n
      if (!top || n > top[1])
        top = [q, n]
    }
    out[phrase] = {
      stems,
      ourTotal: ours.length,
      ourInStock: ours.filter(p => p.inStock).length,
      site: impressions ? { impressions, queries: shows.size, top: top?.[0] ?? null } : null,
    }
  }
  return out
}

/** Свои товары вида — строка карточки и списка */
export function kindOursText(k: Pick<OfferKind, 'ourTotal' | 'ourInStock'>): string {
  return k.ourTotal ? `Таких на сайте ${k.ourTotal}, в наличии ${k.ourInStock}` : 'Таких на сайте нет'
}

/**
 * По какому запросу вид товара: самый частый запрос разбора ИИ (у поста из
 * нескольких товаров — по всем), иначе первый из них, иначе — из самого разбора.
 */
export function offerKindPhrase(type: Pick<OfferNarrow, 'phrase' | 'phrases'> | null | undefined, guess: (OfferGuess | null)[] | null | undefined): string | null {
  return type?.phrase ?? type?.phrases[0]?.phrase ?? guess?.find(g => g?.query)?.query ?? null
}
