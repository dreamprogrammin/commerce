<script setup lang="ts">
import type { TeamMood, TeamRobotId } from '@/utils/aiAgentTeam'
import type { BuyAgentId } from '@/utils/buyTeam'

/*
 * Робот агента «Прокачать ИИ» (7.12.2026). Владелец: «можно даже сделать
 * анимационного робота»; потом — «другим агентам тоже должен быть аватар
 * робота». Рисунок и анимация — свои, SVG и CSS; при «уменьшить движение»
 * стоит.
 *
 * role — кто это: цвет и инструмент (Главный — планшет с планом, Чистильщик —
 * метла, Счётчик спроса — счёты, Проверяющий — лупа, Писатель — клавиатура);
 * mood — что делает сейчас (настроение считает utils/aiAgentTeam.ts); failed —
 * сбой сегодня, красная мигающая лампа; look — куда повернуться (Главный
 * смотрит на того, кого будит), x и y от −1 до 1.
 *
 * walk (8.12.2026) — идёт или бежит: ноги шагают, руки машут, голова
 * подпрыгивает в такт. Роботы ходят по всей админке (components/admin/AdminRobots.vue).
 *
 * 11.12.2026 — команда «Умного закупа»: Читатель с газетой (читает посты
 * поставщиков), Оценщик с весами (взвешивает спрос), Описатель с пером и
 * листом (пишет тексты новинкам).
 *
 * 21.12.2026 — стол «Совета»: Ведущий с молоточком и Продавец с кассой;
 * настроения talk (рот шевелится), listen (голова и глаза к говорящему по look),
 * sad (совет перенесён).
 */
const props = withDefaults(defineProps<{
  mood: TeamMood
  role?: AkRobotRole
  failed?: boolean
  look?: { x: number, y: number } | null
  walk?: 'walk' | 'run' | null
}>(), { role: 'main', failed: false, look: null, walk: null })

type AkRobotRole = TeamRobotId | BuyAgentId | 'host' | 'seller'
const TONE: Record<AkRobotRole, { bulb: string, band: string }> = {
  main: { bulb: 'fill-sky-400', band: 'fill-sky-300' },
  cleaner: { bulb: 'fill-amber-400', band: 'fill-amber-300' },
  counter: { bulb: 'fill-emerald-400', band: 'fill-emerald-300' },
  checker: { bulb: 'fill-rose-400', band: 'fill-rose-300' },
  writer: { bulb: 'fill-violet-400', band: 'fill-violet-300' },
  reader: { bulb: 'fill-teal-400', band: 'fill-teal-300' },
  assessor: { bulb: 'fill-orange-400', band: 'fill-orange-300' },
  describer: { bulb: 'fill-fuchsia-400', band: 'fill-fuchsia-300' },
  host: { bulb: 'fill-yellow-400', band: 'fill-yellow-300' },
  seller: { bulb: 'fill-indigo-400', band: 'fill-indigo-300' },
}
const EYES: Partial<Record<TeamMood, string>> = {
  wait: 'ak-eyes--look',
  clean: 'ak-eyes--dart',
  count: 'ak-eyes--dart',
  type: 'ak-eyes--down',
  check: 'ak-eyes--side',
  wake: 'ak-eyes--aim',
  read: 'ak-eyes--dart',
  weigh: 'ak-eyes--side',
  write: 'ak-eyes--down',
  listen: 'ak-eyes--aim',
  sad: 'ak-eyes--down',
}
const tone = computed(() => TONE[props.role])
const asleep = computed(() => props.mood === 'sleep')
/** Инструмент в обеих руках перед собой — руки согнуты к нему */
const front = computed(() => ['writer', 'counter', 'reader', 'describer', 'seller'].includes(props.role))
const aim = computed(() => ({
  ...(props.look ? { '--ak-lx': props.look.x.toFixed(2), '--ak-ly': props.look.y.toFixed(2) } : {}),
  ...(props.walk ? { '--ak-step': props.walk === 'run' ? '0.26s' : '0.42s' } : {}),
}))
/** Клавиши Писателя: два ряда, вспыхивают вразнобой */
const KEYS = [0, 1, 2, 3, 4, 5].flatMap(i => [{ x: 46 + i * 8.5, y: 117, d: i * 0.13 }, { x: 50 + i * 8.5, y: 122, d: 0.4 + i * 0.11 }]).filter(k => k.x + 6 <= 95)
</script>

