<script setup lang="ts">
import { Bot, ChevronRight } from 'lucide-vue-next'
import { useAgentDrafts } from '@/composables/admin/useAgentDrafts'
import { plural } from '@/utils/restockOrder'

/*
 * Агент «Прокачать ИИ» на дашборде (5.12.2026): «что сделано сегодня» и
 * сколько черновиков ждут решения. Открыли дашборд — агент дописывает
 * сегодняшние черновики (до 5 в день). Миграции нет — карточки нет.
 */
const { state, writing } = useAgentDrafts('admin-ai-agent-today')
const usd = (n: number) => `$${n.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const time = (iso: string) => new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Almaty' }).format(new Date(iso))
</script>

<template>
  <Card v-if="state" data-testid="agent-today">
    <CardHeader class="pb-2">
      <CardTitle class="flex items-center gap-2 text-base">
        <Bot class="size-4 text-primary" />
        Агент ИИ сегодня
        <span v-if="writing" class="text-xs font-normal text-muted-foreground">пишет черновик…</span>
      </CardTitle>
    </CardHeader>
    <CardContent class="flex flex-col gap-2 text-sm">
      <NuxtLink to="/admin/ai-drafts" class="flex items-center gap-1 font-medium text-primary hover:underline" data-testid="agent-today-pending">
        На одобрение: {{ state.pending.length }} {{ plural(state.pending.length, 'черновик', 'черновика', 'черновиков') }}
        <ChevronRight class="size-4" />
      </NuxtLink>
      <ul v-if="state.log.length" class="flex flex-col gap-1" data-testid="agent-today-log">
        <li v-for="(l, i) in state.log.slice(0, 6)" :key="i" class="text-xs" :class="l.status === 'failed' ? 'text-red-700' : l.status === 'skipped' ? 'text-amber-800' : 'text-muted-foreground'">
          <span class="tabular-nums">{{ time(l.at) }}</span> — {{ l.summary }}<template v-if="l.costUsd">
            · {{ usd(l.costUsd) }}
          </template>
        </li>
      </ul>
      <p v-else class="text-xs text-muted-foreground">
        Сегодня агент ещё ничего не делал
      </p>
      <span class="text-xs text-muted-foreground" data-testid="agent-today-budget">Расход за месяц — {{ usd(state.spentUsd) }} из {{ usd(state.budgetUsd) }}</span>
    </CardContent>
  </Card>
</template>
