<script setup lang="ts">
import type { TeamMood, TeamRobotId } from '@/utils/aiAgentTeam'
import type { BuyAgentId } from '@/utils/buyTeam'
import { useElementSize } from '@vueuse/core'

/*
 * Робот агента по всей админке («Прокачать ИИ», «Умный закуп», гуляющие).
 *
 * С 22.12.2026 рисует новый робот из Claude Design — CouncilRobot.vue (тот же,
 * что за столом «Совета»). Владелец: «роботом я уже дизайн сменил, они придут
 * другими». Параметры остались прежними, чтобы сцены не переписывать:
 *
 *   role   — кто это; имена те же, что у CouncilRobot;
 *   mood   — что делает: переводится в лицо, позу и движение (MOOD ниже);
 *   failed — сбой сегодня: красная лампочка на ухе;
 *   look   — куда повернуться, x и y от −1 до 1;
 *   walk   — идёт или бежит: подпрыгивает на ходу.
 *
 * Поле рисунка другое: было 140 × 150, стало 160 × 230 — места под роботов в
 * сценах пересчитаны. Уже 90 px — упрощённый рисунок (detail="mini").
 * Внутри ClientOnly: в dev робот ругается на гидратацию.
 *
 * Прежний рисунок (свой SVG с инструментами в руках, трубка от канистры у
 * «пьёт») — в git до этой правки.
 */
type AkRobotRole = TeamRobotId | BuyAgentId | 'host' | 'seller'
const props = withDefaults(defineProps<{
  mood: TeamMood
  role?: AkRobotRole
  failed?: boolean
  look?: { x: number, y: number } | null
  walk?: 'walk' | 'run' | null
}>(), { role: 'main', failed: false, look: null, walk: null })

type Face = 'calm' | 'talk' | 'happy' | 'think' | 'work' | 'sleep'
type Pose = 'rest' | 'vote' | 'open' | 'point' | 'wave'
/** Настроение сцены → лицо, поза, движение нового робота */
const MOOD: Record<TeamMood, { mood: Face, pose?: Pose, move?: 'rock' | 'hop' }> = {
  sleep: { mood: 'sleep' },
  happy: { mood: 'happy' },
  sad: { mood: 'think' },
  talk: { mood: 'talk', pose: 'open', move: 'rock' },
  listen: { mood: 'calm' },
  ready: { mood: 'calm' },
  wait: { mood: 'calm', pose: 'wave' },
  wake: { mood: 'talk', pose: 'point' },
  drink: { mood: 'work' },
  clean: { mood: 'work' },
  count: { mood: 'work' },
  check: { mood: 'work' },
  type: { mood: 'work' },
  read: { mood: 'work' },
  weigh: { mood: 'work' },
  write: { mood: 'work' },
}

const box = ref<HTMLElement | null>(null)
const { width } = useElementSize(box)
const face = computed(() => MOOD[props.mood] ?? { mood: 'calm' as const })
const move = computed(() => props.walk ? 'hop' as const : face.value.move ?? null)
</script>

<template>
  <div ref="box" class="ak-robot-box h-full w-full" :data-mood="mood">
    <ClientOnly>
      <AdminCouncilRobot
        class="ak-robot"
        :class="[`ak-robot--${mood}`, `ak-role--${role}`, { 'ak-robot--walking': walk }]"
        :role="role"
        :mood="face.mood"
        :pose="face.pose ?? 'rest'"
        :move="move"
        :look="mood === 'sleep' ? null : look"
        :failed="failed"
        :detail="width && width < 90 ? 'mini' : 'full'"
        :blink="face.mood !== 'talk' && face.mood !== 'sleep'"
      />
    </ClientOnly>
  </div>
</template>
