/** Страница «Да, это я» из Telegram: какое устройство просит. Ссылку не тратит — Telegram открывает ссылки заранее */
export default defineEventHandler(event => linkInfo(getQuery(event).t))