<template>
  <svg
    viewBox="0 0 140 150"
    class="ak-robot h-full w-full overflow-visible"
    :class="[`ak-robot--${mood}`, `ak-role--${role}`, { 'ak-robot--walking': walk }]"
    :style="aim"
    aria-hidden="true"
  >
    <!-- Трубка от канистры — когда пьёт -->
    <path v-if="mood === 'drink'" d="M 40 70 C 20 60, 14 30, 2 4" fill="none" stroke-width="5" stroke-linecap="round" class="ak-straw stroke-emerald-400" />

    <!-- Антенна: цвет роли; спит — гаснет; сбой сегодня — красная, мигает -->
    <line x1="70" y1="22" x2="70" y2="8" stroke-width="3" class="stroke-slate-400" />
    <circle cx="70" cy="6" r="5" :class="failed ? 'ak-alarm fill-red-500' : asleep ? 'fill-slate-300' : ['ak-bulb', tone.bulb]" data-testid="ak-bulb" />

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
      <g v-else class="ak-eyes" :class="EYES[mood]">
        <rect x="51" y="43" width="10" height="13" rx="5" class="ak-eye fill-sky-300" />
        <rect x="79" y="43" width="10" height="13" rx="5" class="ak-eye fill-sky-300" />
      </g>
      <!-- Рот -->
      <path v-if="mood === 'happy'" d="M 60 62 q 10 8 20 0" class="stroke-sky-300" stroke-width="2.5" fill="none" stroke-linecap="round" />
      <path v-else-if="mood === 'sad'" d="M 61 66 q 9 -6 18 0" class="stroke-sky-300" stroke-width="2.5" fill="none" stroke-linecap="round" />
      <rect v-else-if="mood === 'talk'" x="63" y="60" width="14" height="7" rx="3.5" class="ak-mouth fill-sky-300" />
      <rect v-else-if="mood === 'sleep'" x="65" y="63" width="10" height="2.5" rx="1" class="fill-sky-300/60" />
      <rect v-else-if="['type', 'count', 'check', 'read', 'weigh', 'write'].includes(mood)" x="66" y="62" width="8" height="3" rx="1.5" class="fill-sky-300" />
      <rect v-else x="62" y="62" width="16" height="3" rx="1.5" class="fill-sky-300" />
    </g>

    <!-- Тело: полоса и огонёк — цвет роли -->
    <rect x="40" y="84" width="60" height="44" rx="14" class="fill-slate-200 stroke-slate-400" stroke-width="2" />
    <rect x="45" y="89" width="50" height="4" rx="2" :class="asleep ? 'fill-slate-300' : tone.band" />
    <circle cx="70" cy="102" r="5" :class="asleep ? 'fill-slate-300' : tone.bulb" />

    <!-- Ноги -->
    <rect x="52" y="128" width="10" height="14" rx="4" class="ak-leg ak-leg--l fill-slate-400" />
    <rect x="78" y="128" width="10" height="14" rx="4" class="ak-leg ak-leg--r fill-slate-400" />

    <!-- Руки: с инструментом перед собой — согнуты к нему -->
    <template v-if="front">
      <path d="M 40 94 C 30 100, 32 112, 46 117" fill="none" stroke-width="6" stroke-linecap="round" class="ak-hand-left stroke-slate-400" />
      <path d="M 100 94 C 110 100, 108 112, 94 117" fill="none" stroke-width="6" stroke-linecap="round" class="ak-hand-right stroke-slate-400" />
    </template>
    <template v-else>
      <g class="ak-arm-left">
        <path d="M 40 94 C 28 98, 24 108, 26 118" fill="none" stroke-width="6" stroke-linecap="round" class="stroke-slate-400" />
        <!-- Метла Чистильщика -->
        <g v-if="role === 'cleaner'">
          <line x1="26" y1="100" x2="20" y2="138" stroke-width="3" class="stroke-amber-700" />
          <path d="M 12 138 L 28 138 L 24 148 L 16 148 Z" class="fill-amber-400" />
        </g>
        <!-- Планшет Главного: план на сегодня -->
        <g v-else-if="role === 'main'" class="ak-plan">
          <rect x="9" y="108" width="24" height="30" rx="3" class="fill-white stroke-slate-400" stroke-width="2" />
          <rect x="16" y="105" width="10" height="5" rx="1.5" class="fill-slate-400" />
          <path d="M 13 117 l 2 2 4 -4 M 13 124 l 2 2 4 -4 M 13 131 l 2 2 4 -4" fill="none" stroke-width="1.8" stroke-linecap="round" class="stroke-emerald-500" />
          <path d="M 22 117 h 7 M 22 124 h 7 M 22 131 h 5" stroke-width="1.8" stroke-linecap="round" class="stroke-slate-300" />
        </g>
      </g>
      <g class="ak-arm-right">
        <path d="M 100 94 C 112 98, 116 108, 114 118" fill="none" stroke-width="6" stroke-linecap="round" class="stroke-slate-400" />
        <!-- Весы Оценщика: коромысло качается, пока взвешивает спрос -->
        <g v-if="role === 'assessor'">
          <line x1="114" y1="118" x2="114" y2="94" stroke-width="3" stroke-linecap="round" class="stroke-orange-700" />
          <g class="ak-beam">
            <line x1="101" y1="94" x2="127" y2="94" stroke-width="3" stroke-linecap="round" class="stroke-orange-700" />
            <path d="M 101 94 l -4 9 h 8 Z M 127 94 l -4 9 h 8 Z" fill="none" stroke-width="1.2" class="stroke-orange-700" />
            <path d="M 95 103 q 6 5 12 0 Z M 121 103 q 6 5 12 0 Z" class="fill-orange-300 stroke-orange-700" stroke-width="1.2" />
          </g>
        </g>
        <!-- Молоточек Ведущего -->
        <g v-else-if="role === 'host'" class="ak-gavel">
          <line x1="114" y1="118" x2="120" y2="100" stroke-width="3.5" stroke-linecap="round" class="stroke-yellow-800" />
          <rect x="111" y="91" width="20" height="10" rx="3" transform="rotate(18 121 96)" class="fill-yellow-600 stroke-yellow-800" stroke-width="1.5" />
        </g>
        <!-- Лупа Проверяющего -->
        <g v-else-if="role === 'checker'" class="ak-lens">
          <line x1="114" y1="118" x2="121" y2="108" stroke-width="4" stroke-linecap="round" class="stroke-slate-500" />
          <circle cx="126" cy="100" r="9" class="fill-sky-100 stroke-slate-500" stroke-width="3" />
          <path d="M 121 97 q 2 -4 6 -4" fill="none" stroke-width="1.5" stroke-linecap="round" class="stroke-white" />
        </g>
      </g>
    </template>

    <!-- Счёты Счётчика спроса -->
    <g v-if="role === 'counter'">
      <rect x="44" y="110" width="52" height="22" rx="3" class="fill-amber-50 stroke-amber-700" stroke-width="2" />
      <line x1="46" y1="117" x2="94" y2="117" stroke-width="1.5" class="stroke-amber-700" />
      <line x1="46" y1="125" x2="94" y2="125" stroke-width="1.5" class="stroke-amber-700" />
      <g class="ak-beads ak-beads-1 fill-emerald-500">
        <circle cx="52" cy="117" r="3" /><circle cx="59" cy="117" r="3" /><circle cx="66" cy="117" r="3" />
      </g>
      <g class="ak-beads ak-beads-2 fill-emerald-600">
        <circle cx="74" cy="125" r="3" /><circle cx="81" cy="125" r="3" />
      </g>
    </g>
    <!-- Газета Читателя: заголовок и колонки, пока читает — подрагивает в руках -->
    <g v-if="role === 'reader'" class="ak-paper">
      <rect x="42" y="104" width="56" height="30" rx="2" class="fill-white stroke-slate-400" stroke-width="2" />
      <line x1="70" y1="106" x2="70" y2="132" stroke-width="1" class="stroke-slate-300" />
      <rect x="46" y="108" width="20" height="4" rx="1" class="fill-teal-500" />
      <rect x="74" y="108" width="20" height="4" rx="1" class="fill-slate-400" />
      <path d="M 46 116 h 20 M 46 121 h 17 M 46 126 h 20 M 74 116 h 20 M 74 121 h 20 M 74 126 h 14" stroke-width="1.5" stroke-linecap="round" class="stroke-slate-300" />
    </g>
    <!-- Касса Продавца: окошко с суммой и клавиши -->
    <g v-if="role === 'seller'">
      <rect x="44" y="108" width="52" height="24" rx="3" class="fill-indigo-100 stroke-indigo-700" stroke-width="2" />
      <rect x="50" y="101" width="26" height="9" rx="2" class="fill-slate-800" />
      <path d="M 54 105.5 h 6 M 63 105.5 h 9" stroke-width="2" stroke-linecap="round" class="stroke-emerald-300" />
      <path d="M 50 116 h 6 M 60 116 h 6 M 70 116 h 6 M 50 123 h 6 M 60 123 h 6 M 70 123 h 6" stroke-width="3" stroke-linecap="round" class="stroke-indigo-400" />
      <rect x="81" y="113" width="10" height="14" rx="2" class="fill-emerald-400" />
    </g>
    <!-- Лист и перо Описателя: строки появляются, перо выводит -->
    <g v-if="role === 'describer'">
      <rect x="44" y="108" width="44" height="24" rx="2" class="fill-white stroke-slate-400" stroke-width="2" />
      <path d="M 49 115 h 30 M 49 120 h 34 M 49 125 h 22" stroke-width="1.6" stroke-linecap="round" class="ak-line stroke-fuchsia-300" />
      <g class="ak-quill">
        <path d="M 92 118 L 108 96 q 6 -4 4 4 L 94 120 Z" class="fill-fuchsia-300 stroke-fuchsia-700" stroke-width="1.2" />
        <line x1="92" y1="118" x2="88" y2="124" stroke-width="2" stroke-linecap="round" class="stroke-slate-600" />
      </g>
    </g>
    <!-- Клавиатура Писателя -->
    <g v-if="role === 'writer'">
      <rect x="42" y="113" width="56" height="15" rx="3" class="fill-slate-700" />
      <rect v-for="(k, i) in KEYS" :key="i" :x="k.x" :y="k.y" width="6" height="3" rx="1" class="ak-key fill-slate-400" :style="{ animationDelay: `${k.d}s` }" />
    </g>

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
.ak-head,
.ak-arm-right,
.ak-arm-left,
.ak-eyes,
.ak-zzz,
.ak-spark,
.ak-lens,
.ak-beads,
.ak-hand-left,
.ak-hand-right,
.ak-paper,
.ak-beam,
.ak-quill,
.ak-gavel,
.ak-mouth,
.ak-leg {
  transform-box: fill-box;
}
/* Идёт: ноги по очереди, руки навстречу, голова в такт шагам (8.12.2026) */
.ak-leg {
  transform-origin: center top;
}
.ak-robot--walking .ak-leg--l {
  animation: ak-stride var(--ak-step, 0.42s) ease-in-out infinite;
}
.ak-robot--walking .ak-leg--r {
  animation: ak-stride var(--ak-step, 0.42s) ease-in-out infinite calc(var(--ak-step, 0.42s) / -2);
}
.ak-robot--walking .ak-head {
  animation: ak-hop calc(var(--ak-step, 0.42s) / 2) ease-in-out infinite;
}
.ak-robot--walking .ak-arm-left,
.ak-robot--walking .ak-arm-right {
  transform-origin: 50% 0%;
  animation: ak-swing var(--ak-step, 0.42s) ease-in-out infinite;
}
.ak-robot--walking .ak-arm-right {
  animation-delay: calc(var(--ak-step, 0.42s) / -2);
}
/* Дышит — все настроения */
.ak-head {
  transform-origin: center bottom;
  animation: ak-bob 3s ease-in-out infinite;
  transition: rotate 0.4s ease;
}
.ak-robot--sleep .ak-head {
  animation-duration: 5s;
}
.ak-robot--happy .ak-head {
  animation: ak-hop 0.8s ease-in-out infinite;
}
/* Главный будит — голова и глаза к тому, кого будит */
.ak-robot--wake .ak-head {
  rotate: calc(var(--ak-lx, 0) * 6deg);
}
/* Моргает */
.ak-eye {
  transform-box: fill-box;
  transform-origin: center;
  animation: ak-blink 4s infinite;
}
.ak-eyes {
  transition: transform 0.4s ease;
}
.ak-eyes--look {
  animation: ak-look 3s ease-in-out infinite;
}
.ak-eyes--dart {
  animation: ak-dart 0.9s ease-in-out infinite;
}
.ak-eyes--down {
  transform: translateY(4px);
}
.ak-eyes--side {
  transform: translate(5px, 2px);
}
.ak-eyes--aim {
  transform: translate(calc(var(--ak-lx, 0) * 6px), calc(var(--ak-ly, 0) * 4px));
}
.ak-robot--wait .ak-arm-right,
.ak-robot--happy .ak-arm-right {
  transform-origin: 0% 0%;
  animation: ak-wave 0.9s ease-in-out infinite;
}
.ak-robot--wake .ak-arm-right {
  transform-origin: 0% 0%;
  animation: ak-point 1.4s ease-in-out infinite;
}
.ak-robot--clean .ak-arm-left {
  transform-origin: 100% 0%;
  animation: ak-sweep 0.9s ease-in-out infinite;
}
/* Писатель печатает: руки по очереди, клавиши вспыхивают */
.ak-robot--type .ak-hand-left {
  animation: ak-tap 0.36s ease-in-out infinite;
}
.ak-robot--type .ak-hand-right {
  animation: ak-tap 0.36s ease-in-out infinite 0.18s;
}
.ak-robot--type .ak-key {
  animation: ak-key 0.9s steps(1) infinite;
}
/* Счётчик спроса: костяшки бегают */
.ak-robot--count .ak-beads-1 {
  animation: ak-slide 0.8s ease-in-out infinite alternate;
}
.ak-robot--count .ak-beads-2 {
  animation: ak-slide-back 0.8s ease-in-out infinite alternate 0.4s;
}
/* Читатель: газета подрагивает, глаза бегут по строкам */
.ak-robot--read .ak-paper {
  transform-origin: center bottom;
  animation: ak-tap 1.2s ease-in-out infinite;
}
/* Оценщик: коромысло весов качается */
.ak-beam {
  transform-origin: 50% 0%;
}
.ak-robot--weigh .ak-beam {
  animation: ak-tilt 1.4s ease-in-out infinite alternate;
}
@keyframes ak-tilt {
  from {
    rotate: -9deg;
  }
  to {
    rotate: 9deg;
  }
}
/* Описатель: перо выводит, строки проступают */
.ak-quill {
  transform-origin: 0% 100%;
}
.ak-robot--write .ak-quill {
  animation: ak-tilt 0.5s ease-in-out infinite alternate;
}
.ak-robot--write .ak-line {
  animation: ak-ink 0.9s ease-in-out infinite alternate;
}
@keyframes ak-ink {
  from {
    opacity: 0.35;
  }
  to {
    opacity: 1;
  }
}
/* За столом «Совета»: говорит — рот шевелится, Ведущий постукивает молоточком;
   слушает — голова к говорящему; перенесено — голова опущена */
