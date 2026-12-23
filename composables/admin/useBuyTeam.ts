import type { BuyFacts, BuyStep, BuyStepId } from '@/utils/buyTeam'
import { adminFetch } from '@/utils/adminFetch'
import { BUY_STEPS, buyMoneyWhy, buySteps, buyView, buyWork } from '@/utils/buyTeam'
import { plural } from '@/utils/restockOrder'

interface CollectRun { off?: string, added?: number, read?: number, failed?: number, noKey?: boolean, more?: boolean, error?: string }
interface AssessRun { off?: string, queries?: number, guess?: number, more?: boolean, error?: string | null }
interface DemandRun { off?: string, phrases?: number, collected?: number, pending?: number, error?: string }
interface SerpRun { off?: string, phrase?: string, total?: number, shops?: number, more?: boolean, error?: string }
interface DescribeRun { off?: string, name?: string, more?: boolean, error?: string }

const errorText = (e: any) => e?.data?.message || e?.statusMessage || e?.message || 'не ответил'
const n = (v: number) => v.toLocaleString('ru-RU')
/** Порций за один шаг: сбор — до 30 постов, разбор — до 40 новинок за порцию */
const ROUNDS = 10

/**
 * Обход «Умного закупа» (11.12.2026): Главный будит Читателя, Оценщика и
 * Описателя по очереди — у кого есть работа (utils/buyTeam.ts). Живёт в
 * макете админки вместе с обходом «Прокачать ИИ» (useAgentWork): одна
 * очередь — сначала знания, потом закуп. Лимиты держит сервер: бюджет
 * закупа $10 в месяц, DataForSEO — объёмы раз в день и выдача Google до 10
 * фраз в день, тексты — до 5 в день.
 *
 * Сводка (/api/admin/buy-agent/facts) читается в начале обхода и после
 * каждого шага: следующему шагу нужно видеть, что сделал прошлый (собрал —
 * есть что разобрать).
 */
