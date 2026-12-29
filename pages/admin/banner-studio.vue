<script setup lang="ts">
import { provideStudio, useBannerStudio } from '@/composables/admin/useBannerStudio'

/**
 * «Студия баннеров» (29.12.2026). Владелец: «создать студию рекламных баннеров
 * в админке», «не нейрослоп», «да делай … можешь пока просто накидать
 * наброски» — вид раздела потом нарисует Claude Design, здесь готовые части
 * админки.
 */
definePageMeta({ layout: 'admin' })
useHead({ title: 'Студия баннеров' })

const studio = useBannerStudio()
provideStudio(studio)
const { subject } = studio
</script>

<template>
  <div class="container mx-auto max-w-7xl px-4 py-8">
    <h1 class="text-2xl font-bold md:text-3xl">
      Студия баннеров
    </h1>
    <p class="mt-1 max-w-2xl text-sm text-muted-foreground">
      Выберите, о чём баннер, — студия вырежет игрушку с фото и разложит баннер
      на все места сразу. Цена и скидка на сайте меняются сами вместе с каталогом.
    </p>

    <div class="mt-6 grid items-start gap-4 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
      <AdminStudioSubject />
      <AdminStudioRobot />
      <!-- На телефоне баннер — над настройками: иначе не видно, что меняется -->
      <div v-if="subject" class="order-1 grid min-w-0 gap-4 lg:order-none">
        <AdminStudioPhoto />
        <AdminStudioWords />
      </div>
      <AdminStudioStage id="banner" class="scroll-my-20 lg:sticky lg:top-20 lg:col-start-2" />
    </div>
    <AdminStudioShelf id="phrases" class="mt-6 scroll-mt-20" />
  </div>
</template>
