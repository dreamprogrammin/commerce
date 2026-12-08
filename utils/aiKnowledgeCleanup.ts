/**
 * «Прокачать ИИ», агент, шаг 1 (4 декабря 2026): чистка запросов без
 * владельца. План согласован владельцем 4.12: правила без ИИ — латиница-
 * мусор, чужие магазины, слишком короткие; остальное — пакетом дешёвой модели
 * «опечатка / не про нас / нормальный». Отсеянное — сразу в «Не
 * использовать» с пометкой и причиной; вернуть — одной кнопкой.
 *
 * Правила узкие нарочно. На снимке боя 3.12 из 182 запросов латиницей почти
 * все — бренды: lego, sluban, cada, mattel, zuru, defa lucy; их правило не
 * трогает. Мусор там — вопросы Google Lens на чужих языках («que marca es»),
 * чужие магазины («найди на озоне», «каспи»), не та раскладка («njkjrfh» —
 * «толкар»), обрывки («да»). Спорное решает модель.
 *
 * 6.12.2026, после первого боевого прогона: из 137 спрятанных 35 были про
 * свои товары — коды моделей «5566y», «hzjj» (правило «набор букв»), «2135»,
 * «кейкап антистресс», «мой первый ноутбук», «косметика для девочек 10 лет»
 * («косметика, не игрушки»). Модель не видела ни ассортимента, ни страницы,
 * куда привёл запрос. Теперь запрос, у которого слово или код есть в
 * названии его страницы (товар, раздел, бренд), не прячет ни правило «набор
 * букв», ни модель — akPageWords; модели страница видна рядом с запросом.
 */

/** Бюджет агента в месяц — решение владельца 4.12.2026 */
export const AGENT_BUDGET_USD = 10
/** Запросов в одном обращении к модели */
export const CLEANUP_PER_CALL = 250
/** Запросов за один проход страницы — дальше страница зовёт ещё раз */
export const CLEANUP_PER_PASS = 750

export type AkCleanupVerdict = 'typo' | 'offtopic'

/** Чужие магазины и маркетплейсы — слово целиком (озон, озоне, на каспи) */
const SHOPS = /(?:^|[^\p{L}])(?:kaspi|каспи\p{L}*|ozon|озон\p{L}{0,2}|wildberries|wb\.kz|вайлдберриз|валдберис|вайлдбериз|aliexpress|алиэкспресс|али экспресс|olx|олх|temu|lamoda|ламода|technodom|технодом|sulpak|сулпак|meleon|мелеон|satu\.kz|flip\.kz|детский мир)(?:$|[^\p{L}])/iu
/** Слово латиницей без единой гласной: «njkjrfh» (это «толкар» не в той раскладке); «hzjj» — код модели, его спасает akPageWords */
const NO_VOWELS = /^[b-df-hj-np-tv-xz]{3,}$/i
/** Письменность не кириллица и не латиница: арабская, иврит, китайская… */
const FOREIGN_SCRIPT = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Devanagari}\p{Script=Georgian}\p{Script=Armenian}\p{Script=Greek}]/u

/** Причина правила «набор букв» — единственного, которое уступает akPageWords */
export const AK_LETTERS_REASON = 'набор букв'

/**
 * Запрос, который агент прячет без модели, и почему; null — решает модель.
 * Бренды латиницей, номера наборов («lego 76287»), «лол» и «e88» — не трогает.
 */
export function akJunkReason(phrase: string): string | null {
  const p = phrase.trim().toLowerCase()
  if (p.replace(/[^\p{L}\p{N}]/gu, '').length <= 2)
    return 'слишком короткий'
  if (SHOPS.test(p))
    return 'чужой магазин'
  if (FOREIGN_SCRIPT.test(p))
    return 'не на русском и не на казахском'
  const words = p.split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  if (words.length && words.every(w => NO_VOWELS.test(w)))
    return AK_LETTERS_REASON
  return null
}

/** Слова запроса и названия: нижний регистр, ё → е, буквы и цифры («HZJJ-9» → hzjj, 9) */
export function akTokens(text: string): string[] {
  return text.toLowerCase().replace(/ё/g, 'е').split(/[^\p{L}\p{N}]+/u).filter(Boolean)
}

