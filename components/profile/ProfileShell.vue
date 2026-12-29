<script setup lang="ts">
import { storeToRefs } from 'pinia'
import ProfileNav from '@/components/profile/ProfileNav.vue'
import { useAuthStore } from '@/stores/core/useAuthStore'
import { useModalStore } from '@/stores/modal/useModalStore'

/**
 * Обвязка личного кабинета: гейт авторизации, фон, навигация и колонки.
 *
 * Раньше всё это было макетом `layouts/Profile.vue`. Переехало в компонент,
 * когда страницы профиля перевели на общую оболочку `Shell.vue`.
 *
 * Почему не через настройку оболочки, как у оформления. У оформления обвязка
 * стоит НАД содержимым — её достаточно отрисовать рядом. Здесь боковое меню
 * обнимает содержимое, то есть страница лежит внутри чужой раскладки. Сделать
 * это условной обёрткой в самой оболочке нельзя: положение страницы в дереве
 * менялось бы от маршрута к маршруту, и Vue пересоздавал бы её на каждом
 * переходе — на этом уже спотыкались корзина и оформление (см. `grow` в
 * lib/shell.ts). Поэтому обвязку разворачивает сама страница.
 */
defineProps<{
  /** Страница открыта и гостю: без меню кабинета («Избранное», 24.12.2026) */
  guest?: boolean
}>()

const authStore = useAuthStore()
const { isLoggedIn, signingOut } = storeToRefs(authStore)
const modalStore = useModalStore()
const route = useRoute()

// К монтированию вход уже известен (plugins/auth-init.client.ts). Кроме ссылки
// из Telegram со входом внутри адреса: app.vue разбирает её после — ждём
const asked = ref(false)
onMounted(() => {
  setTimeout(() => asked.value = true, route.hash.includes('access_token=') ? 10_000 : 0)
})

// Страницы, уже переведённые на новый дизайн, рисуют карточки сами.
// Остальные пока живут внутри общей карточки-обёртки — снимаем её по мере
// переноса.
const isBare = computed(() => route.meta.profileBare === true)

// SEO: личный кабинет закрыт от индексации.
useHead({
  meta: [{ name: 'robots', content: 'noindex, nofollow' }],
})
</script>

<template>
  <!-- Показываем только авторизованным, гостю — приглашение войти (ниже). -->
  <!-- Ни высоты, ни фона: и то и другое живёт на корне оболочки. Полный
       экран здесь добавлял бы к странице высоту шапки (замер поймал ровно
       +74px), а процентная высота внутри flex не срабатывает вовсе —
       градиент покрывал 739px из 826. -->
  <div v-if="isLoggedIn">
    <div
      class="mx-auto w-full max-w-[1240px] px-4 pt-[76px] pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-6 lg:px-10 lg:pt-5 lg:pb-10"
    >
      <!-- Узкий экран: навигация чипсами, в край экрана -->
      <div class="-mx-4 mb-3.5 sm:-mx-6 lg:hidden">
        <ProfileNav mobile class="px-4 sm:px-6" />
      </div>

      <div class="lg:flex lg:items-start lg:gap-[26px]">
        <!-- Широкий экран: боковое меню -->
        <aside
          class="profile-scroll sticky top-5 hidden max-h-[calc(100vh-40px)] w-[264px] flex-none overflow-y-auto lg:block"
        >
          <ProfileNav />
        </aside>

        <div
          class="min-w-0 flex-1"
          :class="
            isBare
              ? ''
              : 'rounded-[18px] border border-border bg-white p-4 shadow-sm sm:p-6'
          "
        >
          <slot />
        </div>
      </div>
    </div>
  </div>

  <div v-else-if="guest" class="mx-auto w-full max-w-[1240px] px-4 pt-[76px] pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-6 lg:px-10 lg:pt-5 lg:pb-10">
    <slot />
  </div>

  <!-- До 29.12.2026 гость видел здесь вечную «Проверку авторизации» -->
  <AuthInvite
    v-else-if="asked && !signingOut"
    class="pt-36 lg:pt-16"
    icon="lucide:circle-user-round"
    title="Войдите, чтобы открыть профиль"
    text="Здесь ваши заказы, бонусы и дни рождения детей."
    button="Войти"
    testid="profile-login"
    @act="modalStore.openLoginModal()"
  />

  <!-- Вход ещё выясняется: сервер его не знает. -->
  <div v-else class="min-h-[60vh] flex items-center justify-center">
    <div class="text-center space-y-4">
      <div
        class="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto"
      />
      <p class="text-muted-foreground">
        Проверка авторизации...
      </p>
    </div>
  </div>
</template>

<style scoped>
/* Стили намеренно лежат в @layer components.

   Scoped-стиль в SFC по умолчанию компилируется ВНЕ слоёв, а утилиты Tailwind
   живут в @layer utilities. Бесслойное правило бьёт слой независимо от
   специфичности, поэтому свой класс молча отменял бы утилиту на том же
   элементе (так на проекте умирали `hidden`, `lg:flex` и `gap-[...]`).

   Подробности и порядок слоёв: docs/SCOPED_STYLES_TAILWIND_LAYERS.md */

@layer components {
  .profile-scroll {
    -ms-overflow-style: none;
    scrollbar-width: none;
  }

  .profile-scroll::-webkit-scrollbar {
    display: none;
  }
}
</style>