.ak-mouth {
  transform-origin: center;
  animation: ak-say 0.32s ease-in-out infinite alternate;
}
@keyframes ak-say {
  to {
    transform: scaleY(0.3);
  }
}
.ak-robot--talk.ak-role--host .ak-arm-right {
  transform-origin: 0% 0%;
  animation: ak-knock 1.2s ease-in-out infinite;
}
@keyframes ak-knock {
  0%,
  70%,
  100% {
    transform: rotate(0deg);
  }
  80% {
    transform: rotate(-28deg);
  }
}
.ak-robot--listen .ak-head {
  rotate: calc(var(--ak-lx, 0) * 7deg);
}
.ak-robot--sad .ak-head {
  translate: 0 3px;
  rotate: -4deg;
}
/* Проверяющий: лупа водит по странице */
.ak-robot--check .ak-lens {
  transform-origin: 0% 100%;
  animation: ak-scan 1.6s ease-in-out infinite;
}
.ak-straw {
  stroke-dasharray: 6 6;
  animation: ak-sip 0.5s linear infinite;
}
.ak-bulb {
  animation: ak-glow 2s ease-in-out infinite;
}
.ak-alarm {
  animation: ak-alarm 0.8s steps(1) infinite;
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
@keyframes ak-stride {
  0%,
  100% {
    transform: translateY(0) scaleY(1);
  }
  25% {
    transform: translateY(-5px) scaleY(0.8);
  }
  50% {
    transform: translateY(0) scaleY(1);
  }
}
@keyframes ak-swing {
  0%,
  100% {
    transform: rotate(12deg);
  }
  50% {
    transform: rotate(-12deg);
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
@keyframes ak-point {
  0%,
  100% {
    transform: rotate(-55deg);
  }
  50% {
    transform: rotate(-70deg);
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
@keyframes ak-tap {
  50% {
    transform: translateY(2px);
  }
}
@keyframes ak-key {
  0%,
  100% {
    fill: #94a3b8;
  }
  50% {
    fill: #c4b5fd;
  }
}
@keyframes ak-slide {
  to {
    transform: translateX(14px);
  }
}
@keyframes ak-slide-back {
  to {
    transform: translateX(-12px);
  }
}
@keyframes ak-scan {
  0%,
  100% {
    transform: translate(0, 0) rotate(0deg);
  }
  33% {
    transform: translate(-6px, -4px) rotate(-8deg);
  }
  66% {
    transform: translate(-2px, 4px) rotate(6deg);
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
@keyframes ak-alarm {
  50% {
    opacity: 0.25;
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
    transition: none !important;
  }
}
</style>
