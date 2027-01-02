import type { InjectionKey } from 'vue'
import type { RobotVariant } from '@/composables/admin/useBannerRobot'
import type { BannerStudio } from '@/composables/admin/useBannerStudio'
import type { Beat, RoomMode } from '@/utils/studio/room'
import type { SceneId } from '@/utils/studio/scene'
import { useMediaQuery } from '@vueuse/core'
import { useBannerRobot } from '@/composables/admin/useBannerRobot'
import { placeOf } from '@/utils/studio/places'
import { robotSpot, ROOM_WIDE, roomLayout, standLayout, StudioWork } from '@/utils/studio/room'

/**
 * Комната «Студии баннеров» (Claude Design, 30.12.2026): какой сейчас шаг, что
 * на трёх мольбертах и чем занят робот на экране. Только вид: что выбрано и как
 * разложен баннер, знает `useBannerStudio`, что робот делает на самом деле —
 * `useBannerRobot`. Отсюда их только читают и зовут.
 */

/** Наклейка на холсте варианта, в долях холста: к ней робот тянется кистью. */
export interface VariantMark { ratio: number, x: number, y: number, d: number }
/** Три группы настроек в доводке. */
export type TuneGroup = 'toy' | 'stage' | 'words' | 'look'

/**
 * Ширина к высоте каждого вида. Слайд и карточку рисует сам сайт — размеры те же,
 * что в components/admin/banners/Preview.vue.
 */
export const VIEW_RATIO: Record<SceneId, number> = {
  'hero-l': 1440 / 662,
  'hero-m': 1440 / 662,
  'hero-s': 390 / 505,
  'card-m': 712 / 296,
  'card-s': 316 / 196,
  'post': 1,
  'story': 1080 / 1920,
  'print': 1819 / 2551,
}

const EASELS = [0, 1, 2]
/** Столбик уже этого не бывает шире: на планшете холсты были бы слишком большими. */
const COLUMN = 560

