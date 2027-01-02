<script setup lang="ts">
import type { SetId, StageSet } from '@/utils/studio/sets'
import type { StudioToy } from '@/utils/studio/subject'
import { useStudio } from '@/composables/admin/useBannerStudio'
import { useSupabaseStorage } from '@/composables/menuItems/useSupabaseStorage'
import { BUCKET_NAME_PRODUCT } from '@/constants'
import { DUOS, setOf, STAGE_SETS } from '@/utils/studio/sets'

/** Настройки «Сцена»: где стоят игрушки, кто рядом с главной и второй цвет. */
const { subject, toy, look, crew, composed, staging, short, addToy, dropToy, setStage } = useStudio()
const { getVariantUrl } = useSupabaseStorage()

const thumb = (path: string) => path.startsWith('blob:') ? path : getVariantUrl(BUCKET_NAME_PRODUCT, path, 'sm') ?? undefined

const sets = STAGE_SETS as readonly StageSet[]
const now = computed(() => look.set ? setOf(look.set) : null)
/** Место ещё есть. */
const room = computed(() => !!now.value && crew.value.length + 1 < now.value.toys[1])
const others = computed(() => (subject.value?.toys ?? []).filter(t => t.id !== toy.value?.id))

function toggle(item: StudioToy) {
  const at = crew.value.findIndex(c => c.toy?.id === item.id)
  if (at >= 0)
    dropToy(at)
  else if (room.value)
    void addToy(item)
}

const accents = computed(() => {
  const stage = composed.value?.stage
  return stage && now.value?.duo ? now.value.duos ?? DUOS[stage.wall] ?? [] : []
})
</script>

<template>
  <div class="sb-group">
    <h4>Сцена</h4>
    <div class="sb-sets" role="group" aria-label="Сцена">
      <button type="button" class="sb-set" :aria-pressed="!look.set" data-testid="studio-set" @click="setStage(null)">
        <span class="sb-flat" />Ровный цвет
      </button>
      <button v-for="set in sets" :key="set.id" type="button" class="sb-set" :aria-pressed="look.set === set.id" data-testid="studio-set" @click="setStage(set.id as SetId)">
        <img :src="`/studio/sets/${set.id}-mini.webp`" alt="" width="104" height="66" loading="lazy">{{ set.name }}
      </button>
    </div>

    <template v-if="now && now.toys[1] > 1">
      <h4>Кто рядом с главной</h4>
      <div v-if="others.length" class="sb-tiles" role="group" aria-label="Игрушки сцены">
        <button v-for="item in others" :key="item.id" type="button" class="sb-tile" :title="item.name" :aria-label="item.name" :aria-pressed="crew.some(c => c.toy?.id === item.id)" :disabled="staging" @click="toggle(item)">
          <img :src="thumb(item.photos[0]!)" alt="" loading="lazy">
        </button>
      </div>
      <template v-else>
        <div v-if="crew.length" class="sb-tiles">
          <button v-for="(item, i) in crew" :key="item.photo" type="button" class="sb-tile" :aria-label="`Убрать: ${item.toy?.name ?? 'своя картинка'}`" aria-pressed="true" @click="dropToy(i)">
            <img :src="thumb(item.photo)" alt="">
          </button>
        </div>
        <AdminStudioToySearch v-if="room" class="sb-small" @pick="addToy" />
      </template>
      <p v-if="staging" class="sb-tip" role="status">
        Вырезаем игрушку для сцены…
      </p>
      <p v-else-if="short > 0" class="sb-warn">
        Этой сцене нужно ещё игрушек: {{ short }}. Пока стоит ровный цвет.
      </p>
    </template>

    <template v-if="accents.length">
      <h4>Второй цвет</h4>
      <div class="sb-colors" role="group" aria-label="Второй цвет">
        <button type="button" class="sb-pick" :aria-pressed="!look.accent" @click="look.accent = null">
          Сам
        </button>
        <button v-for="(hex, i) in accents" :key="hex" type="button" class="sb-color" :class="{ 'sb-on': hex === composed?.stage?.accent }" :style="{ background: hex }" :aria-label="`Второй цвет ${i + 1}`" :aria-pressed="hex === look.accent" @click="look.accent = hex" />
      </div>
    </template>
  </div>
</template>
