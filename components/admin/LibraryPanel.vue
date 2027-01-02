<script setup lang="ts">
import type { AkEntity, AkPanel, AkPhrase, AkRule, AkScope } from '@/utils/aiKnowledge'
import type { LibraryShelfId } from '@/utils/libraryScene'
import type { FoundPhrase, PhraseShelf } from '@/utils/studio/phrases'
import { onKeyStroke } from '@vueuse/core'
import { toast } from 'vue-sonner'
import { adminFetch } from '@/utils/adminFetch'
import { AK_RULE_MAX, AK_RULES_LIMIT, AK_SCOPE_LABEL } from '@/utils/aiKnowledge'
import { LIBRARY_SHELVES } from '@/utils/libraryScene'
import { libraryCount, libraryGlue } from '@/utils/libraryView'
import { scImpressions } from '@/utils/searchConsole'

/*
 * Панель полки «Библиотеки Ухтышки» — макет LibraryBoard.dc.html (Claude Design,
 * 23.12.2026): справа, на телефоне снизу. У всех полок — что здесь лежит, кто
 * приносит, кто берёт, когда обновилось; у «Запросов из Google», «Не использовать»
 * и «Ваших правил» ещё и список с кнопками. Фразы для баннеров здесь только
 * читают: разбирают их в «Студии баннеров», туда ведёт ссылка внизу.
 *
 * Правит те же адреса, что карточки ниже на странице, и просит её перечитать знания.
 */
const props = defineProps<{
  shelf: LibraryShelfId
  panel: Extract<AkPanel, { state: 'ok' }>
  /** Сколько лежит на полке — как на табличке */
  total: number
  /** Когда обновилась; null — неизвестно */
  updated: string | null
  phone: boolean
  reload: () => Promise<unknown>
  /** Полка «Фразы для баннеров»; null — ещё не прочитана */
  banners: PhraseShelf | null
}>()
const emit = defineEmits<{ close: [] }>()

const info = computed(() => LIBRARY_SHELVES[props.shelf])
const num = (n: number) => n.toLocaleString('ru-RU')
const errorText = (e: any, fallback: string) => e?.data?.message || e?.statusMessage || fallback

// ---------- открыли и закрыли ----------

const closing = useTemplateRef<HTMLButtonElement>('closing')
let before: HTMLElement | null = null
onMounted(() => {
  before = document.activeElement as HTMLElement | null
  closing.value?.focus({ preventScroll: true })
})
onBeforeUnmount(() => before?.focus({ preventScroll: true }))
onKeyStroke('Escape', () => emit('close'))

// ---------- «Запросы из Google» ----------

const SCOPES: AkScope[] = ['category', 'brand', 'product']
const GROUPS = 30
const ROWS = 40
const scope = ref<AkScope>('category')
const groups = computed(() => props.panel.lists[scope.value])
const allGroups = ref(false)
const open = ref<string | null>(null)
const phrases = ref<AkPhrase[] | null>(null)
/** Сколько их у раздела всего: сервер отдаёт первую тысячу */
const found = ref(0)
const allRows = ref(false)

/** Запросы раздела сервер отдаёт отдельно, поэтому открыт один: первый — сразу, остальные по нажатию */
async function show(e: AkEntity | undefined) {
  open.value = e?.id ?? null
  phrases.value = null
  allRows.value = false
  if (!e)
    return
  try {
    const r = await adminFetch<{ phrases: AkPhrase[], total: number }>('/api/admin/ai-knowledge/scope', { query: { scope: scope.value, id: e.id } })
    if (open.value === e.id) {
      phrases.value = r.phrases
      found.value = r.total
    }
  }
  catch (err) {
    if (open.value === e.id)
      open.value = null
    toast.error('Не удалось загрузить запросы', { description: errorText(err, '') })
  }
}
watch(scope, () => {
  allGroups.value = false
  if (props.shelf === 'phrases')
    show(groups.value[0])
}, { immediate: true })

// ---------- правки ----------

const saving = ref(false)
async function save(work: () => Promise<unknown>, fallback: string): Promise<boolean> {
  if (saving.value)
    return false
  saving.value = true
  try {
    await work()
    await props.reload()
    return true
  }
  catch (err) {
    toast.error(errorText(err, fallback))
    return false
  }
  finally {
    saving.value = false
  }
}
const RULES = '/api/admin/ai-knowledge/rules'

async function stop(p: AkPhrase) {
  if (await save(() => adminFetch(RULES, { method: 'POST', body: { kind: 'stop', text: p.phrase } }), 'Не сохранилось')) {
    phrases.value = phrases.value?.filter(x => x.phrase !== p.phrase) ?? null
    found.value--
    toast.success(`«${p.phrase}» — ИИ больше не увидит`)
  }
}

