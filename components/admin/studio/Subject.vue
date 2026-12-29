<script setup lang="ts">
import type { Database } from '@/types'
import type { StudioAbout } from '@/utils/studio/subject'
import { useStudio } from '@/composables/admin/useBannerStudio'
import { readTargets } from '@/utils/studio/subject'

/** Шаг 1: о чём баннер. */
const { subject, problem, pickSubject } = useStudio()
const supabase = useSupabaseClient<Database>()

const KINDS: { id: StudioAbout, name: string }[] = [
  { id: 'product', name: 'Игрушка' },
  { id: 'category', name: 'Раздел' },
  { id: 'brand', name: 'Бренд' },
  { id: 'link', name: 'Новинка сайта' },
]

const about = ref<StudioAbout>('product')
/** Выбрано — список сворачивается, пока не нажали «Сменить». */
const choosing = ref(true)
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
  choosing.value = true
  if (targets.value || kind === 'product' || kind === 'link')
    return
  try {
    targets.value = await readTargets(supabase)
  }
  catch (error) {
    problem.value = (error as Error).message
  }
}

async function choose(id: string | null) {
  if (await pickSubject({ about: about.value, id, ...page }))
    choosing.value = false
}
</script>

<template>
  <Card class="py-0">
    <CardContent class="p-4">
      <h2 class="font-semibold">
        О чём баннер
      </h2>
      <div class="mt-3 flex flex-wrap gap-2">
        <Button
          v-for="item in KINDS"
          :key="item.id"
          size="sm"
          :variant="about === item.id ? 'default' : 'outline'"
          :aria-pressed="about === item.id"
          @click="open(item.id)"
        >
          {{ item.name }}
        </Button>
      </div>

      <div v-if="!choosing && subject" class="mt-4 flex items-center gap-3 rounded-lg bg-muted px-3 py-2">
        <span class="min-w-0 flex-1 text-sm leading-snug" data-testid="studio-subject">{{ subject.name }}</span>
        <Button variant="outline" size="sm" @click="choosing = true">
          Сменить
        </Button>
      </div>

      <AdminStudioToySearch v-else-if="about === 'product'" class="mt-4" @pick="choose($event.id)" />

      <form v-else-if="about === 'link'" class="mt-4 grid gap-3" @submit.prevent="choose(null)">
        <div>
          <Label for="studio-page">Как назвать</Label>
          <Input id="studio-page" v-model="page.name" maxlength="20" placeholder="Подбор по возрасту" class="mt-1.5" />
        </div>
        <div>
          <Label for="studio-href">Куда ведёт</Label>
          <Input id="studio-href" v-model="page.href" placeholder="uhti.kz/podbor" class="mt-1.5" />
        </div>
        <Button type="submit" size="sm" class="justify-self-start" :disabled="!page.name.trim() || !page.href.trim()">
          Дальше
        </Button>
      </form>

      <p v-else-if="!targets" class="mt-4 text-sm text-muted-foreground">
        Загружаем список…
      </p>

      <Command v-else :key="about" class="mt-4 h-auto rounded-lg border">
        <CommandInput :placeholder="about === 'brand' ? 'Найти бренд' : 'Найти раздел'" />
        <CommandList class="max-h-64">
          <CommandEmpty>Ничего не нашлось</CommandEmpty>
          <CommandGroup>
            <CommandItem v-for="item in list" :key="item.id" :value="item.id" @select="choose(item.id)">
              {{ item.name }}
              <span v-if="item.hint" class="text-xs text-muted-foreground">{{ item.hint }}</span>
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </Command>
    </CardContent>
  </Card>
</template>
