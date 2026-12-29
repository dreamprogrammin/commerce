<script setup lang="ts">
/** Страница закрыта: почему и что нажать. «Вход» и личный кабинет гостя. */
defineProps<{
  icon: string
  title: string
  text: string
  button?: string
  testid?: string
}>()
defineEmits<{ act: [] }>()
</script>

<template>
  <div class="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-16 text-center">
    <span class="grid size-14 place-content-center rounded-2xl bg-primary/10">
      <Icon :name="icon" class="size-7 text-primary" :class="{ 'animate-spin': !button }" />
    </span>
    <h1 class="text-2xl font-bold tracking-tight text-balance">
      {{ title }}
    </h1>
    <p class="text-muted-foreground break-words">
      {{ text }}
    </p>
    <button
      v-if="button"
      type="button"
      class="inline-flex min-h-12 items-center rounded-full bg-primary px-6 py-2 font-semibold text-primary-foreground"
      :data-testid="testid"
      @click="$emit('act')"
    >
      {{ button }}
    </button>
    <NuxtLink to="/" class="p-2 text-sm text-primary hover:underline">
      На главную
    </NuxtLink>
  </div>
</template>
