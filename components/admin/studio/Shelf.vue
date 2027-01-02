<script setup lang="ts">
import type { SceneLesson } from '@/utils/studio/lessons'
import type { FoundPhrase, PhraseShelf, ShelfMove } from '@/utils/studio/phrases'
import { serverSays } from '@/composables/admin/useBannerRobot'
import { useStudio } from '@/composables/admin/useBannerStudio'
import { useRoom } from '@/composables/admin/useStudioRoom'
import { groupWriterPhoto } from '@/composables/admin/useVariantGroupText'
import { adminFetch } from '@/utils/adminFetch'
import { UNKNOWN } from '@/utils/studio/lessons'
import { ideaName } from '@/utils/studio/library'

/** Полка «Фразы для баннеров»: чему научился робот — фразы и сцены — и чего ему больше не предлагать. */
const { shelf, onShelf } = useStudio()
const { layout, away } = useRoom()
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
  // Робот ушёл к магазинам — в мастерской его пока нет
  away.value = true
  await attempt(async () => {
    const done = await ask<{ fresh: number, shelf: PhraseShelf, tenge: number | null }>('tour', { page: page.value })
    shelf.value = done.shelf
    note.value = (done.fresh > 0 ? 'Готово, посмотрите новые фразы ниже.' : 'Удачных фраз сейчас не нашлось.') + spent(done.tenge)
  })
  busy.value = null
  away.value = false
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
    const done = await ask<{ found: FoundPhrase | null, lesson: SceneLesson | null, shelf: PhraseShelf, tenge: number | null }>('learn', { photo: await groupWriterPhoto(file) })
    shelf.value = done.shelf
    note.value = [
      done.found && `«${done.found.phrase}». ${done.found.why}`,
      done.lesson && `Как поставлено: ${done.lesson.idea}.`,
      done.found || done.lesson ? 'Записано на полку.' : 'Учиться здесь нечему: ни фразы, ни сцены не видно.',
    ].filter(Boolean).join(' ') + spent(done.tenge)
  })
  busy.value = null
}

const lists = computed(() => [
  { id: 'liked', name: 'Наши удачные', hint: 'Фразы, которые вы взяли на баннер', items: shelf.value.liked },
  { id: 'rejected', name: 'Больше не предлагать', hint: 'Фразы, которые вам не понравились', items: shelf.value.rejected },
])
</script>

<template>
  <section class="sb sb-shelf" :class="{ 'sb-shelf-phone': layout.phone }" aria-label="Полка «Фразы для баннеров»">
    <header>
      <div>
        <h2>Полка «Фразы для баннеров»</h2>
        <p class="sb-tip">
          По ней робот учится. Чужую фразу он не повторяет — берёт только приём.
        </p>
      </div>
      <div>
        <div class="sb-send">
          <form @submit.prevent="tour">
            <div>
              <label for="shelf-page" class="sb-label">Страница, если нужна одна</label>
              <input id="shelf-page" v-model="page" class="sb-field" placeholder="все магазины из списка">
            </div>
            <button type="submit" class="sb-btn" :disabled="!!busy">
              <Icon name="lucide:footprints" class="size-4" />
              {{ busy === 'tour' ? 'Читает страницы, это 1–2 минуты…' : 'Посмотреть у магазинов' }}
            </button>
          </form>
          <label class="sb-btn" :aria-disabled="!!busy">
            <Icon name="lucide:image-up" class="size-4" />
            {{ busy === 'learn' ? 'Разбирает…' : 'Показать чужой баннер' }}
            <input type="file" accept="image/*" class="sb-hide" :disabled="!!busy" @change="learn">
          </label>
        </div>
        <p class="sb-tip sb-cost">
          Обход магазинов — около 100–200 ₸, снимок — несколько тенге.
        </p>
      </div>
    </header>
    <p v-if="note" class="sb-news" role="status">
      {{ note }}
    </p>
    <p v-if="problem" class="sb-news sb-fail" role="alert">
      {{ problem }}
    </p>

    <div v-if="shelf.found.length" class="sb-rope">
      <h3>Робот принёс — брать?</h3>
      <ul data-testid="shelf-found">
        <li v-for="item in shelf.found" :key="item.phrase" class="sb-clip">
          <span class="sb-peg"><AdminStudioThing name="peg" /></span><span class="sb-peg"><AdminStudioThing name="peg" /></span>
          <b>«{{ item.phrase }}»</b>
          <small>{{ item.who }}</small>
          <p>{{ item.trick }}</p>
          <div>
            <button type="button" class="sb-btn sb-quiet" @click="move('take', item.phrase)">
              Беру
            </button>
            <button type="button" class="sb-btn" @click="move('reject', item.phrase)">
              Не надо
            </button>
          </div>
        </li>
      </ul>
    </div>

    <div class="sb-plank">
      <h3>Приёмы с чужих баннеров</h3>
      <p v-if="!shelf.taken.length" class="sb-tip">
        Пока пусто. Отправьте робота к магазинам или покажите баннер, который вам нравится.
      </p>
      <ul v-else data-testid="shelf-taken">
        <li v-for="item in shelf.taken" :key="item.phrase" class="sb-lay">
          <div>
            <b>«{{ item.phrase }}»</b> <small>{{ item.who }}</small>
            <p>{{ item.trick }}</p>
          </div>
          <button type="button" class="sb-drop" :aria-label="`Убрать с полки: ${item.phrase}`" @click="move('forget', item.phrase)">
            <Icon name="lucide:x" class="size-4" />
          </button>
        </li>
      </ul>
      <i aria-hidden="true" />
    </div>

    <div class="sb-plank">
      <h3>Как ставить сцену</h3>
      <p v-if="!shelf.scenes.length" class="sb-tip">
        Пусто. Покажите баннер, который вам нравится, — робот запишет, как он поставлен.
      </p>
      <ul v-else data-testid="shelf-scenes">
        <li v-for="item in shelf.scenes" :key="item.idea" class="sb-lay">
          <div>
            <small>{{ item.set === UNKNOWN ? 'Такой идеи у студии ещё нет' : `Похоже на идею «${ideaName(item.set)}»` }}</small>
            <p>{{ item.idea }}</p>
          </div>
          <button type="button" class="sb-drop" :aria-label="`Убрать с полки: ${item.idea}`" @click="move('forget', item.idea)">
            <Icon name="lucide:x" class="size-4" />
          </button>
        </li>
      </ul>
      <i aria-hidden="true" />
    </div>

    <div class="sb-lists">
      <section v-for="part in lists" :key="part.id" :data-testid="`shelf-${part.id}`">
        <h3>{{ part.name }}</h3>
        <p v-if="!part.items.length" class="sb-tip">
          {{ part.hint }}
        </p>
        <ul v-else>
          <li v-for="phrase in part.items" :key="phrase">
            {{ phrase }}
            <button type="button" class="sb-drop" :aria-label="`Забыть: ${phrase}`" @click="move('forget', phrase)">
              <Icon name="lucide:x" class="size-[15px]" />
            </button>
          </li>
        </ul>
      </section>
    </div>
  </section>
</template>
