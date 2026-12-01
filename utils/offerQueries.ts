import type { DemandLevel } from './offerDemand'

/**
 * Точный спрос у товаров поставщиков (18 ноября 2026). Владелец 18.11:
 * «умный поиск товаров работает слишком широко, типа по запросу «куклы» —
 * нужно, чтобы он ещё узко работал и на основе этого собирал мне товары».
 * ИИ подбирает товару 2–3 запроса покупателя (server/utils/supplierQueries.ts),
 * DataForSEO отвечает, сколько их ищут (миграция 20261118120000). Здесь —
 * разбор фраз и уровень спроса по ним.
 */

/** Точный спрос для страницы — supplier_offer_demand(), миграция 20261118120000 */
export interface OfferNarrowSummary {
  /** Фраза → поисков в месяц; null — DataForSEO ответил «данных нет» */
  volumes: Record<string, number | null>
  /** Фраз ждут проверки */
  unchecked: number
  /** Прочитанных новых товаров без подобранных запросов */
  withoutQueries: number
  /**
   * Ответы DataForSEO на запросы разбора ИИ — как такую вещь ищут
   * (utils/offerGuess.ts, 22.11.2026); отдельно от volumes: границы уровней
   * точных фраз по ним не сдвигаются
   */
  guessVolumes: Record<string, number | null>
  /** Прочитанных новых товаров без разбора ИИ; null — нет миграции 20261122120000 */
  withoutGuess: number | null
  /** Проверка идёт */
  pending: boolean
  last: { status: 'pending' | 'done' | 'failed', error: string | null, items: number | null, sent: number, finishedAt: string | null } | null
  /** Товары новых постов по ответу DataForSEO — карточка «Спрос в Google» (demandCoverage); null — не посчиталось */
  coverage: DemandCoverage | null
}

/**
 * Товары новых постов по ответу DataForSEO (макет «SupplierChannels.dc.html»,
 * 1.12.2026): «Точный · Примерный · Ждут» на карточке «Спрос в Google». В
 * товарах, а не во фразах: владелец следит, у скольких товаров появилась
 * цифра. Четвёртая доля — «Без цифр»: проверено, а Google цифр не дал; без
 * неё доли не сходились бы с числом товаров («нужны только правдивые цифры»).
 */
export interface DemandCoverage {
  /** Цифра есть у точной фразы — по названию */
  exact: number
  /** Точной цифры нет, есть у примерного запроса разбора ИИ */
  approx: number
  /** Всё проверено, цифр нет — ищут слишком редко */
  none: number
  /** Фразы ещё не проверены или не подобраны */
  waiting: number
}

/** Пост для demandCoverage: товаров в нём и что о них известно */
export interface CoveragePost {
  items: number
  /** Точные фразы по товарам; null — ещё не подобраны */
  queries: string[][] | null
  /** Примерный запрос по товарам; null — разбора нет или он по прежнему правилу */
  guess: (string | null)[] | null
}

/**
 * Доли товаров. Цифра — поисков в месяц больше нуля; фраза проверена, если
 * она есть в ответах DataForSEO (null — «данных нет»). `guessOn` — есть ли
 * разбор ИИ (миграция 20261122120000); без него примерного запроса не ждём.
 */
export function demandCoverage(posts: CoveragePost[], volumes: Record<string, number | null>, guessVolumes: Record<string, number | null>, guessOn: boolean): DemandCoverage {
  const out: DemandCoverage = { exact: 0, approx: 0, none: 0, waiting: 0 }
  for (const post of posts) {
    for (let i = 0; i < post.items; i++) {
      const exact = post.queries?.[i] ?? []
      const guess = post.guess?.[i] ?? null
      if (exact.some(p => (volumes[p] ?? 0) > 0)) {
        out.exact++
        continue
      }
      if (guess && (guessVolumes[guess] ?? 0) > 0) {
        out.approx++
        continue
      }
      const waiting = post.queries == null
        || (guessOn && post.guess == null)
        || exact.some(p => !Object.hasOwn(volumes, p))
        || (!!guess && !Object.hasOwn(guessVolumes, guess))
      if (waiting)
        out.waiting++
      else
        out.none++
    }
  }
  return out
}

/** Фраз на один товар, не больше */
export const QUERIES_PER_ITEM = 3

/**
 * Фраза — как её примет Google Ads и как её сверит база: строчными, только
 * буквы, цифры и одиночные пробелы, 2–6 слов, до 60 знаков. Дефис и прочие
 * знаки — пробелом («человек-паук» → «человек паук»): со знаками DataForSEO
 * отклоняет всю задачу. Одно слово — не точный запрос («кукла»), мимо.
 */
