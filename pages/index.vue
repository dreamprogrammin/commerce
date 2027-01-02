<script setup lang="ts">
import type {
  ProductWithGallery,
  RecommendedProduct,
} from '@/types'
import { useQuery } from '@tanstack/vue-query'
import { useHomeBanners } from '@/composables/home/useHomeBanners'
import { useHomeDiscounts } from '@/composables/home/useHomeDiscounts'
import { homeReserveInlineScript, useHomeReserve } from '@/composables/home/useHomeReserve'
import { useSlides } from '@/composables/slides/useSlides'
import {
  HOME_CHIPS_CATEGORY_LIMIT,
  HOME_STATIC_CHIPS,
} from '@/constants/homePlaceholders'
import { SHOP, SHOP_ADDRESS_PUBLIC, SHOP_ALTERNATE_NAMES } from '@/constants/shop'
import { homeShell, setShellOverride } from '@/lib/shell'
import { carouselContainerVariants } from '@/lib/variants'
import { useAuthStore } from '@/stores/auth'
import { usePersonalizationStore } from '@/stores/core/personalizationStore'
import { useProfileStore } from '@/stores/core/profileStore'
import { useCategoriesStore } from '@/stores/publicStore/categoriesStore'
import { useProductsStore } from '@/stores/publicStore/productsStore'
import { useRecommendationsStore } from '@/stores/publicStore/recommendationsStore'

import { useWishlistStore } from '@/stores/publicStore/wishlistStore'
import { composeHomeMeta } from '@/utils/seoDescription'

const authStore = useAuthStore()
const profileStore = useProfileStore()
const recommendationsStore = useRecommendationsStore()
const personalizationStore = usePersonalizationStore()
const productsStore = useProductsStore()
const wishlistStore = useWishlistStore()
const categoriesStore = useCategoriesStore()
const { slides, isLoading: isLoadingSlides, suspense: slidesSuspense } = useSlides()

const { isLoggedIn, user } = storeToRefs(authStore)
const { isAdmin } = storeToRefs(profileStore)
const { trigger: personalizationTrigger } = storeToRefs(personalizationStore)

definePageMeta({
  layout: 'shell',
  shell: homeShell,
  /*
   * Страница удерживается в памяти между переходами: при возврате она не
   * пересобирается, а оживает. Замер 31 августа (390px, CPU ×4): занятость
   * потока при возврате 847 → 183 мс, время до содержимого ~1500 → ~377 мс.
   *
   * Работает только потому, что главная и каталог теперь на одном макете:
   * NuxtPage лежит внутри NuxtLayout, и смена макета уничтожила бы страницу
   * вместе с ним.
   */
  keepalive: true,
})

const nuxtApp = useNuxtApp()
function getCachedData(key: string) {
  return nuxtApp.payload.data[key] || nuxtApp.static.data[key]
}

const alwaysContainedClass = carouselContainerVariants({ contained: 'always' })

interface HomePersonalData {
  recommended: RecommendedProduct[]
  wishlist: ProductWithGallery[]
}

// ✅ SSR prefetch — прогреваем дерево категорий для секции «Популярные категории»
useAsyncData(
  'home-ssr-critical',
  async () => {
    await categoriesStore.fetchCategoryData()
    return { ok: true }
  },
  { server: true, lazy: true, getCachedData },
)

/*
 * Слайды героя ждём на сервере — намеренно НЕ lazy, в отличие от блока выше.
 *
 * `useSlides()` это обычный useQuery без ожидания. Из-за этого Hero рисовался
 * тем состоянием, которое успевало сложиться к его очереди: на холодном
 * соединении с базой ответ не поспевал и в HTML уходил скелетон, на прогретом
 * — настоящий герой. При этом payload сериализуется позже рендера и слайды в
 * нём уже были. Клиент поднимал их из payload, рисовал герой поверх
 * закешированного скелетона — отсюда «Hydration completed but contains
 * mismatches» на `/` и мигание скелетоном.
 *
 * Бьёт это не по одному посетителю: у `/` стоит `swr: 600`, и случайно
 * снятый скелетон раздавался всем следующие десять минут.
 *
 * Замерено: закешированный ответ давал несовпадение 5 раз из 5, а свежий
 * рендер (`/?nocache=…`, мимо кеша) — 0 из 5.
 */
