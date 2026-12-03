<script setup lang="ts">
import type { GeneratedBrandSeo } from '@/composables/admin/useBrandSeoGenerator'
import type { BrandInsert, BrandPageLayout, BrandUpdate, Database, ProductLine } from '@/types'
import type { BrandMetaProduct } from '@/utils/brandMeta'
import { computed, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import { useBrandSeoGenerator } from '@/composables/admin/useBrandSeoGenerator'
import { useSupabaseStorage } from '@/composables/menuItems/useSupabaseStorage'
import { BRANDS_KEPT_INDEXABLE_WITHOUT_PRODUCTS, BUCKET_NAME_BRANDS } from '@/constants'
import { emptyBrandAlternatives } from '@/constants/brandStaticText'
import { brandHeadingWord, findTopRootSlug } from '@/utils/brandHeading'
import { composeBrandDescription, composeBrandTitle } from '@/utils/brandMeta'
import { formatFileSize, optimizeImageBeforeUpload } from '@/utils/imageOptimizer'
import { slugify } from '@/utils/slugify'

const props = defineProps<{
  initialData?: BrandInsert | BrandUpdate | null
  initialName?: string // Для автозаполнения из комбобокса
}>()

const emit = defineEmits<{
  (e: 'submit', payload: { data: BrandInsert | BrandUpdate, file: File | null }): void
}>()

const { getVariantUrl } = useSupabaseStorage()
const supabase = useSupabaseClient<Database>()

// Парсим page_layout из initialData
const initialLayout = (props.initialData as any)?.page_layout as BrandPageLayout | null

const startName = props.initialName || props.initialData?.name || ''
const formData = ref<Partial<BrandInsert | BrandUpdate>>({
  name: startName,
  // Название из формы товара — и слаг по нему сразу: наблюдатель ниже ловит только правку названия
  slug: props.initialData?.slug || slugify(startName),
  description: props.initialData?.description || null,
  logo_url: props.initialData?.logo_url || null,
  is_custom_page: (props.initialData as any)?.is_custom_page || false,
  page_layout: props.initialData ? (props.initialData as any).page_layout : null,
  // SEO поля
  meta_title: props.initialData?.meta_title || null,
  seo_h1: props.initialData?.seo_h1 || null,
  seo_description: props.initialData?.seo_description || null,
  seo_keywords: props.initialData?.seo_keywords || null,
})

const newLogoFile = ref<File | null>(null)
const logoPreviewUrl = ref<string | null>(null)
const isSlugManuallyEdited = ref(false)
const isProcessingLogo = ref(false)

// --- Custom Landing Page ---
const brandProductLines = ref<ProductLine[]>([])
const selectedLineIds = ref<string[]>(initialLayout?.featuredLineIds || [])

// Загружаем линейки бренда при включении кастомной страницы
watch(() => formData.value.is_custom_page, async (isCustom) => {
  if (isCustom && props.initialData && 'id' in props.initialData && props.initialData.id) {
    await loadBrandProductLines((props.initialData as any).id)
  }
}, { immediate: true })

async function loadBrandProductLines(brandId: string) {
  const { data } = await supabase
    .from('product_lines')
    .select('*')
    .eq('brand_id', brandId)
    .order('name', { ascending: true })
  if (data) {
    brandProductLines.value = data as ProductLine[]
  }
}

function toggleLineSelection(lineId: string) {
  const idx = selectedLineIds.value.indexOf(lineId)
  if (idx >= 0) {
    selectedLineIds.value.splice(idx, 1)
  }
  else {
    selectedLineIds.value.push(lineId)
  }
}

// Автоматическая генерация slug при изменении названия
watch(() => formData.value.name, (newName) => {
  // Генерируем slug только если не был изменён вручную
  if (newName && !isSlugManuallyEdited.value) {
    formData.value.slug = slugify(newName)
  }
})

// Функция для отметки ручного изменения slug
function onSlugInput() {
  isSlugManuallyEdited.value = true
}

async function handleFileChange(event: Event) {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0] || null

  if (!file) {
    newLogoFile.value = null
    logoPreviewUrl.value = null
    return
  }

  isProcessingLogo.value = true
  try {
    const result = await optimizeImageBeforeUpload(file)
    newLogoFile.value = result.file
    logoPreviewUrl.value = URL.createObjectURL(result.file)
    toast.success('Логотип оптимизирован', {
      description: `${formatFileSize(result.originalSize)} → ${formatFileSize(result.optimizedSize)} (↓${result.savings.toFixed(0)}%)`,
    })
  }
  catch {
    // fallback на оригинал
    newLogoFile.value = file
    logoPreviewUrl.value = URL.createObjectURL(file)
  }
  finally {
    isProcessingLogo.value = false
  }
}