export function useStudioRoom(studio: BannerStudio) {
  const { subject, toy, photo, look, place, photoUrl } = studio
  const robot = useBannerRobot(studio)
  const { step, variants, problem } = robot

  /** Сколько места под комнату; 0 — ещё не измерили. */
  const space = ref(0)
  const width = computed(() => space.value < ROOM_WIDE ? Math.min(COLUMN, space.value) : space.value)
  const calm = useMediaQuery('(prefers-reduced-motion: reduce)')

  // ---------- шаги ----------

  /** Доводка открыта: взяли вариант или «Сделать самому». */
  const tuning = ref(false)
  /** Какой из трёх взят; `null` — делает сам. */
  const taken = ref<number | null>(null)
  const group = ref<TuneGroup>('toy')
  /** Открыт листок «О чём баннер» поверх комнаты. */
  const changing = ref(false)

  /** С чего робот начал: ничего не вышло — вернём как было. */
  let left: { tuning: boolean, taken: number | null } | null = null
  watch(subject, () => {
    left = null
    tuning.value = false
    taken.value = null
    changing.value = false
  }, { flush: 'sync' })

  // ---------- три мольберта ----------

  /** Вариант остаётся на своём мольберте, когда соседа убрали. */
  const slots = shallowRef<(RobotVariant | null)[]>(EASELS.map(() => null))
  /** В этом заходе уже есть новый вариант: до него холсты чистые. */
  const fresh = ref(true)

  // На мольбертах — три первых, остальные в запасе. Кто из них уже стоит, стоит где стоял,
  // а на пустое место встаёт следующий: переделанный роботом или запасной вместо «Не то»
  watch(variants, (now) => {
    const best = now.slice(0, EASELS.length)
    const waiting = best.filter(v => !slots.value.includes(v))
    fresh.value ||= waiting.length > 0
    slots.value = slots.value.map(v => v && best.includes(v) ? v : waiting.shift() ?? null)
  }, { flush: 'sync' })
  const spares = computed(() => Math.max(0, variants.value.length - EASELS.length))

  // Робот взялся за дело — холсты чистые; ничего не вышло — всё как было до него
  watch(step, (now, before) => {
    if (now && !before) {
      left = { tuning: tuning.value, taken: taken.value }
      fresh.value = false
      tuning.value = false
      taken.value = null
      changing.value = false
    }
    else if (!now && !fresh.value) {
      fresh.value = true
      tuning.value = left?.tuning ?? false
      taken.value = left?.taken ?? null
    }
  }, { flush: 'sync' })

  const easels = computed(() => fresh.value ? slots.value : slots.value.map(() => null))
  const made = computed(() => easels.value.filter(Boolean).length)

  /** О чём баннер, уже ясно, а игрушки ещё нет: новинка сайта или пустой раздел. */
  const needToy = computed(() => !!subject.value && !toy.value && !photo.value)
  const mode = computed<RoomMode>(() => step.value
    ? 'work'
    : tuning.value && !needToy.value
      ? 'tune'
      : made.value
        ? 'pick'
        : subject.value ? 'toy' : 'start')
  const asking = computed(() => mode.value === 'start' || changing.value || (mode.value === 'toy' && needToy.value))
  /** Одна беда на всю комнату: робота или самой студии. */
  const trouble = computed(() => problem.value || studio.problem.value)

  async function take(i: number) {
    const variant = slots.value[i]
    if (!variant)
      return
    taken.value = i
    tuning.value = true
    await studio.take(variant)
  }
  function byHand() {
    taken.value = null
    tuning.value = true
    group.value = look.phrase.trim() ? 'toy' : 'words'
  }

  // ---------- где что стоит и чем занят робот ----------

  const layout = computed(() => roomLayout(mode.value, width.value))
  /** Виды баннера на выбранном месте. Планшетный отдельно не показываем: он повторяет компьютерный. */
  const views = computed<SceneId[]>(() => placeOf(place.value).scenes.filter(id => id !== 'hero-m'))
  /** Как они стоят на широком мольберте в доводке. */
  const bench = computed(() => standLayout(width.value, views.value.map(id => VIEW_RATIO[id])))
  /** Фото на столе: то, что робот рассматривает. */
  const desk = computed(() => {
    const own = photo.value?.startsWith('blob:') ? [photo.value] : []
    const many = (subject.value?.toys.length ?? 0) > 1
    const list = many ? subject.value!.toys.map(t => t.photos[0]!) : toy.value?.photos ?? []
    return [...own, ...list].slice(0, layout.value.photos.count).map(path => photoUrl(path, 'sm'))
  })
  /** Первое фото — левее, если их меньше, чем мест на столе. */
  const firstPhoto = computed(() => {
    const { x, step: gap, count } = layout.value.photos
    return x + gap * (count - desk.value.length) / 2
  })

  const beat = shallowRef<Beat>({ n: 0, stop: 0, act: 'write', pinned: 0, balls: 0, easel: 0, near: false })
  const work = new StudioWork(() => (beat.value = { ...work.beat }), () => Math.max(1, desk.value.length))
  watch([step, calm], () => work.show(step.value, calm.value))
  // Страницу держит KeepAlive: пока её не видно, роботу двигаться незачем
  onDeactivated(() => work.stop())
  onActivated(() => step.value && work.show(step.value, calm.value))
  onScopeDispose(() => work.stop())

  const spot = computed(() => robotSpot({ ...layout.value, photos: { ...layout.value.photos, x: firstPhoto.value } }, step.value, beat.value))
  const marks = reactive<(VariantMark | null)[]>([null, null, null])
  /** Ушёл к магазинам за фразами. */
  const away = ref(false)
  /** Баннер на сайте — робот радуется, пока его снова не меняют. */
  const saved = ref(false)

  return {
    robot,
    space,
    width,
    calm,
    mode,
    tuning,
    taken,
    group,
    changing,
    needToy,
    asking,
    trouble,
    easels,
    made,
    spares,
    take,
    byHand,
    layout,
    views,
    bench,
    desk,
    firstPhoto,
    beat,
    spot,
    marks,
    away,
    saved,
  }
}

export type StudioRoom = ReturnType<typeof useStudioRoom>
const ROOM: InjectionKey<StudioRoom> = Symbol('studio-room')

export const provideRoom = (room: StudioRoom) => provide(ROOM, room)
/** Части комнаты берут её отсюда. */
export const useRoom = (): StudioRoom => inject(ROOM)!
