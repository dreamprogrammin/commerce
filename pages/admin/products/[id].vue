<script setup lang="ts">
import type { StripImage } from '@/components/admin/products/ProductVariantsStrip.vue'
import type { AttributeValuePayload, Database, ProductImageRow, ProductInsert, ProductUpdate } from '@/types'
import type { AiProductFill, WrittenOfferProduct } from '@/utils/aiWriter'
import type { VariantDraft, VariantMember } from '@/utils/productVariants'
import { toast } from 'vue-sonner'
import ProductForm from '@/components/admin/products/ProductForm.vue'
import ProductVariantsStrip from '@/components/admin/products/ProductVariantsStrip.vue'
import { writeGroupText } from '@/composables/admin/useVariantGroupText'
import { useAdminProductsStore } from '@/stores/adminStore/adminProductsStore'
import { sameWrittenColors } from '@/utils/aiWriter'
import { variantAttributeValues } from '@/utils/offerVariants'
import { addToGroupPlan, groupSharedFields, ungroupIds } from '@/utils/productVariants'
import { plural } from '@/utils/restockOrder'

definePageMeta({ layout: 'admin' })

const adminProductsStore = useAdminProductsStore()
const route = useRoute()
const router = useRouter()
const productId = route.params.id as string
const { clearProductCache } = useCacheManager()

// ✅ Добавляем SEO composable
const { notifyProduct } = useSeoIndexing()

// ✅ Генерация вопросов
const { generateQuestionsForProduct } = useProductQuestions()
const isGeneratingQuestions = ref(false)

async function handleGenerateQuestions() {
  const price = data.value?.price || 0
  const isPremium = price > 50000

  if (isPremium) {
    const confirmed = confirm(
      `💎 Премиум-товар (${price.toLocaleString('ru-KZ')} ₸)\n\n`
      + 'Будут сгенерированы:\n'
      + '✅ Базовые вопросы (SQL)\n'
      + '✨ AI-вопросы через Claude (уникальные)\n\n'
      + 'Продолжить?',
    )
    if (!confirmed)
      return
  }

  isGeneratingQuestions.value = true
  const success = await generateQuestionsForProduct(productId)
  isGeneratingQuestions.value = false

  if (success) {
    toast.success(
      isPremium
        ? '✨ Умные вопросы сгенерированы (базовые + AI)!'
        : '✨ Базовые вопросы сгенерированы!',
      { duration: 4000 },
    )
    await hardRefresh()
  }
  else {
    toast.error('Ошибка генерации вопросов')
  }
}

// 🔄 Функция для принудительного обновления данных
async function hardRefresh() {
  await clearProductCache(productId)
  await refresh()
  toast.success('🔄 Данные обновлены')
}

// --- 1. ЗАГРУЗКА ДАННЫХ ---
// Мы используем `data`, `status`, `error` как есть, без переименования.
const { data, status, error, refresh } = await useAsyncData(
  `admin-product-${productId}`,
  async () => {
    const product = await adminProductsStore.fetchProductById(productId)
    if (!product) {
      // Выбрасываем ошибку, которую Nuxt обработает
      throw createError({ statusCode: 404, statusMessage: 'Товар не найден', fatal: true })
    }
    return product
  },
  {
    // Только в браузере: сервер входа не видит (utils/adminFetch.ts) и товара,
    // скрытого с витрины, не нашёл бы
    server: false,
    lazy: false, // Не откладывать загрузку
    immediate: true, // Загружать сразу
  },
)
// `idle` — до первого запроса: с сервера страница приходит без товара
const isLoadingProduct = computed(() => status.value === 'idle' || status.value === 'pending')

// --- 1а. ВАРИАНТЫ (14.12.2026, components/admin/products/ProductVariantsStrip.vue) ---
const supabase = useSupabaseClient<Database>()
const product = computed(() => data.value as (typeof data.value & { model_group_id?: string | null, color_name?: string | null }) | null)
const members = ref<VariantMember[]>([])
const stripDrafts = ref<VariantDraft<StripImage>[]>([])
const stripColor = ref('')
const applyAll = ref(false)
const productForm = ref<InstanceType<typeof ProductForm> | null>(null)

