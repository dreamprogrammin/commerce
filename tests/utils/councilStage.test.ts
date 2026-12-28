import { describe, expect, it } from 'vitest'
import { afterHostTalk, COUNCIL_ASKABLE, COUNCIL_SPEAKER_NAME } from '~/utils/council'
import { COUNCIL_ENTER_ORDER, COUNCIL_SCENE, councilRowFont } from '~/utils/councilScene'
import { councilAsked, councilClock, councilIdeas, councilIdeaSteps, councilOwnerLine, councilSeatOf, councilStageLine, councilStations, councilTopic } from '~/utils/councilStage'

const now = new Date('2026-12-22T08:00:00Z')
const today = '2026-12-22T05:00:00Z'
function concl(id: number, kind: any, refs: string[] = [], status: any = 'open') {
  return { id, kind, status, text: `вывод ${id}`, title: null as string | null, decidedAt: null as string | null, refs: refs.map(speaker => ({ speaker: speaker as any, label: 'x' })) }
}
function line(phase: any, over: Record<string, any> = {}) {
  return councilStageLine({ phase, seated: 7, note: null, conclusions: [], meeting: { summary: null, gatheredAt: today }, ...over }, now)
}

describe('ведёт Главный — отдельного Ведущего нет', () => {
  it('host и main — один робот с одним именем', () => {
    expect(councilSeatOf('host')).toBe('main')
    expect(councilSeatOf('seller')).toBe('seller')
    expect(COUNCIL_SPEAKER_NAME.host).toBe(COUNCIL_SPEAKER_NAME.main)
    expect(councilAsked({ speaker: 'host', addressee: 'seller' })).toBe('Продавец')
    // Старый протокол: ведущий спросил Главного — не «Главный → Главный»
    expect(councilAsked({ speaker: 'host', addressee: 'main' })).toBeNull()
  })
  it('сам себя не спрашивает', () => {
    expect(COUNCIL_ASKABLE).not.toContain('main')
    const s = { round: 0, turns: 0, queue: [], concluding: false, costUsd: 0 }
    expect(afterHostTalk(s, [{ to: 'main', question: 'Что видит Google?' }])).toMatchObject({ queue: [], concluding: true })
  })
  it('у каждого места за столом есть точка, облачко и очередь входить', () => {
    for (const scene of Object.values(COUNCIL_SCENE)) {
      expect(Object.keys(scene.seat).sort()).toEqual([...COUNCIL_ENTER_ORDER].sort())
      expect(Object.keys(scene.bubble).sort()).toEqual([...COUNCIL_ENTER_ORDER].sort())
    }
  })
})

describe('councilIdeas — выводы стикерами', () => {
  it('сначала дела, потом перенесённые; «за» — разные роботы, чьи факты под выводом', () => {
    const ideas = councilIdeas([concl(1, 'postponed'), concl(2, 'action', ['counter', 'reader', 'counter']), concl(3, 'owner')])
    expect(ideas.map(i => [i.id, i.by, i.votes, i.good])).toEqual([
      [2, 'counter', ['counter', 'reader'], true],
      [1, null, [], false],
    ])
    expect(councilIdeaSteps(ideas)).toBe(4)
  })
  it('на стикере — заголовок, если модель его дала', () => {
    expect(councilIdeas([{ ...concl(1, 'action'), title: 'Завести роботов' }, concl(2, 'action')]).map(i => i.text)).toEqual(['Завести роботов', 'вывод 2'])
  })
  it('на столе не больше пяти', () => {
    expect(councilIdeas(Array.from({ length: 8 }, (_, i) => concl(i, 'action')))).toHaveLength(5)
  })
})

describe('councilRowFont — строка плана на столе', () => {
  const { phone, desk } = COUNCIL_SCENE
  it('короткому заголовку — кегль сцены', () => {
    expect(councilRowFont('Снизить цену', phone, 41)).toBe(phone.plan.font)
    expect(councilRowFont('Завести 6 конструкторов', desk, 60)).toBe(desk.plan.font)
  })
  it('заголовок в 23–24 знака на телефоне чуть мельче — входит целиком', () => {
    const font = councilRowFont('Завести 6 конструкторов', phone, 41)
    expect(font).toBeLessThan(phone.plan.font)
    expect(font).toBeGreaterThan(phone.plan.font - 1)
  })
  it('длинная фраза из старого вывода не мельчает — её обрежет многоточие', () => {
    expect(councilRowFont('Переписать описание раздела под частые запросы', phone, 41)).toBe(phone.plan.font)
  })
})

