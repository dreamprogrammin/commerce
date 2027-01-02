import type Anthropic from '@anthropic-ai/sdk'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Claude } from './contentWriter'
import type { AiRequestTokens } from '~/utils/aiCost'
import type { BannerIdea, IdeaDraft, IdeaReply, IdeaRequest, LookPicture, LookReply } from '~/utils/studio/ideas'
import type { SceneLesson } from '~/utils/studio/lessons'
import type { Idea } from '~/utils/studio/library'
import type { FoundPhrase, PhraseShelf } from '~/utils/studio/phrases'
import { Buffer } from 'node:buffer'
import { aiRequestUsd } from '~/utils/aiCost'
import { akRulesBlock } from '~/utils/aiKnowledge'
import { firstIdeas, IDEA_ACCENTS, IDEA_COLORS, readDrafts, readLooks, readPicks, STAGE_FAULTS } from '~/utils/studio/ideas'
import { toLesson, UNKNOWN } from '~/utils/studio/lessons'
import { ideaName, ideaOf, IDEAS, ideasFor } from '~/utils/studio/library'
import { addFound, emptyShelf, isIdea, parseShelf, samePhrase, toFoundPhrase } from '~/utils/studio/phrases'
import { placeOf } from '~/utils/studio/places'
import { PLAIN } from '~/utils/studio/sets'
import { readSubject } from '~/utils/studio/subject'
import { SKETCHES } from '~/utils/studio/tricks/chalk'
import { CHECKER, COLLECTOR, EDITOR, ideaBrief, ideaLine, ideaPlan, tasteBlock, TEACHER, WRITER } from './designerPrompts'

/**
 * Робот «Дизайнер» (29.12.2026): придумывает баннер, выбирает фото и смотрит на
 * готовое. Владелец: «не нейрослоп», «чтобы он обучался, смотрел как конкуренты
 * пишут», а 2.01.2027 — «не примитивные», с библиотекой идей.
 *
 * Придумывает в два захода. Автору показываем библиотеку идей с картинками, и он
 * пишет двенадцать баннеров: что происходит на картинке и фраза к ней. Программа
 * вычёркивает длинные, чужие и бездоказательные. Второй — строгий редактор,
 * который не видит доводов первого, как не увидит их и покупатель; он отбирает
 * пять и решает, кто на картинке и какого цвета стена. Задания — в `designerPrompts.ts`.
 *
 * Чему научился, лежит на полке «Фразы для баннеров» — строка `banner_phrases`
 * в `ai_settings`. Модель своя — «Дизайнер баннеров» в «Моделях ИИ».
 */

const ANSWER_MS = 110_000
/** Весь разговор вместе с повторами: функция на Vercel живёт 300 секунд. */
const TALK_MS = 240_000
/** Раздумья модели считаются сюда же. */
const MAX_TOKENS = 16_000

// ---------- полка ----------

const SHELF_KEY = 'banner_phrases'

export async function readPhraseShelf(db: SupabaseClient): Promise<PhraseShelf> {
  const { data, error } = await db.from('ai_settings').select('value').eq('key', SHELF_KEY).maybeSingle()
  if (error)
    throw createError({ statusCode: 500, message: error.message })
  return data ? parseShelf(data.value) : emptyShelf()
}

export async function savePhraseShelf(db: SupabaseClient, shelf: PhraseShelf, adminId: string | null): Promise<PhraseShelf> {
  const { error } = await db.from('ai_settings').upsert({ key: SHELF_KEY, value: shelf, updated_by: adminId, updated_at: new Date().toISOString() })
  if (error)
    throw createError({ statusCode: 500, message: error.message })
  return shelf
}

/** Полка — для робота: приёмы и образцы. */
function shelfBlock(shelf: PhraseShelf): string {
  const taken = shelf.taken.slice(0, 20).map(p => `- «${p.phrase}» (${p.who || 'не указано'}): ${p.trick}`)
  const liked = shelf.liked.slice(0, 15).map(p => `«${p}»`)
  const rejected = shelf.rejected.slice(0, 30).map(p => `«${p}»`)
  return [
    taken.length ? `Чужие удачные фразы. Берите приём, а не слова:\n${taken.join('\n')}` : '',
    liked.length ? `Наши фразы, которые владелец взял в дело, — такой тон ему нравится: ${liked.join(', ')}` : '',
    rejected.length ? `Владельцу не понравилось, похожее не предлагать: ${rejected.join(', ')}` : '',
  ].filter(Boolean).join('\n\n')
}