/** Варианты той же группы, кроме этого товара: главное фото, цвет, остаток */
async function loadMembers() {
  const group = product.value?.model_group_id
  if (!group) {
    members.value = []
    return
  }
  // model_group_id и color_name в types/supabase.ts нет (типы отстают от базы) — запрос без типов, как у карточки на сайте
  const { data: rows, error: e } = await useSupabaseClient()
    .from('products')
    .select('id, name, color_name, stock_quantity, is_active, product_images(image_url, blur_placeholder, display_order)')
    .eq('model_group_id', group)
    .neq('id', productId)
    .order('name')
    .order('display_order', { referencedTable: 'product_images', ascending: true })
  if (e) {
    toast.error('Варианты группы не загрузились', { description: e.message })
    return
  }
  members.value = ((rows ?? []) as unknown as { id: string, name: string, color_name: string | null, stock_quantity: number, is_active: boolean, product_images: { image_url: string | null, blur_placeholder: string | null }[] }[])
    .map(r => ({ id: r.id, name: r.name, colorName: r.color_name, stock: r.stock_quantity, isActive: r.is_active, imageUrl: r.product_images[0]?.image_url ?? null, blur: r.product_images[0]?.blur_placeholder ?? null }))
}

watch(product, (p) => {
  stripColor.value = p?.color_name ?? ''
  loadMembers()
}, { immediate: true })

/*
 * Описатель — один текст на группу (14.12.2026), как на новом товаре: по
 * вписанному в форму и главному фото. Ложится в поля, которые с открытия не
 * меняли; «Сохранить» с «Применить ко всем вариантам» — всем.
 */
const aiFill = ref<AiProductFill | null>(null)
const groupWriter = ref<{ state: 'writing' } | { state: 'done', result: WrittenOfferProduct } | null>(null)
const groupError = ref<string | null>(null)
const groupColors = computed(() => [stripColor.value, ...members.value.map(m => m.colorName ?? ''), ...stripDrafts.value.map(d => d.color)].map(c => c.trim()))
const groupConfirm = computed<'none' | 'ready' | 'writing' | 'done' | 'changed'>(() => {
  if (!stripDrafts.value.length)
    return 'none'
  if (groupWriter.value?.state === 'writing')
    return 'writing'
  if (groupWriter.value?.state !== 'done')
    return 'ready'
  return sameWrittenColors(groupWriter.value.result.colors, groupColors.value.filter(Boolean)) ? 'done' : 'changed'
})

async function confirmGroup() {
  if (groupWriter.value?.state === 'writing')
    return
  const colors = groupColors.value
  if (colors.some(c => !c)) {
    toast.error('Впишите цвет каждой плитки', { description: 'У этого товара или у заведённого варианта цвета нет — впишите его в карточке варианта.' })
    return
  }
  const form = productForm.value?.groupWriterInput()
  if (!form?.name.trim())
    return
  groupError.value = null
  const before = groupWriter.value
  groupWriter.value = { state: 'writing' }
  try {
    const result = await writeGroupText(colors, { form })
    groupWriter.value = { state: 'done', result }
    aiFill.value = { name: result.name, description: result.description, seoDescription: result.seoDescription, categoryId: result.category?.id ?? null, brandId: result.brand?.id ?? null }
    // Текст на группу — всем вариантам: галочку ставим сами, снять можно
    if (members.value.length)
      applyAll.value = true
  }
  catch (e: any) {
    groupError.value = e?.data?.message || e?.statusMessage || 'Описатель не ответил'
    groupWriter.value = before
  }
}

/** «Убрать из группы»: остался один — группа снимается и с него */
async function ungroup(m: VariantMember) {
  const ids = ungroupIds([productId, ...members.value.map(x => x.id)], m.id)
  const { error: e } = await supabase.from('products').update({ model_group_id: null } as ProductUpdate).in('id', ids)
  if (e) {
    toast.error('Не убрано из группы', { description: e.message })
    return
  }
  ids.forEach(id => clearProductCache(id))
  toast.success(`«${m.colorName || m.name}» убран из группы — теперь отдельная карточка`)
  if (ids.includes(productId))
    await refresh()
  else
    await loadMembers()
}