useAsyncData('home-slides-ssr', async () => {
  await slidesSuspense()
  return true
}, { server: true, getCachedData })

// TanStack Query — рекомендации (лента «Подобрали для вас»)
const recommendationsQueryKey = computed(() => [
  'home-recommendations',
  user.value?.id,
  personalizationTrigger.value,
  isLoggedIn.value,
])

// @ts-expect-error - Type instantiation depth issue with TanStack Query + Supabase complex types.
const {
  data: mainPersonalData,
  isLoading: isLoadingRecommendations,
  isFetching: isFetchingRecommendations,
} = useQuery<HomePersonalData>({
  queryKey: recommendationsQueryKey,
  queryFn: async (): Promise<HomePersonalData> => {
    const [recommended, wishlist] = await Promise.all([
      recommendationsStore.fetchRecommendations(),
      isLoggedIn.value
        ? wishlistStore.fetchWishlistProducts().then(() => wishlistStore.wishlistProducts)
        : Promise.resolve([]),
    ])

    return {
      recommended: recommended || [],
      wishlist: wishlist || [],
    }
  },
  staleTime: 5 * 60 * 1000,
  gcTime: 15 * 60 * 1000,
  refetchOnMount: false,
  refetchOnWindowFocus: false,
})

const recommendedProducts = computed<RecommendedProduct[]>(
  () => mainPersonalData.value?.recommended || [],
)
const wishlistProducts = computed<ProductWithGallery[]>(
  () => mainPersonalData.value?.wishlist || [],
)

const showRecommendationsSkeleton = computed(
  () =>
    (isLoadingRecommendations.value || isFetchingRecommendations.value)
    && (!mainPersonalData.value
      || (mainPersonalData.value.recommended.length === 0
        && mainPersonalData.value.wishlist.length === 0)),
)

/*
 * Новинки — вторая вкладка ряда «Хиты продаж», берутся на сервере: ссылки на
 * них должны быть в разметке сразу, а не после нажатия.
 */
const GUEST_FEED_SIZE = 10

// Баннеры и скидки уходят вместе с лентой, а не после неё: ждать их — ниже
const bannersRequest = useHomeBanners()
const discountsRequest = useHomeDiscounts()

const { data: guestFeedProducts, refresh: refreshGuestFeed } = await useAsyncData(
  'home-guest-feed',
  async () => {
    const { products } = await productsStore.fetchProducts(
      { categorySlug: 'all', sortBy: 'newest' },
      1,
      GUEST_FEED_SIZE,
    )
    return products
  },
  { default: () => [] as ProductWithGallery[] },
)

const { data: banners } = await bannersRequest
const { data: discounts } = await discountsRequest

/*
 * Кто вошёл, известно только браузеру: страница лежит в кеше одна на всех. До
 * монтирования клиент обязан рисовать то же, что уехало с сервера, — гостя.
 */
const hasMounted = ref(false)
onMounted(() => {
  hasMounted.value = true
  // Сервер новинок не отдал — добираем здесь, как и хиты (HomeHitsAndNew)
  if (!guestFeedProducts.value.length)
    void refreshGuestFeed()
})
const isBuyer = computed(() => hasMounted.value && isLoggedIn.value)

/**
 * Верхнего слайдера может не быть вовсе. Тогда страница начинается с белого
 * листа, а прозрачная шапка с белыми буквами стала бы на нём невидимой.
 */
const hasHero = computed(() =>
  banners.value.homepage_hero.length > 0 || isLoadingSlides.value || !!slides.value?.length,
)
setShellOverride(() => hasHero.value ? null : { header: 'default' })

/*
 * Резерв места под то, что приезжает после гидрации: полоску заказа, «Подобрали
 * для вас» и «Ваше избранное». Ставится по прошлому визиту инлайн-скриптом в
 * <head>, см. useHomeReserve. Пока данные едут, место держат заготовки.
 */
const reserve = useHomeReserve()
const pickedEl = ref<HTMLElement | null>(null)
const wishlistEl = ref<HTMLElement | null>(null)
const hasWishlistHint = ref(false)

onMounted(() => {
  hasWishlistHint.value = reserve.has('wishlist')
})

