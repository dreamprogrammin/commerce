<script setup lang="ts">
import type { CouncilConclusion } from '@/utils/council'

/*
 * Главный обращается к владельцу: дела, которые ждут решения, и вопросы ему.
 * Одна и та же карточка справа от сцены и в нижнем листе на телефоне. Отвечают
 * пока в «Умном закупе» — кнопкой «Сделано» или «Не то»; «Одобрить» прямо здесь
 * — следующий этап, для него нужна миграция.
 */
defineProps<{
  /** Дела без ответа владельца */
  actions: CouncilConclusion[]
  /** Вопросы, которые совет сам не решил */
  owner: CouncilConclusion[]
  /** Совет сегодняшний */
  today: boolean
}>()
</script>

<template>
  <div class="flex min-h-0 flex-col gap-3.5 text-[#1C2740] md:gap-[18px]" data-testid="council-ask">
    <h2 class="text-balance text-xl font-extrabold leading-[26px] tracking-[-0.01em] md:text-[23px] md:leading-[30px]">
      {{ !actions.length ? 'Нужно ваше решение:' : today ? 'Вот что предлагаем сделать сегодня:' : 'Вот что предлагаем сделать:' }}
    </h2>
    <!-- Длинный список прокручивается внутри, кнопка всегда на виду -->
    <div class="-mb-3.5 -mr-2 flex min-h-0 flex-col gap-3.5 overflow-y-auto pb-3.5 pr-2 [mask-image:linear-gradient(to_top,transparent_0,#000_14px)]">
      <ol v-if="actions.length" class="flex flex-col gap-2.5 md:gap-3.5">
        <li v-for="(c, i) in actions" :key="c.id" class="flex items-start gap-3" data-testid="council-ask-item">
          <span class="flex size-7 shrink-0 items-center justify-center rounded-full bg-[#E3EEFE] text-base font-extrabold text-[#1A5BBB]">{{ i + 1 }}</span>
          <span class="min-w-0 pt-0.5 text-base font-semibold leading-[22px] text-pretty [overflow-wrap:anywhere] md:text-[17px] md:leading-6">{{ c.text }}</span>
        </li>
      </ol>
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
      <Button as-child class="h-[52px] rounded-[14px] text-[17px] font-extrabold md:h-14 md:text-[19px]">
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
