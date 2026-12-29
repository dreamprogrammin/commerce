import type { Database } from '@/types'
import { emptyHomeBanners, groupHomeBanners, HOME_BANNER_PLACES } from '@/utils/bannerPoster'

/**
 * Баннеры главной — все три места одним запросом.
 *
 * Строки и живые цифры отдаёт функция `get_banner_cards`; что показывать, а что
 * спрятать, решает `utils/bannerPoster.ts`. На сервере и без `lazy` — по той же
 * причине, что у «Популярных брендов»: разметка и payload обязаны совпасть.
 */
export function useHomeBanners() {
  const supabase = useSupabaseClient<Database>()

  return useAsyncData('home-banner-cards', async () => {
    const { data, error } = await supabase.rpc('get_banner_cards', { p_placements: [...HOME_BANNER_PLACES] })
    // PGRST202 — функции в базе ещё нет: главная живёт без баннеров
    if (error && error.code !== 'PGRST202')
      console.error('❌ Не удалось загрузить баннеры главной:', error)
    return data ? groupHomeBanners(data) : emptyHomeBanners()
  }, { default: emptyHomeBanners })
}
