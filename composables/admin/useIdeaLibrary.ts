import type { InjectionKey } from 'vue'
import type { BannerStudio, CrewToy, StudioVariant } from '@/composables/admin/useBannerStudio'
import type { StudioRoom } from '@/composables/admin/useStudioRoom'
import type { Idea, IdeaId } from '@/utils/studio/library'
import { refDebounced } from '@vueuse/core'
import { pickColor, rankTogether } from '@/utils/studio/colors'
import { emptyLook, stageColors } from '@/utils/studio/compose'
import { IDEAS, isSample } from '@/utils/studio/library'
import { PLAIN } from '@/utils/studio/sets'
import { noTwist } from '@/utils/studio/tricks/kit'

/**
 * «Библиотека идей» на странице студии (2.01.2027): все приёмы, из которых
 * робот собирает баннеры, — сразу с игрушкой владельца. Понравился — взял сам
 * или попросил робота придумать к нему фразы.
 *
 * Карточек сорок, и каждая — настоящий баннер: рисуем только те, что на экране,
 * по одной и когда браузер свободен.
 */

/** Сколько соседних карточек не повторяют цвет стены. */
const APART = 3
/** Идее нужно не больше четырёх игрушек: главная и трое. */
const MOST_CREW = 3
/** Идее всё равно, сколько их, — показываем столько: четверо стоят уже тесно. */
const ENOUGH = 3

const rest = () => new Promise<void>(done => 'requestIdleCallback' in window ? requestIdleCallback(() => done(), { timeout: 700 }) : setTimeout(done, 80))

export function useIdeaLibrary(studio: BannerStudio, room: StudioRoom) {
  const { subject, toy, photo, crew, look, shelf } = studio

  // ---------- кто на картинках ----------

  /** Раздел на экране: пока до него не дошли, соседей не вырезаем. */
  const seen = ref(false)
  /** Игрушки того же раздела или бренда — для идей, где их несколько. Вырезаны быстро: для карточки хватит. */
  const near = shallowRef<CrewToy[]>([])
  /** Чьи это соседи. */
  let whose = ''
  watch([seen, subject, toy], async () => {
    const now = subject.value && toy.value ? `${subject.value.id} ${toy.value.id}` : ''
    if (now !== whose) {
      whose = ''
      near.value = []
    }
    if (!now || whose || !seen.value)
      return
    whose = now
    for (const next of subject.value!.toys.filter(t => t.id !== toy.value!.id).slice(0, MOST_CREW)) {
      const ready = await studio.cutCrew(next, next.photos[0]!, false).catch(() => null)
      // Пока вырезали, выбрали другое
      if (whose !== now)
        return
      if (ready)
        near.value = [...near.value, ready]
    }
  }, { immediate: true })

  /** Компания для картинок: кого владелец уже поставил рядом, потом соседи. */
  const others = computed(() => [...crew.value, ...near.value.filter(n => !crew.value.some(c => c.toy?.id === n.toy?.id))].slice(0, MOST_CREW))

  // ---------- картинки ----------

  /** Фраза из библиотеки — образец, к каждой идее свой; своя и придуманная роботом — одна на все карточки. */
  const own = computed(() => isSample(look.phrase) ? '' : look.phrase.trim())
  const calm = refDebounced(computed(() => ({ phrase: own.value, label: look.label, sticker: look.sticker, stickerText: look.stickerText, faces: look.twist.faces })), 400)

  /** Главная игрушка: на сцене — одна, на ровном цвете — как снята. */
  const alone = computed(() => studio.toyFor(true))
  const asShot = computed(() => studio.toyFor(false))

  /** Баннер на каждую идею; `null` — игрушек не хватает, вместо него образец. */
  const banners = computed(() => {
    const walls: string[] = []
    return new Map(IDEAS.map((idea): [IdeaId, StudioVariant | null] => {
      const mates = others.value.slice(0, Math.min(idea.toys[1], Math.max(idea.toys[0], ENOUGH)) - 1)
      const set = idea.id === PLAIN ? null : idea.id
      const main = set ? alone.value : asShot.value
      if (!main || mates.length + 1 < idea.toys[0])
        return [idea.id, null]
      const all = [main, ...mates.map(c => c.facts)]
      const taken = walls.slice(-APART)
      // Цвет такой, чтобы годился и на слайд: взяли идею — баннер того же цвета
      const wall = set ? stageColors(set, 'slide', all, { bg: null, accent: null }, taken).wall : pickColor(rankTogether(all.map(f => f.rank)), { dark: true, taken })
      walls.push(wall)
      const { phrase, faces, ...words } = calm.value
      return [idea.id, {
        toy: toy.value,
        photo: photo.value!,
        cuts: [{ kind: 'plain', canvas: main.canvas, thumb: '', best: true }],
        kind: 'plain',
        facts: main,
        crew: mates,
        look: { ...emptyLook(), ...words, phrase: phrase || idea.says[0], bg: wall, set, twist: { ...noTwist(), faces } },
      }]
    }))
  })

  let line: Promise<void> = Promise.resolve()
  /** Нарисовать карточку, когда дойдёт очередь. `still` — она ещё нужна; `false` — уже нет или не вышло. */
  function paint(variant: StudioVariant, canvas: HTMLCanvasElement, width: number, still: () => boolean): Promise<boolean> {
    const work = line.then(async () => {
      if (!still())
        return false
      await rest()
      if (!still())
        return false
      await studio.paintCard(variant, canvas, width)
      return true
    }).catch(() => false)
    line = work.then(() => {})
    return work
  }
  onScopeDispose(() => whose = '')

  // ---------- что с идеей сделать ----------

  const isOff = (id: IdeaId) => shelf.value.off.includes(id)
  /** «Не предлагать» и «Вернуть»: робот эту идею больше не видит — или видит снова. */
  const toggle = (id: IdeaId) => studio.onShelf(isOff(id) ? 'show' : 'hide', '', id === PLAIN ? null : id)

  /** Взять идею на баннер: ровно то, что на карточке. */
  async function take(idea: Idea) {
    const ready = banners.value.get(idea.id)
    look.bg = ready?.look.bg ?? null
    room.byHand()
    room.group.value = 'stage'
    await studio.setStage(idea.id === PLAIN ? null : idea.id, ready?.crew)
  }

  /** Сколько игрушек не хватает, чтобы идея вообще сложилась: у раздела и бренда их берём из каталога. */
  function lacks(idea: Idea): number {
    const have = subject.value?.about === 'category' || subject.value?.about === 'brand' ? subject.value.toys.length : 1
    return Math.max(0, idea.toys[0] - Math.max(have, crew.value.length + 1))
  }
  /** Фразы к идее придумывает робот. */
  const write = (idea: Idea) => room.robot.run('', idea.id)

  return { seen, banners, paint, isOff, toggle, take, lacks, write }
}

export type IdeaLibrary = ReturnType<typeof useIdeaLibrary>
const LIBRARY: InjectionKey<IdeaLibrary> = Symbol('idea-library')

export const provideLibrary = (library: IdeaLibrary) => provide(LIBRARY, library)
/** Карточки идей берут её отсюда. */
export const useLibrary = (): IdeaLibrary => inject(LIBRARY)!
