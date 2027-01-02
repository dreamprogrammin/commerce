import type { BannerStudio, CrewToy, StudioVariant } from '@/composables/admin/useBannerStudio'
import type { BannerIdea, BannerLook, IdeaReply, LookReply } from '@/utils/studio/ideas'
import type { Scene } from '@/utils/studio/scene'
import type { SetId } from '@/utils/studio/sets'
import type { StudioToy } from '@/utils/studio/subject'
import { FetchError } from 'ofetch'
import { adminFetch } from '@/utils/adminFetch'
import { losesToy, pickColor, rankTogether } from '@/utils/studio/colors'
import { emptyLook, stageColors } from '@/utils/studio/compose'
import { contactSheet, readToy, toJpeg } from '@/utils/studio/hero'
import { fitsSet, setOf } from '@/utils/studio/sets'

/**
 * Робот «Дизайнер» в студии: одно нажатие — три готовых баннера. Фразы, сцену и
 * фото выбирает модель на сервере; вырезает, расставляет и красит студия здесь,
 * в браузере; потом робот смотрит на картинки и исправляет, что вышло не так:
 * грязную вырезку, игрушку, которая слилась с фоном или повисла в воздухе.
 */

export interface RobotVariant extends StudioVariant {
  why: string
  /** Вырезка так и осталась неровной. */
  dirty: boolean
  /** Что предложила модель: по нему вариант собирают заново. */
  idea: BannerIdea
  /** Кто на сцене, главная — первой. */
  cast: Role[]
}

interface Cell { toy: StudioToy | null, photo: string }
/** Игрушка баннера и фото на случай, если это не вырежется. */
interface Role extends Cell { spare: Cell | null }

