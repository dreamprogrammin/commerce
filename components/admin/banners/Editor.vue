<script setup lang="ts">
import type { BannerCardRow, PosterDesign, PosterSticker } from '@/utils/bannerPoster'
import { drawPosterCard, parsePosterDesign, POSTER_COLORS, POSTER_MIN_DISCOUNT, posterInk, refitPhrase } from '@/utils/bannerPoster'

/** Правка баннера: слова, цвет, наклейка. Размер букв подбирается сам. */
const props = defineProps<{ row: BannerCardRow, saving: boolean }>()
const emit = defineEmits<{
  save: [patch: { phrase: string, label: string | null, design: PosterDesign }]
  close: []
}>()

/** Открывается только у баннера с целым оформлением — см. страницу. */
const saved = parsePosterDesign(props.row.design)!
const look = props.row.placement === 'homepage_hero' ? 'hero' : 'card'

const [first = '', second = '', third = ''] = props.row.phrase.split('\n')
const form = reactive({
  first,
  second,
  third,
  label: props.row.label ?? '',
  bg: saved.bg,
  sticker: saved.sticker ?? 'discount',
  stickerText: saved.stickerText ?? '',
})

// На слайде лежит белая шапка сайта: светлый фон её спрячет
const colors = POSTER_COLORS.filter(c => look === 'card' || posterInk(c.hex) === 'light')
const stickers: { id: PosterSticker, name: string }[] = [
  { id: 'discount', name: 'Скидка' },
  { id: 'price', name: 'Цена' },
  { id: 'text', name: 'Своё слово' },
  { id: 'none', name: 'Без наклейки' },
]

/** У карточки бренда вместо названия стоит логотип — подпись там не видна. */
const hasLabel = look === 'hero' || !drawPosterCard(props.row)?.logo

const phrase = computed(() => [form.first.trim(), form.second.trim(), form.third.trim()].filter(Boolean).join('\n'))

// --- размер букв под фразу ---
const FONT = '800 100px "Onest Poster"'
const canvas = document.createElement('canvas').getContext('2d')!
const fontReady = ref(false)
document.fonts.load(FONT, 'Ухтышка').then(() => fontReady.value = true)

/** Самая длинная строка в долях размера букв; 0.028 — сжатие из Poster.vue. */
function widthOf(text: string): number {
  canvas.font = FONT
  return Math.max(...text.split('\n').map(line => canvas.measureText(line).width / 100 - 0.028 * line.length))
}

const design = computed<PosterDesign>(() => {
  const next = { ...saved, bg: form.bg, sticker: form.sticker, stickerText: form.stickerText.trim() || undefined }
  return fontReady.value && phrase.value && phrase.value !== props.row.phrase
    ? refitPhrase(next, look, widthOf(props.row.phrase), widthOf(phrase.value))
    : next
})

const card = computed(() => drawPosterCard({
  ...props.row,
  phrase: phrase.value,
  label: form.label.trim() || null,
  design: design.value as never,
}))

const noDiscount = computed(() => form.sticker === 'discount' && !card.value?.sticker)
const canSave = computed(() => !!phrase.value && fontReady.value && (form.sticker !== 'text' || !!form.stickerText.trim()))

function submit() {
  if (canSave.value)
    emit('save', { phrase: phrase.value, label: form.label.trim() || null, design: design.value })
}
</script>

<template>
  <Dialog :open="true" @update:open="(open) => { if (!open) emit('close') }">
    <DialogContent class="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>Изменить баннер</DialogTitle>
        <DialogDescription>
          Цена, скидка и число товаров подставляются из каталога сами.
        </DialogDescription>
      </DialogHeader>

      <div v-if="card" class="flex items-start gap-3">
        <AdminBannersPreview :card="card" :look="look" device="computer" class="min-w-0 flex-[2.4]" />
        <AdminBannersPreview :card="card" :look="look" device="phone" class="min-w-0 flex-1" />
      </div>

      <form id="banner-form" class="grid gap-4 sm:grid-cols-2" @submit.prevent="submit">
        <div>
          <Label for="banner-first">Фраза, первая строка</Label>
          <Input id="banner-first" v-model="form.first" maxlength="18" class="mt-1.5" />
        </div>
        <div>
          <Label for="banner-second">Вторая строка</Label>
          <Input id="banner-second" v-model="form.second" maxlength="18" class="mt-1.5" />
        </div>
        <div v-if="third">
          <Label for="banner-third">Третья строка</Label>
          <Input id="banner-third" v-model="form.third" maxlength="18" class="mt-1.5" />
        </div>
        <div v-if="hasLabel" :class="{ 'sm:col-span-2': !third }">
          <Label for="banner-label">{{ row.about === 'product' ? 'Название игрушки' : 'Подпись' }}</Label>
          <Input
            id="banner-label"
            v-model="form.label"
            maxlength="20"
            :placeholder="row.target_name ?? ''"
            class="mt-1.5"
          />
        </div>

        <p v-if="saved.stage" class="text-sm text-muted-foreground sm:col-span-2">
          Цвет и сцена — часть картинки: другие соберёт «Студия баннеров».
        </p>
        <fieldset v-else class="sm:col-span-2">
          <legend class="mb-2 text-sm font-medium">
            Цвет
          </legend>
          <div class="flex flex-wrap gap-2">
            <button
              v-for="color in colors"
              :key="color.hex"
              type="button"
              class="size-10 rounded-full ring-offset-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              :class="{ 'ring-2 ring-foreground': color.hex === form.bg }"
              :style="{ background: color.hex }"
              :aria-label="color.name"
              :aria-pressed="color.hex === form.bg"
              @click="form.bg = color.hex"
            />
          </div>
        </fieldset>

        <fieldset class="sm:col-span-2">
          <legend class="mb-2 text-sm font-medium">
            Наклейка «ух ты!»
          </legend>
          <div class="flex flex-wrap gap-2">
            <Button
              v-for="s in stickers"
              :key="s.id"
              type="button"
              size="sm"
              :variant="form.sticker === s.id ? 'default' : 'outline'"
              :aria-pressed="form.sticker === s.id"
              @click="form.sticker = s.id"
            >
              {{ s.name }}
            </Button>
          </div>
          <Input
            v-if="form.sticker === 'text'"
            v-model="form.stickerText"
            maxlength="9"
            placeholder="новинка"
            aria-label="Слово на наклейке"
            class="mt-2 max-w-48"
          />
          <p v-if="noDiscount" class="mt-2 text-sm text-muted-foreground">
            Скидки от {{ POSTER_MIN_DISCOUNT }}% сейчас нет — наклейки не будет, пока она не появится.
          </p>
        </fieldset>
      </form>

      <DialogFooter>
        <Button variant="outline" :disabled="saving" @click="emit('close')">
          Отмена
        </Button>
        <Button type="submit" form="banner-form" :disabled="!canSave || saving">
          {{ saving ? 'Сохраняем…' : 'Сохранить' }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
