<script setup lang="ts">
import AgentArena from '@/components/admin/AgentArena.vue'
import Button from '@/components/ui/button/Button.vue'

/*
 * «Центр управления ИИ-агентами» (8.12.2026) — мультфильм-арена: Оркестратор
 * пинает Копирайтера и будит Закупщика, над головами облака мыслей.
 * Пульт ручного тестирования только проигрывает сцены арены: ни модели, ни
 * Telegram, ни запросов к серверу. Настоящая команда агентов — на «Прокачать ИИ».
 */
definePageMeta({ layout: 'admin' })

type ControlId = 'kick' | 'wake' | 'day'
interface Control { id: ControlId, label: string, run: () => Promise<void> | undefined }

const arena = useTemplateRef<InstanceType<typeof AgentArena>>('arena')
const ready = computed(() => arena.value?.ready === true)
const busy = computed(() => arena.value?.busy === true)

const CONTROLS: readonly Control[] = [
  { id: 'kick', label: '💥 Пнуть Копирайтера', run: () => arena.value?.kickCopywriter() },
  { id: 'wake', label: '📡 Разбудить Закупщика', run: () => arena.value?.wakeSupplierParser() },
  { id: 'day', label: '🎬 Запустить рабочий день', run: () => arena.value?.runFullDay() },
]
const SCENE: Record<ControlId, string> = { kick: 'пинок', wake: 'подъём Закупщика', day: 'рабочий день' }
const status = computed(() => {
  const now = arena.value?.scene
  return now ? `Идёт сцена: ${SCENE[now]}` : 'Готово к сцене'
})
</script>

<template>
  <div class="mx-auto max-w-[1400px] space-y-4 p-4">
    <div class="flex flex-col gap-1 px-1 pt-1.5">
      <h1 class="text-[26px] font-bold leading-tight tracking-[-0.02em]">
        Центр управления ИИ-агентами
      </h1>
      <p class="text-sm text-muted-foreground text-pretty">
        Мультфильм о том, как Оркестратор раздаёт задачи. Кнопки только проигрывают сцены — ни запросов к модели, ни Telegram.
      </p>
    </div>

    <section class="rounded-[20px] bg-background p-4 shadow-sm" aria-labelledby="agents-console">
      <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id="agents-console" class="text-base font-semibold">
          Пульт ручного тестирования
        </h2>
        <span class="text-[13px] text-muted-foreground" data-testid="agents-status">{{ status }}</span>
      </div>
      <div class="mt-3 flex flex-wrap gap-2">
        <Button
          v-for="c in CONTROLS"
          :key="c.id"
          variant="outline"
          class="grow sm:grow-0"
          :disabled="!ready || busy"
          :data-testid="`agents-${c.id}`"
          @click="c.run()"
        >
          {{ c.label }}
        </Button>
      </div>
    </section>

    <AgentArena ref="arena" />
  </div>
</template>
