<script setup lang="ts">
import type { GiftFacts } from '@/constants/giftPages'
import type { BaseProduct, Database } from '@/types'
import type { GiftCandidate, GiftCategory } from '@/utils/giftPages'
import { GIFT_TONES } from '@/constants/giftLinks'
import { giftPageBySlug, giftPagePath } from '@/constants/giftPages'
import { pageShell } from '@/lib/shell'
import { carouselContainerVariants } from '@/lib/variants'
import { allGifts, orderLimit, selectGifts, shortGiftName } from '@/utils/giftPages'
import { offerPrice } from '@/utils/offerSchema'
import { PRODUCT_TILE_SELECT_BELOW_FOLD, toProductTiles } from '@/utils/productTiles'
import { failSsrOnDbError } from '@/utils/ssrDbError'

/**
 * Подборка подарков — `/podarki/<слаг>`. Зачем она, откуда тексты и правила
 * отбора — в `constants/giftPages.ts`.
 */
definePageMeta({ layout: 'shell', shell: pageShell, key: route => route.path })

const route = useRoute()
const page = giftPageBySlug(String(route.params.slug))
if (!page)
  throw createError({ statusCode: 404, statusMessage: 'Такой подборки нет', fatal: true })

const supabase = useSupabaseClient<Database>()
const containerClass = carouselContainerVariants({ contained: 'always' })

const { data, pending, error } = await useAsyncData(
  `gift-page-${page.slug}`,
  async () => {
    /*
     * Два шага, а не один. Правилам отбора фото не нужны, а у 120 товаров
     * «девочкам и всем» они весят больше всего остального: сначала лёгкие
     * строки, потом плитки — только у тех сорока, что встанут на страницу.
     */
    const { gender, ageFrom, ageTo } = page.rules
    const suitable = supabase
      .from('products')
      .select('id, slug, price, final_price, stock_quantity, gender, min_age_months, category_id, brand_id')
      .eq('is_active', true)
      .gt('stock_quantity', 0)
      .gte('min_age_months', ageFrom)
      .lte('min_age_months', ageTo)
    const [products, categories] = await Promise.all([
      gender ? suitable.in('gender', [gender, 'unisex']) : suitable,
      supabase.from('categories').select('id, slug, parent_id'),
    ])
    // Сбой базы — не «подарков нет»: пустая страница легла бы в кеш на сутки
    if (products.error || categories.error)
      throw products.error ?? categories.error

    const picked = selectGifts(products.data as GiftCandidate[], categories.data as GiftCategory[], page)
    const ids = allGifts(picked).map(p => p.id)
    if (!ids.length)
      return { forClass: [], shelves: [], ages: {} }

    const tiles = await supabase
      .from('products')
      .select(PRODUCT_TILE_SELECT_BELOW_FOLD)
      .in('id', ids)
    if (tiles.error)
      throw tiles.error

    const byId = new Map(toProductTiles(tiles.data ?? []).map(tile => [tile.id, tile as unknown as BaseProduct]))
    const toTiles = (list: GiftCandidate[]) => list.map(p => byId.get(p.id)).filter(p => p !== undefined)
    return {
      forClass: toTiles(picked.forClass),
      shelves: picked.shelves.map(shelf => ({ id: shelf.id, products: toTiles(shelf.products) })),
      ages: Object.fromEntries(picked.forClass.map(p => [p.id, p.min_age_months ?? 0])) as Record<string, number>,
    }
  },
  { lazy: true, server: true },
)
failSsrOnDbError(error.value, 'подборку подарков')

const forClass = computed(() => data.value?.forClass ?? [])
const shelves = computed(() => data.value?.shelves ?? [])
const ages = computed(() => data.value?.ages ?? {})
const allProducts = computed(() => allGifts({ forClass: forClass.value, shelves: shelves.value }))
const hasProducts = computed(() => allProducts.value.length > 0)

