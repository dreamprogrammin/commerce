import type { Cut, Pixels } from '@/utils/studio/cutout'
import type { SceneId, SceneWords, ToyPose } from '@/utils/studio/scene'
import { describe, expect, it } from 'vitest'
import { losesToy, pickColor, rankColors } from '@/utils/studio/colors'
import { cutByGround, cutByMask, cutsDiffer, dropCrumbs, joinCuts, onlyToy, onWhite, solidBox, trim } from '@/utils/studio/cutout'
import { arrange, breakPhrase, mapToy, noNudge, SCENES, SPECS, toPlace, wordsOf } from '@/utils/studio/scene'
import { readSubject } from '@/utils/studio/subject'

type Rgb = [number, number, number]
type Rect = [x: number, y: number, w: number, h: number]

/** Фото из прямоугольников на белом листе. */
function photo(width: number, height: number, parts: [Rect, Rgb][], ground: Rgb = [255, 255, 255]): Pixels {
  const data = new Uint8ClampedArray(width * height * 4)
  const fill = ([x0, y0, w, h]: Rect, [r, g, b]: Rgb) => {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++)
        data.set([r, g, b, 255], (y * width + x) * 4)
    }
  }
  fill([0, 0, width, height], ground)
  parts.forEach(([rect, color]) => fill(rect, color))
  return { data, width, height }
}

/** Вырезанная игрушка: где нарисовано — там она и есть. */
function toy(width: number, height: number, parts: [Rect, Rgb][]): Pixels {
  const pixels = photo(width, height, parts, [1, 2, 3])
  for (let o = 0; o < pixels.data.length; o += 4) {
    if (pixels.data[o] === 1 && pixels.data[o + 1] === 2 && pixels.data[o + 2] === 3)
      pixels.data[o + 3] = 0
  }
  return pixels
}

const alpha = ({ data, width }: Pixels, x: number, y: number) => data[(y * width + x) * 4 + 3]!

/** Маска сети: 1 там, где она видит предмет. */
function mask(src: Pixels, seen: Rect[], N = 100): Float32Array {
  const out = new Float32Array(N * N)
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const [px, py] = [(x + 0.5) * src.width / N, (y + 0.5) * src.height / N]
      out[y * N + x] = seen.some(([a, b, w, h]) => px >= a && px < a + w && py >= b && py < b + h) ? 1 : 0
    }
  }
  return out
}

const RED: Rgb = [220, 40, 40]
const SHADE: Rgb = [236, 236, 236]

describe('вырезка по фону', () => {
  it('белый фон уходит, игрушка и её цвет остаются', () => {
    const cut = cutByGround(photo(100, 100, [[[30, 20, 40, 60], RED]]))
    expect(alpha(cut.pixels, 5, 5)).toBe(0)
    expect(alpha(cut.pixels, 50, 50)).toBe(255)
    expect([...cut.pixels.data.slice((50 * 100 + 50) * 4, (50 * 100 + 50) * 4 + 3)]).toEqual(RED)
    expect(cut.removed).toBeCloseTo(0.76, 1)
    expect(cut.ground).toEqual([255, 255, 255])
    expect(onWhite(cut)).toBe(true)
  })

  it('просвет внутри игрушки — тоже фон', () => {
    const cut = cutByGround(photo(100, 100, [[[20, 20, 60, 60], RED], [[40, 40, 20, 20], [255, 255, 255]]]))
    expect(alpha(cut.pixels, 50, 50)).toBe(0)
    expect(alpha(cut.pixels, 25, 50)).toBe(255)
  })

  it('на пёстром фоне простой вырезке не верим', () => {
    expect(onWhite(cutByGround(photo(100, 100, [[[30, 20, 40, 60], RED]], [90, 140, 90])))).toBe(false)
  })
})

