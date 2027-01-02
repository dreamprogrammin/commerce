<script setup lang="ts">
import type { SetId } from '@/utils/studio/sets'
import type { StudioToy } from '@/utils/studio/subject'
import { useStudio } from '@/composables/admin/useBannerStudio'
import { useSupabaseStorage } from '@/composables/menuItems/useSupabaseStorage'
import { BUCKET_NAME_PRODUCT } from '@/constants'
import { IDEA_GROUPS, ideaOf, IDEAS } from '@/utils/studio/library'
import { DUOS, PLAIN, setOf } from '@/utils/studio/sets'
import { SKETCHES, sketchOf } from '@/utils/studio/tricks/chalk'

/** Настройки «Идея»: что на картинке, кто рядом с главной, второй цвет и мелочи, которые есть только у этой идеи. */
const { subject, toy, look, crew, composed, staging, short, addToy, dropToy, setStage } = useStudio()
const { getVariantUrl } = useSupabaseStorage()

const thumb = (path: string) => path.startsWith('blob:') ? path : getVariantUrl(BUCKET_NAME_PRODUCT, path, 'sm') ?? undefined

const now = computed(() => look.set ? setOf(look.set) : null)
const group = ref(ideaOf(look.set)!.group)
// Идею могли взять и внизу, в библиотеке
watch(() => look.set, id => group.value = ideaOf(id)!.group)
const ideas = computed(() => IDEAS.filter(idea => idea.group === group.value))
const pick = (id: SetId | typeof PLAIN) => setStage(id === PLAIN ? null : id)

const sketch = computed({ get: () => sketchOf(look.twist), set: value => look.twist.sketch = value })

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
    <select v-model="group" class="sb-field" aria-label="Раздел идей" data-testid="studio-idea-group">
      <option v-for="g in IDEA_GROUPS" :key="g.id" :value="g.id">
        {{ g.name }}
      </option>
    </select>
    <div class="sb-sets" role="group" aria-label="Идея">
      <button v-for="idea in ideas" :key="idea.id" type="button" class="sb-set" :aria-pressed="(look.set ?? PLAIN) === idea.id" data-testid="studio-set" @click="pick(idea.id)">
        <span v-if="idea.id === PLAIN" class="sb-flat" />
        <img v-else :src="`/studio/sets/${idea.id}-mini.webp`" alt="" width="104" height="66" loading="lazy">{{ idea.name }}
      </button>
    </div>

    <div v-if="look.set === 'sound' || look.set === 'chalk' || now?.turn" class="sb-twist">
      <label v-if="look.set === 'sound'">
        <b>Какой звук</b>
        <input v-model="look.twist.word" class="sb-field" maxlength="15" placeholder="Ух!" data-testid="studio-sound">
      </label>
      <label v-if="look.set === 'chalk'">
        <b>Мелом</b>
        <select v-model="sketch" class="sb-field" data-testid="studio-sketch">
          <option v-for="(what, name) in SKETCHES" :key="name" :value="name">
            {{ name }}
          </option>
        </select>
      </label>
      <label v-if="now?.turn">
        <b>Игрушка смотрит</b>
        <select v-model="look.twist.faces" class="sb-field" data-testid="studio-faces">
          <option value="left">
            влево
          </option>
          <option value="right">
            вправо
          </option>
        </select>
      </label>
    </div>
    <AdminStudioFace v-if="now?.focus" />

    <template v-if="now && now.toys[1] > 1">
      <h4>Кто рядом с главной</h4>
      <div v-if="others.length" class="sb-tiles" role="group" aria-label="Игрушки рядом">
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
        Вырезаем ещё одну игрушку…
      </p>
      <p v-else-if="short > 0" class="sb-warn">
        Для этой идеи нужно ещё игрушек: {{ short }}. Пока стоит ровный цвет.
      </p>
    </template>

    <div v-if="accents.length" class="sb-colors sb-second" role="group" aria-label="Второй цвет">
      <h4>Второй цвет</h4>
      <button type="button" class="sb-pick" :aria-pressed="!look.accent" @click="look.accent = null">
        Сам
      </button>
      <button v-for="(hex, i) in accents" :key="hex" type="button" class="sb-color" :class="{ 'sb-on': hex === composed?.stage?.accent }" :style="{ background: hex }" :aria-label="`Второй цвет ${i + 1}`" :aria-pressed="hex === look.accent" @click="look.accent = hex" />
    </div>
  </div>
</template>
