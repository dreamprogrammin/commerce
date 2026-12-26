<script setup lang="ts">
/**
 * Все товары раздела — обычными ссылками, в серверной разметке.
 *
 * Сетка выше показывает 12 товаров и кнопку «Показать ещё»; робот кнопку не
 * нажимает и остальных товаров не видел (разбор — в utils/sectionProducts.ts).
 * Список свёрнут, чтобы не удлинять страницу, но ссылки в разметке есть всегда,
 * и покупателю это быстрый способ просмотреть раздел целиком.
 *
 * `:prefetch="false"`: у раскрытого списка ссылки попадают на экран разом, и
 * Nuxt заранее скачал бы данные всех этих карточек.
 */
import type { SectionProductLink } from '@/utils/sectionProducts'

defineProps<{
  title: string
  links: SectionProductLink[]
}>()
</script>

<template>
  <details v-if="links.length > 0" class="cpl">
    <summary class="cpl__head">
      <h2 class="cpl__title">
        {{ title }}
        <span class="cpl__count">{{ links.length }}</span>
      </h2>
      <Icon name="lucide:chevron-down" class="cpl__chevron" />
    </summary>
    <ul class="cpl__list">
      <li v-for="link in links" :key="link.slug">
        <NuxtLink :to="`/catalog/products/${link.slug}`" :prefetch="false">
          {{ link.name }}
        </NuxtLink>
        <span>{{ formatTenge(link.price) }}</span>
      </li>
    </ul>
  </details>
</template>

<style scoped>
/* Стили — здесь, а не классами в строке: у «Мальчикам» 53 строки, и каждый класс утяжелял бы разметку 53 раза. */
.cpl {
  margin-top: 40px;
  padding-top: 24px;
  border-top: 1px solid var(--border);
}

.cpl__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 44px;
  cursor: pointer;
  list-style: none;
}

.cpl__head::-webkit-details-marker {
  display: none;
}

.cpl__head:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 4px;
  border-radius: 8px;
}

.cpl__title {
  font-size: 18px;
  font-weight: 700;
  line-height: 1.35;
}

.cpl__count {
  margin-left: 4px;
  font-size: 14px;
  font-weight: 600;
  color: var(--muted-foreground);
}

.cpl__chevron {
  flex-shrink: 0;
  width: 20px;
  height: 20px;
  color: var(--muted-foreground);
  transition: transform 0.2s ease;
}

.cpl[open] .cpl__chevron {
  transform: rotate(180deg);
}

.cpl__list {
  margin-top: 8px;
}

/* Строка нажимается целиком: слой ссылки растянут на неё. */
.cpl__list li {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 44px;
  padding: 8px 0;
  border-bottom: 1px solid var(--border);
  font-size: 14px;
  line-height: 1.4;
  break-inside: avoid;
}

.cpl__list a {
  min-width: 0;
  overflow-wrap: anywhere;
}

.cpl__list a::after {
  content: '';
  position: absolute;
  inset: 0;
}

/* Только с мышью: на телефоне подсветка залипала бы после касания. */
@media (hover: hover) {
  .cpl__list li:hover a {
    color: var(--primary);
  }
}

.cpl__list a:focus-visible {
  outline: none;
}

.cpl__list li:has(a:focus-visible) {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
  border-radius: 6px;
}

.cpl__list span {
  flex-shrink: 0;
  font-weight: 700;
  white-space: nowrap;
}

@media (min-width: 768px) {
  .cpl__title {
    font-size: 20px;
  }

  .cpl__list {
    columns: 2;
    column-gap: 40px;
  }
}
</style>
