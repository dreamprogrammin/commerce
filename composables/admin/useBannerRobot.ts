import type { BannerStudio, StudioVariant } from '@/composables/admin/useBannerStudio'
import type { BannerIdea, IdeaReply, LookReply } from '@/utils/studio/ideas'
import type { StudioToy } from '@/utils/studio/subject'
import { FetchError } from 'ofetch'
import { adminFetch } from '@/utils/adminFetch'
import { losesToy, pickColor } from '@/utils/studio/colors'
import { emptyLook } from '@/utils/studio/compose'
import { contactSheet, readToy, toJpeg } from '@/utils/studio/hero'

/**
 * Робот «Дизайнер» в студии: одно нажатие — три готовых баннера. Фразы и фото
 * выбирает модель на сервере, вырезает, красит и раскладывает студия здесь, в
 * браузере; потом робот смотрит на картинки и отбраковывает грязные вырезки.
 */

export interface RobotVariant extends StudioVariant {
  why: string
  /** Вырезка так и осталась неровной. */
  dirty: boolean
  /** Фото на случай, если это не вырежется. */
  spare: Cell | null
}

interface Cell { toy: StudioToy | null, photo: string }

export const ROBOT_STEPS = {
  photos: 'Рассматривает фото…',
  think: 'Придумывает фразы и отбирает лучшие, это около минуты…',
  cut: 'Вырезает игрушку и собирает баннеры…',
  look: 'Проверяет, что получилось…',
} as const

/** Фото на листе: у одной игрушки — все, у раздела и бренда — по два от первых восьми. */
const PHOTOS = 12
const TOYS = 8

/** Текст ошибки сервера, а не «[POST] /api/…: 502». */
export const serverSays = (error: unknown) => error instanceof FetchError ? error.data?.message ?? 'Нет связи с сервером' : (error as Error).message

