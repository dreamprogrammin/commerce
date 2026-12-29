/**
 * Фразы баннеров: полка робота «Дизайнер» и проверка того, что он придумал.
 * Полка — строка `banner_phrases` в `ai_settings`, её видит только сервер.
 */

/** Чужая удачная фраза: робот учится приёму, саму фразу не повторяет. */
export interface FoundPhrase {
  phrase: string
  /** Чья. */
  who: string
  /** Приём: «игрушка говорит сама». */
  trick: string
  why: string
}

export interface PhraseShelf {
  /** Принёс обход магазинов или снимок — владелец ещё не решил. */
  found: FoundPhrase[]
  taken: FoundPhrase[]
  /** Наши фразы, которые ушли в дело, — образцы. */
  liked: string[]
  /** Не понравились — больше не предлагать. */
  rejected: string[]
}

/** Больше не помним: старое уходит, новое — в начале. */
const SHELF_SIZE = 80

export const emptyShelf = (): PhraseShelf => ({ found: [], taken: [], liked: [], rejected: [] })

const text = (v: unknown, max: number) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : ''

/** Чужая фраза из ответа модели или из базы; без самой фразы или приёма — не нужна. */
export function toFoundPhrase(raw: unknown): FoundPhrase | null {
  const r = raw as Record<string, unknown> | null
  const found = { phrase: text(r?.phrase, 80), who: text(r?.who, 60), trick: text(r?.trick, 120), why: text(r?.why, 240) }
  return found.phrase && found.trick ? found : null
}

export function parseShelf(raw: unknown): PhraseShelf {
  const r = (raw ?? {}) as Record<string, unknown>
  const list = (v: unknown) => Array.isArray(v) ? v.slice(0, SHELF_SIZE) : []
  return {
    found: list(r.found).map(toFoundPhrase).filter(p => p !== null),
    taken: list(r.taken).map(toFoundPhrase).filter(p => p !== null),
    liked: list(r.liked).map(v => text(v, 80)).filter(Boolean),
    rejected: list(r.rejected).map(v => text(v, 80)).filter(Boolean),
  }
}

/** Слова без окончаний: «комнату» и «комната» — одно и то же. */
function stems(phrase: string): string[] {
  return phrase.toLowerCase().replaceAll('ё', 'е').split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(w => w.slice(0, 5))
}

/** Одна и та же фраза, пусть и чуть другими словами. */
export function samePhrase(a: string, b: string): boolean {
  const [x, y] = [new Set(stems(a)), new Set(stems(b))]
  const common = [...x].filter(w => y.has(w)).length
  return common > 0 && common / Math.max(x.size, y.size) >= 0.75
}

/** Взять приём, запомнить как образец, больше не предлагать, забыть. */
export const SHELF_MOVES = ['take', 'like', 'reject', 'forget'] as const
export type ShelfMove = typeof SHELF_MOVES[number]

/** Новая полка после решения владельца. */
export function moveOnShelf(shelf: PhraseShelf, move: ShelfMove, phrase: string): PhraseShelf {
  const without = <T extends string | FoundPhrase>(list: T[]) => list.filter(p => (typeof p === 'string' ? p : p.phrase) !== phrase)
  const next: PhraseShelf = {
    found: without(shelf.found),
    taken: without(shelf.taken),
    liked: without(shelf.liked),
    rejected: without(shelf.rejected),
  }
  if (move === 'take')
    next.taken = [...shelf.found.filter(p => p.phrase === phrase), ...next.taken]
  if (move === 'like')
    next.liked = [phrase, ...next.liked]
  if (move === 'reject')
    next.rejected = [phrase, ...next.rejected]
  return parseShelf(next)
}

/** Положить принесённое: без повторов и без того, что владелец уже видел. */
export function addFound(shelf: PhraseShelf, fresh: readonly FoundPhrase[]): PhraseShelf {
  const next = [...shelf.found]
  for (const item of fresh) {
    if (![...next, ...shelf.taken].some(p => samePhrase(p.phrase, item.phrase)) && !shelf.rejected.some(p => samePhrase(p, item.phrase)))
      next.unshift(item)
  }
  return parseShelf({ ...shelf, found: next })
}

const MOST_WORDS = 5
const MOST_CHARS = 40

/**
 * Почему фраза не годится; `null` — годится. Смысл судит робот, а здесь то, что
 * программа видит наверняка. `facts` — карточка товара, `used` — что повторять нельзя.
 */
export function phraseProblem(phrase: string, facts: string, used: readonly string[]): string | null {
  const words = phrase.split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w))
  if (!words.length)
    return 'пустая'
  if (words.length > MOST_WORDS || phrase.length > MOST_CHARS)
    return 'длинная'
  if (/[₸%]|тенге|скидк/i.test(phrase))
    return 'цену и скидку ставит сайт'
  const alien = phrase.match(/\d+/g)?.find(n => !facts.includes(n))
  if (alien)
    return `числа ${alien} нет в карточке`
  // «Лучший» — обещание, а «шутит лучше папы» — шутка
  if (/лучш(?!е(?!\p{L}))|№|идеальн|гаранти|бесплатн|самый-самый/iu.test(phrase))
    return 'обещание без доказательства'
  return used.some(p => samePhrase(p, phrase)) ? 'такая уже была' : null
}

/** Опора фразы есть в карточке: хотя бы половина её слов. */
export function provenBy(proof: string, facts: string): boolean {
  const known = new Set(stems(facts))
  const words = stems(proof)
  const long = words.filter(w => w.length > 3)
  const said = long.length ? long : words
  return said.length > 0 && said.filter(w => known.has(w)).length / said.length >= 0.5
}
