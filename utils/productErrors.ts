/**
 * Отказ базы при сохранении товара — по-русски (2 декабря 2026). Было как
 * есть от PostgreSQL: «duplicate key value violates unique constraint
 * "products_sku_key"». Занятый артикул — обычный случай: товар поставщика,
 * который у нас уже есть («Товары поставщиков» → «На сайт»). Коротко:
 * описание тоста режется до двух строк (assets/css/toast.css), на 1366 это
 * около 65 знаков; ссылку на занявший товар форма «На сайт» показывает сама.
 *
 * Артикул — из формы (`values.sku`): на таблице с RLS PostgreSQL прячет
 * «Key (sku)=(…) already exists» из details (проверено 2.12.2026 на локальной
 * базе: у суперпользователя строка есть, у роли authenticated — нет).
 */
export function productSaveErrorText(
  error: { code?: string, message?: string, details?: string | null } | null | undefined,
  values: { sku?: string | null } = {},
): string {
  const message = error?.message || 'Неизвестная ошибка'
  if (error?.code !== '23505')
    return message
  if (message.includes('products_sku_key')) {
    const sku = /=\((.*)\) already exists/.exec(error.details ?? '')?.[1] ?? values.sku?.trim()
    return `Артикул ${sku ? `«${sku}» ` : ''}занят другим товаром — поменяйте его`
  }
  // Слаг длинный — без значения, иначе не влезет
  if (message.includes('products_slug_key'))
    return 'Слаг занят другим товаром — поменяйте поле «Слаг (URL)»'
  return message
}