/** Блоки с товарами: пустых полок и заголовков над пустотой на странице нет. */
const blocks = computed(() => {
  const onShelf = new Map(shelves.value.map(shelf => [shelf.id, shelf.products]))
  return page.blocks
    .map(block => ({
      ...block,
      shelves: block.shelves
        .map(({ id, title }) => ({ id, title, products: onShelf.get(id) ?? [] }))
        .filter(shelf => shelf.products.length > 0),
    }))
    .filter(block => block.shelves.length > 0)
})
const jumps = computed(() => page.jumps.filter(({ to }) =>
  to === 'klassu' ? forClass.value.length > 0 : blocks.value.some(block => block.id === to)))

/** Заставка: товары по списку страницы, а если проданы — самый дорогой с каждой полки. */
const shots = computed(() => {
  const withPhoto = allProducts.value.filter(p => p.slug && p.product_images?.[0]?.image_url)
  const wanted = page.heroSlugs.map(slug => withPhoto.find(p => p.slug === slug)).filter(p => p !== undefined)
  const spare = shelves.value.map(shelf => shelf.products.filter(p => withPhoto.includes(p)).at(-1)).filter(p => p !== undefined)
  return [...new Set([...wanted, ...spare])].slice(0, 3).map(p => ({
    slug: p.slug!,
    name: p.name,
    image: p.product_images![0]!.image_url!,
    price: offerPrice(p),
  }))
})

const toFact = (p: BaseProduct) => ({ name: shortGiftName(p.name), price: offerPrice(p) })
const facts = computed((): GiftFacts => {
  const prices = allProducts.value.map(offerPrice)
  return {
    minPrice: prices.length ? Math.min(...prices) : 0,
    maxPrice: prices.length ? Math.max(...prices) : 0,
    forClass: forClass.value.filter(p => orderLimit(p.stock_quantity) >= (page.forClass?.size ?? 0)).map(toFact),
    shelves: Object.fromEntries(shelves.value.map(shelf => [shelf.id, shelf.products.map(toFact)])),
  }
})
const faq = computed(() => page.faq(facts.value))

// ─── SEO ─────────────────────────────────────────────────────────────────────
const siteUrl = 'https://uhti.kz'
const pageUrl = `${siteUrl}${giftPagePath(page.slug)}`
const metaTitle = computed(() => `${page.title(hasProducts.value ? facts.value : null)} | Ухтышка`)
const metaDescription = computed(() => page.description(facts.value))
const ogImage = `${siteUrl}${page.ogImage}`

const breadcrumbs = [
  { id: 'parent', name: page.parent.name, href: page.parent.href },
  { id: page.slug, name: page.crumb },
]
useBreadcrumbSchema([
  { name: page.parent.name, path: page.parent.href },
  { name: page.crumb },
])

// Пустая подборка в индекс не идёт — правило общее с новинками и акциями
const robotsIndexable = useRobotsContent('index, follow')
const robotsEmpty = useRobotsContent('noindex, follow')
useIndexableRobotsRule(computed(() => hasProducts.value
  ? { index: true, follow: true }
  : { noindex: true, follow: true }))

useHead(() => ({
  title: metaTitle.value,
  link: [{ rel: 'canonical', href: pageUrl }],
  meta: [
    { name: 'description', content: metaDescription.value },
    { property: 'og:title', content: page.h1 },
    { property: 'og:description', content: metaDescription.value },
    { property: 'og:url', content: pageUrl },
    { property: 'og:type', content: 'website' },
    { property: 'og:site_name', content: 'Ухтышка' },
    { property: 'og:image', content: ogImage },
    { property: 'og:image:width', content: '1200' },
    { property: 'og:image:height', content: '630' },
    { property: 'og:image:alt', content: page.h1 },
    { name: 'twitter:card', content: 'summary_large_image' },
    { name: 'twitter:title', content: page.h1 },
    { name: 'twitter:description', content: metaDescription.value },
    { name: 'twitter:image', content: ogImage },
    { name: 'robots', content: hasProducts.value ? robotsIndexable : robotsEmpty },
  ],
}))

/*
 * Разметка: страница-подборка, список товаров ссылками и вопросы — ровно те,
 * что видны ниже. Цены и остатки в список не кладём: полная разметка товара
 * стоит на его карточке, а список по правилам Google — только позиции и адреса.
 */