/** Общие слова — есть почти в каждом названии и ничего не говорят о товаре */
const GENERIC_WORD = /^(?:игруш|детск|дети|детей|ребен|малыш|купит|цена|цены|магаз|алмат|казах|набор|игра|игры|toys)/

/** Слово, которое что-то говорит о странице: код с цифрой — от 3 знаков («e88»), латиница — от 3 («yhc» → «YHC-01»), остальное — от 4 и не общее */
function telling(word: string): boolean {
  if (/\p{N}/u.test(word))
    return word.length >= 3
  return word.length >= (/^[a-z]+$/.test(word) ? 3 : 4) && !GENERIC_WORD.test(word)
}

function samePrefix(a: string, b: string): number {
  let n = 0
  while (n < a.length && n < b.length && a[n] === b[n])
    n++
  return n
}

/**
 * Одно слово в разных формах: код — только целиком («5566y», «2135»);
 * латиница — целиком или начало от 5 знаков («movie» / «movier»); кириллица —
 * общее начало без двух последних букв, не короче 4 («кукла» / «куклы»,
 * «косметика» / «косметикой», «инструмент» / «инструменты»).
 */
function sameWord(a: string, b: string): boolean {
  if (a === b)
    return true
  if (/\p{N}/u.test(a) || /\p{N}/u.test(b))
    return false
  const short = Math.min(a.length, b.length)
  if (/^[a-z]+$/.test(a) && /^[a-z]+$/.test(b))
    return short >= 5 && samePrefix(a, b) === short
  return samePrefix(a, b) >= Math.max(4, short - 2)
}

/**
 * Слова запроса, которые есть в названии его страницы (товар, его бренд и
 * раздел; раздел; бренд). Непусто — запрос про свой товар: правило «набор
 * букв» и модель его не прячут. «hzjj» → «Антистресс-брелок Кейкап HZJJ-9»,
 * «косметика для девочек 10 лет» → «Детская косметика». Общие слова
 * («игрушка», «детский», «купить») не в счёт: «что это за игрушка» →
 * «Развивающие игрушки» — не про свой товар.
 */
export function akPageWords(phrase: string, titles: readonly string[]): string[] {
  if (!titles.length)
    return []
  const own = [...new Set(titles.flatMap(akTokens))]
  return [...new Set(akTokens(phrase).filter(telling).filter(w => own.some(t => sameWord(w, t))))]
}

export const CLEANUP_PROMPT = `Ты помогаешь детскому магазину uhti.kz (Алматы, Казахстан) чистить список поисковых запросов из Google Search Console. Магазин продаёт игрушки и другие товары для детей — что именно, видно по странице, на которую привёл запрос. По этим запросам ИИ потом пишет тексты для страниц сайта, поэтому мусор из списка надо убрать.

После запроса через «→» — страница сайта, на которую он привёл (товар, раздел, бренд). Google уже связал запрос с этой страницей. Подходит запрос странице — это ok, даже если выглядит странно: код модели («5566y», «hzjj», «2135»), необычный товар (батарейки, косметика, брелок).

Для каждого запроса реши:
- ok — нормальный запрос покупателя: тип товара, бренд (в том числе латиницей: lego, sluban, cada, zuru, mattel, defa lucy, l.o.l.), персонаж, номер набора или модели («lego 76287», «e88»), возраст, «купить», «алматы», «казахстан», название нашего магазина («ухтышка», «uhti»). Сомневаешься — ok.
- typo — опечатка или текст не в той раскладке, по которому ничего полезного не написать: «njkjrfh», «слубан» вместо «sluban» — это typo, только если смысл угадывается с трудом. Обычные мелкие опечатки в понятном запросе — ok.
- offtopic — не про нас: вопрос на чужом языке («que marca es», «what this name», «kaufen»), вопрос к поиску по картинке («что это за бренд»), чужой магазин или маркетплейс, товар, которого у нас нет и который не подходит странице запроса, бессмысленный набор слов.

Ответ — только запросы typo и offtopic: номер i из списка, вердикт и причина — коротко по-русски, до 60 знаков («вопрос на испанском», «чужой магазин», «не та раскладка»). Нормальные запросы в ответ не пиши.`

