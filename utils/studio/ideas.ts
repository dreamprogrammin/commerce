import type { Idea, IdeaId } from './library'
import type { StudioPlace } from './places'
import type { ToyShow } from './scene'
import type { SetId } from './sets'
import type { StudioAbout } from './subject'
import type { Twist } from './tricks/kit'
import type { PosterSticker } from '~/utils/bannerPoster'
import { POSTER_COLORS, POSTER_STICKERS } from '~/utils/bannerPoster'
import { ideaOf } from './library'
import { phraseProblem, provenBy } from './phrases'
import { STUDIO_PLACES } from './places'
import { DUOS, PLAIN } from './sets'
import { shortName, STUDIO_ABOUT } from './subject'
import { isSketch } from './tricks/chalk'

/**
 * Разговор студии с роботом «Дизайнер»: что студия шлёт на сервер, что робот
 * отвечает и как его ответ проверяет программа. Смысл судит робот, а здесь —
 * номера, числа, длина, повторы и слова, которых нет в карточке.
 */

/** Что студия просит придумать. */
export interface IdeaRequest {
  about: StudioAbout
  id: string | null
  name: string
  href: string
  place: StudioPlace
  /** Какая игрушка в каждой клетке листа с фото, по порядку; пусто — своя картинка. */
  cells: string[]
  /** Лист с пронумерованными фото: JPEG в base64. */
  sheet: string
  /** Просьба владельца своими словами. */
  wish: string
  /** Фраза, которая сейчас на баннере: просьба может быть о ней. */
  now: string
  /** Фразы, которые уже показывали. */
  shown: string[]
  /** Идею выбрал владелец: фразы нужны к ней одной. `null` — робот выбирает сам. */
  only: IdeaId | null
}

/** Одна игрушка баннера: номер фото на листе, с нуля; запасное — если первое не вырежется чисто. */
export interface ToyPick { photo: number, spare: number | null }

/** Как робот предлагает собрать баннер. */
export interface BannerIdea extends ToyPick {
  phrase: string
  /** Владельцу: почему это сработает. */
  why: string
  /** Идея из библиотеки; `null` — ровный цвет и одна игрушка. */
  set: SetId | null
  /** Звук, рисунок мелом и куда смотрит главная. */
  twist: Twist
  /** Остальные игрушки сцены: `photo` выше — главная. */
  crew: ToyPick[]
  /** Второй цвет сцены; `null` — подберёт студия. */
  accent: string | null
  show: ToyShow
  tilt: number
  /** `null` — цвет подберёт студия. */
  bg: string | null
  sticker: PosterSticker
  label: string
}

/** Сколько баннеров собираем: три лучших — на мольберты, остальные в запасе. */
export const MOST_IDEAS = 5

/** `tenge` — сколько стоил этот раз; `null` — цены модели не знаем. */
export interface IdeaReply { ideas: BannerIdea[], tenge: number | null }

/** Что не так с самой постановкой: игрушка слилась с фоном, висит в воздухе, теснота. */
export const STAGE_FAULTS = ['lost', 'air', 'crowd'] as const
export type StageFault = typeof STAGE_FAULTS[number]

/** Что робот видит, посмотрев на готовый баннер. */
export interface BannerLook {
  /** Номер картинки, с нуля. */
  n: number
  /** Какие игрушки вырезаны грязно — дыры, обрезано, остались тень или кусок фона: номера слева направо, с нуля. */
  dirty: number[]
  /** Наклейка закрыла лицо или главное. */
  hides: boolean
  /** `null` — сцена удалась. */
  fault: StageFault | null
  /** Лупа или луч показали не лицо, а оно вот где: точка картинки. */
  face: [x: number, y: number] | null
}
/** `best` — номера картинок, самая удачная первой. */
export interface LookReply { looks: BannerLook[], best: number[], tenge: number | null }

/** Готовый баннер, который робот проверяет: он должен знать, что задумано. */
export interface LookPicture {
  /** JPEG в base64. */
  data: string
  size: [width: number, height: number]
  idea: IdeaId
  phrase: string
  /** Игрушки слева направо. */
  toys: string[]
}

/** Цвета для робота — словами, как их назвал бы человек. */
export const IDEA_COLORS = ['auto', ...POSTER_COLORS.map(c => c.name.toLowerCase())]

/** Второй цвет сцены — словами; какой это цвет, решает пара к стене (`DUOS`). */
export const IDEA_ACCENTS = ['auto', 'жёлтый', 'светлый', 'контрастный'] as const

