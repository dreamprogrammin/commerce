<script setup lang="ts">
import type { COUNCIL_SEATS, CouncilMessage } from '@/utils/council'
import type { CouncilTeamId } from '@/utils/councilScene'
import { COUNCIL_SEAT_TEAM, COUNCIL_TEAM } from '@/utils/councilScene'

/*
 * Карточка сотрудника с его докладом — макет «Карточки сотрудников»
 * (TeamCards.dc.html, Claude Design, 22.12.2026): робот в форме на цвете своей
 * команды, имя, чем занят. В админке под ними — что он узнал за период: факты
 * из его таблиц, без ИИ. Главный — двойная карточка с плакатом и игрушками.
 */
const props = defineProps<{
  seat: (typeof COUNCIL_SEATS)[number]
  report: CouncilMessage
}>()

const TINT: Record<CouncilTeamId, { back: string, ink: string }> = {
  seo: { back: '#E3EEFE', ink: '#1A5BBB' },
  buy: { back: '#DDF5E6', ink: '#0B6B35' },
  shop: { back: '#FFE9D8', ink: '#9A3B00' },
}
const main = computed(() => props.seat.id === 'main')
const team = computed(() => COUNCIL_SEAT_TEAM[props.seat.id])
/** Соседи смотрят друг на друга, Главный и Оценщик машут — как на макете */
const look = computed(() => ({ counter: 0.15, reader: 0.15, checker: -0.15, seller: -0.15 } as Record<string, number>)[props.seat.id] ?? 0)
const waves = computed(() => main.value || props.seat.id === 'assessor')
</script>

<template>
  <li
    class="council-card flex overflow-hidden rounded-2xl bg-white text-[#1C2740] shadow-[0_1px_3px_rgba(28,39,64,.1),0_6px_18px_rgba(28,39,64,.05)]"
    :class="{ 'council-card--main': main }"
    data-testid="council-report"
    :data-speaker="seat.id"
  >
    <div class="council-pic relative shrink-0 overflow-hidden" :style="{ background: TINT[team].back }">
      <span class="council-glow absolute left-1/2 -translate-x-1/2 rounded-full bg-white/60" />
      <template v-if="main">
        <AdminCouncilDecor thing="poster" paper="#F8FBFF" class="council-poster absolute" />
        <AdminCouncilDecor thing="toybox" class="council-toys absolute" />
      </template>
      <svg viewBox="-60 -16 120 56" class="council-stand absolute left-1/2 -translate-x-1/2 overflow-visible" aria-hidden="true">
        <ellipse cx="0" cy="25" rx="57" ry="13" fill="#2B4A86" opacity=".14" />
        <path d="M-50 0 L-50 16 A50 14 0 0 0 50 16 L50 0 Z" :fill="COUNCIL_TEAM[team].color" />
        <ellipse cx="0" cy="0" rx="50" ry="14" :fill="COUNCIL_TEAM[team].top" />
      </svg>
      <div class="council-bot absolute left-1/2 -translate-x-1/2">
        <AdminCouncilRobot :role="seat.id" :pose="waves ? 'wave' : 'rest'" :look="{ x: look, y: 0 }" blink />
      </div>
    </div>
    <div class="flex min-w-0 flex-1 flex-col gap-1.5 p-3.5 sm:px-[18px] sm:pb-[18px] sm:pt-4">
      <div class="flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1.5">
        <h3 class="whitespace-nowrap text-lg font-extrabold leading-6 tracking-[-0.01em]">
          {{ seat.name }}
        </h3>
        <span class="inline-flex h-6 items-center whitespace-nowrap rounded-full px-[9px] text-[13px] font-extrabold" :style="{ background: TINT[team].back, color: TINT[team].ink }">{{ seat.team }}</span>
      </div>
      <p class="text-[15px] font-semibold leading-5 text-pretty text-[#3C4860]">
        {{ seat.job }}
      </p>
      <ul v-if="report.facts.length" class="council-facts mt-1.5 flex flex-col gap-1.5 border-t border-[#EDF0F5] pt-2.5 text-sm leading-5" data-testid="council-facts">
        <li v-for="(f, i) in report.facts" :key="i" class="break-inside-avoid [overflow-wrap:anywhere]" data-testid="council-fact">
          <span class="text-[#5F6B7C]">{{ f.label }}:</span>&#32;<span class="font-bold">{{ f.value }}</span>
          <span v-if="f.hint" class="block text-xs text-[#5F6B7C]">{{ f.hint }}</span>
        </li>
      </ul>
      <p v-else class="mt-1.5 border-t border-[#EDF0F5] pt-2.5 text-sm leading-5 text-[#5F6B7C]" data-testid="council-quiet">
        {{ report.body }}
      </p>
    </div>
  </li>
</template>

<style scoped>
/*
 * Размеры — от ширины сетки (@container у списка), а не окна: сбоку меню админки.
 * Узко — робот слева, текст справа; шире — картинка сверху, как на макете.
 */
.council-pic {
  width: 116px;
}
.council-glow {
  top: 12px;
  width: 104px;
  height: 104px;
}
.council-stand {
  bottom: auto;
  top: 128px;
  width: 78px;
}
.council-bot {
  top: 18px;
  width: 84px;
  height: 121px;
}
.council-poster,
.council-toys {
  display: none;
}
@container (min-width: 560px) {
  .council-card {
    flex-direction: column;
  }
  .council-card--main {
    grid-column: span 2;
  }
  .council-pic {
    width: auto;
    height: 208px;
  }
  .council-glow {
    top: 18px;
    width: 164px;
    height: 164px;
  }
  .council-stand {
    top: auto;
    bottom: 6px;
    width: 118px;
  }
  .council-bot {
    top: auto;
    bottom: 29px;
    width: 114px;
    height: 164px;
  }
  .council-card--main .council-facts {
    display: block;
    columns: 2;
    column-gap: 24px;
  }
  .council-card--main .council-facts > li + li {
    margin-top: 6px;
  }
  .council-poster {
    display: block;
    left: 22px;
    top: 28px;
    width: 126px;
  }
  .council-toys {
    display: block;
    right: 30px;
    bottom: 18px;
    width: 72px;
  }
}
</style>
