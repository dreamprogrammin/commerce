<script setup lang="ts">
import { provideStudio, useBannerStudio } from '@/composables/admin/useBannerStudio'
import { provideLibrary, useIdeaLibrary } from '@/composables/admin/useIdeaLibrary'
import { provideRoom, useStudioRoom } from '@/composables/admin/useStudioRoom'

/**
 * «Студия баннеров» (29.12.2026). Владелец: «создать студию рекламных баннеров
 * в админке», «не нейрослоп». Вид — макет «Студия баннеров» (Claude Design,
 * 30.12.2026): мастерская робота «Дизайнер», под ней — «Библиотека идей»
 * (2.01.2027) и полка фраз.
 */
definePageMeta({ layout: 'admin' })
useHead({ title: 'Студия баннеров' })

const studio = useBannerStudio()
provideStudio(studio)
const room = useStudioRoom(studio)
provideRoom(room)
provideLibrary(useIdeaLibrary(studio, room))
</script>

<template>
  <!-- --sb-top — высота строки админки: под ней прилипает баннер на телефоне -->
  <div class="container mx-auto max-w-7xl p-4 [--sb-top:3.5rem] md:[--sb-top:4rem]">
    <h1 class="text-2xl font-bold tracking-tight md:text-[26px] md:leading-8">
      Студия баннеров
    </h1>
    <p class="mt-1 max-w-[690px] text-sm text-pretty text-muted-foreground">
      Выберите, о чём баннер, — студия вырежет игрушку с фото и разложит баннер
      на все места сразу. Цена и скидка на сайте меняются сами вместе с каталогом.
    </p>

    <AdminStudioBoard id="banner" class="mt-4" />
    <AdminStudioIdeas id="ideas" class="mt-4 scroll-mt-20" />
    <AdminStudioShelf id="phrases" class="mt-4 scroll-mt-20" />
  </div>
</template>

<style src="../../assets/css/studio.css" />
