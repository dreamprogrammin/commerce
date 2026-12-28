/**
 * Подбор игрушек по возрасту — `/podbor` (28 декабря 2026).
 *
 * Возраст либо считается по дате рождения ребёнка из «Мои дети», либо выбран
 * кнопкой — целыми годами. Сам отбор и порядок — в базе, функция `pick_toys`:
 * та же, что у «Подобрали для вас» и у напоминаний ко дню рождения.
 */
import { ageGenitive } from './productAge'

export type PickerGender = 'female' | 'male'

/** Выбор кнопками. Годы: 0 — «до года», `LAST_YEARS` — «и старше», `null` — ещё не выбраны. */
export interface PickerChoice {
  years: number | null
  gender: PickerGender | null
}

/** Он же в браузере — с днём выбора: через год ребёнку на год больше. */
export interface SavedChoice extends PickerChoice {
  years: number
  at: string
}

/** За сколько дней до праздника подбор показывает идеи ко дню рождения. */
export const BIRTHDAY_SOON_DAYS = 30

export const LAST_YEARS = 11
export const PICKER_YEARS = Array.from({ length: LAST_YEARS + 1 }, (_, years) => years)

/**
 * Месяцы для `pick_toys` — нижняя граница года: игрушка «от 18 месяцев» не
 * подходит ребёнку, которому только что исполнился год. До года — 6 месяцев:
 * младше у магазина одна погремушка.
 */
export function pickerMonths(years: number): number {
  return years === 0 ? 6 : years * 12
}

/** Подпись под «для»: «до года», «1 года», «4 лет», «11 лет и старше». */
export function pickerAgeFor(years: number): string {
  if (years === 0)
    return 'до года'
  return years === LAST_YEARS ? `${ageGenitive(years * 12)} и старше` : ageGenitive(years * 12)
}

/** Возраст из адреса (`?age=4`): целое от 0 до `LAST_YEARS`, старше — последняя кнопка. */
export function parsePickerYears(value: unknown): number | null {
  return typeof value === 'string' && /^\d{1,2}$/.test(value) ? Math.min(Number(value), LAST_YEARS) : null
}

export function parsePickerGender(value: unknown): PickerGender | null {
  return value === 'female' || value === 'male' ? value : null
}

/** Полных лет между датами. */
function yearsBetween(from: Date, to: Date): number {
  const passed = to.getMonth() - from.getMonth() || to.getDate() - from.getDate()
  return to.getFullYear() - from.getFullYear() - (passed < 0 ? 1 : 0)
}

/** Сохранённый выбор на сегодня; `null` — сохранять было нечего или запись не читается. */
export function savedChoiceNow(saved: SavedChoice | null, now = new Date()): PickerChoice | null {
  const at = new Date(saved?.at ?? Number.NaN)
  if (!saved || !Number.isInteger(saved.years) || saved.years < 0 || Number.isNaN(at.getTime()))
    return null
  return {
    years: Math.min(saved.years + Math.max(0, yearsBetween(at, now)), LAST_YEARS),
    gender: parsePickerGender(saved.gender),
  }
}

/**
 * Ближайший день рождения: через сколько дней (0 — сегодня) и сколько исполнится.
 * Кто родился 29 февраля, в обычный год празднует 28-го — как в базе
 * (`check_birthday_notifications`).
 */
export function nextBirthday(birthDate: string, now = new Date()): { days: number, years: number } | null {
  const [year, month, day] = birthDate.slice(0, 10).split('-').map(Number)
  if (!year || !month || !day)
    return null
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const inYear = (y: number) => {
    const date = new Date(y, month - 1, day)
    return date.getMonth() === month - 1 ? date : new Date(y, month, 0)
  }
  const thisYear = inYear(today.getFullYear())
  const date = thisYear < today ? inYear(today.getFullYear() + 1) : thisYear
  const years = date.getFullYear() - year
  return years > 0 ? { days: Math.round((date.getTime() - today.getTime()) / 86_400_000), years } : null
}
