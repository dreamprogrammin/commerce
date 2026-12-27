/**
 * Ссылки на подборки подарков и их цвета — отдельно от самих подборок
 * (`constants/giftPages.ts`): их показывают главная и разделы каталога, и
 * тащить туда тексты подборок незачем. Совпадение с подборками держит тест
 * (`tests/utils/giftPages.test.ts`).
 */

/**
 * Цвета подборки — переменными: ими красятся заставка, «всему классу», ссылка в
 * разделе и картинка превью (`scripts/gift-og.mjs` читает их со страницы).
 */
export const GIFT_TONES = {
  /** 8 марта. */
  rose: {
    '--gift-bg': 'linear-gradient(118deg, #ffdbe8 0%, #ffeaf1 46%, #ffefd2 100%)',
    '--gift-ink': '#2b0a1c',
    '--gift-ink-soft': '#4a2236',
    '--gift-ink-dim': '#6b4356',
    '--gift-accent': '#d81b60',
    '--gift-accent-ink': '#8d1040',
    '--gift-accent-text': '#a8134b',
    '--gift-tint': '#ffeaf1',
    '--gift-tint-soft': '#fff5f8',
    '--gift-line': '#f0a9c3',
    '--gift-line-soft': '#f6c9da',
    '--gift-glow': '216 27 96',
    '--gift-shade': '120 20 62',
  },
  /** Первый день рождения: небо и солнце, подходит и мальчику, и девочке. */
  sky: {
    '--gift-bg': 'linear-gradient(118deg, #c9e4ff 0%, #e4f2ff 46%, #fff0c4 100%)',
    '--gift-ink': '#0a2340',
    '--gift-ink-soft': '#27456a',
    '--gift-ink-dim': '#48617f',
    '--gift-accent': '#1764e0',
    '--gift-accent-ink': '#0d479f',
    '--gift-accent-text': '#1254c4',
    '--gift-tint': '#e4f0ff',
    '--gift-tint-soft': '#f3f8ff',
    '--gift-line': '#a9ccf7',
    '--gift-line-soft': '#c8dffb',
    '--gift-glow': '23 100 224',
    '--gift-shade': '20 60 120',
  },
} as const

export type GiftTone = keyof typeof GIFT_TONES

export interface GiftLink {
  name: string
  path: string
  tone: GiftTone
  /** Разделы, под товарами которых стоит ссылка: «родитель» подборки и те, на которые она ведёт сама. */
  sections: readonly string[]
}

export const GIFT_LINKS: readonly GiftLink[] = [
  {
    name: 'Подарки девочкам на 8 марта',
    path: '/podarki/8-marta-devochkam',
    tone: 'rose',
    sections: [
      '/catalog/girls',
      '/catalog/girls/kukly',
      '/catalog/girls/igrovye-nabory',
      '/catalog/girls/pitomcy',
      '/catalog/girls/detskaya-kosmetika',
      '/catalog/creativity',
      '/catalog/creativity/muzykalnye-instrumenty',
    ],
  },
  {
    name: 'Подарки на годик',
    path: '/podarki/na-godik',
    tone: 'sky',
    sections: [
      '/catalog/kiddy',
      '/catalog/kiddy/razvivayushchie-igrushki',
      '/catalog/kiddy/tolokar',
      '/catalog/kiddy/katalki',
      '/catalog/kiddy/bizibordy/bizikuby',
    ],
  },
]