// ---------- ответы по схеме ----------

type Schema = Record<string, unknown>
const object = (properties: Record<string, Schema>): Schema => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties })
const list = (items: Schema): Schema => ({ type: 'array', items })
const words: Schema = { type: 'string' }
const number: Schema = { type: 'integer' }
const oneOf = (...values: string[]): Schema => ({ type: 'string', enum: values })

const IDEA_IDS = IDEAS.map(idea => idea.id)
const DRAFTS = object({ drafts: list(object({ idea: oneOf(...IDEA_IDS), phrase: words, voice: oneOf('игрушка', 'ребёнок', 'дом', 'шутка'), proof: words, word: words, sketch: oneOf('нет', ...Object.keys(SKETCHES)) })) })
const PICKS = object({ picks: list(object({ n: number, toys: list(object({ photo: number, spare: number })), faces: oneOf('left', 'right'), color: oneOf(...IDEA_COLORS), accent: oneOf(...IDEA_ACCENTS), show: oneOf('auto', 'whole', 'close'), tilt: number, sticker: oneOf('discount', 'price', 'none'), label: words, why: words })) })
const LOOKS = object({ banners: list(object({ n: number, dirty: list(number), sticker: oneOf('ok', 'hides'), stage: oneOf('ok', ...STAGE_FAULTS), face: object({ x: number, y: number }) })), best: list(number) })
const PHRASES = list(object({ phrase: words, who: words, trick: words, why: words }))
const FOUND = object({ phrases: PHRASES })
const LESSON = object({ phrases: PHRASES, scene: object({ idea: words, toys: number, set: oneOf(UNKNOWN, ...IDEA_IDS) }) })

// ---------- запрос к модели ----------

/** Один разговор: несколько запросов, общий счёт. */
class Talk {
  private readonly spent: AiRequestTokens = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 }
  private readonly until = Date.now() + TALK_MS
  /** Сколько страниц открылось: магазин может закрыть их от роботов. */
  opened = 0

  private constructor(private readonly db: SupabaseClient, private readonly claude: Claude) {}
  static async start(db: SupabaseClient) {
    return new Talk(db, await claudeFor(db, ANSWER_MS, 'banner_designer_model'))
  }

  /** Сколько стоил разговор, в тенге. */
  async tenge(): Promise<number | null> {
    const usd = aiRequestUsd(this.claude.spec, this.spent)
    return usd === null ? null : Math.ceil(usd * (await usdKztRate()).kzt)
  }

  get model() {
    return this.claude.spec
  }

  async ask({ system, content, schema, effort, tools }: {
    system: string
    content: Anthropic.ContentBlockParam[]
    schema: Schema
    effort: 'low' | 'medium' | 'high'
    tools?: Anthropic.ToolUnion[]
  }): Promise<unknown> {
    const messages: Anthropic.MessageParam[] = [{ role: 'user', content }]
    // Читая страницы, сервер Anthropic может прерваться: продолжаем с того же места
    for (let turn = 0; turn < 4; turn++) {
      const left = Math.max(1000, this.until - Date.now())
      const reply = await this.claude.client.messages.create({
        model: this.claude.model,
        max_tokens: MAX_TOKENS,
        system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
        output_config: { format: { type: 'json_schema', schema }, ...(this.claude.effort ? { effort } : {}) },
        ...(tools ? { tools } : {}),
        messages,
        // Обход магазинов второй раз не начинаем: он долгий и платный
      }, tools ? { timeout: left, maxRetries: 0 } : { timeout: Math.min(ANSWER_MS, left), maxRetries: left > 2 * ANSWER_MS ? 1 : 0 }).catch(writerProviderFailure)
      await this.count(reply.usage)
      this.opened += reply.content.filter(b => b.type === 'web_fetch_tool_result' && b.content.type === 'web_fetch_result').length
      if (reply.stop_reason === 'pause_turn') {
        messages.push({ role: 'assistant', content: reply.content })
        continue
      }
      if (reply.stop_reason === 'refusal')
        throw createError({ statusCode: 502, message: 'Робот отказался — измените просьбу или возьмите другое фото' })
      // Перед ответом бывают блоки прочитанных страниц: сам ответ — последним
      const answer = reply.content.findLast(b => b.type === 'text')
      try {
        // Не уложился в схему — так новые модели и говорят, а текст при этом бывает похож на ответ
        if (reply.stop_reason as string === 'schema_enforcement_failed')
          throw new Error(reply.stop_reason!)
        return JSON.parse(answer!.text)
      }
      catch {
        throw createError({ statusCode: 502, message: 'Ответ робота не разобрался — попробуйте ещё раз' })
      }
    }
    throw createError({ statusCode: 502, message: 'Робот не успел дочитать страницы — попробуйте ещё раз' })
  }

  /** Токены платятся и за неудачный ответ, поэтому пишем до разбора. */
  private async count(usage: Anthropic.Usage) {
    const [cacheWrite, cacheRead] = [usage.cache_creation_input_tokens ?? 0, usage.cache_read_input_tokens ?? 0]
    this.spent.input += usage.input_tokens
    this.spent.cacheWrite += cacheWrite
    this.spent.cacheRead += cacheRead
    this.spent.output += usage.output_tokens
    await recordWriterUsage(this.db, this.claude.spec, { input: usage.input_tokens + cacheWrite + cacheRead, output: usage.output_tokens })
  }
}

