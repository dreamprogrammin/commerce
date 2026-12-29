import type { Database, SlideRow } from '@/types'
import { toast } from 'vue-sonner'
import { useSupabaseStorage } from '@/composables/menuItems/useSupabaseStorage'
import { getVariantPathsWide } from '@/utils/storageVariants'

const BUCKET_NAME = 'slides-images'

export function useAdminSlides() {
  const supabase = useSupabaseClient<Database>()
  const { removeFile } = useSupabaseStorage()

  const asyncData = useAsyncData(
    'admin-all-slides',
    async () => {
      const { data, error } = await supabase
        .from('slides')
        .select('*')
        .order('display_order', { ascending: true })
        .order('created_at', { ascending: true })

      if (error)
        throw error

      return data
    },
    { lazy: false },
  )

  const isFormOpen = ref(false)
  const selectedSlide = ref<SlideRow | null>(null)

  function openFormForNew() {
    selectedSlide.value = null
    isFormOpen.value = true
  }

  function openFormForEdit(slide: SlideRow) {
    selectedSlide.value = { ...slide }
    isFormOpen.value = true
  }

  /*
   * Окно открывает свой признак, а не сам слайд: кнопка «Удалить» закрывает
   * окно раньше своего @click, и слайд обнулился бы до удаления.
   */
  const isDeleteOpen = ref(false)
  const slideToDelete = ref<SlideRow | null>(null)

  function askDelete(slide: SlideRow) {
    slideToDelete.value = slide
    isDeleteOpen.value = true
  }

  async function handleDelete() {
    const slide = slideToDelete.value
    if (!slide)
      return

    const toastId = toast.loading('Удаление слайда...')

    try {
      const pathsToDelete: string[] = []
      // Удаляем все варианты изображений
      if (slide.image_url) {
        pathsToDelete.push(...getVariantPathsWide(slide.image_url))
      }

      if (slide.image_url_mobile) {
        pathsToDelete.push(...getVariantPathsWide(slide.image_url_mobile))
      }

      if (pathsToDelete.length > 0) {
        await removeFile(BUCKET_NAME, pathsToDelete)
      }

      // Удаляем запись из базы данных
      const { error: dbError } = await supabase
        .from('slides')
        .delete()
        .eq('id', slide.id)

      if (dbError)
        throw dbError

      toast.success('Слайд успешно удален!', { id: toastId })
      revalidatePages({ paths: ['/'] })
      await asyncData.refresh()
    }
    catch (e: any) {
      toast.error('Ошибка при удалении', {
        id: toastId,
        description: e.message,
      })
    }
  }

  async function handleFormSaved() {
    isFormOpen.value = false
    selectedSlide.value = null
    revalidatePages({ paths: ['/'] })
    await asyncData.refresh()
  }

  const isLoading = computed(() => asyncData.status.value === 'pending')

  return {
    slides: asyncData.data,
    isLoading,
    error: asyncData.error,
    isFormOpen,
    selectedSlide,
    openFormForNew,
    openFormForEdit,
    isDeleteOpen,
    slideToDelete,
    askDelete,
    handleDelete,
    handleFormSaved,
  }
}