/** Свежие первыми */
const stops = computed(() => [...props.panel.stops].reverse())
const allStops = ref(false)
const whyOf = (r: AkRule) => (r.source ?? 'owner') === 'owner' ? 'убрали вы' : r.reason || (r.source === 'ai' ? 'убрал ИИ' : 'по правилу')
async function giveBack(r: AkRule) {
  if (await save(() => adminFetch(`${RULES}/${r.id}`, { method: 'DELETE' }), 'Не удалось вернуть'))
    toast.success(`«${r.text}» вернули — ИИ снова его видит`, { description: 'Агент его больше не спрячет' })
}

// ---------- «Фразы для баннеров» ----------

const trick = (p: FoundPhrase) => ({ text: `«${p.phrase}»`, note: [p.who, p.trick].filter(Boolean).join(' · ') })
const plain = (text: string) => ({ text, note: '' })
const phrasesOf = computed(() => {
  const s = props.banners
  return s
    ? [
        { name: 'Робот принёс — брать?', rows: s.found.map(trick) },
        { name: 'Приёмы с чужих баннеров', rows: s.taken.map(trick) },
        { name: 'Наши удачные', rows: s.liked.map(plain) },
        { name: 'Больше не предлагать', rows: s.rejected.map(plain) },
      ].filter(part => part.rows.length)
    : []
})