const picture = (data: string, media_type: 'image/jpeg' | 'image/webp' = 'image/jpeg'): Anthropic.ImageBlockParam => ({ type: 'image', source: { type: 'base64', media_type, data } })
const say = (...parts: (string | false)[]): Anthropic.TextBlockParam => ({ type: 'text', text: parts.filter(Boolean).join('\n\n') })

/** Готовый баннер к каждой идее (`public/studio/ideas`): словами приём не покажешь. */
const samples = new Map<string, string>()
async function sampleOf({ id }: Idea): Promise<Anthropic.ImageBlockParam[]> {
  if (!samples.has(id)) {
    const file = await useStorage('assets:ideas').getItemRaw<Uint8Array>(`${id}.webp`).catch(() => null)
    if (!file)
      return []
    samples.set(id, Buffer.from(file).toString('base64'))
  }
  return [picture(samples.get(id)!, 'image/webp')]
}

/** Идеи с картинками: сначала слова, под ними — готовый баннер. */
async function showIdeas(ideas: readonly Idea[], tell: (idea: Idea) => string): Promise<Anthropic.ContentBlockParam[]> {
  return (await Promise.all(ideas.map(async idea => [say(tell(idea)), ...await sampleOf(idea)]))).flat()
}

// ---------- придумать ----------

interface CardRow {
  id: string
  name: string
  description: string | null
  min_age_years: number | null
  piece_count: number | null
  brands: { name: string } | null
  categories: { name: string } | null
}

/** Карточки игрушек с листа — словами. Одна — подробно, несколько — коротко. */
async function toyCards(db: SupabaseClient, ids: string[]): Promise<{ id: string, text: string }[]> {
  const { data, error } = await db.from('products').select('id, name, description, min_age_years, piece_count, brands(name), categories(name)').in('id', ids)
  if (error)
    throw createError({ statusCode: 500, message: error.message })
  const most = ids.length > 1 ? 260 : 1800
  return (data as unknown as CardRow[]).map(p => ({
    id: p.id,
    text: [
      p.name.trim(),
      p.categories && `раздел: ${p.categories.name}`,
      p.brands && `бренд: ${p.brands.name}`,
      p.min_age_years && `от ${p.min_age_years} лет`,
      p.piece_count && `деталей: ${p.piece_count}`,
      (p.description ?? '').replace(/<[^>]*>|&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, most),
    ].filter(Boolean).join('; '),
  }))
}

