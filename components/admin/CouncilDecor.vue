<script setup lang="ts">
/*
 * Обстановка «Совета»: плакат «Ухтышка», полка и коробка с игрушками — макет
 * CouncilBoard.dc.html (Claude Design, 22.12.2026). Плакат и коробка стоят и в
 * сцене, и на карточке Главного. Размер — по месту: ширину задаёт родитель.
 * Контуры «У» и «Ухтышка» — те же, что в CouncilRobot.vue: тот файл готовый,
 * приходит из дизайна целиком.
 */
withDefaults(defineProps<{
  thing: 'poster' | 'shelf' | 'toybox'
  /** Бумага плаката: на цветном фоне карточки — светлее */
  paper?: string
}>(), { paper: '#EAF2FE' })

const U = 'M80.3 13.8C77.9 11.2 75.9 10 74 10C70.5 10 68.6 15.5 67.1 20.2C63.8 29.7 62.2 39.6 56.1 48C52.6 53 49.6 55 46.3 55.1C42.6 55.2 41.2 52.4 41.2 48.3C41.2 41.5 44.8 33 46.4 25.3C48.2 16 43.6 9.9 36.3 9.9C26.8 9.9 19.2 18.6 19.2 26.3C19.2 31.6 22.4 34.3 28.1 33.7C27.3 32 27 30.2 27 28C27 21.4 30 14.9 34.9 14.9C37.7 14.9 38.7 17.4 38.7 20.4C38.7 27.5 33 39.2 33 49C33 57 36.4 61.3 43.6 61.3C49.5 61.3 54.6 58.6 58.7 53.4C58 61.8 54.8 74.1 49.7 80.4C47 83.7 43.9 85.3 40.7 85.3C36.6 85.3 34.4 82.9 34.4 79C34.4 76.5 35.1 74.3 35.8 72.7C31.2 73 27.3 76.2 27.3 81C27.3 87 32.6 90.3 39.6 90.3C46.5 90.3 51.6 87.3 54.9 84C64.6 74.2 68 49.2 71.9 35.2C73.1 31 74.4 26.7 76.1 22.7C77.4 19.8 78.8 16.6 80.3 13.8Z'
const WORD = 'M144 -140V-45Q144 -24 136 -9Q127 6 112 14Q96 22 75 22Q56 22 41 17Q26 12 15 4L30 -25Q40 -18 51 -14Q62 -11 73 -11Q89 -11 97 -18Q104 -26 104 -43V-49Q91 -33 67 -33Q40 -33 26 -48Q12 -63 12 -91V-140H51V-94Q51 -80 58 -73Q64 -66 77 -66Q89 -66 97 -73Q104 -80 104 -96V-140ZM234 0 215 -28 194 0H153L194 -54L154 -108H197L216 -81L236 -108H276L236 -56L278 0ZM471 -62V0H433V-56Q433 -67 429 -73Q425 -78 417 -78Q408 -78 403 -72Q398 -66 398 -54V0H360V-56Q360 -78 344 -78Q335 -78 330 -72Q324 -66 324 -54V0H286V-108H323V-97Q329 -104 337 -107Q345 -110 355 -110Q366 -110 375 -106Q384 -102 390 -93Q396 -101 406 -106Q416 -110 428 -110Q448 -110 460 -98Q471 -86 471 -62ZM488 -43V-108H526V-74Q530 -77 537 -79Q544 -80 554 -80Q574 -80 585 -70Q596 -60 596 -40Q596 -19 582 -8Q567 3 542 3Q488 3 488 -43ZM605 -108H643V0H605ZM558 -40Q558 -47 554 -51Q550 -55 542 -55Q537 -55 533 -53Q528 -51 526 -48V-40Q526 -32 530 -27Q534 -23 542 -23Q550 -23 554 -27Q558 -32 558 -40ZM837 -108V0H665V-108H703V-30H732V-108H770V-30H799V-108ZM909 -39H896V0H858V-108H896V-68H910L937 -108H977L940 -56L979 0H934ZM1102 -108V0H1066V-11Q1055 2 1034 2Q1019 2 1007 -5Q995 -12 988 -25Q980 -38 980 -54Q980 -71 988 -84Q995 -97 1007 -103Q1019 -110 1034 -110Q1053 -110 1064 -99V-108ZM1064 -54Q1064 -66 1058 -73Q1052 -80 1042 -80Q1032 -80 1025 -73Q1019 -66 1019 -54Q1019 -42 1025 -35Q1032 -28 1042 -28Q1052 -28 1058 -35Q1064 -42 1064 -54Z'
</script>

