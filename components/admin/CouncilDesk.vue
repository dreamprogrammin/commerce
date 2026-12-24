<script setup lang="ts">
import type { CouncilSeatId } from '@/utils/council'

/*
 * Рабочий стол робота на «Совете», пока план в деле, — макет CouncilBoard.dc.html
 * (Claude Design, 22.12.2026): ноутбук и своя вещь — у Читателя сообщения, у
 * Продавца подарок, у остальных кружка с «У», у Описателя в ней карандаш.
 */
defineProps<{ who: CouncilSeatId, color: string, top: string }>()

const U = 'M80.3 13.8C77.9 11.2 75.9 10 74 10C70.5 10 68.6 15.5 67.1 20.2C63.8 29.7 62.2 39.6 56.1 48C52.6 53 49.6 55 46.3 55.1C42.6 55.2 41.2 52.4 41.2 48.3C41.2 41.5 44.8 33 46.4 25.3C48.2 16 43.6 9.9 36.3 9.9C26.8 9.9 19.2 18.6 19.2 26.3C19.2 31.6 22.4 34.3 28.1 33.7C27.3 32 27 30.2 27 28C27 21.4 30 14.9 34.9 14.9C37.7 14.9 38.7 17.4 38.7 20.4C38.7 27.5 33 39.2 33 49C33 57 36.4 61.3 43.6 61.3C49.5 61.3 54.6 58.6 58.7 53.4C58 61.8 54.8 74.1 49.7 80.4C47 83.7 43.9 85.3 40.7 85.3C36.6 85.3 34.4 82.9 34.4 79C34.4 76.5 35.1 74.3 35.8 72.7C31.2 73 27.3 76.2 27.3 81C27.3 87 32.6 90.3 39.6 90.3C46.5 90.3 51.6 87.3 54.9 84C64.6 74.2 68 49.2 71.9 35.2C73.1 31 74.4 26.7 76.1 22.7C77.4 19.8 78.8 16.6 80.3 13.8Z'
</script>

<template>
  <svg viewBox="-70 -36 140 72" class="overflow-visible" aria-hidden="true">
    <ellipse cx="0" cy="30" rx="62" ry="6" fill="#2B4A86" opacity=".12" />
    <rect x="-58" y="-2" width="116" height="32" rx="9" :fill="color" />
    <rect x="-66" y="-8" width="132" height="14" rx="7" :fill="top" />
    <rect x="-21" y="-29" width="42" height="22" rx="5" fill="#fff" stroke="#C3CEE0" stroke-width="2.5" />
    <circle cx="0" cy="-18.5" r="3.6" :fill="color" />
    <rect x="-31" y="-9" width="62" height="6" rx="3" fill="#C3CEE0" />
    <g v-if="who === 'reader'" transform="translate(-52 -4)">
      <rect x="-10" y="-29" width="22" height="30" rx="3.5" fill="#FFD766" transform="rotate(7)" />
      <rect x="-12" y="-30" width="22" height="30" rx="3.5" fill="#fff" stroke="#C3CEE0" stroke-width="1.6" />
      <path d="M-7 -26 H5 A3 3 0 0 1 8 -23 V-18.5 A3 3 0 0 1 5 -15.5 H-2 L-6 -11.5 V-15.5 H-7 A3 3 0 0 1 -10 -18.5 V-23 A3 3 0 0 1 -7 -26 Z" fill="#2F80ED" />
      <path d="M-3 -9 H6 M-7.5 -4.5 H6" stroke="#AFC1DF" stroke-width="2.6" stroke-linecap="round" />
    </g>
    <g v-else-if="who === 'seller'" transform="translate(-53 -13) scale(.42)">
      <rect x="-31" y="-4" width="62" height="33" rx="6" fill="#8FE3CB" />
      <rect x="-36" y="-13" width="72" height="14" rx="5.5" fill="#B4F0E0" />
      <rect x="-6.5" y="-13" width="13" height="42" fill="#FF6FA0" />
      <path d="M0 -13 C-8 -32 -30 -33 -27 -20 C-25 -12 -10 -12 0 -13 Z M0 -13 C8 -32 30 -33 27 -20 C25 -12 10 -12 0 -13 Z" fill="#FF6FA0" />
      <circle cx="0" cy="-13" r="6" fill="#DB4680" />
    </g>
    <template v-else>
      <g v-if="who === 'describer'" transform="translate(-54 -24) rotate(-14)">
        <path d="M-4 -14 L0 -24 L4 -14 Z" fill="#FFE7C7" />
        <path d="M-1.7 -19.7 L0 -24 L1.7 -19.7 Z" fill="#27345A" stroke="#27345A" stroke-width="1" stroke-linejoin="round" />
        <rect x="-4" y="-14" width="8" height="18" fill="#FFC83D" />
      </g>
      <g transform="translate(-50.5 -4) scale(.95)">
        <path d="M-11 -17 H-14.5 A5.5 5.5 0 0 0 -14.5 -6 H-11" fill="none" stroke="#1F66C7" stroke-width="4" />
        <path d="M-12 -21 H12 V-5 A6 6 0 0 1 6 1 H-6 A6 6 0 0 1 -12 -5 Z" fill="#2F80ED" />
        <ellipse cx="0" cy="-21" rx="12" ry="3.6" fill="#1F66C7" />
        <path transform="translate(-8.4 -17.6) scale(.168)" :d="U" fill="#fff" />
      </g>
    </template>
  </svg>
</template>