/** Поле открылось — сразу можно писать */
const vFocus = { mounted: (el: HTMLElement) => el.focus() }
const editing = ref<number | null>(null)
const text = ref('')
const sure = ref<number | null>(null)
const adding = ref(false)
const fresh = ref('')
function edit(r: AkRule) {
  editing.value = r.id
  text.value = r.text
  sure.value = null
}
async function keep(r: AkRule) {
  if (await save(() => adminFetch(`${RULES}/${r.id}`, { method: 'PUT', body: { text: text.value } }), 'Не сохранилось'))
    editing.value = null
}
async function drop(r: AkRule) {
  // Правило писали руками — переспросить
  if (sure.value !== r.id) {
    sure.value = r.id
    return
  }
  sure.value = null
  await save(() => adminFetch(`${RULES}/${r.id}`, { method: 'DELETE' }), 'Не удалось убрать')
}
async function add() {
  if (!adding.value) {
    adding.value = true
    return
  }
  if (await save(() => adminFetch(RULES, { method: 'POST', body: { kind: 'rule', text: fresh.value } }), 'Не сохранилось')) {
    fresh.value = ''
    adding.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div class="lb" :class="{ 'lb-phone': phone }">
      <button v-if="phone" type="button" class="lb-shade" aria-label="Закрыть" @click="emit('close')" />
      <aside class="lb-panel" role="dialog" :aria-label="info.title" data-testid="library-panel" :data-shelf="shelf">
        <header>
          <div>
            <h2>{{ info.title }}</h2><span>{{ total ? libraryCount(shelf, total) : 'пока пусто' }}</span>
          </div>
          <button ref="closing" type="button" class="lb-x" aria-label="Закрыть" @click="emit('close')">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#3C4860" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" /></svg>
          </button>
        </header>

        <dl class="lb-info">
          <dt>Что здесь</dt><dd>{{ libraryGlue(info.what) }}</dd>
          <template v-for="(side, word) in { Приносит: info.bring, Берёт: info.take }" :key="word">
            <dt>{{ word }}</dt>
            <dd>
              <span v-if="side.who.length" class="lb-heads"><span v-for="id in side.who" :key="id"><AdminCouncilRobot :role="id" head class="lb-fill" /></span></span>{{ libraryGlue(side.text) }}
            </dd>
          </template>
          <template v-if="updated || !total">
            <dt>Обновилось</dt><dd>{{ total ? updated : 'ещё не было' }}</dd>
          </template>
        </dl>

        <template v-if="shelf === 'phrases' && total">
          <div class="lb-tabs" role="tablist" aria-label="Чьи запросы">
            <button v-for="s in SCOPES" :key="s" type="button" role="tab" :aria-selected="scope === s" data-testid="library-tab" @click="scope = s">
              {{ AK_SCOPE_LABEL[s] }}
            </button>
          </div>
          <div class="lb-list">
            <p v-if="!groups.length" class="lb-none">
              Запросов пока нет.
            </p>
            <template v-for="e in allGroups ? groups : groups.slice(0, GROUPS)" :key="e.id">
              <h3>
                <button type="button" class="lb-group" :aria-expanded="open === e.id" data-testid="library-group" @click="show(open === e.id ? undefined : e)">
                  <span>{{ e.name }}</span><small v-if="open !== e.id">{{ scImpressions(e.impressions) }}</small>
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 5.2L7 8.8l3.5-3.6" /></svg>
                </button>
              </h3>
              <template v-if="open === e.id">
                <p v-if="!phrases" class="lb-none">
                  Загружаю…
                </p>
                <template v-else>
                  <div v-for="p in allRows ? phrases : phrases.slice(0, ROWS)" :key="p.phrase" class="lb-item" data-testid="library-phrase">
                    <span>{{ p.phrase }}&nbsp;· <small>{{ scImpressions(p.impressions) }}</small></span>
                    <button type="button" class="lb-soft" :disabled="saving" :aria-label="`Не использовать «${p.phrase}»`" @click="stop(p)">
                      Не использовать
                    </button>
                  </div>
                  <button v-if="!allRows && phrases.length > ROWS" type="button" class="lb-more" @click="allRows = true">
                    Показать {{ found > phrases.length ? `первые ${num(phrases.length)} из ${num(found)}` : `все ${num(phrases.length)}` }}
                  </button>
                </template>
              </template>
            </template>
            <button v-if="!allGroups && groups.length > GROUPS" type="button" class="lb-more" @click="allGroups = true">
              Показать все {{ num(groups.length) }}
            </button>
          </div>
        </template>

        <div v-if="shelf === 'stops' && total" class="lb-list">
          <div v-for="r in allStops ? stops : stops.slice(0, ROWS)" :key="r.id" class="lb-item lb-reason" data-testid="library-stop">
            <span><span>{{ r.text }}</span><small class="lb-why">{{ whyOf(r) }}</small></span>
            <button type="button" class="lb-soft" :disabled="saving" :aria-label="`Вернуть «${r.text}»`" @click="giveBack(r)">
              Вернуть
            </button>
          </div>
          <button v-if="!allStops && stops.length > ROWS" type="button" class="lb-more" @click="allStops = true">
            Показать все {{ num(stops.length) }}
          </button>
        </div>

        <template v-if="shelf === 'rules'">
          <div class="lb-list">
            <div v-for="r in panel.rules" :key="r.id" class="lb-item lb-rule" data-testid="library-rule">
              <form v-if="editing === r.id" class="lb-editing" @submit.prevent="keep(r)">
                <textarea v-model="text" v-focus class="lb-edit" rows="2" :maxlength="AK_RULE_MAX" aria-label="Правило" />
                <span><button type="submit" class="lb-main" :disabled="saving || !text.trim()">Сохранить</button><button type="button" class="lb-soft" @click="editing = null">Отмена</button></span>
              </form>
              <template v-else>
                <span>{{ r.text }}</span>
                <span class="lb-two">
                  <button type="button" class="lb-soft" :aria-label="`Изменить правило «${r.text}»`" @click="edit(r)">Изменить</button>
                  <button type="button" class="lb-soft" :class="{ 'lb-sure': sure === r.id }" :disabled="saving" :aria-label="sure === r.id ? 'Точно убрать?' : `Удалить правило «${r.text}»`" @click="drop(r)">{{ sure === r.id ? 'Точно убрать?' : 'Удалить' }}</button>
                </span>
              </template>
            </div>
          </div>
          <form class="lb-foot" @submit.prevent="add">
            <p v-if="panel.rules.length >= AK_RULES_LIMIT" class="lb-none">
              Правил уже {{ AK_RULES_LIMIT }} — длинный список ИИ читает хуже. Уберите лишнее, чтобы добавить новое.
            </p>
            <template v-else>
              <textarea v-if="adding" v-model="fresh" v-focus class="lb-edit" rows="2" :maxlength="AK_RULE_MAX" aria-label="Новое правило" placeholder="Новое правило" />
              <button type="submit" class="lb-main" :disabled="saving || (adding && !fresh.trim())" data-testid="library-rule-add">
                Добавить правило
              </button>
            </template>
          </form>
        </template>

        <template v-if="shelf === 'banners'">
          <div v-if="phrasesOf.length" class="lb-list">
            <template v-for="part in phrasesOf" :key="part.name">
              <h3>{{ part.name }}</h3>
              <div v-for="r in part.rows" :key="r.text" class="lb-item lb-trick" data-testid="library-banner-phrase">
                <span><span>{{ r.text }}</span><small v-if="r.note">{{ r.note }}</small></span>
              </div>
            </template>
          </div>
          <p class="lb-studio">
            <NuxtLink to="/admin/banner-studio#phrases" class="lb-line" @click="emit('close')">
              Открыть студию →
            </NuxtLink>
          </p>
        </template>
      </aside>
    </div>
  </Teleport>
</template>