function handleSubmit() {
  if (!formData.value.name || !formData.value.slug) {
    toast.error('Название и Слаг - обязательные поля')
    return
  }

  // Обновляем page_layout с выбранными линейками
  if (formData.value.is_custom_page) {
    const currentLayout: BrandPageLayout = { featuredLineIds: selectedLineIds.value }
    formData.value.page_layout = currentLayout as any
  }

  emit('submit', {
    data: formData.value as BrandInsert | BrandUpdate,
    file: newLogoFile.value,
  })
}

const descriptionValue = computed({
  get: () => formData.value.description ?? '',
  set: (value: string) => {
    formData.value.description = value === '' ? null : value
  },
})

// --- SEO ПОЛЯ ---

/*
 * Заголовок и H1 заводятся здесь, потому что заполнить их было НЕЧЕМ.
 *
 * В таблице `brands` под SEO отведено двадцать с лишним колонок, а форма
 * показывала две: `seo_description` и `seo_keywords`. Результат на 2 сентября
 * 2026 — `meta_title` и `seo_h1` пусты у всех 32 брендов, и каждая страница
 * бренда отдавала один и тот же шаблонный заголовок «X - Купить товары бренда
 * в Алматы | Ухтышка», а H1 был голым названием. По Search Console страницы
 * брендов дают 20 кликов из 70 по сайту при 1550 показах — то есть заголовок
 * тут решает больше, чем где-либо ещё.
 *
 * Остальные пустующие колонки (`og_*`, `canonical_url`, `meta_keywords`,
 * `seo_text`, `meta_description`) сюда НЕ вынесены намеренно: страница их либо
 * не читает вовсе, либо читает дублирующее поле, которое уже есть в форме
 * (`meta_description` — тот же смысл, что у «SEO описания» ниже). Плодить в
 * админке поля, ни на что не влияющие, — это как раз то, из-за чего никто и
 * не понимал, какое заполнять.
 */
const metaTitleValue = computed({
  get: () => formData.value.meta_title ?? '',
  set: (value: string) => {
    formData.value.meta_title = value === '' ? null : value
  },
})

const seoH1Value = computed({
  get: () => formData.value.seo_h1 ?? '',
  set: (value: string) => {
    formData.value.seo_h1 = value === '' ? null : value
  },
})

/*
 * Предпросмотр выдачи — теми же функциями, что страница бренда
 * (`utils/brandMeta.ts`), и на её же данных: активные товары бренда и дерево
 * разделов. Своя версия здесь уже дважды расходилась со страницей: до
 * 22 октября 2026 предпросмотр писал «X - Купить товары бренда в Алматы» при
 * странице «Игрушки X — купить в Алматы с доставкой», а описанием показывал
 * «SEO описание» или сырую вёрстку «Описания» — страница же с товарами
 * собирает описание из товаров.
 */
/** id сохранённого бренда; у нового его нет. Им же пользуется генерация SEO ниже. */
const brandId = computed(
  () => (props.initialData as any)?.id as string | undefined,
)
const previewProducts = ref<(BrandMetaProduct & { category_id: string | null })[]>([])
const previewCategories = ref<{ id: string, parent_id: string | null, slug: string | null }[]>([])
/** null — не загрузилось: тогда, как и страница, не считаем бренд пустым. */
const previewHasProducts = ref<boolean | null>(null)
const previewLoading = ref(false)

