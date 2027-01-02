<script setup lang="ts">
import type { StudioVariant } from '@/composables/admin/useBannerStudio'
import type { Idea } from '@/utils/studio/library'
import { useElementVisibility } from '@vueuse/core'
import { toast } from 'vue-sonner'
import { serverSays } from '@/composables/admin/useBannerRobot'
import { useStudio } from '@/composables/admin/useBannerStudio'
import { useLibrary } from '@/composables/admin/useIdeaLibrary'
import { useRoom } from '@/composables/admin/useStudioRoom'
import { inSeason } from '@/utils/studio/library'

/** Идея из библиотеки: готовый баннер с игрушкой владельца, а пока её нет — образец. */
const props = defineProps<{ idea: Idea }>()
const { subject, toy, photo } = useStudio()
const { robot, calm } = useRoom()
const library = useLibrary()

const box = useTemplateRef<HTMLElement>('box')
const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
const visible = useElementVisibility(box)
const banner = computed(() => library.banners.value.get(props.idea.id) ?? null)
const drawn = shallowRef<StudioVariant | null>(null)
watch([visible, banner, canvas], async ([here, now, sheet]) => {
  if (!here || !now || !sheet || drawn.value === now)
    return
  if (await library.paint(now, sheet, 760, () => visible.value && banner.value === now))
    drawn.value = now
}, { flush: 'post', immediate: true })

const off = computed(() => library.isOff(props.idea.id))
const lacks = computed(() => library.lacks(props.idea))
const note = computed(() => {
  const { toys: [least, most], season } = props.idea
  const list = [
    lacks.value && subject.value ? `Нужно ещё игрушек: ${lacks.value}` : least > 1 ? `Игрушек: ${least === most ? least : `${least}–${most}`}` : '',
    season && !inSeason(props.idea, new Date().getMonth() + 1) ? `Робот предложит её ${season.name}` : '',
  ]
  return list.filter(Boolean).join('. ')
})

const ready = computed(() => !!subject.value && !!(toy.value || photo.value))
/** Баннер собирается наверху — туда и смотрим. */
const up = () => document.getElementById('banner')?.scrollIntoView({ block: 'start', behavior: calm.value ? 'auto' : 'smooth' })
function take() {
  void library.take(props.idea)
  up()
}
function write() {
  void library.write(props.idea)
  up()
}
const toggle = () => library.toggle(props.idea.id).catch(error => toast.error('Не записалось', { description: serverSays(error) }))
</script>

<template>
  <li ref="box" class="sb-idea" :class="{ 'sb-skip': off }" data-testid="studio-idea" :data-idea="idea.id" :data-live="!!drawn">
    <div class="sb-shot" :style="{ background: banner?.look.bg ?? undefined }">
      <canvas v-if="banner" v-show="drawn" ref="canvas" role="img" :aria-label="`Ваша игрушка и фраза «${banner.look.phrase}»`" />
      <img v-else :src="`/studio/ideas/${idea.id}.webp`" :alt="`Образец с фразой «${idea.says[0]}»`" width="560" height="233" loading="lazy">
    </div>
    <div class="sb-idea-top">
      <h3>{{ idea.name }}</h3>
      <button type="button" :aria-label="off ? `Вернуть идею «${idea.name}»` : `Не предлагать идею «${idea.name}»`" @click="toggle">
        {{ off ? 'Вернуть' : 'Не предлагать' }}
      </button>
    </div>
    <p>{{ off ? 'Робот её больше не предлагает' : idea.from }}<small v-if="note">{{ note }}</small></p>
    <div v-if="ready" class="sb-line">
      <button type="button" class="sb-btn sb-quiet" :disabled="!!robot.step.value" @click="take">
        Взять
      </button>
      <button type="button" class="sb-btn" :disabled="!!robot.step.value || lacks > 0" @click="write">
        <Icon name="lucide:sparkles" class="size-4" />
        Придумать фразы
      </button>
    </div>
  </li>
</template>
