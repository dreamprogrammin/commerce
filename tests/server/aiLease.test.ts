import type { SupabaseClient } from '@supabase/supabase-js'
import type { AiLeaseRow } from '../../server/utils/aiLease'
import { describe, expect, it, vi } from 'vitest'
import { aiLeased, aiLeaseHeld, AK_CLEAN_LEASE, AK_POUR_LEASE, akWork, MC_POUR_LEASE } from '../../server/utils/aiLease'

/*
 * Аренды агента «Прокачать ИИ» (8.12.2026): налив Search Console, налив
 * Merchant и чистка — по одному за раз на все вкладки. Атомарность даёт
 * Postgres (UPDATE с условием на строке); здесь — что вокруг неё: занято —
 * работа не начата, упала — аренда всё равно отпущена, пульс читает строки.
 */

vi.stubGlobal('createError', (e: { message: string }) => new Error(e.message))

/** ai_settings в памяти: upsert без дублей, UPDATE с фильтрами eq / lt по строкам */
function fakeDb() {
  const rows = new Map<string, { value: any, updated_at: string }>()
  const from = () => ({
    upsert: async (row: { key: string, value: unknown, updated_at: string }) => {
      if (!rows.has(row.key))
        rows.set(row.key, { value: row.value, updated_at: row.updated_at })
      return { error: null }
    },
    update: (patch: { value: unknown, updated_at: string }) => {
      const tests: ((key: string, r: { value: any, updated_at: string }) => boolean)[] = []
      const apply = () => {
        const hit = [...rows].filter(([k, r]) => tests.every(t => t(k, r))).map(([k]) => k)
        for (const k of hit)
          rows.set(k, { ...patch })
        return hit
      }
      const q = {
        eq(col: string, v: string) {
          tests.push((k, r) => col === 'key' ? k === v : (r.value?.token ?? null) === v)
          return q
        },
        lt(_col: string, v: string) {
          tests.push((_k, r) => r.updated_at < v)
          return q
        },
        select: async () => ({ data: apply().map(key => ({ key })), error: null }),
        then: (resolve: (r: { error: null }) => void) => resolve((apply(), { error: null })),
      }
      return q
    },
  })
  return { db: { from } as unknown as SupabaseClient, rows }
}

const now = new Date('2026-12-08T10:00:00Z')
const row = (key: string, value: AiLeaseRow['value'], updatedAt: string): AiLeaseRow => ({ key, value, updated_at: updatedAt })

describe('работа под арендой', () => {
  it('вторая, пока идёт первая, — busy, её работа не начинается', async () => {
    const { db } = fakeDb()
    let release!: () => void
    const first = aiLeased(db, AK_POUR_LEASE, () => new Promise<string>(r => (release = () => r('налито'))))
    await vi.waitFor(() => expect(release).toBeTypeOf('function'))
    const work = vi.fn(async () => 'налито ещё раз')
    expect(await aiLeased(db, AK_POUR_LEASE, work)).toBe('busy')
    expect(work).not.toHaveBeenCalled()
    release()
    expect(await first).toBe('налито')
    // Первая кончилась — аренда свободна
    expect(await aiLeased(db, AK_POUR_LEASE, work)).toBe('налито ещё раз')
  })

  it('аренды разные — налив Search Console не мешает Merchant и чистке', async () => {
    const { db } = fakeDb()
    let release!: () => void
    const first = aiLeased(db, AK_POUR_LEASE, () => new Promise<void>(r => (release = r)))
    await vi.waitFor(() => expect(release).toBeTypeOf('function'))
    expect(await aiLeased(db, MC_POUR_LEASE, async () => 'merchant')).toBe('merchant')
    expect(await aiLeased(db, AK_CLEAN_LEASE, async () => 'чистка')).toBe('чистка')
    release()
    await first
  })

  it('работа упала — аренда отпущена, следующая идёт', async () => {
    const { db, rows } = fakeDb()
    await expect(aiLeased(db, AK_CLEAN_LEASE, async () => {
      throw new Error('модель не ответила')
    })).rejects.toThrow('модель не ответила')
    expect(rows.get(AK_CLEAN_LEASE.key)?.value.token).toBeNull()
    expect(await aiLeased(db, AK_CLEAN_LEASE, async () => 'ок')).toBe('ок')
  })

  it('отпущенная — с временем конца: по нему другие вкладки видят, что знания обновились', async () => {
    const { db, rows } = fakeDb()
    await aiLeased(db, AK_POUR_LEASE, async () => null)
    const at = rows.get(AK_POUR_LEASE.key)?.value.at
    expect(Date.parse(at)).toBeGreaterThan(Date.now() - 5000)
  })

  it('чужая просроченная (упавший процесс) — занимается снова', async () => {
    const { db, rows } = fakeDb()
    rows.set(AK_POUR_LEASE.key, { value: { token: 'упал' }, updated_at: new Date(Date.now() - AK_POUR_LEASE.ms - 1000).toISOString() })
    expect(await aiLeased(db, AK_POUR_LEASE, async () => 'налито')).toBe('налито')
  })
})

describe('пульс: идёт ли налив и чистка, когда кончились', () => {
  it('занята — пока не истёк срок', () => {
    const held = row(AK_POUR_LEASE.key, { token: 't' }, new Date(now.getTime() - 60_000).toISOString())
    expect(aiLeaseHeld(held, AK_POUR_LEASE, now)).toBe(true)
    expect(aiLeaseHeld({ ...held, updated_at: new Date(now.getTime() - AK_POUR_LEASE.ms - 1).toISOString() }, AK_POUR_LEASE, now)).toBe(false)
    expect(aiLeaseHeld(row(AK_POUR_LEASE.key, { token: null, at: '2026-12-08T09:00:00.000Z' }, '1970-01-01T00:00:00Z'), AK_POUR_LEASE, now)).toBe(false)
    expect(aiLeaseHeld(undefined, AK_POUR_LEASE, now)).toBe(false)
  })

  it('налив — любой из двух; чистка — своя; конец — самый поздний из отпущенных', () => {
    const recent = new Date(now.getTime() - 10_000).toISOString()
    expect(akWork([
      row(MC_POUR_LEASE.key, { token: 't' }, recent),
      row(AK_POUR_LEASE.key, { token: null, at: '2026-12-08T09:00:00.000Z' }, '1970-01-01T00:00:00Z'),
      row(AK_CLEAN_LEASE.key, { token: null, at: '2026-12-08T09:30:00.000Z' }, '1970-01-01T00:00:00Z'),
      // Черновик — не налив и не чистка: его время не в счёт
      row('ai_agent_draft_lease', { token: null, at: '2026-12-08T09:59:00.000Z' }, '1970-01-01T00:00:00Z'),
    ], now)).toEqual({ pouring: true, cleaning: false, doneAt: '2026-12-08T09:30:00.000Z' })
    expect(akWork([row(AK_CLEAN_LEASE.key, { token: 't' }, recent)], now)).toEqual({ pouring: false, cleaning: true, doneAt: null })
    expect(akWork([], now)).toEqual({ pouring: false, cleaning: false, doneAt: null })
  })
})