describe('умная вырезка и её дополнение из простой', () => {
  // Сеть видит корпус, но теряет белую лестницу сбоку; под игрушкой — тень
  const src = photo(200, 200, [
    [[60, 40, 60, 120], RED],
    [[130, 50, 40, 20], [205, 205, 210]],
    [[50, 165, 90, 14], SHADE],
    [[0, 90, 20, 60], [40, 90, 160]],
    [[150, 10, 14, 14], [30, 30, 30]],
  ])
  const plain = cutByGround(src, { shadows: false })
  const smart = cutByMask(src, plain, mask(src, [[60, 40, 60, 120]]), 100)
  const both = joinCuts(smart, plain)

  it('потерянную деталь возвращаем', () => {
    expect(alpha(smart.pixels, 150, 60)).toBe(0)
    expect(alpha(both, 150, 60)).toBe(255)
  })
  it.each([
    ['тень на полу', 90, 172],
    ['обрезок у края фото', 8, 110],
    ['значок в стороне', 157, 17],
  ])('%s не берём', (_, x, y) => {
    expect(alpha(plain.pixels, x, y)).toBeGreaterThan(0)
    expect(alpha(both, x, y)).toBe(0)
  })
  it('сама игрушка цела', () => {
    expect(alpha(both, 90, 100)).toBe(255)
    expect(cutsDiffer(both, plain.pixels)).toBeGreaterThan(0.1)
    expect(cutsDiffer(both, both)).toBe(0)
  })
})

it('крошки вокруг игрушки убираем, рамку считаем по ней', () => {
  const clean = dropCrumbs(toy(200, 200, [[[50, 60, 80, 90], RED], [[5, 5, 2, 2], RED]]))
  expect(alpha(clean, 5, 5)).toBe(0)
  expect(solidBox(clean)).toEqual([50, 60, 80, 90])
  const empty: Cut['pixels'] = { data: new Uint8ClampedArray(400), width: 10, height: 10 }
  expect(solidBox(empty)).toBeNull()
})

describe('тень со снимка', () => {
  // Корпус шире ноги, поэтому тень уходит за края игрушки. Темнеет она шагами, как настоящая
  const shade = Array.from({ length: 6 }, (_, i): [Rect, Rgb] => [[10 + i * 4, 140 + i * 4, 180 - i * 8, 50 - i * 8], [249 - i * 6, 249 - i * 6, 249 - i * 6]])
  const clean = trim(cutByGround(photo(200, 200, [...shade, [[40, 40, 120, 80], RED], [[90, 120, 20, 50], RED]])).pixels)!

  it('остаётся под игрушкой', () => {
    expect([clean.width, clean.height]).toEqual([120, 130])
    expect(alpha(clean, 30, 120)).toBeGreaterThan(15)
  })
  it('у обрезанных краёв тает: прямоугольника на баннере не видно', () => {
    for (const x of [0, 119])
      expect(alpha(clean, x, 120)).toBe(0)
    expect(alpha(clean, 4, 120)).toBeLessThan(alpha(clean, 30, 120) / 2)
  })
  it('и начинается с нуля, а не со ступеньки', () => {
    const column = Array.from({ length: 130 - 80 }, (_, i) => alpha(clean, 30, 80 + i))
    expect(column.find(a => a > 0)).toBeLessThan(8)
  })
})

describe('одна игрушка для сцены', () => {
  const BLACK: Rgb = [0, 0, 0]
  const HOLE: Rgb = [1, 2, 3]

  it('пульт в стороне уходит, а хвост и кнопка — части игрушки', () => {
    const one = onlyToy(toy(300, 300, [
      [[80, 80, 140, 140], RED],
      [[120, 120, 60, 60], HOLE],
      [[140, 140, 20, 20], [30, 90, 200]],
      [[222, 150, 30, 10], RED],
      [[10, 100, 40, 60], BLACK],
    ]))!
    expect(alpha(one, 100, 100)).toBe(255)
    expect(alpha(one, 150, 150)).toBe(255)
    expect(alpha(one, 235, 155)).toBe(255)
    expect(alpha(one, 30, 130)).toBe(0)
  })

  it('коробка крупнее игрушки — главная всё равно игрушка', () => {
    const one = onlyToy(toy(300, 240, [[[10, 20, 120, 200], [90, 60, 160]], [[170, 20, 60, 200], RED], [[230, 180, 60, 40], RED]]))!
    expect(alpha(one, 60, 100)).toBe(0)
    expect(alpha(one, 200, 100)).toBe(255)
  })

  it('тень со снимка уходит, мягкая кромка чёрной игрушки остаётся', () => {
    const pixels = toy(200, 200, [[[50, 40, 100, 100], BLACK], [[50, 150, 100, 20], BLACK]])
    const set = (x: number, y: number, a: number) => pixels.data[(y * 200 + x) * 4 + 3] = a
    for (let x = 50; x < 150; x++) {
      set(x, 39, 120)
      for (let y = 150; y < 170; y++)
        set(x, y, 70)
    }
    const one = onlyToy(pixels)!
    expect(alpha(one, 100, 39)).toBe(120)
    expect(alpha(one, 100, 160)).toBe(0)
  })

  it('лишнего не было — и отдельной вырезки нет', () => {
    expect(onlyToy(toy(200, 200, [[[50, 40, 100, 120], RED]]))).toBeNull()
  })
})

