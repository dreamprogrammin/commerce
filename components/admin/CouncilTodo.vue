<script setup lang="ts">
import type { CouncilConclusion } from '@/utils/council'
import { Check, X } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { COUNCIL_SPEAKER_NAME } from '@/utils/council'

/*
 * Выводы «Совета» в «Умном закупе» → «Что сделать сейчас» (18.12.2026, шаг 2).
 * «Сделано» и «Не то» — ответ владельца; Ведущий видит их на следующих
 * советах и отклонённое не повторяет. До миграции шага 2 и без выводов — пусто.
 */

const errorText = (e: any, fallback: string) => e?.data?.message || e?.statusMessage || fallback
const { data, refresh } = useAsyncData(
  'admin-council-todo',
  () => adminFetch<{ installed: boolean, items: CouncilConclusion[] }>('/api/admin/council/conclusions'),
  { server: false },
)
const items = computed(() => data.value?.items ?? [])
const busy = ref<number | null>(null)

async function decide(c: CouncilConclusion, status: 'done' | 'rejected') {
  if (busy.value)
    return
  busy.value = c.id
  try {
    await adminFetch(`/api/admin/council/conclusions/${c.id}`, { method: 'POST', body: { status } })
    toast.success(status === 'done' ? 'Отмечено: сделано' : 'Отмечено: не то — совет это учтёт')
    await refresh()
  }
  catch (e) {
    toast.error(errorText(e, 'Не удалось отметить'))
  }
  finally {
    busy.value = null
  }
}
</script>

<template>
  <div v-if="items.length" class="flex flex-col gap-2 border-t pt-3.5" data-testid="council-todo">
    <div class="flex items-center justify-between gap-2">
      <span class="text-sm font-semibold">От совета</span>
      <NuxtLink :to="{ path: '/admin/council', query: { id: items[0]!.meetingId } }" class="text-[13px] font-medium text-primary hover:underline" data-testid="council-todo-link">
        Протокол →
      </NuxtLink>
    </div>
    <ul class="flex flex-col gap-2">
      <li v-for="c in items" :key="c.id" class="flex flex-col gap-1.5 rounded-2xl bg-neutral-100 p-3" data-testid="council-todo-item" :data-kind="c.kind">
        <span class="text-sm text-pretty">
          <b v-if="c.kind === 'owner'" class="font-semibold">Решите вы: </b>{{ c.text }}
        </span>
        <p v-if="c.why" class="text-xs text-muted-foreground">
          {{ c.why }}
        </p>
        <p v-if="c.refs.length" class="text-xs text-muted-foreground/80" data-testid="council-todo-refs">
          {{ c.refs.map(r => `${COUNCIL_SPEAKER_NAME[r.speaker]}: ${r.label}`).join(' · ') }}
        </p>
        <div class="flex flex-wrap gap-2">
          <Button size="sm" :disabled="busy === c.id" data-testid="council-todo-done" @click="decide(c, 'done')">
            <Check class="h-3.5 w-3.5" />
            Сделано
          </Button>
          <Button size="sm" variant="outline" :disabled="busy === c.id" data-testid="council-todo-reject" @click="decide(c, 'rejected')">
            <X class="h-3.5 w-3.5" />
            Не то
          </Button>
        </div>
      </li>
    </ul>
  </div>
</template>
