<script setup lang="ts">
import { Bot, ChevronRight } from 'lucide-vue-next'
import { useAgentDrafts } from '@/composables/admin/useAgentDrafts'
import { plural } from '@/utils/restockOrder'

/*
 * Агент «Прокачать ИИ» на дашборде (5.12.2026): «что сделано сегодня» и
 * сколько черновиков ждут решения. Открыли дашборд — агент дописывает
 * сегодняшние черновики (до 5 в день). Миграции нет — карточки нет.
 *
 * Высота карточки от ответа не зависит (19.12.2026): она стоит над продажами,
 * а её запрос тяжёлый и приходит позже них. Раньше карточка появлялась из
 * ничего и сдвигала продажи вниз на 204 px, а журнал рос от 0 до 6 строк и
 * двигал их снова. Теперь до ответа — та же карточка со скелетом, журнал —
 * окно ровно на 6 строк, каждая запись в одну строку (полный текст — в подсказке).
 */
const { state, loading, writing } = useAgentDrafts('admin-ai-agent-today')
const usd = (n: number) => `$${n.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const time = (iso: string) => new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Almaty' }).format(new Date(iso))
</script>

<template>
  <Card v-if="state || loading" data-testid="agent-today" :data-state="state ? 'ready' : 'loading'">
    <CardHeader class="pb-2">
      <CardTitle class="flex items-center gap-2 text-base">
        <Bot class="size-4 text-primary" />
        Агент ИИ сегодня
        <span v-if="writing" class="text-xs font-normal text-muted-foreground">пишет черновик…</span>
      </CardTitle>
    </CardHeader>
    <CardContent v-if="state" class="flex flex-col gap-2 text-sm">
      <NuxtLink to="/admin/ai-drafts" class="flex items-center gap-1 font-medium text-primary hover:underline" data-testid="agent-today-pending">
        На одобрение: {{ state.pending.length }} {{ plural(state.pending.length, 'черновик', 'черновика', 'черновиков') }}
        <ChevronRight class="size-4" />
      </NuxtLink>
      <!-- 6 строк по 16 px и 5 зазоров по 4 px: окно журнала одной высоты, пуст он или полон -->
      <div class="h-[116px]">
        <ul v-if="state.log.length" class="flex flex-col gap-1" data-testid="agent-today-log">
          <li v-for="(l, i) in state.log.slice(0, 6)" :key="i" class="truncate text-xs" :class="l.status === 'failed' ? 'text-red-700' : l.status === 'skipped' ? 'text-amber-800' : 'text-muted-foreground'" :title="l.summary">
            <span class="tabular-nums">{{ time(l.at) }}</span> — {{ l.summary }}<template v-if="l.costUsd">
              · {{ usd(l.costUsd) }}
            </template>
          </li>
        </ul>
        <p v-else class="text-xs text-muted-foreground">
          Сегодня агент ещё ничего не делал
        </p>
      </div>
      <span class="text-xs text-muted-foreground" data-testid="agent-today-budget">Расход за месяц — {{ usd(state.spentUsd) }} из {{ usd(state.budgetUsd) }}</span>
    </CardContent>
    <!-- Скелет — те же три ряда той же высоты: ссылка 20 px, окно журнала, строка расхода 16 px -->
    <CardContent v-else class="flex flex-col gap-2" aria-busy="true">
      <Skeleton class="h-5 w-48" />
      <div class="flex h-[116px] flex-col gap-2 pt-1">
        <Skeleton class="h-3 w-3/4" />
        <Skeleton class="h-3 w-2/3" />
        <Skeleton class="h-3 w-1/2" />
      </div>
      <Skeleton class="h-4 w-56" />
    </CardContent>
  </Card>
</template>
