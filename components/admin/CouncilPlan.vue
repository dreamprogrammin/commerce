<script setup lang="ts">
import type { CouncilConclusion } from '@/utils/council'
import { Check } from 'lucide-vue-next'
import { COUNCIL_SPEAKER_NAME } from '@/utils/council'
import { COUNCIL_BUTTON } from '@/utils/councilScene'

/*
 * План дня на «Совете» после ответа владельца (22.12.2026). Одобрен — дела с
 * отметками: «Сделано» ставят, как и раньше, в «Умном закупе». Сняты все —
 * «Сегодня ничего не меняем», и план можно вернуть.
 */
const props = defineProps<{
  /** Дела плана; пусто — от всего отказались */
  items: CouncilConclusion[]
  /** Вопросы, которые совет оставил владельцу */
  owner: CouncilConclusion[]
  /** Совет сегодняшний */
  today: boolean
  busy: boolean
  /** Снятое можно вернуть — снова спросит Главный */
  canReturn: boolean
}>()
const emit = defineEmits<{ back: [] }>()
const done = computed(() => props.items.filter(c => c.status === 'done').length)
/** Чей факт под выводом первый — тот и предложил, как на стикере */
const by = (c: CouncilConclusion) => (c.refs[0] ? `Предложил ${COUNCIL_SPEAKER_NAME[c.refs[0].speaker]}` : '')
</script>

<template>
  <section class="flex flex-col gap-3 text-[#1C2740] md:gap-3.5" aria-label="План" data-testid="council-plan" :data-empty="items.length ? undefined : ''">
    <template v-if="items.length">
      <div class="flex items-baseline gap-2.5">
        <h2 class="flex-1 text-base font-extrabold leading-[22px]">
          {{ today ? 'План на сегодня' : 'План' }}
        </h2>
        <span class="text-sm font-bold tabular-nums text-[#5F6B7C]" data-testid="council-plan-count">{{ done }} из {{ items.length }}</span>
      </div>
      <ol class="-mr-2 flex min-h-0 flex-col gap-3 overflow-y-auto pr-2">
        <li v-for="c in items" :key="c.id" class="flex items-start gap-3" data-testid="council-plan-item" :data-status="c.status">
          <span class="flex size-7 shrink-0 items-center justify-center rounded-full" :class="{ 'bg-[#1E8E4E] text-white': c.status === 'done' }">
            <Check v-if="c.status === 'done'" class="size-4" :stroke-width="3.6" />
            <i v-else class="size-[26px] rounded-full border-4 border-[#D9E7FC]" />
          </span>
          <span class="flex min-w-0 flex-col gap-0.5 text-[15px] font-bold leading-5 text-pretty [overflow-wrap:anywhere]">
            {{ c.text }}
            <span v-if="c.status === 'done' || by(c)" class="text-sm font-semibold leading-[19px]" :class="c.status === 'done' ? 'text-[#0B6B35]' : 'text-[#5F6B7C]'">{{ c.status === 'done' ? 'Готово' : by(c) }}</span>
          </span>
        </li>
      </ol>
    </template>
    <h2 v-else class="text-lg font-extrabold leading-6">
      {{ today ? 'Сегодня ничего не меняем' : 'Решили ничего не менять' }}
    </h2>
    <div v-if="owner.length" class="flex flex-col gap-1 rounded-xl bg-[#F3F7FE] p-3 text-sm leading-5" data-testid="council-plan-owner">
      <h3 class="font-extrabold">
        Решите вы
      </h3>
      <p v-for="c in owner" :key="c.id" class="font-semibold text-pretty [overflow-wrap:anywhere]">
        {{ c.why || c.text }}
      </p>
    </div>
    <Button v-if="canReturn" variant="outline" :class="COUNCIL_BUTTON.second" :disabled="busy" data-testid="council-plan-back" @click="emit('back')">
      Вернуть план
    </Button>
    <NuxtLink v-if="owner.length || done < items.length" to="/admin/purchasing" class="text-sm font-semibold text-primary hover:underline" data-testid="council-to-purchasing">
      Отметить в «Умном закупе» →
    </NuxtLink>
  </section>
</template>
