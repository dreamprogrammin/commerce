import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PRODUCT_COLUMNS, PRODUCT_INTERNAL_COLUMNS } from '@/utils/productColumns'

const listed = PRODUCT_COLUMNS.split(',').map(c => c.trim())

/** Столбцы `products` из types/supabase.ts — раздел Row */
function typedColumns(): string[] {
  const types = readFileSync('types/supabase.ts', 'utf8')
  const row = types.slice(types.indexOf('Row: {', types.indexOf('\n      products: {')))
  return [...row.slice(0, row.indexOf('}')).matchAll(/\n\s+(\w+)\??:/g)].map(m => m[1]!)
}

/** Исходники, которые ходят в базу: витрина, админка, сервер */
const sources = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '*.ts', '*.vue'], { encoding: 'utf8' })
  .split('\n')
  .filter(f => /^(?:stores|pages|components|composables|layouts|plugins|middleware|utils|server|scripts)\//.test(f))
  .map(file => ({ file, text: readFileSync(file, 'utf8') }))

describe('столбцы товара для запросов', () => {
  it('служебные — отдельно, повторов нет', () => {
    expect(new Set(listed).size).toBe(listed.length)
    expect(listed.filter(c => (PRODUCT_INTERNAL_COLUMNS as readonly string[]).includes(c))).toEqual([])
  })

  it('каждый столбец таблицы — в одном из двух списков', () => {
    const typed = typedColumns()
    expect(typed.length).toBeGreaterThan(50)
    expect(typed.filter(c => !listed.includes(c) && !(PRODUCT_INTERNAL_COLUMNS as readonly string[]).includes(c))).toEqual([])
  })

  it('запросы к products — без звёздочки', () => {
    const starred = sources.flatMap(({ file, text }) =>
      [...text.matchAll(/from\(\s*['"`]products['"`]\s*\)/g)]
        // Запрос — до следующего `.from(`, но не дальше 900 знаков
        .filter(m => /\.select\(\s*(?:\)|['"`]\s*\*)/.test(text.slice(m.index + m[0].length, m.index + 900).split('.from(')[0]!))
        .map(m => `${file}:${text.slice(0, m.index).split('\n').length}`))
    expect(starred).toEqual([])
  })

  it('вложенный товар — тоже без звёздочки', () => {
    const nested = sources
      .filter(({ text }) => /\bproducts(?:!\w+)?\s*\(\s*\*/.test(text))
      .map(({ file }) => file)
    expect(nested).toEqual([])
  })
})
