/**
 * «Прокачать ИИ», агент, шаг 2 (5 декабря 2026): очередь «что переписать» и
 * черновики «На одобрение». План согласован владельцем 4.12: каждый день
 * агент берёт страницы на 8–25 месте в Google с наибольшими показами — товары
 * и разделы, — пишет черновик моделью «Текстов для сайта» (Claude Sonnet) и
 * кладёт в список «На одобрение». Без «Одобрить» сайт не меняется.
 *
 * Здесь — без базы: очередь из запросов Search Console, задание модели и
 * разбор ответа. База и модель — server/utils/aiAgentDrafts.ts.
 */
import { adminPromptTask, PROMPT_SHOP_RULES } from '~/constants/adminPrompts'
import { akRulesBlock } from './aiKnowledge'

/** Черновиков в день — решение владельца 4.12.2026 */
export const DRAFTS_PER_DAY = 5
/** Место в Google: выше 8 — и так хорошо, ниже 25 — текст не главное */
export const QUEUE_POS_MIN = 8
export const QUEUE_POS_MAX = 25
/** Одобренную страницу не трогаем 4 недели — Google нужно время, чтобы пересчитать место */
export const REWRITE_GAP_DAYS = 28
/** Черновик ждёт решения 2 недели (владелец 4.12.2026) */
export const DRAFT_TTL_DAYS = 14
/** Запросов страницы в задании и в карточке черновика */
export const DRAFT_PHRASES = 12
/**
 * Сбоев модели за день, после которых агент ждёт завтра (6.12.2026). Сбойная
 * страница и без того пропускается до завтра; предел — на случай, когда
 * сбоит сам провайдер: иначе каждое открытие админки платило бы за новый сбой.
 */
export const DRAFT_FAILS_PER_DAY = 3

export type DraftKind = 'product' | 'category'
export type DraftStatus = 'pending' | 'approved' | 'rejected' | 'expired' | 'outdated'

/** Строка запроса из последнего обновления Search Console */
export interface QueueRow {
  phrase: string
  page: string
  page_kind: string
  product_id: string | null
  category_id: string | null
  impressions: number
  position: number | null
}

export interface QueuePhrase { phrase: string, impressions: number, position: number }

/** Страница в очереди */
export interface QueuePage {
  kind: DraftKind
  id: string
  page: string
  impressions: number
  /** Среднее место по показам */
  position: number
  phrases: QueuePhrase[]
  /** Спрос темы в Google по Казахстану, поисков в месяц (шаг 4, 6.12.2026); null — неизвестен */
  demand: number | null
}

/**
 * Очередь: товары и разделы, у которых место по показам от 8 до 25. skip —
 * страницы, которые не берём (ждут решения, одобрены меньше 4 недель назад,
 * отклонены; товары не в наличии); stops — «Не использовать»; demand — спрос
 * страницы (шаг 4, 6.12.2026): вперёд — с бо́льшим спросом, страницы без
 * цифры спроса — после них; при равном спросе — по показам.
 */
export function agentQueue(rows: QueueRow[], skip: ReadonlySet<string>, stops: ReadonlySet<string>, demand: ReadonlyMap<string, number | null> = new Map()): QueuePage[] {
  const pages = new Map<string, QueuePage & { weighted: number }>()
  for (const r of rows) {
    const kind: DraftKind | null = r.page_kind === 'product' && r.product_id ? 'product' : r.page_kind === 'category' && r.category_id ? 'category' : null
    if (!kind)
      continue
    const id = (kind === 'product' ? r.product_id : r.category_id)!
    const key = `${kind}:${id}`
    if (skip.has(key))
      continue
    const shows = Number(r.impressions) || 0
    let p = pages.get(key)
    if (!p) {
      p = { kind, id, page: r.page, impressions: 0, position: 0, phrases: [], demand: demand.get(key) ?? null, weighted: 0 }
      pages.set(key, p)
    }
    p.impressions += shows
    if (r.position != null)
      p.weighted += Number(r.position) * shows
    if (!stops.has(r.phrase) && r.position != null)
      p.phrases.push({ phrase: r.phrase, impressions: shows, position: Number(r.position) })
  }
  return [...pages.values()]
    .map(({ weighted, ...p }) => ({
      ...p,
      position: p.impressions ? Math.round(weighted / p.impressions * 100) / 100 : 0,
      phrases: mergePhrases(p.phrases).slice(0, DRAFT_PHRASES),
    }))
    .filter(p => p.position >= QUEUE_POS_MIN && p.position <= QUEUE_POS_MAX && p.phrases.length > 0)
    .sort((a, b) => (b.demand ?? -1) - (a.demand ?? -1) || b.impressions - a.impressions || a.page.localeCompare(b.page))
}