export function useBuyTeam() {
  const facts = ref<BuyFacts | null>(null)
  const steps = ref<BuyStep[]>(buySteps())
  const running = ref(false)
  let away = false

  async function load() {
    try {
      const r = await adminFetch<{ state: BuyFacts }>('/api/admin/buy-agent/facts')
      facts.value = r.state
    }
    catch {
      // Сводка — не главное: без неё обход закупа просто не начнётся
    }
  }

  function set(id: BuyStepId, status: BuyStep['status'], note: string | null) {
    steps.value = steps.value.map(s => s.id === id ? { id, status, note } : s)
  }

  async function step(id: BuyStepId): Promise<{ ok: boolean, note: string, skip?: boolean }> {
    switch (id) {
      case 'collect': {
        const sum = { added: 0, read: 0, failed: 0, noKey: false }
        for (let i = 0; i < ROUNDS; i++) {
          if (away)
            break
          const r = await adminFetch<CollectRun>('/api/admin/buy-agent/collect', { method: 'POST' })
          if (r.off === 'busy')
            return i ? { ok: true, note: 'дальше собирает другая вкладка' } : { ok: true, skip: true, note: 'собирает другая вкладка' }
          if (r.off === 'money')
            return { ok: true, skip: true, note: buyMoneyWhy(facts.value?.money) }
          if (r.error)
            return { ok: false, note: `канал не собрался: ${r.error}${sum.added ? `; до этого новых постов ${n(sum.added)}` : ''}` }
          if (r.off)
            break
          sum.added += r.added ?? 0
          sum.read += r.read ?? 0
          sum.failed += r.failed ?? 0
          sum.noKey ||= !!r.noKey
          set('collect', 'run', `новых постов ${n(sum.added)}`)
          if (!r.more)
            break
        }
        if (sum.noKey)
          return { ok: false, note: `новых постов ${n(sum.added)}, не прочитаны — нет ключа модели` }
        return { ok: true, note: `новых постов ${n(sum.added)}, прочитано ${n(sum.read)}${sum.failed ? `, не прочлось ${n(sum.failed)}` : ''}` }
      }
      case 'assess': {
        const sum = { queries: 0, guess: 0 }
        for (let i = 0; i < ROUNDS; i++) {
          if (away)
            break
          const r = await adminFetch<AssessRun>('/api/admin/buy-agent/assess', { method: 'POST' })
          if (r.off === 'busy')
            return i ? { ok: true, note: 'дальше разбирает другая вкладка' } : { ok: true, skip: true, note: 'разбирает другая вкладка' }
          if (r.off === 'key')
            return { ok: false, note: 'нет ключа модели' }
          if (r.off === 'money')
            return { ok: true, skip: true, note: buyMoneyWhy(facts.value?.money) }
          if (r.off)
            break
          sum.queries += r.queries ?? 0
          sum.guess += r.guess ?? 0
          if (r.error)
            return { ok: false, note: r.error }
          set('assess', 'run', `подобрано ${n(sum.queries)} ${plural(sum.queries, 'новинке', 'новинкам', 'новинкам')}`)
          if (!r.more)
            break
        }
        return { ok: true, note: `запросы — ${n(sum.queries)}, разбор — ${n(sum.guess)}` }
      }
      case 'demand': {
        const r = await adminFetch<DemandRun>('/api/admin/buy-agent/demand', { method: 'POST' })
        if (r.off === 'today')
          return { ok: true, skip: true, note: 'сегодня уже проверяли' }
        if (r.off)
          return { ok: true, skip: true, note: r.error ?? 'проверять нечего' }
        if (r.phrases != null)
          return { ok: true, note: `отправил в Google ${n(r.phrases)} ${plural(r.phrases, 'фразу', 'фразы', 'фраз')} — цифры придут сами` }
        return { ok: true, note: r.pending ? 'Google ещё считает' : 'цифры спроса пришли' }
      }
      case 'serp': {
        let seen = 0
        for (let i = 0; i < ROUNDS; i++) {
          if (away)
            break
          const r = await adminFetch<SerpRun>('/api/admin/buy-agent/serp', { method: 'POST' })
          if (r.error)
            return { ok: false, note: seen ? `посмотрено ${n(seen)}, потом сбой: ${r.error}` : r.error }
          if (r.off === 'busy' && !seen)
            return { ok: true, skip: true, note: 'смотрит другая вкладка' }
          if (r.off || !r.phrase)
            break
          seen++
          set('serp', 'run', `«${r.phrase}» — из ${n(r.total ?? 0)} магазинов ${n(r.shops ?? 0)}`)
          if (!r.more)
            break
        }
        return seen
          ? { ok: true, note: `посмотрел ${n(seen)} ${plural(seen, 'фразу', 'фразы', 'фраз')} — выдача на карточках товаров` }
          : { ok: true, skip: true, note: 'смотреть нечего' }
      }
      case 'describe': {
        const names: string[] = []
        for (let i = 0; i < ROUNDS; i++) {
          if (away)
            break
          const r = await adminFetch<DescribeRun>('/api/admin/buy-agent/describe', { method: 'POST' })
          if (r.error)
            return { ok: false, note: names.length ? `написано ${names.length}, потом сбой: ${r.error}` : r.error }
          if (r.off === 'busy' && !names.length)
            return { ok: true, skip: true, note: 'пишет другая вкладка' }
          if (r.off === 'money' && !names.length)
            return { ok: true, skip: true, note: buyMoneyWhy(facts.value?.money) }
          if (r.off || !r.name)
            break
          names.push(r.name)
          set('describe', 'run', `написал «${r.name}»`)
          if (!r.more)
            break
        }
        return names.length
          ? { ok: true, note: `готово: ${names.length} ${plural(names.length, 'текст', 'текста', 'текстов')} — ждут вас в «На одобрение»` }
          : { ok: true, skip: true, note: 'писать некому' }
      }
    }
  }

  /** Обход закупа по порядку; ушли из админки — дальше не идёт */
  async function run() {
    if (running.value || away)
      return
    running.value = true
    steps.value = buySteps()
    try {
      await load()
      for (const { id } of BUY_STEPS) {
        if (away || !facts.value)
          break
        const w = buyWork(facts.value, id)
        if (!w.has) {
          set(id, 'skip', w.why)
          continue
        }
        set(id, 'run', w.why)
        try {
          const r = await step(id)
          set(id, r.skip ? 'skip' : r.ok ? 'done' : 'fail', r.note)
        }
        catch (e) {
          set(id, 'fail', errorText(e))
        }
        await load()
      }
    }
    finally {
      running.value = false
    }
  }

  const view = computed(() => facts.value ? buyView(facts.value, steps.value) : null)

  onScopeDispose(() => {
    away = true
  })

  return { facts, steps, running, view, run, load }
}
