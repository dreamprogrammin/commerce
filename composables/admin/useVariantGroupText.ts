import type { WrittenOfferProduct } from '@/utils/aiWriter'
import { adminFetch } from '@/utils/adminFetch'

/*
 * «Подтвердить варианты» (14.12.2026): Описатель пишет один текст на группу
 * вариантов — server/api/admin/content-writer/group.post.ts. Здесь — что
 * отправить: из поста поставщика (данные и фото поста) или из формы
 * (вписанное и главное фото, ужатое до 1024 px — тело запроса у Vercel не
 * больше 4,5 МБ, а модели больше и не нужно).
 */

const PHOTO_SIDE = 1024

export interface GroupWriterInput {
  name: string
  brand: string | null
  article: string | null
  age: string | null
  notes: string | null
  /** Номер заведённого товара: по нему — корзины и избранное */
  id?: string | null
  /** Файл нового фото или адрес заведённого */
  photo: File | string | null
}

/** Главное фото — JPEG не больше 1024 px по длинной стороне, base64 без префикса; не вышло — null */
export async function groupWriterPhoto(src: File | string | null): Promise<{ type: 'image/jpeg', data: string } | null> {
  if (!src)
    return null
  try {
    const blob = typeof src === 'string' ? await fetch(src).then(r => r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))) : src
    const bitmap = await createImageBitmap(blob)
    const k = Math.min(1, PHOTO_SIDE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * k)
    canvas.height = Math.round(bitmap.height * k)
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const url = canvas.toDataURL('image/jpeg', 0.85)
    return { type: 'image/jpeg', data: url.slice(url.indexOf(',') + 1) }
  }
  catch {
    return null
  }
}

/** Текст одного товара из формы — без вариантов (24.12.2026) */
export async function writeFormText(from: GroupWriterInput): Promise<WrittenOfferProduct> {
  const { photo, ...product } = from
  return adminFetch<WrittenOfferProduct>('/api/admin/content-writer/form', { method: 'POST', body: { product, photo: await groupWriterPhoto(photo) } })
}

export async function writeGroupText(colors: string[], from: { offer: { id: string, item: number } } | { form: GroupWriterInput }): Promise<WrittenOfferProduct> {
  if ('offer' in from)
    return adminFetch<WrittenOfferProduct>('/api/admin/content-writer/group', { method: 'POST', body: { colors, offer: from.offer } })
  const { photo, ...product } = from.form
  return adminFetch<WrittenOfferProduct>('/api/admin/content-writer/group', {
    method: 'POST',
    body: { colors, product, photo: await groupWriterPhoto(photo) },
  })
}
