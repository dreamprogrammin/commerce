import type { SupabaseClient } from '@supabase/supabase-js'
import type { BuyerWord, BuyerWordSource } from '~/utils/buyerWords'
import { buyerPhrase } from '~/utils/buyerWords'
import { demandNotInstalled } from './dataforseo'

/*
 * База знаний «Как ищут покупатели» (14.12.2026, миграция
 * 20261214120000_ai_buyer_words): чтение по виду товара и пополнение. До
 * миграции таблицы нет — читается пусто, запись молча пропускается: Описатель
 * и выдача Google работают как прежде. Сбой базы знаний текст не роняет.
 */

interface WordRow { kind: string, phrase: string, source: BuyerWordSource, volume: number | null, domain: string | null, last_seen: string }

const toWord = (r: WordRow): BuyerWord => ({ kind: r.kind, phrase: r.phrase, source: r.source, volume: r.volume, domain: r.domain, lastSeen: r.last_seen })

/** Всё накопленное по виду товара; нет таблицы или сбой — пусто */
export async function buyerWordsOf(db: SupabaseClient, kind: string | null): Promise<BuyerWord[]> {
  const k = buyerPhrase(kind)
  if (k.length < 2)
    return []
  const { data, error } = await db.from('ai_buyer_words').select('kind, phrase, source, volume, domain, last_seen').eq('kind', k).order('last_seen', { ascending: false }).limit(500)
  if (error) {
    if (!demandNotInstalled(error))
      console.error('[buyer-words] не прочитаны', error.message)
    return []
  }
  return (data as WordRow[]).map(toWord)
}

/**
 * Пополнить базу знаний: повтор обновляет число и last_seen, first_seen
 * остаётся. Число null не затирает прежнее — заголовок выдачи без числа не
 * сбросит поиски. Нет таблицы — молча.
 */
export async function saveBuyerWords(db: SupabaseClient, words: readonly Omit<BuyerWord, 'lastSeen'>[], now = new Date()): Promise<void> {
  const rows = new Map<string, Record<string, unknown>>()
  for (const w of words) {
    const kind = buyerPhrase(w.kind)
    const phrase = buyerPhrase(w.phrase)
    if (kind.length < 2 || phrase.length < 2)
      continue
    rows.set(`${kind}|${phrase}|${w.source}`, { kind, phrase, source: w.source, domain: w.domain, last_seen: now.toISOString(), ...(w.volume != null ? { volume: Math.max(0, Math.round(w.volume)) } : {}) })
  }
  if (!rows.size)
    return
  // Строки с числом и без — разными запросами: у upsert одна форма на пачку, иначе null затёр бы число
  const all = [...rows.values()]
  for (const part of [all.filter(r => 'volume' in r), all.filter(r => !('volume' in r))]) {
    if (!part.length)
      continue
    const { error } = await db.from('ai_buyer_words').upsert(part, { onConflict: 'kind,phrase,source' })
    if (error) {
      if (!demandNotInstalled(error))
        console.error('[buyer-words] не сохранены', error.message)
      return
    }
  }
}

/** Сколько слов накоплено — для облака Описателя; null — миграции нет или база не ответила */
export async function buyerWordsCount(db: SupabaseClient): Promise<number | null> {
  // limit(1), а не head: HEAD к таблице, которой нет, отвечает 204 без ошибки
  const { count, error } = await db.from('ai_buyer_words').select('phrase', { count: 'exact' }).limit(1)
  return error ? null : count
}

export interface BuyerWordsKind {
  kind: string
  words: BuyerWord[]
}

/** Для «Прокачать ИИ»: виды товара с их словами, свежие сверху; null — миграции нет */
export async function buyerWordsOverview(db: SupabaseClient, limit = 2000): Promise<BuyerWordsKind[] | null> {
  const { data, error } = await db.from('ai_buyer_words').select('kind, phrase, source, volume, domain, last_seen').order('last_seen', { ascending: false }).limit(limit)
  if (error) {
    if (demandNotInstalled(error))
      return null
    throw createError({ statusCode: 500, message: error.message })
  }
  const byKind = new Map<string, BuyerWord[]>()
  for (const r of data as WordRow[]) {
    const list = byKind.get(r.kind) ?? []
    list.push(toWord(r))
    byKind.set(r.kind, list)
  }
  return [...byKind].map(([kind, words]) => ({ kind, words }))
}
