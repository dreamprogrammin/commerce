<script setup lang="ts">
import type { Database } from '@/types'
import type { StudioAbout } from '@/utils/studio/subject'
import { onKeyStroke } from '@vueuse/core'
import { useStudio } from '@/composables/admin/useBannerStudio'
import { useRoom } from '@/composables/admin/useStudioRoom'
import { readTargets } from '@/utils/studio/subject'

/** Шаг 1: о чём баннер. Листок на большом мольберте, а после выбора — поверх комнаты, по кнопке «Сменить». */
const { subject, problem, pickSubject, pickToy, pickPhoto } = useStudio()
const { mode, layout, width, needToy, changing } = useRoom()
const supabase = useSupabaseClient<Database>()

const KINDS: { id: StudioAbout, name: string }[] = [
  { id: 'product', name: 'Игрушка' },
  { id: 'category', name: 'Раздел' },
  { id: 'brand', name: 'Бренд' },
  { id: 'link', name: 'Новинка сайта' },
]

const about = ref<StudioAbout>(subject.value?.about ?? 'product')
const page = reactive({ name: '', href: '' })

const targets = shallowRef<Awaited<ReturnType<typeof readTargets>> | null>(null)
const list = computed(() => {
  const { sections = [], brands = [] } = targets.value ?? {}
  return about.value === 'brand'
    ? brands.map(({ id, name }) => ({ id, name, hint: '' }))
    : sections.map(({ id, name, parentId }) => ({ id, name, hint: sections.find(s => s.id === parentId)?.name ?? '' }))
})

async function open(kind: StudioAbout) {
  about.value = kind
  if (targets.value || kind === 'product' || kind === 'link')
    return
  try {
    targets.value = await readTargets(supabase)
  }
  catch (error) {
    problem.value = (error as Error).message
  }
}
// «Сменить» — и сразу список того же рода
onMounted(() => open(about.value))
onKeyStroke('Escape', () => changing.value = false)

async function choose(id: string | null) {
  if (await pickSubject({ about: about.value, id, ...page }))
    changing.value = false
}

/** О чём баннер — уже ясно, не хватает игрушки: у новинки сайта её выбирают отдельно. */
const toyOnly = computed(() => needToy.value && !changing.value)
const url = ref<string | null>(null)
function onFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file)
    return
  if (url.value)
    URL.revokeObjectURL(url.value)
  url.value = URL.createObjectURL(file)
  void pickPhoto(url.value)
}

/** Поверх комнаты — справа, под кнопкой «Сменить»; в начале — на большом мольберте. */
const over = computed(() => mode.value !== 'start' && !toyOnly.value)
const spot = computed(() => layout.value.phone
  ? undefined
  : over.value ? { right: '20px', top: '66px', width: '500px' } : { left: `${width.value / 2 - 270}px`, top: '80px', width: '540px', minHeight: '238px' })
</script>

<template>
  <div class="sb-paper" :class="{ 'sb-over': over }" :style="spot">
    <h2>{{ toyOnly ? 'Игрушка на баннере' : 'О чём баннер' }}</h2>

    <template v-if="toyOnly">
      <p v-if="subject?.about !== 'link'" class="sb-tip">
        Здесь сейчас нет игрушек в наличии с фото — баннер не покажется.
      </p>
      <template v-else>
        <p v-if="layout.phone" class="sb-tip">
          Сначала выберите игрушку и фото.
        </p>
        <AdminStudioToySearch @pick="pickToy" />
        <h4>Фото</h4>
        <div class="sb-tiles">
          <label class="sb-tile sb-own"><Icon name="lucide:upload" class="size-4" />Своё<input type="file" accept="image/*" class="sb-hide" @change="onFile"></label>
        </div>
      </template>
    </template>

    <template v-else>
      <div class="sb-kinds" role="group" aria-label="О чём баннер">
        <button v-for="item in KINDS" :key="item.id" type="button" class="sb-pick" :aria-pressed="about === item.id" @click="open(item.id)">
          {{ item.name }}
        </button>
      </div>

      <AdminStudioToySearch v-if="about === 'product'" @pick="choose($event.id)" />

      <form v-else-if="about === 'link'" class="sb-two" @submit.prevent="choose(null)">
        <div>
          <label for="studio-page" class="sb-label">Как назвать</label>
          <input id="studio-page" v-model="page.name" class="sb-field" maxlength="20" placeholder="Подбор по возрасту">
        </div>
        <div>
          <label for="studio-href" class="sb-label">Куда ведёт</label>
          <input id="studio-href" v-model="page.href" class="sb-field" placeholder="uhti.kz/podbor">
        </div>
        <button type="submit" class="sb-btn sb-quiet" :disabled="!page.name.trim() || !page.href.trim()">
          Дальше
        </button>
      </form>

      <p v-else-if="!targets" class="sb-tip sb-wait-list">
        Загружаем список…
      </p>

      <Command v-else :key="about" class="sb-names">
        <CommandInput :placeholder="about === 'brand' ? 'Найти бренд' : 'Найти раздел'" />
        <CommandList class="sb-found sb-found-names">
          <CommandEmpty>Ничего не нашлось</CommandEmpty>
          <CommandGroup class="p-0">
            <CommandItem v-for="item in list" :key="item.id" :value="item.id" @select="choose(item.id)">
              {{ item.name }}
              <small v-if="item.hint">{{ item.hint }}</small>
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </Command>
    </template>
  </div>
</template>
