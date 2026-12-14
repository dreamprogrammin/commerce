import type { SupabaseClient } from '@supabase/supabase-js'
import type { DataforseoCreds } from './dataforseo'
import type { SerpCard, SerpCheck, SerpResult } from '~/utils/serpCheck'
import { wordsFromSerp } from '~/utils/buyerWords'
import { SERP_DEPTH, SERP_FRESH_DAYS, serpCard, serpParse } from '~/utils/serpCheck'
import { saveBuyerWords } from './buyerWords'
import { dataforseoPost, dataforseoRefusal, demandNotInstalled } from './dataforseo'

/*
 * Выдача Google у DataForSEO (13.12.2026): serp/google/organic/live/advanced —
 * один запрос, ответ сразу, $0,002 за первые 10 результатов. Казахстан и
 * русский язык — как у объёмов поиска (market_demand_request). Хранится в
 * market_phrase_checks (строка на фразу), повтор — через 30 дней. Разбор
 * ответа и все решения — utils/serpCheck.ts.
 */
const SERP_PATH = '/v3/serp/google/organic/live/advanced'
/** Обычно 3–10 с; дольше — DataForSEO занят, попробовать позже */
const SERP_TIMEOUT_MS = 40_000
const SERP_COLUMNS = 'phrase, checked_at, total, shops, results, related, questions, cost'

interface SerpRow {
  phrase: string
  checked_at: string
  total: number
  shops: number
  results: unknown
  related: string[] | null
  questions: string[] | null
  cost: number | string | null
}

function rowCheck(r: SerpRow): SerpCheck {
  return {
    phrase: r.phrase,
    checkedAt: r.checked_at,
    total: r.total,
    shops: r.shops,
    results: Array.isArray(r.results) ? r.results as SerpResult[] : [],
    related: r.related ?? [],
    questions: r.questions ?? [],
    cost: r.cost == null ? null : Number(r.cost),
  }
}

const freshSince = (now: Date) => new Date(now.getTime() - SERP_FRESH_DAYS * 86_400_000).toISOString()

/** Фраза так, как её хранит таблица: строчными, без лишних пробелов */
export function serpPhrase(raw: unknown): string {
  return typeof raw === 'string' ? raw.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 200) : ''
}

/**
 * Свежие выдачи (30 дней) разом — их немного: Оценщик смотрит до 10 в день.
 * Таблицы ещё нет (миграция не применена) — null.
 */
export async function serpFreshChecks(db: SupabaseClient, now = new Date()): Promise<Map<string, SerpCheck> | null> {
  const { data, error } = await db.from('market_phrase_checks').select(SERP_COLUMNS).gte('checked_at', freshSince(now)).order('checked_at', { ascending: false }).limit(1000)
  if (error) {
    if (demandNotInstalled(error))
      return null
    throw createError({ statusCode: 500, message: error.message })
  }
  return new Map((data as SerpRow[]).map(r => [r.phrase, rowCheck(r)]))
}

/**
 * Когда смотрели свежие выдачи (30 дней) — для очереди Оценщика: только фраза
 * и время, без результатов. Таблицы нет — null.
 */
export async function serpCheckedAt(db: SupabaseClient, now = new Date()): Promise<Map<string, string> | null> {
  const { data, error } = await db.from('market_phrase_checks').select('phrase, checked_at').gte('checked_at', freshSince(now)).order('checked_at', { ascending: false }).limit(1000)
  if (error) {
    if (demandNotInstalled(error))
      return null
    throw createError({ statusCode: 500, message: error.message })
  }
  return new Map((data as { phrase: string, checked_at: string }[]).map(r => [r.phrase, r.checked_at]))
}

/** Свежая выдача одной фразы — для Описателя; нет, нет таблицы или сбой базы — null */
export async function serpFreshCheck(db: SupabaseClient, phrase: string, now = new Date()): Promise<SerpCheck | null> {
  const { data, error } = await db.from('market_phrase_checks').select(SERP_COLUMNS).eq('phrase', serpPhrase(phrase)).gte('checked_at', freshSince(now)).maybeSingle()
  if (error) {
    if (!demandNotInstalled(error))
      console.error('[serp] выдача не прочитана', error.message)
    return null
  }
  return data ? rowCheck(data as SerpRow) : null
}

