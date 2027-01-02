import type { InjectionKey } from 'vue'
import type { Database, Json } from '@/types'
import type { Composed, Nudges, StageMoves, StudioLook, ToyFacts } from '@/utils/studio/compose'
import type { CutKind } from '@/utils/studio/cut.worker'
import type { CutToy, Hero } from '@/utils/studio/hero'
import type { SceneArt } from '@/utils/studio/paint'
import type { PhraseShelf, ShelfMove } from '@/utils/studio/phrases'
import type { StudioPlace } from '@/utils/studio/places'
import type { Nudge, Scene } from '@/utils/studio/scene'
import type { SetId, Shot } from '@/utils/studio/sets'
import type { StudioSubject, StudioToy, SubjectRequest } from '@/utils/studio/subject'
import { computedAsync, useLocalStorage } from '@vueuse/core'
import { toast } from 'vue-sonner'
import { useToyCutter } from '@/composables/admin/useToyCutter'
import { useSupabaseStorage } from '@/composables/menuItems/useSupabaseStorage'
import { BUCKET_NAME_BANNERS, BUCKET_NAME_BRANDS, BUCKET_NAME_PRODUCT } from '@/constants'
import { adminFetch } from '@/utils/adminFetch'
import { HOME_BANNER_PLACES, parsePosterDesign, POSTER_MIN_DISCOUNT, posterSteps, STAGE_STEPS, stageFile } from '@/utils/bannerPoster'
import { slugify } from '@/utils/slugify'
import { paintStage } from '@/utils/studio/backdrop'
import { compose, emptyLook, SITE_SHEET } from '@/utils/studio/compose'
import { copyCanvas, loadBitmap, loadLogo, makeHero, readToy, toFile } from '@/utils/studio/hero'
import { ideaOf, isSample } from '@/utils/studio/library'
import { measurePhrase, paintScene, posterFonts, toBlob, toCanvas } from '@/utils/studio/paint'
import { emptyShelf } from '@/utils/studio/phrases'
import { homePlace, placeOf } from '@/utils/studio/places'
import { noNudge } from '@/utils/studio/scene'
import { fitsSet, PLAIN, setOf, SHOTS } from '@/utils/studio/sets'
import { shotOf } from '@/utils/studio/stage'
import { readSubject, shortName } from '@/utils/studio/subject'
import { noTwist } from '@/utils/studio/tricks/kit'

/**
 * «Студия баннеров» (/admin/banner-studio): всё состояние страницы. Выбрали, о
 * чём баннер, — берём игрушку, вырезаем с фото, раскладываем на все места.
 * Содержание одно на все места, меняется только раскладка.
 *
 * На сайт уходит не картинка, а строка `banners` и файлы вырезанной игрушки —
 * или листа со сценой, если игрушек несколько и они где-то стоят. Цену и скидку
 * сайт подставляет сам.
 */

/** Одна вырезка на выбор. `best` — та, что вышла чище всех. */
export interface CutChoice { kind: CutKind, canvas: HTMLCanvasElement, thumb: string, best: boolean }

/** Какую взять: `alone` — игрушка одна, без пульта и коробки, что сняты рядом; иначе всё, как на фото. */
export const cutFor = (list: readonly CutChoice[], alone: boolean) => (alone && list.find(c => c.kind === 'solo')) || list.find(c => c.best)

/** Игрушка сцены рядом с главной. */
export interface CrewToy {
  toy: StudioToy | null
  photo: string
  canvas: HTMLCanvasElement
  facts: ToyFacts
}

/** Баннер, который собрал робот: его можно показать и взять в работу. */
export interface StudioVariant {
  /** `null` — картинку владелец принёс сам. */
  toy: StudioToy | null
  photo: string
  cuts: CutChoice[]
  kind: CutKind
  facts: ToyFacts
  crew: CrewToy[]
  look: StudioLook
}

/** Лист сцены: холст — чтобы рисовать дальше, адрес — чтобы показать. */
interface Sheet { canvas: HTMLCanvasElement, url: string }