/**
 * Новые плитки — товарами в группу этого: общие поля формы, своё — название,
 * адрес, артикул, цвет, остаток и фото. Группы ещё не было — заводится, и
 * этот товар ложится в неё первым. Не заведён ни один — остаёмся в форме.
 */
async function createDrafts(payload: { data: ProductUpdate, newImageFiles: File[], attributeValues: AttributeValuePayload[] }, groupId: string) {
  const { products } = addToGroupPlan({ name: String(payload.data.name ?? ''), sku: payload.data.sku ?? null, colorName: stripColor.value.trim() || null }, members.value, stripDrafts.value)
  const { data: colorAttribute } = await supabase.from('attributes').select('id, attribute_options(id, value)').eq('slug', 'color').maybeSingle()
  const made: string[] = []
  for (const [i, variant] of products.entries()) {
    const draft = stripDrafts.value[i]!
    const row = {
      ...groupSharedFields(payload.data as Record<string, unknown>),
      name: variant.name,
      slug: variant.slug,
      sku: variant.sku,
      model_group_id: groupId,
      color_name: variant.colorName,
      stock_quantity: variant.quantity,
      is_active: payload.data.is_active ?? true,
    } as unknown as ProductInsert
    const created = await adminProductsStore.createProduct(row, draft.images, { quiet: true })
    if (!created)
      break
    const values = variantAttributeValues(payload.attributeValues, colorAttribute, variant.color)
    await adminProductsStore.saveProductAttributeValues(created.id, values.map(v => ({ ...v, product_id: created.id })))
    made.push(variant.variant)
    if (created.slug && row.is_active !== false)
      notifyProduct(created.slug).catch(() => {})
  }
  stripDrafts.value = stripDrafts.value.slice(made.length)
  return made
}

// --- 2. ОБРАБОТЧИК СОБЫТИЯ ---
async function handleUpdate(payload: {
  data: ProductUpdate
  newImageFiles: File[]
  imagesToDelete: string[]
  existingImages: ProductImageRow[]
  attributeValues: AttributeValuePayload[]
}) {
  // Новые плитки проверяются до сохранения: половина группы хуже, чем ничего
  if (stripDrafts.value.length) {
    const { problems } = addToGroupPlan({ name: String(payload.data.name ?? ''), sku: payload.data.sku ?? null, colorName: stripColor.value.trim() || null }, members.value, stripDrafts.value)
    if (!stripColor.value.trim())
      problems.unshift('Впишите цвет этого товара — первой плитки в «Вариантах»')
    // Фото этого товара в магазине не копируются: без своего фото вариант не попадёт в миниатюры на сайте
    for (const d of stripDrafts.value.filter(d => d.color.trim() && !d.images.length))
      problems.push(`Добавьте фото варианту «${d.color.trim()}» — без фото покупатель не увидит его среди вариантов`)
    if (problems.length) {
      toast.error('Не сохранено', { description: problems.join('. ') })
      return
    }
  }
  const data0 = payload.data as ProductUpdate & { model_group_id?: string | null, color_name?: string | null }
  const groupId = data0.model_group_id || product.value?.model_group_id || (stripDrafts.value.length ? crypto.randomUUID() : null)
  data0.model_group_id = groupId
  data0.color_name = stripColor.value.trim() || null
  const updatedProduct = await adminProductsStore.updateProduct(
    productId,
    payload.data,
    payload.newImageFiles,
    payload.imagesToDelete,
    payload.existingImages,
  )

  if (updatedProduct) {
    const valuesToSave = payload.attributeValues.map(value => ({
      ...value,
      product_id: productId,
    }))
    await adminProductsStore.saveProductAttributeValues(productId, valuesToSave)

    // «Применить ко всем вариантам»: общие поля — заведённым вариантам группы
    if (applyAll.value && members.value.length) {
      const shared = groupSharedFields(payload.data as Record<string, unknown>) as ProductUpdate
      const failed: string[] = []
      for (const m of members.value) {
        const ok = await adminProductsStore.updateProduct(m.id, shared, [], [], [], { quiet: true })
        if (ok)
          clearProductCache(m.id)
        else
          failed.push(m.colorName || m.name)
      }
      if (failed.length)
        toast.warning(`Не обновились варианты: ${failed.join(', ')}`)
      else
        toast.success(`Общие поля перенесены на ${members.value.length} ${plural(members.value.length, 'вариант', 'варианта', 'вариантов')}`)
    }
    if (stripDrafts.value.length && groupId) {
      const want = stripDrafts.value.length
      const made = await createDrafts(payload, groupId)
      if (made.length === want)
        toast.success(`Заведены варианты: ${made.join(', ')}`)
      else
        toast.warning(`Заведено ${made.length} из ${want} вариантов`, { description: 'Остальные остались плитками — нажмите «Сохранить» ещё раз.' })
    }

    // 🔥 КРИТИЧНО: Очищаем кеш товара
    await clearProductCache(productId)

    // 4. Очищаем список товаров в Pinia store, чтобы он перезагрузился
    adminProductsStore.products = []

    // 🔄 ВАЖНО: Перезагружаем данные на странице
    await refresh()

    // ✅ Уведомляем поисковики об обновлении товара
    if (updatedProduct.slug) {
      try {
        await notifyProduct(updatedProduct.slug)
        toast.success('✅ Товар обновлен успешно')
      }
      catch (error) {
        console.error('SEO notification error:', error)
        toast.success('✅ Товар обновлен')
      }
    }

    // Не делаем редирект сразу - пользователь видит обновленные данные
    // router.push('/admin/products')
  }
}
</script>

