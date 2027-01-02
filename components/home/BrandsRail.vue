<script setup lang="ts">
import type { Database } from '@/types'
import type { PosterCard } from '@/utils/bannerPoster'
import { useSupabaseStorage } from '@/composables/menuItems/useSupabaseStorage'
import { useRailScroll } from '@/composables/useRailScroll'
import { BUCKET_NAME_BRANDS } from '@/constants'

/**
 * «Популярные бренды»: слайдер баннеров брендов и двенадцать логотипов.
 *
 * Телефон и планшет — слайдер сверху, под ним логотипы в один ряд. Компьютер —
 * логотипы слева, слайдер справа (в категориях наоборот), все двенадцать на
 * виду и до края. Баннеров нет — логотипы во всю ширину.
 *
 * Порядок логотипов — по числу живых товаров бренда, а не по алфавиту: по
 * алфавиту на главную попадали бренды с одним-двумя товарами, а LEGO, самый
 * большой, не попадал вовсе (11.09.2026). Настоящей метрики популярности нет:
 * `sales_count` у всех товаров ноль.
 */
defineProps<{ banners: PosterCard[] }>()

const BRANDS_LIMIT = 12

const supabase = useSupabaseClient<Database>()
const { getVariantUrl } = useSupabaseStorage()
const { railRef, onMouseDown } = useRailScroll()

const { data: brands } = await useAsyncData(
  'home-brands-rail',
  async () => {
    /*
     * `products(count)` считает связанные товары на стороне базы — одним
     * запросом вместо выгрузки всех товаров ради группировки. Фильтр по
     * `is_active` стоит явно, хотя анониму RLS и так отдаёт только живые:
     * полагаться на побочный эффект политики в коде выдачи нельзя.
     */
    const { data, error } = await supabase
      .from('brands')
      .select('id, name, slug, logo_url, blur_placeholder, products(count)')
      .eq('products.is_active', true)
      .limit(200)
    if (error) {
      console.error('❌ Не удалось загрузить бренды:', error)
      return []
    }

    const withCounts = (data ?? []).map(brand => ({
      ...brand,
      productCount: (brand as any).products?.[0]?.count ?? 0,
    }))

    // Бренд без товаров ведёт на страницу, закрытую noindex, — в ленте ему нечего делать.
    return withCounts
      .filter(brand => brand.productCount > 0)
      .sort((a, b) =>
        b.productCount - a.productCount || a.name.localeCompare(b.name, 'ru'),
      )
      .slice(0, BRANDS_LIMIT)
  },
  /*
   * На сервере и без `lazy`: он не даёт отрисовке дождаться данных, разметка
   * уехала бы пустой, а payload — уже с брендами («Hydration completed but
   * contains mismatches», см. pages/index.vue).
   */
  { default: () => [] },
)

function logoOf(logoUrl: string | null): string | null {
  return logoUrl ? getVariantUrl(BUCKET_NAME_BRANDS, logoUrl, 'sm') || null : null
}
</script>

<template>
  <HomeSection v-if="brands?.length || banners.length" title="Популярные бренды" link="Все бренды" to="/brands">
    <div class="hb" :class="{ 'hb--solo': !banners.length }">
      <HomeBannerSlider
        v-if="banners.length"
        v-slot="{ item, ready }"
        :items="banners"
        look="card"
        label="Бренды"
        class="hb__slider"
      >
        <BannerPoster :card="item" look="card" :with-toy="ready" />
      </HomeBannerSlider>

      <div ref="railRef" class="hb__logos" @mousedown="onMouseDown">
        <NuxtLink
          v-for="brand in brands"
          :key="brand.id"
          :to="`/brand/${brand.slug}`"
          :title="brand.name"
          class="hb__brand"
          draggable="false"
        >
          <img
            v-if="logoOf(brand.logo_url)"
            :src="logoOf(brand.logo_url)!"
            :alt="brand.name"
            loading="lazy"
            class="hb__logo"
            draggable="false"
          >
          <span v-else class="hb__name">{{ brand.name }}</span>
        </NuxtLink>
      </div>
    </div>
  </HomeSection>
</template>

<style scoped>
/* Стили лежат в @layer components — почему, см. docs/SCOPED_STYLES_TAILWIND_LAYERS.md */
@layer components {
  .hb {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
  }

  .hb__logos {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 112px;
    grid-template-rows: 76px;
    gap: 10px;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scroll-snap-type: x proximity;
    scrollbar-width: none;
    margin-inline: calc(-1 * var(--page-gutter));
    padding-inline: var(--page-gutter);
    scroll-padding-inline: var(--page-gutter);
  }

  .hb__logos::-webkit-scrollbar {
    display: none;
  }

  .hb__brand {
    display: grid;
    place-items: center;
    min-width: 0;
    min-height: 0;
    padding: 12px;
    border: 1px solid var(--border);
    border-radius: 20px;
    background: #fff;
    color: var(--foreground);
    text-decoration: none;
    scroll-snap-align: start;
    transition: transform 0.12s ease;
  }

  .hb__brand:hover {
    border-color: var(--color-blue-200);
  }

  .hb__brand:active {
    transform: scale(0.97);
  }

  .hb__logo {
    display: block;
    max-width: 100%;
    max-height: 48px;
    object-fit: contain;
  }

  .hb__name {
    font-size: 15px;
    font-weight: 700;
    text-align: center;
  }

  @media (min-width: 1280px) {
    .hb {
      grid-template-columns: minmax(0, 708fr) minmax(0, 712fr);
      gap: 20px;
    }

    .hb--solo {
      grid-template-columns: minmax(0, 1fr);
    }

    .hb__slider {
      order: 1;
    }

    .hb__logos {
      grid-auto-flow: row;
      grid-auto-columns: auto;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      grid-template-rows: repeat(3, minmax(88px, 1fr));
      gap: 12px;
      overflow: visible;
      margin-inline: 0;
      padding-inline: 0;
    }

    .hb--solo .hb__logos {
      grid-template-columns: repeat(12, minmax(0, 1fr));
      grid-template-rows: 88px;
    }

    .hb__logo {
      max-height: 64px;
    }

    .hb--solo .hb__logo {
      max-height: 44px;
    }
  }
}
</style>
