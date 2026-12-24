<script setup lang="ts">
import { Toaster } from 'vue-sonner'
import { useIsMobile } from '@/composables/useIsMobile'
import { useOrderRealtime } from '@/composables/useOrderRealtime'
import {
  SITE_LOGO_SIZE,
  SITE_LOGO_URL,
  SITE_OG_IMAGE_SIZE,
  SITE_OG_IMAGE_URL,
} from '@/constants'
import { SHOP, SHOP_ADDRESS_PUBLIC, SHOP_ALTERNATE_NAMES } from '@/constants/shop'
import { useProfileStore } from '@/stores/core/profileStore'
import { useModalStore } from '@/stores/modal/useModalStore'
import { useCartStore } from '@/stores/publicStore/cartStore'
import { useWishlistStore } from '@/stores/publicStore/wishlistStore'
import 'vue-sonner/style.css'
// Наш вид тостов — строго после стилей библиотеки.
import '@/assets/css/toast.css'

/*
 * Toaster импортируется статически, и это проверено, а не по недосмотру.
 *
 * Асинхронная загрузка пробовалась и НЕ дала ничего: `toast` из vue-sonner
 * импортируют ещё 75 файлов, так что библиотека (22.7 КБ собранного кода)
 * остаётся в жадном чанке независимо от того, как подключён сам Toaster.
 * Чтобы её оттуда убрать, пришлось бы прятать за ленивую обёртку все 75
 * вызовов — работа несоразмерная выигрышу.
 */

// Polyfill for requestIdleCallback
const requestIdleCallback = globalThis.requestIdleCallback || ((cb: IdleRequestCallback) => setTimeout(cb, 1))

const nuxtApp = useNuxtApp()
const isMobile = useIsMobile(1023)
// Признак вынесен в общее состояние: нижняя навигация зажигает полоску сразу
// по нажатию, не дожидаясь хука роутера (см. composables/usePageLoading.ts).
const isPageLoading = usePageLoading()
const modalStore = useModalStore()
const profileStore = useProfileStore()
const cartStore = useCartStore()
const wishlistStore = useWishlistStore()
const route = useRoute()
const router = useRouter() // ← добавлено

// Глобальная инициализация при авторизации
const supabase = useSupabaseClient()

// Авто-синхронизация профиля при входе (Magic Link из Telegram, OAuth и т.д.)
// force=true, silent=true — всегда берём свежие данные из БД без мигания UI
if (import.meta.client) {
  supabase.auth.onAuthStateChange((event, session) => {
    if (
      (event === 'SIGNED_IN' || event === 'INITIAL_SESSION')
      && session?.user
    ) {
      // Defer non-critical operations
      requestIdleCallback(() => {
        wishlistStore.fetchWishlistIds()
        profileStore.loadProfile(true, false, true)
      })
    }
    else if (event === 'INITIAL_SESSION') {
      // Гость: его сердечки лежат в браузере, на экран — после гидратации
      requestIdleCallback(() => wishlistStore.fetchWishlistIds())
    }
    else if (event === 'SIGNED_OUT') {
      wishlistStore.wishlistProductIds = []
      cartStore.cancelPendingSync()
      profileStore.clearProfile()
    }
  })
}

nuxtApp.hook('page:start', () => {
  isPageLoading.value = true
})

nuxtApp.hook('page:finish', () => {
  setTimeout(() => {
    isPageLoading.value = false
  }, 100)
})

nuxtApp.hook('vue:error', () => {
  isPageLoading.value = false
})

const { subscribeAll, unsubscribe } = useOrderRealtime()

const shouldMountModals = ref(false)

onMounted(async () => {
  // Откладываем монтирование тяжёлых модалок
  requestIdleCallback(() => {
    shouldMountModals.value = true
  })

  /*
   * Realtime заказов нужен только администратору, поэтому ждём, пока станет
   * известна роль, а не подписываемся сразу. Профиль подгружается отложенно
   * (см. onAuthStateChange выше), так что на момент mount роль ещё неизвестна
   * даже у вошедшего админа — отсюда watch, а не разовая проверка.
   *
   * `wasAdmin` в условии не для красоты: с immediate первый вызов приходит с
   * undefined, и без этой проверки каждый гость на каждой странице получал бы
   * отписку от каналов, которых у него нет.
   */
  watch(
    () => profileStore.isAdmin,
    (isAdmin, wasAdmin) => {
      if (isAdmin)
        requestIdleCallback(() => subscribeAll())
      else if (wasAdmin)
        unsubscribe()
    },
    { immediate: true },
  )

  // Defer telegram modal check
  requestIdleCallback(() => {
    const profile = profileStore.profile
    if (!profile || profile.telegram_chat_id)
      return

    const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000
    const dismissed = localStorage.getItem('tg_modal_dismissed_at')
    if (dismissed && Date.now() - Number(dismissed) < SEVEN_DAYS)
      return

    setTimeout(() => {
      modalStore.openTelegramModal()
    }, 3000)
  })

  // Обработка токена из Telegram magic link
  if (route.hash && route.hash.includes('access_token=')) {
    try {
      const supabase = useSupabaseClient()

      // Парсим хэш вручную
      const hashParams = new URLSearchParams(route.hash.substring(1))
      const accessToken = hashParams.get('access_token')
      const refreshToken = hashParams.get('refresh_token')

      if (accessToken && refreshToken) {
        // Явно устанавливаем сессию через токены
        const { data, error } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        })

        if (error)
          throw error

        if (data.session) {
          // Чистим URL
          router.replace({ path: route.path, query: route.query, hash: '' })
        }
      }
    }
    catch (err) {
      console.error('Ошибка при обработке токена из URL:', err)
    }
  }
})