/**
 * Спрос раздела — наибольший у товаров в нём и в подразделах: по разделу
 * ищут то, что в нём продаётся. productDemand — товар → поисков в месяц.
 */
export function categoryDemand(categories: { id: string, parent_id: string | null }[], productCategory: { id: string, category_id: string | null }[], productDemand: ReadonlyMap<string, number | null>): Map<string, number> {
  const parent = new Map(categories.map(c => [c.id, c.parent_id]))
  const out = new Map<string, number>()
  for (const p of productCategory) {
    const v = productDemand.get(p.id)
    if (v == null)
      continue
    // Вверх по дереву: товар подраздела — и в разделе выше; guard — от петли в данных
    for (let c = p.category_id, guard = 0; c && guard < 20; c = parent.get(c) ?? null, guard++)
      out.set(c, Math.max(out.get(c) ?? 0, v))
  }
  return out
}

/** Один запрос на нескольких адресах страницы — показы суммой, место по показам */
function mergePhrases(list: QueuePhrase[]): QueuePhrase[] {
  const by = new Map<string, { impressions: number, weighted: number }>()
  for (const p of list) {
    const x = by.get(p.phrase) ?? { impressions: 0, weighted: 0 }
    x.impressions += p.impressions
    x.weighted += p.position * p.impressions
    by.set(p.phrase, x)
  }
  return [...by.entries()]
    .map(([phrase, x]) => ({ phrase, impressions: x.impressions, position: x.impressions ? Math.round(x.weighted / x.impressions * 10) / 10 : 0 }))
    .sort((a, b) => b.impressions - a.impressions || a.phrase.localeCompare(b.phrase))
}

/** Ключ страницы для skip */
export const pageKey = (kind: DraftKind, id: string) => `${kind}:${id}`

/**
 * Какие страницы не брать: ждущие решения, одобренные меньше 4 недель назад,
 * отклонённые (владелец сказал «нет» — не настаиваем).
 */
export function skippedPages(drafts: { page_kind: DraftKind, product_id: string | null, category_id: string | null, status: DraftStatus, decided_at: string | null }[], now: Date): Set<string> {
  const gap = now.getTime() - REWRITE_GAP_DAYS * 86_400_000
  const out = new Set<string>()
  for (const d of drafts) {
    const id = d.page_kind === 'product' ? d.product_id : d.category_id
    if (!id)
      continue
    if (d.status === 'pending' || d.status === 'rejected' || (d.status === 'approved' && d.decided_at && new Date(d.decided_at).getTime() > gap))
      out.add(pageKey(d.page_kind, id))
  }
  return out
}

/** Начало сегодняшнего дня по Алматы — с него считаются 5 черновиков */
export function agentDayStart(now: Date): string {
  const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Almaty' }).format(now)
  return `${day}T00:00:00+05:00`
}

// ---------- задание модели ----------

const ANSWER: Record<DraftKind, string> = {
  product: `ЧТО ДЕЛАЕМ: переписываем описание товара, который уже продаётся на сайте. Google показывает его страницу на 8–25 месте — нужно, чтобы текст точнее отвечал на запросы покупателей из блока ЗАПРОСЫ СТРАНИЦЫ. Название товара НЕ меняем — пиши только описание и SEO описание. Факты — только из ДАННЫХ и из текущего описания; чего там нет — не добавляй.

ЗАПРОСЫ СТРАНИЦЫ: подходящие товару — в текст словами покупателя (самый частый — в первое предложение абзаца и в начало SEO описания); один запрос — не больше двух раз; неподходящие (другой товар, персонаж, бренд, чужой магазин, опечатка) — пропусти; числа показов и места в текст не пиши.

ОТВЕТ — JSON по схеме:
- description — «Описание», HTML по формату из правил;
- seo_description — «SEO описание», 120–160 знаков, без HTML.`,
  category: `ЧТО ДЕЛАЕМ: переписываем SEO-текст раздела каталога, который уже есть на сайте. Google показывает раздел на 8–25 месте — нужно, чтобы текст точнее отвечал на запросы из блока ЗАПРОСЫ СТРАНИЦЫ. Пиши только о товарах, которые есть в ДАННЫХ; H1 и ключевые слова не меняем.

ЗАПРОСЫ СТРАНИЦЫ: подходящие разделу — в текст и в заголовок словами покупателя; самый частый — в начало SEO заголовка и в первый <h2>; неподходящие — пропусти; числа показов и места в текст не пиши.

ОТВЕТ — JSON по схеме:
- seo_title — «SEO заголовок (Title)» вместе с хвостом « | Ухтышка», не длиннее 60 знаков;
- seo_text — «Описание ПОД товарами (SEO текст)», HTML по формату из правил.`,
}

