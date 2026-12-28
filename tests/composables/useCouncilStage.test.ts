import type { CouncilStageSource } from '~/composables/admin/useCouncilStage'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, reactive, ref } from 'vue'
import { useCouncilStage } from '~/composables/admin/useCouncilStage'
import { councilSceneDwell } from '~/utils/council'
import { COUNCIL_MOTION } from '~/utils/councilStage'

const AT = '2026-12-22T05:00:00Z'
function msg(id: number, speaker: any, kind: any, addressee: any = null) {
  return { id, speaker, kind, addressee, body: `реплика ${id}`, facts: [], refs: [], at: AT }
}
function concl(id: number, kind: any, votes: string[] = [], status: any = 'open') {
  return { id, kind, status, text: `вывод ${id}`, title: null, why: null, decidedAt: status === 'open' ? null : `2026-12-22T05:${String(id).padStart(2, '0')}:00Z`, meetingId: 1, createdAt: AT, refs: votes.map(speaker => ({ speaker: speaker as any, label: 'x' })) }
}
/** Реплика держится столько, следующая — после */
const DWELL = councilSceneDwell('реплика 1')

function council(status: any, over: Partial<CouncilStageSource> = {}, id = 1): CouncilStageSource {
  return {
    meeting: { id, status, gatheredAt: AT, startedAt: AT, finishedAt: null, summary: null, approvedAt: null } as any,
    messages: [],
    conclusions: [],
    latest: true,
    next: 'host',
    typing: true,
    away: false,
    ...over,
  }
}

let stop: (() => void) | undefined
function play(first: CouncilStageSource | null) {
  const src = ref(first)
  const run = effectScope()
  const stage = run.run(() => reactive(useCouncilStage(() => src.value)))!
  stop = () => run.stop()
  return { stage, set: async (next: CouncilStageSource | null) => {
    src.value = next
    await nextTick()
  } }
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  stop?.()
  vi.useRealTimers()
})

