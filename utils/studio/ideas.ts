import type { StudioPlace } from './places'
import type { ToyShow } from './scene'
import type { SetId } from './sets'
import type { StudioAbout } from './subject'
import type { PosterSticker } from '~/utils/bannerPoster'
import { POSTER_COLORS, POSTER_STICKERS } from '~/utils/bannerPoster'
import { phraseProblem, provenBy } from './phrases'
import { STUDIO_PLACES } from './places'
import { DUOS, fitsSet, setOf } from './sets'
import { shortName, STUDIO_ABOUT } from './subject'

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
}

/** Одна игрушка баннера: номер фото на листе, с нуля; запасное — если первое не вырежется чисто. */
export interface ToyPick { photo: number, spare: number | null }

/** Как робот предлагает собрать баннер. */
export interface BannerIdea extends ToyPick {
  phrase: string
  /** Владельцу: почему это сработает. */
  why: string
  /** Сцена; `null` — ровный цвет и одна игрушка. */
  set: SetId | null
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
}
export interface LookReply { looks: BannerLook[], tenge: number | null }

/** Цвета для робота — словами, как их назвал бы человек. */
export const IDEA_COLORS = ['auto', ...POSTER_COLORS.map(c => c.name.toLowerCase())]

/** Второй цвет сцены — словами; какой это цвет, решает пара к стене (`DUOS`). */
export const IDEA_ACCENTS = ['auto', 'жёлтый', 'светлый', 'контрастный'] as const

/** Черновик фразы: на чём она держится, проверяет программа. */
export interface PhraseDraft { phrase: string, voice: string, proof: string }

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
  }
}

/** Черновики, которые прошли программу: годные по длине, по карточке и новые. */
export function readDrafts(raw: unknown, facts: string, used: readonly string[]): PhraseDraft[] {
  const good: PhraseDraft[] = []
  for (const row of rows(raw, 'drafts')) {
    const draft = { phrase: text(row.phrase, 80).replace(/^[«"]|[»"]$/g, ''), voice: text(row.voice, 20), proof: text(row.proof, 160) }
    if (!phraseProblem(draft.phrase, facts, [...used, ...good.map(d => d.phrase)]) && provenBy(draft.proof, facts))
      good.push(draft)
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

/** Сцена, на которую столько игрушек встанет: назвал не ту — берём «Дугу», она держит любую компанию. */
function stageFor(raw: unknown, count: number): SetId | null {
  const set = typeof raw === 'string' ? setOf(raw) : null
  return set ? (fitsSet(set, count) ? set.id as SetId : 'arc') : null
}

/** Три баннера из ответа редактора. `cells` — чьи фото на листе; номера в ответе — с единицы, как на нём. */
export function readPicks(raw: unknown, drafts: readonly PhraseDraft[], cells: readonly string[]): BannerIdea[] {
  const ideas: BannerIdea[] = []
  for (const row of rows(raw, 'picks')) {
    const draft = drafts[(whole(row.n, 1, drafts.length) ?? 0) - 1]
    const listed = readToys(row.toys, cells)
    if (!draft || !listed.length || ideas.length === 3 || ideas.some(i => i.phrase === draft.phrase))
      continue
    // Лишние игрушки сцене не нужны: места ровно столько, сколько в каталоге
    const most = (typeof row.set === 'string' && setOf(row.set)?.toys[1]) || 1
    const [hero, ...crew] = listed.slice(0, most)
    const set = stageFor(row.set, crew.length + 1)
    const wall = POSTER_COLORS.find(c => c.name.toLowerCase() === row.color)?.hex ?? null
    const duo = IDEA_ACCENTS.indexOf(row.accent as typeof IDEA_ACCENTS[number])
    ideas.push({
      phrase: draft.phrase,
      why: text(row.why, 200),
      ...hero!,
      set,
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

/** Редактор не ответил — берём первые три фразы, остальное решит студия. */
export function plainIdeas(drafts: readonly PhraseDraft[], hasDiscount: boolean): BannerIdea[] {
  return drafts.slice(0, 3).map(({ phrase }) => ({
    phrase,
    why: '',
    photo: 0,
    spare: null,
    set: null,
    crew: [],
    accent: null,
    show: 'auto',
    tilt: 0,
    bg: null,
    sticker: hasDiscount ? 'discount' : 'none',
    label: '',
  }))
}

export function readLooks(raw: unknown, count: number): BannerLook[] {
  const looks: BannerLook[] = []
  for (const row of rows(raw, 'banners')) {
    const n = whole(row.n, 1, count)
    if (n && !looks.some(l => l.n === n - 1)) {
      const dirty = (Array.isArray(row.dirty) ? row.dirty : []).flatMap(d => whole(d, 1, 4) ?? []).map(d => d - 1)
      looks.push({ n: n - 1, dirty: [...new Set(dirty)], hides: row.sticker === 'hides', fault: STAGE_FAULTS.find(f => f === row.stage) ?? null })
    }
  }
  return looks
}
