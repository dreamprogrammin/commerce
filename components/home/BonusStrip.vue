<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { FREE_SHIPPING_LABEL } from '@/constants/homePlaceholders'
import { SHOP } from '@/constants/shop'
import { useProfileStore } from '@/stores/core/profileStore'
import { useAuthStore } from '@/stores/core/useAuthStore'
import { useModalStore } from '@/stores/modal/useModalStore'
import { pluralizeRu } from '@/utils/formatChildAge'
import { formatPrice } from '@/utils/formatPrice'

/**
 * Бонусы и доставка одной полосой: синяя карточка кешбэка и три факта рядом.
 * Заменяет «Акции и бонусы»: баннер лояльности, «Товар дня» (переехал в скидки)
 * и плитки выгод.
 *
 * Ветку «войти / счёт» держим на authStore.isLoggedIn (=!!user), а не на
 * profileStore: иначе кнопка мигает, пока догружается профиль.
 */
const CASHBACK_MAX = 10 // %

const authStore = useAuthStore()
const profileStore = useProfileStore()
const modalStore = useModalStore()

const { isLoggedIn, user } = storeToRefs(authStore)
const { bonusBalance } = storeToRefs(profileStore)

/*
 * Счёт перечитывается и при возврате на страницу: главная удерживается в
 * памяти. При возврате нужен именно `force` — у loadProfile есть ранний выход,
 * если профиль уже загружен.
 */
useRefreshOnReturn((isReturn) => {
  if (!user.value)
    return
  if (isReturn)
    profileStore.loadProfile(true)
  else if (!profileStore.profile)
    profileStore.loadProfile()
})

const balance = computed(() => bonusBalance.value ?? 0)

/** Порог — из той же константы, что в корзине. Срок — как в оферте: не менять без правки pages/terms.vue. */
const facts = [
  { icon: 'lucide:truck', text: 'Доставка 1\u2060–\u20603 дня по\u00A0Алматы' },
  { icon: 'lucide:package-check', text: `Бесплатно от ${FREE_SHIPPING_LABEL}` },
  { icon: 'lucide:headset', text: `Отвечаем ${SHOP.openingHoursHuman.replace(/^\S+\s/, '').replace(/(с|до) /g, '$1\u00A0')}` },
]
</script>

<template>
  <section class="bz" aria-labelledby="bz-title">
    <div class="bz__card">
      <span class="bz__blob bz__blob--1" aria-hidden="true" />
      <span class="bz__blob bz__blob--2" aria-hidden="true" />
      <h2 id="bz-title" class="bz__title">
        Кешбэк до&nbsp;{{ CASHBACK_MAX }}% бонусами с&nbsp;каждой покупки
      </h2>
      <div class="bz__row">
        <ClientOnly>
          <NuxtLink v-if="isLoggedIn" to="/profile/bonuses" class="bz__btn bz__btn--sum">
            <Icon name="lucide:coins" class="size-[19px]" />
            <b>{{ formatPrice(balance) }}</b> {{ pluralizeRu(balance, ['бонус', 'бонуса', 'бонусов']) }}
          </NuxtLink>
          <button v-else type="button" class="bz__btn" @click="modalStore.openLoginModal()">
            Войти и копить
          </button>
          <!-- Кнопка та же, но до гидрации нажимать нечего -->
          <template #fallback>
            <span class="bz__btn">Войти и копить</span>
          </template>
        </ClientOnly>
        <!-- Условия программы опубликованы в оферте, отдельной страницы нет -->
        <NuxtLink to="/terms#bonusy" class="bz__rules">
          Правила
        </NuxtLink>
      </div>
    </div>
    <ul class="bz__facts">
      <li v-for="fact in facts" :key="fact.icon" class="bz__fact">
        <span class="bz__icon"><Icon :name="fact.icon" class="size-[22px]" /></span>
        {{ fact.text }}
      </li>
    </ul>
  </section>
</template>

