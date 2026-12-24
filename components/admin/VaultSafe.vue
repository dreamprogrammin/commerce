<script setup lang="ts">
import { useMediaQuery } from '@vueuse/core'
import { KeyRound } from 'lucide-vue-next'
import { VAULT_CODE_LENGTH, vaultCodeDigits } from '@/utils/secretVault'

/*
 * Сейф на входе в «Пароли» (23.12.2026). Владелец: «на входе раздела сделать
 * типа анимацию сейфа».
 *
 *   locked   — дверца закрыта, табло погашено;
 *   code     — табло горит, каждая цифра поворачивает штурвал на деление;
 *   checking — код ушёл на сервер;
 *   wrong    — дверца вздрагивает, табло красное;
 *   open     — засовы уходят, штурвал проворачивается, дверца открывается
 *              на петлях; через OPEN_MS — событие opened.
 *
 * slam — смонтироваться открытым и тут же захлопнуться (после «Закрыть» и по
 * истечении 15 минут). Дверца — HTML, а не SVG: поворот в 3D внутри SVG
 * Chrome сплющивает. «Уменьшить движение» — без анимации, opened сразу.
 *
 * Поле ввода — настоящее, прозрачное поверх табло: работают вставка,
 * автоподстановка кода с телефона (one-time-code) и экранная клавиатура.
 */
type SafeState = 'locked' | 'code' | 'checking' | 'wrong' | 'open'
const props = defineProps<{ state: SafeState, modelValue: string, slam?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [string], 'submit': [string], 'opened': [] }>()

const OPEN_MS = 1500
const still = useMediaQuery('(prefers-reduced-motion: reduce)')
const input = ref<HTMLInputElement | null>(null)
const focused = ref(false)
const slamming = ref(!!props.slam)

const cells = computed(() => Array.from({ length: VAULT_CODE_LENGTH }, (_, i) => props.modelValue[i] ?? ''))
const lit = computed(() => props.state !== 'locked')
const open = computed(() => props.state === 'open' || slamming.value)
// Шесть цифр — полный оборот штурвала; при открытии — ещё пол-оборота
const dial = computed(() => props.modelValue.length * (360 / VAULT_CODE_LENGTH) + (props.state === 'open' ? 180 : 0))

function onInput(e: Event) {
  const el = e.target as HTMLInputElement
  const v = vaultCodeDigits(el.value)
  el.value = v
  emit('update:modelValue', v)
  if (v.length === VAULT_CODE_LENGTH && props.state === 'code')
    emit('submit', v)
}

function focus() {
  input.value?.focus()
}
defineExpose({ focus })

let openTimer: ReturnType<typeof setTimeout> | null = null
watch(() => props.state, (s) => {
  if (openTimer)
    clearTimeout(openTimer)
  openTimer = null
  if (s === 'open')
    openTimer = setTimeout(() => emit('opened'), still.value ? 0 : OPEN_MS)
  if (s === 'code')
    nextTick(focus)
}, { immediate: true })

onMounted(() => {
  if (slamming.value) {
    // Кадр открытым, потом захлопнуть — иначе переход не сработает
    requestAnimationFrame(() => requestAnimationFrame(() => {
      slamming.value = false
    }))
  }
})
onBeforeUnmount(() => {
  if (openTimer)
    clearTimeout(openTimer)
})
</script>

<template>
  <div
    class="vs"
    :class="[`is-${state}`, { 'is-open': open, 'is-lit': lit, 'is-still': still }]"
    data-testid="vault-safe"
    :data-state="slamming ? 'slam' : state"
  >
    <div class="vs-body">
      <!-- Внутри: видно, когда дверца открыта -->
      <div class="vs-inside" aria-hidden="true">
        <div class="vs-shelf" />
        <div class="vs-shelf vs-shelf-2" />
        <KeyRound class="vs-key" />
      </div>

      <div class="vs-door">
        <span class="vs-hinge vs-hinge-top" aria-hidden="true" />
        <span class="vs-hinge vs-hinge-bottom" aria-hidden="true" />
        <span v-for="i in 4" :key="`r${i}`" class="vs-rivet" :class="`vs-rivet-${i}`" aria-hidden="true" />

        <!-- Табло -->
        <label class="vs-display" :class="{ 'is-focused': focused && state === 'code' }">
          <span class="sr-only">Код из Telegram, 6 цифр</span>
          <span v-for="(c, i) in cells" :key="i" class="vs-cell" :class="{ 'is-next': i === modelValue.length && state === 'code', 'is-filled': !!c }" data-testid="vault-code-cell">{{ c || (lit ? '' : '·') }}</span>
          <input
            ref="input"
            class="vs-input"
            :value="modelValue"
            type="text"
            inputmode="numeric"
            autocomplete="one-time-code"
            :maxlength="VAULT_CODE_LENGTH + 2"
            :disabled="state !== 'code'"
            aria-label="Код из Telegram"
            data-testid="vault-code"
            @input="onInput"
            @focus="focused = true"
            @blur="focused = false"
          >
        </label>

        <!-- Штурвал -->
        <svg class="vs-dial" viewBox="-60 -60 120 120" aria-hidden="true">
          <circle r="54" class="vs-dial-ring" />
          <g :style="{ transform: `rotate(${dial}deg)` }" class="vs-dial-turn">
            <line v-for="i in 24" :key="i" x1="0" :y1="i % 4 === 0 ? -52 : -50" x2="0" y2="-46" class="vs-tick" :transform="`rotate(${i * 15})`" />
            <g class="vs-spokes">
              <rect v-for="a in [0, 120, 240]" :key="a" x="-4" y="-44" width="8" height="40" rx="4" :transform="`rotate(${a})`" />
              <circle v-for="a in [0, 120, 240]" :key="`k${a}`" cx="0" cy="-44" r="7" :transform="`rotate(${a})`" />
            </g>
            <circle r="13" class="vs-hub" />
            <circle r="5" class="vs-hub-dot" />
          </g>
          <path d="M0 -59 L-4 -66 L4 -66 Z" class="vs-mark" />
        </svg>

        <!-- Засовы: из дверцы в раму; при открытии уходят в дверцу -->
        <span class="vs-latch" aria-hidden="true">
          <span v-for="i in 3" :key="i" class="vs-bolt" />
        </span>
      </div>
    </div>
    <div class="vs-feet" aria-hidden="true">
      <span /><span />
    </div>
  </div>
