<script setup lang="ts">
/**
 * Подборка подарков, к которой раздел подходит, — ссылкой под товарами.
 *
 * Отдельной строкой, а не в тексте раздела: у разделов с текстом из админки он
 * главнее текста в коде, а ссылки из него вырезаются (`SEOContentRenderer`).
 */
import { GIFT_LINKS, GIFT_TONES } from '@/constants/giftLinks'

const props = defineProps<{
  /** Адрес раздела: `/catalog/girls`. */
  section: string | null | undefined
}>()

const links = computed(() => GIFT_LINKS.filter(link => props.section && link.sections.includes(props.section)))
</script>

<template>
  <nav v-if="links.length > 0" class="mt-6 flex flex-wrap gap-2" aria-label="Подборки подарков">
    <NuxtLink
      v-for="link in links"
      :key="link.path"
      :to="link.path"
      :style="GIFT_TONES[link.tone]"
      class="inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--gift-tint)] px-4 text-sm font-semibold text-[var(--gift-accent-ink)] transition-colors hover:bg-[var(--gift-accent)] hover:text-white"
    >
      <Icon name="lucide:gift" class="size-[17px] shrink-0" />
      {{ link.name }}
      <Icon name="lucide:arrow-right" class="size-4 shrink-0" />
    </NuxtLink>
  </nav>
</template>
