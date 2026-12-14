<script setup lang="ts">
import type { VariantDraft, VariantMember } from '@/utils/productVariants'
import { ImagePlus, LoaderCircle, Plus, Sparkles, Trash2, Unlink, X } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { useSupabaseStorage } from '@/composables/menuItems/useSupabaseStorage'
import { BUCKET_NAME_PRODUCT } from '@/constants'
import { optimizeImageBeforeUpload } from '@/utils/imageOptimizer'
import { emptyVariantDraft } from '@/utils/productVariants'
import { plural } from '@/utils/restockOrder'

/**
 * «Варианты» над фото в форме товара (14.12.2026, utils/productVariants.ts).
 * Плитка — вариант: главное фото, цвет, остаток. Первая — этот товар; за ним
 * заведённые варианты группы (ссылки) и новые плитки, которые заведутся по
 * «Создать»/«Сохранить». «+ Вариант» — новая плитка: цвет, количество, свои фото.
 * Цена у всех общая — своей у варианта нет.
 */
export interface StripImage {
  id: string
  file: File
  previewUrl: string
  blurDataUrl?: string
}

const props = defineProps<{
  /** Главное фото этого товара — первое в галерее формы */
  currentPreview: string | null
  /** Заведённые варианты той же группы, кроме этого товара */
  members: VariantMember[]
  /** Количество у плиток: остаток на складе или сколько заказать поставщику */
  quantityMode: 'stock' | 'order'
  /** Количество у этого товара — в ленте, только когда оно не в форме (заказ поставщику) */
  showCurrentQuantity: boolean
  /** Количество новой плитки по умолчанию */
  defaultQuantity: number | ''
  /**
   * «Подтвердить варианты»: none — кнопки нет; ready — можно; writing —
   * Описатель пишет; done — текст в полях; changed — текст писан под другие цвета
   */
  confirm: 'none' | 'ready' | 'writing' | 'done' | 'changed'
  /** Почему Описатель не написал — с кнопкой «Написать заново» */
  confirmError?: string | null
  /** Что подписать под «Создать»/«Сохранить» */
  saveWord: string
  /** Этот товар сохранён: у заведённых плиток есть «Убрать из группы» */
  saved: boolean
  /** Правка: фото этого товара новому варианту не копируются — своё обязательно */
  ownPhotoRequired?: boolean
}>()

const emit = defineEmits<{
  (e: 'confirm'): void
  (e: 'ungroup', member: VariantMember): void
}>()

const drafts = defineModel<VariantDraft<StripImage>[]>('drafts', { required: true })
const currentColor = defineModel<string>('color', { required: true })
const currentQuantity = defineModel<number | ''>('quantity', { default: '' })
/** «Применить ко всем вариантам»: общие поля по «Сохранить» — и заведённым вариантам группы */
const applyAll = defineModel<boolean>('applyAll', { default: false })

const { getVariantUrl } = useSupabaseStorage()
const supabase = useSupabaseClient()

/** Какая плитка открыта: 'current' или ключ новой */
const selected = ref<'current' | number | null>(null)
/*
 * Админка рендерится на сервере: лента видна раньше, чем страница ожила, и
 * нажатие «+ Вариант» в эти мгновения пропадало — ни плитки, ни панели
 * (14.12.2026). До гидрации плитки выключены: нажать «мимо» нельзя.
 */
const ready = ref(false)
onMounted(() => {
  ready.value = true
})
const selectedDraft = computed(() => typeof selected.value === 'number' ? drafts.value.find(d => d.key === selected.value) ?? null : null)
const grouped = computed(() => props.members.length > 0 || drafts.value.length > 0)
const qtyWord = computed(() => props.quantityMode === 'order' ? 'В заказ' : 'Остаток')

/** Цвета сайта — подсказкой в поле цвета; своё слово тоже можно */
const siteColors = ref<string[]>([])
onMounted(async () => {
  const { data } = await supabase.from('attributes').select('attribute_options(value)').eq('slug', 'color').maybeSingle()
  siteColors.value = ((data as { attribute_options?: { value: string }[] } | null)?.attribute_options ?? []).map(o => o.value)
})

function add() {
  const d = emptyVariantDraft<StripImage>(props.defaultQuantity)
  drafts.value = [...drafts.value, d]
  selected.value = d.key
  if (!currentColor.value.trim())
    // Группа появилась — у этого товара тоже нужен цвет: открываем его плитку первой
    selected.value = 'current'
}

function removeDraft(key: number) {
  const d = drafts.value.find(x => x.key === key)
  d?.images.forEach(i => URL.revokeObjectURL(i.previewUrl))
  drafts.value = drafts.value.filter(x => x.key !== key)
  if (selected.value === key)
    selected.value = null
}

