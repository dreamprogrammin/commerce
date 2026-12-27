/**
 * Подборки подарков к праздникам — `/podarki/<слаг>`.
 *
 * Зачем (27 декабря 2026). «Подарки на 8 марта девочкам» ищут 1 900 раз в
 * феврале, «что подарить девочкам на 8 марта в школе» — 1 300 (спрос по
 * Казахстану, `market_demand_monthly`), а у магазина не было ни одной страницы
 * про подарки: Search Console за 16 месяцев не показал нас по этим словам ни
 * разу. Половина запросов — родители, которые покупают одинаковое на весь
 * класс. Отсюда первый блок страницы и счёт на число девочек.
 *
 * Правила:
 *
 * 1. АДРЕС БЕЗ ГОДА, и страница не удаляется после праздника: Google просит
 *    держать для повторяющихся событий один постоянный адрес — вес копится
 *    год от года, а не начинается с нуля.
 * 2. Страниц МАЛО. Каждая — под настоящий спрос и со своим набором товаров.
 *    Десяток одинаковых «подарков на …» — это страницы-двойники, за них Google
 *    наказывает.
 * 3. В текстах нет чисел, которые протухают: цены и количество приходят из
 *    базы (`GiftFacts`), сроки и стоимость доставки — из констант.
 * 4. Товары отбирает правило (`utils/giftPages.ts`), а не список руками.
 */
import type { CatalogFaqItem } from './catalogStaticText'
import type { BudgetBand, ClassRules, GiftRules } from '@/utils/giftPages'
import { formatPrice, formatTenge } from '@/utils/formatPrice'
import { DELIVERY_ALMATY_AND_KZ, pluralRu } from '@/utils/seoDescription'
import { DELIVERY_PRICE, FREE_FROM } from './catalogStaticText'
import { REGIONAL_DELIVERY_COST_NOTE } from './index'

/** Живые числа страницы — их считает выборка. */
export interface GiftFacts {
  /** Самый дешёвый подарок на странице. */
  minPrice: number
  /** Подарки «всему классу», которых хватает на `classSize`: имя и цена. */
  forClass: { name: string, price: number }[]
}

export interface GiftPage {
  slug: string
  h1: string
  /** Число праздника — крупно на заставке. */
  digit: string
  /** Последняя крошка — короче заголовка. */
  crumb: string
  /** Раздел, из которого растёт страница: вторая крошка и ссылка «назад». */
  parent: { name: string, href: string }
  lead: string
  /** Кого считаем в блоке «всему классу»: 1, 2, 5. */
  kids: readonly [string, string, string]
  classTitle: string
  classLead: string
  /** Сколько детей стоит в счётчике сначала. */
  classSize: number
  budgetTitle: string
  budgetLead: string
  /** Разделы, где подарки можно посмотреть все. */
  sections: { name: string, href: string }[]
  /** Товары для заставки — по порядку желания; нет в наличии — берётся следующий. */
  heroSlugs: readonly string[]
  /** Картинка превью ссылки: 1200×630, файл в `public/`. Делает `scripts/gift-og.mjs`. */
  ogImage: string
  rules: GiftRules
  forClass: ClassRules
  bands: readonly BudgetBand[]
  perBand: number
  description: (facts: GiftFacts) => string
  html: string
  faq: (facts: GiftFacts) => CatalogFaqItem[]
}

/** Бюджеты у всех страниц одни: так думают о подарке — «до пяти», «до десяти». */
const BANDS: readonly BudgetBand[] = [
  { id: 'do-5000', title: `До ${formatTenge(5_000)}`, from: 0, to: 5_000 },
  { id: 'do-10000', title: `${formatPrice(5_000)}–${formatTenge(10_000)}`, from: 5_000, to: 10_000 },
  { id: 'ot-10000', title: `Дороже ${formatTenge(10_000)}`, from: 10_000, to: Number.POSITIVE_INFINITY },
]

/** «Всему классу» у всех страниц одно: до трёх тысяч и не меньше восьми одинаковых. */
const FOR_CLASS: ClassRules = { maxPrice: 3_000, minPieces: 8 }

