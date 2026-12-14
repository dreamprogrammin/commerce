<script setup lang="ts">
import type { BuyerWord, BuyerWordSource } from '@/utils/buyerWords'
import { adminFetch } from '@/utils/adminFetch'
import { plural } from '@/utils/restockOrder'

/*
 * «Как ищут покупатели» (14.12.2026). Владелец: «база знаний нужна, чтобы
 * агенты пополняли свои знания и всё туда накапливалось и хранилось». Здесь
 * видно, что накоплено по каждому виду товара: Описатель берёт это в текст,
 * даже когда на DataForSEO нет денег.
 */
type Panel = { state: 'ok', kinds: { kind: string, words: BuyerWord[] }[] } | { state: 'not-installed' }

const { data, error } = useAsyncData('admin-ai-buyer-words', () => adminFetch<Panel>('/api/admin/ai-knowledge/buyer-words'), { server: false })
const kinds = computed(() => data.value?.state === 'ok' ? data.value.kinds : [])
const open = ref<string | null>(null)
const LIMIT = 20
const showAll = ref(false)

const SOURCE: Record<BuyerWordSource, string> = {
  volume: 'ищут в Google',
  search_console: 'Google показывал наш сайт',
  serp_title: 'так называют магазины',
  serp_related: 'подсказка Google',
  serp_question: 'вопрос в Google',
  synonym: 'другое название, ждёт чисел',
}
const ORDER: BuyerWordSource[] = ['volume', 'search_console', 'serp_title', 'serp_related', 'serp_question', 'synonym']
const num = (n: number) => n.toLocaleString('ru-RU')
const day = (iso: string) => new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: 'Asia/Almaty' }).format(new Date(iso))
const wordsWord = (n: number) => `${num(n)} ${plural(n, 'слово', 'слова', 'слов')}`

function grouped(words: BuyerWord[]) {
  return ORDER.map(source => ({
    source,
    words: words.filter(w => w.source === source).sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0)),
  })).filter(g => g.words.length)
}
function meta(w: BuyerWord): string {
  const parts: string[] = []
  if (w.volume != null)
    parts.push(w.source === 'search_console' ? `${num(w.volume)} показ.` : `${num(w.volume)} в мес.`)
  if (w.domain)
    parts.push(w.domain)
  parts.push(day(w.lastSeen))
  return parts.join(' · ')
}
</script>

<template>
  <section id="ak-buyer-words" class="scroll-mt-20 flex min-w-0 flex-col gap-3 rounded-[20px] bg-background p-5 shadow-sm" data-testid="ak-buyer-words">
    <div class="flex flex-col gap-0.5">
      <h2 class="text-base font-semibold">
        Как ищут покупатели
      </h2>
      <p class="text-xs text-muted-foreground text-pretty">
        Что агенты узнали о каждом виде товара: запросы с числом поисков, выдача Google, другие названия. Копится и не стирается — Описатель пишет по этому, даже когда на DataForSEO нет денег.
      </p>
    </div>
    <p v-if="error" class="text-sm text-destructive" data-testid="ak-buyer-words-error">
      Не загрузилось — обновите страницу.
    </p>
    <p v-else-if="data?.state === 'not-installed'" class="text-sm text-amber-900" data-testid="ak-buyer-words-not-installed">
      Хранилище ещё не создано в базе — нужна миграция «База знаний „Как ищут покупатели“».
    </p>
    <p v-else-if="data && !kinds.length" class="text-sm text-muted-foreground" data-testid="ak-buyer-words-empty">
      Пока пусто. Слова появятся, когда Описатель напишет текст или Оценщик посмотрит выдачу Google.
    </p>
    <ul v-else-if="kinds.length" class="flex flex-col divide-y">
      <li v-for="k in showAll ? kinds : kinds.slice(0, LIMIT)" :key="k.kind" class="py-2" data-testid="ak-buyer-kind">
        <button type="button" class="flex w-full items-center gap-2 text-left" :aria-expanded="open === k.kind" data-testid="ak-buyer-kind-toggle" @click="open = open === k.kind ? null : k.kind">
          <span class="min-w-0 truncate text-sm font-medium" data-testid="ak-buyer-kind-name">{{ k.kind }}</span>
          <span class="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums">{{ wordsWord(k.words.length) }}</span>
        </button>
        <div v-if="open === k.kind" class="mt-2 flex flex-col gap-2 rounded-xl bg-muted/50 p-3" data-testid="ak-buyer-kind-words">
          <div v-for="g in grouped(k.words)" :key="g.source" class="flex flex-col gap-1">
            <p class="text-xs font-medium text-muted-foreground">
              {{ SOURCE[g.source] }}
            </p>
            <ul class="flex flex-col gap-0.5">
              <li v-for="w in g.words" :key="w.phrase" class="flex flex-wrap items-baseline gap-x-2" data-testid="ak-buyer-word" :data-source="w.source">
                <span class="min-w-0 flex-[1_1_10rem] break-words text-sm">{{ w.phrase }}</span>
                <span class="whitespace-nowrap text-xs text-muted-foreground tabular-nums">{{ meta(w) }}</span>
              </li>
            </ul>
          </div>
        </div>
      </li>
    </ul>
    <button v-if="!showAll && kinds.length > LIMIT" type="button" class="self-start text-sm text-primary hover:underline" @click="showAll = true">
      Показать все {{ num(kinds.length) }}
    </button>
  </section>
</template>
