import { describe, expect, it } from 'vitest'
import { createVault, deviceLabel, fromB64, generatePassword, masterPasswordProblem, openEntry, sealEntry, toB64, unlockVault, vaultCodeDigits } from '~/utils/secretVault'

// В тестах меньше повторов PBKDF2 — ради скорости; на сайте 600 000
const FAST = 100_000
const entry = { name: 'GitHub', url: 'https://github.com', login: 'owner', password: 'p@ss «тест» 🔑', note: 'коды: 1111-2222' }

describe('раздел «Пароли» — шифр', () => {
  it('верный мастер-пароль открывает, неверный — нет', async () => {
    const { meta } = await createVault('очень-длинный-пароль', FAST)
    expect(meta.iterations).toBe(FAST)
    expect(await unlockVault('очень-длинный-пароль', meta)).not.toBeNull()
    expect(await unlockVault('очень-длинный-парол', meta)).toBeNull()
  })

  it('запись туда и обратно; в шифре нет открытого текста', async () => {
    const { key, meta } = await createVault('очень-длинный-пароль', FAST)
    const c = await sealEntry(key, entry)
    expect(atob(c.ciphertext)).not.toContain('owner')
    expect(c.ciphertext).not.toContain('GitHub')
    const again = await unlockVault('очень-длинный-пароль', meta)
    expect(await openEntry(again!, c)).toEqual(entry)
  })

  it('одна запись дважды — разные шифры (свой iv)', async () => {
    const { key } = await createVault('очень-длинный-пароль', FAST)
    const [a, b] = await Promise.all([sealEntry(key, entry), sealEntry(key, entry)])
    expect(a.iv).not.toBe(b.iv)
    expect(a.ciphertext).not.toBe(b.ciphertext)
  })

  it('подменённый шифр и чужой ключ — null, а не мусор', async () => {
    const { key } = await createVault('очень-длинный-пароль', FAST)
    const other = (await createVault('очень-длинный-пароль', FAST)).key
    const c = await sealEntry(key, entry)
    const bytes = fromB64(c.ciphertext)
    bytes[0] = bytes[0]! ^ 1
    expect(await openEntry(key, { iv: c.iv, ciphertext: toB64(bytes) })).toBeNull()
    // Та же фраза, другая соль — другой ключ
    expect(await openEntry(other, c)).toBeNull()
  })

  it('мастер-пароль: длина и совпадение', () => {
    expect(masterPasswordProblem('короткий', 'короткий')).toMatch(/12/)
    expect(masterPasswordProblem('достаточно-длинный', 'достаточно-длинныЙ')).toBe('Пароли не совпадают')
    expect(masterPasswordProblem('достаточно-длинный', 'достаточно-длинный')).toBeNull()
  })

  it('случайный пароль: длина, без похожих символов, не повторяется', () => {
    const a = generatePassword()
    expect(a).toHaveLength(20)
    expect(a).not.toMatch(/[0O1lI]/)
    expect(generatePassword(32)).toHaveLength(32)
    expect(new Set(Array.from({ length: 50 }, () => generatePassword())).size).toBe(50)
  })

  it('устройство для сообщения — только браузер и система', () => {
    expect(deviceLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36')).toBe('Chrome, Windows')
    expect(deviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1')).toBe('Safari, iPhone/iPad')
    expect(deviceLabel('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 YaBrowser/24.1 Mobile Safari/537.36')).toBe('Яндекс Браузер, Android')
    expect(deviceLabel('')).toBe('браузер, неизвестная система')
  })
})

describe('раздел «Пароли» — код из Telegram', () => {
  it('берёт только цифры и не больше шести', () => {
    expect(vaultCodeDigits('482 913')).toBe('482913')
    expect(vaultCodeDigits('482-913')).toBe('482913')
    expect(vaultCodeDigits(' 4 8 2 9 1 3 7')).toBe('482913')
    expect(vaultCodeDigits('Код: 012 345')).toBe('012345')
    expect(vaultCodeDigits('абв')).toBe('')
    expect(vaultCodeDigits('')).toBe('')
  })
})
