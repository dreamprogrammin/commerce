<script setup lang="ts">
/**
 * Блок главной: заголовок, ссылка «Все» справа и содержимое. Отступы между
 * блоками задаёт страница (`.home-stack` в pages/index.vue), здесь их нет.
 */
defineProps<{
  title?: string
  /** Куда ведёт «Все»; нет — ссылки нет. */
  to?: string
  /** Полный текст ссылки: на телефоне остаётся «Все». */
  link?: string
}>()
</script>

<template>
  <section class="hs">
    <div class="hs__head">
      <!-- Свой заголовок бывает у товаров: там это переключатель -->
      <slot name="title">
        <h2 class="hs__title">
          {{ title }}
        </h2>
      </slot>
      <NuxtLink v-if="to" :to="to" class="hs__all" :aria-label="link">
        <span class="hs__long">{{ link }}</span>
        <span class="hs__short">Все</span>
        <Icon name="lucide:arrow-right" class="size-4" />
      </NuxtLink>
    </div>
    <slot />
  </section>
</template>

<style scoped>
/* Стили лежат в @layer components — почему, см. docs/SCOPED_STYLES_TAILWIND_LAYERS.md */
@layer components {
  .hs {
    min-width: 0;
  }

  .hs__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 14px;
  }

  .hs__title {
    margin: 0;
    color: var(--foreground);
    font-size: 22px;
    font-weight: 800;
    line-height: 1.2;
    letter-spacing: -0.02em;
  }

  /* Нажимать удобно по всем 44px, а строка заголовка от этого не выше */
  .hs__all {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 44px;
    margin-block: -9px;
    color: var(--primary);
    font-size: 15px;
    font-weight: 700;
    white-space: nowrap;
    text-decoration: none;
    transition:
      transform 0.12s ease,
      opacity 0.12s ease;
  }

  .hs__all:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .hs__all:active {
    transform: scale(0.97);
  }

  .hs__long {
    display: none;
  }

  @media (min-width: 1024px) {
    .hs__head {
      margin-bottom: 20px;
    }

    .hs__title {
      font-size: 32px;
      line-height: 1.15;
    }

    .hs__all {
      margin-block: -4px;
      font-size: 16px;
    }

    .hs__long {
      display: inline;
    }

    .hs__short {
      display: none;
    }
  }
}
</style>