const showWishlist = computed(
  () => isBuyer.value && (wishlistProducts.value.length > 0 || (hasWishlistHint.value && showRecommendationsSkeleton.value)),
)
/** Подбирать не из чего — вместо ряда остаётся вопрос о возрасте. */
const showPicked = computed(
  () => isBuyer.value && (recommendedProducts.value.length > 0 || showRecommendationsSkeleton.value),
)

/*
 * Высота снимается наблюдателем, а не разово: в момент, когда ряд показали, его
 * картинки и карточки ещё встают на место.
 */
function rememberHeight(part: 'picked' | 'wishlist', el: Ref<HTMLElement | null>, isShown: () => boolean) {
  let observer: ResizeObserver | null = null
  watch(isShown, (shown) => {
    observer?.disconnect()
    observer = null
    if (!shown || !el.value)
      return
    observer = new ResizeObserver(() => reserve.save(part, el.value?.offsetHeight ?? 0))
    observer.observe(el.value)
  }, { flush: 'post' })
  onBeforeUnmount(() => observer?.disconnect())
}
rememberHeight('picked', pickedEl, () => showPicked.value)
rememberHeight('wishlist', wishlistEl, () => showWishlist.value && wishlistProducts.value.length > 0)

// Ряда в этот визит не оказалось — резерв снять, иначе останется пустая полоса
watch(mainPersonalData, (data) => {
  if (data && !data.wishlist.length) {
    reserve.drop('wishlist')
    hasWishlistHint.value = false
  }
  if (data && !data.recommended.length)
    reserve.drop('picked')
})

/*
 * У гостя персональных рядов нет, у админа нет полоски заказа. Без уборки после
 * выхода на главной остались бы пустые полосы.
 */
watch([isLoggedIn, isAdmin], ([loggedIn, admin]) => {
  // Только на клиенте: с immediate обработчик отрабатывает уже в setup.
  if (import.meta.server)
    return
  if (!loggedIn) {
    reserve.dropPersonal()
    hasWishlistHint.value = false
  }
  else if (admin) {
    reserve.drop('order')
  }
}, { immediate: true })

// --- Быстрые чипы: статические ссылки + корневые категории из menuTree ---
const chipItems = computed(() => {
  const roots = (categoriesStore.menuTree ?? [])
    .slice(0, HOME_CHIPS_CATEGORY_LIMIT)
    .map(r => ({
      id: r.slug,
      label: r.name,
      to: r.href || `/catalog/${r.slug}`,
      icon: r.icon_name || null,
    }))
  return [
    ...HOME_STATIC_CHIPS.map(c => ({ ...c, icon: null as string | null })),
    ...roots,
  ]
})

// ==========================================================================
// SEO — сохранено без изменений при редизайне
// ==========================================================================
const siteUrl = 'https://uhti.kz'
const siteName = 'Ухтышка'
/*
 * В заголовке НАМЕРЕННО оба написания названия.
 *
 * Search Console 17 августа: по запросу «uhti» (латиницей) Google показывал
 * три страницы сайта, и правовые собирали больше показов, чем главная —
 * /terms на 3-й позиции и /privacy-policy на 7-й против главной на 1.5,
 * при нуле кликов на всех. Причина в заголовках: «uhti» встречалось в title
 * только у правовых страниц, а у главной — лишь в адресах и canonical.
 * Теперь по этому запросу главная выигрывает по совпадению в заголовке.
 */
const metaTitle = `Купить детские игрушки в Алматы | ${siteName} (uhti.kz)`
// Сборка и почему так — в utils/seoDescription.ts (`composeHomeMeta`).
const metaDescription = composeHomeMeta(siteName)

const keywords = computed(() => {
  const baseKeywords = [
    'детские игрушки Алматы',
    'купить игрушки Алматы',
    'интернет магазин игрушек',
    'игрушки для детей',
    'развивающие игрушки',
    'конструкторы для детей',
    'куклы',
    'машинки',
    'мягкие игрушки',
    'настольные игры',
  ]
  return baseKeywords.join(', ')
})

const ogImageUrl = `${siteUrl}/og-home-toys.jpeg`

