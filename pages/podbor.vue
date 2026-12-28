<script setup lang="ts">
import type { LocationQuery } from 'vue-router'
import type { BaseProduct, ChildrenRow, Database } from '@/types'
import type { PickerChoice, PickerGender, SavedChoice } from '@/utils/toyPicker'
import { keepPreviousData, useInfiniteQuery } from '@tanstack/vue-query'
import { StorageSerializers, useLocalStorage } from '@vueuse/core'
import { BIRTHDAY_BONUS } from '@/constants'
import { GIFT_TONES } from '@/constants/giftLinks'
import { pageShell } from '@/lib/shell'
import { carouselContainerVariants } from '@/lib/variants'
import { useAuthStore } from '@/stores/core/useAuthStore'
import { useChildrenStore } from '@/stores/publicStore/childrenStore'
import { childAgeMonths, pluralizeRu } from '@/utils/formatChildAge'
import { ageGenitive } from '@/utils/productAge'
import { PRODUCT_TILE_SELECT_BELOW_FOLD, toProductTiles } from '@/utils/productTiles'
import { BIRTHDAY_SOON_DAYS, LAST_YEARS, nextBirthday, parsePickerGender, parsePickerYears, pickerMonths, savedChoiceNow } from '@/utils/toyPicker'

/**
 * Подбор игрушек по возрасту (28 декабря 2026) — одна страница для всех.
 *
 * Дети записаны в «Моих детях» — открывается сразу подбор для ребёнка, без
 * вопросов. Не записаны — один вопрос про возраст, и игрушки тут же; просьба
 * войти и записать день рождения стоит уже среди них. Выбранный возраст лежит в
 * адресе (ссылку можно переслать) и в браузере — до следующего захода.
 *
 * С сервера приходит только вопрос: HTML у всех один, а чьи дети и что уже
 * куплено, известно лишь браузеру. Поэтому страница закрыта от индексации.
 */
definePageMeta({ layout: 'shell', shell: pageShell })

const PATH = '/podbor'
/** Плиток за раз; делится на 2, 4 и 5 колонок. */
const PAGE_SIZE = 20
/** Плиток в «На вырост» и «Ко дню рождения» — один ряд. */
const NEXT_SIZE = 4

const route = useRoute()
const supabase = useSupabaseClient<Database>()
const authStore = useAuthStore()
const { isLoggedIn, user } = storeToRefs(authStore)
const childrenStore = useChildrenStore()
const containerClass = carouselContainerVariants({ contained: 'always' })

// ─── Для кого подбираем ──────────────────────────────────────────────────────
/*
 * Свой снимок параметров, а не `route.query`: удержанная страница видит и адреса
 * других страниц, а до монтирования разметка обязана совпасть с серверной.
 */
const query = ref<LocationQuery>({})
/** Адрес, браузер и дети прочитаны — можно решать, что показать. */
const isReady = ref(false)
watch(() => route.query, (next) => {
  if (isReady.value && route.path === PATH)
    query.value = next
})

const saved = useLocalStorage<SavedChoice | null>('uhti-podbor', null, {
  serializer: StorageSerializers.object,
  initOnMounted: true,
})

/** Вошёл, а дети ещё едут: вопрос про возраст мигнул бы и пропал. */
const isLoadingChildren = ref(false)
onMounted(async () => {
  query.value = route.query
  if (isLoggedIn.value && !childrenStore.children.length) {
    isLoadingChildren.value = true
    await childrenStore.fetchChildren()
    isLoadingChildren.value = false
  }
  isReady.value = true
})
watch(isLoggedIn, value => value && childrenStore.fetchChildren())

const children = computed(() => isReady.value && isLoggedIn.value ? childrenStore.children : [])
const childId = ref<string | null>(null)

const chosen = computed((): PickerChoice => ({
  years: parsePickerYears(query.value.age),
  gender: parsePickerGender(query.value.gender),
}))
/** Возраст в адресе — смотрят не своего ребёнка. `?age=any` — «Другой возраст», сам ещё не выбран. */
const isChosen = computed(() => 'age' in query.value || 'gender' in query.value)

