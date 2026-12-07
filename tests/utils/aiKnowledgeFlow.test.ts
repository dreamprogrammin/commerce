import type { AkFlowRow } from '../../utils/aiKnowledgeFlow'
import { describe, expect, it } from 'vitest'
import { akFlow, akFreshLevel, akRobotMood, akRobotSay } from '../../utils/aiKnowledgeFlow'

/** «Прокачать ИИ», схема «Как это работает» (7.12.2026): дорога текстов и канистры */

function row(id: number, status: AkFlowRow['status'], decided: string | null = null, verdict: AkFlowRow['result_verdict'] = null): AkFlowRow {
  return { id, status, name: `Товар ${id}`, decided_at: decided, result_verdict: verdict }
}
const opts = { today: 2, perDay: 5, resultsInstalled: true }

describe('akFlow', () => {
  const now = new Date('2026-12-20T06:00:00Z')
  const f = akFlow([
    row(1, 'pending'),
    row(7, 'pending'),
    row(2, 'approved', '2026-12-07T05:00:00Z'),
    row(3, 'approved', '2026-12-01T05:00:00Z'),
    row(4, 'approved', '2026-10-01T05:00:00Z', 'better'),
    row(5, 'approved', '2026-10-02T05:00:00Z', 'same'),
    row(6, 'approved', '2026-10-03T05:00:00Z', 'no-data'),
  ], opts, now)

  it('счётчики: ждут одобрения, одобрено, ждут итога, итоги по видам', () => {
    expect(f.pending).toBe(2)
    expect(f.approved).toBe(5)
    expect(f.waiting).toBe(2)
    expect(f.verdicts).toEqual({ 'better': 1, 'same': 1, 'worse': 0, 'no-data': 1 })
    expect(f.today).toBe(2)
  })
  it('точки: сначала ждущие одобрения (свежие первыми), потом ждущие итога (ближайший первым)', () => {
    expect(f.dots.map(d => `${d.step}:${d.id}`)).toEqual(['review:7', 'review:1', 'wait:3', 'wait:2'])
  })
  it('день в пути — по Алматы, итог — тот же день, что проверит агент', () => {
    const d = f.dots.find(x => x.id === 2)!
    // одобрено 7.12 — итог 9.01, через 33 дня (как resultDueDay)
    expect(d.dueDay).toBe('2027-01-09')
    expect(d.days).toBe(33)
    expect(d.passed).toBe(13)
    expect(f.nextDay).toBe(f.dots.find(x => x.id === 3)!.dueDay)
  })
  it('пусто — нули, итога ещё нет', () => {
    const e = akFlow([], opts, now)
    expect([e.pending, e.approved, e.waiting, e.dots.length, e.nextDay]).toEqual([0, 0, 0, 0, null])
  })
})

describe('akFreshLevel', () => {
  const now = new Date('2026-12-20T06:00:00Z')
  it('полная сразу после налива, за неделю — до четверти, дальше не ниже; не наливали — пусто', () => {
    expect(akFreshLevel('2026-12-20T06:00:00Z', now)).toBe(1)
    expect(akFreshLevel('2026-12-16T12:00:00Z', now)).toBeCloseTo(1 - 0.75 * 3.75 / 7)
    expect(akFreshLevel('2026-12-01T06:00:00Z', now)).toBe(0.25)
    expect(akFreshLevel(null, now)).toBe(0)
  })
})

describe('робот', () => {
  const now = new Date('2026-12-20T06:00:00Z')
  const base = { pouring: false, cleaning: false, aiKey: true, spentUsd: 1.2, budgetUsd: 10, today: 2, perDay: 5, pending: 0, lastBetterAt: null }
  it('настроение: занят делом → не может писать → радость за неделю → ждёт вас → всё на сегодня → готов', () => {
    expect(akRobotMood({ ...base, pouring: true, cleaning: true, aiKey: false }, now)).toBe('drink')
    expect(akRobotMood({ ...base, cleaning: true, aiKey: false }, now)).toBe('clean')
    expect(akRobotMood({ ...base, aiKey: false, pending: 3 }, now)).toBe('sleep')
    expect(akRobotMood({ ...base, spentUsd: 10, pending: 3 }, now)).toBe('sleep')
    expect(akRobotMood({ ...base, pending: 3, lastBetterAt: '2026-12-15T06:00:00Z' }, now)).toBe('happy')
    expect(akRobotMood({ ...base, pending: 3, lastBetterAt: '2026-12-01T06:00:00Z' }, now)).toBe('wait')
    expect(akRobotMood({ ...base, today: 5 }, now)).toBe('sleep')
    expect(akRobotMood(base, now)).toBe('ready')
  })
  it('облачко: настроение, что знает, сколько сделал и потратил', () => {
    const s = { ...base, pending: 3 }
    expect(akRobotSay(s, 'wait', { phrases: 3151, shopping: 191, rules: 1, examples: 2 })).toEqual([
      'Жду вас: 3 черновика на одобрении.',
      `Я знаю ${(3151).toLocaleString('ru-RU')} запрос из Google, 191 товар из «Покупок», 1 ваше правило, 2 образца.`,
      'Сегодня написал 2 из 5, потратил $1,20 из $10,00 за месяц.',
    ])
    expect(akRobotSay({ ...base, today: 5 }, 'sleep', { phrases: 8, shopping: null, rules: 0, examples: 0 })[0]).toBe('Сплю: на сегодня всё — написал 5 из 5. Завтра продолжу.')
    expect(akRobotSay({ ...base, aiKey: false }, 'sleep', { phrases: 8, shopping: null, rules: 0, examples: 0 })[0]).toContain('нет ключа ИИ')
  })
  it('последний итог «поднял» — в дороге', () => {
    const f = akFlow([
      { id: 1, status: 'approved', name: 'А', decided_at: '2026-10-01T05:00:00Z', result_verdict: 'better', result_at: '2026-11-04T05:00:00Z' },
      { id: 2, status: 'approved', name: 'Б', decided_at: '2026-10-05T05:00:00Z', result_verdict: 'better', result_at: '2026-11-08T05:00:00Z' },
      { id: 3, status: 'approved', name: 'В', decided_at: '2026-10-06T05:00:00Z', result_verdict: 'same', result_at: '2026-11-09T05:00:00Z' },
    ], { ...opts, aiKey: false }, now)
    expect(f.lastBetterAt).toBe('2026-11-08T05:00:00Z')
    expect(f.aiKey).toBe(false)
  })
})