export function useBannerRobot(studio: BannerStudio) {
  const { subject, toy, photo, place, look } = studio
  const step = ref<keyof typeof ROBOT_STEPS | null>(null)
  const problem = ref('')
  const variants = shallowRef<RobotVariant[]>([])
  /** Потрачено на этот баннер, ₸. */
  const tenge = ref(0)
  let shown: string[] = []
  let turn = 0

  watch(subject, () => {
    turn++
    step.value = null
    problem.value = ''
    variants.value = []
    tenge.value = 0
    shown = []
  })

  /** Что показать роботу: выбранное — первым. */
  function cells(): Cell[] {
    const own = photo.value?.startsWith('blob:') ? [{ toy: toy.value, photo: photo.value }] : []
    const toys = subject.value?.about === 'category' || subject.value?.about === 'brand'
      ? [...(toy.value ? [toy.value] : []), ...subject.value.toys.filter(t => t.id !== toy.value?.id)].slice(0, TOYS)
      : toy.value ? [toy.value] : []
    return [...own, ...toys.flatMap(t => t.photos.slice(0, toys.length > 1 ? 2 : PHOTOS).map(path => ({ toy: t, photo: path })))]
  }

  /** Вырезать и подобрать цвет, которого ещё нет ни рядом на сайте, ни у других вариантов. */
  async function build(idea: Pick<BannerIdea, 'phrase' | 'why' | 'show' | 'tilt' | 'bg' | 'sticker' | 'label'>, cell: Cell, spare: Cell | null, others: readonly RobotVariant[]): Promise<RobotVariant> {
    // Нейросеть не скачалась — баннер с быстрой вырезкой лучше, чем никакого
    const { cuts, best } = await studio.cutPhoto(cell.photo, true).catch(() => studio.cutPhoto(cell.photo, false))
    const facts = readToy(cuts.find(c => c.kind === best)!.canvas)
    const bg = idea.bg && !losesToy(facts.rank, idea.bg)
      ? idea.bg
      : pickColor(facts.rank, { dark: place.value === 'slide', taken: [...studio.takenAt(place.value), ...others.map(v => v.look.bg!)] })
    return {
      ...cell,
      cuts,
      kind: best,
      facts,
      why: idea.why,
      dirty: false,
      spare,
      look: { ...emptyLook(), phrase: idea.phrase, label: idea.label, bg, sticker: idea.sticker, show: idea.show, tilt: idea.tilt },
    }
  }

  /** Робот смотрит на картинки. Грязная вырезка — берём запасное фото и показываем ещё раз. */
  async function inspect(still: () => boolean) {
    let suspects = [...variants.value]
    for (let round = 0; round < 2 && suspects.length; round++) {
      const drawn = suspects.flatMap((variant) => {
        const canvas = document.createElement('canvas')
        const scene = studio.sketch(variant, canvas, 900)
        return scene ? [{ variant, scene, picture: toJpeg(canvas) }] : []
      })
      const { looks, tenge: cost } = await adminFetch<LookReply>('/api/admin/banner-studio/look', { method: 'POST', body: { pictures: drawn.map(d => d.picture) } })
      tenge.value += cost ?? 0
      if (!still())
        return
      suspects = []
      for (const { n, dirty, hides } of looks) {
        const { variant, scene } = drawn[n]!
        let next: RobotVariant = { ...variant, dirty }
        if (hides && scene.sticker) {
          // Место под наклейкой — главное: туда больше не клеим
          const { toy: at, spot, sticker } = scene
          next.look = { ...next.look, face: [(spot.x - at.x) / at.w + 0.5, (spot.y - at.y) / at.h + 0.5, sticker.d / 2 / Math.min(at.w, at.h)] }
        }
        if (dirty && variant.spare) {
          const { look: { phrase, label, bg, sticker, show, tilt }, why, spare } = variant
          next = await build({ phrase, label, bg, sticker, show, tilt, why }, spare, null, []).catch(() => next)
          if (!still())
            return
          if (next.photo === spare.photo)
            suspects.push(next)
        }
        variants.value = variants.value.map(v => v === variant ? next : v)
      }
    }
  }

  /** Придумать три баннера. `wish` — просьба владельца своими словами. */
  async function run(wish: string) {
    const about = subject.value
    const photos = cells()
    if (!about || !photos.length || step.value)
      return
    const mine = ++turn
    const still = () => mine === turn
    problem.value = ''
    try {
      step.value = 'photos'
      const sheet = await contactSheet(photos.map(c => studio.photoUrl(c.photo, 'sm')))
      step.value = 'think'
      const { ideas, tenge: cost } = await adminFetch<IdeaReply>('/api/admin/banner-studio/idea', {
        method: 'POST',
        body: { about: about.about, id: about.id, name: about.name, href: about.href, place: place.value, cells: photos.map(c => c.toy?.id ?? ''), sheet, wish: wish.trim(), now: look.phrase.trim(), shown },
      })
      if (!still())
        return
      tenge.value += cost ?? 0
      shown.push(...ideas.map(i => i.phrase))
      step.value = 'cut'
      const ready: RobotVariant[] = []
      let failed = ''
      for (const idea of ideas) {
        const spare = idea.spare === null ? null : photos[idea.spare] ?? null
        // Одно фото не вырезалось — остальные варианты от этого не страдают
        const variant = await build(idea, photos[idea.photo]!, spare, ready).catch((error: Error) => {
          failed = error.message
          return null
        })
        if (!still())
          return
        if (variant) {
          ready.push(variant)
          variants.value = [...ready]
        }
      }
      if (!ready.length)
        throw new Error(failed)
      step.value = 'look'
      // Не посмотрел — баннеры всё равно готовы, их видит владелец
      await inspect(still).catch(error => console.warn('[studio] робот не проверил баннеры:', serverSays(error)))
    }
    catch (error) {
      if (still())
        problem.value = serverSays(error)
    }
    finally {
      if (still())
        step.value = null
    }
  }

  /** Не понравилось: робот больше такого не предложит. */
  function reject(variant: RobotVariant) {
    variants.value = variants.value.filter(v => v !== variant)
    studio.onShelf('reject', variant.look.phrase).catch(() => {})
  }

  return { step, problem, variants, tenge, canRun: computed(() => cells().length > 0), run, reject }
}
