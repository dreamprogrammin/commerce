import type { InjectionKey } from 'vue'
import type { Database, Json } from '@/types'
import type { Nudges, StudioLook, ToyFacts } from '@/utils/studio/compose'
import type { CutKind } from '@/utils/studio/cut.worker'
import type { Hero } from '@/utils/studio/hero'
import type { SceneArt } from '@/utils/studio/paint'
import type { PhraseShelf, ShelfMove } from '@/utils/studio/phrases'
import type { StudioPlace } from '@/utils/studio/places'
import type { Nudge, Scene } from '@/utils/studio/scene'
import type { StudioSubject, StudioToy, SubjectRequest } from '@/utils/studio/subject'
import { computedAsync, useLocalStorage } from '@vueuse/core'
import { toast } from 'vue-sonner'
import { useToyCutter } from '@/composables/admin/useToyCutter'
import { useSupabaseStorage } from '@/composables/menuItems/useSupabaseStorage'
import { BUCKET_NAME_BANNERS, BUCKET_NAME_BRANDS, BUCKET_NAME_PRODUCT } from '@/constants'
import { adminFetch } from '@/utils/adminFetch'
import { HOME_BANNER_PLACES, parsePosterDesign, POSTER_MIN_DISCOUNT, posterSteps } from '@/utils/bannerPoster'
import { slugify } from '@/utils/slugify'
import { compose, emptyLook } from '@/utils/studio/compose'
import { copyCanvas, loadBitmap, loadLogo, makeHero, toFile } from '@/utils/studio/hero'
import { measurePhrase, paintScene, posterFonts, toBlob, toCanvas } from '@/utils/studio/paint'
import { emptyShelf } from '@/utils/studio/phrases'
import { homePlace, placeOf } from '@/utils/studio/places'
import { noNudge } from '@/utils/studio/scene'
import { readSubject, shortName } from '@/utils/studio/subject'

/**
 * «Студия баннеров» (/admin/banner-studio): всё состояние страницы. Выбрали, о
 * чём баннер, — берём игрушку, вырезаем с фото, раскладываем на все места.
 * Содержание одно на все места, меняется только раскладка.
 *
 * На сайт уходит не картинка, а строка `banners` и файлы вырезанной игрушки:
 * цену и скидку сайт подставляет сам.
 */

/** Одна вырезка на выбор. */
export interface CutChoice { kind: CutKind, canvas: HTMLCanvasElement, thumb: string }

/** Баннер, который собрал робот: его можно показать и взять в работу. */
export interface StudioVariant {
  /** `null` — картинку владелец принёс сам. */
  toy: StudioToy | null
  photo: string
  cuts: CutChoice[]
  kind: CutKind
  facts: ToyFacts
  look: StudioLook
}

/** Пока фразы нет, на её месте — эта, чтобы было видно раскладку. */
const SAMPLE = 'Ваша фраза'
const YEAR = '31536000'
const FLYER_FOOT = 'Доставка 1–3 дня по Алматы'

