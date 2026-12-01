import { describe, expect, it } from 'vitest'
import { GUESS_PROMPT } from '../../server/utils/supplierGuess'
import { GUESS_DUE_FILTER, GUESS_RULE } from '../../utils/offerGuess'

/**
 * Запрос разбора ИИ — в два слова (1.12.2026). Владелец: «делает как-то
 * узко, данные неточно собираются». На бою цифра от 30 поисков в месяц — у
 * 43% двусловных фраз и у 5–14% фраз в 3–4 слова, а ИИ по прежнему правилу
 * («2–4 слова, вид вещи и её главное свойство») писал в основном 3–4.
 */
describe('правило разбора — запрос в два слова', () => {
  it('просит что это за вещь в два слова, а не «2–4 слова и главное свойство»', () => {
    expect(GUESS_PROMPT).not.toContain('2–4 слова')
    expect(GUESS_PROMPT).not.toContain('главное свойство')
    expect(GUESS_PROMPT).toContain('что это за вещь, 2 слова строчными, предлоги не в счёт')
  })

  it('подробности отсекает на примерах с боя и не даёт уйти шире самой вещи', () => {
    expect(GUESS_PROMPT).toContain('«трансформер машина такси» — это «машинка трансформер»')
    expect(GUESS_PROMPT).toContain('«тесто для лепки 4 баночки» — «тесто для лепки»')
    expect(GUESS_PROMPT).toContain('мягкий заяц — «игрушка заяц», а не «мягкая игрушка»')
  })

  it('начало промпта прежнее — по нему заглушка стража узнаёт разбор', () => {
    expect(GUESS_PROMPT.startsWith('Ты разбираешь товары')).toBe(true)
  })

  it('разобранное по прежнему правилу — заново: без пометки или с другой', () => {
    expect(GUESS_RULE).toBe(2)
    expect(GUESS_DUE_FILTER.split(',')).toEqual([
      'demand_guess.is.null',
      'demand_guess->0->>v.is.null',
      'demand_guess->0->>v.neq.2',
    ])
  })
})
