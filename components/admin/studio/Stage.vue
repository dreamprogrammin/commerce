<script setup lang="ts">
import type { TuneGroup } from '@/composables/admin/useStudioRoom'
import type { StudioPlace } from '@/utils/studio/places'
import type { ToyShow } from '@/utils/studio/scene'
import { useStudio } from '@/composables/admin/useBannerStudio'
import { useRoom, VIEW_RATIO } from '@/composables/admin/useStudioRoom'
import { homePlace, placeOf } from '@/utils/studio/places'
import { shotOf } from '@/utils/studio/stage'

/** Доводка: баннер на выбранном месте, правка положения, настройки и две кнопки — на сайт или скачать. */
const { subject, place, composed, cutting, look, nudges, nudge, crew, moves, move, picked, ready, saving, download, toSite } = useStudio()
const { layout, width, views, bench, group, easels, taken, saved, trouble } = useRoom()

const spot = computed(() => placeOf(place.value))
const onSite = computed(() => !!subject.value && !!homePlace(place.value, subject.value.about))
const tight = computed(() => Object.values(composed.value?.scenes ?? {}).some(s => s.tight))

/** На сцене двигаем и увеличиваем ту игрушку, которую взяли последней. */
const staged = computed(() => !!composed.value?.stage)
const zoom = computed({
  get: () => {
    const id = views.value[0]!
    const own = staged.value ? moves.value[shotOf(id)]?.[picked.value] : nudges.value[id]
    return Math.round((own?.zoom ?? 1) * 100)
  },
  // Планшетный не трогаем: свой сдвиг оторвал бы его от компьютерного
  set: value => views.value.forEach(id => staged.value ? move(shotOf(id), picked.value, { zoom: value / 100 }) : nudge(id, { zoom: value / 100 })),
})
const SHOWS: { id: ToyShow, name: string }[] = [
  { id: 'auto', name: 'Сама' },
  { id: 'whole', name: 'Целиком' },
  { id: 'close', name: 'Крупнее' },
]
const moved = computed(() => views.value.some(id => nudges.value[id] || moves.value[shotOf(id)]))
function putBack() {
  views.value.forEach(id => delete nudges.value[id])
  moves.value = {}
}

const GROUPS: { id: TuneGroup, name: string }[] = [
  { id: 'toy', name: 'Игрушка' },
  { id: 'stage', name: 'Сцена' },
  { id: 'words', name: 'Слова' },
  { id: 'look', name: 'Вид' },
]

/** Где лежит сохранённый: место одно, и строка пропадает, как только баннер меняют. */
const savedAt = ref<StudioPlace | null>(null)
watch([place, look, nudges, moves, crew, () => composed.value?.card.image], () => savedAt.value = null, { deep: true })
async function save() {
  if (await toSite())
    savedAt.value = place.value
}
watch(savedAt, now => saved.value = !!now)
onBeforeUnmount(() => saved.value = false)

/** Остальные варианты робота: можно передумать. */
const others = computed(() => easels.value.flatMap((variant, i) => variant && i !== taken.value ? [{ variant, i }] : []))

// ---------- где что стоит ----------

const px = (n: number) => `${Math.round(n * 10) / 10}px`
const at = computed(() => {
  if (layout.value.phone)
    return null
  const { wide, high } = bench.value
  return {
    views: { left: '20px', top: px(352 - high), width: px(wide), height: px(high) },
    ledge: { left: '12px', top: '351px', width: px(wide + 16), height: '17px' },
    says: { left: '20px', top: '371px', width: px(wide) },
    adjust: { left: '20px', top: '404px', width: px(wide) },
    shows: { left: '20px', top: '455px' },
    acts: { right: px(width.value - 20 - wide), top: '453px' },
  }
})
</script>