export function normalizeQuery(raw: unknown): string | null {
  if (typeof raw !== 'string')
    return null
  const q = raw.toLocaleLowerCase('ru-RU').replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const words = q.split(' ')
  if (words.length < 2 || words.length > 6 || q.length > 60)
    return null
  // Только кириллица (с казахскими буквами), латиница и цифры — как проверка в базе
  // eslint-disable-next-line regexp/no-obscure-range -- а-я — ровно русский алфавит, как в базе
  if (!/^[0-9a-zа-яәғқңөұүһі ]+$/.test(q))
    return null
  return q
}

/** Фразы одного товара: годные, без повторов, не больше QUERIES_PER_ITEM */
export function normalizeQueries(list: unknown): string[] {
  if (!Array.isArray(list))
    return []
  const out: string[] = []
  for (const raw of list) {
    const q = normalizeQuery(raw)
    if (q && !out.includes(q))
      out.push(q)
    if (out.length === QUERIES_PER_ITEM)
      break
  }
  return out
}

/**
 * Ответ модели — `{ items: [{ id, queries }] }` → фразы по номерам товаров.
 * Чужие и повторные номера — мимо; JSON в ```json … ``` — тоже разбирается.
 */
export function parseQueriesReply(raw: string, ids: string[]): Map<string, string[]> {
  const text = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  const body = JSON.parse(text) as { items?: unknown }
  if (!Array.isArray(body?.items))
    throw new Error('В ответе модели нет списка items')
  const wanted = new Set(ids)
  const out = new Map<string, string[]>()
  for (const entry of body.items as { id?: unknown, queries?: unknown }[]) {
    const id = typeof entry?.id === 'string' ? entry.id : String(entry?.id ?? '')
    if (wanted.has(id) && !out.has(id))
      out.set(id, normalizeQueries(entry.queries))
  }
  return out
}

/** Точный спрос товара — по самой частой из его проверенных фраз */
export interface OfferNarrow {
  /** Самая частая фраза; null — ни у одной цифр нет */
  phrase: string | null
  /** Поисков в месяц по ней; 0 — проверены, но ищут слишком редко */
  volume: number
  /** Все фразы товара, по убыванию спроса; непроверенные — в конце */
  phrases: { phrase: string, volume: number | null, checked: boolean }[]
  /** DataForSEO ответил хотя бы на одну фразу */
  checked: boolean
}

/**
 * Точный спрос по фразам товаров поста (`search_queries`) и ответам
 * DataForSEO (`volumes`: фраза → поисков в месяц, null — «данных нет»).
 * Фраз нет — null. `item` — только этот товар поста.
 */
export function offerNarrow(queries: string[][] | null | undefined, volumes: Record<string, number | null>, item?: number): OfferNarrow | null {
  const lists = item == null ? (queries ?? []) : [queries?.[item] ?? []]
  const all = [...new Set(lists.flat())]
  if (!all.length)
    return null
  const phrases = all
    .map(phrase => ({ phrase, checked: Object.hasOwn(volumes, phrase), volume: volumes[phrase] ?? null }))
    .sort((a, b) => Number(b.checked) - Number(a.checked) || (b.volume ?? -1) - (a.volume ?? -1))
  const best = phrases.find(p => (p.volume ?? 0) > 0) ?? null
  return {
    phrase: best?.phrase ?? null,
    volume: best?.volume ?? 0,
    phrases,
    checked: phrases.some(p => p.checked),
  }
}

/**
 * Уровень спроса по фразе — по числу поисков в месяц (30.11.2026, владелец:
 * «нужны только правдивые цифры»). Раньше — трети фраз с цифрами, и на бою
 * это врало: меньше 10 Google не показывает, у большинства фраз ровно 10, и
 * граница «высокого» легла на 20 поисков в месяц у запросов разбора ИИ и на
 * 10 — у точных фраз. Мусоровоз с 20 поисками стоял в «Высоком спросе».
 * От 100 в месяц (около трёх поисков в день по Казахстану) — высокий, от 30
 * (около одного в день) — средний, меньше — низкий.
 */
export const PHRASE_LEVEL_FROM = { mid: 30, high: 100 } as const

/** Уровень по фразе: не проверена — «нет данных», ищут редко — «спроса нет» */
export function narrowLevel(n: OfferNarrow | null): DemandLevel {
  if (!n?.checked)
    return 'unknown'
  if (n.volume <= 0)
    return 'none'
  return n.volume >= PHRASE_LEVEL_FROM.high ? 'high' : n.volume >= PHRASE_LEVEL_FROM.mid ? 'mid' : 'low'
}
