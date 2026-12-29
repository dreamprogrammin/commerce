<script setup lang="ts">
import type { CutKind } from '@/utils/studio/cut.worker'
import { useStudio } from '@/composables/admin/useBannerStudio'
import { useSupabaseStorage } from '@/composables/menuItems/useSupabaseStorage'
import { BUCKET_NAME_PRODUCT } from '@/constants'
import { trimCanvas } from '@/utils/studio/hero'

/** Шаг 2: какая игрушка, с какого фото и как вырезана. */
const { subject, toy, photo, cuts, kind, even, hero, cutting, step, loaded, composed, pickToy, pickPhoto, cut, chooseCut, setHero } = useStudio()
const { getVariantUrl } = useSupabaseStorage()

const thumb = (path: string) => path.startsWith('blob:') ? path : getVariantUrl(BUCKET_NAME_PRODUCT, path, 'sm') ?? undefined

const CUT_NAMES: Record<CutKind, string> = { plain: 'Быстрая', bold: 'С тенью', smart: 'Умная', both: 'Обе вместе' }
const isSmart = computed(() => cuts.value.some(c => c.kind === 'smart'))
const status = computed(() => step.value === 'model'
  ? `Качаем нейросеть: ${Math.round(loaded.value * 100)}%. Это один раз, дальше она лежит в браузере`
  : step.value === 'think' ? 'Вырезаем, это около 10 секунд…' : 'Вырезаем…')

const own = ref<string | null>(null)
function onFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file)
    return
  if (own.value)
    URL.revokeObjectURL(own.value)
  own.value = URL.createObjectURL(file)
  void pickPhoto(own.value)
}
const photos = computed(() => [...(toy.value?.photos ?? []), ...(own.value ? [own.value] : [])])

const erasing = ref(false)
function onErased(canvas: HTMLCanvasElement) {
  erasing.value = false
  const clean = trimCanvas(canvas)
  if (clean)
    void setHero(clean)
}
</script>

<template>
  <Card class="py-0">
    <CardContent class="p-4">
      <h2 class="font-semibold">
        Игрушка на баннере
      </h2>

      <AdminStudioToySearch v-if="subject?.about === 'link'" class="mt-3" @pick="pickToy" />

      <template v-if="subject && subject.about !== 'product' && subject.about !== 'link'">
        <p v-if="!subject.toys.length" class="mt-2 text-sm text-muted-foreground">
          Здесь сейчас нет игрушек в наличии с фото — баннер не покажется.
        </p>
        <div v-else class="mt-3 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Игрушка">
          <button
            v-for="item in subject.toys"
            :key="item.id"
            type="button"
            class="size-16 shrink-0 rounded-lg border bg-white p-0.5"
            :class="{ 'ring-2 ring-primary': item.id === toy?.id }"
            :title="item.name"
            :aria-label="item.name"
            :aria-pressed="item.id === toy?.id"
            @click="pickToy(item)"
          >
            <img :src="thumb(item.photos[0]!)" alt="" loading="lazy" class="size-full rounded-md object-contain">
          </button>
        </div>
      </template>

      <p class="mt-4 text-sm font-medium">
        Фото
      </p>
      <div class="mt-2 flex flex-wrap gap-2">
        <button
          v-for="(path, i) in photos"
          :key="path"
          type="button"
          class="size-16 rounded-lg border bg-white p-0.5"
          :class="{ 'ring-2 ring-primary': path === photo }"
          :aria-label="`Фото ${i + 1}`"
          :aria-pressed="path === photo"
          data-testid="studio-photo"
          @click="pickPhoto(path)"
        >
          <img :src="thumb(path)" alt="" loading="lazy" class="size-full rounded-md object-contain">
        </button>
        <label class="flex size-16 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg border border-dashed text-[11px] leading-none text-muted-foreground hover:bg-muted">
          <Icon name="lucide:upload" class="size-4" />
          Своё
          <input type="file" accept="image/*" class="sr-only" @change="onFile">
        </label>
      </div>

      <template v-if="photo">
        <p class="mt-4 text-sm font-medium">
          Вырезка
        </p>
        <div class="mt-2 flex flex-wrap gap-2">
          <button
            v-for="item in cuts"
            :key="item.kind"
            type="button"
            class="w-20 rounded-lg border p-1 text-xs"
            :class="{ 'ring-2 ring-primary': item.kind === kind }"
            :aria-pressed="item.kind === kind"
            data-testid="studio-cut"
            @click="chooseCut(item.kind)"
          >
            <img :src="item.thumb" alt="" class="h-16 w-full rounded-md object-contain p-1" :style="{ background: composed?.bg }">
            <span class="mt-1 block">{{ CUT_NAMES[item.kind] }}</span>
          </button>
        </div>
        <p v-if="cutting" class="mt-2 text-sm text-muted-foreground" role="status">
          {{ status }}
        </p>
        <p v-else-if="!even && !isSmart" class="mt-2 text-sm text-amber-700">
          Фон на этом фото неровный. Возьмите другое фото или вырежьте умнее.
        </p>
        <div class="mt-3 flex flex-wrap gap-2">
          <Button v-if="!isSmart" variant="outline" size="sm" :disabled="cutting" @click="cut(true)">
            <Icon name="lucide:wand-sparkles" class="size-4" />
            Вырезать умнее
          </Button>
          <Button variant="outline" size="sm" :disabled="cutting || !hero" @click="erasing = true">
            <Icon name="lucide:eraser" class="size-4" />
            Подчистить
          </Button>
        </div>
      </template>

      <AdminStudioEraser v-if="erasing && hero" :canvas="hero.canvas" :bg="composed?.bg ?? '#0f9d8a'" @done="onErased" @close="erasing = false" />
    </CardContent>
  </Card>
</template>