// ---------- раскладка ----------

/** Ширина буквы Onest 800 — в среднем 0,62 размера. */
const measure = (text: string) => text.length * 0.62
const car = mapToy(toy(400, 220, [[[0, 60, 400, 160], RED], [[90, 0, 200, 60], RED]]))
const doll = mapToy(toy(200, 500, [[[40, 0, 120, 500], RED]]))
const scooter = mapToy(toy(300, 500, [[[60, 0, 30, 400], RED], [[0, 400, 300, 100], RED]]))
const auto: ToyPose = { show: 'auto', tilt: 0, face: null }

function words(id: SceneId, lines: string[]): SceneWords {
  const card = id.startsWith('card')
  return {
    lines,
    label: card ? '' : 'Робот-собака, 17 990 ₸',
    plate: card ? { name: 'Роботы' } : null,
    pill: card ? { full: '32 товара от 3 590 ₸', short: 'от 3 590 ₸' } : null,
    sticker: { top: 'ух ты!', big: '−10%' },
  }
}

describe('раскладка', () => {
  it.each(SCENES)('%s: слова на месте, наклейка в поле и не на словах', (id) => {
    for (const map of [car, doll, scooter]) {
      const scene = arrange(id, words(id, ['Гулять', 'не надо']), map, auto, measure)
      const spec = SPECS[id]
      expect(scene.size).toBeLessThanOrEqual(spec.head)
      expect(scene.size).toBeGreaterThan(spec.head * 0.5)
      expect(scene.tight).toBe(false)
      const { x, y } = scene.spot
      const r = spec.mark / 2
      expect(x - r).toBeGreaterThanOrEqual(spec.keep[0] - 1)
      expect(x + r).toBeLessThanOrEqual(spec.keep[2] + 1)
      for (const line of scene.lines) {
        const right = line.x + measure(line.text) * line.size
        const near = Math.hypot(Math.max(0, x - right, line.x - x), Math.max(0, y - line.y, line.y - line.size * 0.8 - y))
        expect(near).toBeGreaterThan(r * 0.9)
      }
    }
  })

  it('кукла видна по пояс, самокат и всё по просьбе — целиком', () => {
    const bottom = (map: typeof doll, pose: ToyPose) => {
      const { toy, h } = arrange('hero-l', words('hero-l', ['Ну что,', 'гуляем?']), map, pose, measure)
      return toy.y + toy.h / 2 - h
    }
    expect(bottom(doll, auto)).toBeGreaterThan(100)
    expect(bottom(doll, { ...auto, show: 'whole' })).toBeLessThanOrEqual(1)
    expect(scooter.base).toBeGreaterThan(1.7)
    expect(bottom(scooter, auto)).toBeLessThanOrEqual(1)
  })

  it('без скидки наклейки нет, но место для неё посчитано', () => {
    const scene = arrange('card-m', { ...words('card-m', ['Где тут', 'копать?']), sticker: null }, car, auto, measure)
    expect(scene.sticker).toBeNull()
    expect(scene.spot.x).toBeGreaterThan(300)
  })

  it('сдвиг владельца ложится поверх раскладки', () => {
    const plain = arrange('post', words('post', ['Гулять', 'не надо']), car, auto, measure)
    const moved = arrange('post', words('post', ['Гулять', 'не надо']), car, auto, measure, { ...noNudge(), dx: 30, dy: -20, zoom: 1.2, mark: { x: 500, y: 600 } })
    expect(moved.toy.x - plain.toy.x).toBeCloseTo(30)
    expect(moved.toy.y - plain.toy.y).toBeCloseTo(-20)
    expect(moved.toy.w / plain.toy.w).toBeCloseTo(1.2)
    expect(moved.spot).toEqual({ x: 500, y: 600 })
    expect(moved.size).toBe(plain.size)
  })

  it('место для сайта: поперёк — от правого края, у телефонного слайда — от середины, вверх — от низа', () => {
    const scene = arrange('hero-s', words('hero-s', ['Гулять', 'не надо']), car, auto, measure)
    const at = toPlace(scene)
    expect(at.x).toBeCloseTo(scene.toy.x - 179, 0)
    expect(at.b).toBeCloseTo(505 - scene.toy.y - scene.toy.h / 2, 0)
    expect(at.mx).toBeCloseTo(scene.spot.x - 179, 0)
    const card = arrange('card-m', words('card-m', ['Где тут', 'копать?']), car, auto, measure)
    expect(toPlace(card).x).toBeCloseTo(card.toy.x - 712, 0)
  })
})