useSeoMeta({
  title: metaTitle,
  description: metaDescription,
  ogTitle: metaTitle,
  ogDescription: metaDescription,
  ogUrl: siteUrl,
  ogType: 'website',
  ogSiteName: siteName,
  ogLocale: 'ru_RU',
  ogLocaleAlternate: 'kk_KZ',
  ogImage: ogImageUrl,
  ogImageWidth: '1200',
  ogImageHeight: '630',
  ogImageAlt: `${siteName} - Детские игрушки`,
  twitterCard: 'summary_large_image',
  twitterSite: '@uhtikz',
  twitterCreator: '@uhtikz',
  twitterTitle: metaTitle,
  twitterDescription: metaDescription,
  twitterImage: ogImageUrl,
  twitterImageAlt: `${siteName} - Детские игрушки`,
  robots: useRobotsContent(
    'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
  ),
})

/*
 * `ToyStore`, а не `Store`, и часы по дням (аудит 24 сентября 2026): тип
 * магазина игрушек точнее говорит поиску, что здесь продаётся, а
 * `openingHoursSpecification` — вид часов, который Google разбирает для
 * карточки организации; строка `openingHours` осталась рядом.
 */
const storeSchema = {
  '@context': 'https://schema.org',
  '@type': 'ToyStore',
  '@id': `${siteUrl}/#store`,
  'name': `${siteName} - Магазин детских игрушек`,
  'alternateName': [siteName, ...SHOP_ALTERNATE_NAMES],
  'url': siteUrl,
  'image': ogImageUrl,
  'description': metaDescription,
  'telephone': '+7-702-537-94-73',
  'priceRange': '₸₸',
  /*
   * Способы оплаты — слово в слово те же, что у узла организации в `app.vue`.
   * Стояло `['Наличные', 'Карты', 'Каспи']`, и «Карты» пережили 16 сентября,
   * когда оплату картой убрали с оформления: соседний узел тогда поправили, а
   * этот пропустили, и разметка обещала способ, которого на сайте нет.
   */
  'paymentAccepted': 'Наличные при получении, перевод или QR через Kaspi',
  'currenciesAccepted': 'KZT',
  'openingHours': SHOP.openingHours,
  'openingHoursSpecification': [{
    '@type': 'OpeningHoursSpecification',
    'dayOfWeek': ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
    'opens': SHOP.opens,
    'closes': SHOP.closes,
  }],
  'address': {
    '@type': 'PostalAddress',
    'addressCountry': 'KZ',
    'addressLocality': 'Алматы',
    'streetAddress': SHOP.street,
    // Индекс назван владельцем 16 сентября 2026. Стоял 050058, OSM для этой
    // улицы давал 050024 — оба оказались мимо.
    'postalCode': '050061',
  },
  /*
   * КООРДИНАТ ЗДЕСЬ НЕТ НАМЕРЕННО.
   *
   * Стояли 43.222, 76.8512 — и это другой конец города: обратное
   * геокодирование даёт «улица Айриха, Ауэзовский район», а адрес строкой
   * выше называет мкр. Шапагат в Алатауском районе. Между точками 7,3 км.
   *
   * Адрес верный (проверено 16 сентября 2026: OSM знает «Аманкелді көшесі
   * (Шапағат), Алатау ауданы, Алматы»), а точка была неверной. Решение
   * владельца — убрать координаты, а не угадывать: ошибочная точка на карте
   * хуже, чем её отсутствие, и для покупателя, и для локального поиска.
   *
   * Когда адрес подтвердят с номером дома, координаты вернутся сюда же.
   * Ориентир по OSM для улицы из адреса: 43.2843, 76.8806.
   */
  'areaServed': {
    '@type': 'City',
    'name': 'Алматы',
    'containedInPlace': {
      '@type': 'Country',
      'name': 'Kazakhstan',
    },
  },
  /*
   * Связь с узлом организации из `app.vue`. Без неё в разметке главной лежали
   * ДВЕ сущности с одним адресом и телефоном: у организации почта и профили в
   * соцсетях, у магазина часы работы, — и поисковику приходилось догадываться,
   * что это одно и то же. Ссылка односторонняя намеренно: `#store` живёт
   * только на главной, а `#organization` — на каждой странице, и обратная
   * ссылка указывала бы в пустоту на всех остальных.
   */
  'parentOrganization': { '@id': `${siteUrl}/#organization` },
}

const collectionPageSchema = {
  '@context': 'https://schema.org',
  '@type': 'CollectionPage',
  '@id': `${siteUrl}/#collectionpage`,
  'url': siteUrl,
  'name': metaTitle,
  'description': metaDescription,
  'isPartOf': { '@id': `${siteUrl}/#website` },
}

