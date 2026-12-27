/**
 * Подборки подарков — `/podarki/<слаг>`.
 *
 * Зачем (27 декабря 2026). «Подарки на 8 марта девочкам» ищут 1 900 раз в
 * феврале, «что подарить девочкам на 8 марта в школе» — 1 300; «что подарить
 * ребенку на годик» с соседними фразами — около 6 600 раз в год, без сезона
 * (Казахстан, `market_demand_monthly`; фразы с одинаковым рядом по месяцам
 * считаны один раз). А у магазина не было ни одной страницы про подарки: Search
 * Console за 16 месяцев не показал нас по этим словам ни разу.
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
 * 5. Первый блок — под то, что нужно именно к этому дню: к 8 марта —
 *    одинаковое на весь класс, к году — каталка для первых шагов.
 */
import type { CatalogFaqItem } from './catalogStaticText'
import type { GiftTone } from './giftLinks'
import type { ClassRules, GiftRules, GiftShelf } from '@/utils/giftPages'
import { formatPrice, formatTenge } from '@/utils/formatPrice'
import { DELIVERY_ALMATY_AND_KZ, pluralRu } from '@/utils/seoDescription'
import { DELIVERY_PRICE, FREE_FROM } from './catalogStaticText'
import { REGIONAL_DELIVERY_COST_NOTE } from './index'

export interface GiftFact {
  name: string
  price: number
}

/** Живые числа страницы — их считает выборка. */
export interface GiftFacts {
  minPrice: number
  maxPrice: number
  /** Подарки «всему классу», которых хватает на обычный класс. */
  forClass: readonly GiftFact[]
  /** Товары полки по её id, в порядке страницы. */
  shelves: Readonly<Record<string, readonly GiftFact[]>>
}

/** «Всему классу»: счётчик детей и сумма на всех. */
export interface GiftClass extends ClassRules {
  /** Кого считаем: 1, 2, 5. */
  kids: readonly [string, string, string]
  title: string
  lead: string
}

export interface GiftBlock {
  id: string
  title: string
  lead: string
  shelves: readonly GiftShelf[]
}

export interface GiftPage {
  slug: string
  h1: string
  /** Число праздника — крупно на заставке. */
  digit: string
  tone: GiftTone
  /** Последняя крошка — короче заголовка. */
  crumb: string
  /** Раздел, из которого растёт страница: вторая крошка и ссылка «назад». */
  parent: { name: string, href: string }
  lead: string
  /** Кнопки заставки: подпись (до 14 знаков — иначе на телефоне кнопки встанут друг под другом) и id блока, к которому прокрутить. */
  jumps: readonly { label: string, to: string }[]
  /** Есть только у праздников, где дарят одинаковое всем. */
  forClass?: GiftClass
  blocks: readonly GiftBlock[]
  /** Сколько товаров на полке — не больше. */
  perShelf: number
  /** Разделы, где подарки можно посмотреть все. */
  sections: { name: string, href: string }[]
  /** Товары для заставки — по порядку желания; нет в наличии — берётся следующий. */
  heroSlugs: readonly string[]
  /** Картинка превью ссылки: 1200×630, файл в `public/`. Делает `scripts/gift-og.mjs`. */
  ogImage: string
  rules: GiftRules
  /** Заголовок для поиска: без названия магазина, до 55 знаков. `null` — товаров нет. */
  title: (facts: GiftFacts | null) => string
  description: (facts: GiftFacts) => string
  html: string
  faq: (facts: GiftFacts) => CatalogFaqItem[]
}

/** «Кактус — 2 190 ₸; Брелок — 1 290 ₸». */
function listed(gifts: readonly GiftFact[]): string {
  return gifts.map(gift => `${gift.name} — ${formatTenge(gift.price)}`).join('; ')
}

/** Бюджеты: так думают о подарке — «до пяти», «до десяти». */
const BUDGET_SHELVES: readonly GiftShelf[] = [
  { id: 'do-5000', title: `До ${formatTenge(5_000)}`, to: 5_000 },
  { id: 'do-10000', title: `${formatPrice(5_000)}–${formatTenge(10_000)}`, from: 5_000, to: 10_000 },
  { id: 'ot-10000', title: `Дороже ${formatTenge(10_000)}`, from: 10_000 },
]