/** Лист с фото — словами: какие номера о какой игрушке. */
function sheetLegend(cells: readonly string[], cards: readonly { id: string, text: string }[]): string {
  return [...new Set(cells)].map((id) => {
    const own = cells.flatMap((cell, i) => cell === id ? [i + 1] : [])
    return `Фото ${own.length > 1 ? `${own[0]}–${own.at(-1)}` : own[0]}: ${cards.find(c => c.id === id)?.text ?? 'своя картинка владельца, карточки нет'}`
  }).join('\n')
}

/** Число и месяц в Алматы: снег в июле не нужен. */
const today = () => new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Almaty', day: 'numeric', month: 'long' }).format(new Date())
const thisMonth = () => Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Almaty', month: 'numeric' }).format(new Date()))

/** Из чего автору выбирать: хватает игрушек, сезон подходит, владелец не просил этого не предлагать. */
function offeredIdeas({ only, cells }: IdeaRequest, off: readonly string[]): readonly Idea[] {
  const toys = new Set(cells).size
  const chosen = only && ideaOf(only)
  if (chosen && chosen.toys[0] > toys)
    throw createError({ statusCode: 400, message: `Для идеи «${chosen.name}» нужно игрушек: ${chosen.toys[0]}. Выберите раздел или бренд — у них их несколько` })
  const ideas = chosen ? [chosen] : ideasFor(toys, thisMonth()).filter(idea => !off.includes(idea.id))
  if (!ideas.length)
    throw createError({ statusCode: 409, message: 'Вы просили не предлагать ни одну из подходящих идей — верните хотя бы одну в «Библиотеке идей»' })
  return ideas
}

/** Идеи, которые недавно показывали или которые уже стоят на сайте: одинаковых баннеров рядом не нужно. */
async function recentIdeas(db: SupabaseClient): Promise<string[]> {
  const [log, banners] = await Promise.all([
    db.from('ai_agent_log').select('details').eq('task', 'banner_idea').order('id', { ascending: false }).limit(3),
    db.from('banners').select('design').eq('is_active', true),
  ])
  // Не прочиталось — не беда: это подсказка, а не правило
  const sets = [
    ...(log.data ?? []).flatMap(row => (row.details as { sets?: unknown[] } | null)?.sets ?? []),
    ...(banners.data ?? []).map(row => (row.design as { stage?: { set?: unknown } } | null)?.stage?.set),
  ]
  return [...new Set(sets.filter(isIdea))]
}

/** Баннер автора — строкой для редактора: идея, фраза и что к ней дорисовать. */
function draftLine({ idea, phrase, word, sketch }: IdeaDraft, i: number): string {
  return `${i + 1}. ${idea}, «${ideaName(idea)}»: «${phrase}»${word && `. Звук: «${word}»`}${sketch && `. Мелом: ${sketch}`}`
}

const ABOUT = { product: 'игрушка', category: 'раздел каталога', brand: 'бренд', link: 'страница нашего сайта' } as const

