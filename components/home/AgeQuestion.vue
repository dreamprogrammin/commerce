<script setup lang="ts">
import { GIFT_TONES } from '@/constants/giftLinks'
import { pluralizeRu } from '@/utils/formatChildAge'
import { LAST_YEARS, PICKER_YEARS } from '@/utils/toyPicker'

/**
 * «Сколько лет ребёнку?» — двенадцать кнопок, одно нажатие открывает «Подбор»
 * с игрушками на этот возраст. Вид — от вопроса на самой странице «Подбор»
 * (`PodborHero`), цвета те же.
 *
 * Кнопки — ссылки: работают до гидрации, и их видят поисковики.
 */
const years = PICKER_YEARS.map(n => ({
  to: `/podbor?age=${n}`,
  text: n === 0 ? 'до 1' : n === LAST_YEARS ? `${n}+` : String(n),
  label: n === 0 ? 'До 1 года' : n === LAST_YEARS ? `${n} лет и старше` : `${n} ${pluralizeRu(n, ['год', 'года', 'лет'])}`,
}))
</script>

<template>
  <section class="aq" aria-labelledby="aq-title" :style="GIFT_TONES.sky">
    <span class="aq__mark" aria-hidden="true">?</span>
    <h2 id="aq-title" class="aq__title">
      Сколько лет ребёнку?
    </h2>
    <div class="aq__years">
      <NuxtLink v-for="year in years" :key="year.to" :to="year.to" class="aq__year" :aria-label="year.label">
        {{ year.text }}
      </NuxtLink>
    </div>
  </section>
</template>

<style scoped>
/* Стили лежат в @layer components — почему, см. docs/SCOPED_STYLES_TAILWIND_LAYERS.md */
@layer components {
  .aq {
    position: relative;
    overflow: hidden;
    padding: 16px;
    border-radius: 24px;
    background: var(--gift-bg);
  }

  /* Большой знак на фоне — как цифра возраста на странице «Подбор» */
  .aq__mark {
    position: absolute;
    top: -0.2em;
    right: 0.06em;
    color: rgb(255 255 255 / 0.6);
    font-size: 200px;
    font-weight: 900;
    line-height: 1;
    pointer-events: none;
    user-select: none;
  }

  .aq__title {
    position: relative;
    margin: 0 0 12px;
    color: var(--gift-ink);
    font-size: 21px;
    font-weight: 800;
    line-height: 1.2;
    letter-spacing: -0.02em;
  }

  .aq__years {
    position: relative;
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 8px;
  }

  .aq__year {
    display: grid;
    place-items: center;
    min-height: 46px;
    border-radius: 14px;
    background: rgb(255 255 255 / 0.9);
    box-shadow: 0 2px 8px rgb(var(--gift-shade) / 0.1);
    color: var(--gift-ink);
    font-size: 17px;
    font-weight: 800;
    white-space: nowrap;
    text-decoration: none;
    transition: transform 0.12s ease;
  }

  .aq__year:hover {
    background: var(--gift-accent);
    color: #fff;
  }

  .aq__year:active {
    transform: scale(0.95);
  }

  .aq__year:focus-visible {
    outline: 3px solid var(--gift-accent);
    outline-offset: 2px;
  }

  @media (min-width: 640px) {
    .aq {
      padding: 20px 24px;
    }

    .aq__years {
      grid-template-columns: repeat(12, minmax(0, 1fr));
    }
  }

  @media (min-width: 1024px) {
    .aq {
      padding: 24px 32px;
      border-radius: 28px;
    }

    .aq__title {
      font-size: 28px;
    }

    .aq__year {
      min-height: 56px;
      border-radius: 16px;
      font-size: 20px;
    }
  }

  /* Вопрос и кнопки в одну строку */
  @media (min-width: 1280px) {
    .aq {
      display: flex;
      align-items: center;
      gap: 32px;
    }

    .aq__mark {
      top: 50%;
      right: auto;
      left: 250px;
      font-size: 230px;
      transform: translateY(-50%);
    }

    .aq__title {
      flex: none;
      margin: 0;
    }

    .aq__years {
      flex: 1;
    }
  }
}
</style>
