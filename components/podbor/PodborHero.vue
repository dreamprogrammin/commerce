<script setup lang="ts">
/**
 * Заставка «Подбора»: для кого показаны игрушки и как это поменять. Вид — от
 * подборок подарков (`GiftHero`), цвета — `--gift-*` со страницы.
 */
import type { ChildrenRow } from '@/types'
import type { PickerChoice, PickerGender } from '@/utils/toyPicker'
import { BIRTHDAY_BONUS } from '@/constants'
import { childAgeMonths, formatChildAge, pluralizeRu } from '@/utils/formatChildAge'
import { BIRTHDAY_SOON_DAYS, LAST_YEARS, nextBirthday, PICKER_YEARS, pickerAgeFor } from '@/utils/toyPicker'

const props = defineProps<{
  /** Дети покупателя: по кнопке на каждого. */
  children: ChildrenRow[]
  /** Чьи игрушки показаны; `null` — выбирают возраст. */
  child: ChildrenRow | null
  choice: PickerChoice
  /** Дети ещё едут — место держат заглушки. */
  loading?: boolean
}>()
defineEmits<{
  child: [id: string]
  /** «Другой возраст» */
  other: []
  add: []
  choose: [choice: Partial<PickerChoice>]
}>()

const GENDERS: { value: PickerGender | null, label: string }[] = [
  { value: 'female', label: 'Девочке' },
  { value: 'male', label: 'Мальчику' },
  { value: null, label: 'Неважно' },
]
const FOR_WHOM = { female: 'девочки', male: 'мальчика' }

const ageShort = (years: number) => years === 0 ? 'до 1' : years === LAST_YEARS ? `${years}+` : String(years)

/** «Игрушки для девочки» + «4 лет»: возраст выделен. */
const heading = computed((): [string, string] => {
  if (props.child)
    return [props.child.name, formatChildAge(props.child.birth_date)]
  const { years, gender } = props.choice
  if (years === null)
    return ['Подберём игрушку', 'по возрасту']
  return [`Игрушки для ${gender ? FOR_WHOM[gender] : 'ребёнка'}`, pickerAgeFor(years)]
})

/** Большая цифра на фоне: годы, а малышу до года — месяцы. */
const digit = computed(() => {
  if (props.child) {
    const months = childAgeMonths(props.child.birth_date) ?? 0
    return String(months < 12 ? months : Math.floor(months / 12))
  }
  return props.choice.years === null ? '?' : ageShort(props.choice.years).replace('до ', '')
})

const lead = computed(() => {
  if (!props.child) {
    return props.choice.years === null
      ? 'Выберите возраст — покажем то, что подходит ребёнку и есть в наличии.'
      : 'Всё подходит по возрасту и есть в наличии.'
  }
  const birthday = nextBirthday(props.child.birth_date)
  if (birthday?.days === 0)
    return 'Сегодня день рождения — поздравляем!'
  if (!birthday || birthday.days > BIRTHDAY_SOON_DAYS)
    return 'Всё подходит по возрасту. То, что вы уже покупали, не показываем.'
  const when = `День рождения через ${birthday.days} ${pluralizeRu(birthday.days, ['день', 'дня', 'дней'])}`
  // Бонусы приходят ровно за неделю и не больше трёх раз в год: ближе или на
  // четвёртого ребёнка не обещаем
  return birthday.days >= 7 && props.children.length <= 3
    ? `${when}, за неделю до него подарим ${BIRTHDAY_BONUS}.`
    : `${when}.`
})
</script>

