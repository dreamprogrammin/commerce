<script setup lang="ts">
import type { CouncilConclusion } from '@/utils/council'

/*
 * Главный обращается к владельцу: план дня и вопросы ему. Одна и та же карточка
 * справа от сцены и в нижнем листе на телефоне, поэтому что снято и открыт ли
 * «Изменить» хранит страница. «Одобрить» и «Не делать» — один ответ на весь
 * план; «Сделано» у каждого дела — в «Умном закупе».
 */
const props = defineProps<{
  /** Дела, которые ещё не сделаны, — вместе со снятыми раньше */
  actions: CouncilConclusion[]
  /** Вопросы, которые совет сам не решил */
  owner: CouncilConclusion[]
  /** Совет сегодняшний */
  today: boolean
  /** План можно одобрить здесь; до миграции — только отметить в «Умном закупе» */
  plan: boolean
  busy: boolean
}>()
const emit = defineEmits<{ approve: [], refuse: [] }>()
/** Номера снятых дел */
const off = defineModel<number[]>('off', { required: true })
const edit = defineModel<boolean>('edit', { required: true })

const live = computed(() => props.actions.filter(c => !off.value.includes(c.id)))
function toggle(id: number) {
  off.value = off.value.includes(id) ? off.value.filter(x => x !== id) : [...off.value, id]
}
</script>

<template>
  <div class="flex min-h-0 flex-col gap-3.5 text-[#1C2740] md:gap-[18px]" data-testid="council-ask">
    <h2 class="text-balance text-xl font-extrabold leading-[26px] tracking-[-0.01em] md:text-[23px] md:leading-[30px]">
      {{ !actions.length ? 'Нужно ваше решение:' : today ? 'Вот что предлагаем сделать сегодня:' : 'Вот что предлагаем сделать:' }}
    </h2>
    <!-- Длинный список прокручивается внутри, кнопка всегда на виду -->
    <div class="-mb-3.5 -mr-2 flex min-h-0 flex-col gap-3.5 overflow-y-auto pb-3.5 pr-2 [mask-image:linear-gradient(to_top,transparent_0,#000_14px)]">
      <ol v-if="actions.length" class="flex flex-col gap-2.5 md:gap-3.5">
        <li v-for="(c, i) in edit ? actions : live" :key="c.id" data-testid="council-ask-item" :data-off="off.includes(c.id) ? '' : undefined">
          <component :is="edit ? 'label' : 'div'" class="flex items-start gap-3" :class="{ 'cursor-pointer': edit }">
            <input v-if="edit" type="checkbox" class="mx-0.5 mt-px size-6 shrink-0 accent-primary" :checked="!off.includes(c.id)" :disabled="busy" @change="toggle(c.id)">
            <span v-else class="flex size-7 shrink-0 items-center justify-center rounded-full bg-[#E3EEFE] text-base font-extrabold text-[#1A5BBB]">{{ i + 1 }}</span>
            <span class="min-w-0 pt-0.5 text-base font-semibold leading-[22px] text-pretty [overflow-wrap:anywhere] md:text-[17px] md:leading-6" :class="{ 'text-[#5F6B7C] line-through': off.includes(c.id) }">{{ c.text }}</span>
          </component>
        </li>
      </ol>
      <p v-if="actions.length && !live.length && !edit" class="text-[15px] font-semibold text-[#5F6B7C]">
        Вы сняли все пункты
      </p>
      <div v-if="owner.length" class="flex flex-col gap-1.5 rounded-xl bg-[#F3F7FE] p-3" data-testid="council-ask-owner">
        <h3 v-if="actions.length" class="text-sm font-extrabold leading-5">
          Решите вы
        </h3>
        <p v-for="c in owner" :key="c.id" class="text-[15px] font-semibold leading-5 text-pretty [overflow-wrap:anywhere]">
          {{ c.text }}<span v-if="c.why" class="block font-medium text-[#5F6B7C]">{{ c.why }}</span>
        </p>
      </div>
    </div>
    <div class="flex flex-col gap-2.5">
      <template v-if="plan && actions.length">
        <Button class="h-[52px] rounded-[14px] text-[17px] font-extrabold md:h-14 md:text-[19px]" :disabled="busy || !live.length" data-testid="council-approve" @click="emit('approve')">
          Одобрить
        </Button>
        <div class="grid grid-cols-2 gap-2.5">
          <Button variant="outline" class="h-[46px] rounded-xl text-base font-bold" :disabled="busy" data-testid="council-edit" @click="edit = !edit">
            {{ edit ? 'Готово' : 'Изменить' }}
          </Button>
          <Button variant="outline" class="h-[46px] rounded-xl text-base font-bold" :disabled="busy" data-testid="council-refuse" @click="emit('refuse')">
            Не делать
          </Button>
        </div>
      </template>
      <Button v-else as-child class="h-[52px] rounded-[14px] text-[17px] font-extrabold md:h-14 md:text-[19px]">
        <NuxtLink to="/admin/purchasing" data-testid="council-to-purchasing">
          Отметить в «Умном закупе»
        </NuxtLink>
      </Button>
      <p class="text-center text-[13.5px] font-semibold leading-[18px] text-[#5F6B7C]">
        Роботы только предлагают — решаете вы
      </p>
    </div>
  </div>
</template>