<style scoped>
/* Стили лежат в @layer components — почему, см. docs/SCOPED_STYLES_TAILWIND_LAYERS.md */
@layer components {
  .bz {
    overflow: hidden;
    border-radius: 24px;
    background: var(--brand-surface);
  }

  /* Градиент — прежнего баннера лояльности: белым по нему читается везде */
  .bz__card {
    position: relative;
    overflow: hidden;
    padding: 18px;
    border-radius: 24px;
    background: linear-gradient(120deg, #0b3f9e 0%, #1e5cc4 52%, #3573d6 100%);
    color: #fff;
  }

  .bz__blob {
    position: absolute;
    border-radius: 50%;
    pointer-events: none;
  }

  .bz__blob--1 {
    top: -90px;
    right: -60px;
    width: 220px;
    height: 220px;
    background: rgb(255 255 255 / 0.08);
  }

  .bz__blob--2 {
    right: 60px;
    bottom: -120px;
    width: 200px;
    height: 200px;
    background: rgb(255 255 255 / 0.06);
  }

  .bz__title {
    position: relative;
    margin: 0;
    font-size: 21px;
    font-weight: 800;
    line-height: 1.2;
    letter-spacing: -0.02em;
    text-wrap: balance;
  }

  .bz__row {
    position: relative;
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 14px;
  }

  .bz__btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 46px;
    padding: 0 22px;
    border: none;
    border-radius: 99px;
    background: #fff;
    color: var(--primary);
    font-family: inherit;
    font-size: 15px;
    font-weight: 700;
    white-space: nowrap;
    text-decoration: none;
    cursor: pointer;
    transition: transform 0.12s ease;
  }

  .bz__btn--sum {
    padding: 0 18px 0 16px;
  }

  .bz__btn b {
    font-size: 19px;
    font-weight: 800;
    letter-spacing: -0.01em;
  }

  .bz__btn:hover {
    background: var(--brand-surface);
  }

  .bz__btn:active,
  .bz__rules:active {
    transform: scale(0.97);
  }

  .bz__rules {
    display: inline-flex;
    align-items: center;
    height: 46px;
    padding: 0 14px;
    color: #fff;
    font-size: 15px;
    font-weight: 700;
    text-decoration: underline;
    text-decoration-color: rgb(255 255 255 / 0.5);
    text-underline-offset: 4px;
    transition: transform 0.12s ease;
  }

  .bz__rules:hover {
    text-decoration-color: #fff;
  }

  .bz__btn:focus-visible,
  .bz__rules:focus-visible {
    outline: 2px solid #fff;
    outline-offset: 2px;
  }

  .bz__facts {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
    margin: 0;
    padding: 14px 12px 16px;
    list-style: none;
  }

  .bz__fact {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    color: var(--foreground);
    font-size: 13px;
    font-weight: 600;
    line-height: 1.25;
    text-align: center;
    text-wrap: balance;
  }

  .bz__icon {
    flex: none;
    display: grid;
    color: var(--primary);
  }

  @media (min-width: 768px) {
    .bz {
      display: grid;
      grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
      align-items: center;
    }

    .bz__card {
      align-self: stretch;
      display: flex;
      flex-direction: column;
      justify-content: center;
      padding: 22px 28px;
    }
  }

  @media (min-width: 1024px) {
    .bz,
    .bz__card {
      border-radius: 28px;
    }

    .bz__card {
      padding: 24px 32px;
    }

    .bz__title {
      font-size: 24px;
      line-height: 1.15;
    }

    .bz__btn {
      height: 52px;
      padding: 0 26px;
      font-size: 16px;
    }

    .bz__btn b {
      font-size: 22px;
    }

    .bz__facts {
      gap: 20px;
      padding: 20px 32px;
    }

    .bz__fact {
      gap: 8px;
      font-size: 15px;
      line-height: 1.3;
    }
  }

  /* Кнопка справа от слов: в окне уже для неё нет места */
  @media (min-width: 1280px) {
    .bz {
      grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
    }

    .bz__card {
      flex-direction: row;
      align-items: center;
      justify-content: space-between;
      gap: 28px;
      min-height: 140px;
    }

    .bz__row {
      flex: none;
      margin: 0;
    }
  }

  @media (min-width: 1536px) {
    .bz__title {
      font-size: 28px;
    }
  }
}
</style>
