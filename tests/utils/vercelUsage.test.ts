import type { VercelUsage } from '@/utils/vercelUsage'
import { describe, expect, it } from 'vitest'
import { aggregateCharges, billingMonthStart, billingPeriod, forecastPeriod, usageSummary, vercelHints } from '@/utils/vercelUsage'

/** Расход Vercel в админке (21.11.2026): разбор JSONL /v1/billing/charges, период, прогноз, подсказки. Цифры придуманы. */

const line = (name: string, q: number, unit: string, eff: number, billed = 0) => JSON.stringify({ ServiceName: name, ConsumedQuantity: q, ConsumedUnit: unit, EffectiveCost: eff, BilledCost: billed })

/*
 * Строка в форме настоящей (сверено 18.12.2026 на счёте сайта): по суткам, с
 * категорией и расчётным периодом. Подписка Pro — Purchase, $20/30 в сутки, и
 * BilledCost у неё равен EffectiveCost.
 */
const DAY = 86_400_000
const P_START = Date.parse('2026-11-20T08:00:00Z')
const P_END = Date.parse('2026-12-20T08:00:00Z')
function row(day: number, name: string, category: string, eff: number, billed = 0, q = 1, unit = 'USD') {
  return JSON.stringify({
    ServiceName: name,
    ChargeCategory: category,
    ConsumedQuantity: q,
    ConsumedUnit: unit,
    EffectiveCost: eff,
    BilledCost: billed,
    ChargePeriodStart: new Date(P_START + day * DAY).toISOString(),
    ChargePeriodEnd: new Date(P_START + (day + 1) * DAY).toISOString(),
    BillingPeriodStart: new Date(P_START).toISOString(),
    BillingPeriodEnd: new Date(P_END).toISOString(),
  })
}
const pro = (days: number) => Array.from({ length: days }, (_, d) => row(d, 'Pro', 'Purchase', 20 / 30, 20 / 30))

describe('aggregateCharges', () => {
  it('строки одной услуги складываются, мусор пропускается, дорогие — первыми', () => {
    const s = aggregateCharges([line('ISR Writes', 300, 'Writes', 0.5), line('Build CPU Minutes', 40, 'minute', 2), line('ISR Writes', 400, 'Writes', 0.7, 0.1), 'не json', '', '{"broken'].join('\n'))
    expect(s.map(x => [x.name, x.quantity, Math.round(x.effective * 100) / 100, x.billed])).toEqual([
      ['Build CPU Minutes', 40, 2, 0],
      ['ISR Writes', 700, 1.2, 0.1],
    ])
  })
  it('подписка и дополнения (Purchase) — не услуги (18.12.2026: подписка шла в «сверх включённого»)', () => {
    const s = aggregateCharges([...pro(3), row(0, 'Observability Plus', 'Purchase', 0), row(1, 'Build CPU Minutes', 'Usage', 3.6, 0, 300, 'minute')].join('\n'))
    expect(s.map(x => x.name)).toEqual(['Build CPU Minutes'])
  })
  it('строка без категории (прежняя форма): тариф узнаётся по имени', () => {
    expect(aggregateCharges([line('Pro', 0, 'USD', 20, 20), line('ISR Writes', 1, 'Writes', 1)].join('\n')).map(x => x.name)).toEqual(['ISR Writes'])
  })
})

describe('период', () => {
  const now = new Date('2026-12-18T16:30:00Z')
  it('у команды — её расчётный период (у Pro — с дня подключения тарифа, а не с 1-го)', () => {
    const p = billingPeriod({ billing: { plan: 'pro', period: { start: P_START, end: P_END } } }, now)
    expect([p.start.toISOString(), p.end?.toISOString(), p.plan]).toEqual(['2026-11-20T08:00:00.000Z', '2026-12-20T08:00:00.000Z', 'pro'])
  })
  it('периода нет или он уже кончился — календарный месяц по Лос-Анджелесу', () => {
    for (const team of [null, {}, { billing: { plan: 'pro' } }, { billing: { period: { start: 'x', end: null } } }, { billing: { plan: 'pro', period: { start: P_START - 30 * DAY, end: P_START } } }]) {
      const p = billingPeriod(team, now)
      expect([p.start.toISOString(), p.end?.toISOString()]).toEqual(['2026-12-01T08:00:00.000Z', '2027-01-01T08:00:00.000Z'])
    }
  })
  it('месяц Vercel начинается в полночь по Лос-Анджелесу: летом UTC−7, зимой UTC−8', () => {
    // 1 ноября 2026 летнее время кончается в 2 ночи — полночь ещё по UTC−7, как у CLI Vercel
    expect(billingMonthStart(new Date('2026-11-21T15:00:00Z')).toISOString()).toBe('2026-11-01T07:00:00.000Z')
    expect(billingMonthStart(new Date('2027-01-15T00:00:00Z')).toISOString()).toBe('2027-01-01T08:00:00.000Z')
    expect(billingMonthStart(new Date('2026-07-10T00:00:00Z')).toISOString()).toBe('2026-07-01T07:00:00.000Z')
    // 1 декабря 05:00 UTC — в Лос-Анджелесе ещё 30 ноября
    expect(billingMonthStart(new Date('2026-12-01T05:00:00Z')).toISOString()).toBe('2026-11-01T07:00:00.000Z')
  })
})