const child = computed((): ChildrenRow | null => {
  if (isChosen.value)
    return null
  return children.value.find(c => c.id === childId.value)
    ?? children.value.find(c => (nextBirthday(c.birth_date)?.days ?? Infinity) <= BIRTHDAY_SOON_DAYS)
    ?? children.value[0]
    ?? null
})
const choice = computed((): PickerChoice => {
  if (isChosen.value || !isReady.value || children.value.length)
    return chosen.value
  return savedChoiceNow(saved.value) ?? chosen.value
})

/**
 * Адрес меняется без записи в историю: «назад» уводит со страницы, а не листает
 * возрасты. Выбор меняется сразу, не дожидаясь роутера: два быстрых нажатия —
 * «4» и «Девочке» — иначе спорят, и первое теряется.
 */
function go(next: LocationQuery) {
  query.value = next
  return navigateTo({ path: PATH, query: next }, { replace: true })
}

function choose(patch: Partial<PickerChoice>) {
  const { years, gender } = { ...choice.value, ...patch }
  if (years !== null)
    saved.value = { years, gender, at: new Date().toISOString() }
  return go({ age: String(years ?? 'any'), ...(gender && { gender }) })
}

function showChild(id: string) {
  childId.value = id
  return go({})
}

const isFormOpen = ref(false)

// ─── Игрушки ─────────────────────────────────────────────────────────────────
interface Target {
  months: number | null
  gender: PickerGender | null
  /** Возраст «на вырост» — следующий день рождения. */
  nextMonths: number | null
  /** День рождения скоро: вместо «на вырост» — идеи к нему. */
  isBirthday: boolean
}

const target = computed((): Target => {
  const months = child.value
    ? childAgeMonths(child.value.birth_date)
    : choice.value.years === null ? null : pickerMonths(choice.value.years)
  const birthday = child.value && nextBirthday(child.value.birth_date)
  return {
    months,
    gender: child.value ? parsePickerGender(child.value.gender) : choice.value.gender,
    nextMonths: months === null ? null : (Math.floor(months / 12) + 1) * 12,
    isBirthday: !!birthday && birthday.days > 0 && birthday.days <= BIRTHDAY_SOON_DAYS,
  }
})

/** Что подходит, по порядку. Правило — в базе, `pick_toys`. */
async function pickIds(userId: string | null, months: number | null, gender: PickerGender | null): Promise<string[]> {
  const { data, error } = await supabase
    .rpc('pick_toys', {
      // Гость — null: покупок у него нет. В типах базы параметр не бывает пустым
      p_user_id: userId as string,
      p_limit: 1000,
      p_age_months: months ?? undefined,
      p_gender: gender ?? undefined,
    })
    .order('place')
  if (error)
    throw error
  return data.map(row => row.product_id)
}

async function fetchTiles(ids: string[]): Promise<BaseProduct[]> {
  if (!ids.length)
    return []
  const { data, error } = await supabase.from('products').select(PRODUCT_TILE_SELECT_BELOW_FOLD).in('id', ids)
  if (error)
    throw error
  const byId = new Map(toProductTiles(data).map(tile => [tile.id, tile as unknown as BaseProduct]))
  return ids.map(id => byId.get(id)).filter(p => p !== undefined)
}

/** Игрушки, до которых ребёнок дорастёт к следующему дню рождения. */
async function fetchOlderIds(months: number, nextMonths: number): Promise<Set<string>> {
  const { data, error } = await supabase
    .from('products')
    .select('id')
    .eq('is_active', true)
    .gt('min_age_months', months)
    .lte('min_age_months', nextMonths)
  if (error)
    throw error
  return new Set(data.map(row => row.id))
}

/** Первая страница берёт список целиком, остальные — следующие плитки из него. */
async function fetchPage(userId: string | null, { months, gender, nextMonths, isBirthday }: Target, queue: string[] | null) {
  let nextIds: string[] = []
  if (!queue) {
    const [now, later, older] = await Promise.all([
      // Перед праздником всё берётся из одного списка — для нового возраста
      isBirthday ? [] : pickIds(userId, months, gender),
      nextMonths === null ? [] : pickIds(userId, nextMonths, gender),
      months === null || nextMonths === null ? new Set<string>() : fetchOlderIds(months, nextMonths),
    ])
    nextIds = (isBirthday ? later : later.filter(id => older.has(id))).slice(0, NEXT_SIZE)
    queue = isBirthday ? later.filter(id => !older.has(id) && !nextIds.includes(id)) : now
  }
  const ids = queue.slice(0, PAGE_SIZE)
  const tiles = await fetchTiles([...ids, ...nextIds])
  return {
    toys: tiles.filter(p => ids.includes(p.id)),
    next: tiles.filter(p => nextIds.includes(p.id)),
    total: queue.length,
    queue: queue.slice(PAGE_SIZE),
  }
}