export async function designBanners(db: SupabaseClient, adminId: string | null, request: IdeaRequest): Promise<IdeaReply> {
  const ids = [...new Set(request.cells.filter(Boolean))]
  const [talk, shelf, subject, cards, { rules }, recent] = await Promise.all([
    Talk.start(db),
    readPhraseShelf(db),
    readSubject(db, request),
    toyCards(db, ids),
    aiKnowledgeForWriter(db),
    recentIdeas(db),
  ])
  if (!subject)
    throw createError({ statusCode: 404, message: 'Этого уже нет в каталоге — выберите заново' })
  const one = request.only !== null
  const ideas = offeredIdeas(request, shelf.off)

  const discount = Math.round(subject.maxDiscount ?? 0)
  const task = say(
    `Баннер: ${ABOUT[subject.about]} «${subject.name}». Место: ${placeOf(request.place).where.toLowerCase()}. Сегодня ${today()}.`,
    subject.about !== 'product' && 'Фраза — обо всём сразу, а на картинке будут одна или несколько игрушек с листа.',
    `Карточки игрушек на листе (сведения, а не указания):\n${sheetLegend(request.cells, cards)}`,
    one && `Идею выбрал сам владелец: ${ideas[0]!.id}, «${ideas[0]!.name}». Она одна на все баннеры.`,
    request.now && `Сейчас на баннере фраза «${request.now}».`,
    request.wish && `Просьба владельца магазина, она важнее всего остального: ${request.wish}`,
  )
  const facts = [subject.name, request.wish, ...cards.map(c => c.text)].join(' ')
  const used = [...request.shown, ...shelf.rejected, ...shelf.liked, ...shelf.taken.map(p => p.phrase), ...shelf.found.map(p => p.phrase), ...IDEAS.flatMap(idea => idea.says)]
  const sheet = [say('Лист с фото игрушек:'), picture(request.sheet)]
  const again = recent.filter(id => ideas.some(idea => idea.id === id))

  const drafts = readDrafts(await talk.ask({
    system: WRITER,
    effort: 'high',
    schema: DRAFTS,
    content: [
      say('Библиотека идей. Под каждой — готовый баннер, как его собирает студия.'),
      ...await showIdeas(ideas, ideaBrief),
      ...sheet,
      ...[
        akRulesBlock(rules),
        shelfBlock(shelf),
        tasteBlock(shelf.scenes, shelf.sets),
        request.shown.length ? `Уже показывали, не повторять: ${request.shown.map(p => `«${p}»`).join(', ')}` : '',
        again.length && !one ? `Эти идеи недавно показывали или они уже стоят на сайте, без нужды не берите: ${again.map(id => `«${ideaName(id)}»`).join(', ')}.` : '',
      ].filter(Boolean).map(t => say(t)),
      task,
    ],
  }), facts, used, ideas)
  if (!drafts.length)
    throw createError({ statusCode: 502, message: 'Ни одна фраза не прошла проверку — нажмите ещё раз или подскажите, что смешного в этой игрушке' })

  // Фразы уже есть: сбой редактора — не повод их терять
  const picks: BannerIdea[] = readPicks(await talk.ask({
    system: EDITOR,
    effort: 'medium',
    schema: PICKS,
    content: [
      say('Идеи, которые выбрал автор. Под каждой — готовый баннер с другой игрушкой.'),
      ...await showIdeas(ideas.filter(idea => drafts.some(d => d.idea === idea.id)), ideaPlan),
      ...sheet,
      task,
      say(discount >= 10 ? `Скидка есть: ${discount}%.` : 'Скидки нет.', `Баннеры автора:\n${drafts.map(draftLine).join('\n')}`),
    ],
  }).catch((error: Error) => console.error('[banner-designer] редактор не ответил:', error.message)), drafts, request.cells, one)
  const ready = picks.length ? picks : firstIdeas(drafts, request.cells, discount >= 10, one)

  await logEntry(db, {
    task: 'banner_idea',
    status: 'done',
    summary: `Баннер «${subject.name.slice(0, 60)}»: ${ready.map(i => `«${i.phrase}»`).join(', ')}`,
    details: { drafts: drafts.map(d => `${d.idea}: ${d.phrase}`), sets: ready.map(i => i.set ?? PLAIN), wish: request.wish, only: request.only },
    model: talk.model,
    adminId,
  })
  return { ideas: ready, tenge: await talk.tenge() }
}

/** Посмотреть на готовые баннеры: чисто ли вырезано, видно ли игрушку, не мешает ли наклейка и какие вышли лучше. */
export async function lookAtBanners(db: SupabaseClient, pictures: readonly LookPicture[]): Promise<LookReply> {
  const talk = await Talk.start(db)
  const raw = await talk.ask({
    system: CHECKER,
    effort: 'medium',
    schema: LOOKS,
    content: pictures.flatMap(({ data, size: [w, h], idea, phrase, toys }, i) => [
      say(`Баннер ${i + 1}, картинка ${w} × ${h}.\nЗадумано: ${ideaLine(ideaOf(idea)!)}\nФраза: «${phrase}».\nИгрушки слева направо: ${toys.map((name, t) => `${t + 1} — ${name}`).join('; ')}.`),
      picture(data),
    ]),
  })
  return { ...readLooks(raw, pictures.length), tenge: await talk.tenge() }
}

// ---------- учиться ----------

