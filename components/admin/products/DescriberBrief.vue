<script setup lang="ts">
import type { WriterBrief } from '@/utils/aiWriter'
import { Star } from 'lucide-vue-next'
import { briefLines } from '@/utils/aiWriter'

/*
 * Описатель в форме товара (24.12.2026). Владелец: «он учится, принимает
 * данные других агентов, а пишет только там, где я генерирую контент в форме;
 * можно даже его туда добавить прямо». До нажатия видно, что ему передали
 * остальные; собирает тот же код, что и текст (writerBrief в
 * server/utils/contentWriter.ts).
 */
const props = defineProps<{
  brief: WriterBrief | null
  failed: boolean
}>()
const lines = computed(() => props.brief && briefLines(props.brief))
</script>

<template>
  <div class="rounded-xl bg-muted/50 p-3 sm:p-4" data-testid="describer-brief">
    <p class="font-medium">
      Что мне передали
    </p>
    <p v-if="failed" class="mt-1 text-muted-foreground">
      Показать не получилось. Писать это не мешает.
    </p>
    <p v-else-if="!lines" class="mt-1 text-muted-foreground">
      Собираю, что узнали другие роботы…
    </p>
    <ul v-else class="mt-2 space-y-2.5">
      <li v-for="l in lines" :key="l.who" class="flex items-start gap-2.5" data-testid="describer-brief-line" :data-who="l.who">
        <span class="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-background">
          <Star v-if="l.who === 'you'" class="size-4 fill-amber-400 text-amber-500" />
          <AdminCouncilRobot v-else :role="l.who" head class="w-8" />
        </span>
        <span class="min-w-0 break-words">
          <span class="block font-medium">{{ l.name }}</span>
          <span class="block text-muted-foreground">{{ l.text }}</span>
        </span>
      </li>
    </ul>
  </div>
</template>
