<script setup lang="ts">
/**
 * Заставка подборки подарков: заголовок, две дороги («всему классу» и «для
 * дочки») и три товара с ценой. Товары — живые, из выборки страницы: продался —
 * на его место встаёт следующий. Цвета — переменные `--gift-*` со страницы
 * (`GIFT_TONES` в `constants/giftLinks.ts`).
 */
import type { GiftPage } from '@/constants/giftPages'
import { useSupabaseStorage } from '@/composables/menuItems/useSupabaseStorage'
import { BUCKET_NAME_PRODUCT } from '@/constants'
import { formatTenge } from '@/utils/formatPrice'
import { shortGiftName } from '@/utils/giftPages'

export interface GiftShot {
  slug: string
  name: string
  image: string
  price: number
}

defineProps<{
  page: GiftPage
  shots: GiftShot[]
  /** Кнопки: только к блокам, которые на странице есть. */
  jumps: GiftPage['jumps']
}>()

const { getVariantUrl } = useSupabaseStorage()

/** «Подарки девочкам на» + «8 марта»: праздник выделен, как бренд на LEGO. */
function headingParts(h1: string): [string, string] {
  const match = h1.match(/^(.*\sна\s)(.+)$/)
  return match ? [match[1]!, match[2]!] : [h1, '']
}
</script>

<template>
  <section class="gh">
    <span class="gh__digit" aria-hidden="true">{{ page.digit }}</span>

    <div class="gh__copy">
      <h1 class="gh__h1">
        {{ headingParts(page.h1)[0] }}<span v-if="headingParts(page.h1)[1]" class="gh__mark">{{ headingParts(page.h1)[1] }}</span>
      </h1>
      <p class="gh__lead">
        {{ page.lead }}
      </p>
      <CommonPickupLine />
      <div v-if="jumps.length" class="gh__buttons">
        <NuxtLink v-for="(jump, index) in jumps" :key="jump.to" :to="`#${jump.to}`" :class="index === 0 ? 'gh__cta' : 'gh__ghost'">
          {{ jump.label }}
          <Icon name="lucide:arrow-down" class="size-[17px] shrink-0" />
        </NuxtLink>
      </div>
    </div>

    <ul v-if="shots.length" class="gh__shots">
      <li v-for="(shot, index) in shots" :key="shot.slug" class="gh__shot" :class="`gh__shot--${index + 1}`">
        <NuxtLink :to="`/catalog/products/${shot.slug}`" class="gh__shot-link">
          <div class="gh__shot-media">
            <ProgressiveImage
              :src="getVariantUrl(BUCKET_NAME_PRODUCT, shot.image, index === 0 ? 'md' : 'card')"
              :alt="shot.name"
              object-fit="contain"
              placeholder-type="shimmer"
              eager
              :fetchpriority="index === 0 ? 'high' : 'low'"
              class="size-full !aspect-auto !bg-transparent"
            />
          </div>
          <span class="gh__shot-tag">
            <span class="gh__shot-name">{{ shortGiftName(shot.name) }}</span>
            <span class="gh__shot-price">{{ formatTenge(shot.price) }}</span>
          </span>
        </NuxtLink>
      </li>
    </ul>
  </section>
</template>

