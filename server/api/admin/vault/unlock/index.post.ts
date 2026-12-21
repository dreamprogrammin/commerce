/** Попросить открыть раздел «Пароли»: бот пришлёт владельцу «Да, это я» */
export default defineEventHandler(event => requestUnlock(event))
