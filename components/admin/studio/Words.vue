<script setup lang="ts">
import { useStudio } from '@/composables/admin/useBannerStudio'

/** Настройки «Слова»: фраза и подпись. */
const { subject, look } = useStudio()
</script>

<template>
  <div class="sb-group">
    <label for="studio-phrase" class="sb-label">Фраза</label>
    <textarea id="studio-phrase" v-model="look.phrase" class="sb-field" rows="2" maxlength="40" placeholder="Гулять не надо" />
    <p class="sb-tip">
      2–5 слов. На строки фраза делится сама; Enter — поделить по-своему.
    </p>
    <div>
      <label for="studio-label" class="sb-label">{{ subject?.about === 'product' ? 'Как назвать игрушку' : 'Подпись' }}</label>
      <input id="studio-label" v-model="look.label" class="sb-field" maxlength="20" :placeholder="subject?.name ?? ''">
    </div>
  </div>
</template>
