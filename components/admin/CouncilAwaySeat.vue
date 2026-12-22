<script setup lang="ts">
/*
 * Пустое место агента, ушедшего на совет (21.12.2026, «Совет», шаг 4):
 * стул и табличка «На совете». Табличка — ссылка на совет. Занимает место
 * робота, стул стоит на полу (низ поля) — с 22.12 место выше: новый робот 160 × 230.
 */
defineProps<{ robot: string }>()
</script>

<template>
  <NuxtLink
    to="/admin/council"
    class="council-away relative block h-full w-full"
    title="Ушёл на совет — смотреть"
    data-testid="ak-team-away"
    :data-robot="robot"
  >
    <svg viewBox="0 0 140 150" preserveAspectRatio="xMidYMax meet" class="h-full w-full" aria-hidden="true">
      <!-- Стул: спинка, сиденье, ножки -->
      <rect x="44" y="52" width="52" height="50" rx="10" class="fill-slate-200 stroke-slate-300" stroke-width="2" />
      <rect x="36" y="100" width="68" height="12" rx="5" class="fill-slate-300 stroke-slate-400" stroke-width="2" />
      <path d="M 44 112 V 144 M 96 112 V 144 M 52 112 V 136 M 88 112 V 136" stroke-width="5" stroke-linecap="round" class="stroke-slate-400" />
      <!-- Верёвочка таблички -->
      <path d="M 56 54 L 70 40 L 84 54" fill="none" stroke-width="1.5" class="stroke-amber-700" />
      <circle cx="70" cy="40" r="2.5" class="fill-amber-700" />
    </svg>
    <span class="council-sign absolute left-1/2 top-[38%] whitespace-nowrap rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold leading-tight text-amber-900 shadow-sm">
      На совете
    </span>
  </NuxtLink>
</template>

<style scoped>
.council-sign {
  translate: -50% 0;
  rotate: -4deg;
  transform-origin: 50% -12px;
  animation: council-sway 3.2s ease-in-out infinite;
}
.council-away:hover .council-sign {
  background: rgb(254 243 199);
}
@keyframes council-sway {
  50% {
    rotate: 4deg;
  }
}
@media (prefers-reduced-motion: reduce) {
  .council-sign {
    animation: none;
  }
}
</style>