/** Пикселей в точке листа: пока правят — поменьше, чтобы рисовалось на ходу; в файл — сколько нужно самому крупному. */
const SHEET_SCALE: Record<'draft' | 'file', Record<Shot, number>> = { draft: { l: 0.8, s: 2 }, file: { l: 2400 / 1760, s: 2 } }
/** Прозрачная точка: лист ещё рисуется. */
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='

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
  /** Остальные игрушки сцены. */
  const crew = shallowRef<CrewToy[]>([])
  const moves = ref<StageMoves>({})
  /** Какую игрушку сцены взяли последней: её увеличивает ползунок «Размер». */
  const picked = ref(0)
  watch(crew, () => picked.value = 0)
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
      return { kind, canvas, thumb: copyCanvas(canvas, [0, 0, width, height], 200 / Math.max(width, height)).toDataURL(), best: kind === best }
    })
    return { cuts, even }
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
      await chooseCut(cutFor(result.cuts, !!look.set)!.kind)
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

  /** Подчищено руками: ни одна из вырезок уже не такая. */
  async function setOwn(canvas: HTMLCanvasElement) {
    kind.value = null
    await setHero(canvas)
  }

  /** Вырезка для сцены (`alone`) или для ровного цвета. Выбрал владелец свою — её и держим. */
  function pieceFor(alone: boolean): CutChoice | undefined {
    const auto = cutFor(cuts.value, !!look.set)
    return auto?.kind === kind.value ? cutFor(cuts.value, alone) : cuts.value.find(c => c.kind === kind.value)
  }

  /** Главная игрушка, какой она встанет на сцену (`alone`) или на ровный цвет. */
  function toyFor(alone: boolean): CutToy | null {
    const piece = pieceFor(alone)
    return piece ? readToy(piece.canvas) : hero.value
  }

  async function pickPhoto(path: string | null) {
    photo.value = path
    nudges.value = {}
    moves.value = {}
    Object.assign(look, { face: null, tilt: 0, show: 'auto', twist: { ...look.twist, faces: 'left' } })
    dropHero()
    // Быстрая вырезка — сразу на баннер, чистая придёт следом
    if (await cut(false) && smartWorks.value)
      await cut(true)
  }

  async function pickToy(next: StudioToy | null) {
    toy.value = next
    // Одна игрушка дважды на сцене не нужна
    crew.value = crew.value.filter(c => c.toy?.id !== next?.id)
    if (subject.value?.about === 'product' && next)
      look.label = shortName(next.name)
    await pickPhoto(next?.photos[0] ?? null)
  }

  /** Взять в работу вариант робота. */
  async function take({ toy: next, photo: path, cuts: pieces, kind: best, crew: others, look: ready }: StudioVariant) {
    cutTurn++
    cutting.value = false
    problem.value = ''
    toy.value = next
    photo.value = path
    nudges.value = {}
    moves.value = {}
    crew.value = others
    // Правят его здесь — вариант на мольберте остаётся каким был
    Object.assign(look, ready, { twist: { ...ready.twist } })
    cuts.value = pieces
    even.value = true
    await chooseCut(best)
  }

  // ---------- сцена ----------

  /** Вырезать игрушку для сцены: лучшее, что вышло, и без лишнего рядом. */
  async function cutCrew(next: StudioToy | null, path: string, smart = smartWorks.value): Promise<CrewToy> {
    const { cuts } = await cutPhoto(path, smart).catch(() => cutPhoto(path, false))
    const { canvas } = cutFor(cuts, true)!
    return { toy: next, photo: path, canvas, facts: readToy(canvas) }
  }

  const staging = ref(false)
  /** Поставить ещё одну игрушку. `false` — не вышло, причина в `problem`. */
  async function addToy(next: StudioToy, path = next.photos[0]): Promise<boolean> {
    const about = subject.value
    if (!path || next.id === toy.value?.id || crew.value.some(c => c.toy?.id === next.id))
      return false
    staging.value = true
    problem.value = ''
    try {
      const ready = await cutCrew(next, path)
      // Пока вырезали, могли открыть другой баннер
      if (about !== subject.value)
        return false
      crew.value = [...crew.value, ready]
      moves.value = {}
      return true
    }
    catch (error) {
      problem.value = (error as Error).message
      return false
    }
    finally {
      staging.value = false
    }
  }
  function dropToy(i: number) {
    crew.value = crew.value.filter((_, n) => n !== i)
    moves.value = {}
  }

  /**
   * Выбрать идею руками. Мало игрушек — добавим соседей из того же раздела или
   * бренда. `mates` — кто был рядом на карточке из «Библиотеки идей»: этих поставим всех.
   * Своей фразы ещё нет — покажем образец: шутка складывается из картинки и слов вместе.
   */
  async function setStage(id: SetId | null, mates: readonly CrewToy[] = []) {
    const { says } = ideaOf(id)!
    if (!look.phrase.trim() || (isSample(look.phrase) && !says.includes(look.phrase.trim())))
      look.phrase = says[0]
    const piece = pieceFor(!!id)
    Object.assign(look, { set: id, accent: null, tilt: 0, twist: { ...noTwist(), faces: look.twist.faces } })
    nudges.value = {}
    moves.value = {}
    // Пульт и коробка рядом с игрушкой хороши на ровном цвете, а на торте — мусор
    if (piece && piece.kind !== kind.value)
      void chooseCut(piece.kind)
    const set = id && setOf(id)
    if (!set)
      return
    crew.value = crew.value.slice(0, set.toys[1] - 1)
    const spare = [...mates.flatMap(c => c.toy ?? []), ...subject.value?.toys ?? []].filter(t => t.id !== toy.value?.id && !crew.value.some(c => c.toy?.id === t.id))
    while (crew.value.length + 1 < Math.max(set.toys[0], mates.length + 1) && spare.length && look.set === id)
      await addToy(spare.shift()!)
  }

  /** Сцене не хватает игрушек: пока стоит ровный цвет. */
  const short = computed(() => {
    const set = look.set && setOf(look.set)
    return set && !fitsSet(set, crew.value.length + 1) ? set.toys[0] - crew.value.length - 1 : 0
  })

  /** Сдвинуть или увеличить игрушку на листе; номер ноль — главная. */
  function move(shot: Shot, n: number, change: Partial<Nudge>) {
    const list = [...moves.value[shot] ?? []]
    list[n] = { ...noNudge(), ...list[n], ...change }
    moves.value = { ...moves.value, [shot]: list }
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
    crew.value = []
    moves.value = {}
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
      const saved = parsePosterDesign(design)
      return saved ? [{ placement, bg: saved.stage?.wall ?? saved.bg }] : []
    })
  }

  interface Draft { toy: ToyFacts, toyId: string | null, crew: readonly CrewToy[], image: string, look: StudioLook, nudges?: Nudges, moves?: StageMoves }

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
      crew: draft.crew.map(c => c.facts),
      crewIds: draft.crew.flatMap(c => c.toy?.id ?? []),
      logo: logo.value && { url: logoUrl!, ratio: logo.value.ratio },
      taken: takenAt(at),
      measure: measurePhrase,
    })
  }

  /** То, что сейчас на странице. */
  const draft = (image: string): Draft | null => hero.value && {
    toy: hero.value,
    toyId: toy.value?.id ?? null,
    crew: crew.value,
    image,
    look: { ...look, phrase: look.phrase.trim() || SAMPLE },
    nudges: nudges.value,
    moves: moves.value,
  }

  /** Нарисовать лист сцены; у баннера без сцены его нет. */
  async function drawSheet({ stage }: Composed, shot: Shot, toys: readonly HTMLCanvasElement[], scale: number): Promise<HTMLCanvasElement | null> {
    const staged = stage?.sheets[shot]
    return stage && staged ? paintStage(staged, { set: setOf(stage.set)!, colors: stage, toys }, scale) : null
  }

  const laid = computed(() => {
    const now = draft(hero.value?.url ?? '')
    return now && layOut(place.value, now)
  })

  // Листы рисуются следом за раскладкой; пока новый не готов, виден прежний
  const sheets = shallowRef<Partial<Record<Shot, Sheet>>>({})
  let sheetTurn = 0
  function showSheets(next: Partial<Record<Shot, Sheet>>) {
    Object.values(sheets.value).forEach(s => URL.revokeObjectURL(s.url))
    sheets.value = next
  }
  watch(laid, async (now) => {
    const mine = ++sheetTurn
    if (!now?.stage || !hero.value)
      return showSheets({})
    const toys = [hero.value.canvas, ...crew.value.map(c => c.canvas)]
    try {
      const next = await Promise.all((Object.keys(now.stage.sheets) as Shot[]).map(async (shot) => {
        const canvas = (await drawSheet(now, shot, toys, SHEET_SCALE.draft[shot]))!
        // Рисуется быстрее, чем жмётся: сдвинули ещё раз — этот уже не нужен
        return [shot, { canvas, url: mine === sheetTurn ? URL.createObjectURL(await toBlob(canvas, 'image/webp', 0.86)) : '' }] as const
      }))
      if (mine === sheetTurn)
        showSheets(Object.fromEntries(next))
      else
        next.forEach(([, s]) => s.url && URL.revokeObjectURL(s.url))
    }
    catch (error) {
      if (mine === sheetTurn)
        problem.value = (error as Error).message
    }
  })

  /** То же с листами: их `BannerPoster` показывает прямо из памяти. */
  const composed = computed((): Composed | null => {
    const now = laid.value
    const stage = now?.card.design.stage
    if (!now || !stage)
      return now
    const { l, s } = sheets.value
    return { ...now, card: { ...now.card, design: { ...now.card.design, stage: { ...stage, draft: { l: l?.url ?? BLANK, s: s?.url ?? BLANK } } } } }
  })

  // Листы вариантов робота: один раз на каждое место. Ключ — вид варианта: поменялся вид, нужен и новый лист
  const drawn = new WeakMap<StudioLook, Map<StudioPlace, HTMLCanvasElement | null>>()
  const drawnCount = ref(0)

  function sketchOf(variant: StudioVariant, at = place.value) {
    const done = layOut(at, { toy: variant.facts, toyId: variant.toy?.id ?? null, crew: variant.crew, image: 'sketch', look: variant.look })
    const scene = done?.scenes[placeOf(at).scenes[0]]
    const piece = variant.cuts.find(c => c.kind === variant.kind)
    return done && scene && piece ? { done, scene, piece } : null
  }

  /** Подготовить лист варианта для выбранного места. */
  async function prepare(variant: StudioVariant): Promise<void> {
    const at = place.value
    const now = sketchOf(variant, at)
    const ready = drawn.get(variant.look) ?? new Map<StudioPlace, HTMLCanvasElement | null>()
    if (!now?.done.stage || ready.has(at))
      return
    drawn.set(variant.look, ready.set(at, null))
    const shot = shotOf(now.scene.id)
    ready.set(at, await drawSheet(now.done, shot, [now.piece.canvas, ...variant.crew.map(c => c.canvas)], SHEET_SCALE.draft[shot]).catch(() => null))
    drawnCount.value++
  }

  /** Чем рисовать вариант на выбранном месте; `null` — лист сцены ещё не готов. */
  function artOf(variant: StudioVariant): { scene: Scene, art: SceneArt } | null {
    const now = sketchOf(variant)
    if (!now)
      return null
    // Счётчик — чтобы холсты перерисовались, когда лист будет готов
    const sheet = drawnCount.value >= 0 && now.done.stage ? drawn.get(variant.look)?.get(place.value) ?? null : now.piece.canvas
    if (!sheet) {
      void prepare(variant)
      return null
    }
    return { scene: now.scene, art: { bg: now.done.bg, toy: sheet, logo: logo.value?.canvas, code: null, foot: FLYER_FOOT } }
  }

  /** Вариант робота на выбранном месте: рисуем на холст и отдаём раскладку. */
  function sketch(variant: StudioVariant, canvas: HTMLCanvasElement, width: number): Scene | null {
    const now = artOf(variant)
    if (now)
      paintScene(canvas, now.scene, now.art, width / now.scene.w)
    return now?.scene ?? null
  }

  /** Тот же баннер карточкой, как в «Популярных категориях»: для «Библиотеки идей», `width` — в пикселях. */
  async function paintCard(variant: StudioVariant, canvas: HTMLCanvasElement, width: number): Promise<void> {
    const now = sketchOf(variant, 'card')
    if (!now)
      return
    const { done, scene, piece } = now
    const k = width / scene.w
    const shot = shotOf(scene.id)
    const sheet = await drawSheet(done, shot, [piece.canvas, ...variant.crew.map(c => c.canvas)], k * scene.toy.w / SHOTS[shot].w)
    paintScene(canvas, scene, { bg: done.bg, toy: sheet ?? piece.canvas, logo: logo.value?.canvas, code: null, foot: FLYER_FOOT }, k)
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

  const art = computed<SceneArt | null>(() => {
    const now = composed.value
    const picture = now?.stage ? sheets.value[shotOf(placeOf(place.value).scenes[0])]?.canvas : hero.value?.canvas
    return now && picture ? { bg: now.bg, toy: picture, logo: logo.value?.canvas, code: code.value, foot: FLYER_FOOT } : null
  })

  // ---------- готово ----------

  const ready = computed(() => !!composed.value && !!look.phrase.trim() && !cutting.value && !staging.value)
  const saving = ref(false)
  const fileName = () => slugify(look.label || subject.value!.name).slice(0, 40).replace(/-$/, '') || 'banner'

  /** Баннер картинкой — в полном размере. */
  async function download() {
    const scene = composed.value?.scenes[placeOf(place.value).scenes[0]]
    if (!scene || !art.value || !hero.value)
      return
    const shot = shotOf(scene.id)
    // На странице лист уменьшенный, в файл — в полном размере
    const sheet = await drawSheet(composed.value!, shot, [hero.value.canvas, ...crew.value.map(c => c.canvas)], scene.toy.w / SHOTS[shot].w)
    const canvas = document.createElement('canvas')
    paintScene(canvas, scene, sheet ? { ...art.value, toy: sheet } : art.value)
    const link = document.createElement('a')
    link.href = URL.createObjectURL(await toBlob(canvas, 'image/png'))
    link.download = `uhti-${fileName()}-${place.value}.png`
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
    remember()
  }

  /** Фраза пошла в дело — роботу это образец. Не записалась — баннеру это не мешает. */
  function remember() {
    onShelf('like', look.phrase.trim(), look.set).catch(() => {})
  }

  /** На сайт — спрятанным: показывает его владелец в «Баннерах». */
  async function toSite(): Promise<boolean> {
    const about = subject.value
    const spot = about && homePlace(place.value, about.about)
    if (!spot || !hero.value || saving.value)
      return false
    saving.value = true
    const { canvas, size } = hero.value
    const toys = [canvas, ...crew.value.map(c => c.canvas)]
    const base = `uhti-${fileName()}-${crypto.randomUUID().slice(0, 8)}`
    const sent: { bucket: string, path: string }[] = []
    const send = async (bucket: string, path: string, file: Blob) => {
      const { error } = await supabase.storage.from(bucket).upload(path, file, { contentType: 'image/webp', cacheControl: YEAR })
      if (error)
        throw error
      sent.push({ bucket, path })
    }
    try {
      const done = layOut(place.value, draft(base)!)!
      if (done.stage) {
        for (const shot of Object.keys(done.stage.sheets) as Shot[]) {
          const whole = (await drawSheet(done, shot, toys, SHEET_SCALE.file[shot]))!
          // Верх телефонного листа нужен только Stories: на сайте его не видно, а весит он треть файла
          const high = Math.round(whole.width * SITE_SHEET[shot][1] / SITE_SHEET[shot][0])
          const sheet = copyCanvas(whole, [0, whole.height - high, whole.width, high])
          await Promise.all(STAGE_STEPS[shot].map(async width =>
            send(BUCKET_NAME_BANNERS, stageFile(base, shot, width), await toFile(sheet, width * Math.max(1, high / whole.width), 0.82))))
        }
      }
      else {
        await Promise.all(posterSteps(size).map(async side => send(BUCKET_NAME_BANNERS, `${base}-${side}.webp`, await toFile(canvas, side))))
      }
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
  /** `set` — сцена баннера: по ней робот узнаёт вкус владельца; не передали — решение только о фразе. */
  async function onShelf(move: ShelfMove, phrase: string, set?: SetId | null) {
    const body = { move, phrase, ...(set === undefined ? {} : { set: set ?? PLAIN }) }
    shelf.value = await adminFetch<PhraseShelf>('/api/admin/banner-studio/shelf', { method: 'POST', body })
  }

  onScopeDispose(() => {
    dropHero()
    sheetTurn++
    showSheets({})
  })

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
    crew,
    moves,
    picked,
    staging: readonly(staging),
    short,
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
    setOwn,
    toyFor,
    take,
    cutCrew,
    addToy,
    dropToy,
    setStage,
    move,
    prepare,
    artOf,
    sketch,
    paintCard,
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