/** Черновик баннера: идея, фраза и на чём она держится — это проверяет программа. */
export interface IdeaDraft {
  idea: IdeaId
  phrase: string
  voice: string
  proof: string
  /** Звук для «Громкого звука». */
  word: string
  /** Рисунок для «Мелом». */
  sketch: string
}

type Raw = Record<string, unknown>
const text = (v: unknown, most: number) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, most) : ''
function rows(raw: unknown, key: string): Raw[] {
  const list = (raw as Raw | null)?.[key]
  return Array.isArray(list) ? list.filter((r): r is Raw => !!r && typeof r === 'object') : []
}

const isId = (v: unknown): v is string => typeof v === 'string' && /^[\da-f-]{36}$/i.test(v)
/** JPEG в base64: студия шлёт только такие. */
export const isPicture = (v: unknown): v is string => typeof v === 'string' && v.length < 3_000_000 && /^\/9j\/[\w+/]+=*$/.test(v)

/** Просьба студии из тела запроса; `null` — в ней чего-то не хватает. */
export function toIdeaRequest(raw: unknown): IdeaRequest | null {
  const r = (raw ?? {}) as Raw
  const about = STUDIO_ABOUT.find(a => a === r.about)
  const place = STUDIO_PLACES.find(p => p.id === r.place)?.id
  const cells = Array.isArray(r.cells) ? r.cells : []
  const id = isId(r.id) ? r.id : null
  const only = typeof r.only === 'string' ? ideaOf(r.only)?.id : null
  if (only === undefined)
    return null
  if (!about || !place || (about !== 'link' && !id) || !cells.length || cells.length > 24 || !cells.every(c => c === '' || isId(c)) || !isPicture(r.sheet))
    return null
  return {
    about,
    id,
    place,
    cells,
    sheet: r.sheet,
    name: text(r.name, 80),
    href: text(r.href, 200),
    wish: text(r.wish, 300),
    now: text(r.now, 60),
    shown: Array.isArray(r.shown) ? r.shown.map(p => text(p, 60)).filter(Boolean).slice(-40) : [],
    only,
  }
}

/** Готовые баннеры из тела запроса; `null` — с ними что-то не так. */
export function toLookPictures(raw: unknown): LookPicture[] | null {
  const list = rows(raw, 'pictures')
  const pictures = list.flatMap(({ data, size, idea, phrase, toys }): LookPicture[] => {
    const known = typeof idea === 'string' ? ideaOf(idea) : null
    const [w, h] = (Array.isArray(size) ? size : []).map(n => whole(n, 1, 2000))
    const names = Array.isArray(toys) ? toys.map(name => text(name, 80)).filter(Boolean) : []
    return isPicture(data) && known && w && h && names.length && names.length <= 4
      ? [{ data, size: [w, h], idea: known.id, phrase: text(phrase, 60), toys: names }]
      : []
  })
  return pictures.length && pictures.length === list.length && list.length <= MOST_IDEAS ? pictures : null
}

/** Звук: одно-два коротких слова буквами — во всю стену крупнее не влезет. */
const shout = (v: unknown) => text(v, 20).match(/^\p{Script=Cyrillic}{1,7}(?:[ -]\p{Script=Cyrillic}{1,7})?!?/u)?.[0].toUpperCase() ?? ''

/** Черновики, которые прошли программу: идея из тех, что предлагали, фраза годная по длине, по карточке и новая. */
export function readDrafts(raw: unknown, facts: string, used: readonly string[], ideas: readonly Idea[]): IdeaDraft[] {
  const good: IdeaDraft[] = []
  for (const row of rows(raw, 'drafts')) {
    const idea = ideas.find(i => i.id === row.idea)?.id
    const phrase = text(row.phrase, 80).replace(/^[«"]|[»"]$/g, '')
    const proof = text(row.proof, 160)
    if (idea && !phraseProblem(phrase, facts, [...used, ...good.map(d => d.phrase)]) && provenBy(proof, facts))
      good.push({ idea, phrase, proof, voice: text(row.voice, 20), word: idea === 'sound' ? shout(row.word) : '', sketch: idea === 'chalk' && isSketch(row.sketch) ? row.sketch : '' })
  }
  return good
}

function whole(v: unknown, least: number, most: number): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v >= least && v <= most ? Math.round(v) : null
}

/** Подпись — до двадцати знаков, как в поле студии. */
const shortLabel = (label: string) => label.length > 20 ? shortName(label) : label