</template>

<style scoped>
.vs {
  --steel-1: #4b5566;
  --steel-2: #2a313d;
  --steel-3: #171c24;
  --door-1: #6b7688;
  --door-2: #444e5f;
  --lit: #7dd3fc;
  --bad: #f87171;
  position: relative;
  width: min(100%, 300px);
  margin-inline: auto;
  perspective: 1100px;
  user-select: none;
}
.vs-body {
  position: relative;
  aspect-ratio: 1 / 0.92;
  border-radius: 22px;
  background: linear-gradient(150deg, var(--steel-1), var(--steel-2) 55%, var(--steel-3));
  box-shadow:
    inset 0 2px 0 rgb(255 255 255 / 0.18),
    inset 0 -3px 0 rgb(0 0 0 / 0.35),
    0 18px 30px -12px rgb(15 23 42 / 0.55);
  transform-style: preserve-3d;
}
.vs-feet {
  display: flex;
  justify-content: space-between;
  padding-inline: 14%;
}
.vs-feet span {
  width: 18%;
  height: 9px;
  border-radius: 0 0 6px 6px;
  background: var(--steel-3);
}

/* Внутри */
.vs-inside {
  position: absolute;
  inset: 7%;
  border-radius: 12px;
  overflow: hidden;
  background: radial-gradient(circle at 50% 45%, #1e3a5f 0%, #0b1220 70%);
  box-shadow: inset 0 6px 14px rgb(0 0 0 / 0.7);
}
.vs-shelf {
  position: absolute;
  left: 8%;
  right: 8%;
  top: 33%;
  height: 4px;
  border-radius: 2px;
  background: rgb(148 163 184 / 0.35);
}
.vs-shelf-2 {
  top: 70%;
}
.vs-key {
  position: absolute;
  left: 50%;
  top: 46%;
  width: 22%;
  height: auto;
  color: #fcd34d;
  transform: translate(-50%, -50%) scale(0.6);
  opacity: 0;
  filter: drop-shadow(0 0 10px rgb(252 211 77 / 0.7));
  transition:
    transform 500ms cubic-bezier(0.34, 1.56, 0.64, 1) 1000ms,
    opacity 300ms ease 1000ms;
}
.is-open .vs-key {
  transform: translate(-50%, -50%) scale(1);
  opacity: 1;
}

/* Засовы: выходят из правого края дверцы в зазор рамы; окно обрезает их по краю дверцы */
.vs-latch {
  position: absolute;
  left: 100%;
  top: 12%;
  bottom: 12%;
  width: 14px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  justify-content: space-around;
  pointer-events: none;
}
.vs-bolt {
  display: block;
  width: 14px;
  height: 10px;
  border-radius: 0 3px 3px 0;
  background: linear-gradient(180deg, #e5e7eb, #9ca3af);
  box-shadow: inset 0 -1px 0 rgb(0 0 0 / 0.3);
  transition: transform 300ms ease 750ms;
}
.is-open .vs-bolt {
  transform: translateX(-100%);
  transition-delay: 0ms;
}

/* Дверца */
.vs-door {
  position: absolute;
  inset: 7%;
  border-radius: 12px;
  background: linear-gradient(155deg, var(--door-1), var(--door-2));
  box-shadow:
    inset 0 2px 0 rgb(255 255 255 / 0.25),
    inset 0 -2px 0 rgb(0 0 0 / 0.3),
    0 0 0 3px rgb(0 0 0 / 0.25);
  transform-origin: 0 50%;
  transform: rotateY(0deg);
  transition: transform 750ms cubic-bezier(0.55, 0, 0.35, 1) 0ms;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8%;
  backface-visibility: hidden;
}
.is-open .vs-door {
  transform: rotateY(-108deg);
  transition-delay: 650ms;
}
.is-wrong .vs-door {
  animation: vs-shake 420ms ease;
}
@keyframes vs-shake {
  0%,
  100% {
    translate: 0 0;
  }
  20% {
    translate: -7px 0;
  }
  40% {
    translate: 6px 0;
  }
  60% {
    translate: -4px 0;
  }
  80% {
    translate: 2px 0;
  }
}
.vs-hinge {
  position: absolute;
  left: -7px;
  width: 9px;
  height: 18%;
  border-radius: 4px;
  background: linear-gradient(90deg, #9ca3af, #4b5563);
}
.vs-hinge-top {
  top: 14%;
}
.vs-hinge-bottom {
  bottom: 14%;
}
.vs-rivet {
  position: absolute;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: radial-gradient(circle at 35% 35%, #e5e7eb, #6b7280);
}
.vs-rivet-1 {
  left: 6%;
  top: 6%;
}
.vs-rivet-2 {
  right: 6%;
  top: 6%;
}
.vs-rivet-3 {
  left: 6%;
  bottom: 6%;
}
.vs-rivet-4 {
  right: 6%;
  bottom: 6%;
}

/* Табло */
.vs-display {
  position: relative;
  display: flex;
  gap: 4px;
  padding: 6px 8px;
  border-radius: 8px;
  background: #0b1220;
  box-shadow:
    inset 0 2px 6px rgb(0 0 0 / 0.8),
    0 1px 0 rgb(255 255 255 / 0.15);
  cursor: text;
  transition: box-shadow 200ms ease;
}
.vs-display.is-focused {
  box-shadow:
    inset 0 2px 6px rgb(0 0 0 / 0.8),
    0 0 0 2px var(--lit);
}
.vs-cell {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 34px;
  border-radius: 4px;
  background: rgb(255 255 255 / 0.04);
  font:
    700 22px/1 ui-monospace,
    SFMono-Regular,
    Menlo,
    monospace;
  color: #334155;
  transition:
    color 150ms ease,
    text-shadow 150ms ease;
}
.is-lit .vs-cell {
  color: var(--lit);
  text-shadow: 0 0 8px rgb(125 211 252 / 0.8);
}
.is-wrong .vs-cell {
  color: var(--bad);
  text-shadow: 0 0 8px rgb(248 113 113 / 0.8);
}
.is-open .vs-cell,
.is-checking .vs-cell {
  color: #86efac;
  text-shadow: 0 0 8px rgb(134 239 172 / 0.8);
}
.vs-cell.is-next::after {
  content: '';
  width: 2px;
  height: 20px;
  background: var(--lit);
  animation: vs-caret 1s steps(1) infinite;
}
.vs-display:not(.is-focused) .vs-cell.is-next::after {
  opacity: 0.4;
  animation: none;
}
@keyframes vs-caret {
  50% {
    opacity: 0;
  }
}
.vs-input {
  position: absolute;
  inset: 0;
  width: 100%;
  opacity: 0;
  font-size: 16px; /* меньше — iPhone увеличит страницу */
  color: transparent;
  caret-color: transparent;
  background: transparent;
  border: 0;
  cursor: text;
}
.vs-input:disabled {
  cursor: default;
}

/* Штурвал */
.vs-dial {
  width: 46%;
  height: auto;
  overflow: visible;
}
.vs-dial-ring {
  fill: #2f3746;
  stroke: #1f2530;
  stroke-width: 3;
}
.vs-dial-turn {
  transition: transform 260ms cubic-bezier(0.34, 1.56, 0.64, 1);
}
.is-open .vs-dial-turn {
  transition: transform 450ms cubic-bezier(0.45, 0, 0.3, 1) 250ms;
}
.vs-tick {
  stroke: #94a3b8;
  stroke-width: 2;
  stroke-linecap: round;
}
.vs-spokes {
  fill: #cbd5e1;
}
.vs-hub {
  fill: #e2e8f0;
  stroke: #64748b;
  stroke-width: 2;
}
.vs-hub-dot {
  fill: #64748b;
}
.vs-mark {
  fill: var(--lit);
  opacity: 0.35;
  transition: opacity 200ms ease;
}
.is-lit .vs-mark {
  opacity: 1;
}

@media (max-width: 360px) {
  .vs-cell {
    width: 22px;
    height: 30px;
    font-size: 19px;
  }
}

/* «Уменьшить движение»: без поворотов и тряски — только смена состояний */
.is-still .vs-door,
.is-still .vs-bolt,
.is-still .vs-dial-turn,
.is-still .vs-key {
  transition: none !important;
}
.is-still.is-wrong .vs-door {
  animation: none;
}
.is-still.is-open .vs-door {
  transform: none;
  opacity: 0;
}
</style>
