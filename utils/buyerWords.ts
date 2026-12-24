import type { AkSiteTopic } from './aiKnowledge'
import type { SerpCheck } from './serpCheck'
import { kindStems, wordStems } from './offerKind'

/*
 * «Как ищут покупатели» (14.12.2026). Владелец про карточку робота-собаки: в
 * списке «Написано под запросы» стоял «робот трансформер», а «собаки на пульте
 * управления» (так у Детского мира) не было. «Писатель… должен идеально под
 * запросы потребителей ложиться, писать текст а не выдуманный и не
 * узконаправленный». И: «база знаний нужна, чтобы агенты пополняли свои
 * знания и всё туда накапливалось и хранилось».
 *
 * Здесь — без базы: что из слов подходит товару, что вошло в текст, что
 * взять из выдачи Google в базу знаний (ai_buyer_words) и как отдать её модели.
 */

export type BuyerWordSource = 'volume' | 'serp_title' | 'serp_related' | 'serp_question' | 'search_console' | 'synonym'

/** Слово покупателя в базе знаний: вид товара, фраза, откуда, сколько ищут */
export interface BuyerWord {
  kind: string
  phrase: string
  source: BuyerWordSource
  /** Поисков в месяц (volume) или показов за 3 месяца (search_console); прочее — null */
  volume: number | null
  /** Сайт магазина — у заголовков выдачи */
  domain: string | null
  lastSeen: string
}

/** Фраза так, как её хранит база: строчными, ё → е не трогаем, одиночные пробелы */
export function buyerPhrase(raw: unknown): string {
  return typeof raw === 'string' ? raw.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 200) : ''
}

/*
 * Слова, которые не делают фразу «про другой товар»: про покупку, возраст,
 * пол, город. «Робот игрушка» у робота-собаки — подходит; «робот трансформер» —
 * нет: трансформера нет ни в виде, ни в данных товара.
 */
const GENERIC_STEMS = new Set(['купит', 'цена', 'цен', 'недор', 'дешев', 'магаз', 'интер', 'заказ', 'доста', 'алмат', 'астан', 'казах', 'кз', 'kz', 'мальч', 'девоч', 'подар', 'год', 'лет', 'месяц', 'новин', 'лучши', 'хорош', 'отзыв', 'фото', 'игров'])

/*
 * Равнозначные слова (14.12.2026): «кибер собака» — так покупатели зовут любую
 * робособаку, и роботу-собаке фраза подходит, хотя слова «кибер» в его данных
 * нет. Роботу на жестах — нет: собаки нет. Список держать коротким — только то,
 * что видели в запросах боя.
 */
const SAME_STEM: Record<string, string> = { кибер: 'робот', дог: 'собак', dog: 'собак', щенок: 'собак', щенк: 'собак' }

function fitStems(text: string): string[] {
  return kindStems(text).map(s => SAME_STEM[s] ?? s)
}

/** Основы слов товара: вид, название, бренд, подпись — то, о чём текст может говорить */
export function productStems(...texts: (string | null | undefined)[]): Set<string> {
  return new Set(texts.flatMap(t => t ? fitStems(t) : []))
}

/**
 * Фраза подходит товару, если каждое её слово — из вида или данных товара либо
 * общее (купить, для мальчика…). Слово про другую вещь — не подходит.
 */
export function phraseFitsProduct(phrase: string, allowed: ReadonlySet<string>): boolean {
  const stems = fitStems(phrase)
  return stems.length > 0 && stems.every(s => allowed.has(s) || GENERIC_STEMS.has(s))
}

/**
 * Фраза темы подходит товару: каждое слово — из товара, из названия или
 * признаков самой темы, либо общее. «Машинки» у игрушечного автобуса в теме
 * «Машинки» — да (не уже, чем ищут); «робот трансформер» у робота-собаки в
 * теме «Роботы» — нет: трансформера нет ни в товаре, ни в имени темы. Проверено
 * на 407 товарах боя 14.12.2026 (из 589 фраз отсеяно 20): отсеиваются «игрушечный экскаватор» у крана,
 * «питомец сюрприз» у адвент-календаря, «коврик пазл» у развивающего коврика.
 */