export const CLEANUP_SCHEMA = {
  type: 'object',
  properties: {
    flags: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          i: { type: 'integer' },
          verdict: { type: 'string', enum: ['typo', 'offtopic'] },
          reason: { type: 'string' },
        },
        required: ['i', 'verdict', 'reason'],
        additionalProperties: false,
      },
    },
  },
  required: ['flags'],
  additionalProperties: false,
} as const

/** Сообщение модели: запросы с номерами, по одному в строке; через «→» — страница, куда привёл запрос */
export function cleanupMessage(items: readonly { phrase: string, pages?: readonly string[] }[]): string {
  return `Запросы:\n${items.map((x, i) => `${i}. ${x.phrase}${x.pages?.length ? ` → ${x.pages.slice(0, 2).join('; ')}` : ''}`).join('\n')}`
}

const VERDICT_REASON: Record<AkCleanupVerdict, string> = { typo: 'опечатка', offtopic: 'не про нас' }

/**
 * Ответ модели → что спрятать: номер → причина. Чужие номера, повторы и
 * неизвестные вердикты — мимо; пустая причина — по вердикту. Не JSON — ошибка.
 */
export function parseCleanupReply(raw: string, count: number): Map<number, { verdict: AkCleanupVerdict, reason: string }> {
  const text = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  const body = JSON.parse(text) as { flags?: unknown }
  if (!Array.isArray(body?.flags))
    throw new Error('В ответе модели нет списка flags')
  const out = new Map<number, { verdict: AkCleanupVerdict, reason: string }>()
  for (const f of body.flags as { i?: unknown, verdict?: unknown, reason?: unknown }[]) {
    const i = Number(f?.i)
    if (!Number.isInteger(i) || i < 0 || i >= count || out.has(i))
      continue
    if (f.verdict !== 'typo' && f.verdict !== 'offtopic')
      continue
    const reason = typeof f.reason === 'string' ? f.reason.replace(/\s+/g, ' ').trim().slice(0, 120) : ''
    out.set(i, { verdict: f.verdict, reason: reason || VERDICT_REASON[f.verdict] })
  }
  return out
}

/** Состояние чистки для страницы «Прокачать ИИ» */
export interface AkCleanupState {
  /** Запросов последнего обновления */
  total: number
  /** Ещё не проверены агентом */
  left: number
  /** Спрятано агентом всего: правилами и моделью */
  hiddenAuto: number
  hiddenAi: number
  /** Расход агента с начала месяца по Алматы, $ */
  spentUsd: number
  budgetUsd: number
  /** Последние записи журнала агента */
  log: AkAgentLogEntry[]
}

export interface AkAgentLogEntry {
  at: string
  task: string
  status: 'done' | 'skipped' | 'failed'
  summary: string
  costUsd: number
}

/** Итог прохода чистки */
export interface AkCleanupResult {
  checked: number
  hiddenAuto: number
  hiddenAi: number
  left: number
  /** Есть ещё непроверенные — страница зовёт ещё раз */
  more: boolean
  /** Почему модель не спрашивали: нет миграции, ключа ИИ, денег агента; busy — чистка уже идёт (другая вкладка или начата до перезагрузки, 8.12.2026) */
  off: 'migration' | 'key' | 'budget' | 'busy' | null
  error: string | null
  costUsd: number
}

/**
 * Сбой модели — для журнала агента и уведомления. Тексты readFailure писались
 * для чтения постов поставщиков («— прочитайте позже»); у агента вместо этого —
 * что он сделает сам (6.12.2026).
 */
export function agentFailureText(text: string, then: string): string {
  return `${text.replace(/\s*—\s*прочитайте позже\.?$/, '')} — ${then}`
}

/** Начало месяца по Алматы — с него считается расход агента */
export function agentMonthStart(now: Date): string {
  const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Almaty' }).format(now)
  return `${day.slice(0, 7)}-01T00:00:00+05:00`
}