describe('строка рядом с пилюлей', () => {
  it('сбор', () => {
    expect(line('gather', { seated: 0 })).toBe('За столом 1 из 7')
    expect(line('gather', { seated: 4 })).toBe('За столом 4 из 7')
    expect(line('gather')).toBe('Все за столом')
  })
  it('разговор — первая фраза заметки Главного', () => {
    expect(line('talk')).toBe('Главный читает доклады')
    expect(line('talk', { note: 'Спрос на роботов вырос на 3.5%. Проверим остатки?' })).toBe('Спрос на роботов вырос на 3.5%.')
    expect(councilTopic('Без точки')).toBe('Без точки')
  })
  it('дела склоняются; «на сегодня» — только у сегодняшнего', () => {
    const conclusions = [concl(1, 'action'), concl(2, 'action', [], 'done'), concl(3, 'action'), concl(4, 'owner')]
    expect(line('agree', { conclusions })).toBe('Договорились: 3 дела на сегодня')
    expect(line('ask', { conclusions })).toBe('Нужно ваше решение: 2 дела на сегодня')
    expect(line('ask', { conclusions: [concl(4, 'owner')] })).toBe('Нужно ваше решение')
    expect(line('ask', { conclusions: [concl(1, 'action')], meeting: { summary: null, gatheredAt: '2026-12-20T05:00:00Z' } })).toBe('Нужно ваше решение: 1 дело')
  })
  it('закрыт: отклонённые не считаются', () => {
    expect(line('closed', { conclusions: [concl(1, 'action', [], 'done'), concl(2, 'action'), concl(3, 'action', [], 'rejected')] })).toBe('Готово 1 из 2')
    expect(line('closed', { conclusions: [concl(1, 'action', [], 'rejected')] })).toBe('Сегодня ничего не меняем')
  })
  it('перенесён — причина из итога', () => {
    expect(line('postponed', { meeting: { summary: 'Перенесено: нет данных о сезоне', gatheredAt: today } })).toBe('Нет данных о сезоне')
  })
})

describe('councilClock — время показанного момента по Алматы', () => {
  it('сегодня — часы, раньше — с датой', () => {
    expect(councilClock('2026-12-22T05:03:00Z', now)).toBe('10:03')
    expect(councilClock('2026-12-18T05:03:00Z', now)).toBe('18 декабря, 10:03')
  })
})

describe('план дня', () => {
  const act = (id: number, status: any, decidedAt: string | null = null) => ({ ...concl(id, 'action', [], status), decidedAt })
  const at = '2026-12-22T05:12:00Z'
  it('строка «Вы» в стенограмме', () => {
    expect(councilOwnerLine({ approvedAt: null }, [act(1, 'open')])).toBeNull()
    expect(councilOwnerLine({ approvedAt: at }, [act(1, 'open'), act(2, 'open')])).toEqual({ at, text: 'Одобрили план' })
    expect(councilOwnerLine({ approvedAt: at }, [act(1, 'open'), act(2, 'rejected', at)])).toEqual({ at, text: 'Одобрили план: 1 из 2' })
    // «Не то» уже после одобрения — одобряли вместе с ним
    expect(councilOwnerLine({ approvedAt: at }, [act(1, 'open'), act(2, 'rejected', '2026-12-22T06:00:00Z')])?.text).toBe('Одобрили план')
    expect(councilOwnerLine({ approvedAt: null }, [act(1, 'rejected', at), act(2, 'rejected', '2026-12-22T05:11:00Z')])).toEqual({ at, text: 'Сегодня ничего не делаем' })
    expect(councilOwnerLine({ approvedAt: null }, [concl(1, 'owner')])).toBeNull()
  })
  it('строка у пилюли считает без снятых', () => {
    expect(line('work', { conclusions: [act(1, 'done'), act(2, 'open'), act(3, 'rejected')] })).toBe('Вы одобрили план. Готово 1 из 2')
  })
  it('рабочие столы — настоящее дело робота', () => {
    const s = councilStations([
      { id: 'counter', mood: 'count', label: 'считает', failed: false },
      { id: 'checker', mood: 'happy', label: 'радуется', failed: false },
      { id: 'reader', mood: 'wait', label: 'ждёт канал', failed: true },
      { id: 'assessor', mood: 'sleep', label: 'спит', failed: false },
    ])
    expect(s.counter).toEqual({ text: 'Считает', state: 'busy', failed: false })
    expect(s.checker.state).toBe('ok')
    expect(s.reader).toEqual({ text: 'Ждёт канал', state: 'idle', failed: true })
    expect(s.assessor.text).toBe('Ждёт задач')
    expect(s.describer.text).toBe('Ждёт задач')
    expect(s.seller).toEqual({ text: 'Следит за корзинами', state: 'idle', failed: false })
  })
})