const { data, isError, isPlaceholderData, isFetchingNextPage, hasNextPage, fetchNextPage, refetch } = useInfiniteQuery({
  queryKey: computed(() => ['podbor', user.value?.id ?? null, target.value] as const),
  queryFn: ({ queryKey: [, userId, forWhom], pageParam }) => fetchPage(userId, forWhom, pageParam),
  initialPageParam: null as string[] | null,
  getNextPageParam: last => last.queue.length ? last.queue : undefined,
  enabled: isReady,
  // Порядок равных случаен: перечитать список под рукой — перемешать его
  staleTime: Infinity,
  // Сменили возраст — прежние плитки стоят, пока не приехали новые
  placeholderData: keepPreviousData,
})

const toys = computed(() => data.value?.pages.flatMap(page => page.toys) ?? [])
const nextToys = computed(() => data.value?.pages[0]?.next ?? [])
const total = computed(() => data.value?.pages[0]?.total ?? 0)

const nextYears = computed(() => (target.value.nextMonths ?? 0) / 12)
const nextTitle = computed(() => target.value.isBirthday
  ? `Ко дню рождения: исполнится ${nextYears.value} ${pluralizeRu(nextYears.value, ['год', 'года', 'лет'])}`
  : `На вырост: с ${ageGenitive(nextYears.value * 12)}`)

async function showNextAge() {
  await choose({ years: nextYears.value, gender: target.value.gender })
  window.scrollTo({ top: 0 })
}

/** Просим запомнить, когда игрушки уже на экране: возраст выбран, а дети не записаны. */
const canRemember = computed(() => choice.value.years !== null && !children.value.length)

// ─── SEO ─────────────────────────────────────────────────────────────────────
const TITLE = 'Подбор игрушек по возрасту'
const DESCRIPTION = 'Выберите возраст ребёнка — покажем игрушки, которые ему подходят и есть в наличии в Алматы.'

defineOgImageComponent('OgImageCatalog', { title: TITLE, description: 'Игрушки, которые подходят ребёнку и есть в наличии', kicker: 'ПОДБОР' })
useIndexableRobotsRule({ noindex: true, follow: true })
useSeoMeta({
  title: `${TITLE} | Ухтышка`,
  description: DESCRIPTION,
  ogTitle: TITLE,
  ogDescription: DESCRIPTION,
  ogType: 'website',
  ogUrl: `https://uhti.kz${PATH}`,
  ogSiteName: 'Ухтышка',
  ogLocale: 'ru_RU',
  twitterCard: 'summary_large_image',
  robots: useRobotsContent('noindex, follow'),
})
</script>

