<script setup lang="ts">
import type { LibraryLogEntry } from '@/utils/libraryFacts'
import { libraryUsd } from '@/utils/libraryFacts'
import { libraryGlue } from '@/utils/libraryView'

/*
 * «Что делали агенты» под «Библиотекой» (Claude Design, 23.12.2026): пять последних
 * записей и рядом — расход за месяц.
 */
const props = defineProps<{
  log: readonly LibraryLogEntry[]
  money: { month: string, spent: number, budget: number, out: boolean }
  loading?: boolean
}>()
const full = computed(() => props.money.budget > 0 && props.money.spent >= props.money.budget)
const share = computed(() => props.loading || !props.money.budget ? 0 : Math.min(100, props.money.spent / props.money.budget * 100))
</script>

<template>
  <div class="lb-row2">
    <section class="lb-box" aria-label="Что делали агенты" data-testid="library-log">
      <h2>Что делали агенты</h2>
      <p v-if="loading || !log.length" class="lb-none">
        {{ loading ? 'Загружаю…' : 'Записей пока нет — появятся после первой почты.' }}
      </p>
      <ol v-else class="lb-log">
        <li v-for="(l, i) in log.slice(0, 5)" :key="`${i}-${l.at}`" data-testid="library-log-entry">
          <span class="lb-head"><AdminCouncilRobot :role="l.who" head class="lb-fill" /></span>
          <time>{{ l.at }}</time>
          <span>{{ libraryGlue(l.text) }}</span>
          <small v-if="l.cost">{{ libraryUsd(l.cost) }}</small>
        </li>
      </ol>
    </section>
    <section class="lb-box lb-money" aria-label="Расход агента" data-testid="library-money">
      <h2>Расход агента за {{ money.month }}</h2>
      <b>{{ loading ? '—' : libraryUsd(money.spent) }} <small>из {{ libraryUsd(money.budget) }}</small></b>
      <div class="lb-bar" :class="{ 'lb-bar-full': full }">
        <i :style="{ width: `${share}%` }" />
      </div>
      <p v-if="money.out" class="lb-none" data-testid="library-money-out">
        {{ libraryGlue('Но кончился общий бюджет ИИ — он один на весь сайт. Писатель не пишет, пока вы его не пополните') }}
      </p>
    </section>
  </div>
</template>
