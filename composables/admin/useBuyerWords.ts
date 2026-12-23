import type { BuyerWord } from '@/utils/buyerWords'
import { adminFetch } from '@/utils/adminFetch'

export type BuyerWordsState = { state: 'ok', kinds: { kind: string, words: BuyerWord[] }[] } | { state: 'not-installed' }
const loadBuyerWords = () => adminFetch<BuyerWordsState>('/api/admin/ai-knowledge/buyer-words')

/**
 * «Как ищут покупатели»: полка «Библиотеки» (AdminLibrary) и карточка под ней
 * (AdminAkBuyerWords) показывают одно и то же — один запрос на двоих.
 * `dedupe: 'defer'` — второй вызов ждёт уже идущий, а не шлёт свой.
 */
export function useBuyerWords() {
  return useAsyncData('admin-ai-buyer-words', loadBuyerWords, { server: false, dedupe: 'defer' })
}