<style scoped>
/* @layer components — см. docs/SCOPED_STYLES_TAILWIND_LAYERS.md */
@layer components {
  .gh {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 20px;
    padding: 22px 16px 18px;
    border-radius: 24px;
    background: var(--gift-bg);
    overflow: hidden;
  }

  .gh__digit {
    position: absolute;
    top: -0.16em;
    right: -0.02em;
    color: rgb(255 255 255 / 0.55);
    font-weight: 900;
    font-size: 300px;
    line-height: 1;
    pointer-events: none;
    user-select: none;
  }

  .gh__copy {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }

  .gh__h1 {
    margin: 0;
    color: var(--gift-ink);
    font-weight: 800;
    font-size: 31px;
    line-height: 1.12;
    letter-spacing: -0.035em;
    text-wrap: balance;
  }

  .gh__mark {
    display: inline-block;
    padding: 0 11px 2px;
    border-radius: 10px;
    background: var(--gift-accent);
    box-shadow: 0 8px 20px rgb(var(--gift-glow) / 0.24);
    color: #fff;
    white-space: nowrap;
  }

  .gh__lead {
    margin: 0;
    max-width: 46ch;
    color: var(--gift-ink-soft);
    font-size: 14.5px;
    line-height: 1.55;
    text-wrap: pretty;
  }

  /*
   * Поровну, но не уже подписи со стрелкой: на телефоне шириной 360 две равные
   * половины сжимали стрелку в точку. На 320 кнопки встают друг под другом.
   */
  .gh__buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: 4px;
  }

  .gh__cta,
  .gh__ghost {
    display: inline-flex;
    flex: 1 1 0;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-width: max-content;
    min-height: 48px;
    padding: 0 8px;
    border-radius: 999px;
    font-weight: 700;
    font-size: 14.5px;
    white-space: nowrap;
    transition:
      transform 0.15s ease,
      box-shadow 0.15s ease;
  }

  .gh__cta {
    background: var(--gift-accent);
    box-shadow: 0 10px 22px rgb(var(--gift-glow) / 0.26);
    color: #fff;
  }

  .gh__ghost {
    border: 1.5px solid rgb(var(--gift-glow) / 0.35);
    background: rgb(255 255 255 / 0.82);
    color: var(--gift-accent-ink);
  }

  .gh__cta:active,
  .gh__ghost:active {
    transform: scale(0.97);
  }

  /* ── Товары: на телефоне — ряд из трёх, на компьютере — веер ── */
  .gh__shots {
    position: relative;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .gh__shot {
    min-width: 0;
  }

  .gh__shot-link {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 6px;
    height: 100%;
    padding: 8px 8px 9px;
    border-radius: 18px;
    background: #fff;
    box-shadow: 0 8px 20px rgb(var(--gift-shade) / 0.1);
  }

  .gh__shot-media {
    aspect-ratio: 1 / 1;
    min-height: 0;
  }

  .gh__shot-tag {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
  }

  .gh__shot-name {
    overflow: hidden;
    color: var(--gift-ink-dim);
    font-weight: 600;
    font-size: 11px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .gh__shot-price {
    color: var(--gift-ink);
    font-weight: 800;
    font-size: 13.5px;
    white-space: nowrap;
  }

  @media (min-width: 640px) {
    .gh__cta,
    .gh__ghost {
      flex: none;
      padding: 0 24px;
    }
  }

  @media (min-width: 1024px) {
    .gh {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      align-items: center;
      gap: 40px;
      padding: 32px 44px 34px 48px;
      border-radius: 32px;
    }

    .gh__digit {
      top: 50%;
      right: auto;
      left: 34%;
      font-size: 560px;
      transform: translateY(-53%);
    }

    .gh__copy {
      gap: 14px;
    }

    .gh__h1 {
      font-size: 48px;
      line-height: 1.1;
    }

    .gh__mark {
      padding: 0 16px 4px;
      border-radius: 14px;
    }

    .gh__lead {
      font-size: 16.5px;
    }

    .gh__buttons {
      gap: 12px;
      margin-top: 6px;
    }

    .gh__cta,
    .gh__ghost {
      min-height: 52px;
      padding: 0 28px;
      font-size: 16px;
    }

    /* Три карточки веером: ровный ряд рядом с заголовком смотрелся бы ещё одной полкой каталога. */
    .gh__shots {
      gap: 16px;
      width: 100%;
      max-width: 660px;
      padding: 14px 0;
      justify-self: end;
    }

    .gh__shot--1 {
      transform: rotate(-3deg) translateY(8px);
    }

    .gh__shot--2 {
      transform: translateY(-8px);
    }

    .gh__shot--3 {
      transform: rotate(3deg) translateY(8px);
    }

    .gh__shot-link {
      gap: 8px;
      padding: 14px 14px 13px;
      border-radius: 24px;
      box-shadow: 0 16px 36px rgb(var(--gift-shade) / 0.12);
      transition:
        transform 0.2s ease,
        box-shadow 0.2s ease;
    }

    .gh__shot-name {
      font-size: 13px;
    }

    .gh__shot-price {
      font-size: 17px;
    }
  }

  @media (hover: hover) {
    .gh__cta:hover {
      box-shadow: 0 14px 28px rgb(var(--gift-glow) / 0.34);
    }

    .gh__ghost:hover {
      background: #fff;
    }

    .gh__shot-link:hover {
      transform: translateY(-3px);
    }
  }

  .gh__cta:focus-visible,
  .gh__ghost:focus-visible,
  .gh__shot-link:focus-visible {
    outline: 3px solid var(--gift-accent);
    outline-offset: 3px;
  }

  @media (prefers-reduced-motion: reduce) {
    .gh__cta,
    .gh__ghost,
    .gh__shot-link {
      transition: none;
    }
  }
}
</style>
