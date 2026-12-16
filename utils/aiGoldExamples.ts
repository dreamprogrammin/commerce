/**
 * «Золотые эталоны» (16 декабря 2026). Владелец: «Прокачать интеллект наших
 * ИИ-агентов („Описатель“ и „Писатель“) через механизм In-Context Learning
 * (Few-Shot)… Роботы должны обучаться на лучших текстах».
 *
 * Кнопка «В эталоны» в «На одобрение» одобряет черновик и кладёт его текст в
 * `ai_gold_examples`. У текстов Описателя («Тексты новинкам») она открывает
 * «На сайт» с отметкой «В эталоны»: в эталоны ложится то, с чем товар сохранён. Перед каждым текстом Писатель (utils/aiAgentDrafts.ts) и
 * Описатель (server/utils/contentWriter.ts) берут два случайных эталона того
 * же вида и получают их вторым блоком системного промпта — после правил.
 *
 * Здесь — то, что не ходит в базу: блок для модели, строка эталона из
 * черновика и сборка системного промпта.
 */

export type GoldKind = 'product' | 'category' | 'brand'

export interface GoldExample {
  entity_type: GoldKind
  entity_name: string
  meta_title: string | null
  meta_description: string | null
  body_text: string | null
}

/** Пометка — дословно из задачи владельца 16.12.2026 */
export const GOLD_HEADER = 'ВНИМАНИЕ! Вот примеры идеальных эталонных текстов нашего магазина. Строго подражай их стилю, тону и структуре:'

/**
 * Эталон — про другой товар. Без этого правила модель тянет из него возраст,
 * размеры и запросы: «подражай» она понимает шире, чем стиль.
 */
export const GOLD_FACTS_RULE = 'Из эталонов бери только стиль, тон и структуру. Факты, названия, бренды, возраст, размеры, цифры и запросы эталонов в новый текст не переносить: факты — только из ДАННЫХ этой страницы. Если эталон спорит с правилами выше — правила важнее.'

/** Большой текст эталона — не длиннее: два эталона не должны раздувать промпт */
export const GOLD_BODY_CHARS = 4000

const KIND_LABEL: Record<GoldKind, string> = { product: 'товар', category: 'раздел каталога', brand: 'бренд' }

/** Подписи полей — как в заданиях (constants/adminPrompts.ts), чтобы модель видела, что чему соответствует */
const FIELD_LABEL: Record<GoldKind, { title: string, description: string, body: string }> = {
  product: { title: 'Название товара', description: 'SEO описание', body: 'Описание' },
  category: { title: 'SEO заголовок (Title)', description: 'SEO описание', body: 'Описание ПОД товарами (SEO текст)' },
  brand: { title: 'Заголовок страницы (title)', description: 'SEO описание', body: 'Описание' },
}

/** Длинный HTML режем после закрывающего тега, а не посреди тега или абзаца */
export function clipGoldBody(html: string, max = GOLD_BODY_CHARS): string {
  const text = html.trim()
  if (text.length <= max)
    return text
  const head = text.slice(0, max)
  let end = -1
  for (const m of head.matchAll(/<\/[a-z][a-z0-9]*>/gi))
    end = m.index + m[0].length
  return `${end > 0 ? text.slice(0, end) : head}\n…`
}

/** Блок эталонов для модели; эталонов нет — пустая строка, и блока нет вовсе */
export function goldBlock(examples: readonly GoldExample[]): string {
  const items = examples
    .map((e) => {
      const label = FIELD_LABEL[e.entity_type] ?? FIELD_LABEL.product
      const lines: string[] = []
      if (e.meta_title?.trim())
        lines.push(`${label.title}: ${e.meta_title.trim()}`)
      if (e.meta_description?.trim())
        lines.push(`${label.description}: ${e.meta_description.trim()}`)
      if (e.body_text?.trim())
        lines.push(`${label.body}:\n${clipGoldBody(e.body_text)}`)
      return lines.length ? { name: e.entity_name.trim(), kind: KIND_LABEL[e.entity_type] ?? 'товар', lines } : null
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
  if (!items.length)
    return ''
  const body = items.map((x, i) => `ЭТАЛОН ${i + 1} — ${x.kind} «${x.name}»\n${x.lines.join('\n')}`).join('\n\n')
  return `${GOLD_HEADER}\n\n${body}\n\n${GOLD_FACTS_RULE}`
}

/**
 * Системный промпт писателя: правила — первым блоком, его Anthropic держит в
 * кеше; эталоны — вторым, без кеша. Эталоны случайные и меняются от запроса
 * к запросу: в одном блоке с правилами они сбивали бы кеш всего промпта.
 */
export function writerSystem(rules: string, gold: string) {
  return [
    { type: 'text' as const, text: rules, cache_control: { type: 'ephemeral' as const } },
    ...(gold ? [{ type: 'text' as const, text: gold }] : []),
  ]
}

/** День отметки — как его видит владелец, по Алматы */
function goldDay(now: Date): string {
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Almaty' }).format(now)
}

/** Поля одобренного черновика → эталон. Ключи `after` — колонки страницы, как пишет Писатель */
export function goldFromDraft(draft: {
  kind: 'product' | 'category'
  name: string
  after: Record<string, unknown>
  queries: readonly { phrase: string }[]
  id: number
}, now: Date): GoldExample & { notes: string } {
  const field = (...keys: string[]) => {
    for (const k of keys) {
      const v = draft.after[k]
      if (typeof v === 'string' && v.trim())
        return v.trim()
    }
    return null
  }
  const queries = draft.queries.slice(0, 3).map(q => `«${q.phrase}»`).join(', ')
  return {
    entity_type: draft.kind,
    entity_name: draft.name.trim(),
    meta_title: field('meta_title', 'seo_title'),
    meta_description: field('meta_description', 'seo_description'),
    body_text: field('description', 'seo_text'),
    notes: `Владелец отметил «В эталоны» ${goldDay(now)}, черновик №${draft.id}${queries ? `; писался под запросы ${queries}` : ''}`,
  }
}

/**
 * Сохранённый товар → эталон (16.12.2026). «В эталоны» у текста Описателя
 * открывает «На сайт» с отметкой; после «Создать» в эталоны ложится то, с чем
 * товар сохранён, — текст Описателя вместе с правками владельца. SEO-описание —
 * то, что показывает сайт: ручное meta_description, если оно есть, иначе
 * seo_description (как shownColumn у Писателя).
 */
export function goldFromProduct(product: {
  name: string
  description: string | null
  seo_description: string | null
  meta_description: string | null
}, now: Date): GoldExample & { notes: string } {
  const text = (v: string | null) => v?.trim() || null
  return {
    entity_type: 'product',
    entity_name: product.name.trim(),
    meta_title: null,
    meta_description: text(product.meta_description) ?? text(product.seo_description),
    body_text: text(product.description),
    notes: `Владелец отметил «В эталоны» ${goldDay(now)} при создании товара из поста поставщика`,
  }
}