onUnmounted(() => {
  unsubscribe()
})

const siteUrl = 'https://uhti.kz'
const siteName = 'Ухтышка'

useHead({
  titleTemplate: (titleChunk) => {
    return titleChunk
      ? `${titleChunk}`
      : `${siteName} - Интернет-магазин детских игрушек`
  },
  link: () => {
    // Убираем query параметры для canonical URL (фильтры, utm-метки и т.д.)
    const canonicalPath = route.path
    const canonicalUrl = `${siteUrl}${canonicalPath}`

    /*
     * Без hreflang: сайт на одном языке. До 30 сентября 2026 здесь стояли
     * `ru`, `kk` и `x-default` на ОДИН И ТОТ ЖЕ адрес — то есть разметка
     * объявляла казахскую версию, которой нет. Нашёл аудит 30 сентября.
     * Появится казахская версия со своими адресами — тогда и вернуть.
     */
    return [
      { rel: 'canonical', href: canonicalUrl },
    ]
  },
  /*
   * Картинка для соцсетей по умолчанию.
   *
   * Страница со своим `og:image` это значение перебивает — её `useSeoMeta`
   * выполняется позже. Значение нужно тем страницам, у которых своего нет:
   * на 20 августа 2026 это `/terms`, `/privacy-policy` и `/returns` —
   * ссылка на них в мессенджере приходила голым текстом без картинки.
   */
  meta: [
    { property: 'og:image', content: SITE_OG_IMAGE_URL },
    { property: 'og:image:width', content: String(SITE_OG_IMAGE_SIZE) },
    { property: 'og:image:height', content: String(SITE_OG_IMAGE_SIZE) },
    { name: 'twitter:image', content: SITE_OG_IMAGE_URL },
  ],
})