export function useBannerStudio() {
  const supabase = useSupabaseClient<Database>()
  const { getVariantUrl } = useSupabaseStorage()
  const cutter = useToyCutter()

  const subject = shallowRef<StudioSubject | null>(null)
  const toy = shallowRef<StudioToy | null>(null)
  /** Путь фото на хранилище или `blob:` своей картинки. */
  const photo = ref<string | null>(null)

  const cuts = shallowRef<CutChoice[]>([])
  const kind = ref<CutKind | null>(null)
  /** Фон на фото ровный: простой вырезке можно верить. */
  const even = ref(true)
  /** Нейросеть на этом устройстве уже справилась — дальше зовём её сами. */
  const smartWorks = useLocalStorage('uhti-studio-smart', false)
  const hero = shallowRef<Hero | null>(null)
  const cutting = ref(false)
  const problem = ref('')

  const look = reactive(emptyLook())
  const nudges = ref<Nudges>({})
  const place = ref<StudioPlace>('slide')

  // ---------- игрушка ----------

  // Пока готовится одно, могут выбрать другое: прежний ответ уже не нужен
  let cutTurn = 0
  let heroTurn = 0

  function showHero(next: Hero | null) {
    if (hero.value)
      URL.revokeObjectURL(hero.value.url)
    hero.value = next
  }

  /** Поставить на баннер эту вырезку. */
  async function setHero(canvas: HTMLCanvasElement) {
    const mine = ++heroTurn
    const next = await makeHero(canvas)
    if (mine === heroTurn)
      showHero(next)
    else
      URL.revokeObjectURL(next.url)
  }

  function dropHero() {
    heroTurn++
    showHero(null)
    cuts.value = []
    kind.value = null
  }

  const photoUrl = (path: string, size: 'sm' | 'lg') => path.startsWith('blob:') ? path : getVariantUrl(BUCKET_NAME_PRODUCT, path, size)!

  /** Вырезать игрушку с фото. `smart` — нейросетью: дольше, но чище. */
  async function makeCuts(path: string, smart: boolean) {
    const { pieces, best, even } = await cutter.cut(await loadBitmap(photoUrl(path, 'lg')), smart)
    if (smart)
      smartWorks.value = true
    const cuts = pieces.map(({ kind, pixels }): CutChoice => {
      const canvas = toCanvas(pixels)
      const { width, height } = canvas
      return { kind, canvas, thumb: copyCanvas(canvas, [0, 0, width, height], 200 / Math.max(width, height)).toDataURL() }
    })
    return { cuts, best, even }
  }

  // Одно фото просят и страница, и несколько вариантов робота, а вырезать его — десять секунд
  const made = new Map<string, ReturnType<typeof makeCuts>>()
  function cutPhoto(path: string, smart: boolean) {
    const key = `${smart} ${path}`
    const work = made.get(key) ?? makeCuts(path, smart)
    made.set(key, work)
    work.catch(() => made.delete(key))
    return work
  }

  /** То же для выбранного фото — и сразу на баннер. `false` — за это время выбрали другое. */
  async function cut(smart: boolean): Promise<boolean> {
    const mine = ++cutTurn
    if (!photo.value)
      return false
    cutting.value = true
    problem.value = ''
    try {
      const result = await cutPhoto(photo.value, smart)
      if (mine !== cutTurn)
        return false
      cuts.value = result.cuts
      even.value = result.even
      await chooseCut(result.best)
    }
    catch (error) {
      if (mine === cutTurn)
        problem.value = (error as Error).message
    }
    finally {
      if (mine === cutTurn)
        cutting.value = false
    }
    return mine === cutTurn
  }

  async function chooseCut(next: CutKind) {
    const found = cuts.value.find(c => c.kind === next)
    if (!found)
      return
    kind.value = next
    await setHero(found.canvas)
  }

  async function pickPhoto(path: string | null) {
    photo.value = path
    nudges.value = {}
    Object.assign(look, { face: null, tilt: 0, show: 'auto' })
    dropHero()
    // Быстрая вырезка — сразу на баннер, чистая придёт следом
    if (await cut(false) && smartWorks.value)
      await cut(true)
  }

  async function pickToy(next: StudioToy | null) {
    toy.value = next
    if (subject.value?.about === 'product' && next)
      look.label = shortName(next.name)
    await pickPhoto(next?.photos[0] ?? null)
  }

  /** Взять в работу вариант робота. */
  async function take({ toy: next, photo: path, cuts: pieces, kind: best, look: ready }: StudioVariant) {
    cutTurn++
    cutting.value = false
    problem.value = ''
    toy.value = next
    photo.value = path
    nudges.value = {}
    Object.assign(look, ready)
    cuts.value = pieces
    even.value = true
    await chooseCut(best)
  }

  // ---------- о чём баннер ----------

  /** `false` — не прочиталось, причина в `problem`. Вырезку не ждём: она идёт следом. */
  async function pickSubject(request: SubjectRequest): Promise<boolean> {
    problem.value = ''
    const next = await readSubject(supabase, request).catch((error) => {
      problem.value = error.message
      return null
    })
    if (!next)
      return false
    subject.value = next
    made.clear()
    Object.assign(look, emptyLook(), {
      label: next.about === 'link' ? next.name : '',
      sticker: (next.maxDiscount ?? 0) >= POSTER_MIN_DISCOUNT ? 'discount' : 'none',
    })
    void readNeighbours()
    void pickToy(next.toys[0] ?? null)
    return true
  }

  const logo = computedAsync(async () => {
    const path = subject.value?.logo
    const canvas = path ? await loadLogo(getVariantUrl(BUCKET_NAME_BRANDS, path, 'md')!).catch(() => null) : null
    return canvas && { canvas, url: canvas.toDataURL(), ratio: canvas.width / canvas.height }
  }, null)

  // ---------- раскладка ----------

  const fonts = ref(false)
  onMounted(() => posterFonts().then(() => fonts.value = true, error => problem.value = error.message))

  /** Цвета баннеров, которые уже есть: новый берёт тот, которого рядом нет. */
  const neighbours = shallowRef<{ placement: string, bg: string }[]>([])
  async function readNeighbours() {
    const { data } = await supabase.from('banners').select('placement, design').in('placement', [...HOME_BANNER_PLACES])
    neighbours.value = (data ?? []).flatMap(({ placement, design }) => {
      const bg = parsePosterDesign(design)?.bg
      return bg ? [{ placement, bg }] : []
    })
  }

  interface Draft { toy: ToyFacts, toyId: string | null, image: string, look: StudioLook, nudges?: Nudges }

  /** Цвета, которые на этом месте уже есть. */
  function takenAt(at: StudioPlace): string[] {
    const spot = subject.value && homePlace(at, subject.value.about)
    return neighbours.value.filter(b => b.placement === spot).map(b => b.bg)
  }

  function layOut(at: StudioPlace, draft: Draft, logoUrl = logo.value?.url) {
    if (!subject.value || !fonts.value)
      return null
    return compose(at, {
      subject: subject.value,
      ...draft,
      logo: logo.value && { url: logoUrl!, ratio: logo.value.ratio },
      taken: takenAt(at),
      measure: measurePhrase,
    })
  }

  /** То, что сейчас на странице. */
  const draft = (image: string): Draft | null => hero.value && {
    toy: hero.value,
    toyId: toy.value?.id ?? null,
    image,
    look: { ...look, phrase: look.phrase.trim() || SAMPLE },
    nudges: nudges.value,
  }

  const composed = computed(() => {
    const now = draft(hero.value?.url ?? '')
    return now && layOut(place.value, now)
  })

  /** Вариант робота на выбранном месте: рисуем на холст и отдаём раскладку. */
  function sketch(variant: StudioVariant, canvas: HTMLCanvasElement, width: number): Scene | null {
    const done = layOut(place.value, { toy: variant.facts, toyId: variant.toy?.id ?? null, image: 'sketch', look: variant.look })
    const scene = done?.scenes[placeOf(place.value).scenes[0]]
    const piece = variant.cuts.find(c => c.kind === variant.kind)
    if (!done || !scene || !piece)
      return null
    paintScene(canvas, scene, { bg: done.bg, toy: piece.canvas, logo: logo.value?.canvas, code: null, foot: FLYER_FOOT }, width / scene.w)
    return scene
  }

  /** Сдвинуть игрушку или наклейку поверх раскладки. */
  function nudge(id: keyof Nudges, change: Partial<Nudge>) {
    nudges.value[id] = { ...noNudge(), ...nudges.value[id], ...change }
  }

  /** Код для листовки: ведёт туда же, куда и баннер. */
  const code = computedAsync(async () => {
    if (place.value !== 'print' || !subject.value)
      return null
    const link = new URL(subject.value.href, 'https://uhti.kz')
    link.searchParams.set('utm_source', 'flyer')
    const { encode } = await import('uqr')
    return encode(link.href, { ecc: 'M', border: 0 }).data
  }, null)

  const art = computed<SceneArt | null>(() => composed.value && hero.value && {
    bg: composed.value.bg,
    toy: hero.value.canvas,
    logo: logo.value?.canvas,
    code: code.value,
    foot: FLYER_FOOT,
  })

  // ---------- готово ----------

  const ready = computed(() => !!composed.value && !!look.phrase.trim() && !cutting.value)
  const saving = ref(false)
  const fileName = () => slugify(look.label || subject.value!.name).slice(0, 40).replace(/-$/, '') || 'banner'

  /** Баннер картинкой — в полном размере. */
  async function download() {
    const scene = composed.value?.scenes[placeOf(place.value).scenes[0]]
    if (!scene || !art.value)
      return
    const canvas = document.createElement('canvas')
    paintScene(canvas, scene, art.value)
    const link = document.createElement('a')
    link.href = URL.createObjectURL(await toBlob(canvas, 'image/png'))
    link.download = `uhti-${fileName()}-${place.value}.png`
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
    remember()
  }

  /** Фраза пошла в дело — роботу это образец. Не записалась — баннеру это не мешает. */
  function remember() {
    onShelf('like', look.phrase.trim()).catch(() => {})
  }

  /** На сайт — спрятанным: показывает его владелец в «Баннерах». */
  async function toSite(): Promise<boolean> {
    const about = subject.value
    const spot = about && homePlace(place.value, about.about)
    if (!spot || !hero.value || saving.value)
      return false
    saving.value = true
    const { canvas, size } = hero.value
    const base = `uhti-${fileName()}-${crypto.randomUUID().slice(0, 8)}`
    const sent: { bucket: string, path: string }[] = []
    const send = async (bucket: string, path: string, file: Blob) => {
      const { error } = await supabase.storage.from(bucket).upload(path, file, { contentType: 'image/webp', cacheControl: YEAR })
      if (error)
        throw error
      sent.push({ bucket, path })
    }
    try {
      await Promise.all(posterSteps(size).map(async side => send(BUCKET_NAME_BANNERS, `${base}-${side}.webp`, await toFile(canvas, side))))
      const sign = logo.value && `banners/${base}`
      if (sign)
        await send(BUCKET_NAME_BRANDS, `${sign}_sm.webp`, await toFile(logo.value!.canvas, 400))

      const { card } = layOut(place.value, draft(base)!, sign ?? undefined)!
      const last = await supabase.from('banners').select('display_order').eq('placement', spot).order('display_order', { ascending: false }).limit(1)
      const { error } = await supabase.from('banners').insert({
        placement: spot,
        display_order: (last.data?.[0]?.display_order ?? 0) + 1,
        is_active: false,
        about: about.about,
        title: card.phrase,
        description: look.label.trim() || null,
        image_url: base,
        category_id: about.about === 'category' ? about.id : null,
        brand_id: about.about === 'brand' ? about.id : null,
        product_id: toy.value?.id ?? null,
        design: card.design as unknown as Json,
        cta_link: about.about === 'link' ? about.href : null,
      })
      if (error)
        throw error
      remember()
      return true
    }
    catch (error) {
      toast.error('Баннер не сохранился', { description: (error as Error).message })
      // Без строки в базе файлы не нужны никому
      await Promise.all(sent.map(({ bucket, path }) => supabase.storage.from(bucket).remove([path])))
      return false
    }
    finally {
      saving.value = false
    }
  }

  // ---------- чему учится робот ----------

  const shelf = shallowRef<PhraseShelf>(emptyShelf())
  async function onShelf(move: ShelfMove, phrase: string) {
    shelf.value = await adminFetch<PhraseShelf>('/api/admin/banner-studio/shelf', { method: 'POST', body: { move, phrase } })
  }

  onScopeDispose(dropHero)

  return {
    subject,
    toy,
    photo,
    cuts,
    kind,
    even,
    hero,
    cutting,
    problem,
    step: cutter.step,
    loaded: cutter.loaded,
    look,
    nudges,
    place,
    composed,
    art,
    ready,
    saving: readonly(saving),
    photoUrl,
    takenAt,
    pickSubject,
    pickToy,
    pickPhoto,
    cutPhoto,
    cut,
    chooseCut,
    take,
    sketch,
    setHero,
    nudge,
    download,
    toSite,
    shelf,
    onShelf,
  }
}

export type BannerStudio = ReturnType<typeof useBannerStudio>
const STUDIO: InjectionKey<BannerStudio> = Symbol('banner-studio')

export const provideStudio = (studio: BannerStudio) => provide(STUDIO, studio)
/** Части страницы берут состояние отсюда. */
export const useStudio = (): BannerStudio => inject(STUDIO)!
