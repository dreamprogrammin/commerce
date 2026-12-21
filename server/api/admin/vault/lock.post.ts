/** Закрыть раздел «Пароли» на этой вкладке раньше 15 минут */
export default defineEventHandler(async (event) => {
  await lockVault(event)
  return { ok: true }
})