/**
 * Выдачи для карточек «Товаров поставщиков» — по фразам страницы, коротко.
 * Таблицы нет — null: карточка без строк выдачи и без кнопки. Сбой базы
 * страницу не роняет — тоже null.
 */
export async function serpCards(db: SupabaseClient, phrases: Iterable<string>, now = new Date()): Promise<Record<string, SerpCard> | null> {
  let fresh: Map<string, SerpCheck> | null
  try {
    fresh = await serpFreshChecks(db, now)
  }
  catch (e) {
    console.error('[serp] выдачи для карточек не прочитаны', (e as Error).message)
    return null
  }
  if (!fresh)
    return null
  const out: Record<string, SerpCard> = {}
  for (const phrase of phrases) {
    const c = fresh.get(serpPhrase(phrase))
    if (c)
      out[phrase] = serpCard(c)
  }
  return out
}

/** Ключ DataForSEO магазина; не задан — null */
async function serpCreds(db: SupabaseClient): Promise<DataforseoCreds | null> {
  const { data, error } = await db.rpc('market_demand_credentials_get')
  if (error) {
    if (demandNotInstalled(error))
      return null
    throw createError({ statusCode: 500, message: error.message })
  }
  return (data as DataforseoCreds[] | null)?.[0] ?? null
}

interface SerpResponse {
  cost?: number
  tasks?: { status_code?: number, status_message?: string, cost?: number, result?: unknown[] | null }[]
}

/**
 * Посмотреть выдачу фразы в Google и сохранить. Таблицы нет — отказ до
 * запроса: платить за выдачу, которую некуда положить, незачем.
 */
export async function serpCheckPhrase(db: SupabaseClient, raw: string, adminId: string | null, now = new Date()): Promise<SerpCheck> {
  const phrase = serpPhrase(raw)
  if (phrase.length < 2)
    throw createError({ statusCode: 400, message: 'Нет фразы' })
  const table = await db.from('market_phrase_checks').select('phrase').limit(1)
  if (table.error) {
    if (demandNotInstalled(table.error))
      throw createError({ statusCode: 409, message: 'Выдачи Google ещё нет в базе — нужна миграция' })
    throw createError({ statusCode: 500, message: table.error.message })
  }
  const creds = await serpCreds(db)
  if (!creds)
    throw createError({ statusCode: 400, message: 'Нет ключа DataForSEO — задайте его на «Спросе на рынке»' })
  const body = await dataforseoPost<SerpResponse>(SERP_PATH, [{ keyword: phrase, location_code: 2398, language_code: 'ru', depth: SERP_DEPTH }], creds, SERP_TIMEOUT_MS)
  const task = body.tasks?.[0]
  if (!task)
    throw createError({ statusCode: 502, message: 'DataForSEO не отдал выдачу: пустой ответ' })
  // 40102 — «нет результатов»: пустая выдача, а не сбой; прочие коды задачи — отказ (нет денег, не тот ключ)
  const empty = task.status_code === 40102
  const refused = empty ? null : dataforseoRefusal(task.status_code, task.status_message)
  if (refused)
    throw refused
  const parsed = serpParse(empty ? { items: [] } : task.result?.[0] ?? { items: [] })
  if (!parsed)
    throw createError({ statusCode: 502, message: 'DataForSEO прислал выдачу не в том виде' })
  const cost = typeof task.cost === 'number' ? task.cost : typeof body.cost === 'number' ? body.cost : null
  const checkedAt = now.toISOString()
  const { error } = await db.from('market_phrase_checks').upsert({
    phrase,
    checked_at: checkedAt,
    total: parsed.total,
    shops: parsed.shops,
    results: parsed.results,
    related: parsed.related,
    questions: parsed.questions,
    cost,
    requested_by: adminId,
  }, { onConflict: 'phrase' })
  if (error)
    throw createError({ statusCode: 500, message: error.message })
  const check = { ...parsed, phrase, checkedAt, cost }
  // База знаний «Как ищут покупатели» (14.12.2026): заголовки магазинов, подсказки и вопросы — копятся
  await saveBuyerWords(db, wordsFromSerp(check), now)
  return check
}