async function loadPreviewData(id: string) {
  previewLoading.value = true
  const [products, categories] = await Promise.all([
    supabase
      .from('products')
      .select('price, final_price, stock_quantity, category_id, product_lines(name)')
      .eq('brand_id', id)
      .eq('is_active', true),
    supabase.from('categories').select('id, parent_id, slug'),
  ])
  previewLoading.value = false
  if (products.error) {
    console.error('Предпросмотр: не удалось загрузить товары бренда', products.error)
    return
  }
  previewProducts.value = (products.data ?? []).map((p: any) => ({
    price: p.price,
    final_price: p.final_price,
    stock_quantity: p.stock_quantity,
    category_id: p.category_id,
    lineName: p.product_lines?.name ?? null,
  }))
  previewCategories.value = categories.data ?? []
  previewHasProducts.value = previewProducts.value.length > 0
}

watch(brandId, (id) => {
  if (id)
    loadPreviewData(id)
  else
    previewHasProducts.value = false // новый бренд — товаров у него ещё нет
}, { immediate: true })

const previewWord = computed(() =>
  brandHeadingWord(findTopRootSlug(previewProducts.value, previewCategories.value)))

/** Заголовок, который реально уйдёт в выдачу. */
const effectiveTitle = computed(() => composeBrandTitle({
  brandName: formData.value.name || 'Бренд',
  word: previewWord.value,
  metaTitle: metaTitleValue.value,
  seoTitle: (props.initialData as any)?.seo_title ?? null,
}))

/** Описание, которое реально уйдёт в выдачу. */
const effectiveDescription = computed(() => composeBrandDescription({
  brandName: formData.value.name || 'Бренд',
  word: previewWord.value,
  products: previewProducts.value,
  hasProducts: previewHasProducts.value,
  alternatives: emptyBrandAlternatives(formData.value.slug),
  metaDescription: (props.initialData as any)?.meta_description ?? null,
  seoDescription: formData.value.seo_description,
  description: formData.value.description,
}))

/** Пустой бренд закрыт от поиска, кроме нескольких оставленных ради спроса. */
const previewClosedFromSearch = computed(() =>
  previewHasProducts.value === false
  && !BRANDS_KEPT_INDEXABLE_WITHOUT_PRODUCTS.includes(formData.value.slug ?? ''))

const seoDescriptionValue = computed({
  get: () => formData.value.seo_description ?? '',
  set: (value: string) => {
    formData.value.seo_description = value === '' ? null : value
  },
})

const seoKeywordsString = computed({
  get: () => formData.value.seo_keywords?.join(', ') ?? '',
  set: (value: string) => {
    const keywords = value
      .split(',')
      .map(k => k.trim())
      .filter(k => k.length > 0)
    formData.value.seo_keywords = keywords.length > 0 ? keywords : null
  },
})

/*
 * Генерация SEO-полей моделью.
 *
 * Кнопка есть только у сохранённого бренда: тексты пишутся по фактам —
 * сколько у бренда товаров, в каких категориях, по какой цене, — а у ещё не
 * созданного бренда этих фактов нет.
 *
 * Сгенерированное НЕ сохраняется само: поля заполняются в форме, человек
 * читает, правит и жмёт «Сохранить». Это не осторожность ради осторожности —
 * модель пишет заголовок, который увидит покупатель в выдаче.
 *
 * `brandId` объявлен выше, у предпросмотра.
 */

const { generate, isGenerating } = useBrandSeoGenerator()

/*
 * Сгенерированное показываем в предпросмотре, а не подставляем сразу.
 *
 * Так человек видит, что именно уедет в выдачу, ДО того как это затрёт
 * заполненные поля, и заодно читает замечания о длине. Диалог здесь вместо
 * `confirm()` не из вкуса: подтверждение вслепую («заменить поля?») не даёт
 * увидеть текст, ради которого всё и затевалось.
 */
const preview = ref<GeneratedBrandSeo | null>(null)
const isPreviewOpen = ref(false)

