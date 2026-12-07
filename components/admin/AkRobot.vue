<script setup lang="ts">
import type { AkRobotMood } from '@/utils/aiKnowledgeFlow'

/*
 * Робот агента «Прокачать ИИ» (7.12.2026). Владелец: «можно даже сделать
 * анимационного робота»; на план — «да делай робота». Рисунок и анимация —
 * свои, SVG и CSS; при «уменьшить движение» стоит. Настроение задаёт
 * akRobotMood: пьёт, чистит, спит, радуется, ждёт вас, готов.
 */
defineProps<{ mood: AkRobotMood }>()
</script>

<template>
  <svg viewBox="0 0 140 150" class="ak-robot h-full w-full overflow-visible" :class="`ak-robot--${mood}`" role="img" :aria-label="`Робот агента: ${mood}`">
    <!-- Трубка от канистры — когда пьёт -->
    <path v-if="mood === 'drink'" d="M 40 70 C 20 60, 14 30, 2 4" fill="none" stroke-width="5" stroke-linecap="round" class="ak-straw stroke-emerald-400" />

    <!-- Антенна -->
    <line x1="70" y1="22" x2="70" y2="8" stroke-width="3" class="stroke-slate-400" />
    <circle cx="70" cy="6" r="5" class="ak-bulb" :class="mood === 'sleep' ? 'fill-slate-300' : mood === 'happy' ? 'fill-amber-400' : 'fill-sky-400'" />

    <!-- Голова-экран -->
    <g class="ak-head">
      <rect x="30" y="22" width="80" height="58" rx="18" class="fill-slate-200 stroke-slate-400" stroke-width="2" />
      <rect x="38" y="30" width="64" height="42" rx="12" class="fill-slate-800" />
      <!-- Глаза -->
      <template v-if="mood === 'sleep'">
        <path d="M 50 52 q 6 5 12 0" class="stroke-sky-300" stroke-width="3" fill="none" stroke-linecap="round" />
        <path d="M 78 52 q 6 5 12 0" class="stroke-sky-300" stroke-width="3" fill="none" stroke-linecap="round" />
      </template>
      <template v-else-if="mood === 'happy' || mood === 'drink'">
        <path d="M 50 52 q 6 -8 12 0" class="stroke-sky-300" stroke-width="3" fill="none" stroke-linecap="round" />
        <path d="M 78 52 q 6 -8 12 0" class="stroke-sky-300" stroke-width="3" fill="none" stroke-linecap="round" />
      </template>
      <g v-else class="ak-eyes" :class="{ 'ak-eyes--look': mood === 'wait', 'ak-eyes--dart': mood === 'clean' }">
        <rect x="51" y="43" width="10" height="13" rx="5" class="ak-eye fill-sky-300" />
        <rect x="79" y="43" width="10" height="13" rx="5" class="ak-eye fill-sky-300" />
      </g>
      <!-- Рот -->
      <path v-if="mood === 'happy'" d="M 60 62 q 10 8 20 0" class="stroke-sky-300" stroke-width="2.5" fill="none" stroke-linecap="round" />
      <rect v-else-if="mood === 'sleep'" x="65" y="63" width="10" height="2.5" rx="1" class="fill-sky-300/60" />
      <rect v-else x="62" y="62" width="16" height="3" rx="1.5" class="fill-sky-300" />
    </g>

    <!-- Тело -->
    <rect x="40" y="84" width="60" height="44" rx="14" class="fill-slate-200 stroke-slate-400" stroke-width="2" />
    <circle cx="70" cy="100" r="6" :class="mood === 'sleep' ? 'fill-slate-300' : 'fill-emerald-400'" class="ak-heart" />
    <rect x="58" y="112" width="24" height="4" rx="2" class="fill-slate-300" />

    <!-- Руки -->
    <g class="ak-arm-left">
      <path d="M 40 94 C 28 98, 24 108, 26 118" fill="none" stroke-width="6" stroke-linecap="round" class="stroke-slate-400" />
      <!-- Метла — когда чистит -->
      <g v-if="mood === 'clean'">
        <line x1="26" y1="100" x2="20" y2="138" stroke-width="3" class="stroke-amber-700" />
        <path d="M 12 138 L 28 138 L 24 148 L 16 148 Z" class="fill-amber-400" />
      </g>
    </g>
    <g class="ak-arm-right" :class="{ 'ak-wave': mood === 'wait' || mood === 'happy' }">
      <path d="M 100 94 C 112 98, 116 108, 114 118" fill="none" stroke-width="6" stroke-linecap="round" class="stroke-slate-400" />
    </g>

    <!-- Ноги -->
    <rect x="52" y="128" width="10" height="14" rx="4" class="fill-slate-400" />
    <rect x="78" y="128" width="10" height="14" rx="4" class="fill-slate-400" />

    <!-- Zzz — когда спит -->
    <g v-if="mood === 'sleep'" class="ak-zzz fill-slate-400 text-[14px] font-bold">
      <text x="108" y="26">z</text>
      <text x="118" y="14" class="text-[11px]">z</text>
    </g>
    <!-- Искры — когда радуется -->
    <g v-if="mood === 'happy'" class="ak-spark fill-amber-400">
      <path d="M 18 30 l 3 7 7 3 -7 3 -3 7 -3 -7 -7 -3 7 -3 Z" />
      <path d="M 120 46 l 2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2 Z" />
    </g>
  </svg>
