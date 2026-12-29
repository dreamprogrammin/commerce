<script setup lang="ts">
import type { FoundPhrase, PhraseShelf, ShelfMove } from '@/utils/studio/phrases'
import { serverSays } from '@/composables/admin/useBannerRobot'
import { useStudio } from '@/composables/admin/useBannerStudio'
import { groupWriterPhoto } from '@/composables/admin/useVariantGroupText'
import { adminFetch } from '@/utils/adminFetch'

/** Полка «Фразы для баннеров»: чему научился робот и чего ему больше не предлагать. */
const { shelf, onShelf } = useStudio()
const problem = ref('')
const busy = ref<'tour' | 'learn' | null>(null)
const note = ref('')
const page = ref('')

function ask<T>(path: string, body?: object) {
  return adminFetch<T>(`/api/admin/banner-studio/${path}`, body ? { method: 'POST', body } : {})
}
async function attempt(work: () => Promise<void>) {
  problem.value = ''
  try {
    await work()
  }
  catch (error) {
    problem.value = serverSays(error)
  }
}
onMounted(() => attempt(async () => {
  shelf.value = await ask('shelf')
}))

const move = (what: ShelfMove, phrase: string) => attempt(() => onShelf(what, phrase))

const spent = (tenge: number | null) => tenge ? ` Потрачено около ${tenge} ₸.` : ''

async function tour() {
  busy.value = 'tour'
  note.value = ''
  await attempt(async () => {
    const done = await ask<{ fresh: number, shelf: PhraseShelf, tenge: number | null }>('tour', { page: page.value })
    shelf.value = done.shelf
    note.value = (done.fresh > 0 ? 'Готово, посмотрите новые фразы ниже.' : 'Удачных фраз сейчас не нашлось.') + spent(done.tenge)
  })
  busy.value = null
}

async function learn(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0] ?? null
  input.value = ''
  if (!file)
    return
  busy.value = 'learn'
  note.value = ''
  await attempt(async () => {
    const done = await ask<{ found: FoundPhrase | null, shelf: PhraseShelf, tenge: number | null }>('learn', { photo: await groupWriterPhoto(file) })
    shelf.value = done.shelf
    note.value = (done.found ? `«${done.found.phrase}». ${done.found.why} Приём записан на полку.` : 'Фразы на этой картинке нет.') + spent(done.tenge)
  })
  busy.value = null
}

const lists = computed(() => [
  { id: 'liked', name: 'Наши удачные', hint: 'Фразы, которые вы взяли на баннер', items: shelf.value.liked },
  { id: 'rejected', name: 'Больше не предлагать', hint: 'Фразы, которые вам не понравились', items: shelf.value.rejected },
])
</script>

<template>
  <Card class="py-0">
    <CardContent class="p-4">
      <h2 class="font-semibold">
        Полка «Фразы для баннеров»
      </h2>
      <p class="mt-1 max-w-2xl text-sm text-muted-foreground">
        По ней робот учится. Чужую фразу он не повторяет — берёт только приём.
      </p>

      <div class="mt-3 flex flex-wrap items-end gap-3">
        <form class="flex flex-wrap items-end gap-2" @submit.prevent="tour">
          <div>
            <Label for="shelf-page" class="text-xs">Страница, если нужна одна</Label>
            <Input id="shelf-page" v-model="page" placeholder="все магазины из списка" class="mt-1 w-60" />
          </div>
          <Button type="submit" variant="outline" :disabled="!!busy">
            <Icon name="lucide:footprints" class="size-4" />
            {{ busy === 'tour' ? 'Читает страницы, это 1–2 минуты…' : 'Посмотреть у магазинов' }}
          </Button>
        </form>
        <Button as-child variant="outline" :class="{ 'pointer-events-none opacity-50': busy }">
          <label class="cursor-pointer">
            <Icon name="lucide:image-up" class="size-4" />
            {{ busy === 'learn' ? 'Разбирает…' : 'Показать чужой баннер' }}
            <input type="file" accept="image/*" class="sr-only" :disabled="!!busy" @change="learn">
          </label>
        </Button>
      </div>
      <p class="mt-1.5 text-xs text-muted-foreground">
        Обход магазинов — около 100–200 ₸, снимок — несколько тенге.
      </p>
      <p v-if="note" class="mt-3 rounded-lg bg-muted p-3 text-sm" role="status">
        {{ note }}
      </p>
      <p v-if="problem" class="mt-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive" role="alert">
        {{ problem }}
      </p>

      <template v-if="shelf.found.length">
        <h3 class="mt-5 text-sm font-semibold">
          Робот принёс — брать?
        </h3>
        <ul class="mt-2 grid gap-2 md:grid-cols-2" data-testid="shelf-found">
          <li v-for="item in shelf.found" :key="item.phrase" class="rounded-lg border p-3">
            <p class="font-medium">
              «{{ item.phrase }}»
            </p>
            <p class="text-xs text-muted-foreground">
              {{ item.who }}
            </p>
            <p class="mt-1 text-sm">
              {{ item.trick }}
            </p>
            <div class="mt-2 flex gap-2">
              <Button size="sm" @click="move('take', item.phrase)">
                Беру
              </Button>
              <Button size="sm" variant="ghost" @click="move('reject', item.phrase)">
                Не надо
              </Button>
            </div>
          </li>
        </ul>
      </template>

      <h3 class="mt-5 text-sm font-semibold">
        Приёмы с чужих баннеров
      </h3>
      <p v-if="!shelf.taken.length" class="mt-1 text-sm text-muted-foreground">
        Пока пусто. Отправьте робота к магазинам или покажите баннер, который вам нравится.
      </p>
      <ul v-else class="mt-2 grid gap-2 md:grid-cols-2" data-testid="shelf-taken">
        <li v-for="item in shelf.taken" :key="item.phrase" class="flex items-start gap-2 rounded-lg border p-3">
          <div class="min-w-0 flex-1">
            <p class="font-medium">
              «{{ item.phrase }}» <span class="text-xs font-normal text-muted-foreground">{{ item.who }}</span>
            </p>
            <p class="text-sm">
              {{ item.trick }}
            </p>
          </div>
          <Button size="icon" variant="ghost" class="size-8 shrink-0" :aria-label="`Убрать с полки: ${item.phrase}`" @click="move('forget', item.phrase)">
            <Icon name="lucide:x" class="size-4" />
          </Button>
        </li>
      </ul>

      <div class="mt-5 grid gap-5 md:grid-cols-2">
        <section v-for="part in lists" :key="part.id" :data-testid="`shelf-${part.id}`">
          <h3 class="text-sm font-semibold">
            {{ part.name }}
          </h3>
          <p v-if="!part.items.length" class="mt-1 text-sm text-muted-foreground">
            {{ part.hint }}
          </p>
          <ul v-else class="mt-2 flex flex-wrap gap-1.5">
            <li v-for="phrase in part.items" :key="phrase" class="flex items-center gap-1 rounded-full border py-0.5 pl-3 pr-1 text-sm">
              {{ phrase }}
              <button type="button" class="flex size-6 items-center justify-center rounded-full hover:bg-muted" :aria-label="`Забыть: ${phrase}`" @click="move('forget', phrase)">
                <Icon name="lucide:x" class="size-3.5" />
              </button>
            </li>
          </ul>
        </section>
      </div>
    </CardContent>
  </Card>
</template>
