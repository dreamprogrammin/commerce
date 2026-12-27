/**
 * Ссылки на подборки подарков — отдельно от самих подборок
 * (`constants/giftPages.ts`): их показывают главная и разделы каталога, и
 * тащить туда тексты подборок незачем. Совпадение с подборками держит тест
 * (`tests/utils/giftPages.test.ts`).
 */
export interface GiftLink {
  name: string
  path: string
  /** Разделы, под товарами которых стоит ссылка: «родитель» подборки и те, на которые она ведёт сама. */
  sections: readonly string[]
}

export const GIFT_LINKS: readonly GiftLink[] = [
  {
    name: 'Подарки девочкам на 8 марта',
    path: '/podarki/8-marta-devochkam',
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
]
