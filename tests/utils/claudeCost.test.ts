import { describe, expect, it } from 'vitest'
import { centsToUsd, claudeModelLabel, costByDay, costByModel, hourFloorUtc, keyExpiry, keyExpiryInput, looksLikeAdminKey, monthStartUtc } from '~/utils/claudeCost'

function row(day: string, model: string | null, amount: string) {
  return {
    starting_at: `${day}T00:00:00Z`,
    ending_at: `${day}T23:59:59Z`,
    group: { model },
    cost: { amount, currency: 'USD' },
  }
}

describe('claudeCost', () => {
  it('центы строкой → доллары, как в примере Anthropic', () => {
    expect(centsToUsd('41280.000000')).toBe(412.8)
    expect(centsToUsd(null)).toBe(0)
    expect(centsToUsd('мусор')).toBe(0)
  })

  it('месяц и час — по UTC', () => {
    const now = new Date('2026-12-21T17:42:10Z')
    expect(monthStartUtc(now).toISOString()).toBe('2026-12-01T00:00:00.000Z')
    expect(hourFloorUtc(now).toISOString()).toBe('2026-12-21T17:00:00.000Z')
    // В Алматы уже 1 января, по UTC ещё декабрь
    expect(monthStartUtc(new Date('2026-12-31T20:00:00Z')).toISOString()).toBe('2026-12-01T00:00:00.000Z')
  })

  it('по моделям: складывает, дорогие первыми, без нулей', () => {
    const m = costByModel([
      row('2026-12-01', 'claude-haiku-5-5', '12.000000'),
      row('2026-12-01', 'claude-opus-5-5', '350.000000'),
      row('2026-12-02', 'claude-opus-5-5', '150.000000'),
      row('2026-12-02', 'claude-sonnet-5-5', '0.100000'),
      row('2026-12-02', null, '20.000000'),
    ])
    expect(m).toEqual([
      { model: 'claude-opus-5-5', usd: 5 },
      { model: 'другое', usd: 0.2 },
      { model: 'claude-haiku-5-5', usd: 0.12 },
    ])
  })

  it('по дням: по порядку, строки одного дня складываются', () => {
    expect(costByDay([
      row('2026-12-03', null, '100.000000'),
      row('2026-12-01', null, '50.000000'),
      row('2026-12-03', null, '25.000000'),
    ])).toEqual([{ day: '2026-12-01', usd: 0.5 }, { day: '2026-12-03', usd: 1.25 }])
  })

  it('имя модели по-человечески', () => {
    expect(claudeModelLabel('claude-opus-5-5')).toBe('Opus 5.5')
    expect(claudeModelLabel('claude-fable-5-2')).toBe('Fable 5.2')
    expect(claudeModelLabel('claude-opus-5')).toBe('Opus 5')
    expect(claudeModelLabel('claude-haiku-4-5-20251001')).toBe('Haiku 4.5')
    expect(claudeModelLabel('другое')).toBe('другое')
  })

  it('ключ администратора — только sk-ant-admin', () => {
    expect(looksLikeAdminKey(`sk-ant-admin01-${'a'.repeat(40)}`)).toBe(true)
    expect(looksLikeAdminKey(`sk-ant-api03-${'a'.repeat(40)}`)).toBe(false)
    expect(looksLikeAdminKey(`sk-ant-admin01- ${'a'.repeat(40)}`)).toBe(false)
    expect(looksLikeAdminKey(`sk-ant-admin01-${'a'.repeat(400)}`)).toBe(false)
  })
})

describe('срок ключа', () => {
  it('ввод: пусто — без срока, мусор и несуществующая дата — ошибка', () => {
    expect(keyExpiryInput('')).toEqual({ ok: true, date: null })
    expect(keyExpiryInput(null)).toEqual({ ok: true, date: null })
    expect(keyExpiryInput('2027-12-21')).toEqual({ ok: true, date: '2027-12-21' })
    expect(keyExpiryInput('21.12.2027').ok).toBe(false)
    expect(keyExpiryInput('2027-02-30').ok).toBe(false)
    expect(keyExpiryInput(42).ok).toBe(false)
  })

  it('дни по Алматы и подсветка: 14 — жёлтым, 7 — красным', () => {
    // 21.12 19:30 UTC — в Алматы уже 22.12
    const now = new Date('2026-12-21T19:30:00Z')
    expect(keyExpiry('2027-12-22', now)).toEqual({ days: 365, level: 'ok' })
    expect(keyExpiry('2027-01-05', now)).toEqual({ days: 14, level: 'soon' })
    expect(keyExpiry('2026-12-29', now)).toEqual({ days: 7, level: 'urgent' })
    expect(keyExpiry('2026-12-22', now)).toEqual({ days: 0, level: 'urgent' })
    expect(keyExpiry('2026-12-21', now)).toEqual({ days: -1, level: 'expired' })
    expect(keyExpiry(null, now)).toBeNull()
  })
})