const fileInput = ref<HTMLInputElement | null>(null)
const processing = ref(false)
async function onFiles(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? []).filter(f => f.type.startsWith('image/'))
  input.value = ''
  const d = selectedDraft.value
  if (!d || !files.length)
    return
  processing.value = true
  try {
    const images = await Promise.all(files.map(async (file): Promise<StripImage> => {
      const id = `variant-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
      try {
        const r = await optimizeImageBeforeUpload(file)
        return { id, file: r.file, previewUrl: URL.createObjectURL(r.file), blurDataUrl: r.blurPlaceholder }
      }
      catch {
        return { id, file, previewUrl: URL.createObjectURL(file) }
      }
    }))
    d.images = [...d.images, ...images]
  }
  catch {
    toast.error('Фото не обработались — попробуйте ещё раз')
  }
  finally {
    processing.value = false
  }
}

function removeImage(d: VariantDraft<StripImage>, id: string) {
  const img = d.images.find(i => i.id === id)
  if (img)
    URL.revokeObjectURL(img.previewUrl)
  d.images = d.images.filter(i => i.id !== id)
}

/** Сделать фото главным — первым: его миниатюру и покажет сайт */
function makeMain(d: VariantDraft<StripImage>, id: string) {
  const img = d.images.find(i => i.id === id)
  if (img)
    d.images = [img, ...d.images.filter(i => i.id !== id)]
}

function ungroup(m: VariantMember) {
  // eslint-disable-next-line no-alert
  if (confirm(`Убрать «${m.colorName || m.name}» из группы? Товар останется на сайте отдельной карточкой, без выбора цвета.`))
    emit('ungroup', m)
}

const draftLabel = (d: VariantDraft) => d.color.trim() || 'Цвет?'
const newCount = computed(() => drafts.value.length)
const qtyText = (q: number | '') => q === '' ? '' : `${q}\u00A0шт.`
/** Сколько всего в заказ поставщику — у вариантов из поста; число не отрывается от слова */
const orderTotal = computed(() => [currentQuantity.value, ...drafts.value.map(d => d.quantity)].reduce<number>((s, q) => s + (Number(q) || 0), 0))
</script>

<template>
  <div class="space-y-3 rounded-xl border border-dashed p-3" data-testid="variants-strip">
    <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <p class="text-sm font-semibold">
        Варианты
      </p>
      <p class="text-xs text-muted-foreground">
        {{ grouped ? 'Цена у всех общая; фото, цвет и остаток — свои' : 'Другой цвет или вид — «+ Вариант»: заведётся отдельной карточкой с выбором цвета на сайте' }}
      </p>
    </div>

    <ul class="flex gap-2 overflow-x-auto pb-1" data-testid="variant-tiles">
      <!-- Этот товар -->
      <li class="shrink-0">
        <button
          type="button"
          class="variant-tile"
          :disabled="!ready"
          :class="{ 'variant-tile--on': selected === 'current' }"
          :aria-pressed="selected === 'current'"
          data-testid="variant-tile"
          data-kind="current"
          @click="selected = selected === 'current' ? null : 'current'"
        >
          <img v-if="currentPreview" :src="currentPreview" alt="" class="variant-tile__img">
          <span v-else class="variant-tile__img variant-tile__empty">Фото</span>
          <span class="variant-tile__label" :class="{ 'text-destructive': grouped && !currentColor.trim() }">{{ currentColor.trim() || (grouped ? 'Цвет?' : 'Этот товар') }}</span>
          <span v-if="grouped && showCurrentQuantity" class="variant-tile__qty">{{ qtyText(currentQuantity) }}</span>
        </button>
      </li>
      <!-- Заведённые варианты группы -->
      <li v-for="m in members" :key="m.id" class="relative shrink-0">
        <NuxtLink :to="`/admin/products/${m.id}`" class="variant-tile" :title="m.name" data-testid="variant-tile" data-kind="member">
          <ProgressiveImage
            v-if="m.imageUrl"
            :src="getVariantUrl(BUCKET_NAME_PRODUCT, m.imageUrl, 'sm')"
            :alt="m.colorName || m.name"
            :blur-data-url="m.blur"
            aspect-ratio="square"
            object-fit="cover"
            placeholder-type="lqip"
            class="variant-tile__img"
          />
          <span v-else class="variant-tile__img variant-tile__empty">Нет фото</span>
          <span class="variant-tile__label">{{ m.colorName || m.name }}</span>
          <span class="variant-tile__qty" :class="{ 'text-destructive': m.stock <= 0 }">{{ m.stock }} шт.{{ m.isActive ? '' : ' · скрыт' }}</span>
        </NuxtLink>
        <button
          v-if="saved"
          type="button"
          class="absolute -right-1 -top-1 flex size-6 items-center justify-center rounded-full border bg-background text-muted-foreground shadow-sm hover:text-destructive"
          :aria-label="`Убрать «${m.colorName || m.name}» из группы`"
          :title="`Убрать «${m.colorName || m.name}» из группы`"
          data-testid="variant-ungroup"
          @click="ungroup(m)"
        >
          <Unlink class="size-3.5" />
        </button>
      </li>
      <!-- Новые плитки -->
      <li v-for="d in drafts" :key="d.key" class="shrink-0">
        <button
          type="button"
          class="variant-tile variant-tile--new"
          :class="{ 'variant-tile--on': selected === d.key }"
          :aria-pressed="selected === d.key"
          data-testid="variant-tile"
          data-kind="draft"
          @click="selected = selected === d.key ? null : d.key"
        >
          <img v-if="d.images[0]" :src="d.images[0].previewUrl" alt="" class="variant-tile__img">
          <span v-else-if="currentPreview" class="variant-tile__img relative">
            <img :src="currentPreview" alt="" class="size-full object-cover opacity-40">
            <ImagePlus class="absolute inset-0 m-auto size-5 text-foreground/70" />
          </span>
          <span v-else class="variant-tile__img variant-tile__empty"><ImagePlus class="size-5" /></span>
          <span class="variant-tile__label" :class="{ 'text-destructive': !d.color.trim() }">{{ draftLabel(d) }}</span>
          <span class="variant-tile__qty">{{ ['новый', qtyText(d.quantity)].filter(Boolean).join(' · ') }}</span>
        </button>
      </li>
      <li class="shrink-0">
        <button type="button" class="variant-tile variant-tile--add" :disabled="!ready" data-testid="variant-add" @click="add">
          <span class="variant-tile__img variant-tile__empty"><Plus class="size-5" /></span>
          <span class="variant-tile__label">Вариант</span>
        </button>
      </li>
    </ul>

    <!-- Этот товар: его цвет (и количество, если оно не в форме) -->
    <div v-if="selected === 'current'" class="flex flex-wrap items-end gap-3 rounded-lg bg-muted/40 p-3" data-testid="variant-panel" data-kind="current">
      <label class="grid min-w-40 flex-1 gap-1 text-sm">
        <span>Цвет или вид этого товара</span>
        <Input v-model="currentColor" list="variant-site-colors" placeholder="Например, красный" data-testid="variant-color" />
      </label>
      <label v-if="showCurrentQuantity" class="grid w-28 gap-1 text-sm">
        <span>{{ qtyWord }}, шт.</span>
        <Input v-model.number="currentQuantity" type="number" inputmode="numeric" min="1" data-testid="variant-qty" />
      </label>
      <p class="basis-full text-xs text-muted-foreground">
        Фото этого товара — в галерее ниже; первое станет его миниатюрой у покупателя.
      </p>
    </div>

    <!-- Новый вариант -->
    <div v-else-if="selectedDraft" class="space-y-3 rounded-lg bg-muted/40 p-3" data-testid="variant-panel" data-kind="draft">
      <div class="flex flex-wrap items-end gap-3">
        <label class="grid min-w-40 flex-1 gap-1 text-sm">
          <span>Цвет или вид</span>
          <Input v-model="selectedDraft.color" list="variant-site-colors" placeholder="Например, синий" data-testid="variant-color" />
        </label>
        <label class="grid w-28 gap-1 text-sm">
          <span>{{ qtyWord }}, шт.</span>
          <Input v-model.number="selectedDraft.quantity" type="number" inputmode="numeric" min="1" data-testid="variant-qty" />
        </label>
        <Button type="button" variant="ghost" size="sm" class="text-destructive" data-testid="variant-remove" @click="removeDraft(selectedDraft.key)">
          <Trash2 class="mr-1 size-4" />
          Убрать
        </Button>
      </div>
      <div class="flex flex-wrap items-center gap-2" data-testid="variant-photos">
        <div v-for="(img, i) in selectedDraft.images" :key="img.id" class="relative">
          <button
            type="button"
            class="block size-16 overflow-hidden rounded-md border-2"
            :class="i === 0 ? 'border-primary' : 'border-transparent'"
            :title="i === 0 ? 'Главное фото' : 'Сделать главным'"
            :aria-label="i === 0 ? 'Главное фото' : 'Сделать главным'"
            @click="makeMain(selectedDraft, img.id)"
          >
            <img :src="img.previewUrl" alt="" class="size-full object-cover">
          </button>
          <button
            type="button"
            class="absolute -right-1 -top-1 flex size-5 items-center justify-center rounded-full bg-background shadow"
            aria-label="Убрать фото"
            @click="removeImage(selectedDraft, img.id)"
          >
            <X class="size-3" />
          </button>
        </div>
        <Button type="button" variant="outline" size="sm" :disabled="processing" data-testid="variant-photo-add" @click="fileInput?.click()">
          <LoaderCircle v-if="processing" class="mr-1 size-4 animate-spin" />
          <ImagePlus v-else class="mr-1 size-4" />
          Фото варианта
        </Button>
        <input ref="fileInput" type="file" accept="image/*" multiple class="hidden" data-testid="variant-photo-input" @change="onFiles">
      </div>
      <p class="text-xs text-muted-foreground">
        {{ selectedDraft.images.length ? 'Первое фото — главное: его миниатюру увидит покупатель. Нажмите на фото, чтобы сделать главным.'
          : ownPhotoRequired ? 'Добавьте фото этого цвета — без него вариант не сохранится: покупатель выбирает цвет по миниатюре.'
            : 'Своих фото нет — возьмутся фото этого товара. Добавьте своё, чтобы покупатель видел нужный цвет.' }}
      </p>
    </div>

    <datalist id="variant-site-colors">
      <option v-for="c in siteColors" :key="c" :value="c" />
    </datalist>

    <p v-if="quantityMode === 'order' && newCount" class="text-sm" data-testid="variants-total">
      В заказ поставщику — {{ newCount + 1 }}&nbsp;{{ plural(newCount + 1, 'вариант', 'варианта', 'вариантов') }}, всего {{ orderTotal }}&nbsp;шт. До приёмки варианты скрыты с сайта.
    </p>

    <label v-if="saved && members.length" class="flex items-start gap-2 text-sm" data-testid="variants-apply-all">
      <Checkbox v-model="applyAll" class="mt-0.5" />
      <span>
        Применить ко всем вариантам
        <span class="block text-xs text-muted-foreground">По «{{ saveWord }}» описание, цена, раздел, бренд, возраст и SEO уйдут и {{ members.length }}&nbsp;{{ plural(members.length, 'заведённому варианту', 'заведённым вариантам', 'заведённым вариантам') }}. Название, цвет, остаток и фото у каждого свои.</span>
      </span>
    </label>

    <div v-if="confirm !== 'none' && newCount" class="space-y-1" data-testid="variants-confirm-row">
      <div class="flex flex-wrap items-center gap-2">
        <Button
          v-if="confirm === 'ready' || confirm === 'changed'"
          type="button"
          size="sm"
          :variant="confirm === 'changed' ? 'outline' : 'default'"
          data-testid="variants-confirm"
          @click="emit('confirm')"
        >
          <Sparkles class="mr-1 size-4" />
          <template v-if="confirm === 'changed'">
            Переписать с новыми цветами
          </template>
          <template v-else-if="confirmError">
            Написать заново
          </template>
          <template v-else>
            Подтвердить {{ newCount + 1 }}&nbsp;{{ plural(newCount + 1, 'вариант', 'варианта', 'вариантов') }}
          </template>
        </Button>
        <LoaderCircle v-else-if="confirm === 'writing'" class="size-4 animate-spin text-muted-foreground" />
        <span class="text-xs text-muted-foreground" data-testid="variants-confirm-note">
          {{ confirm === 'ready' ? 'Описатель сразу напишет один текст на всю группу — он ляжет в поля ниже'
            : confirm === 'writing' ? 'Описатель пишет текст на группу…'
              : confirm === 'changed' ? 'Цвета поменялись после текста — текст в полях писан под прежние. Сам он не перепишется'
                : `Текст Описателя — в полях ниже. «${saveWord}» — и он уйдёт всем вариантам` }}
        </span>
      </div>
      <p v-if="confirmError && confirm !== 'writing'" class="text-sm text-destructive" data-testid="variants-confirm-error">
        {{ confirmError }}
      </p>
    </div>
  </div>
</template>

<style scoped>
.variant-tile {
  display: flex;
  width: 5.5rem;
  flex-direction: column;
  align-items: stretch;
  gap: 0.25rem;
  border-radius: 0.75rem;
  border: 2px solid transparent;
  padding: 0.25rem;
  text-align: left;
}
/* :hover не перебивает выделение: под курсором выбранная плитка оставалась серой */
.variant-tile:not(.variant-tile--on):hover {
  border-color: var(--border);
}
.variant-tile--on {
  border-color: var(--primary);
}
/* До гидрации — выключена (ready): вид тот же, курсор «подождите» */
.variant-tile:disabled {
  cursor: progress;
}
.variant-tile--new .variant-tile__img {
  outline: 1px dashed var(--muted-foreground);
}
.variant-tile__img {
  display: flex;
  aspect-ratio: 1;
  width: 100%;
  overflow: hidden;
  border-radius: 0.5rem;
  object-fit: cover;
  background: var(--muted);
}
.variant-tile__empty {
  align-items: center;
  justify-content: center;
  font-size: 0.75rem;
  color: var(--muted-foreground);
}
.variant-tile__label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.75rem;
  font-weight: 500;
}
.variant-tile__qty {
  font-size: 0.6875rem;
  color: var(--muted-foreground);
}
</style>
