<script setup lang="ts">
import type { BaseProduct, Database } from '@/types'
import type { GiftCandidate, GiftCategory } from '@/utils/giftPages'
import { giftPageBySlug, giftPagePath } from '@/constants/giftPages'
import { pageShell } from '@/lib/shell'
import { carouselContainerVariants } from '@/lib/variants'
import { formatTenge } from '@/utils/formatPrice'
import { orderLimit, selectGifts, shortGiftName } from '@/utils/giftPages'
import { offerPrice } from '@/utils/offerSchema'
import { PRODUCT_TILE_SELECT, toProductTiles } from '@/utils/productTiles'
import { failSsrOnDbError } from '@/utils/ssrDbError'

/**
 * Подборка подарков к празднику — `/podarki/<слаг>`. Зачем она, откуда тексты
 * и правила отбора — в `constants/giftPages.ts`.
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
    const [products, categories] = await Promise.all([
      supabase
        .from('products')
        .select('id, slug, price, final_price, stock_quantity, gender, min_age_months, category_id')
        .eq('is_active', true)
        .gt('stock_quantity', 0)
        .in('gender', [page.rules.gender, 'unisex']),
      supabase.from('categories').select('id, slug, parent_id'),
    ])
    // Сбой базы — не «подарков нет»: пустая страница легла бы в кеш на сутки
    if (products.error || categories.error)
      throw products.error ?? categories.error

    const picked = selectGifts(products.data as GiftCandidate[], categories.data as GiftCategory[], page)
    const ids = [...picked.forClass, ...picked.bands.flatMap(b => b.products)].map(p => p.id)
    if (!ids.length)
      return { forClass: [], bands: [], ages: {} }

    const tiles = await supabase
      .from('products')
      .select(PRODUCT_TILE_SELECT)
      .in('id', ids)
      .order('display_order', { referencedTable: 'product_images', ascending: true })
      .order('display_order', { referencedTable: 'cover', ascending: true })
      .limit(1, { referencedTable: 'cover' })
    if (tiles.error)
      throw tiles.error

    const byId = new Map(toProductTiles(tiles.data ?? []).map(tile => [tile.id, tile as unknown as BaseProduct]))
    const toTiles = (list: GiftCandidate[]) => list.map(p => byId.get(p.id)).filter(p => p !== undefined)
    return {
      forClass: toTiles(picked.forClass),
      bands: picked.bands.map(band => ({ id: band.id, title: band.title, products: toTiles(band.products) })),
      ages: Object.fromEntries(picked.forClass.map(p => [p.id, p.min_age_months ?? 0])) as Record<string, number>,
    }
  },
  { lazy: true, server: true },
)
failSsrOnDbError(error.value, 'подборку подарков')

const forClass = computed(() => data.value?.forClass ?? [])
const bands = computed(() => data.value?.bands ?? [])
const ages = computed(() => data.value?.ages ?? {})
const allProducts = computed(() => [...forClass.value, ...bands.value.flatMap(band => band.products)])
const hasProducts = computed(() => allProducts.value.length > 0)

/** Заставка: товары по списку страницы, а если проданы — первые из бюджетов. */
const shots = computed(() => {
  const withPhoto = allProducts.value.filter(p => p.slug && p.product_images?.[0]?.image_url)
  const wanted = page.heroSlugs.map(slug => withPhoto.find(p => p.slug === slug)).filter(p => p !== undefined)
  const spare = [...bands.value].reverse().flatMap(band => band.products.slice(0, 2)).filter(p => withPhoto.includes(p))
  return [...new Set([...wanted, ...spare])].slice(0, 3).map(p => ({
    slug: p.slug!,
    name: p.name,
    image: p.product_images![0]!.image_url,
    price: offerPrice(p),
  }))
})

const facts = computed(() => ({
  minPrice: hasProducts.value ? Math.min(...allProducts.value.map(offerPrice)) : 0,
  forClass: forClass.value
    .filter(p => orderLimit(p.stock_quantity) >= page.classSize)
    .map(p => ({ name: shortGiftName(p.name), price: offerPrice(p) })),
}))
const faq = computed(() => page.faq(facts.value))

// ─── SEO ─────────────────────────────────────────────────────────────────────
const siteUrl = 'https://uhti.kz'
const pageUrl = `${siteUrl}${giftPagePath(page.slug)}`
const metaTitle = computed(() => hasProducts.value
  ? `${page.h1} в Алматы — от ${formatTenge(facts.value.minPrice)} | Ухтышка`
  : `${page.h1} в Алматы | Ухтышка`)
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
  <div class="bg-background">
    <div :class="containerClass" class="pt-4 pb-10 md:pt-6 md:pb-16">
      <Breadcrumbs :items="breadcrumbs" />

      <GiftHero :page="page" :shots="shots" :has-class-gifts="forClass.length > 0" />

      <div v-if="pending && !data" class="mt-10 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        <Skeleton v-for="i in 10" :key="i" class="h-[330px] rounded-[20px]" />
      </div>

      <template v-else-if="hasProducts">
        <GiftClassBlock
          v-if="forClass.length"
          :page="page"
          :products="forClass"
          :ages="ages"
          class="mt-9 md:mt-14"
        />

        <section id="dochke" class="mt-12 scroll-mt-24 md:mt-16">
          <h2 class="text-balance text-[23px] font-extrabold leading-tight tracking-tight lg:text-[32px]">
            {{ page.budgetTitle }}
          </h2>
          <p class="mt-2 max-w-[62ch] text-[14.5px] leading-relaxed text-muted-foreground lg:text-base">
            {{ page.budgetLead }}
          </p>

          <div v-for="band in bands" :id="band.id" :key="band.id" class="mt-7 scroll-mt-24 md:mt-9">
            <h3 class="mb-3.5 text-lg font-bold md:mb-4 md:text-[22px]">
              {{ band.title }}
            </h3>
            <div class="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4 xl:grid-cols-5">
              <ProductCard v-for="product in band.products" :key="product.id" :product="product" />
            </div>
          </div>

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
        </section>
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
