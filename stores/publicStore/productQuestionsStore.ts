import type { Database } from '@/types'
import { defineStore } from 'pinia'
import { toast } from 'vue-sonner'
import { withoutShopAddress } from '@/utils/shopAddress'
import { useAuthStore } from '../auth'

export interface ProductQuestion {
  id: string
  product_id: string
  /**
   * Свой ли вопрос. На смену `user_id`: внутренний id аккаунта наружу больше
   * не отдаётся (аудит 7 сентября 2026), сервер сам сравнивает автора.
   */
  is_mine: boolean
  question_text: string
  answer_text: string | null
  answered_at: string | null
  is_published: boolean
  is_auto_generated: boolean
  created_at: string
  profiles: {
    first_name: string | null
    last_name: string | null
  } | null
}

export const useProductQuestionsStore = defineStore('productQuestionsStore', () => {
  const supabase = useSupabaseClient<Database>()
  const authStore = useAuthStore()

  const questions = ref<ProductQuestion[]>([])
  const isLoading = ref(false)

  /*
   * Через RPC, а не прямым запросом — как публичный список отзывов.
   * Причины те же: имя автора анониму отдаёт SECURITY DEFINER-функция (join к
   * profiles ему закрыт RLS), а внутренний user_id наружу не уходит вовсе —
   * вместо него is_mine.
   */
  async function fetchQuestions(productId: string): Promise<ProductQuestion[]> {
    const { data, error } = await supabase.rpc('get_product_questions', {
      p_product_id: productId,
    })

    if (error)
      throw error
    questions.value = ((data as unknown as ProductQuestion[]) || []).map(q => withoutShopAddress(q))
    return questions.value
  }

  async function askQuestion(productId: string, text: string) {
    if (!authStore.isLoggedIn || !authStore.user?.id) {
      toast.info('Пожалуйста, авторизуйтесь, чтобы задать вопрос.')
      return null
    }

    const { data, error } = await supabase
      .from('product_questions')
      .insert({
        product_id: productId,
        user_id: authStore.user.id,
        question_text: text.trim(),
      })
      .select('id, product_id, user_id, question_text, answer_text, answered_at, is_published, is_auto_generated, created_at, profiles!product_questions_profile_fk(first_name, last_name)')
      .single()

    if (error) {
      toast.error('Ошибка при отправке вопроса', { description: error.message })
      return null
    }

    toast.success('Ваш вопрос отправлен!')
    return data as unknown as ProductQuestion
  }

  async function deleteQuestion(questionId: string) {
    const { error } = await supabase
      .from('product_questions')
      .delete()
      .eq('id', questionId)

    if (error) {
      toast.error('Ошибка при удалении вопроса', { description: error.message })
      return false
    }

    questions.value = questions.value.filter(q => q.id !== questionId)
    toast.success('Вопрос удалён')
    return true
  }

  return {
    questions,
    isLoading,
    fetchQuestions,
    askQuestion,
    deleteQuestion,
  }
})
