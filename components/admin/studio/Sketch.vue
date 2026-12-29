<script setup lang="ts">
import type { StudioVariant } from '@/composables/admin/useBannerStudio'
import { useStudio } from '@/composables/admin/useBannerStudio'

/** Маленькая картинка варианта — на том месте, что выбрано справа. */
const props = defineProps<{ variant: StudioVariant }>()
const { sketch } = useStudio()

const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
watchPostEffect(() => {
  if (canvas.value)
    sketch(props.variant, canvas.value, 700)
})
</script>

<template>
  <canvas ref="canvas" class="mx-auto block max-h-80 max-w-full rounded-lg" />
</template>
