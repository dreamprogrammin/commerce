import type { PhraseShelf } from '@/utils/studio/phrases'
import { adminFetch } from '@/utils/adminFetch'

/**
 * Полка «Фразы для баннеров» — та же, что внизу «Студии баннеров», только читать.
 * Её показывает «Библиотека» (AdminLibrary); разбирают фразы в студии.
 */
export function useBannerShelf() {
  return useAsyncData('admin-banner-shelf', () => adminFetch<PhraseShelf>('/api/admin/banner-studio/shelf'), { server: false, dedupe: 'defer' })
}