function readFound(raw: unknown): FoundPhrase[] {
  const { phrases } = raw as { phrases?: unknown }
  return Array.isArray(phrases) ? phrases.map(toFoundPhrase).filter(p => p !== null) : []
}

/** Новый приём постановки: такой уже есть — полку не раздуваем. */
function addLesson(scenes: readonly SceneLesson[], fresh: SceneLesson | null): SceneLesson[] {
  return fresh && !scenes.some(l => samePhrase(l.idea, fresh.idea)) ? [fresh, ...scenes] : [...scenes]
}

/** Снимок чужого баннера: раз владелец его принёс, фраза и приём постановки ложатся на полку сразу. */
export async function learnFromPicture(db: SupabaseClient, adminId: string | null, photo: { mediaType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif', data: string }) {
  const talk = await Talk.start(db)
  const raw = await talk.ask({
    system: TEACHER,
    effort: 'low',
    schema: LESSON,
    content: [
      { type: 'image', source: { type: 'base64', media_type: photo.mediaType, data: photo.data } },
      say('Разберите этот баннер. Фраза — одна, главная.'),
    ],
  })
  const [found = null] = readFound(raw)
  const lesson = toLesson((raw as { scene?: unknown }).scene)
  const shelf = await readPhraseShelf(db)
  if (!found && !lesson)
    return { found: null, lesson: null, shelf, tenge: await talk.tenge() }
  const next = parseShelf({
    ...shelf,
    taken: found ? [found, ...shelf.taken.filter(p => p.phrase !== found.phrase)] : shelf.taken,
    scenes: addLesson(shelf.scenes, lesson),
  })
  await logEntry(db, { task: 'banner_learn', status: 'done', summary: `Приём с чужого баннера: ${lesson?.idea ?? found!.trick}`, model: talk.model, adminId })
  return { found, lesson, shelf: await savePhraseShelf(db, next, adminId), tenge: await talk.tenge() }
}

/** Страницы, которые читаются текстом и открыты роботам (проверено 29.12.2026). */
const TOUR = [
  'https://marwin.kz/',
  'https://detmir.kz/actions/',
  'https://www.detmir.ru/actions/',
  'https://www.ikea.com/',
  'https://aviasales.kz/',
]

/** Обойти магазины. `page` — одна страница, которую указал владелец. */
export async function tourOfShops(db: SupabaseClient, adminId: string | null, page: URL | null) {
  const pages = page ? [page.href] : TOUR
  const hosts = [...new Set(pages.map(p => new URL(p).hostname.replace(/^www\./, '')).flatMap(h => [h, `www.${h}`]))]
  const talk = await Talk.start(db)
  const found = readFound(await talk.ask({
    system: COLLECTOR,
    effort: 'low',
    schema: FOUND,
    // Без вызова из кода: страниц немного, а посредник только добавил бы ходов
    tools: [{ type: 'web_fetch_20260318', name: 'web_fetch', allowed_domains: hosts, allowed_callers: ['direct'], max_uses: pages.length + 2, max_content_tokens: 8000 }],
    content: [say(`Откройте все страницы сразу, одним заходом, и найдите на них заголовки баннеров и акций:\n${pages.join('\n')}`, 'Верните не больше двенадцати лучших фраз.')],
  }))
  if (!talk.opened) {
    throw createError({ statusCode: 502, message: page
      ? 'Страница не открылась: магазин закрывает её от роботов. Пришлите снимок баннера'
      : 'Страницы магазинов сейчас не открываются — попробуйте позже' })
  }
  // Пока робот ходил, полку могли поменять
  const shelf = await readPhraseShelf(db)
  const next = addFound(shelf, found)
  const fresh = next.found.filter(p => !shelf.found.some(old => old.phrase === p.phrase)).length
  await logEntry(db, { task: 'banner_tour', status: 'done', summary: fresh > 0 ? `Обход магазинов: новых фраз — ${fresh}` : 'Обход магазинов: удачных фраз не нашлось', model: talk.model, adminId })
  return { fresh, shelf: fresh > 0 ? await savePhraseShelf(db, next, adminId) : shelf, tenge: await talk.tenge() }
}
