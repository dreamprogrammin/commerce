import type { BannerStudio, CrewToy, StudioVariant } from '@/composables/admin/useBannerStudio'
import type { BannerIdea, BannerLook, IdeaReply, LookPicture, LookReply } from '@/utils/studio/ideas'
import type { IdeaId } from '@/utils/studio/library'
import type { Scene } from '@/utils/studio/scene'
import type { SetId } from '@/utils/studio/sets'
import type { StudioToy } from '@/utils/studio/subject'
import { FetchError } from 'ofetch'
import { cutFor } from '@/composables/admin/useBannerStudio'
import { adminFetch } from '@/utils/adminFetch'
import { losesToy, pickColor, rankTogether } from '@/utils/studio/colors'
import { emptyLook, stageColors } from '@/utils/studio/compose'
import { contactSheet, readToy, toJpeg } from '@/utils/studio/hero'
import { DUOS, fitsSet, PLAIN, setOf } from '@/utils/studio/sets'
import { trickOf } from '@/utils/studio/tricks'
import { focusOf } from '@/utils/studio/tricks/kit'

/**
 * Робот «Дизайнер» в студии: одно нажатие — и на мольбертах три баннера. Идеи,
 * фразы и фото выбирает модель на сервере; вырезает, расставляет и красит студия
 * здесь, в браузере; потом робот смотрит на картинки и исправляет, что вышло не
 * так: грязную вырезку, игрушку, которая слилась с фоном, лупу мимо лица.
 *
 * Собирает он до пяти: три лучших — на мольберты, остальные ждут в запасе и
 * встают на место того, что не понравился.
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
  think: 'Ищет идею и пишет к ней фразы, это минута-две…',
  cut: 'Вырезает игрушки и собирает баннеры…',
  look: 'Проверяет и выбирает три лучших…',
} as const

/** Фото на листе: у одной игрушки — все, у раздела и бренда — по два от первых восьми. */
const PHOTOS = 12
const TOYS = 8

/** Текст ошибки сервера, а не «[POST] /api/…: 502». */
export const serverSays = (error: unknown) => error instanceof FetchError ? error.data?.message ?? 'Нет связи с сервером' : (error as Error).message

