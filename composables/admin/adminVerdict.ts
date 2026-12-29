import { useProfileStore } from '@/stores/core/profileStore'

/** `unknown` — нет связи: ни пустить незнакомого, ни выгнать своего нельзя. */
export type AdminVerdict = 'admin' | 'customer' | 'guest' | 'unknown'

/** Кого база уже подтвердила администратором, пока открыта вкладка. */
let confirmed: string | null = null

/**
 * Кто сейчас в браузере — для замка админки (utils/adminAccess.ts). Только там
 * и зовётся: сервер входа не видит.
 *
 * Профиль из localStorage годится только в пользу «админ», чтобы страница
 * открывалась без ожидания: app.vue тут же перечитывает его из базы, и если
 * роль сняли, плагин спросит ещё раз. «Не админ» всегда сверяется с базой:
 * роль могли выдать только что.
 */
export async function adminVerdict(): Promise<AdminVerdict> {
  const supabase = useSupabaseClient()
  const profileStore = useProfileStore()
  const { data: { session }, error } = await supabase.auth.getSession()
  const id = session?.user.id
  if (!id)
    return error?.name === 'AuthRetryableFetchError' ? 'unknown' : 'guest'

  const { profile } = profileStore
  const known = profile?.id === id ? profile.role : null
  if (known === 'admin' || (!known && confirmed === id)) {
    confirmed = id
    return 'admin'
  }

  const { data, error: failed } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', id)
    .abortSignal(AbortSignal.timeout?.(10_000))
    .maybeSingle<{ role: string | null }>()
  if (failed)
    return 'unknown'
  confirmed = data?.role === 'admin' ? id : null
  return confirmed ? 'admin' : 'customer'
}