it('табличка карточки: число товаров и цена, а без цены — что есть', () => {
  const pill = (price: string, count: string) => wordsOf({ phrase: 'Мама', name: 'Роботы', label: '', price, count, sticker: null }, 'card', null).pill
  expect(pill('от 3 590 ₸', '32 товара')).toEqual({ short: 'от 3 590 ₸', full: '32 товара\u00A0от 3 590 ₸' })
  expect(pill('', '32 товара')).toEqual({ short: '32 товара', full: '32 товара' })
  expect(pill('', '')).toEqual({ short: 'Смотреть', full: 'Смотреть' })
})

describe('перенос фразы', () => {
  const hero = ['hero-s', 'hero-m', 'hero-l'] as const
  it('две строки, предлог не остаётся в конце', () => {
    expect(breakPhrase('Мама, я на работе', hero, 2, car, 'auto', measure)).toEqual(['Мама,', 'я на работе'])
    expect(breakPhrase('Гулять не надо', hero, 2, car, 'auto', measure)).toEqual(['Гулять', 'не надо'])
  })
  it('перенос, который поставил человек, не трогаем', () => {
    expect(breakPhrase('Мама, я\nна работе', hero, 2, car, 'auto', measure)).toEqual(['Мама, я', 'на работе'])
  })
  it('одно слово — одна строка', () => {
    expect(breakPhrase('Поехали!', hero, 2, car, 'auto', measure)).toEqual(['Поехали!'])
  })
  it('на карточке строка не упирается в игрушку', () => {
    const cube = mapToy(toy(300, 300, [[[0, 0, 300, 300], RED]]))
    const lines = breakPhrase('Гулять не надо', ['card-m', 'card-s'], 2, cube, 'auto', measure)
    expect(lines).toEqual(['Гулять', 'не надо'])
    const wide = arrange('card-m', words('card-m', ['Гулять не надо']), cube, auto, measure)
    const split = arrange('card-m', words('card-m', lines), cube, auto, measure)
    // Либо буквы мельче, либо игрушка — одной строкой что-то теряем
    expect(split.size * split.toy.w).toBeGreaterThan(wide.size * wide.toy.w * 1.05)
  })
})

describe('цвет', () => {
  const orange = rankColors(toy(100, 100, [[[10, 10, 80, 80], [244, 80, 47]]]))
  it('игрушка не ставится на свой же цвет', () => {
    expect(orange).toHaveLength(8)
    expect(losesToy(orange, '#f4502f')).toBe(true)
    expect(losesToy(orange, orange[0]!.hex)).toBe(false)
    expect(orange.at(-1)!.hex).toBe('#f4502f')
  })
  it('для слайда — только цвета, где читается белая шапка', () => {
    const black = rankColors(toy(100, 100, [[[10, 10, 80, 80], [25, 25, 28]]]))
    expect(['#ffd300', '#ff8fbf']).toContain(pickColor(black))
    expect(['#ffd300', '#ff8fbf']).not.toContain(pickColor(black, { dark: true }))
  })
  it('из почти равных берём тот, которого рядом ещё нет', () => {
    const rank = [{ hex: '#6b4eff', score: 0.5, lost: 0 }, { hex: '#2f6fff', score: 0.49, lost: 0 }, { hex: '#ee3d86', score: 0.2, lost: 0 }]
    expect(pickColor(rank)).toBe('#6b4eff')
    expect(pickColor(rank, { taken: ['#6B4EFF'] })).toBe('#2f6fff')
    expect(pickColor(rank, { taken: ['#6b4eff', '#2f6fff', '#6b4eff'] })).toBe('#2f6fff')
  })
})

describe('страница сайта', () => {
  const href = async (value: string) => (await readSubject({} as never, { about: 'link', id: null, name: 'Подбор', href: value }))!.href
  it('адрес вставляют как придётся — своему сайту нужен путь', async () => {
    expect(await Promise.all(['uhti.kz/podbor', 'https://www.uhti.kz/podbor?age=3', '/podbor', 'podbor', 'https://uhti.kz', ''].map(href)))
      .toEqual(['/podbor', '/podbor?age=3', '/podbor', '/podbor', '/', '/'])
  })
  it('чужой адрес не трогаем', async () => {
    expect(await href('https://t.me/uhti')).toBe('https://t.me/uhti')
  })
})