describe('прогноз к концу периода', () => {
  const start = new Date(P_START)
  const end = new Date(P_END)
  it('по темпу до конца данных, а не до «сейчас»: свежие сутки Vercel отдаёт назавтра', () => {
    expect(forecastPeriod(10, start, end, new Date(P_START + 10 * DAY))).toBe(30)
  })
  it('меньше суток данных или конец периода неизвестен — рано', () => {
    expect(forecastPeriod(3, start, end, new Date(P_START + 20 * 3_600_000))).toBeNull()
    expect(forecastPeriod(3, start, null, new Date(P_START + 10 * DAY))).toBeNull()
  })
  it('период закрыт — прогноз равен расходу', () => {
    expect(forecastPeriod(17.5, start, end, end)).toBe(17.5)
  })
})

describe('usageSummary — случай владельца 18.12.2026', () => {
  const period = { start: new Date(P_START), end: new Date(P_END), plan: 'pro' }
  const now = new Date('2026-12-18T16:35:00Z')
  // 28 суток: подписка 28 × $20/30 = $18,67 в счёт; услуги $16,70 в пределах включённого, BilledCost — шум float
  const jsonl = [
    ...pro(28),
    row(0, 'Flat Rate CDN 1M', 'Purchase', 0),
    row(3, 'Build CPU Minutes', 'Usage', 14.06, 0, 2340, 'minute'),
    row(10, 'Fluid Provisioned Memory', 'Usage', 0.52, 3.5e-11, 300, 'gigabyte-hour'),
    row(27, 'ISR Writes', 'Usage', 2.12, 1e-18, 900000, 'Writes'),
  ].join('\n')
  it('сверх включённого — $0: подписка — не перерасход', () => {
    const s = usageSummary(jsonl, period, now)
    expect(s.billed).toBe(0)
    expect(s.effective).toBe(16.7)
    expect(s.included).toBe(20)
    expect(s.services.map(x => x.name)).toEqual(['Build CPU Minutes', 'ISR Writes', 'Fluid Provisioned Memory'])
  })
  it('период и данные — у Vercel; прогноз к концу периода — по 28 суткам данных', () => {
    const s = usageSummary(jsonl, period, now)
    expect([s.periodStart, s.periodEnd, s.dataUntil]).toEqual(['2026-11-20T08:00:00.000Z', '2026-12-20T08:00:00.000Z', '2026-12-18T08:00:00.000Z'])
    expect(s.forecast).toBe(17.89)
  })
  it('услуги вышли за включённое — в «сверх» только они', () => {
    const s = usageSummary([...pro(28), row(27, 'ISR Writes', 'Usage', 6, 1.5, 2e6, 'Writes')].join('\n'), period, now)
    expect(s.billed).toBe(1.5)
  })
  it('расхода ещё нет: нули, дат данных нет; включённое — по тарифу команды', () => {
    const s = usageSummary(null, { ...period, start: new Date('2026-12-18T08:00:00Z') }, now)
    expect([s.effective, s.billed, s.dataUntil, s.included, s.forecast, s.services]).toEqual([0, 0, null, 20, null, []])
  })
  it('тариф неизвестен — включённое не придумываем, но строка подписки Pro его выдаёт', () => {
    expect(usageSummary(row(0, 'ISR Writes', 'Usage', 1), { ...period, plan: null }, now).included).toBeNull()
    expect(usageSummary([...pro(1), row(0, 'ISR Writes', 'Usage', 1)].join('\n'), { ...period, plan: null }, now).included).toBe(20)
  })
})

function usage(over: Partial<VercelUsage>): VercelUsage {
  return { periodStart: '', periodEnd: null, dataUntil: null, services: [], effective: 0, billed: 0, included: 20, forecast: null, deploys: [], ...over }
}

describe('vercelHints', () => {
  it('сверх включённого — предупреждение', () => {
    expect(vercelHints(usage({ billed: 3.456 }))[0]).toEqual({ level: 'warn', text: 'Сверх включённого в Pro уже $3,46 — это придёт в счёт в конце периода.' })
  })
  it('главная статья от 40% — по-русски и с советом', () => {
    const services = aggregateCharges([line('Pro', 0, 'USD', 20), line('ISR Writes', 2e6, 'Writes', 6), line('Fluid Active CPU', 3, 'hour', 3)].join('\n'))
    const h = vercelHints(usage({ services }))
    expect(h).toHaveLength(1)
    expect(h[0]!.text).toMatch(/^Пересборки кеша страниц — 67% расхода \(\$6\)\. Страницы пересобираются часто/)
  })
  it('меньше доллара — не советуем', () => {
    expect(vercelHints(usage({ services: aggregateCharges(line('ISR Writes', 700, 'Writes', 0.003)) }))).toEqual([])
  })
  it('упавшие сборки', () => {
    const h = vercelHints(usage({ deploys: [
      { target: 'preview', state: 'ERROR', createdAt: '', branch: 'dev', message: null },
      { target: 'production', state: 'ERROR', createdAt: '', branch: 'master', message: null },
    ] }))
    expect(h.map(x => x.text)).toEqual([
      'Последняя сборка боевого сайта упала — uhti.kz работает на предыдущей. Причину нужно разобрать до следующей выкатки.',
      'Превью (dev) не собралось — dev.uhti.kz показывает прежнюю сборку.',
    ])
  })
})