describe('useCouncilStage — ход сцены', () => {
  it('собрался: роботы садятся по одному, один раз за открытие страницы', async () => {
    const { stage, set } = play(council('gathered'))
    expect([stage.phase, stage.seated]).toEqual(['gather', 0])
    vi.advanceTimersByTime(COUNCIL_MOTION.enter * 3)
    expect(stage.seated).toBe(3)
    vi.advanceTimersByTime(COUNCIL_MOTION.enter * 10)
    expect(stage.seated).toBe(7)
    expect(stage.line).toBe('Все за столом')
    // Заглянул в другой собранный совет — второй раз не входят
    await set(council('gathered', {}, 2))
    expect(stage.seated).toBe(7)
  })

  it('ждали за столом, собрали совет — ходили за докладами и снова садятся по одному', async () => {
    const { stage, set } = play(council('cancelled'))
    expect([stage.phase, stage.seated]).toEqual(['idle', 7])
    await set(council('gathered', {}, 2))
    expect([stage.phase, stage.seated]).toEqual(['gather', 0])
    vi.advanceTimersByTime(COUNCIL_MOTION.enter * 2)
    expect([stage.seated, stage.line]).toEqual([2, 'За столом 2 из 7'])
  })

  it('ушли со страницы — сцена ждёт, вернулись — играет с того же места', async () => {
    const note = msg(1, 'host', 'note')
    const { stage, set } = play(council('running', { messages: [note] }))
    // Пока владельца нет, агенты договорили и Главный подвёл итог
    const over = { messages: [note, msg(2, 'seller', 'answer'), msg(3, 'host', 'conclusion')], conclusions: [concl(1, 'action', ['seller'])] }
    await set(council('done', { ...over, away: true }))
    vi.advanceTimersByTime(DWELL * 20)
    expect([stage.phase, stage.shown?.id]).toEqual(['talk', 1])
    await set(council('done', over))
    vi.advanceTimersByTime(1)
    expect([stage.phase, stage.shown?.id]).toEqual(['talk', 2])
    vi.advanceTimersByTime(DWELL)
    expect(stage.phase).toBe('ideas')
  })

  it('вопросы круга написаны разом, но время в стенограмме назад не идёт', () => {
    const at = (m: ReturnType<typeof msg>, time: string) => ({ ...m, at: `2026-12-22T05:${time}Z` })
    const messages = [
      at(msg(1, 'host', 'note'), '01:00'),
      at(msg(2, 'host', 'question', 'seller'), '01:00'),
      at(msg(3, 'host', 'question', 'reader'), '01:00'),
      at(msg(4, 'seller', 'answer'), '03:00'),
      at(msg(5, 'reader', 'answer'), '04:00'),
    ]
    const { stage } = play(council('done', { messages }))
    expect(stage.lines.map(l => [l.id, l.at.slice(14, 19)])).toEqual([[1, '01:00'], [2, '01:00'], [4, '03:00'], [3, '03:00'], [5, '04:00']])
  })

  it('начали, пока рассаживались, — реплики с первой, вопрос перед своим ответом', async () => {
    const { stage, set } = play(council('gathered'))
    vi.advanceTimersByTime(COUNCIL_MOTION.enter * 2)
    const messages = [msg(1, 'host', 'note'), msg(2, 'host', 'question', 'seller'), msg(3, 'host', 'question', 'reader')]
    await set(council('running', { messages, next: 'seller' }))
    expect([stage.phase, stage.shown?.id, stage.speaker]).toEqual(['talk', 1, 'main'])
    expect(stage.lines.map(l => l.id)).toEqual([1])
    // Пока сцена не догнала разговор, «пишет» не показываем
    expect(stage.writing).toBeNull()
    vi.advanceTimersByTime(DWELL)
    expect([stage.shown?.id, stage.writing]).toEqual([2, 'seller'])

    await set(council('running', { messages: [...messages, msg(4, 'seller', 'answer')], next: 'reader' }))
    vi.advanceTimersByTime(DWELL)
    expect([stage.shown?.id, stage.speaker]).toEqual([4, 'seller'])
    vi.advanceTimersByTime(DWELL)
    expect(stage.lines.map(l => l.id)).toEqual([1, 2, 4, 3])
  })

  it('открыли посреди совета — сразу последняя реплика', () => {
    const { stage } = play(council('running', { messages: [msg(1, 'host', 'note'), msg(2, 'host', 'question', 'seller'), msg(3, 'seller', 'answer')] }))
    expect(stage.shown?.id).toBe(3)
    expect(stage.lines).toHaveLength(3)
  })

  it('реплик никто не просит — пауза', async () => {
    const { stage, set } = play(council('running', { messages: [msg(1, 'host', 'note')], typing: false }))
    expect([stage.paused, stage.writing]).toEqual([true, null])
    await set(council('running', { messages: [msg(1, 'host', 'note')] }))
    expect([stage.paused, stage.writing]).toEqual([false, 'host'])
  })

  it('закончился на глазах: идеи, «за», вывод и только потом — слово владельцу', async () => {
    const messages = [msg(1, 'host', 'note')]
    const { stage, set } = play(council('running', { messages }))
    await set(council('done', { messages: [...messages, msg(2, 'host', 'conclusion')], conclusions: [concl(1, 'action', ['seller', 'reader']), concl(2, 'postponed')] }))
    // Прошлая реплика дочитывается, итог ещё не выдаём
    expect(stage.phase).toBe('talk')
    vi.advanceTimersByTime(DWELL)
    expect([stage.phase, stage.step, stage.shown, stage.speaker]).toEqual(['ideas', 0, null, null])
    expect(stage.lines.map(l => l.id)).toEqual([1])
    vi.advanceTimersByTime(COUNCIL_MOTION.sticker * 2 + COUNCIL_MOTION.vote * 2)
    expect(stage.step).toBe(4)
    vi.advanceTimersByTime(COUNCIL_MOTION.ideasHold)
    expect([stage.phase, stage.step, stage.speaker]).toEqual(['agree', 0, null])
    vi.advanceTimersByTime(COUNCIL_MOTION.agree)
    expect([stage.step, stage.speaker, stage.currentId]).toEqual([1, 'main', 2])
    expect(stage.lines.map(l => l.id)).toEqual([1, 2])
    vi.advanceTimersByTime(COUNCIL_MOTION.agreed)
    expect([stage.phase, stage.speaker, stage.currentId]).toEqual(['ask', 'main', null])
  })

  it('открыли законченный — прошлое не проигрывается', () => {
    const messages = [msg(1, 'host', 'note'), msg(2, 'host', 'conclusion')]
    const phaseOf = (over: Partial<CouncilStageSource>, status = 'done') => {
      const { stage } = play(council(status, { messages, ...over }))
      const { phase } = stage
      stop?.()
      return phase
    }
    expect(phaseOf({ conclusions: [concl(1, 'action')] })).toBe('ask')
    // Вопрос владельцу без единого дела — тоже ждёт его
    expect(phaseOf({ conclusions: [concl(1, 'owner')] })).toBe('ask')
    expect(phaseOf({ conclusions: [concl(1, 'action', [], 'done')] })).toBe('closed')
    // Прошлый совет закрыт, даже если дела не отмечены
    expect(phaseOf({ conclusions: [concl(1, 'action')], latest: false })).toBe('closed')
    expect(phaseOf({}, 'postponed')).toBe('postponed')
    // Последний не состоялся — ждут за столом, старый — без сцены
    expect(phaseOf({}, 'cancelled')).toBe('idle')
    expect(phaseOf({ latest: false }, 'cancelled')).toBeNull()
  })

  it('план одобрен — «Работаем», пока есть дела; решены все — закрыт временем последнего', async () => {
    const messages = [msg(1, 'host', 'conclusion')]
    const approved = council('done', { messages, conclusions: [concl(1, 'action', [], 'done'), concl(2, 'action'), concl(3, 'owner')] })
    approved.meeting.approvedAt = '2026-12-22T05:12:00Z'
    const { stage, set } = play(approved)
    expect([stage.phase, stage.at]).toEqual(['work', '2026-12-22T05:12:00Z'])
    // Вопрос владельцу закрытый план не держит
    await set({ ...approved, conclusions: [concl(1, 'action', [], 'done'), concl(2, 'action', [], 'rejected'), concl(3, 'owner')] })
    expect([stage.phase, stage.at]).toEqual(['closed', '2026-12-22T05:02:00Z'])
    // Прошлый совет — всегда закрыт
    await set({ ...approved, latest: false })
    expect(stage.phase).toBe('closed')
  })

  it('перенесён без итога (кончился бюджет) — без идей, сразу последний кадр после реплики', async () => {
    const messages = [msg(1, 'host', 'note'), msg(2, 'host', 'question', 'seller')]
    const { stage, set } = play(council('running', { messages, next: 'seller' }))
    await set(council('postponed', { messages, typing: false }))
    expect(stage.phase).toBe('talk')
    vi.advanceTimersByTime(DWELL)
    expect(stage.phase).toBe('postponed')
    expect(stage.lines.map(l => l.id)).toEqual([1, 2])
  })
})
