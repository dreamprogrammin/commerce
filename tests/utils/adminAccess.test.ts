import { beforeEach, describe, expect, it } from 'vitest'
import { ADMIN_COOKIE, adminLoginPath, adminOpenByCookies, adminReturnPath, hasSessionCookie, isAdminRoute, keepAdminReturn, takeAdminReturn } from '@/utils/adminAccess'

const route = (...paths: string[]) => ({ matched: paths.map(path => ({ path })) }) as unknown as Parameters<typeof isAdminRoute>[0]

describe('какие страницы под замком', () => {
  it('админка вся, со вложенными', () => {
    for (const path of ['/admin', '/admin/pos', '/admin/products/:id()', '/admin/receiving/count/:task()'])
      expect(isAdminRoute(route(path)), path).toBe(true)
  })
  it('похожее имя и витрина — нет', () => {
    for (const path of ['/', '/administrator', '/catalog/admin', '/profile', '/tg/receiving', '/login'])
      expect(isAdminRoute(route(path)), path).toBe(false)
    expect(isAdminRoute(route())).toBe(false)
  })
})

describe('сервер смотрит на куки', () => {
  const session = 'theme=1; sb-gvsdev-auth-token.0=base64-abc; sb-gvsdev-auth-token.1=def'
  const mark = `${ADMIN_COOKIE}=1`
  it('никто не вошёл — закрыто, даже если отметка осталась', () => {
    for (const header of [undefined, null, '', 'theme=1', 'x=sb-gvsdev-auth-token', mark, `${mark}; sb-gvsdev-auth-token-code-verifier=1`])
      expect(adminOpenByCookies(header), String(header)).toBe(false)
  })
  it('вошли, но администратор не подтверждён — закрыто', () => {
    expect(hasSessionCookie(session)).toBe(true)
    expect(adminOpenByCookies(session)).toBe(false)
    expect(adminOpenByCookies(`${session}; my-${mark}`)).toBe(false)
  })
  it('вошёл администратор — открыто, целой сессией и частями', () => {
    expect(adminOpenByCookies(`${session}; ${mark}`)).toBe(true)
    expect(adminOpenByCookies(`${mark};sb-127-auth-token=1`)).toBe(true)
  })
})

describe('куда вернуть после входа', () => {
  beforeEach(() => sessionStorage.clear())

  it('адрес доезжает целиком: с вопросом, амперсандом и «#»', () => {
    const to = '/admin/kaspi?topic=1&x=2#kaspi=abc'
    expect(new URL(adminLoginPath(to), 'https://uhti.kz').searchParams.get('next')).toBe(to)
    expect(adminReturnPath(to)).toBe(to)
  })
  it('чужой адрес и не админка — никуда', () => {
    for (const raw of ['https://evil.example/admin', '//evil.example/admin', '/\\evil.example', 'javascript:alert(1)', '/administrator', '/profile', '', undefined, null, ['/admin']])
      expect(adminReturnPath(raw), String(raw)).toBeNull()
  })
  it('в самой вкладке ждёт один раз, подменённое не берётся', () => {
    keepAdminReturn('/admin/sales')
    expect(takeAdminReturn()).toBe('/admin/sales')
    expect(takeAdminReturn()).toBeNull()
    keepAdminReturn('https://evil.example')
    expect(takeAdminReturn()).toBeNull()
    keepAdminReturn('/admin')
    keepAdminReturn(null)
    expect(takeAdminReturn()).toBeNull()
  })
})