<template>
  <div class="sb-tune">
    <div class="sb-stand">
      <div class="sb-views" :style="at?.views">
        <template v-if="composed">
          <AdminStudioView v-for="id in views" :id="id" :key="id" :style="{ width: px(VIEW_RATIO[id] * bench.high), height: px(bench.high) }" @pick="group = $event" />
        </template>
        <div v-else class="sb-blank" :style="{ width: px(Math.min(bench.wide, bench.high * 2)), height: px(bench.high) }">
          {{ cutting ? 'Вырезаем игрушку…' : 'Выберите игрушку и фото' }}
        </div>
      </div>
      <div class="sb-thing" :class="{ 'sb-shelf-low': layout.phone }" :style="at?.ledge">
        <AdminStudioThing name="ledgeWide" stretch />
      </div>
      <div class="sb-says" :style="at?.says">
        <span v-if="savedAt" class="sb-done" role="status"><Icon name="lucide:check" class="size-[18px]" /><span>Лежит в <NuxtLink to="/admin/banners">«Баннерах»</NuxtLink> спрятанным — включите там.</span></span>
        <span v-else-if="layout.phone && trouble" class="sb-fail sb-oops" role="alert">{{ trouble }}</span>
        <span v-else-if="!look.phrase.trim()" class="sb-tip sb-strong">Впишите фразу</span>
        <span v-else-if="tight" class="sb-warn">Игрушке тесно: сократите фразу или уменьшите игрушку.</span>
        <span v-else-if="!layout.phone" class="sb-tip">{{ spot.where }}. Игрушку и наклейку можно двигать прямо на баннере.</span>
      </div>
      <div class="sb-acts" :style="at?.acts">
        <button v-if="onSite" type="button" class="sb-btn sb-main" :disabled="!ready || saving" @click="save">
          <Icon name="lucide:send" class="size-[17px]" />
          {{ saving ? 'Сохраняем…' : 'На сайт' }}
        </button>
        <button type="button" class="sb-btn" :class="onSite ? 'sb-quiet' : 'sb-main'" :disabled="!ready" @click="download">
          <Icon name="lucide:download" class="size-[17px]" />
          Скачать картинку
        </button>
      </div>
    </div>

    <div class="sb-adjust" :style="at?.adjust">
      <p v-if="layout.phone" class="sb-tip">
        Игрушку и наклейку можно двигать прямо на баннере.
      </p>
      <label class="sb-slider">Размер<input v-model.number="zoom" type="range" min="60" max="160" step="2" aria-label="Размер игрушки"></label>
      <label class="sb-slider">Наклон<input v-model.number="look.tilt" type="range" min="-20" max="20" step="1" aria-label="Наклон игрушки"></label>
      <button type="button" class="sb-btn sb-back-btn" :disabled="!moved" @click="putBack">
        <Icon name="lucide:undo-2" class="size-4" />
        Вернуть как было
      </button>
    </div>
    <div v-if="!staged" class="sb-shows" role="group" aria-label="Игрушка видна" :style="at?.shows">
      <span>Игрушка видна</span>
      <button v-for="s in SHOWS" :key="s.id" type="button" class="sb-pick" :aria-pressed="look.show === s.id" @click="look.show = s.id">
        {{ s.name }}
      </button>
    </div>

    <div class="sb-panel" data-testid="studio-panel">
      <div class="sb-tabs" role="tablist" aria-label="Настройки">
        <button v-for="g in GROUPS" :key="g.id" type="button" role="tab" :aria-selected="group === g.id" @click="group = g.id">
          {{ g.name }}
        </button>
      </div>
      <AdminStudioPhoto v-if="group === 'toy'" />
      <AdminStudioStaging v-else-if="group === 'stage'" />
      <AdminStudioWords v-else-if="group === 'words'" />
      <AdminStudioLook v-else />
    </div>

    <div v-if="others.length" class="sb-others" data-testid="studio-others">
      <AdminStudioSketch v-for="{ variant, i } in others" :key="i" :variant="variant" :i="i" :count="others.length" />
    </div>
  </div>
</template>