useSchemaOrg([
  {
    /*
     * `OnlineStore` рядом с `Organization`.
     *
     * Зачем. ИИ-поисковику на вопрос «где купить лего в Алматы» нужна не
     * абстрактная организация, а магазин: с телефоном, почтой, валютой и
     * способами оплаты. Всё перечисленное ниже взято с самого сайта —
     * подвал и разделы 4–5 пользовательского соглашения, ничего не
     * придумано.
     *
     * Часы работы, способы оплаты и валюта — НЕ здесь, а у узла магазина на
     * главной (`ToyStore`, pages/index.vue), который ссылается сюда через
     * parentOrganization. `openingHours`, `paymentAccepted` и
     * `currenciesAccepted` — свойства LocalBusiness, у Organization и
     * OnlineStore их в schema.org нет: проверка разметки их отбрасывала
     * (аудит 24 сентября 2026; убраны отсюда 28 сентября). Стояли здесь с 16
     * сентября, когда узла магазина ещё не было.
     */
    '@type': ['Organization', 'OnlineStore'],
    '@id': `${siteUrl}/#organization`,
    'name': siteName,
    // Как ещё ищут магазин — см. constants/shop.ts
    'alternateName': SHOP_ALTERNATE_NAMES,
    'legalName': 'ИП Ухтышка',
    'url': siteUrl,
    'telephone': '+7-702-537-94-73',
    'email': 'info@uhti.kz',
    'areaServed': { '@type': 'Country', 'name': 'Казахстан' },
    'logo': {
      '@type': 'ImageObject',
      '@id': `${siteUrl}/#logo`,
      // Было `${siteUrl}/logo.png` — файла в public/ нет, прод отдавал 404.
      // То есть логотип организации Google не мог получить вовсе.
      'url': SITE_LOGO_URL,
      'contentUrl': SITE_LOGO_URL,
      'width': SITE_LOGO_SIZE,
      'height': SITE_LOGO_SIZE,
      'caption': siteName,
    },
    'image': { '@id': `${siteUrl}/#logo` },
    'description':
      'Интернет-магазин детских игрушек с широким ассортиментом и быстрой доставкой по Казахстану',
    'foundingDate': '2024',
    'address': {
      '@type': 'PostalAddress',
      'addressCountry': 'KZ',
      'addressLocality': 'Алматы',
      // Улица — когда адрес снова показываем (constants/shop.ts). Индекс назван
      // владельцем 16 сентября 2026: 050058 и 050024 из OSM оказались мимо.
      ...(SHOP_ADDRESS_PUBLIC ? { streetAddress: SHOP.street, postalCode: SHOP.postalCode } : {}),
    },
    'contactPoint': {
      '@type': 'ContactPoint',
      'telephone': '+7-702-537-94-73',
      'contactType': 'customer service',
      'availableLanguage': ['Russian', 'Kazakh'],
      'areaServed': 'KZ',
    },
    /*
     * Профили, по которым ИИ и поисковик связывают магазин в одну сущность.
     * Оба адреса — те же, что в подвале сайта и на странице возврата.
     */
    'sameAs': [
      'https://www.instagram.com/uhtykz',
      'https://t.me/uhtikz',
      'https://wa.me/77025379473',
    ],
  },
  {
    '@type': 'WebSite',
    '@id': `${siteUrl}/#website`,
    'name': siteName,
    // По `alternateName` у WebSite Google выбирает имя сайта над заголовком в выдаче
    'alternateName': SHOP_ALTERNATE_NAMES,
    'url': siteUrl,
    'publisher': { '@id': `${siteUrl}/#organization` },
    'inLanguage': 'ru-KZ',
    'potentialAction': {
      '@type': 'SearchAction',
      'target': {
        '@type': 'EntryPoint',
        'urlTemplate': `${siteUrl}/search?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  },
])
</script>

<template>
  <div>
    <!-- 🆕 Глобальная полоска загрузки -->
    <LoadingBar
      :loading="isPageLoading"
      color="blue"
      :show-glow="true"
      :show-shimmer="true"
    />

    <NuxtLayout>
      <!--
        Предел на число удержанных страниц. При переполнении вытесняется та,
        на которой не были дольше всех.

        ⚠️ Поправка 23 сентября 2026: здесь стояло, что удержание включает
        сама страница (`definePageMeta({ keepalive: true })`) и что это только
        главная и /catalog. Это неверно: в Nuxt 4.4 атрибут `keepalive` у
        `<NuxtPage>` главнее флага страницы (`props.keepalive ??
        route.meta.keepalive` в `nuxt/dist/pages/runtime/page.js`), так что
        удерживаются ВСЕ страницы — проверено меткой на лендинге LEGO. Всё,
        что страница ставит «на время своей жизни», обязано сниматься в
        `onDeactivated`, а не только при уничтожении (см. `lib/shell.ts`).

        Три, а не два: пара «главная + каталог» плюс запас на одну страницу.
      -->
      <NuxtPage :keepalive="{ max: 3 }" />

      <!--
        Уведомления по макету «Тосты.dc.html»: снизу справа на десктопе,
        снизу над таб-баром на мобильных, до трёх штук в стопке.

        `expand` обязателен: без него библиотека держит стопку сложенной,
        видно только верхний тост, а по макету рядом лежат все три.
        `rich-colors` убран намеренно — цветную плашку заменил чип иконки,
        и её фон перекрашивал бы карточку.

        Вид задан в assets/css/toast.css.

        `dir="ltr"` — не про вид, а про скорость. По умолчанию у Toaster
        `dir: "auto"`, и тогда на КАЖДОЙ отрисовке vue-sonner зовёт
        getDocumentDirection(), а та без атрибута dir у <html> делает
        window.getComputedStyle(document.documentElement) — принудительный
        пересчёт стилей всей страницы. Замер 21 сентября 2026 на главной при
        эмуляции телефона: 121 мс из 125, что тратит библиотека; с явным
        направлением — 3 мс. Русский и казахский пишутся слева направо, так
        что угадывать тут нечего. Страж — check-toaster-dir.mjs.
      -->
      <ClientOnly>
        <Toaster
          dir="ltr"
          position="bottom-right"
          :offset="{ right: 22, bottom: 26 }"
          :mobile-offset="{ bottom: 96, left: 10, right: 10 }"
          :visible-toasts="3"
          :gap="10"
          expand
          close-button
          :toast-options="{
            duration: 4000,
          }"
        />
      </ClientOnly>
    </NuxtLayout>

    <!-- 🆕 Мобильная навигация (скрыта в админке — там своя — и в мини-приложении Telegram) -->
    <ClientOnly>
      <MobileBottomNav v-if="!route.path.startsWith('/admin') && !route.path.startsWith('/tg/')" />
    </ClientOnly>

    <!-- Авторизация: Drawer на мобильных, Modal на десктопе.

         Префикс Lazy обязателен. `shouldMountModals` поднимается по
         requestIdleCallback и откладывает только монтирование — код
         автоимпортированного компонента без Lazy всё равно лежит в жадном
         чанке и разбирается до первого экрана. С Lazy он уезжает в
         отдельный чанк и грузится вместе с самой модалкой. -->
    <ClientOnly>
      <template v-if="shouldMountModals">
        <LazyAuthLoginDrawer v-if="isMobile" />
        <LazyAuthLoginModal v-else />
      </template>
    </ClientOnly>

    <!-- Telegram-подписка: Drawer на мобильных, Dialog на десктопе -->
    <ClientOnly>
      <template v-if="shouldMountModals">
        <LazyCommonTelegramSubscribeDrawer v-if="isMobile" />
        <LazyCommonTelegramSubscribeDialog v-else />
      </template>
    </ClientOnly>
  </div>
</template>