useHead({
  meta: [
    {
      name: 'keywords',
      content: keywords.value || '',
    },
  ],
  link: [
    { rel: 'canonical', href: siteUrl },
    { rel: 'preconnect', href: 'https://fonts.googleapis.com', crossorigin: 'anonymous' },
    { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: 'anonymous' },
    { rel: 'dns-prefetch', href: 'https://gvsdevsvzgcivpphcuai.supabase.co' },
  ],
  script: [
    /*
     * Резерв места под персональные секции — ДО гидрации.
     * Зачем именно так и какие были замеры — в useHomeReserve.
     */
    {
      innerHTML: homeReserveInlineScript(),
    },
    // Магазин с дверью и часами — только когда он открыт: пока адрес скрыт, на
    // каждой странице и так есть узел интернет-магазина (app.vue)
    ...(SHOP_ADDRESS_PUBLIC
      ? [{
          type: 'application/ld+json',
          innerHTML: JSON.stringify(storeSchema),
          tagPosition: 'bodyClose' as const,
        }]
      : []),
    {
      type: 'application/ld+json',
      innerHTML: JSON.stringify(collectionPageSchema),
      tagPosition: 'bodyClose',
    },
  ],
})

useSchemaOrg([
  {
    '@type': 'BreadcrumbList',
    '@id': `${siteUrl}/#breadcrumb`,
    'itemListElement': [
      {
        '@type': 'ListItem',
        'position': 1,
        'name': 'Главная',
        'item': siteUrl,
      },
    ],
  },
  {
    '@type': 'WebPage',
    '@id': `${siteUrl}/#webpage`,
    'url': siteUrl,
    'name': metaTitle,
    'description': metaDescription,
    'inLanguage': 'ru-KZ',
    'isPartOf': { '@id': `${siteUrl}/#website` },
    'about': { '@id': `${siteUrl}/#organization` },
    'primaryImageOfPage': { '@type': 'ImageObject', 'url': ogImageUrl },
    'breadcrumb': { '@id': `${siteUrl}/#breadcrumb` },
    'speakable': {
      '@type': 'SpeakableSpecification',
      'cssSelector': ['h1', 'h2', '.prose'],
    },
  },
])

// Через useIndexableRobotsRule, а не напрямую: на превью правило должно
// становиться noindex по флагу site.indexable, см. composables/useRobotsContent.ts
useIndexableRobotsRule({ index: true, follow: true })
</script>

<template>
  <div>
    <!-- ✅ Скрытый SEO-текст: единственный h1 страницы -->
    <div class="sr-only">
      <h1>{{ siteName }} - Интернет-магазин детских игрушек в Казахстане</h1>
      <p>
        Купить детские игрушки в Алматы и по всему Казахстану. Развивающие
        игрушки, конструкторы, куклы, машинки, настольные игры и многое другое.
        Быстрая доставка, бонусная программа, гарантия качества.
      </p>
    </div>

    <HomeHero :posters="banners.homepage_hero" :slides="slides" :is-loading="isLoadingSlides" />

    <!-- Слайдов нет, а шапка до гидрации прозрачная: полоса под ней — того же
         цвета и высоты, что станет сама шапка -->
    <div v-if="!hasHero && !hasMounted" class="home-bar" aria-hidden="true" />

    <!-- Белый лист: снизу наезжает на слайд -->
    <div class="home-content" :class="{ 'home-content--flat': !hasHero }">
      <div class="lg:hidden">
        <HomeStickySearchRow />
      </div>

      <div class="home-stack" :class="alwaysContainedClass">
        <div class="home-top">
          <!-- Полоска активного заказа. Слот держит её прошлую высоту, чтобы
               страница не прыгала после гидрации. -->
          <div class="active-order-slot">
            <ClientOnly>
              <template v-if="isLoggedIn">
                <NuxtLink v-if="isAdmin" to="/admin" class="home-admin">
                  Перейти в панель администратора
                </NuxtLink>
                <HomeActiveOrderStatus v-else />
              </template>
            </ClientOnly>
          </div>
          <HomeCategoryChips :items="chipItems" />
        </div>

        <!-- Гость — вопрос о возрасте, он приходит с сервера. Вошедший — его
             подборка; если он уже заходил, вопрос не мелькает: класс home-buyer
             ставит скрипт в <head>, стили ниже. -->
        <div class="picked-slot">
          <div v-if="showPicked" ref="pickedEl" class="picked-slot__own">
            <HomeSection title="Подобрали для вас" to="/podbor" link="Смотреть все">
              <HomeProductRow :products="recommendedProducts" :placeholders="6" />
            </HomeSection>
          </div>
          <HomeAgeQuestion v-else class="picked-slot__guest" />
        </div>

        <HomePopularCategories :banners="banners.homepage_sections" />

        <HomeDiscountMosaic v-if="discounts" :mosaic="discounts" />

        <HomeHitsAndNew :newest="guestFeedProducts" :with-deal="!discounts" />

        <HomeBrandsRail :banners="banners.homepage_brands" />

        <HomeBonusStrip />

        <div v-if="showWishlist" ref="wishlistEl">
          <HomeSection title="Ваше избранное" to="/profile/wishlist" link="Смотреть все">
            <HomeProductRow :products="wishlistProducts" :placeholders="6" />
          </HomeSection>
        </div>
        <div v-else class="wishlist-slot" aria-hidden="true" />

        <HomeAboutShop />
      </div>
    </div>
  </div>