useSchemaOrg(computed(() => hasProducts.value
  ? [
      {
        '@type': 'CollectionPage',
        '@id': `${pageUrl}#collection`,
        'name': page.h1,
        'description': metaDescription.value,
        'url': pageUrl,
        'image': ogImage,
        'isPartOf': { '@id': `${siteUrl}/#website` },
      },
      {
        '@type': 'ItemList',
        '@id': `${pageUrl}#gifts`,
        'numberOfItems': allProducts.value.length,
        'itemListElement': allProducts.value.map((product, index) => ({
          '@type': 'ListItem',
          'position': index + 1,
          'url': `${siteUrl}/catalog/products/${product.slug}`,
          'name': product.name,
        })),
      },
      {
        '@type': 'FAQPage',
        '@id': `${pageUrl}#faq`,
        'mainEntity': faq.value.map(item => ({
          '@type': 'Question',
          'name': item.q,
          'acceptedAnswer': { '@type': 'Answer', 'text': item.a },
        })),
      },
    ]
  : []))
</script>

<template>
  <div class="bg-background" :style="GIFT_TONES[page.tone]">
    <div :class="containerClass" class="pt-4 pb-10 md:pt-6 md:pb-16">
      <Breadcrumbs :items="breadcrumbs" compact />

      <GiftHero :page="page" :shots="shots" :jumps="jumps" />

      <div v-if="pending && !data" class="mt-10 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        <Skeleton v-for="i in 10" :key="i" class="h-[330px] rounded-[20px]" />
      </div>

      <template v-else-if="hasProducts">
        <GiftClassBlock
          v-if="page.forClass && forClass.length"
          :block="page.forClass"
          :occasion="page.h1"
          :products="forClass"
          :ages="ages"
          class="mt-9 md:mt-14"
        />

        <section
          v-for="(block, index) in blocks"
          :id="block.id"
          :key="block.id"
          class="scroll-mt-24"
          :class="index === 0 && !forClass.length ? 'mt-9 md:mt-14' : 'mt-12 md:mt-16'"
        >
          <h2 class="text-balance text-[23px] font-extrabold leading-tight tracking-tight lg:text-[32px]">
            {{ block.title }}
          </h2>
          <p class="mt-2 max-w-[62ch] text-pretty text-[14.5px] leading-relaxed text-muted-foreground lg:text-base">
            {{ block.lead }}
          </p>

          <!-- id — только у полки с подзаголовком: у единственной он совпал бы с id блока -->
          <div
            v-for="shelf in block.shelves"
            :id="shelf.title ? shelf.id : undefined"
            :key="shelf.id"
            class="scroll-mt-24"
            :class="shelf.title ? 'mt-7 md:mt-9' : 'mt-5 md:mt-7'"
          >
            <h3 v-if="shelf.title" class="mb-3.5 text-lg font-bold md:mb-4 md:text-[22px]">
              {{ shelf.title }}
            </h3>
            <div class="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4 xl:grid-cols-5">
              <ProductCard v-for="product in shelf.products" :key="product.id" :product="product" />
            </div>
          </div>
        </section>

        <nav class="mt-8 md:mt-10" aria-label="Разделы с подарками">
          <p class="mb-3 font-bold">
            Посмотреть все:
          </p>
          <ul class="flex flex-wrap gap-2">
            <li v-for="section in page.sections" :key="section.href">
              <NuxtLink
                :to="section.href"
                class="inline-flex min-h-11 items-center rounded-full bg-muted px-4 text-sm font-semibold transition-colors hover:bg-primary hover:text-primary-foreground"
              >
                {{ section.name }}
              </NuxtLink>
            </li>
          </ul>
        </nav>
      </template>

      <Card v-else class="mt-10 flex flex-col items-center px-6 py-14 text-center">
        <CardTitle class="mb-2">
          Подарки сейчас разобрали
        </CardTitle>
        <CardDescription>
          Новые появятся здесь сами. А пока загляните в раздел «{{ page.parent.name }}».
        </CardDescription>
        <Button as-child class="mt-5" variant="outline">
          <NuxtLink :to="page.parent.href">
            Открыть раздел
          </NuxtLink>
        </Button>
      </Card>
    </div>

    <CommonStaticSeoBlock :html="page.html" :faq="faq" />
  </div>
</template>