/** Игрушки баннера по порядку: без чужих номеров и без одной игрушки дважды. */
function readToys(raw: unknown, cells: readonly string[]): ToyPick[] {
  const toys: ToyPick[] = []
  for (const row of rows({ toys: raw }, 'toys')) {
    const photo = whole(row.photo, 1, cells.length)
    if (!photo || toys.some(t => t.photo === photo - 1 || (cells[t.photo] && cells[t.photo] === cells[photo - 1])))
      continue
    const spare = whole(row.spare, 1, cells.length)
    toys.push({ photo: photo - 1, spare: spare && spare !== photo ? spare - 1 : null })
  }
  return toys
}

/** Идее не хватает игрушек — добираем с листа по порядку. */
function enough(toys: readonly ToyPick[], cells: readonly string[], least: number): ToyPick[] {
  const ready = [...toys]
  cells.forEach((cell, photo) => {
    if (ready.length < least && !ready.some(t => cells[t.photo] === cell)) {
      const spare = cells.indexOf(cell, photo + 1)
      ready.push({ photo, spare: spare < 0 ? null : spare })
    }
  })
  return ready
}

/**
 * Баннеры из ответа редактора, лучший первым. Каждый — на своей идее, если её не
 * выбрал владелец (`one`). `cells` — чьи фото на листе; номера в ответе — с единицы, как на нём.
 */
export function readPicks(raw: unknown, drafts: readonly IdeaDraft[], cells: readonly string[], one = false): BannerIdea[] {
  const ideas: BannerIdea[] = []
  for (const row of rows(raw, 'picks')) {
    const draft = drafts[(whole(row.n, 1, drafts.length) ?? 0) - 1]
    if (!draft || ideas.length === MOST_IDEAS)
      continue
    const [least, most] = ideaOf(draft.idea)!.toys
    const set = draft.idea === PLAIN ? null : draft.idea
    const toys = enough(readToys(row.toys, cells), cells, least)
    if (toys.length < least || ideas.some(i => i.phrase === draft.phrase || (!one && i.set === set)))
      continue
    // Лишние игрушки идее не нужны: мест ровно столько, сколько в библиотеке
    const [hero, ...crew] = toys.slice(0, most)
    const wall = POSTER_COLORS.find(c => c.name.toLowerCase() === row.color)?.hex ?? null
    const duo = IDEA_ACCENTS.indexOf(row.accent as typeof IDEA_ACCENTS[number])
    ideas.push({
      phrase: draft.phrase,
      why: text(row.why, 200),
      ...hero!,
      set,
      twist: { word: draft.word, sketch: draft.sketch, faces: row.faces === 'right' ? 'right' : 'left' },
      crew,
      show: row.show === 'whole' || row.show === 'close' ? row.show : 'auto',
      tilt: whole(row.tilt, -15, 15) ?? 0,
      bg: wall,
      accent: set && wall && duo > 0 ? DUOS[wall]?.[duo - 1] ?? null : null,
      sticker: POSTER_STICKERS.find(s => s === row.sticker && s !== 'text') ?? 'none',
      label: shortLabel(text(row.label, 80)),
    })
  }
  return ideas
}

/** Редактор не ответил — берём первые баннеры автора с первыми фото, остальное решит студия. */
export function firstIdeas(drafts: readonly IdeaDraft[], cells: readonly string[], hasDiscount: boolean, one = false): BannerIdea[] {
  return readPicks({ picks: drafts.map((_, i) => ({ n: i + 1, sticker: hasDiscount ? 'discount' : 'none' })) }, drafts, cells, one)
}

export function readLooks(raw: unknown, count: number): Omit<LookReply, 'tenge'> {
  const looks: BannerLook[] = []
  for (const row of rows(raw, 'banners')) {
    const n = whole(row.n, 1, count)
    if (n && !looks.some(l => l.n === n - 1)) {
      const dirty = (Array.isArray(row.dirty) ? row.dirty : []).flatMap(d => whole(d, 1, 4) ?? []).map(d => d - 1)
      const at = (row.face ?? {}) as Raw
      const [x, y] = [whole(at.x, 1, 2000), whole(at.y, 1, 2000)]
      looks.push({ n: n - 1, dirty: [...new Set(dirty)], hides: row.sticker === 'hides', fault: STAGE_FAULTS.find(f => f === row.stage) ?? null, face: x && y ? [x, y] : null })
    }
  }
  const order = (raw as Raw | null)?.best
  const best = (Array.isArray(order) ? order : []).flatMap(n => whole(n, 1, count) ?? []).map(n => n - 1)
  return { looks, best: [...new Set(best)] }
}