export function topicPhraseFits(phrase: string, allowed: ReadonlySet<string>, topic: { name: string, kind?: string, match_terms?: readonly string[] | null }): boolean {
  // Персонаж — все его запросы про него: «спайдермен игрушка», «май литл пони игрушки» пишутся иначе, чем в товаре
  if (topic.kind === 'franchise')
    return true
  const own = productStems(topic.name, ...(topic.match_terms ?? []))
  const stems = fitStems(phrase)
  return stems.length > 0 && stems.every(s => allowed.has(s) || own.has(s) || GENERIC_STEMS.has(s))
}

/**
 * Запросы Search Console — тем же фильтром, что запросы темы (14.12.2026): роботу,
 * который управляется жестами, уходили «кибер собака», «гидроэлектрический
 * робот» и «сколько стоит». Блок вида товара — по словам товара; блок темы — ещё
 * и по имени темы (персонаж — все). Товар без данных (allowed пуст) — как есть.
 */
export function siteFitsProduct(site: AkSiteTopic[], allowed: ReadonlySet<string>, topics: readonly { name: string, kind?: string, match_terms?: readonly string[] | null }[]): AkSiteTopic[] {
  if (!allowed.size)
    return site
  const byName = new Map(topics.map(t => [t.name, t]))
  return site
    .map(t => ({ ...t, phrases: t.phrases.filter(p => t.kind ? phraseFitsProduct(p.phrase, allowed) : topicPhraseFits(p.phrase, allowed, byName.get(t.name) ?? { name: t.name })) }))
    .filter(t => t.phrases.length > 0)
}

/** Слова покупки — в запросе есть, в тексте их не ждут */
const IN_TEXT_SKIP = /^(?:купит|цен|недор|дешев|заказ|доста|отзыв)$/

/**
 * Какие запросы вошли в текст: все слова запроса есть в названии, описании
 * или SEO-описании (в любой форме — по основам). Сверяет сервер, а не модель.
 */
export function phrasesInText<T extends { phrase: string }>(phrases: readonly T[], text: string): { used: T[], unused: T[] } {
  const plain = text.replace(/<[^>]*>/g, ' ')
  const have = new Set(wordStems(plain))
  const used: T[] = []
  const unused: T[] = []
  for (const p of phrases) {
    // «Игрушка» здесь не общее слово (14.12.2026): «робот игрушка» засчитывалась тексту «Робот собака на
    // пульте» — сверялся один «робот». Не считаются только слова покупки: «купить», «цена» в текст не пишут
    const stems = wordStems(p.phrase, IN_TEXT_SKIP)
    ;(stems.length && stems.every(s => have.has(s)) ? used : unused).push(p)
  }
  return { used, unused }
}

const TITLE_MAX = 120

/**
 * Что выдача Google добавляет в базу знаний: заголовки магазинов (как называют
 * вещь продавцы), подсказки «с этим ищут» и вопросы. Статьи и видео — не
 * заголовки товара, их нет. Наш сайт — тоже нет.
 */
export function wordsFromSerp(check: Pick<SerpCheck, 'phrase' | 'results' | 'related' | 'questions'>): Omit<BuyerWord, 'lastSeen'>[] {
  const kind = buyerPhrase(check.phrase)
  const out: Omit<BuyerWord, 'lastSeen'>[] = []
  const seen = new Set<string>()
  const put = (phrase: string, source: BuyerWordSource, domain: string | null = null) => {
    const p = buyerPhrase(phrase).slice(0, TITLE_MAX)
    const key = `${source}|${p}`
    if (p.length < 2 || seen.has(key))
      return
    seen.add(key)
    out.push({ kind, phrase: p, source, volume: null, domain })
  }
  for (const r of check.results) {
    if (r.shop && r.domain !== 'uhti.kz')
      put(r.title, 'serp_title', r.domain)
  }
  for (const r of check.related)
    put(r, 'serp_related')
  for (const q of check.questions)
    put(q, 'serp_question')
  return out
}