const DELIVERY_ANSWER = `Самовывоз в Алматы бесплатный. Курьер по Алматы — ${DELIVERY_PRICE}, от ${FREE_FROM} — бесплатно. В другие города отправляем Kazpost или CDEK: ${REGIONAL_DELIVERY_COST_NOTE}.`

/** «Всему классу» у всех праздников одно: до трёх тысяч и не меньше восьми одинаковых. */
const FOR_CLASS: ClassRules = { maxPrice: 3_000, minPieces: 8, size: 12 }

const EIGHTH_OF_MARCH: GiftPage = {
  slug: '8-marta-devochkam',
  h1: 'Подарки девочкам на 8 марта',
  digit: '8',
  tone: 'rose',
  crumb: 'Подарки на 8 марта',
  parent: { name: 'Девочкам', href: '/catalog/girls' },
  lead: 'Одинаковые подарки на весь класс и подарок для дочки, внучки или сестры. Здесь только то, что сейчас есть в наличии.',
  jumps: [
    { label: 'Всему классу', to: 'klassu' },
    { label: 'Дочке, внучке', to: 'dochke' },
  ],
  // Половина спроса к 8 марта — родители, которые покупают одинаковое на весь класс
  forClass: {
    ...FOR_CLASS,
    kids: ['девочка', 'девочки', 'девочек'],
    title: 'Что подарить девочкам на 8 марта в школе и садике',
    lead: `Одинаковые подарки до ${formatTenge(FOR_CLASS.maxPrice)}, каждого — от ${FOR_CLASS.minPieces}\u00A0штук в наличии. Укажите, сколько девочек, — посчитаем сумму на всех.`,
  },
  blocks: [{
    id: 'dochke',
    title: 'Подарок девочке на 8 марта по бюджету',
    lead: 'Для дочки, внучки, сестры или племянницы — от небольшого знака внимания до главного подарка.',
    shelves: BUDGET_SHELVES,
  }],
  perShelf: 10,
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
    sections: [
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
  title: facts => `Подарки девочкам на 8 марта в Алматы${facts ? ` — от ${formatTenge(facts.minPrice)}` : ''}`,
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
          a: `Одинаковые небольшие подарки, чтобы никому не было обидно. Сейчас на класс из 12 девочек хватит, например: ${listed(forClass.slice(0, 4))}.`,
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
      a: DELIVERY_ANSWER,
    },
    {
      q: 'Можно ли вернуть подарок, если он не подошёл?',
      a: 'Да, в течение 14 календарных дней после получения, если товаром не пользовались, а упаковка, ярлыки и чек сохранились.',
    },
  ],
}

/*
 * ── На годик ────────────────────────────────────────────────────────────────
 *
 * Ищут весь год: «что подарить ребенку на годик», «…мальчику», «…девочке»,
 * «…на 1 год». Рядом в подсказках Google — «что подарить на тусау кесер
 * мальчику» и «…девочке»: обряд проводят, когда ребёнок делает первые шаги,
 * чаще всего около года. Поэтому первым стоят каталки и толокары.
 */

/** Полки, где всё подходит с года: из них берём примеры в ответы. */
const FROM_ONE_YEAR = ['pervye-shagi', 'do-5000', 'ot-5000']

/**
 * Примеры для ответа: имя начинается с русского слова («Huanger HE0811 синий»
 * без фото ничего не скажет), и каждая вещь — своего вида, а не три толокара.
 */
function examples(gifts: readonly GiftFact[], limit: number): GiftFact[] {
  const kinds = new Set<string>()
  return gifts.filter(({ name }) => {
    const kind = name.split(' ')[0]!
    return /^\p{Script=Cyrillic}/u.test(name) && !kinds.has(kind) && kinds.add(kind)
  }).slice(0, limit)
}

