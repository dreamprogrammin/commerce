import type { SavedChoice } from '@/utils/toyPicker'
import { describe, expect, it } from 'vitest'
import { nextBirthday, parsePickerGender, parsePickerYears, PICKER_YEARS, pickerAgeFor, pickerMonths, savedChoiceNow } from '@/utils/toyPicker'

const day = (iso: string) => new Date(`${iso}T12:00:00`)

describe('кнопки возраста', () => {
  it('двенадцать: до года, 1–10 и 11+', () => {
    expect(PICKER_YEARS).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
  })

  it('берут нижнюю границу года: «от 18 месяцев» годовалому не предложат', () => {
    expect([0, 1, 4, 11].map(pickerMonths)).toEqual([6, 12, 48, 132])
  })

  it('подпись стоит после «для»', () => {
    expect([0, 1, 2, 5, 11].map(pickerAgeFor)).toEqual(['до года', '1 года', '2 лет', '5 лет', '11 лет и старше'])
  })
})

describe('адрес ?age=…&gender=…', () => {
  it('целое число лет, старше одиннадцати — последняя кнопка', () => {
    expect(['0', '4', '11', '15'].map(parsePickerYears)).toEqual([0, 4, 11, 11])
  })

  it('всё остальное — не возраст', () => {
    expect([undefined, null, '', '-1', '4.5', '4 года', '999', ['4']].map(parsePickerYears)).toEqual(Array.from({ length: 8 }).fill(null))
    expect(['female', 'male', 'unisex', undefined].map(parsePickerGender)).toEqual(['female', 'male', null, null])
  })
})

describe('выбор, запомненный в браузере', () => {
  const saved: SavedChoice = { years: 4, gender: 'female', at: '2026-12-28' }

  it('через год ребёнку на год больше', () => {
    expect(savedChoiceNow(saved, day('2026-12-28'))).toEqual({ years: 4, gender: 'female' })
    expect(savedChoiceNow(saved, day('2027-12-27'))).toEqual({ years: 4, gender: 'female' })
    expect(savedChoiceNow(saved, day('2027-12-28'))).toEqual({ years: 5, gender: 'female' })
    expect(savedChoiceNow({ ...saved, years: 10 }, day('2030-01-01'))?.years).toBe(11)
  })

  it('часы назад не молодят, испорченная запись — «не выбирали»', () => {
    expect(savedChoiceNow(saved, day('2024-01-01'))?.years).toBe(4)
    expect(savedChoiceNow(null)).toBeNull()
    expect(savedChoiceNow({ ...saved, at: 'вчера' })).toBeNull()
    expect(savedChoiceNow({ ...saved, years: '4' as never })).toBeNull()
  })
})

describe('ближайший день рождения', () => {
  it('сегодня, завтра, вчера', () => {
    expect(nextBirthday('2022-12-28', day('2026-12-28'))).toEqual({ days: 0, years: 4 })
    expect(nextBirthday('2022-12-29', day('2026-12-28'))).toEqual({ days: 1, years: 4 })
    expect(nextBirthday('2022-12-27', day('2026-12-28'))).toEqual({ days: 364, years: 5 })
  })

  it('через Новый год и 29 февраля', () => {
    expect(nextBirthday('2020-01-05', day('2026-12-28'))).toEqual({ days: 8, years: 7 })
    expect(nextBirthday('2024-02-29', day('2027-02-20'))).toEqual({ days: 8, years: 3 })
    expect(nextBirthday('2024-02-29', day('2028-02-20'))).toEqual({ days: 9, years: 4 })
  })

  it('ещё не родился или дата не читается — праздника нет', () => {
    expect(nextBirthday('2027-03-01', day('2026-12-28'))).toBeNull()
    expect(nextBirthday('', day('2026-12-28'))).toBeNull()
  })
})
