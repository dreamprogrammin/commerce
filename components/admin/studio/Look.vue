<script setup lang="ts">
import type { PosterSticker } from '@/utils/bannerPoster'
import { useStudio } from '@/composables/admin/useBannerStudio'
import { POSTER_COLORS, POSTER_MIN_DISCOUNT, posterInk } from '@/utils/bannerPoster'
import { losesToy, rankTogether } from '@/utils/studio/colors'
import { setOf } from '@/utils/studio/sets'

/** Настройки «Вид»: цвет и наклейка. */
const { look, place, hero, crew, composed } = useStudio()

// На слайде лежит белая шапка сайта: светлый фон её спрячет
const colors = computed(() => {
  const walls = composed.value?.stage && setOf(composed.value.stage.set)?.walls
  return POSTER_COLORS.filter(c => (place.value !== 'slide' || posterInk(c.hex) === 'light') && (!walls || walls.includes(c.hex)))
})
/** У сцены ночью цвет баннера темнее стены, поэтому отмечаем саму стену. */
const wall = computed(() => composed.value?.stage?.wall ?? composed.value?.bg)
/** За игрушками не всегда стена: на «Дуге» второй цвет, среди облаков — белое. */
const fades = computed(() => {
  const set = composed.value?.stage?.set
  if (!hero.value || !wall.value || (set && ['arc', 'clouds', 'snow'].includes(set)))
    return false
  return losesToy(rankTogether([hero.value.rank, ...crew.value.map(c => c.facts.rank)]), wall.value)
})

const STICKERS: { id: PosterSticker, name: string }[] = [
  { id: 'discount', name: 'Скидка' },
  { id: 'price', name: 'Цена' },
  { id: 'text', name: 'Своё слово' },
  { id: 'none', name: 'Без наклейки' },
]
</script>

<template>
  <div class="sb-group">
    <h4>Цвет</h4>
    <div class="sb-colors" role="group" aria-label="Цвет">
      <button type="button" class="sb-pick" :aria-pressed="!look.bg" @click="look.bg = null">
        Сам
      </button>
      <button v-for="color in colors" :key="color.hex" type="button" class="sb-color" :class="{ 'sb-on': color.hex === wall }" :style="{ background: color.hex }" :aria-label="color.name" :aria-pressed="color.hex === look.bg" @click="look.bg = color.hex" />
    </div>
    <p v-if="fades" class="sb-warn">
      Игрушка сливается с этим цветом — лучше взять другой.
    </p>

    <h4>Наклейка «ух ты!»</h4>
    <div class="sb-stickers" role="group" aria-label="Наклейка «ух ты!»">
      <button v-for="s in STICKERS" :key="s.id" type="button" class="sb-pick" :aria-pressed="look.sticker === s.id" @click="look.sticker = s.id">
        {{ s.name }}
      </button>
    </div>
    <input v-if="look.sticker === 'text'" v-model="look.stickerText" class="sb-field" maxlength="9" placeholder="новинка" aria-label="Слово на наклейке">
    <p v-if="look.sticker === 'discount' && composed && !composed.card.sticker" class="sb-tip">
      Скидки от {{ POSTER_MIN_DISCOUNT }}% сейчас нет — наклейки не будет, пока она не появится.
    </p>
  </div>
</template>
