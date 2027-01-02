<script setup lang="ts">
import { GIFT_LINKS } from '@/constants/giftLinks'
import { SHOP, SHOP_EXTRA_PHONE } from '@/constants/shop'
import { DELIVERY_TERMS } from '@/utils/seoDescription'

/**
 * Текст о магазине: заголовок, три строки и «Читать полностью». Остальное
 * открывается на месте; в разметке оно есть всегда — и слова, и ссылки на
 * разделы нужны поисковикам.
 */
const SHOP_TEL = `tel:${SHOP.phone.replace(/-/g, '')}`

const LINKS = [
  { name: 'Конструкторы LEGO', to: '/brand/lego' },
  { name: 'Радиоуправляемые машинки', to: '/catalog/boys/mashinki/radioupravlyaemye-mashinki' },
  { name: 'Конструкторы для детей', to: '/catalog/constructors-root' },
  { name: 'Развивающие игрушки', to: '/catalog/kiddy/razvivayushchie-igrushki' },
  { name: 'Куклы', to: '/catalog/girls/kukly' },
  { name: 'Настольные игры', to: '/catalog/games/nastolnye-igry' },
  ...GIFT_LINKS.map(gift => ({ name: gift.name, to: gift.path })),
]

const open = ref(false)
</script>

<template>
  <section class="ha" aria-labelledby="ha-title">
    <h2 id="ha-title" class="ha__title">
      Интернет-магазин детских игрушек Ухтышка в&nbsp;Алматы
    </h2>
    <p class="ha__lead" :class="{ 'ha__lead--open': open }">
      В нашем интернет-магазине в Алматы — игрушки для детей с шести месяцев: от
      развивающих игрушек для малышей до конструкторов и настольных игр для
      школьников. Мы работаем с ведущими производителями детских игрушек. В
      нашем каталоге представлены только оригинальные товары от проверенных
      брендов с гарантией качества.
    </p>

    <div id="ha-more" class="ha__more" :class="{ 'ha__more--open': open }">
      <div>
        <h3 class="ha__sub">
          Игрушки для детей всех возрастов
        </h3>
        <ul class="ha__links">
          <li v-for="link in LINKS" :key="link.to">
            <NuxtLink :to="link.to" class="ha__link">
              {{ link.name }}
            </NuxtLink>
          </li>
        </ul>
      </div>
      <div>
        <h3 class="ha__sub">
          Преимущества покупки в Ухтышка
        </h3>
        <ul class="ha__list">
          <li>
            <Icon name="lucide:map-pin" class="ha__icon" />
            <span><strong>Доставка</strong> {{ DELIVERY_TERMS }}</span>
          </li>
          <li>
            <Icon name="lucide:gift" class="ha__icon" />
            <span><strong>Бонусная программа</strong> - накапливайте баллы за покупки</span>
          </li>
          <li>
            <Icon name="lucide:shield-check" class="ha__icon" />
            <span><strong>Гарантия качества</strong> - только сертифицированные товары</span>
          </li>
          <li>
            <Icon name="lucide:headphones" class="ha__icon" />
            <span><strong>Отвечаем {{ SHOP.openingHoursHuman }}</strong> — по телефону и в WhatsApp</span>
          </li>
          <li>
            <Icon name="lucide:phone" class="ha__icon" />
            <span>
              <a :href="SHOP_TEL" class="ha__link">{{ SHOP.phoneHuman }}</a>, дополнительный:
              <a :href="SHOP_EXTRA_PHONE.href" class="ha__link">{{ SHOP_EXTRA_PHONE.human }}</a>
            </span>
          </li>
        </ul>
      </div>
    </div>

    <button type="button" class="ha__button" :aria-expanded="open" aria-controls="ha-more" @click="open = !open">
      {{ open ? 'Свернуть' : 'Читать полностью' }}
      <Icon :name="open ? 'lucide:chevron-up' : 'lucide:chevron-down'" class="size-[18px]" />
    </button>
  </section>
</template>

<style scoped>
/* Стили лежат в @layer components — почему, см. docs/SCOPED_STYLES_TAILWIND_LAYERS.md */
@layer components {
  .ha__title {
    margin: 0 0 8px;
    color: var(--foreground);
    font-size: 20px;
    font-weight: 800;
    line-height: 1.25;
    letter-spacing: -0.02em;
    text-wrap: balance;
  }

  .ha__lead {
    display: -webkit-box;
    overflow: hidden;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    max-width: 920px;
    margin: 0;
    color: var(--muted-foreground);
    font-size: 15px;
    line-height: 1.5;
  }

  .ha__lead--open {
    display: block;
  }

  .ha__more {
    display: none;
    gap: 24px 48px;
    margin-top: 20px;
    color: var(--muted-foreground);
    font-size: 15px;
    line-height: 1.5;
  }

  .ha__more--open {
    display: grid;
  }

  .ha__sub {
    margin: 0 0 8px;
    color: var(--foreground);
    font-size: 17px;
    font-weight: 700;
  }

  .ha__links,
  .ha__list {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .ha__link {
    color: var(--primary);
    text-decoration: none;
    white-space: nowrap;
  }

  .ha__links .ha__link {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
  }

  .ha__link:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .ha__list li {
    display: flex;
    gap: 10px;
    padding-block: 6px;
  }

  .ha__icon {
    flex: none;
    width: 20px;
    height: 20px;
    margin-top: 1px;
    color: var(--primary);
  }

  .ha__list strong {
    color: var(--foreground);
    font-weight: 700;
  }

  .ha__button {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 44px;
    padding: 0;
    border: none;
    background: none;
    color: var(--primary);
    font-family: inherit;
    font-size: 15px;
    font-weight: 700;
    cursor: pointer;
    transition: transform 0.12s ease;
  }

  .ha__button:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .ha__button:active {
    transform: scale(0.97);
  }

  @media (min-width: 640px) {
    .ha__more {
      grid-template-columns: 1fr 1fr;
    }
  }

  @media (min-width: 1024px) {
    .ha__title {
      margin-bottom: 12px;
      font-size: 28px;
      line-height: 1.2;
    }

    .ha__lead,
    .ha__more {
      font-size: 16px;
    }

    .ha__links .ha__link {
      min-height: 34px;
    }
  }
}
</style>
