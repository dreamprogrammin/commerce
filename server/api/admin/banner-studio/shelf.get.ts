/** Полка «Фразы для баннеров»: чему научился робот «Дизайнер». */
export default defineEventHandler(async event => readPhraseShelf(await requireAdmin(event)))