async function handleGenerateSeo() {
  const id = brandId.value
  if (!id)
    return

  const result = await generate([id])

  if ('error' in result) {
    toast.error('Не удалось сгенерировать', { description: result.error })
    return
  }

  const item = result.brands[0]
  if (!item) {
    toast.error('Модель не вернула текст для этого бренда')
    return
  }

  preview.value = item
  isPreviewOpen.value = true
}

function applyPreview() {
  const item = preview.value
  if (!item)
    return

  metaTitleValue.value = item.meta_title
  seoH1Value.value = item.seo_h1
  seoDescriptionValue.value = item.seo_description

  // Текст «О бренде» приходит только у брендов, у которых его ещё нет:
  // написанное руками функция намеренно не отдаёт, чтобы нечего было затереть.
  if (item.description && !descriptionValue.value.trim())
    descriptionValue.value = item.description

  isPreviewOpen.value = false
  toast.success('Подставлено в форму — проверьте и сохраните')
}

const displayLogoUrl = computed(() => {
  if (logoPreviewUrl.value) {
    return logoPreviewUrl.value
  }

  const logoUrl = formData.value.logo_url
  if (logoUrl && typeof logoUrl === 'string') {
    return getVariantUrl(BUCKET_NAME_BRANDS, logoUrl, 'sm')
  }

  return null
})

// Очистка preview URL при размонтировании
onBeforeUnmount(() => {
  if (logoPreviewUrl.value) {
    URL.revokeObjectURL(logoPreviewUrl.value)
  }
})
</script>