const FIRST_BIRTHDAY: GiftPage = {
  slug: 'na-godik',
  h1: 'Что подарить ребёнку на годик',
  digit: '1',
  tone: 'sky',
  crumb: 'Подарки на годик',
  parent: { name: 'Малышам', href: '/catalog/kiddy' },
  lead: 'Игрушки мальчику и девочке на первый день рождения и на тұсау кесу. Подобраны по возрасту с коробки, всё в наличии.',
  jumps: [
    { label: 'Первые шаги', to: 'pervye-shagi' },
    { label: 'Развивающие', to: 'razvivayushchie' },
  ],
  blocks: [
    {
      id: 'pervye-shagi',
      title: 'Каталки и толокары — для первых шагов и тұсау кесу',
      lead: 'Тұсау кесу (тусау кесер) проводят, когда малыш делает первые шаги. К этому дню подойдёт ходунок-каталка, за которую он держится и идёт, или толокар: на нём сидят и отталкиваются ногами.',
      shelves: [{
        id: 'pervye-shagi',
        sections: ['tolokar', 'katalki'],
        slugs: [
          'huanger-he0811-siniy-3-v-1-bizibord-pianino-slonik-doska-dlya-risovaniya-sorter-31x40x40-sm-do-3-let',
          'huanger-he0829-3-v-1-muzykalnaya-panel-stolik-pianino-15-melodiy-sorter-49x43-sm-ot-6-mesyacev',
        ],
        ageTo: 12,
      }],
    },
    {
      id: 'razvivayushchie',
      title: 'Развивающие игрушки для детей 1 года',
      lead: 'В год малыш складывает и вынимает, нажимает и слушает, берёт мелкое двумя пальцами. Поэтому здесь сортеры, пирамидки, бизиборды и говорящие книги.',
      shelves: [
        { id: 'do-5000', title: `До ${formatTenge(5_000)}`, to: 5_000, ageTo: 12 },
        { id: 'ot-5000', title: `Дороже ${formatTenge(5_000)}`, from: 5_000, ageTo: 12 },
      ],
    },
    {
      id: 'na-vyrost',
      title: 'На вырост: с полутора лет',
      lead: 'Если игрушек уже много, подарите то, до чего малыш скоро дорастёт. На коробке у этих игрушек — от 18 месяцев: до этого возраста подарок лучше убрать.',
      shelves: [{ id: 'na-vyrost', ageFrom: 13 }],
    },
  ],
  perShelf: 10,
  sections: [
    { name: 'Развивающие игрушки', href: '/catalog/kiddy/razvivayushchie-igrushki' },
    { name: 'Толокары', href: '/catalog/kiddy/tolokar' },
    { name: 'Каталки', href: '/catalog/kiddy/katalki' },
    { name: 'Бизикубы', href: '/catalog/kiddy/bizibordy/bizikuby' },
  ],
  heroSlugs: [
    'tolokar-mashinka-sport-5566b-goluboy-so-zvukovymi-i-svetovymi-effektami-60h28h37-sm',
    'razvivayushchaya-pogremushka-brelok-hola-e8996-mashinka-so-svetom-i-zvukom-15x6x21-sm-dlya-detey-ot-9-mesyacev',
    'hodunok-katalka-huanger-he0810-rozovyy-3-v-1-bizibord-pianino-slonik-doska-dlya-risovaniya-sorter-31x40x40-sm-do-3-let',
  ],
  ogImage: '/images/podarki-na-godik.jpg',
  rules: {
    gender: null,
    sections: ['kiddy'],
    ageFrom: 6,
    ageTo: 18,
  },
  title: facts => `Что подарить ребёнку на годик${facts ? `: игрушки от ${formatTenge(facts.minPrice)}` : ''}`,
  description: ({ minPrice }) =>
    `Подарки на годик и тұсау кесу мальчику и девочке от ${formatTenge(minPrice)}: каталки, толокары, бизиборды, сортеры. ${DELIVERY_ALMATY_AND_KZ}.`,
  html: `
<h2>Как выбрать подарок годовалому ребёнку</h2>
<p>Смотрите не на дату рождения, а на то, чем малыш занят сейчас.</p>
<h3>Встаёт и ходит у опоры</h3>
<p>Подойдёт <a href="/catalog/kiddy/katalki">каталка</a>, которую он толкает
перед собой, а чуть позже — <a href="/catalog/kiddy/tolokar">толокар</a>, на
котором едет сам.</p>
<h3>Всё складывает и вынимает</h3>
<p>Это время сортеров, пирамидок и
<a href="/catalog/kiddy/bizibordy/bizikuby">бизикубов</a>: фигурка проходит в своё
окошко, кольцо надевается на стержень, рычажок щёлкает.</p>
<h3>Нажимает и слушает</h3>
<p>Выбирайте говорящие книги, пианино и погремушки с музыкой — они лежат в
<a href="/catalog/kiddy/razvivayushchie-igrushki">развивающих игрушках</a>. Если в
доме ценят тишину, посмотрите в описании, регулируется ли громкость.</p>

<h2>Подарок от бабушки, крёстной или гостя</h2>
<ul>
<li>От бабушки с дедушкой или крёстной — одна большая вещь, которой хватит
надолго: толокар, каталка или бизикуб.</li>
<li>От гостя — игрушка поменьше: книга, сортер, погремушка.</li>
<li>От всей компании — вместо пяти маленьких подарков один крупный, вскладчину.</li>
</ul>

<h2>Что проверить перед покупкой</h2>
<ul>
<li>Возраст на коробке: в игрушке для детей до трёх лет не должно быть мелких
деталей.</li>
<li>Батарейки: их часто нет в комплекте. Посмотрите в описании и положите к подарку свои.</li>
<li>Место дома: спросите родителей, есть ли куда поставить толокар или столик и
не купили ли они такой же.</li>
</ul>
`.trim(),
  faq: ({ minPrice, maxPrice, shelves }) => {
    const all = FROM_ONE_YEAR.flatMap(id => shelves[id] ?? [])
    const inColor = (color: RegExp) => examples(all.filter(gift => color.test(gift.name)), 3)
    const blue = inColor(/голуб|син(?:ий|яя|ее)/i)
    const pink = inColor(/розов/i)
    const steps = examples(shelves['pervye-shagi'] ?? [], 3)
    const modest = examples(shelves['do-5000'] ?? [], 3)
    return [
      {
        q: 'Что подарить на годик мальчику?',
        a: `То же, что и девочке: в год все катают, складывают и нажимают. Выбирайте по тому, чего ещё нет дома, а цвет — по вкусу.${blue.length ? ` Из голубых и синих сейчас в наличии: ${listed(blue)}.` : ''}`,
      },
      {
        q: 'Что подарить на годик девочке?',
        a: `Каталку, толокар, бизиборд, сортер или говорящую книгу: в год игрушки у девочек и мальчиков одни.${pink.length ? ` Из розовых сейчас в наличии: ${listed(pink)}.` : ''}`,
      },
      ...(steps.length
        ? [{
            q: 'Что подарить на тусау кесер мальчику и девочке?',
            a: `На тұсау кесу малыш делает первые шаги, поэтому подойдёт вещь для них: ходунок-каталка или толокар. Сейчас в наличии, например: ${listed(steps)}.`,
          }]
        : []),
      ...(modest.length
        ? [{
            q: 'Сколько стоит подарок на годик?',
            a: `На этой странице — от ${formatTenge(minPrice)} до ${formatTenge(maxPrice)}. До ${formatTenge(5_000)} можно взять, например: ${listed(modest)}.`,
          }]
        : []),
      {
        q: 'Успеет ли подарок ко дню рождения?',
        a: `По Алматы доставка идёт 1–3 рабочих дня, по Казахстану — 3–7. ${DELIVERY_ANSWER}`,
      },
      {
        q: 'А если такую игрушку уже подарили?',
        a: 'Её можно вернуть в течение 14 календарных дней после получения, если игрушкой не пользовались, а упаковка, ярлыки и чек сохранились.',
      },
    ]
  },
}

export const GIFT_PAGES: readonly GiftPage[] = [EIGHTH_OF_MARCH, FIRST_BIRTHDAY]

export function giftPagePath(slug: string): string {
  return `/podarki/${slug}`
}

export function giftPageBySlug(slug: string): GiftPage | undefined {
  return GIFT_PAGES.find(page => page.slug === slug)
}