<template>
  <div class="bg-background" :style="GIFT_TONES.sky">
    <div :class="containerClass" class="pt-4 pb-10 md:pt-6 md:pb-16">
      <Breadcrumbs :items="[{ id: 'podbor', name: 'Подбор игрушек' }]" compact />

      <PodborHero
        :children="children"
        :child="child"
        :choice="choice"
        :loading="isLoadingChildren"
        @child="showChild"
        @other="isChosen || choose({})"
        @add="isFormOpen = true"
        @choose="choose"
      />

      <div v-if="isError && !data" class="mt-10 flex flex-col items-center gap-4 py-10 text-center">
        <p class="text-muted-foreground">
          Не получилось загрузить игрушки.
        </p>
        <Button variant="outline" class="h-11 rounded-full px-6" @click="refetch()">
          Попробовать ещё раз
        </Button>
      </div>

      <div v-else-if="!data" class="mt-9 grid grid-cols-2 gap-3 md:mt-12 md:grid-cols-3 md:gap-4 lg:grid-cols-4 xl:grid-cols-5">
        <Skeleton v-for="i in 10" :key="i" class="h-[330px] rounded-[20px]" />
      </div>

      <div v-else class="transition-opacity" :class="{ 'opacity-50': isPlaceholderData }">
        <!-- Праздник близко — идеи к нему стоят первыми -->
        <template v-for="part in target.isBirthday ? ['next', 'now'] : ['now', 'next']" :key="part">
          <section v-if="part === 'now'" class="mt-9 md:mt-12">
            <div class="mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 class="text-[23px] font-extrabold leading-tight tracking-tight lg:text-[32px]">
                {{ target.months === null ? 'Популярное' : 'Подходит сейчас' }}
              </h2>
              <span v-if="target.months !== null && total" class="text-sm font-semibold text-muted-foreground">
                {{ total }} {{ pluralizeRu(total, ['игрушка', 'игрушки', 'игрушек']) }}
              </span>
            </div>

            <p v-if="!toys.length" class="text-muted-foreground">
              Сейчас в наличии ничего нет — загляните позже или выберите соседний возраст.
            </p>

            <div class="grid grid-flow-row-dense grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4 xl:grid-cols-5">
              <template v-for="(product, index) in toys" :key="product.id">
                <ProductCard :product="product" :position="index" />
                <aside
                  v-if="canRemember && index === Math.min(NEXT_SIZE, toys.length) - 1"
                  class="col-span-full grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 rounded-3xl bg-[var(--gift-tint)] p-5 md:grid-cols-[auto_minmax(0,1fr)_auto] md:gap-x-6 md:gap-y-1 md:px-7"
                >
                  <Icon name="fluent-emoji-flat:birthday-cake" class="size-9 md:row-span-2 md:size-12" />
                  <h3 class="text-lg font-extrabold tracking-tight text-[color:var(--gift-ink)]">
                    Запомнить возраст?
                  </h3>
                  <p class="col-span-2 text-pretty text-[14.5px] leading-relaxed text-[color:var(--gift-ink-soft)] md:col-span-1 md:col-start-2">
                    {{ isLoggedIn ? 'Запишите' : 'Войдите и запишите' }} день рождения ребёнка — дальше возраст посчитаем сами,
                    а за неделю до праздника подарим {{ BIRTHDAY_BONUS }}.
                  </p>
                  <Button
                    class="col-span-2 mt-2 h-12 rounded-full px-6 text-[14.5px] font-bold md:col-span-1 md:col-start-3 md:row-span-2 md:row-start-1 md:mt-0"
                    @click="isLoggedIn ? isFormOpen = true : authStore.signInWithOAuth('google', PATH)"
                  >
                    {{ isLoggedIn ? 'Добавить ребёнка' : 'Войти через Google' }}
                  </Button>
                </aside>
              </template>
            </div>

            <div v-if="hasNextPage" class="mt-6 flex justify-center">
              <Button variant="outline" class="h-12 rounded-full px-8 font-bold" :disabled="isFetchingNextPage" @click="fetchNextPage()">
                {{ isFetchingNextPage ? 'Загружаем…' : 'Показать ещё' }}
              </Button>
            </div>
          </section>

          <section v-else-if="nextToys.length" class="mt-9 md:mt-12">
            <h2 class="mb-4 text-balance text-[23px] font-extrabold leading-tight tracking-tight lg:text-[32px]">
              {{ nextTitle }}
            </h2>
            <div class="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4 xl:grid-cols-5">
              <ProductCard v-for="(product, index) in nextToys" :key="product.id" :product="product" :position="target.isBirthday ? index : undefined" />
              <button
                v-if="nextYears <= LAST_YEARS"
                type="button"
                class="flex min-h-24 flex-col items-center justify-center gap-2 rounded-[20px] bg-[var(--gift-tint)] p-4 text-center font-bold text-[color:var(--gift-accent-ink)] transition-colors hover:bg-[var(--gift-line-soft)]"
                @click="showNextAge"
              >
                <Icon name="lucide:arrow-right" class="size-6" />
                Всё для {{ ageGenitive(nextYears * 12) }}
              </button>
            </div>
          </section>
        </template>
      </div>
    </div>

    <ProfileChildFormDialog v-model:open="isFormOpen" :gender="choice.gender" @added="row => showChild(row.id)" />
  </div>
</template>
