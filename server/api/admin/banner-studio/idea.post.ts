import { toIdeaRequest } from '~/utils/studio/ideas'

/** «Придумать три баннера» в студии: идеи, фразы, фото и вид — server/utils/bannerDesigner.ts. */
export default defineEventHandler(async (event) => {
  const db = await requireAdmin(event)
  const request = toIdeaRequest(await readBody(event))
  if (!request)
    throw createError({ statusCode: 400, message: 'Сначала выберите, о чём баннер, и игрушку с фото' })
  return designBanners(db, event.context.adminId ?? null, request)
})
