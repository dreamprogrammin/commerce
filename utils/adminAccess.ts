import type { RouteLocationNormalized } from 'vue-router'

/**
 * Замок админки: `/admin/**` — только для `profiles.role = 'admin'` (владелец
 * 29.12.2026: «админка только для пользователя у которой роль админ»). Раньше
 * страницы открывались любому пустыми заготовками: данные закрывали RLS и
 * `requireAdmin`, а у самих страниц замка не было.
 *
 * Где стоит:
 *  — `middleware/admin.global.ts`: сервер отдаёт страницу только браузеру, в
 *    котором администратор уже подтверждён; переход с сайта в админку сверяется
 *    с базой (`composables/admin/adminVerdict.ts`);
 *  — `plugins/admin-access.client.ts`: следит за открытой админкой и за
 *    переходами внутри неё, не задерживая их;
 *  — `pages/login.vue`: сюда попадают все, кого не пустили, — и администратор,
 *    пока отметки нет: страница сверит роль и сама поведёт его дальше.
 *
 * Сервер роли не знает нарочно: SSR слеп ко входу (комментарий у
 * `supabase.clientOptions` в nuxt.config.ts), поэтому смотрит только на имена
 * кук. Подделать их можно, но увидеть — только пустую заготовку, и то на миг:
 * данные отдаёт лишь `requireAdmin`.
 */

/** «В этом браузере вошёл администратор». Ставит и снимает плагин. */
export const ADMIN_COOKIE = 'uhti-admin'

/** По записи маршрута, а не по строке адреса: `/ADMIN` роутер откроет так же. */
export function isAdminRoute(to: Pick<RouteLocationNormalized, 'matched'>): boolean {
  return to.matched.some(record => /^\/admin(?:\/|$)/.test(record.path))
}

export function adminLoginPath(to: string): string {
  return `/login?next=${encodeURIComponent(to)}`
}

/** Адрес из `next` — только страница админки: чужой из присланной ссылки не берём. */
export function adminReturnPath(raw: unknown): string | null {
  return typeof raw === 'string' && /^\/admin(?:[/?#]|$)/i.test(raw) ? raw : null
}

const cookieNames = (header?: string | null) => (header ?? '').split(';').map(cookie => cookie.split('=')[0]!.trim())

/** Есть ли в куках вход. Длинную сессию браузер режет на части: `…-auth-token.0`, `.1`. */
export function hasSessionCookie(header?: string | null): boolean {
  return cookieNames(header).some(name => /^sb-.+-auth-token(?:\.\d+)?$/.test(name))
}

export function adminOpenByCookies(header?: string | null): boolean {
  return hasSessionCookie(header) && cookieNames(header).includes(ADMIN_COOKIE)
}

const RETURN_KEY = 'uhti-admin-return'

/**
 * Куда вернуть после входа. Вход уводит на Google и возвращает на главную,
 * поэтому адрес ждёт в самой вкладке. `null` — забыть. Хранилище бывает закрыто
 * настройками браузера — тогда после входа остаётся главная.
 */
export function keepAdminReturn(to: string | null) {
  try {
    if (to)
      sessionStorage.setItem(RETURN_KEY, to)
    else
      sessionStorage.removeItem(RETURN_KEY)
  }
  catch {}
}

/** Отдаёт адрес один раз. */
export function takeAdminReturn(): string | null {
  try {
    const to = adminReturnPath(sessionStorage.getItem(RETURN_KEY))
    sessionStorage.removeItem(RETURN_KEY)
    return to
  }
  catch {
    return null
  }
}
