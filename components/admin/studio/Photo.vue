<script setup lang="ts">
import type { CutKind } from '@/utils/studio/cut.worker'
import { useStudio } from '@/composables/admin/useBannerStudio'
import { useSupabaseStorage } from '@/composables/menuItems/useSupabaseStorage'
import { BUCKET_NAME_PRODUCT } from '@/constants'
import { trimCanvas } from '@/utils/studio/hero'

/** Настройки «Игрушка»: какая, с какого фото и как вырезана. */
const { subject, toy, photo, cuts, kind, even, hero, cutting, step, loaded, composed, pickToy, pickPhoto, cut, chooseCut, setOwn } = useStudio()
const { getVariantUrl } = useSupabaseStorage()

const thumb = (path: string) => path.startsWith('blob:') ? path : getVariantUrl(BUCKET_NAME_PRODUCT, path, 'sm') ?? undefined

const CUT_NAMES: Record<CutKind, string> = { plain: 'Быстрая', bold: 'С тенью', smart: 'Умная', both: 'Обе вместе', solo: 'Без лишнего' }
const isSmart = computed(() => cuts.value.some(c => c.kind === 'smart'))
const status = computed(() => step.value === 'model'
  ? `Качаем нейросеть: ${Math.round(loaded.value * 100)}%. Это один раз, дальше она лежит в браузере`
  : step.value === 'think' ? 'Вырезаем, это около 10 секунд…' : 'Вырезаем…')

const own = ref<string | null>(photo.value?.startsWith('blob:') ? photo.value : null)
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
    void setOwn(clean)
}
</script>

<template>
  <div class="sb-group">
    <template v-if="subject?.about === 'link'">
      <h4>Игрушка</h4>
      <AdminStudioToySearch class="sb-small" @pick="pickToy" />
    </template>
    <template v-else-if="subject && subject.toys.length > 1">
      <h4>Игрушка</h4>
      <div class="sb-tiles sb-row-tiles" role="group" aria-label="Игрушка">
        <button v-for="item in subject.toys" :key="item.id" type="button" class="sb-tile" :title="item.name" :aria-label="item.name" :aria-pressed="item.id === toy?.id" @click="pickToy(item)">
          <img :src="thumb(item.photos[0]!)" alt="" loading="lazy">
        </button>
      </div>
    </template>

    <h4>Фото</h4>
    <div class="sb-tiles">
      <button v-for="(path, i) in photos" :key="path" type="button" class="sb-tile" :aria-label="`Фото ${i + 1}`" :aria-pressed="path === photo" data-testid="studio-photo" @click="pickPhoto(path)">
        <img :src="thumb(path)" alt="" loading="lazy">
      </button>
      <label class="sb-tile sb-own"><Icon name="lucide:upload" class="size-4" />Своё<input type="file" accept="image/*" class="sb-hide" @change="onFile"></label>
    </div>

    <template v-if="photo">
      <h4>Вырезка</h4>
      <div v-if="cuts.length" class="sb-tiles">
        <button v-for="item in cuts" :key="item.kind" type="button" class="sb-cutout" :aria-pressed="item.kind === kind" data-testid="studio-cut" @click="chooseCut(item.kind)">
          <span :style="{ background: composed?.bg }"><img :src="item.thumb" alt=""></span>{{ CUT_NAMES[item.kind] }}
        </button>
      </div>
      <p v-if="cutting" class="sb-tip" role="status">
        {{ status }}
      </p>
      <p v-else-if="!even && !isSmart" class="sb-warn">
        Фон на этом фото неровный. Возьмите другое фото или вырежьте умнее.
      </p>
      <div class="sb-line">
        <button v-if="!isSmart" type="button" class="sb-btn" :disabled="cutting" @click="cut(true)">
          <Icon name="lucide:wand-sparkles" class="size-4" />
          Вырезать умнее
        </button>
        <button type="button" class="sb-btn" :disabled="cutting || !hero" @click="erasing = true">
          <Icon name="lucide:eraser" class="size-4" />
          Подчистить
        </button>
      </div>
    </template>

    <AdminStudioEraser v-if="erasing && hero" :canvas="hero.canvas" :bg="composed?.bg ?? '#0f9d8a'" @done="onErased" @close="erasing = false" />
  </div>
</template>
