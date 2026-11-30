import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { checkInitData, signInitData } from '../../supabase/functions/_shared/telegramInitData'

/**
 * Подпись данных запуска мини-приложения Telegram (29.11.2026, приёмка в Telegram).
 * Первый случай — опубликованный пример библиотеки telegram-apps: настоящий токен
 * и hash из её документации, не посчитанные этим же кодом.
 */
const PUBLISHED_TOKEN = '5768337691:AAH5YkoiEuPk8-FZa32hStHTqXiLPtAEhx8'
const PUBLISHED = 'query_id=AAHdF6IQAAAAAN0XohDhrOrc&user=%7B%22id%22%3A279058397%2C%22first_name%22%3A%22Vladislav%22%2C%22last_name%22%3A%22Kibenko%22%2C%22username%22%3A%22vdkfrost%22%2C%22language_code%22%3A%22ru%22%2C%22is_premium%22%3Atrue%7D&auth_date=1662771648&hash=c501b71e775f74ce10e377dea85a7ea24ecd640b223ea86dfe453e0eaed2e2b2'
const PUBLISHED_AT = 1662771648

const TOKEN = '123456:test-token'
const NOW = 1_780_000_000

async function signed(fields: [string, string][], { token = TOKEN, without = [] as string[] } = {}): Promise<string> {
  const hash = await signInitData(fields.filter(([k]) => !without.includes(k)), token)
  return new URLSearchParams([...fields, ['hash', hash]]).toString()
}

const user = JSON.stringify({ id: 777000123, first_name: 'Владелец' })

describe('checkInitData', () => {
  it('опубликованный пример telegram-apps — подпись сходится, человек 279058397', async () => {
    expect(await checkInitData(PUBLISHED, PUBLISHED_TOKEN, PUBLISHED_AT + 30)).toEqual({ ok: true, userId: 279058397, authDate: PUBLISHED_AT })
  })
  it('чужой токен или правленое поле — «signature»; старше суток или из будущего — «expired»', async () => {
    expect(await checkInitData(PUBLISHED, TOKEN, PUBLISHED_AT + 30)).toEqual({ ok: false, reason: 'signature' })
    expect(await checkInitData(PUBLISHED.replace('279058397', '279058398'), PUBLISHED_TOKEN, PUBLISHED_AT + 30)).toEqual({ ok: false, reason: 'signature' })
    expect(await checkInitData(PUBLISHED, PUBLISHED_TOKEN, PUBLISHED_AT + 24 * 3600 + 1)).toEqual({ ok: false, reason: 'expired' })
    expect(await checkInitData(PUBLISHED, PUBLISHED_TOKEN, PUBLISHED_AT - 3600)).toEqual({ ok: false, reason: 'expired' })
  })
  it('поле signature (Bot API 8.0) — подпись принимается и с ним в строке, и без него', async () => {
    const fields: [string, string][] = [['auth_date', String(NOW - 60)], ['signature', 'c2lnbmF0dXJl'], ['user', user]]
    expect(await checkInitData(await signed(fields), TOKEN, NOW)).toEqual({ ok: true, userId: 777000123, authDate: NOW - 60 })
    expect(await checkInitData(await signed(fields, { without: ['signature'] }), TOKEN, NOW)).toEqual({ ok: true, userId: 777000123, authDate: NOW - 60 })
    expect(await checkInitData(await signed(fields, { token: '999:other' }), TOKEN, NOW)).toEqual({ ok: false, reason: 'signature' })
  })
  it('без hash или с пустыми данными — «format»; подписано, но без человека — «user»', async () => {
    expect(await checkInitData('auth_date=1&user=%7B%7D', TOKEN, NOW)).toEqual({ ok: false, reason: 'format' })
    expect(await checkInitData('', TOKEN, NOW)).toEqual({ ok: false, reason: 'format' })
    expect(await checkInitData(PUBLISHED, '', NOW)).toEqual({ ok: false, reason: 'format' })
    expect(await checkInitData(await signed([['auth_date', String(NOW)], ['user', '{']]), TOKEN, NOW)).toEqual({ ok: false, reason: 'user' })
    expect(await checkInitData(await signed([['auth_date', String(NOW)], ['user', '{"id":"1"}']]), TOKEN, NOW)).toEqual({ ok: false, reason: 'user' })
  })
})

describe('signInitData', () => {
  it('совпадает с HMAC из node:crypto — ключ WebAppData от токена, поля по алфавиту через перевод строки', async () => {
    const fields: [string, string][] = [['user', user], ['auth_date', '1700000000'], ['query_id', 'Q1']]
    const secret = createHmac('sha256', 'WebAppData').update(TOKEN).digest()
    const expected = createHmac('sha256', secret).update(`auth_date=1700000000\nquery_id=Q1\nuser=${user}`).digest('hex')
    expect(await signInitData(fields, TOKEN)).toBe(expected)
  })
})
