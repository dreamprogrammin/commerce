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
/** Слово латиницей без единой гласной: «hzjj», «njkjrfh» (это «толкар» не в той раскладке) */
const NO_VOWELS = /^[b-df-hj-np-tv-xz]{3,}$/i
/** Письменность не кириллица и не латиница: арабская, иврит, китайская… */
const FOREIGN_SCRIPT = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Devanagari}\p{Script=Georgian}\p{Script=Armenian}\p{Script=Greek}]/u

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
    return 'набор букв'
  return null
}

export const CLEANUP_PROMPT = `Ты помогаешь магазину детских игрушек uhti.kz (Алматы, Казахстан) чистить список поисковых запросов из Google Search Console. По этим запросам ИИ потом пишет тексты для страниц сайта, поэтому мусор из списка надо убрать.

Для каждого запроса реши:
- ok — нормальный запрос покупателя: тип товара, бренд (в том числе латиницей: lego, sluban, cada, zuru, mattel, defa lucy, l.o.l.), персонаж, номер набора или модели («lego 76287», «e88»), возраст, «купить», «алматы», «казахстан», название нашего магазина («ухтышка», «uhti»). Сомневаешься — ok.
- typo — опечатка или текст не в той раскладке, по которому ничего полезного не написать: «njkjrfh», «слубан» вместо «sluban» — это typo, только если смысл угадывается с трудом. Обычные мелкие опечатки в понятном запросе — ok.
- offtopic — не про нас: вопрос на чужом языке («que marca es», «what this name», «kaufen»), вопрос к поиску по картинке («что это за бренд»), чужой магазин или маркетплейс, товары, которых в детском магазине нет, бессмысленный набор слов.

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

/** Сообщение модели: запросы с номерами, по одному в строке */
export function cleanupMessage(phrases: string[]): string {
  return `Запросы:\n${phrases.map((p, i) => `${i}. ${p}`).join('\n')}`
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
  /** Почему модель не спрашивали: нет миграции, ключа ИИ, денег агента */
  off: 'migration' | 'key' | 'budget' | null
  error: string | null
  costUsd: number
}

/** Начало месяца по Алматы — с него считается расход агента */
export function agentMonthStart(now: Date): string {
  const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Almaty' }).format(now)
  return `${day.slice(0, 7)}-01T00:00:00+05:00`
}