function dateRu(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${d.getUTCFullYear()}`
}

const WORDS_PER_GROUP = 12

/**
 * Блок СЛОВА ПОКУПАТЕЛЕЙ для модели: что база знаний накопила по виду товара
 * и чего нет в других блоках (skip — уже отданные фразы). Синонимы без чисел
 * не отдаются: это догадка Оценщика, а не слова покупателя. Пусто — ''.
 */
export function buyerWordsBlock(kind: string | null, words: readonly BuyerWord[], skip: ReadonlySet<string>, allowed: ReadonlySet<string>): string {
  if (!kind || !words.length)
    return ''
  const fresh = (source: BuyerWordSource) => words
    .filter(w => w.source === source && !skip.has(w.phrase))
    .sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0) || b.lastSeen.localeCompare(a.lastSeen))
    .slice(0, WORDS_PER_GROUP)
  const searched = fresh('volume').filter(w => (w.volume ?? 0) > 0 && phraseFitsProduct(w.phrase, allowed))
  const sc = fresh('search_console').filter(w => phraseFitsProduct(w.phrase, allowed))
  const titles = fresh('serp_title')
  const related = fresh('serp_related')
  const questions = fresh('serp_question')
  if (!searched.length && !sc.length && !titles.length && !related.length && !questions.length)
    return ''
  const lines = [`СЛОВА ПОКУПАТЕЛЕЙ из базы знаний магазина по виду «${kind}» (накоплено раньше; дата — когда видели):`]
  if (searched.length)
    lines.push('Ищут в Google (запросов в месяц):', ...searched.map(w => `- ${w.phrase} — ${w.volume}`))
  if (sc.length)
    lines.push('Google показывал наш сайт (показов за 3 месяца):', ...sc.map(w => `- ${w.phrase} — ${w.volume ?? 0}`))
  if (titles.length)
    lines.push('Так называют такой товар магазины в выдаче Google:', ...titles.map(w => `- «${w.phrase}» (${w.domain ?? 'магазин'}, ${dateRu(w.lastSeen)})`))
  if (related.length)
    lines.push(`Google подсказывал (с этим ещё ищут): ${related.map(w => w.phrase).join('; ')}`)
  if (questions.length)
    lines.push(`Спрашивали в Google: ${questions.map(w => w.phrase).join(' | ')}`)
  return lines.join('\n')
}

/** Строка карточки Описателя: смотрел ли он выдачу Google по виду товара */
export function eyesLine(status: string | undefined, knowledge: boolean | undefined): string {
  const base = knowledge ? ' Написано по базе знаний «Как ищут покупатели».' : ''
  switch (status) {
    case 'checked': return 'Выдачу Google по виду товара Описатель посмотрел сейчас.'
    case 'fresh': return 'Выдача Google по виду товара — из проверки за последние 30 дней.'
    case 'no_money': return `Выдачу Google не смотрел: на счёте DataForSEO нет денег. Пополните — посмотрит сам со следующего дня.${base}`
    case 'limit': return `Выдачу Google не смотрел: на сегодня лимит проверок выбран.${base}`
    case 'failed': return `Выдачу Google посмотреть не удалось — DataForSEO не ответил вовремя.${base}`
    case 'off': return `Выдачу Google не смотрел: DataForSEO не подключён.${base}`
    default: return knowledge ? base.trim() : ''
  }
}

/**
 * Предупреждение о главном запросе: не вошёл в текст — или вошёл, но не в
 * название до « — », а это заголовок Google (utils/seoTitle.ts). 14.12.2026 у
 * робота sondr «робот игрушка» (590 в мес.) стояла в тексте, а в названии —
 * «Робот на пульте». Всё хорошо — null.
 */
export function mainQueryWarning(main: { phrase: string, volume: number }, inText: boolean, name: string): string | null {
  if (!inText)
    return `Главный запрос «${main.phrase}» (${main.volume} в мес.) в текст не вошёл — проверьте название и первое предложение`
  if (!phrasesInText([main], name.split(' — ')[0] ?? '').used.length)
    return `Главный запрос «${main.phrase}» (${main.volume} в мес.) не в названии до « — » — в заголовке Google его не будет`
  return null
}
