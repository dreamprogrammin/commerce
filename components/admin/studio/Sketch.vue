<script setup lang="ts">
import type { StudioVariant } from '@/composables/admin/useBannerStudio'
import { useStudio } from '@/composables/admin/useBannerStudio'
import { useRoom } from '@/composables/admin/useStudioRoom'
import { fitBox } from '@/utils/studio/room'

/** Другой вариант робота, маленьким: нажали — он на мольберте. */
const props = defineProps<{ variant: StudioVariant, i: number, count: number }>()
const { sketch } = useStudio()
const { layout, width, take } = useRoom()

const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
const ratio = ref(2.277)
watchPostEffect(() => {
  if (canvas.value && sketch(props.variant, canvas.value, 340))
    ratio.value = canvas.value.width / canvas.value.height
})

const room = computed(() => layout.value.phone ? (width.value - 28 - 12 * (props.count - 1)) / props.count : 142)
const box = computed(() => fitBox(ratio.value, room.value, layout.value.phone ? 86 : 62.4))
</script>

<template>
  <button type="button" class="sb-other" :style="{ width: `${room}px` }" :aria-label="`Взять «${variant.look.phrase}»`" @click="take(i)">
    <span :style="{ height: `${layout.phone ? box.height : 62.4}px` }"><canvas ref="canvas" :style="{ width: `${box.width}px`, height: `${box.height}px` }" /></span>
    <span>{{ variant.look.phrase }}</span>
  </button>
</template>
