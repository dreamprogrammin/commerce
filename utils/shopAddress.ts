import { SHOP_ADDRESS_PUBLIC } from '@/constants/shop'

/*
 * Адрес магазина в текстах из базы (24.12.2026). Владелец: «убери пока адрес
 * магазина, мы ещё не открылись официально». Он вписан в тексты разделов и
 * брендов; убираем при показе, а не в базе: откроются — тексты вернутся сами.
 * Проверено на всех 73 текстах боевой базы.
 */
const _ = '(?:\\s|&nbsp;)*'
const STREET = `(?:,${_}ул\\.${_}Амангельды(?:,${_}(?:д\\.${_})?100)?)?`
const PLACE = `мкр\\.?${_}Шапагат${STREET}`

const RULES: [RegExp, string][] = [
  // «работает в Алматы, склад находится в мкр. Шапагат»
  [new RegExp(`,${_}склад находится в${_}${PLACE}`, 'gi'), ''],
  // «самовывоз из мкр. Шапагат», «со склада в мкр. Шапагат»
  [new RegExp(`(?:\\s|&nbsp;)+(?:из|в)${_}${PLACE},?`, 'gi'), ''],
  // «бесплатно: Алматы, мкр. Шапагат, ул. Амангельды, 100, ежедневно…»
  [new RegExp(`Алматы,${_}${PLACE}`, 'gi'), 'Алматы'],
  [new RegExp(PLACE, 'gi'), 'Алматы'],
  // улица без микрорайона: «бесплатный: ул. Амангельды, 100, ежедневно…»
  [new RegExp(`ул\\.${_}Амангельды(?:,${_}(?:д\\.${_})?100)?`, 'gi'), 'Алматы'],
]

/** Текст без адреса магазина, пока адрес не показываем */
export function hideShopAddress<T extends string | null | undefined>(text: T, hidden = !SHOP_ADDRESS_PUBLIC): T {
  if (!text || !hidden)
    return text
  return RULES.reduce((s, [from, to]) => s.replace(from, to), text as string) as T
}

/** То же для строки базы: раздел, бренд, пара «раздел + бренд» */
export function withoutShopAddress<T extends object | null | undefined>(row: T, hidden = !SHOP_ADDRESS_PUBLIC): T {
  if (!row || !hidden)
    return row
  return Object.fromEntries(Object.entries(row).map(([k, v]) => [k, typeof v === 'string' ? hideShopAddress(v, hidden) : v])) as T
}
