<script setup lang="ts">
import type { StudioPlace } from '@/utils/studio/places'
import type { ToyShow } from '@/utils/studio/scene'
import { useStudio } from '@/composables/admin/useBannerStudio'
import { homePlace, placeOf, STUDIO_PLACES } from '@/utils/studio/places'

/** Справа: баннер на выбранном месте, правка положения и две кнопки — на сайт или скачать. */
const { subject, place, composed, cutting, problem, look, nudges, nudge, ready, saving, download, toSite } = useStudio()

const spot = computed(() => placeOf(place.value))
// Планшетный вид отдельно не показываем: он повторяет компьютерный
const views = computed(() => spot.value.scenes.filter(id => id !== 'hero-m'))
const onSite = computed(() => !!subject.value && !!homePlace(place.value, subject.value.about))
const tight = computed(() => Object.values(composed.value?.scenes ?? {}).some(s => s.tight))

const zoom = computed({
  get: () => [Math.round((nudges.value[views.value[0]!]?.zoom ?? 1) * 100)],
  // Планшетный не трогаем: свой сдвиг оторвал бы его от компьютерного
  set: ([value]) => views.value.forEach(id => nudge(id, { zoom: value! / 100 })),
})
const tilt = computed({
  get: () => [look.tilt],
  set: ([value]) => look.tilt = value!,
})
const SHOWS: { id: ToyShow, name: string }[] = [
  { id: 'auto', name: 'Сама' },
  { id: 'whole', name: 'Целиком' },
  { id: 'close', name: 'Крупнее' },
]
const moved = computed(() => views.value.some(id => nudges.value[id]))
function putBack() {
  views.value.forEach(id => delete nudges.value[id])
}

/** Где лежит сохранённый: место одно, и строка пропадает, как только баннер меняют. */
const savedAt = ref<StudioPlace | null>(null)
watch([place, look, nudges, () => composed.value?.card.image], () => savedAt.value = null, { deep: true })
async function save() {
  if (await toSite())
    savedAt.value = place.value
}
</script>

<template>
  <Card class="py-0">
    <CardContent class="p-4">
      <Tabs v-model="place">
        <TabsList class="h-auto w-full flex-wrap justify-start">
          <TabsTrigger v-for="item in STUDIO_PLACES" :key="item.id" :value="item.id" class="h-8 flex-none px-3">
            {{ item.name }}
          </TabsTrigger>
        </TabsList>
      </Tabs>
      <p class="mt-2 text-sm text-muted-foreground">
        {{ spot.where }}
      </p>

      <p v-if="problem" class="mt-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive" role="alert">
        {{ problem }}
      </p>

      <div v-if="!composed" class="mt-3 flex aspect-[2/1] items-center justify-center rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
        {{ cutting ? 'Вырезаем игрушку…' : subject ? 'Выберите игрушку и фото' : 'Выберите, о чём баннер, — он появится здесь' }}
      </div>
      <template v-else>
        <div class="mt-3 flex flex-col gap-3" :class="{ 'sm:flex-row sm:items-start': views.length > 1 }">
          <AdminStudioView
            v-for="id in views"
            :id="id"
            :key="id"
            class="min-w-0"
            :class="views.length < 2 ? 'w-full' : id.endsWith('-s') ? 'w-1/2 self-center sm:w-auto sm:flex-1 sm:self-start' : 'sm:flex-[2.4]'"
          />
        </div>
        <p class="mt-2 text-xs text-muted-foreground">
          Игрушку и наклейку можно двигать прямо на баннере.
        </p>
        <p v-if="tight" class="mt-1 text-sm text-amber-700">
          Игрушке тесно: сократите фразу или уменьшите игрушку.
        </p>

        <div class="mt-4 grid gap-4 sm:grid-cols-2">
          <div class="flex items-center gap-3 text-sm">
            <span class="w-14 shrink-0">Размер</span>
            <Slider v-model="zoom" :min="60" :max="160" :step="2" aria-label="Размер игрушки" />
          </div>
          <div class="flex items-center gap-3 text-sm">
            <span class="w-14 shrink-0">Наклон</span>
            <Slider v-model="tilt" :min="-20" :max="20" :step="1" aria-label="Наклон игрушки" />
          </div>
          <div class="flex flex-wrap items-center gap-2 text-sm sm:col-span-2">
            <span class="mr-1">Игрушка видна</span>
            <Button v-for="s in SHOWS" :key="s.id" size="sm" :variant="look.show === s.id ? 'default' : 'outline'" :aria-pressed="look.show === s.id" @click="look.show = s.id">
              {{ s.name }}
            </Button>
            <Button v-if="moved" variant="ghost" size="sm" @click="putBack">
              <Icon name="lucide:undo-2" class="size-4" />
              Вернуть как было
            </Button>
          </div>
        </div>

        <div class="mt-5 flex flex-wrap items-center gap-2 border-t pt-4">
          <Button v-if="onSite" :disabled="!ready || saving" @click="save">
            <Icon name="lucide:send" class="size-4" />
            {{ saving ? 'Сохраняем…' : 'На сайт' }}
          </Button>
          <Button :variant="onSite ? 'outline' : 'default'" :disabled="!ready" @click="download">
            <Icon name="lucide:download" class="size-4" />
            Скачать картинку
          </Button>
          <span v-if="!look.phrase.trim()" class="text-sm text-muted-foreground">Впишите фразу</span>
          <span v-else-if="savedAt" class="text-sm" role="status">
            Лежит в <NuxtLink to="/admin/banners" class="font-medium text-primary underline">«Баннерах»</NuxtLink> спрятанным — включите там.
          </span>
        </div>
      </template>
    </CardContent>
  </Card>
</template>
