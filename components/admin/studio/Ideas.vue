<script setup lang="ts">
import type { IdeaGroup } from '@/utils/studio/library'
import { useElementVisibility } from '@vueuse/core'
import { useStudio } from '@/composables/admin/useBannerStudio'
import { useLibrary } from '@/composables/admin/useIdeaLibrary'
import { useRoom } from '@/composables/admin/useStudioRoom'
import { IDEA_GROUPS, IDEAS } from '@/utils/studio/library'

/** «Библиотека идей»: из чего робот собирает баннеры. Выбрали игрушку — каждая идея уже с ней. */
const { subject, toy, photo } = useStudio()
const { layout } = useRoom()
const { seen } = useLibrary()

const box = useTemplateRef<HTMLElement>('box')
const visible = useElementVisibility(box)
watch(visible, now => seen.value = now)

const group = ref<IdeaGroup>(IDEA_GROUPS[0].id)
const ideas = computed(() => IDEAS.filter(idea => idea.group === group.value))
</script>

<template>
  <section ref="box" class="sb sb-shelf sb-ideas" :class="{ 'sb-shelf-phone': layout.phone }" aria-label="Библиотека идей" data-testid="studio-ideas">
    <header>
      <div>
        <h2>Библиотека идей</h2>
        <p class="sb-tip">
          {{ subject && (toy || photo)
            ? 'Каждая идея — сразу с вашей игрушкой, а фраза на ней — образец. Возьмите готовую или попросите робота придумать к ней свои фразы: это около 60–100 ₸.'
            : 'Отсюда робот берёт, что показать на картинке. Выберите наверху игрушку — и увидите её в каждой идее.' }}
        </p>
      </div>
    </header>

    <div class="sb-tabs sb-kinds-row" role="tablist" aria-label="Разделы библиотеки">
      <button v-for="g in IDEA_GROUPS" :key="g.id" type="button" role="tab" :aria-selected="group === g.id" @click="group = g.id">
        {{ g.name }}
      </button>
    </div>

    <ul :key="group">
      <AdminStudioIdea v-for="idea in ideas" :key="idea.id" :idea="idea" />
    </ul>
  </section>
</template>