/** Системный промпт черновика: правила магазина, задание вида, правила владельца */
export function draftSystem(kind: DraftKind, rules: string[] = []): string {
  const owner = akRulesBlock(rules)
  return `${PROMPT_SHOP_RULES}

${adminPromptTask(kind)}
${owner ? `\n${owner}\n` : ''}
${ANSWER[kind]}`
}

export const DRAFT_SCHEMA: Record<DraftKind, Record<string, unknown>> = {
  product: {
    type: 'object',
    properties: { description: { type: 'string' }, seo_description: { type: 'string' } },
    required: ['description', 'seo_description'],
    additionalProperties: false,
  },
  category: {
    type: 'object',
    properties: { seo_title: { type: 'string' }, seo_text: { type: 'string' } },
    required: ['seo_title', 'seo_text'],
    additionalProperties: false,
  },
}

export const plainText = (s: string | null | undefined) => (s ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()

/** ДАННЫЕ товара — строки «- Подпись: значение»; пустые не пишем */
export function productData(p: { name: string, brand: string | null, category: string | null, sku: string | null, price: number | null, age: string | null, color: string | null, description: string | null }): string {
  const lines: [string, string | number | null][] = [
    ['Название товара (не менять)', p.name],
    ['Бренд', p.brand],
    ['Раздел каталога', p.category],
    ['Код модели', p.sku],
    ['Цена (₸)', p.price],
    ['Возраст', p.age],
    ['Цвет', p.color],
    ['Текущее описание (переписываем)', plainText(p.description).slice(0, 3000) || null],
  ]
  return `ДАННЫЕ:\n${lines.filter(([, v]) => v !== null && v !== '').map(([k, v]) => `- ${k}: ${v}`).join('\n')}`
}

/** ДАННЫЕ раздела: что в нём продаётся — по товарам */
export function categoryData(c: { name: string, parent: string | null, children: string[], products: { name: string, brand: string | null }[], seoText: string | null }): string {
  const brands = [...new Set(c.products.map(p => p.brand).filter(Boolean))]
  const lines: [string, string | null][] = [
    ['Название раздела', c.name],
    ['Родительский раздел', c.parent],
    ['Подразделы', c.children.join(', ') || null],
    ['Бренды в разделе', brands.join(', ') || null],
    ['Товары в разделе сейчас (примеры)', c.products.slice(0, 30).map(p => p.name).join('; ') || null],
    ['Текущий SEO-текст (переписываем)', plainText(c.seoText).slice(0, 3000) || null],
  ]
  return `ДАННЫЕ:\n${lines.filter(([, v]) => v).map(([k, v]) => `- ${k}: ${v}`).join('\n')}`
}

/** Блок запросов страницы для модели */
export function pagePhrasesBlock(phrases: QueuePhrase[]): string {
  return `ЗАПРОСЫ СТРАНИЦЫ (Google, показов за 3 месяца, среднее место):\n${phrases.map(p => `- ${p.phrase} — ${p.impressions}, место ${Math.max(1, Math.round(p.position))}`).join('\n')}`
}

/** Шаблонная вода и чужие сроки доставки — как у «Текстов для сайта» */
export function draftWarnings(text: string): string[] {
  const warnings: string[] = []
  if (/за\s+1\s+день|за\s+один\s+день|по\s+(?:всему\s+)?казахстану[^.]{0,40}1[–-]3/i.test(text))
    warnings.push('Неверное обещание доставки: по условиям Алматы 1–3 рабочих дня, Казахстан 3–7')
  if (/(?:широк|больш|огромн|богат)(?:ий|ой|ого|ый)\s+(?:выбор|ассортимент)|заказывайте|прямо сейчас|вы найд[её]те/i.test(text))
    warnings.push('Шаблонная вода («широкий выбор», «заказывайте прямо сейчас») — поправить')
  return warnings
}

/** Ответ модели → поля черновика; HTML чистит sanitize (тот же, что у «Текстов для сайта») */
export function parseDraftReply(kind: DraftKind, raw: string, sanitize: (html: string) => { html: string, warnings: string[] }): { fields: Record<string, string>, warnings: string[] } {
  let data: Record<string, unknown>
  try {
    data = JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''))
  }
  catch {
    throw new Error('Ответ модели не разобрался')
  }
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  if (kind === 'product') {
    const { html, warnings } = sanitize(str(data.description))
    const seo = plainText(str(data.seo_description)).slice(0, 300)
    if (!html)
      throw new Error('Модель вернула пустое описание')
    if (seo && (seo.length < 100 || seo.length > 170))
      warnings.push(`SEO описание — ${seo.length} знаков, нужно 120–160`)
    warnings.push(...draftWarnings(`${seo} ${plainText(html)}`))
    return { fields: { description: html, ...(seo ? { seo_description: seo } : {}) }, warnings }
  }
  const { html, warnings } = sanitize(str(data.seo_text))
  const title = plainText(str(data.seo_title)).slice(0, 120)
  if (!html)
    throw new Error('Модель вернула пустой текст раздела')
  if (title.length > 60)
    warnings.push(`SEO заголовок — ${title.length} знаков, Google обрежет после 60`)
  warnings.push(...draftWarnings(`${title} ${plainText(html)}`))
  return { fields: { seo_text: html, ...(title ? { seo_title: title } : {}) }, warnings }
}