</template>

<style scoped>
/* Стили лежат в @layer components — почему, см. docs/SCOPED_STYLES_TAILWIND_LAYERS.md */
@layer components {
  .home-content {
    position: relative;
    z-index: 6;
    margin-top: -18px;
    background: #fff;
    border-radius: 22px 22px 0 0;
    /* Тень только сверху: снизу у листа её видеть не должно, там подвал */
    box-shadow: 0 -28px 28px -16px rgb(15 23 42 / 0.18);
  }

  /* Слайдера нет — и листу не на что наезжать */
  .home-content--flat {
    margin-top: 0;
    border-radius: 0;
    box-shadow: none;
  }

  /* Отступы между блоками — только здесь: у самих блоков внешних отступов нет */
  .home-stack {
    display: flex;
    flex-direction: column;
    gap: 32px;
  }

  .home-top {
    padding-top: 8px;
  }

  /* Место под то, что приезжает после гидрации. Переменные ставит скрипт из
     useHead по прошлому визиту; у гостя их нет — нет и пустых полос. */
  .active-order-slot {
    min-height: var(--active-order-reserve, 0px);
  }

  .picked-slot {
    min-height: var(--picked-reserve, 0px);
  }

  /* Поля ряда товаров не должны вылезать наружу: иначе высота, которую мы
     запоминаем, на 8px больше настоящей */
  .picked-slot__own {
    display: flow-root;
  }

  /* Заходил вошедшим: до его подборки на месте вопроса — серая заготовка той же
     высоты. Без :global(…): компилятор оставил бы от правила один .home-buyer,
     то есть спрятал бы страницу целиком. */
  .home-buyer .picked-slot__guest {
    height: var(--picked-reserve);
    background: var(--muted);
  }

  .home-buyer .picked-slot__guest :deep(*) {
    visibility: hidden;
  }

  /* Без резерва слот убирает за собой и промежуток, с резервом — оставляет */
  .wishlist-slot {
    height: var(--wishlist-reserve, 0px);
    margin-top: min(0px, calc(var(--wishlist-reserve, 0px) - 32px));
  }

  .home-bar {
    display: none;
  }

  .home-admin {
    display: block;
    margin-bottom: 12px;
    padding: 14px 16px;
    border-radius: 16px;
    background: var(--brand-surface);
    color: var(--primary);
    font-weight: 700;
    text-decoration: none;
  }

  @media (min-width: 1024px) {
    .home-content {
      margin-top: clamp(-60px, -4vw, -36px);
      border-radius: 28px 28px 0 0;
      box-shadow: 0 -30px 30px -20px rgb(0 0 0 / 0.07);
    }

    .home-content--flat {
      margin-top: 0;
      border-radius: 0;
      box-shadow: none;
    }

    .home-bar {
      display: block;
      height: 74px;
      background: var(--header-bg);
    }

    .home-stack {
      gap: 56px;
    }

    .home-top {
      padding-top: 28px;
    }

    .wishlist-slot {
      margin-top: min(0px, calc(var(--wishlist-reserve, 0px) - 56px));
    }
  }
}
</style>