<template>
  <section class="relative overflow-hidden rounded-3xl bg-[image:var(--gift-bg)] px-4 pt-[22px] pb-[18px] lg:rounded-[32px] lg:px-12 lg:py-10">
    <span
      class="pointer-events-none absolute -top-[0.14em] right-[0.02em] select-none text-[260px] font-black leading-none text-white/55 lg:top-1/2 lg:right-12 lg:-translate-y-[53%] lg:text-[440px]"
      aria-hidden="true"
    >{{ loading ? '' : digit }}</span>

    <div v-if="loading" class="flex flex-col gap-3 lg:gap-3.5" aria-busy="true">
      <Skeleton class="mb-1 h-11 w-56 rounded-full bg-white/60" />
      <Skeleton class="h-9 w-64 rounded-xl bg-white/60 lg:h-[57px] lg:w-96" />
      <Skeleton class="h-[45px] w-full max-w-sm bg-white/60 lg:h-[51px]" />
    </div>

    <div v-else class="relative flex flex-col gap-3 lg:gap-3.5">
      <!-- pb-3 — под тень кнопок: лента с прокруткой режет всё, что за её краем -->
      <div v-if="children.length" class="hide-scrollbar -mx-4 -mb-2 flex gap-2 overflow-x-auto px-4 pb-3">
        <button
          v-for="item in children"
          :key="item.id"
          type="button"
          class="pb-pill"
          :class="{ 'pb-on': item.id === child?.id }"
          :aria-pressed="item.id === child?.id"
          @click="$emit('child', item.id)"
        >
          <Icon :name="item.gender === 'male' ? 'fluent-emoji-flat:boy' : 'fluent-emoji-flat:girl'" class="size-5 shrink-0" />
          <span class="max-w-[14ch] truncate">{{ item.name }}</span>
        </button>
        <button type="button" class="pb-pill" :class="{ 'pb-on': !child }" :aria-pressed="!child" @click="$emit('other')">
          Другой возраст
        </button>
        <button type="button" class="pb-pill" @click="$emit('add')">
          <Icon name="lucide:plus" class="size-[17px] shrink-0" />
          Добавить
        </button>
      </div>

      <h1 class="text-balance break-words text-[31px] leading-[1.14] font-extrabold tracking-[-0.035em] text-[color:var(--gift-ink)] lg:text-5xl lg:leading-[1.1]">
        {{ heading[0] }}
        <span class="inline-block whitespace-nowrap rounded-[10px] bg-[var(--gift-accent)] px-[11px] pb-0.5 text-white shadow-[0_8px_20px_rgb(var(--gift-glow)/0.24)] lg:rounded-[14px] lg:px-4 lg:pb-1">{{ heading[1] }}</span>
      </h1>
      <p class="max-w-[46ch] text-pretty text-[14.5px] leading-[1.55] text-[color:var(--gift-ink-soft)] lg:text-[16.5px]">
        {{ lead }}
      </p>

      <div v-if="!child" class="mt-1 flex flex-col gap-3.5">
        <fieldset>
          <legend class="mb-2 text-[15px] font-bold text-[color:var(--gift-ink)]">
            Сколько лет ребёнку?
          </legend>
          <div class="grid grid-cols-6 gap-1.5 sm:flex sm:flex-wrap sm:gap-2">
            <button
              v-for="years in PICKER_YEARS"
              :key="years"
              type="button"
              class="pb-age"
              :class="{ 'pb-on': choice.years === years }"
              :aria-pressed="choice.years === years"
              :aria-label="`${ageShort(years)} ${years ? pluralizeRu(years, ['год', 'года', 'лет']) : 'года'}`"
              @click="$emit('choose', { years })"
            >
              {{ ageShort(years) }}
            </button>
          </div>
        </fieldset>
        <fieldset class="flex flex-wrap gap-1.5 sm:gap-2">
          <legend class="sr-only">
            Кому игрушка
          </legend>
          <button
            v-for="gender in GENDERS"
            :key="gender.label"
            type="button"
            class="pb-pill"
            :class="{ 'pb-on': choice.gender === gender.value }"
            :aria-pressed="choice.gender === gender.value"
            @click="$emit('choose', { gender: gender.value })"
          >
            {{ gender.label }}
          </button>
        </fieldset>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* @layer components — см. docs/SCOPED_STYLES_TAILWIND_LAYERS.md */
@layer components {
  .pb-age,
  .pb-pill {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    gap: 7px;
    min-height: 44px;
    border-radius: 999px;
    background: rgb(255 255 255 / 0.86);
    box-shadow: 0 2px 8px rgb(var(--gift-shade) / 0.08);
    color: var(--gift-ink);
    font-weight: 700;
    font-size: 14.5px;
    white-space: nowrap;
    cursor: pointer;
    transition:
      background 0.15s ease,
      color 0.15s ease;
  }

  .pb-pill {
    padding: 0 16px;
  }

  .pb-age {
    min-width: 48px;
    border-radius: 14px;
    font-weight: 800;
    font-size: 16px;
  }

  .pb-age:hover,
  .pb-pill:hover {
    background: #fff;
  }

  .pb-on,
  .pb-on:hover {
    background: var(--gift-accent);
    color: #fff;
  }
}
</style>