export const ROBOT_STEPS = {
  photos: 'Рассматривает фото…',
  think: 'Придумывает фразы и отбирает лучшие, это около минуты…',
  cut: 'Вырезает игрушки и ставит сцены…',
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

  /** На какой сцене эта компания уместится; белой игрушке среди облаков не место. */
  function settle(set: SetId | null, facts: readonly CrewToy['facts'][]): SetId | null {
    const stage = set && setOf(set)
    if (!stage)
      return null
    const lost = stage.pale && losesToy(rankTogether(facts.map(f => f.duo)), '#ffffff')
    return fitsSet(stage, facts.length) && !lost ? set : 'arc'
  }

  /** Вырезать игрушки, поставить на сцену и подобрать цвет, которого ещё нет ни рядом на сайте, ни у других вариантов. */
  async function build(idea: BannerIdea, cast: Role[], others: readonly RobotVariant[]): Promise<RobotVariant> {
    const [main, ...rest] = cast
    // Нейросеть не скачалась — баннер с быстрой вырезкой лучше, чем никакого
    const { cuts, best } = await studio.cutPhoto(main!.photo, true).catch(() => studio.cutPhoto(main!.photo, false))
    const facts = readToy(cuts.find(c => c.kind === best)!.canvas)
    const crew: CrewToy[] = []
    const roles = [main!]
    for (const role of idea.set ? rest : []) {
      // Соседка не вырезалась — обойдёмся без неё
      const ready = await studio.cutCrew(role.toy, role.photo, true).catch(() => null)
      if (ready) {
        crew.push(ready)
        roles.push(role)
      }
    }

    const all = [facts, ...crew.map(c => c.facts)]
    const set = settle(idea.set, all)
    const taken = [...studio.takenAt(place.value), ...others.map(v => v.look.bg!)]
    const rank = rankTogether(all.map(f => f.rank))
    // На «Дуге» и среди облаков за игрушкой не стена, там её цвет ни при чём
    const behind = !set || !['arc', 'clouds', 'snow'].includes(set)
    const wish = idea.bg && !(behind && losesToy(rank, idea.bg)) ? idea.bg : null
    const accent = idea.accent && !losesToy(rankTogether(all.map(f => f.duo)), idea.accent) ? idea.accent : null
    const { wall, accent: second } = set
      ? stageColors(set, place.value, all, { bg: wish, accent }, taken)
      : { wall: wish ?? pickColor(facts.rank, { dark: place.value === 'slide', taken }), accent: null }
    const variant: RobotVariant = {
      toy: main!.toy,
      photo: main!.photo,
      cuts,
      kind: best,
      facts,
      crew,
      why: idea.why,
      dirty: false,
      idea,
      cast: roles,
      look: { ...emptyLook(), phrase: idea.phrase, label: idea.label, bg: wall, set, accent: second, sticker: idea.sticker, show: idea.show, tilt: idea.tilt },
    }
    await studio.prepare(variant)
    return variant
  }

  /** Игрушки варианта слева направо — номерами: робот на проверке считает так же. */
  const leftToRight = ({ toys }: Scene) => toys ? [...toys].sort((a, b) => a.x - b.x).map(t => t.n) : [0]

  /** Замечания к варианту → что поменять. `null` — менять нечего. */
  function remake({ idea, cast, look: { bg, set, accent } }: RobotVariant, { dirty, fault }: Pick<BannerLook, 'dirty' | 'fault'>): { idea: BannerIdea, cast: Role[] } | null {
    let next = { ...idea, set, bg, accent }
    // Грязную вырезку меняем на запасное фото; запасного нет — соседка уходит, а главной деваться некуда
    let roles = cast.flatMap((role, n) => !dirty.includes(n) ? [role] : role.spare ? [{ ...role.spare, spare: null }] : n ? [] : [role])
    if (fault === 'crowd' && roles.length > 1)
      roles = roles.slice(0, -1)
    if (fault === 'air' && set && set !== 'arc')
      next = { ...next, set: 'arc', accent: null }
    if (fault === 'lost')
      next = { ...next, bg: null, accent: null }
    const same = roles.length === cast.length && roles.every((role, n) => role.photo === cast[n]!.photo)
    return same && next.set === set && next.bg === bg ? null : { idea: next, cast: roles }
  }

  /** Робот смотрит на картинки и правит, что не так; исправленное показываем ему ещё раз. */
  async function inspect(still: () => boolean) {
    let suspects = [...variants.value]
    for (let round = 0; round < 2 && suspects.length; round++) {
      const drawn = suspects.flatMap((variant) => {
        const canvas = document.createElement('canvas')
        const scene = studio.sketch(variant, canvas, 900)
        return scene ? [{ variant, scene, data: toJpeg(canvas) }] : []
      })
      if (!drawn.length)
        return
      const { looks, tenge: cost } = await adminFetch<LookReply>('/api/admin/banner-studio/look', {
        method: 'POST',
        body: { pictures: drawn.map(({ variant, scene, data }) => ({ data, toys: leftToRight(scene).map(n => variant.cast[n]?.toy?.name ?? 'своя картинка') })) },
      })
      tenge.value += cost ?? 0
      if (!still())
        return
      suspects = []
      for (const { n, dirty: marks, hides, fault } of looks) {
        const { variant, scene } = drawn[n]!
        const order = leftToRight(scene)
        const dirty = marks.flatMap(i => order[i] ?? [])
        let next: RobotVariant = { ...variant, dirty: dirty.includes(0) }
        if (hides && scene.sticker) {
          // Место под наклейкой — главное: туда больше не клеим
          const { spot, sticker } = scene
          const at = scene.toys?.find(t => t.n === 0) ?? scene.toy
          next.look = { ...next.look, face: [(spot.x - at.x) / at.w + 0.5, (spot.y - at.y) / at.h + 0.5, sticker.d / 2 / Math.min(at.w, at.h)] }
        }
        const change = remake(variant, { dirty, fault })
        if (change) {
          const others = variants.value.filter(v => v !== variant)
          // «Слилась с фоном» — прежний цвет больше не берём
          const again = await build(change.idea, change.cast, fault === 'lost' ? [...others, variant, variant] : others).catch(() => null)
          if (!still())
            return
          if (again) {
            next = again
            suspects.push(again)
          }
        }
        else {
          await studio.prepare(next)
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
        const cast = [idea, ...idea.crew].map(({ photo: n, spare }): Role => ({ ...photos[n]!, spare: spare === null ? null : photos[spare] ?? null }))
        // Одно фото не вырезалось — остальные варианты от этого не страдают
        const variant = await build(idea, cast, ready).catch((error: Error) => {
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
    studio.onShelf('reject', variant.look.phrase, variant.look.set).catch(() => {})
  }

  return { step, problem, variants, tenge, canRun: computed(() => cells().length > 0), run, reject }
}
