import type { Database, Json } from '@/types'
import type { BannerCardRow, HomeBannerPlace, PosterDesign } from '@/utils/bannerPoster'
import { toast } from 'vue-sonner'
import { useSupabaseStorage } from '@/composables/menuItems/useSupabaseStorage'
import { BUCKET_NAME_BANNERS, BUCKET_NAME_BRANDS } from '@/constants'
import { HOME_BANNER_PLACES, parsePosterDesign, posterSteps, stageFiles } from '@/utils/bannerPoster'
import { getVariantPathsWide } from '@/utils/storageVariants'

/** Строка прежнего вида: готовая картинка, которую сайт давно не показывает. */
export interface OldBanner {
  id: string
  title: string
  image_url: string | null
}

interface BannersData {
  rows: BannerCardRow[]
  old: OldBanner[]
}

/**
 * Баннеры главной в админке: показать, спрятать, переставить, поправить слова и
 * цвет, удалить. Строки отдаёт та же функция базы, что и сайту, — поэтому
 * «почему спрятан» здесь и на главной считается одинаково.
 */
export function useAdminBanners() {
  const supabase = useSupabaseClient<Database>()
  const { removeFile } = useSupabaseStorage()

  const { data, status, error, refresh } = useAsyncData('admin-banners', async (): Promise<BannersData> => {
    const [cards, old] = await Promise.all([
      supabase.rpc('get_banner_cards', { p_placements: [...HOME_BANNER_PLACES], p_all: true }),
      supabase.from('banners')
        .select('id, title, image_url')
        .not('placement', 'in', `(${HOME_BANNER_PLACES.join(',')})`)
        .order('display_order')
        .order('id'),
    ])
    if (cards.error?.code === 'PGRST202')
      throw new Error('В базе ещё нет обновления для баннеров главной')
    if (cards.error || old.error)
      throw cards.error ?? old.error
    return { rows: cards.data, old: old.data }
  }, { lazy: true, default: () => ({ rows: [], old: [] }) })

  const saving = ref(false)

  /** Записать правку, перечитать список и поставить главную в очередь на обновление. */
  async function write(work: () => PromiseLike<{ error: { message: string } | null }>, done: string): Promise<boolean> {
    if (saving.value)
      return false
    saving.value = true
    const { error } = await work()
    saving.value = false
    if (error) {
      toast.error('Не сохранилось', { description: error.message })
      return false
    }
    toast.success(done)
    revalidatePages({ paths: ['/'] })
    await refresh()
    return true
  }

  const rowsOf = (place: HomeBannerPlace) => data.value.rows.filter(row => row.placement === place)

  function setActive(row: BannerCardRow, isActive: boolean) {
    return write(
      () => supabase.from('banners').update({ is_active: isActive }).eq('id', row.id),
      isActive ? 'Баннер включён' : 'Баннер спрятан',
    )
  }

  /** Поменять местами с соседом. Номера пересчитываются все: у двух строк бывает один. */
  function move(row: BannerCardRow, step: 1 | -1) {
    const rows = rowsOf(row.placement as HomeBannerPlace)
    const from = rows.findIndex(r => r.id === row.id)
    const to = from + step
    if (to < 0 || to >= rows.length)
      return
    rows.splice(to, 0, ...rows.splice(from, 1))
    return write(async () => {
      const results = await Promise.all(rows
        .map((r, i) => ({ id: r.id, was: r.display_order, now: i + 1 }))
        .filter(r => r.was !== r.now)
        .map(r => supabase.from('banners').update({ display_order: r.now }).eq('id', r.id)))
      return { error: results.find(r => r.error)?.error ?? null }
    }, 'Порядок изменён')
  }

  function save(id: string, patch: { phrase: string, label: string | null, design: PosterDesign }) {
    return write(
      () => supabase.from('banners')
        .update({ title: patch.phrase, description: patch.label, design: patch.design as unknown as Json })
        .eq('id', id),
      'Баннер сохранён',
    )
  }

  /** Сначала строка, потом файлы: без строки лишний файл не виден никому. */
  async function remove(banner: { id: string, image_url: string | null, design?: Json | null }) {
    const removed = await write(() => supabase.from('banners').delete().eq('id', banner.id), 'Баннер удалён')
    const path = banner.image_url
    // «/…» — картинка самого сайта, ссылка — чужая: удалять нечего
    if (!removed || !path || path.startsWith('/') || path.startsWith('http'))
      return
    const design = parsePosterDesign(banner.design)
    await removeFile(BUCKET_NAME_BANNERS, design?.stage
      ? stageFiles(path, design.stage)
      : design
        ? posterSteps(design.size).map(step => `${path}-${step}.webp`)
        : getVariantPathsWide(path))
    // Знак бренда, который студия положила для этого баннера
    if (design?.logo?.startsWith('banners/'))
      await removeFile(BUCKET_NAME_BRANDS, `${design.logo}_sm.webp`)
  }

  return {
    rowsOf,
    old: computed(() => data.value.old),
    isLoading: computed(() => status.value === 'pending' && !data.value.rows.length && !data.value.old.length),
    error,
    saving: readonly(saving),
    setActive,
    move,
    save,
    remove,
  }
}