<template>
  <!-- плакат «Ухтышка» -->
  <svg v-if="thing === 'poster'" viewBox="0 0 176 62" class="block w-full overflow-visible" aria-hidden="true">
    <rect x="1.5" y="1.5" width="173" height="59" rx="11" :fill="paper" stroke="#CFE0F9" stroke-width="3" />
    <circle cx="17" cy="45" r="8.5" fill="#FFC7DA" />
    <path d="M9.2 42 Q17 47.5 24.8 42 L25.5 45.5 Q17 51.5 8.5 45.5 Z" fill="#fff" />
    <rect x="151" y="37.5" width="14" height="14" rx="3.5" fill="#BDEBDC" transform="rotate(-10 158 44.5)" />
    <path transform="translate(5.5 3)" d="M154 9 L156.3 14 L161.7 14.6 L157.7 18.3 L158.8 23.6 L154 20.9 L149.2 23.6 L150.3 18.3 L146.3 14.6 L151.7 14 Z" fill="#FFD766" stroke="#FFD766" stroke-width="2" stroke-linejoin="round" />
    <path transform="translate(33 37.5) scale(.099)" :d="WORD" fill="#2F80ED" />
    <rect x="8" y="-4" width="26" height="10" rx="2.5" fill="#FFE39B" transform="rotate(-7 21 1)" />
    <rect x="142" y="-4" width="26" height="10" rx="2.5" fill="#FFE39B" transform="rotate(7 155 1)" />
  </svg>

  <!-- бледная полка с игрушками -->
  <svg v-else-if="thing === 'shelf'" viewBox="454 60 156 76" class="block w-full overflow-visible" aria-hidden="true">
    <rect x="454" y="112" width="156" height="11" rx="5.5" fill="#F1E2C8" />
    <rect x="478" y="123" width="9" height="13" rx="3" fill="#F1E2C8" />
    <rect x="577" y="123" width="9" height="13" rx="3" fill="#F1E2C8" />
    <rect x="466" y="86" width="26" height="26" rx="6" fill="#D5F0DF" />
    <rect x="494" y="86" width="26" height="26" rx="6" fill="#FFEBB8" />
    <path d="M476 84 L493 62 L510 84 Z" fill="#FFD9E4" stroke="#FFD9E4" stroke-width="5" stroke-linejoin="round" />
    <path d="M533 103 L533 92 Q533 86 539 86 L547 86 L553 76 Q555 73 559 73 L578 73 Q582 73 584 76 L590 86 Q600 87 600 95 L600 103 Z" fill="#D6E6FC" />
    <path d="M556 86 L561 78 L568 78 L568 86 Z M573 78 L578 78 L583 86 L573 86 Z" fill="#fff" />
    <circle cx="549" cy="104" r="8" fill="#E9D7BC" />
    <circle cx="585" cy="104" r="8" fill="#E9D7BC" />
    <circle cx="549" cy="104" r="3" fill="#fff" />
    <circle cx="585" cy="104" r="3" fill="#fff" />
  </svg>

  <!-- коробка с игрушками -->
  <svg v-else viewBox="0 0 80 92" class="block w-full overflow-visible" aria-hidden="true">
    <ellipse cx="40" cy="87" rx="37" ry="5" fill="#2B4A86" opacity=".12" />
    <circle cx="13.5" cy="23" r="5.5" fill="#D9A47A" />
    <circle cx="32.5" cy="23" r="5.5" fill="#D9A47A" />
    <circle cx="23" cy="34" r="14" fill="#D9A47A" />
    <ellipse cx="23" cy="39" rx="6.5" ry="5" fill="#F3D6BC" />
    <circle cx="18" cy="31.5" r="1.9" fill="#27345A" />
    <circle cx="28" cy="31.5" r="1.9" fill="#27345A" />
    <circle cx="23" cy="37" r="2" fill="#27345A" />
    <rect x="37" y="12" width="17" height="17" rx="4" fill="#8FE3CB" transform="rotate(12 45 20)" />
    <circle cx="56" cy="39" r="13" fill="#FF7BA5" />
    <path d="M43.6 35 Q56 43 68.4 35 L69 39.5 Q56 48 43 39.5 Z" fill="#fff" />
    <path d="M7 46 H73 L69 82 A6 6 0 0 1 63 87 H17 A6 6 0 0 1 11 82 Z" fill="#2F80ED" />
    <rect x="3" y="41" width="74" height="11" rx="5" fill="#1F66C7" />
    <path transform="translate(25.3 52.5) scale(.295)" :d="U" fill="#fff" />
  </svg>
</template>
