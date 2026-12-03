/**
 * Мини-приложение бота (/tg/**, приёмка в Telegram, 30.11.2026): скрипт
 * Telegram — в <head> самой разметки, раньше кода сайта.
 *
 * Telegram передаёт данные запуска в хеше адреса:
 * `#tgWebAppData=<закодировано>&tgWebAppVersion=…`. Скрипт читает их при
 * загрузке и кладёт в sessionStorage (`__telegram__initParams`).
 *
 * Роутер Nuxt на старте (хук `app:created`) переписывает адрес и раскодирует
 * хеш: `tgWebAppData=auth_date=…&user=…`, данные запуска рассыпаются по
 * параметрам. Скрипт, подключённый из страницы через useHead, грузится уже
 * после этого и видит испорченный хеш. Проверено на стенде 30.11.2026:
 * подпись не сходилась, вход не проходил. После перезагрузки испорченный хеш
 * ещё и перекрыл бы сохранённое: скрипт берёт из хранилища только то, чего
 * нет в адресе.
 *
 * Поэтому порядок такой:
 *  1) блокирующий скрипт Telegram. Код сайта — модульный, отложенный, и
 *     выполнится после него. Документация Telegram так и просит:
 *     «place the script in the <head> tag before any other scripts»;
 *  2) строчка, которая убирает хеш из адреса раньше роутера. Перезагрузка
 *     тогда берёт данные из хранилища Telegram. Исходный хеш остаётся в
 *     sessionStorage (`tg-launch-hash`) — запасной путь страницы, если скрипт
 *     Telegram не загрузился.
 */
const HEAD = '<script src="https://telegram.org/js/telegram-web-app.js?65"></script>'
  + '<script>(function(){try{var h=location.hash;if(h.indexOf(\'tgWebAppData=\')<0)return;'
  + 'sessionStorage.setItem(\'tg-launch-hash\',h);'
  + 'history.replaceState(history.state,\'\',location.pathname+location.search)}catch(e){}})()</script>'

export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('render:html', (html, { event }) => {
    if (event.path.startsWith('/tg/'))
      html.head.unshift(HEAD)
  })
})