export function useBannerRobot(studio: BannerStudio) {
  const { subject, toy, photo, place, look, crew } = studio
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

  /** Что показать роботу: выбранное — первым; у одного товара — и те, кого владелец сам поставил рядом. */
  function cells(): Cell[] {
    const own = photo.value?.startsWith('blob:') ? [{ toy: toy.value, photo: photo.value }] : []
    const many = subject.value?.about === 'category' || subject.value?.about === 'brand'
    const mates = many ? subject.value!.toys.filter(t => t.id !== toy.value?.id) : crew.value.flatMap(c => c.toy ?? [])
    const toys = [...(toy.value ? [toy.value] : []), ...mates].slice(0, TOYS)
    return [...own, ...toys.flatMap(t => t.photos.slice(0, toys.length > 1 ? 2 : PHOTOS).map(path => ({ toy: t, photo: path })))]
  }

  /** Годится ли идея такой компании: соседка могла не вырезаться, а белой игрушке среди облаков не место. */
  function settle(set: SetId | null, facts: readonly CrewToy['facts'][]): SetId | null {
    const stage = set && setOf(set)
    if (!stage)
      return null
    const lost = stage.pale && losesToy(rankTogether(facts.map(f => f.duo)), '#ffffff')
    if (fitsSet(stage, facts.length) && !lost)
      return set
    // Место можно сменить на «Дугу», а качели без второй игрушки — уже не шутка
    if (trickOf(stage.id))
      throw new Error('вторая игрушка не вырезалась, а без неё идея не работает')
    return 'arc'
  }

  /** Вырезать игрушки, поставить на сцену и подобрать цвет, которого ещё нет ни рядом на сайте, ни у других вариантов. */
  async function build(idea: BannerIdea, cast: Role[], others: readonly RobotVariant[]): Promise<RobotVariant> {
    const [main, ...rest] = cast
    // Нейросеть не скачалась — баннер с быстрой вырезкой лучше, чем никакого
    const { cuts } = await studio.cutPhoto(main!.photo, true).catch(() => studio.cutPhoto(main!.photo, false))
    // Пульт и коробка рядом нужны, только когда показываем набор целиком
    const { kind, canvas } = cutFor(cuts, !!idea.set || idea.show !== 'whole')!
    const facts = readToy(canvas)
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
    const apart = !!set && !!setOf(set)!.apart
    const wish = idea.bg && (apart || !losesToy(rank, idea.bg)) ? idea.bg : null
    const accent = idea.accent && !losesToy(rankTogether(all.map(f => f.duo)), idea.accent) ? idea.accent : null
    const { wall, accent: second } = set
      ? stageColors(set, place.value, all, { bg: wish, accent }, taken)
      : { wall: wish ?? pickColor(facts.rank, { dark: place.value === 'slide', taken }), accent: null }
    const variant: RobotVariant = {
      toy: main!.toy,
      photo: main!.photo,
      cuts,
      kind,
      facts,
      crew,
      why: idea.why,
      dirty: false,
      idea,
      cast: roles,
      look: { ...emptyLook(), phrase: idea.phrase, label: idea.label, bg: wall, set, accent: second, twist: idea.twist, sticker: idea.sticker, show: idea.show, tilt: idea.tilt },
    }
    await studio.prepare(variant)
    return variant
  }

  /** Игрушки варианта слева направо — номерами: робот на проверке считает так же. Одна и та же несколько раз — один номер. */
  const leftToRight = ({ toys }: Scene) => toys ? [...new Set([...toys].sort((a, b) => a.x - b.x).map(t => t.n))] : [0]

  /** Замечания к варианту → что поменять. `null` — менять нечего. */
  function remake({ idea, cast, look: { bg, set, accent } }: RobotVariant, { dirty, fault }: Pick<BannerLook, 'dirty' | 'fault'>): { idea: BannerIdea, cast: Role[] } | null {
    const stage = set && setOf(set)
    const least = stage ? stage.toys[0] : 1
    let next = { ...idea, set, bg, accent }
    const roles = [...cast]
    for (let n = cast.length - 1; n >= 0; n--) {
      const { spare } = cast[n]!
      if (dirty.includes(n) && spare)
        roles[n] = { ...spare, spare: null }
      // Запасного фото нет — соседка уходит, если идее хватит остальных; главной деваться некуда
      else if (dirty.includes(n) && n && roles.length > least)
        roles.splice(n, 1)
    }
    if (fault === 'crowd' && roles.length > Math.max(1, least))
      roles.pop()
    if (fault === 'air' && stage && !trickOf(stage.id) && set !== 'arc')
      next = { ...next, set: 'arc', accent: null }
    if (fault === 'lost')
      next = stage?.apart ? { ...next, accent: DUOS[bg!]?.find(hex => hex !== accent) ?? null } : { ...next, bg: null, accent: null }
    const same = roles.length === cast.length && roles.every((role, n) => role.photo === cast[n]!.photo)
    return same && next.set === set && next.bg === bg && next.accent === accent ? null : { idea: next, cast: roles }
  }

  /** Робот сказал, что наклейка закрыла главное или лупа мимо лица. `null` — вид прежний. */
  function refocus({ look }: RobotVariant, scene: Scene, { hides, face }: BannerLook, k: number): RobotVariant['look'] | null {
    /** Точка места → где это на главной игрушке; её бывает несколько, берём ближнюю. */
    const onToy = (x: number, y: number) => {
      const copies = scene.toys?.filter(t => t.n === 0) ?? [scene.toy]
      const at = copies.reduce((a, b) => Math.hypot(x - b.x, y - b.y) < Math.hypot(x - a.x, y - a.y) ? b : a)
      const share = (d: number, side: number) => Math.min(0.95, Math.max(0.05, d / side + 0.5))
      return { at, x: share(x - at.x, at.w), y: share(y - at.y, at.h) }
    }
    const focus = !!look.set && !!setOf(look.set)!.focus
    let next = look
    if (focus && face) {
      const { at, x, y } = onToy(face[0] / k, face[1] / k)
      next = { ...next, face: [x, y, focusOf(at, { ...look.twist, face: null })[2]] }
    }
    if (hides && scene.sticker) {
      // Место под наклейкой — главное: туда больше не клеим. Лупе и лучу такую точку не подсунешь
      const { at, x, y } = onToy(scene.spot.x, scene.spot.y)
      next = focus ? { ...next, sticker: 'none' } : { ...next, face: [x, y, scene.sticker.d / 2 / Math.min(at.w, at.h)] }
    }
    return next === look ? null : next
  }

  /** Робот смотрит на картинки и правит, что не так; исправленное показываем ему ещё раз. Лучшие — вперёд. */
  async function inspect(still: () => boolean) {
    let suspects = [...variants.value]
    /** Место варианта по мнению робота; переделанный наследует место прежнего. */
    const rank = new Map(suspects.map((variant, i) => [variant, i]))
    for (let round = 0; round < 2 && suspects.length; round++) {
      const drawn = suspects.flatMap((variant) => {
        const canvas = document.createElement('canvas')
        const scene = studio.sketch(variant, canvas, 900)
        return scene ? [{ variant, scene, canvas }] : []
      })
      if (!drawn.length)
        break
      const pictures = drawn.map(({ variant: { look: { set, phrase }, cast }, scene, canvas }): LookPicture => ({
        data: toJpeg(canvas),
        size: [canvas.width, canvas.height],
        idea: set ?? PLAIN,
        phrase,
        toys: leftToRight(scene).map(n => cast[n]?.toy?.name ?? 'своя картинка'),
      }))
      const { looks, best, tenge: cost } = await adminFetch<LookReply>('/api/admin/banner-studio/look', { method: 'POST', body: { pictures } })
      tenge.value += cost ?? 0
      if (!still())
        return
      if (!round)
        best.forEach((n, i) => rank.set(drawn[n]!.variant, i - drawn.length))
      suspects = []
      for (const seen of looks) {
        const { variant, scene, canvas } = drawn[seen.n]!
        const order = leftToRight(scene)
        const dirty = seen.dirty.flatMap(i => order[i] ?? [])
        const change = remake(variant, { dirty, fault: seen.fault })
        const others = variants.value.filter(v => v !== variant)
        // «Слилась с фоном» — прежний цвет больше не берём
        const again = change && await build(change.idea, change.cast, seen.fault === 'lost' ? [...others, variant, variant] : others).catch(() => null)
        const look = again ? null : refocus(variant, scene, seen, canvas.width / scene.w)
        const next: RobotVariant = again ?? { ...variant, dirty: dirty.length > 0, look: look ?? variant.look }
        if (!again)
          await studio.prepare(next)
        if (!still())
          return
        if (again || look)
          suspects.push(next)
        rank.set(next, rank.get(variant)!)
        variants.value = variants.value.map(v => v === variant ? next : v)
      }
    }
    variants.value = [...variants.value].sort((a, b) => Number(a.dirty) - Number(b.dirty) || rank.get(a)! - rank.get(b)!)
  }

  /** Придумать баннеры. `wish` — просьба владельца своими словами, `only` — идея, которую он выбрал сам. */
  async function run(wish: string, only: IdeaId | null = null) {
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
        body: { about: about.about, id: about.id, name: about.name, href: about.href, place: place.value, cells: photos.map(c => c.toy?.id ?? ''), sheet, wish: wish.trim(), now: look.phrase.trim(), shown, only },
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