</template>

<style scoped>
.ak-robot {
  --ak-speed: 1;
}
.ak-head,
.ak-arm-right,
.ak-arm-left,
.ak-eyes,
.ak-zzz,
.ak-spark {
  transform-box: fill-box;
}
/* Дышит — все настроения */
.ak-head {
  transform-origin: center bottom;
  animation: ak-bob 3s ease-in-out infinite;
}
.ak-robot--sleep .ak-head {
  animation-duration: 5s;
}
.ak-robot--happy .ak-head {
  animation: ak-hop 0.8s ease-in-out infinite;
}
/* Моргает */
.ak-eye {
  transform-box: fill-box;
  transform-origin: center;
  animation: ak-blink 4s infinite;
}
.ak-eyes--look {
  animation: ak-look 3s ease-in-out infinite;
}
.ak-eyes--dart {
  animation: ak-dart 0.9s ease-in-out infinite;
}
.ak-wave {
  transform-origin: 0% 0%;
  animation: ak-wave 0.9s ease-in-out infinite;
}
.ak-robot--clean .ak-arm-left {
  transform-origin: 100% 0%;
  animation: ak-sweep 0.9s ease-in-out infinite;
}
.ak-straw {
  stroke-dasharray: 6 6;
  animation: ak-sip 0.5s linear infinite;
}
.ak-bulb {
  animation: ak-glow 2s ease-in-out infinite;
}
.ak-zzz {
  animation: ak-float 3s ease-in-out infinite;
}
.ak-spark {
  transform-origin: center;
  animation: ak-twinkle 1s ease-in-out infinite;
}
@keyframes ak-bob {
  50% {
    transform: translateY(2px);
  }
}
@keyframes ak-hop {
  50% {
    transform: translateY(-5px);
  }
}
@keyframes ak-blink {
  0%,
  92%,
  100% {
    transform: scaleY(1);
  }
  96% {
    transform: scaleY(0.1);
  }
}
@keyframes ak-look {
  0%,
  100% {
    transform: translateX(0);
  }
  40%,
  70% {
    transform: translateX(5px);
  }
}
@keyframes ak-dart {
  0%,
  100% {
    transform: translateX(-4px);
  }
  50% {
    transform: translateX(4px);
  }
}
@keyframes ak-wave {
  0%,
  100% {
    transform: rotate(0deg);
  }
  50% {
    transform: rotate(-35deg);
  }
}
@keyframes ak-sweep {
  0%,
  100% {
    transform: rotate(10deg);
  }
  50% {
    transform: rotate(-15deg);
  }
}
@keyframes ak-sip {
  to {
    stroke-dashoffset: 12;
  }
}
@keyframes ak-glow {
  50% {
    opacity: 0.5;
  }
}
@keyframes ak-float {
  50% {
    transform: translate(3px, -4px);
    opacity: 0.6;
  }
}
@keyframes ak-twinkle {
  50% {
    transform: scale(0.6);
    opacity: 0.5;
  }
}
@media (prefers-reduced-motion: reduce) {
  .ak-robot * {
    animation: none !important;
  }
}
</style>