<template>
  <form class="space-y-4" @submit.prevent="handleSubmit">
    <div>
      <Label for="brand-name">Название бренда *</Label>
      <Input id="brand-name" v-model="formData.name" placeholder="Например: L.O.L. Surprise" />
    </div>

    <div>
      <Label for="brand-slug">Слаг (URL) *</Label>
      <Input id="brand-slug" v-model="formData.slug" @input="onSlugInput" />
    </div>

    <div>
      <Label for="brand-description">Описание</Label>
      <Textarea id="brand-description" v-model="descriptionValue" />
    </div>

    <!-- 👇 Логотип с оптимизацией через getImageUrl -->
    <div class="space-y-2 pt-4">
      <Label>
        Логотип
        <span v-if="isProcessingLogo" class="text-xs text-muted-foreground ml-2">
          💾 Обработка...
        </span>
      </Label>
      <div v-if="displayLogoUrl" class="flex items-center gap-3 mb-2">
        <img
          :src="displayLogoUrl"
          alt="Логотип бренда"
          class="w-12 h-12 object-contain border rounded bg-muted"
          loading="lazy"
          @error="($event.target as HTMLImageElement).src = '/images/placeholder.svg'"
        >
        <p class="text-sm text-muted-foreground">
          {{ newLogoFile ? 'Новый логотип (будет загружен)' : 'Текущий логотип' }}
        </p>
      </div>
      <Input type="file" accept="image/*" :disabled="isProcessingLogo" @change="handleFileChange" />
    </div>

    <!-- 🔍 SEO секция -->
    <div class="space-y-4 pt-6 border-t">
      <!-- С переносом: на телефоне кнопки уходят на вторую строку. Без него «Сгенерировать» на странице бренда
           уезжала за правый край, а в окне формы товара строка распирала окно шире экрана (24.11.2026) -->
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h3 class="font-semibold flex items-center gap-2">
          <Icon name="lucide:search" class="w-4 h-4" />
          SEO оптимизация
        </h3>

        <AdminAiPromptButton
          class="ml-auto"
          kind="brand"
          :data="{ name: formData.name, description: formData.description }"
          :knowledge="{ id: brandId }"
        />

        <Button
          v-if="brandId"
          type="button"
          variant="outline"
          size="sm"
          :disabled="isGenerating"
          @click="handleGenerateSeo"
        >
          <Icon
            :name="isGenerating ? 'lucide:loader-circle' : 'lucide:sparkles'"
            class="w-4 h-4 mr-1.5"
            :class="{ 'animate-spin': isGenerating }"
          />
          {{ isGenerating ? 'Пишем…' : 'Сгенерировать' }}
        </Button>
      </div>

      <div>
        <div class="flex items-center justify-between">
          <Label for="meta-title">Заголовок страницы (title)</Label>
          <span
            class="text-xs"
            :class="effectiveTitle.length > 60 ? 'text-destructive' : effectiveTitle.length > 55 ? 'text-amber-500' : 'text-muted-foreground'"
          >
            {{ effectiveTitle.length }}/60
          </span>
        </div>
        <Input
          id="meta-title"
          v-model="metaTitleValue"
          placeholder="Конструкторы LEGO — купить в Алматы | Ухтышка"
        />
        <p class="text-xs text-muted-foreground mt-1">
          Строка, которую видно в Google. Пусто — сайт соберёт её сам из раздела
          и названия бренда, как в предпросмотре ниже. Google обрезает примерно
          на 60 знаках.
        </p>
      </div>

      <div>
        <Label for="seo-h1">Заголовок на странице (H1)</Label>
        <Input
          id="seo-h1"
          v-model="seoH1Value"
          placeholder="Конструкторы LEGO"
        />
        <p class="text-xs text-muted-foreground mt-1">
          Крупный заголовок вверху страницы бренда. Пусто — покажем название
          бренда, как сейчас.
        </p>
      </div>

      <div>
        <div class="flex items-center justify-between">
          <Label for="seo-description">SEO описание</Label>
          <span
            class="text-xs"
            :class="seoDescriptionValue.length > 160 ? 'text-destructive' : seoDescriptionValue.length > 120 ? 'text-amber-500' : 'text-muted-foreground'"
          >
            {{ seoDescriptionValue.length }}/160
          </span>
        </div>
        <Textarea
          id="seo-description"
          v-model="seoDescriptionValue"
          rows="3"
          placeholder="Товары бренда L.O.L. Surprise в Алматы. Оригинальная продукция с доставкой по Казахстану."
        />
        <p v-if="formData.is_custom_page" class="text-xs text-muted-foreground mt-1">
          Текст под заголовком брендовой страницы. В описание для Google не
          идёт — его сайт собирает из товаров бренда, см. предпросмотр ниже.
        </p>
        <p v-else class="text-xs text-muted-foreground mt-1">
          На обычной странице бренда не показывается и в описание для Google не
          идёт — его сайт собирает из товаров бренда, см. предпросмотр ниже.
          Нужно только для брендовой страницы-лендинга.
        </p>
      </div>

      <div>
        <Label for="seo-keywords">Ключевые слова</Label>
        <Input
          id="seo-keywords"
          v-model="seoKeywordsString"
          placeholder="L.O.L. Surprise, куклы, игрушки для девочек, купить в Алматы"
        />
        <p class="text-xs text-muted-foreground mt-1">
          Через запятую. Google ключевые слова не учитывает — можно не заполнять.
        </p>
      </div>

      <!-- Предпросмотр в Google -->
      <div v-if="formData.name" class="p-3 bg-muted/50 rounded-lg space-y-1">
        <p class="text-xs text-muted-foreground mb-2">
          Предпросмотр в Google — так соберёт страница бренда:
        </p>
        <p class="text-blue-600 text-sm hover:underline cursor-pointer truncate">
          {{ effectiveTitle }}
        </p>
        <p class="text-green-700 text-xs">
          uhti.kz › brand › {{ formData.slug || '...' }}
        </p>
        <p class="text-xs text-muted-foreground line-clamp-2">
          {{ previewLoading ? 'Считаем по товарам бренда…' : effectiveDescription }}
        </p>
        <p v-if="previewHasProducts === false" class="text-xs text-amber-600">
          У бренда пока нет активных товаров{{ previewClosedFromSearch ? ' — страница закрыта от поиска' : '' }}.
          Заголовок и описание станут такими, как у брендов с товарами, когда товары привяжут.
        </p>
      </div>
    </div>

    <!-- Кастомная Landing Page -->
    <div class="space-y-4 pt-6 border-t">
      <div
        class="flex items-center justify-between p-3 rounded-lg transition-colors"
        :class="formData.is_custom_page ? 'bg-primary/5 border border-primary/20' : 'bg-muted/30'"
      >
        <div>
          <h3 class="font-semibold text-sm">
            Кастомная Landing Page
          </h3>
          <p class="text-xs text-muted-foreground mt-0.5">
            {{ formData.is_custom_page ? 'Включена — страница с коллекциями и поиском' : 'Выключена — стандартный каталог товаров' }}
          </p>
        </div>
        <Switch
          :model-value="!!formData.is_custom_page"
          @update:model-value="formData.is_custom_page = $event"
        />
      </div>

      <!-- Настройки конструктора (только при is_custom_page = true) -->
      <template v-if="formData.is_custom_page">
        <div v-if="brandProductLines.length > 0" class="space-y-2">
          <Label>Избранные коллекции <span class="text-muted-foreground font-normal">(отображаются крупными карточками)</span></Label>
          <div class="grid grid-cols-1 gap-2">
            <label
              v-for="line in brandProductLines"
              :key="line.id"
              class="flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-colors"
              :class="selectedLineIds.includes(line.id) ? 'bg-primary/5 border-primary/30' : 'hover:bg-muted/50'"
            >
              <Checkbox
                :model-value="selectedLineIds.includes(line.id)"
                @update:model-value="toggleLineSelection(line.id)"
              />
              <span class="text-sm font-medium">{{ line.name }}</span>
            </label>
          </div>
          <p class="text-xs text-muted-foreground">
            Выбранные коллекции будут показаны крупными карточками. Остальные — в компактной сетке с поиском.
          </p>
        </div>
        <div v-else class="text-sm text-muted-foreground p-3 bg-muted/50 rounded-lg">
          Нет коллекций для этого бренда. Добавьте линейки во вкладке "Линейки".
        </div>
      </template>
    </div>

    <Button type="submit" class="w-full">
      Сохранить бренд
    </Button>
  </form>

  <Dialog v-model:open="isPreviewOpen">
    <DialogContent class="max-w-2xl max-h-[85vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Сгенерированные тексты</DialogTitle>
        <DialogDescription>
          Ничего ещё не сохранено. Посмотрите, поправьте при желании после
          подстановки и нажмите «Сохранить» в форме.
        </DialogDescription>
      </DialogHeader>

      <div v-if="preview" class="space-y-4 text-sm">
        <div v-if="preview.warnings.length" class="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 p-3">
          <p class="font-medium text-amber-900 dark:text-amber-200 mb-1">
            Замечания
          </p>
          <ul class="list-disc pl-5 text-amber-800 dark:text-amber-300 space-y-0.5">
            <li v-for="w in preview.warnings" :key="w">
              {{ w }}
            </li>
          </ul>
        </div>

        <div>
          <p class="text-xs text-muted-foreground mb-1">
            Заголовок страницы (title) — {{ preview.meta_title.length }}/60
          </p>
          <p class="text-blue-600">
            {{ preview.meta_title }}
          </p>
        </div>

        <div>
          <p class="text-xs text-muted-foreground mb-1">
            Заголовок на странице (H1)
          </p>
          <p class="font-semibold">
            {{ preview.seo_h1 }}
          </p>
        </div>

        <div>
          <p class="text-xs text-muted-foreground mb-1">
            SEO описание — {{ preview.seo_description.length }}/160
          </p>
          <p>{{ preview.seo_description }}</p>
        </div>

        <div v-if="preview.description">
          <p class="text-xs text-muted-foreground mb-1">
            Текст «О бренде» (у этого бренда его не было)
          </p>
          <div class="rounded-lg border p-3 max-h-52 overflow-y-auto brand-description" v-html="preview.description" />
        </div>
      </div>

      <DialogFooter>
        <Button variant="outline" type="button" @click="isPreviewOpen = false">
          Отмена
        </Button>
        <Button type="button" @click="applyPreview">
          Подставить в форму
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