const EIGHTH_OF_MARCH: GiftPage = {
  slug: '8-marta-devochkam',
  h1: 'Подарки девочкам на 8 марта',
  digit: '8',
  crumb: 'Подарки на 8 марта',
  parent: { name: 'Девочкам', href: '/catalog/girls' },
  lead: 'Одинаковые подарки на весь класс и подарок для дочки, внучки или сестры. Здесь только то, что сейчас есть в наличии.',
  kids: ['девочка', 'девочки', 'девочек'],
  classTitle: 'Что подарить девочкам на 8 марта в школе и садике',
  classLead: `Одинаковые подарки до ${formatTenge(FOR_CLASS.maxPrice)}, каждого — от ${FOR_CLASS.minPieces}\u00A0штук в наличии. Укажите, сколько девочек, — посчитаем сумму на всех.`,
  classSize: 12,
  budgetTitle: 'Подарок девочке на 8 марта по бюджету',
  budgetLead: 'Для дочки, внучки, сестры или племянницы — от небольшого знака внимания до главного подарка.',
  sections: [
    { name: 'Куклы', href: '/catalog/girls/kukly' },
    { name: 'Игровые наборы', href: '/catalog/girls/igrovye-nabory' },
    { name: 'Питомцы', href: '/catalog/girls/pitomcy' },
    { name: 'Детская косметика', href: '/catalog/girls/detskaya-kosmetika' },
    { name: 'Творчество', href: '/catalog/creativity' },
    { name: 'Музыкальные инструменты', href: '/catalog/creativity/muzykalnye-instrumenty' },
  ],
  heroSlugs: [
    'krylya-fei-muzykalnye-flying-wings-606-21-svetyashchiesya-dlya-karnavala-i-utrennikov-ot-3-let',
    'antistress-brelok-keykap-hzjj-9-9-mehanicheskih-klavish-led-podsvetka-dlya-detey-ot-6-let',
    'detskiy-fotoapparat-edinorog-s-mgnovennoy-pechatyu-48-mp-25k-karta-pamyati-v-podarok',
  ],
  ogImage: '/images/podarki-8-marta-devochkam.jpg',
  rules: {
    gender: 'female',
    unisexSections: [
      'girls',
      'creativity',
      'games',
      'mylnye-puzyri',
      'raketki-i-badminton',
      'interaktivnye-igrushki',
      'konstruktory-devochkam',
    ],
    excludedSlugs: [
      // «Для всех», но это робот-ракета и собака «для мальчика» — не к 8 марта
      'robot-raketa-rong-xian-yi-zr175-space-rocket-svet-zvuk-dvizhenie-plastik-ot-3-let',
      'robot-sobaka-essa-toys-8213-20-x-10-x-16-sm-siniy-dvizheniya-i-zvuki-tancuet-3-6-let',
      // Адвент-календарь — подарок к Новому году
      'advent-kalendar-s-kosmetikoy-ld6062-27-kosmeticheskih-syurprizov-dlya-devochek-22x28-sm',
    ],
    ageFrom: 36,
    ageTo: 144,
  },
  forClass: FOR_CLASS,
  bands: BANDS,
  perBand: 10,
  description: ({ minPrice }) =>
    `Подарки девочкам на 8 марта от ${formatTenge(minPrice)}: одинаковые на весь класс и для дочки — куклы, игровые наборы, творчество. ${DELIVERY_ALMATY_AND_KZ}.`,
  html: `
<h2>Как выбрать подарок по возрасту</h2>
<h3>3–5 лет</h3>
<p>В этом возрасте играют «в дом», «в магазин» и «в больницу», поэтому лучше
всего идут <a href="/catalog/girls/igrovye-nabory">игровые наборы</a>: посуда,
кухня, чемоданчик доктора, супермаркет. Второй верный вариант —
<a href="/catalog/girls/pitomcy">питомцы</a>, которые ходят и поют.</p>
<h3>6–8 лет</h3>
<p>Куклу уже не укладывают спать, а наряжают и ставят в позы: смотрите
<a href="/catalog/girls/kukly">куклы</a> с шарнирами и сменной одеждой и сюрпризы
<a href="/catalog/girls/kukly/kukly-lol">L.O.L.</a> Тем, кто любит делать руками, —
<a href="/catalog/creativity">наборы для творчества и опытов</a>.</p>
<h3>9 лет и старше</h3>
<p>Радует вещь, которой пользуются, а не игрушка «для маленьких»: фотоаппарат с
мгновенной печатью, набор для маникюра, синтезатор, брелок-антистресс. Они лежат
в разделах <a href="/catalog/creativity">Творчество</a> и
<a href="/catalog/girls/detskaya-kosmetika">Детская косметика</a>.</p>

<h2>Подарки на весь класс: на что смотреть</h2>
<ul>
<li>Берите одинаковое всем: разные подарки девочки сравнят сразу.</li>
<li>Смотрите возраст с коробки — он подписан под каждым подарком. Садику подойдёт
«3+», школьницам лучше «6+».</li>
<li>Закажите на один больше, чем в списке: в класс могла прийти новенькая.</li>
</ul>
`.trim(),
  faq: ({ forClass }) => [
    ...(forClass.length
      ? [{
          q: 'Что подарить девочкам на 8 марта в школе?',
          a: `Одинаковые небольшие подарки, чтобы никому не было обидно. Сейчас на класс из 12 девочек хватит, например: ${forClass.slice(0, 4).map(p => `${p.name} — ${formatTenge(p.price)}`).join('; ')}.`,
        }, {
          q: 'Сколько денег собрать на подарки классу?',
          a: `Цену подарка умножьте на число девочек. На 12 ${pluralRu(12, 'девочку', 'девочки', 'девочек')} по ${formatTenge(forClass[0]!.price)} выйдет ${formatTenge(forClass[0]!.price * 12)}. Счётчик в начале страницы посчитает это для вашего класса, а от ${FREE_FROM} курьер по Алматы бесплатный.`,
        }]
      : []),
    {
      q: 'Когда заказать, чтобы успеть к 8 марта?',
      a: 'По Алматы доставка идёт 1–3 рабочих дня, по Казахстану — 3–7. В школе и садике поздравляют накануне, поэтому в Алматы лучше заказать до 1 марта, а в другой город — до 22 февраля.',
    },
    {
      q: 'Сколько стоит доставка?',
      a: `Самовывоз в Алматы бесплатный. Курьер по Алматы — ${DELIVERY_PRICE}, от ${FREE_FROM} — бесплатно. В другие города отправляем Kazpost или CDEK: ${REGIONAL_DELIVERY_COST_NOTE}.`,
    },
    {
      q: 'Можно ли вернуть подарок, если он не подошёл?',
      a: 'Да, в течение 14 календарных дней после получения, если товаром не пользовались, а упаковка, ярлыки и чек сохранились.',
    },
  ],
}

export const GIFT_PAGES: readonly GiftPage[] = [EIGHTH_OF_MARCH]

export function giftPagePath(slug: string): string {
  return `/podarki/${slug}`
}

export function giftPageBySlug(slug: string): GiftPage | undefined {
  return GIFT_PAGES.find(page => page.slug === slug)
}
