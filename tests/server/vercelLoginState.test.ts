import { Buffer } from 'node:buffer'
import { describe, expect, it } from 'vitest'
import { openVercelLoginTicket, VERCEL_LOGIN_TTL, vercelInstallPage, vercelLoginCookieDomain, vercelLoginTicket, vercelNextUrl, vercelStateOk } from '~/server/utils/vercelLoginState'

/**
 * Вход через Vercel (19.12.2026): кука, по которой сайт узнаёт администратора,
 * когда Vercel возвращает его без заголовка Authorization.
 */
const SECRET = 'stub-client-secret'
const ADMIN = '11111111-2222-3333-4444-555555555555'
const NOW = 1_800_000_000_000

describe('кука входа через Vercel', () => {
  it('своя, целая и свежая — открывается, state тот же, что ушёл в Vercel', () => {
    const { state, cookie } = vercelLoginTicket(ADMIN, 'https://uhti.kz', SECRET, NOW)
    expect(openVercelLoginTicket(cookie, SECRET, NOW + 60_000)).toEqual({ state, admin: ADMIN, back: 'https://uhti.kz', expires: NOW + VERCEL_LOGIN_TTL })
    expect(state).toMatch(/^[\w-]{32}$/)
    expect(vercelLoginTicket(ADMIN, 'https://uhti.kz', SECRET, NOW).state).not.toBe(state)
  })

  it('просроченная, чужой секрет, правленая или битая — null', () => {
    const { cookie } = vercelLoginTicket(ADMIN, 'https://uhti.kz', SECRET, NOW)
    expect(openVercelLoginTicket(cookie, SECRET, NOW + VERCEL_LOGIN_TTL)).toBeNull()
    expect(openVercelLoginTicket(cookie, 'other-secret', NOW)).toBeNull()
    // Подменить администратора или адрес возврата, сохранив подпись, нельзя
    const [payload = '', sig = ''] = cookie.split('.')
    const forged = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    forged.back = 'https://evil.example'
    expect(openVercelLoginTicket(`${Buffer.from(JSON.stringify(forged)).toString('base64url')}.${sig}`, SECRET, NOW)).toBeNull()
    for (const bad of [undefined, '', 'abc', `${payload}.`, `.${sig}`, `${payload}.${sig}.x`])
      expect(openVercelLoginTicket(bad, SECRET, NOW)).toBeNull()
    expect(openVercelLoginTicket(cookie, '', NOW)).toBeNull()
  })

  it('state из адреса: пришёл — только точное совпадение; не пришёл — решает кука', () => {
    expect(vercelStateOk('abc', 'abc')).toBe(true)
    // Приватную интеграцию ставят со страницы в дашборде Vercel («Connect Account»),
    // и вернёт ли Vercel оттуда state, не описано: без него хватает подписанной куки
    expect(vercelStateOk('abc', undefined)).toBe(true)
    expect(vercelStateOk('abc', '')).toBe(true)
    for (const v of ['abd', 'ab', 'abcd', 'undefined', ['abc'], ['abc', 'abc'], 123, null])
      expect(vercelStateOk('abc', v)).toBe(false)
  })
})

describe('куда отправить ставить интеграцию', () => {
  it('страница интеграции в команде владельца — команду Vercel подставит сам, state едет в адресе', () => {
    const url = vercelInstallPage('https://vercel.com', 'uhti-admin', 'st-1_Z')
    expect(url).toBe('https://vercel.com/d?to=%2F%5Bteam%5D%2F~%2Fintegrations%2Fuhti-admin%3Fstate%3Dst-1_Z')
    const to = new URL(new URL(url).searchParams.get('to') ?? '', 'https://vercel.com')
    expect(to.pathname).toBe('/[team]/~/integrations/uhti-admin')
    expect(to.searchParams.get('state')).toBe('st-1_Z')
    // Не /integrations/<slug>/new: у приватной интеграции он отдаёт 404 даже владельцу
    expect(url).not.toContain('/new')
    expect(vercelInstallPage('http://127.0.0.1:8791', 'uhti-admin-stub', 'x')).toBe('http://127.0.0.1:8791/d?to=%2F%5Bteam%5D%2F~%2Fintegrations%2Fuhti-admin-stub%3Fstate%3Dx')
  })
})

describe('куда вернуть после Vercel', () => {
  it('сам Vercel по https и заглушка стража — да, остальное — нет', () => {
    expect(vercelNextUrl('https://vercel.com/team/~/integrations/x', null)).toBe('https://vercel.com/team/~/integrations/x')
    expect(vercelNextUrl('https://api.vercel.com/x', null)).toBe('https://api.vercel.com/x')
    expect(vercelNextUrl('http://127.0.0.1:8791/done', 'http://127.0.0.1:8791')).toBe('http://127.0.0.1:8791/done')
    for (const bad of ['http://vercel.com/x', 'https://vercel.com.evil.example/x', 'https://evilvercel.com/x', 'https://evil.example/x', '//vercel.com', 'javascript:alert(1)', '', undefined, ['https://vercel.com']])
      expect(vercelNextUrl(bad, null)).toBeNull()
    expect(vercelNextUrl('http://127.0.0.1:8792/done', 'http://127.0.0.1:8791')).toBeNull()
  })

  it('кука — на uhti.kz с поддоменами, на прочих адресах — только свой хост', () => {
    expect(vercelLoginCookieDomain('uhti.kz', 'uhti.kz')).toBe('uhti.kz')
    expect(vercelLoginCookieDomain('dev.uhti.kz', 'uhti.kz')).toBe('uhti.kz')
    expect(vercelLoginCookieDomain('DEV.UHTI.KZ:443', 'uhti.kz')).toBe('uhti.kz')
    for (const h of ['localhost:3142', '127.0.0.1', 'evil-uhti.kz', 'uhti.kz.evil.example', 'commerce-git-dev.vercel.app'])
      expect(vercelLoginCookieDomain(h, 'uhti.kz')).toBeUndefined()
    expect(vercelLoginCookieDomain('uhti.kz', '')).toBeUndefined()
  })
})