<template>
  <div class="p-4 md:p-8">
    <div class="max-w-4xl mx-auto">
      <div class="flex items-center justify-between mb-6">
        <h1 class="text-3xl font-bold">
          Редактирование товара
        </h1>
        <div class="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            @click="router.push('/admin/products')"
          >
            <Icon name="lucide:arrow-left" class="w-4 h-4 mr-2" />
            К списку
          </Button>
          <Button
            variant="secondary"
            size="sm"
            :disabled="isGeneratingQuestions"
            @click="handleGenerateQuestions"
          >
            <Icon
              :name="isGeneratingQuestions ? 'lucide:loader-2' : 'lucide:sparkles'"
              class="w-4 h-4 mr-2"
              :class="{ 'animate-spin': isGeneratingQuestions }"
            />
            {{ isGeneratingQuestions ? 'Генерация...' : 'Сгенерировать FAQ' }}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            @click="hardRefresh"
          >
            <Icon name="lucide:refresh-cw" class="w-4 h-4 mr-2" />
            Обновить данные
          </Button>
        </div>
      </div>
      <div v-if="isLoadingProduct" class="text-center py-20">
        Загрузка данных о товаре...
      </div>
      <ProductForm
        v-else-if="data"
        ref="productForm"
        :initial-data="data"
        :ai-fill="aiFill"
        :describer="groupConfirm === 'none'"
        @update="handleUpdate"
      >
        <template #variants="{ preview }">
          <ProductVariantsStrip
            v-model:drafts="stripDrafts"
            v-model:color="stripColor"
            v-model:apply-all="applyAll"
            :current-preview="preview"
            :members="members"
            quantity-mode="stock"
            :show-current-quantity="false"
            default-quantity=""
            :confirm="groupConfirm"
            :confirm-error="groupError"
            :saved="true"
            own-photo-required
            save-word="Сохранить изменения"
            @confirm="confirmGroup"
            @ungroup="ungroup"
          />
        </template>
      </ProductForm>
      <div v-else class="text-center py-20 text-destructive">
        <p>Не удалось загрузить товар. Возможно, он был удален или произошла ошибка.</p>
        <p v-if="error">
          {{ error.statusMessage }}
        </p>
      </div>
    </div>
  </div>
</template>