// ---------- для страницы ----------

export interface AgentDraft {
  id: number
  createdAt: string
  expiresAt: string
  kind: DraftKind
  /** id товара или раздела — ссылка на форму в админке */
  targetId: string
  name: string
  page: string
  status: DraftStatus
  before: Record<string, string | null>
  after: Record<string, string>
  queries: QueuePhrase[]
  impressions: number
  position: number
  /** Спрос страницы на момент черновика (шаг 4); null — неизвестен или до миграции 20261206120000 */
  searchVolume: number | null
  warnings: string[]
  costUsd: number
  decidedAt: string | null
}

export interface AgentDraftsState {
  /** Черновики, ждущие решения, — свежие первыми */
  pending: AgentDraft[]
  /** Решённые за последние 2 недели */
  recent: AgentDraft[]
  /** Написано сегодня по Алматы */
  today: number
  perDay: number
  /** Страниц в очереди сейчас */
  queue: number
  spentUsd: number
  budgetUsd: number
  /** Ключ Anthropic есть — иначе агент не пишет */
  key: boolean
  /** Спрос товаров (шаг 4): когда пересчитан и сколько товаров с цифрой; null — миграции 20261206120000 нет */
  demand: { refreshedAt: string | null, products: number, withVolume: number } | null
  /** Записи журнала агента за сегодня */
  log: { at: string, task: string, status: 'done' | 'skipped' | 'failed', summary: string, costUsd: number }[]
}

export interface AgentRunResult {
  /** Написан черновик */
  made: number
  draftId: number | null
  /** Ещё можно сегодня и есть страницы — страница зовёт ещё раз */
  more: boolean
  /** Почему не писал: нет миграции, ключа, денег, лимит на сегодня, очередь пуста, пишет другой проход, модель сегодня сбоила */
  off: 'migration' | 'key' | 'budget' | 'limit' | 'empty' | 'busy' | 'failing' | null
  error: string | null
}

/** Поля черновика — подписи для «было / стало» */
export const DRAFT_FIELD_LABEL: Record<string, string> = {
  description: 'Описание',
  seo_description: 'SEO описание',
  meta_description: 'SEO описание',
  seo_text: 'Текст раздела',
  seo_title: 'SEO заголовок',
  meta_title: 'SEO заголовок',
}
