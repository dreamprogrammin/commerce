import type { CouncilConclusion, CouncilMeeting, CouncilMessage, CouncilSeatId, CouncilSpeaker } from './council'
import { COUNCIL_SEATS, COUNCIL_SPEAKER_NAME } from './council'
import { plural } from './restockOrder'

/**
 * Кадры сцены «Совета» (22.12.2026, дизайн Claude Design): что за кадр, что в
 * пилюле и строке рядом, какие идеи легли на стол. Когда какой кадр — считает
 * composables/admin/useCouncilStage.ts, раскладка — utils/councilScene.ts.
 *
 * gather — собрался и ждёт; talk — говорят; ideas — идеи стикерами; agree —
 * договорились; ask — Главный говорит владельцу; closed и postponed — всё.
 * «Работа» из дизайна появится вместе с кнопкой «Одобрить»: нужна миграция.
 */
export type CouncilPhase = 'gather' | 'talk' | 'ideas' | 'agree' | 'ask' | 'closed' | 'postponed'

/** Ведёт совет Главный: его слова ведущего в базе — host, за столом это один робот */
export const councilSeatOf = (who: CouncilSpeaker): CouncilSeatId => (who === 'host' ? 'main' : who)
/** Кого спросили. В старых протоколах ведущий спрашивал и Главного — теперь это он сам */
export function councilAsked(m: Pick<CouncilMessage, 'speaker' | 'addressee'>): string | null {
  return m.addressee && m.addressee !== councilSeatOf(m.speaker) ? COUNCIL_SPEAKER_NAME[m.addressee] : null
}

/** Шаги сцены, мс: робот садится, стикер ложится, «за» прибавляется, пауза, план складывается, «Договорились» */
export const COUNCIL_MOTION = { enter: 1000, sticker: 750, vote: 430, ideasHold: 2200, agree: 900, agreed: 3200 }

/** Стикеров на столе — до пяти, строк плана — три, остальное «ещё N» */
export const COUNCIL_STICKERS = 5
export const COUNCIL_PLAN_ROWS = 3

export interface CouncilIdea {
  id: number
  text: string
  /** Чей факт первый — тот и предложил; у перенесённой темы фактов нет */
  by: CouncilSeatId | null
  /** Кто «за»: чьи факты под выводом. Отдельного голосования в разговоре нет */
  votes: CouncilSeatId[]
  /** Дело; false — тема, которую перенесли */
  good: boolean
}

/** Выводы → стикеры на столе: сначала дела, потом перенесённые темы */
export function councilIdeas(conclusions: Pick<CouncilConclusion, 'id' | 'kind' | 'text' | 'refs'>[]): CouncilIdea[] {
  const of = (kind: CouncilConclusion['kind']) => conclusions.filter(c => c.kind === kind)
  return [...of('action'), ...of('postponed')].slice(0, COUNCIL_STICKERS).map(c => ({
    id: c.id,
    text: c.text,
    by: c.refs[0]?.speaker ?? null,
    votes: [...new Set(c.refs.map(r => r.speaker))],
    good: c.kind === 'action',
  }))
}

/** Сколько шагов в кадре идей: все стикеры, потом все «за» */
export const councilIdeaSteps = (ideas: CouncilIdea[]) => ideas.length + Math.max(0, ...ideas.map(i => i.votes.length))

/** Пилюля статуса: цвета из дизайна, состояние — всегда словами */
const BLUE = { text: 'Совет идёт', bg: '#E3EEFE', ink: '#1A5BBB', dot: '#2F80ED' }
const GREY = { bg: '#E9EDF3', ink: '#4E5C74', dot: '#8B98AD' }
const AMBER = { bg: '#FFF1D2', ink: '#7A4A00', dot: '#F2A100' }
export const COUNCIL_PILL: Record<CouncilPhase | 'paused', { text: string, bg: string, ink: string, dot: string }> = {
  gather: { text: 'Совет собирается', ...AMBER },
  talk: BLUE,
  ideas: BLUE,
  agree: BLUE,
  paused: { text: 'Совет на паузе', ...AMBER },
  ask: { text: 'Совет ждёт вас', bg: '#FFE6D3', ink: '#9A3B00', dot: '#F2742B' },
  closed: { text: 'Совет закрыт', ...GREY },
  postponed: { text: 'Совет перенесён', ...GREY },
}

const TIME = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Almaty', hour: '2-digit', minute: '2-digit' })
const DAY = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Almaty', day: 'numeric', month: 'long' })
const DATE = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Almaty' })
export const councilIsToday = (iso: string, now = new Date()) => DATE.format(new Date(iso)) === DATE.format(now)
/** «10:03» по Алматы; не сегодня — с датой: «18 декабря, 10:03» */
export function councilClock(iso: string, now = new Date()): string {
  const at = new Date(iso)
  return councilIsToday(iso, now) ? TIME.format(at) : `${DAY.format(at)}, ${TIME.format(at)}`
}

/** О чём говорят: первая фраза заметки Главного */
export function councilTopic(note: string): string {
  const text = note.trim()
  return /^.+?[.!?…](?=\s|$)/s.exec(text)?.[0] ?? text
}

const things = (n: number) => `${n} ${plural(n, 'дело', 'дела', 'дел')}`

/** Строка рядом с пилюлей */
export function councilStageLine(s: {
  phase: CouncilPhase
  seated: number
  /** Последняя прозвучавшая заметка Главного */
  note: string | null
  conclusions: Pick<CouncilConclusion, 'kind' | 'status'>[]
  meeting: Pick<CouncilMeeting, 'summary' | 'gatheredAt'>
}, now = new Date()): string {
  const actions = s.conclusions.filter(c => c.kind === 'action')
  const today = councilIsToday(s.meeting.gatheredAt, now) ? ' на сегодня' : ''
  switch (s.phase) {
    case 'gather':
      return s.seated < COUNCIL_SEATS.length ? `За столом ${Math.max(1, s.seated)} из ${COUNCIL_SEATS.length}` : 'Все за столом'
    case 'talk':
      return s.note ? councilTopic(s.note) : 'Главный читает доклады'
    case 'ideas':
      return 'Предлагаем идеи и голосуем'
    case 'agree':
      return `Договорились: ${things(actions.length)}${today}`
    case 'ask': {
      const open = actions.filter(a => a.status === 'open').length
      return open ? `Нужно ваше решение: ${things(open)}${today}` : 'Нужно ваше решение'
    }
    case 'postponed': {
      const why = (s.meeting.summary ?? '').replace(/^Перенесено:\s*/, '')
      return why.charAt(0).toUpperCase() + why.slice(1)
    }
    case 'closed': {
      const kept = actions.filter(a => a.status !== 'rejected')
      return kept.length ? `Готово ${kept.filter(a => a.status === 'done').length} из ${kept.length}` : today ? 'Сегодня ничего не меняем' : 'Решили ничего не менять'
    }
  }
}
