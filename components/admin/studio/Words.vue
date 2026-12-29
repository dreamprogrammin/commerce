<script setup lang="ts">
import type { PosterSticker } from '@/utils/bannerPoster'
import { useStudio } from '@/composables/admin/useBannerStudio'
import { POSTER_COLORS, POSTER_MIN_DISCOUNT, posterInk } from '@/utils/bannerPoster'
import { losesToy } from '@/utils/studio/colors'

/** Шаг 3: фраза, подпись, цвет и наклейка. */
const { subject, look, place, hero, composed } = useStudio()

// На слайде лежит белая шапка сайта: светлый фон её спрячет
const colors = computed(() => POSTER_COLORS.filter(c => place.value !== 'slide' || posterInk(c.hex) === 'light'))
const fades = computed(() => !!hero.value && !!composed.value && losesToy(hero.value.rank, composed.value.bg))

const STICKERS: { id: PosterSticker, name: string }[] = [
  { id: 'discount', name: 'Скидка' },
  { id: 'price', name: 'Цена' },
  { id: 'text', name: 'Своё слово' },
  { id: 'none', name: 'Без наклейки' },
]
</script>

<template>
  <Card class="py-0">
    <CardContent class="grid gap-4 p-4">
      <h2 class="font-semibold">
        Слова и цвет
      </h2>

      <div>
        <Label for="studio-phrase">Фраза</Label>
        <Textarea id="studio-phrase" v-model="look.phrase" rows="2" maxlength="40" placeholder="Гулять не надо" class="mt-1.5 resize-none" />
        <p class="mt-1 text-xs text-muted-foreground">
          2–5 слов. На строки фраза делится сама; Enter — поделить по-своему.
        </p>
      </div>

      <div>
        <Label for="studio-label">{{ subject?.about === 'product' ? 'Как назвать игрушку' : 'Подпись' }}</Label>
        <Input id="studio-label" v-model="look.label" maxlength="20" :placeholder="subject?.name ?? ''" class="mt-1.5" />
      </div>

      <fieldset>
        <legend class="mb-2 text-sm font-medium">
          Цвет
        </legend>
        <div class="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" :variant="look.bg ? 'outline' : 'default'" :aria-pressed="!look.bg" @click="look.bg = null">
            Сам
          </Button>
          <button
            v-for="color in colors"
            :key="color.hex"
            type="button"
            class="size-9 rounded-full ring-offset-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            :class="{ 'ring-2 ring-foreground': color.hex === composed?.bg }"
            :style="{ background: color.hex }"
            :aria-label="color.name"
            :aria-pressed="color.hex === look.bg"
            @click="look.bg = color.hex"
          />
        </div>
        <p v-if="fades" class="mt-2 text-sm text-amber-700">
          Игрушка сливается с этим цветом — лучше взять другой.
        </p>
      </fieldset>

      <fieldset>
        <legend class="mb-2 text-sm font-medium">
          Наклейка «ух ты!»
        </legend>
        <div class="flex flex-wrap gap-2">
          <Button
            v-for="s in STICKERS"
            :key="s.id"
            type="button"
            size="sm"
            :variant="look.sticker === s.id ? 'default' : 'outline'"
            :aria-pressed="look.sticker === s.id"
            @click="look.sticker = s.id"
          >
            {{ s.name }}
          </Button>
        </div>
        <Input v-if="look.sticker === 'text'" v-model="look.stickerText" maxlength="9" placeholder="новинка" aria-label="Слово на наклейке" class="mt-2 max-w-48" />
        <p v-if="look.sticker === 'discount' && composed && !composed.card.sticker" class="mt-2 text-sm text-muted-foreground">
          Скидки от {{ POSTER_MIN_DISCOUNT }}% сейчас нет — наклейки не будет, пока она не появится.
        </p>
      </fieldset>
    </CardContent>
  </Card>
</template>
