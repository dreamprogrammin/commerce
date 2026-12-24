<script setup lang="ts">
import type { StripImage } from '@/components/admin/products/ProductVariantsStrip.vue'
import type { AttributeValuePayload, Database, ProductInsert } from '@/types'
import type { AiProductFill, SavedOfferProduct, WriterBrief, WrittenOfferProduct } from '@/utils/aiWriter'
import type { VariantDraft } from '@/utils/productVariants'
import type { OfferDraftSource } from '@/utils/supplierOfferList'
import { useLocalStorage } from '@vueuse/core'
import { LoaderCircle, Plus, RefreshCw, Sparkles, Star } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import DescriberBrief from '@/components/admin/products/DescriberBrief.vue'
import ProductForm from '@/components/admin/products/ProductForm.vue'
import ProductVariantsStrip from '@/components/admin/products/ProductVariantsStrip.vue'
import { writeGroupText } from '@/composables/admin/useVariantGroupText'
import { useAdminProductsStore } from '@/stores/adminStore/adminProductsStore'
import { adminFetch } from '@/utils/adminFetch'
import { aiBudgetLines, aiUsageLines } from '@/utils/aiCost'
import { sameWrittenColors } from '@/utils/aiWriter'
import { eyesLine } from '@/utils/buyerWords'
import { stockSentence } from '@/utils/offerStock'
import { variantAttributeValues } from '@/utils/offerVariants'
import { newGroupPlan, variantDraftsFrom } from '@/utils/productVariants'
import { plural, pluralPositions } from '@/utils/restockOrder'
import { modelLabel, productDraft } from '@/utils/supplierOfferList'
import { newProductOrderPlan } from '@/utils/supplierOrders'

definePageMeta({ layout: 'admin' })

const adminProductsStore = useAdminProductsStore()
const router = useRouter()

// ✅ Добавляем SEO composable
const { notifyProduct } = useSeoIndexing()

/**
 * «На сайт» из «Товаров поставщиков» (5 ноября 2026): ?offer=<id>&item=<номер
 * товара в посте>. Форма получает, что прочитал ИИ, и фото поста; созданный
 * товар отмечается у поставщика «Добавлен».
 */
const route = useRoute()
const supabase = useSupabaseClient<Database>()
const offerId = typeof route.query.offer === 'string' ? route.query.offer : null
const offerItem = Number(route.query.item) || 0
const offer = ref<OfferDraftSource | null>(null)
const draft = computed(() => offer.value && { ...productDraft(offer.value, offerItem), photoUrl: offer.value.photoUrl })
/*
 * Наш товар с тем же или похожим артикулом (2.12.2026, utils/offerStock.ts) —
 * сверка сервера, та же, что «Есть у нас» на карточке поставщика. Прежде
 * форма сравнивала артикул буква в букву, и «HW31» у поставщика при «HW31/B»
 * у нас заводился второй карточкой.
 */
const ours = computed(() => offer.value?.items?.[offerItem]?.ours ?? [])
const sameOurs = computed(() => ours.value.find(m => m.kind === 'same') ?? null)
const similarOurs = computed(() => sameOurs.value ? null : ours.value[0] ?? null)

/*
 * «На сайт» → заказ поставщику (26.11.2026). Владелец: «товар, который
 * добавляется на сайт, автоматически должен добавляться в заказ к
 * поставщику». Сколько штук — поле здесь: из «В заказ» на «Товарах
 * поставщиков», если там отмечено, иначе 5; 0 — не заказывать. Товар ложится
 * в формирующийся заказ своего поставщика («Поставки») и до первой приёмки
 * скрыт с сайта: не привезёт поставщик — пустой карточки на сайте не будет.
 * Товар с остатком уже на складе — его не скрываем.
 */
const DEFAULT_ORDER_QUANTITY = 5
const orderQuantity = ref<number | ''>(DEFAULT_ORDER_QUANTITY)
const pickedQuantity = ref<number | null>(null)
const picks = useLocalStorage<Record<string, { quantity?: number }>>('admin-supplier-order', {})
// Ключ отметки — как на «Товарах поставщиков»: пост без разобранных товаров — «-»
const pickKeys = offerId ? [`${offerId}:${offerItem}`, ...(offerItem === 0 ? [`${offerId}:-`] : [])] : []

/*
 * Варианты (1.12.2026, с 14.12.2026 — лентой над фото, utils/productVariants.ts):
 * этот товар — первая плитка со своим цветом, за ним новые плитки со своими
 * цветом, количеством и фото. По «Создать» заводятся все разом в одной группе
 * вариаций. ИИ увидел на фото поста несколько цветов — плитки уже стоят.
 * Из поста количество — сколько заказать поставщику, без поста — остаток.
 */
const offerVariants = computed(() => offer.value?.items?.[offerItem]?.variants ?? [])
const stripDrafts = ref<VariantDraft<StripImage>[]>([])
const stripColor = ref('')
const stripQty = ref<number | ''>(DEFAULT_ORDER_QUANTITY)
const asVariants = computed(() => stripDrafts.value.length > 0)
const variantCount = computed(() => stripDrafts.value.length + 1)
const variantsTotal = computed(() => [stripQty.value, ...stripDrafts.value.map(d => d.quantity)].reduce<number>((sum, q) => sum + (Number(q) || 0), 0))
const variantsWord = (n: number) => plural(n, 'вариант', 'варианта', 'вариантов')
const variantDefaultQty = computed<number | ''>(() => offerId ? (pickedQuantity.value ?? DEFAULT_ORDER_QUANTITY) : '')
// Товар стал группой — его количество в заказ берётся из «В заказ поставщику», которое уже стояло
watch(asVariants, (on) => {
  if (on && offerId)
    stripQty.value = orderQuantity.value === '' ? variantDefaultQty.value : orderQuantity.value
})
/** Цвета группы, как их подтвердит владелец: этот товар и новые плитки */
const groupColors = computed(() => [stripColor.value, ...stripDrafts.value.map(d => d.color)].map(c => c.trim()))

/*
 * «В эталоны» (16.12.2026): из списка Описателя («Тексты новинкам» в «На
 * одобрение») форма открывается с ?gold=1 — отметка уже стоит; из «На сайт»
 * её можно поставить. После «Создать» текст, с которым товар сохранён, ложится
 * в эталоны (server/utils/aiGoldExamples.ts) — Писатель и Описатель подражают
 * им. У вариантов эталон один — первый товар группы: текст у них общий.
 */
const toGold = ref(route.query.gold === '1')

async function putInGold(productId: string) {
  if (!offerId || !toGold.value)
    return
  try {
    const res = await adminFetch<{ saved: boolean, error: string | null }>('/api/admin/ai-gold/product', { method: 'POST', body: { id: productId } })
    if (res.saved)
      toast.success('Текст товара — в эталонах', { description: 'Писатель и Описатель будут подражать ему' })
    else
      toast.warning('Текст в эталоны не лёг', { description: res.error ?? '' })
  }
  catch (e: any) {
    toast.warning('Текст в эталоны не лёг', { description: e?.data?.message || 'Не получилось' })
  }
}

onMounted(async () => {
  if (!offerId)
    return
  // Отмеченное в «В заказ» на «Товарах поставщиков» — сколько заказать
  pickedQuantity.value = pickKeys.map(k => picks.value[k]?.quantity).find((q): q is number => Number.isInteger(q) && q! >= 1 && q! <= 9999) ?? null
  if (pickedQuantity.value)
    orderQuantity.value = pickedQuantity.value
  try {
    offer.value = await adminFetch<OfferDraftSource>('/api/admin/supplier-offers/draft', { query: { id: offerId } })
  }
  catch (e: any) {
    toast.error(e?.data?.message || 'Товар поставщика не загрузился')
    return
  }
  if (offerVariants.value.length >= 2) {
    stripColor.value = offerVariants.value[0]!
    stripQty.value = variantDefaultQty.value
    stripDrafts.value = variantDraftsFrom<StripImage>(offerVariants.value.slice(1), variantDefaultQty.value)
  }
  // ИИ — только кнопкой «Сгенерировать» (26.11.2026); уже написанное — сразу
  const saved = offer.value.written?.[String(offerItem)]
  if (saved) {
    // Черновик ложится в форму раньше: ответ ИИ заменяет прочитанное с фото, а не наоборот
    await nextTick()
    restoreTexts(saved)
  }
  else if (draft.value?.name) {
    loadBrief()
  }
})

/*
 * «Тексты для сайта» (23 ноября 2026): ИИ пишет название, описание и
 * SEO-описание, подбирает раздел и бренд (server/utils/contentWriter.ts).
 * Бренда на сайте нет — ИИ только называет его, а заполняет бренд человек:
 * кнопка открывает окно «Создать новый бренд» формы с этим названием. Поиск
 * бренда в интернете убран 24.11.2026 — «чтобы не уходила много денег на бренд».
 *
 * С 26.11.2026 ИИ пишет только по кнопке «Сгенерировать»: владелец — «будут
 * ситуации, когда я не захочу добавлять такой товар, а токены были уже
 * потрачены». Ответ сервер сохраняет у товара поставщика, и после
 * перезагрузки форма берёт его, не тратя токенов снова (`restored`).
 */
const errorText = (e: any, fallback: string) => e?.data?.message || e?.statusMessage || fallback
type WriterState
  = | { state: 'writing' }
    | { state: 'done', result: WrittenOfferProduct, filled: string[] | null, restored: boolean }
    | { state: 'error', message: string }
const writer = ref<WriterState | null>(null)
const aiFill = ref<AiProductFill | null>(null)
const productForm = ref<InstanceType<typeof ProductForm> | null>(null)
/** Бренд, созданный в окне формы, — карточка говорит, что он выбран */
const createdBrand = ref<{ id: string, name: string } | null>(null)
/**
 * «Расход: … токенов ≈ … ₸» под ответом ИИ (24.11.2026); ответ старой сборки
 * без usage — строки нет. У сохранённого ответа это расход того раза.
 */
const writerUsage = computed(() => {
  if (writer.value?.state !== 'done' || !writer.value.result.usage)
    return null
  const lines = aiUsageLines(writer.value.result.model, writer.value.result.usage)
  return writer.value.restored ? { ...lines, spent: lines.spent.replace(/^Расход:/, 'Расход тогда:') } : lines
})
/** «Описания … с …: N токенов» и «Бюджет ИИ: осталось … — примерно на N таких описаний» (24.11.2026) */
const writerBudgetLines = computed(() => writer.value?.state === 'done' && writer.value.result.usage && writer.value.result.budget
  ? aiBudgetLines(writer.value.result.model, writer.value.result.budget, writer.value.result.usage)
  : null)

/** Что Описателю передали другие роботы — до нажатия (24.12.2026); не загрузилось — писать не мешает */
const brief = ref<WriterBrief | null>(null)
const briefFailed = ref(false)
async function loadBrief() {
  try {
    brief.value = await adminFetch<WriterBrief>('/api/admin/content-writer/brief', { query: { id: offerId, item: offerItem } })
  }
  catch {
    briefFailed.value = true
  }
}
/** Карточку Описателя ведёт страница: пост поставщика или текст на группу; у обычного товара — сама форма */
const pageWriter = computed(() => Boolean(writer.value || (offer.value && draft.value?.name)))
/** Лицо Описателя в карточке: ждёт, пишет, доволен; сбой — красная лампочка */
const describerMood = computed(() => writer.value?.state === 'writing' ? 'work' : writer.value?.state === 'done' ? 'happy' : 'calm')

async function writeTexts() {
  // Товар не прочитан — писать не из чего; карточка «Из поста» об этом уже говорит
  if (!offerId || !draft.value?.name || writer.value?.state === 'writing')
    return
  writer.value = { state: 'writing' }
  try {
    const result = await adminFetch<WrittenOfferProduct>('/api/admin/content-writer/product', { method: 'POST', body: { id: offerId, item: offerItem } })
    writer.value = { state: 'done', result, filled: null, restored: false }
    fillForm(result)
  }
  catch (e) {
    writer.value = { state: 'error', message: errorText(e, 'ИИ не ответил') }
  }
}

/*
 * «Подтвердить варианты» (14.12.2026): владелец — «описание агенты должны
 * генерировать сразу после того, как я подтверждаю, какие варианты я
 * собираюсь добавить на сайт». Один текст на группу, с цветами; уже
 * написанный под те же цвета текст поста берётся без новой платы.
 */
const groupError = ref<string | null>(null)
const groupConfirm = computed<'none' | 'ready' | 'writing' | 'done' | 'changed'>(() => {
  if (!asVariants.value)
    return 'none'
  if (writer.value?.state === 'writing')
    return 'writing'
  const written = writer.value?.state === 'done' ? writer.value.result.colors : undefined
  if (!written?.length)
    return 'ready'
  return sameWrittenColors(written, groupColors.value.filter(Boolean)) ? 'done' : 'changed'
})

async function confirmGroup() {
  if (writer.value?.state === 'writing')
    return
  const colors = groupColors.value
  if (colors.some(c => !c)) {
    toast.error('Впишите цвет каждой плитки', { description: 'Описатель пишет текст с цветами группы — без цвета он не знает, о чём писать.' })
    return
  }
  const saved = offerId ? offer.value?.written?.[String(offerItem)] : undefined
  if (saved && sameWrittenColors(saved.colors, colors)) {
    restoreTexts(saved)
    return
  }
  const form = productForm.value?.groupWriterInput()
  if (!offerId && !form?.name.trim()) {
    toast.error('Впишите название товара', { description: 'Описателю нужно хотя бы название — по нему он найдёт спрос.' })
    return
  }
  groupError.value = null
  writer.value = { state: 'writing' }
  try {
    const result = await writeGroupText(colors, offerId && draft.value?.name ? { offer: { id: offerId, item: offerItem } } : { form: form! })
    writer.value = { state: 'done', result, filled: null, restored: false }
    fillForm(result)
  }
  catch (e) {
    const message = errorText(e, 'Описатель не ответил')
    groupError.value = message
    writer.value = { state: 'error', message }
  }
}

/** Ответ, написанный раньше: токены за него уже заплачены — второй раз не просим */
function restoreTexts(saved: SavedOfferProduct) {
  const result: WrittenOfferProduct = { ...saved, savedAt: saved.writtenAt }
  writer.value = { state: 'done', result, filled: null, restored: true }
  fillForm(result)
}

function fillForm(result: WrittenOfferProduct) {
  aiFill.value = {
    name: result.name,
    description: result.description,
    seoDescription: result.seoDescription,
    categoryId: result.category?.id ?? null,
    brandId: result.brand?.id ?? null,
  }
}

/** Запросы СПРОСА — вошли в текст или нет, по сверке сервера; ответ старой сборки без сверки — null */
const writerInText = computed(() => {
  const r = writer.value?.state === 'done' ? writer.value.result : null
  if (!r?.demand || !r.inText)
    return null
  const have = new Set(r.inText)
  return { used: r.demand.filter(p => have.has(p.phrase)), unused: r.demand.filter(p => !have.has(p.phrase)) }
})
const writerEyesLine = computed(() => writer.value?.state === 'done' ? eyesLine(writer.value.result.eyes, writer.value.result.knowledge) : '')

/** «1 200 в мес.» — неразрывные пробелы, как у цен */
function formatSearches(n: number): string {
  return `${n.toLocaleString('ru-RU').replace(/\s/g, '\u00A0')}\u00A0в\u00A0мес.`
}

/** Показы запроса сайта за 3 месяца — строка «Прокачать ИИ» в карточке */
function formatShows(n: number): string {
  return `${n.toLocaleString('ru-RU').replace(/\s/g, '\u00A0')}\u00A0${plural(n, 'показ', 'показа', 'показов')} за\u00A03\u00A0мес.`
}

function savedWhen(iso: string): string {
  const parts = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Almaty', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(new Date(iso))
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(p => p.type === type)?.value ?? ''
  return `${part('day')}.${part('month')} в ${part('hour')}:${part('minute')}`
}

function onAiFilled(fields: string[]) {
  if (writer.value?.state === 'done')
    writer.value.filled = fields
}

/** Окно «Создать новый бренд» формы — с названием, которое прочитал ИИ */
function createNewBrand() {
  if (writer.value?.state === 'done' && writer.value.result.newBrand)
    productForm.value?.openBrandDialog(writer.value.result.newBrand)
}

/** Уже в заказе — из таблицы «В заказ» убираем, иначе поставщику ушло бы дважды */
function forgetPick() {
  if (pickKeys.some(k => picks.value[k]))
    picks.value = Object.fromEntries(Object.entries(picks.value).filter(([k]) => !pickKeys.includes(k)))
}

/** Товар — в формирующийся заказ поставщика; не вышло — скрытым он не останется */
async function addToSupplierOrder(product: { id: string, slug: string | null }, quantity: number, showOnReceipt: boolean): Promise<{ hidden: boolean }> {
  try {
    const res = await adminFetch<{ number: number, positions: number, created: boolean }>('/api/admin/deliveries/add', {
      method: 'POST',
      body: { productId: product.id, quantity, showOnReceipt },
    })
    forgetPick()
    toast.success(`В заказ №${res.number} поставщику — ${quantity} шт.`, {
      description: [
        `${res.created ? 'Новый заказ' : 'Заказ формируется'}: ${res.positions} ${pluralPositions(res.positions)}.`,
        showOnReceipt ? 'Товар скрыт с сайта и появится, когда поставку примут.' : '',
      ].filter(Boolean).join(' '),
      action: { label: 'Поставки', onClick: () => router.push('/admin/deliveries') },
      duration: 10000,
    })
    return { hidden: showOnReceipt }
  }
  catch (e) {
    let hidden = false
    if (showOnReceipt) {
      const { error } = await supabase.from('products').update({ is_active: true }).eq('id', product.id)
      hidden = Boolean(error)
    }
    toast.warning('Товар создан, но в заказ поставщику не попал', {
      description: `${errorText(e, 'Сервер не ответил')}. ${hidden ? 'Товар скрыт с сайта — включите «Активен» в карточке товара.' : 'Он на сайте; заказать его можно в «К закупке».'}`,
      duration: 15000,
    })
    return { hidden }
  }
}

const initialSku = ref('')
const isSearchingSku = ref(false)
const initialBarcode = ref('')
const isSearchingBarcode = ref(false)

/**
 * Ищет товар по артикулу (SKU).
 * Если найден - перенаправляет на страницу редактирования.
 * Если не найден - уведомляет пользователя.
 */
async function searchProductBySku() {
  const sku = initialSku.value.trim()
  if (!sku) {
    return
  }
  isSearchingSku.value = true
  const product = await adminProductsStore.fetchProductBySku(sku)
  isSearchingSku.value = false

  if (product) {
    // Товар найден, перенаправляем на страницу редактирования
    toast.success(`Товар с артикулом "${sku}" найден.`, {
      description: 'Перенаправление на страницу редактирования...',
    })
    router.push(`/admin/products/${product.id}`)
  }
  else {
    // Товар не найден, уведомляем и позволяем создавать новый
    toast.info(`Товар с артикулом "${sku}" не найден.`, {
      description: 'Вы можете создать новый товар с этим артикулом.',
    })
  }
}

async function searchProductByBarcode() {
  const barcode = initialBarcode.value.trim()
  if (!barcode)
    return

  isSearchingBarcode.value = true
  const product = await adminProductsStore.fetchProductByBarcode(barcode)
  isSearchingBarcode.value = false

  if (product) {
    toast.success(`Товар со штрихкодом "${barcode}" найден.`)
    router.push(`/admin/products/${product.id}`)
  }
  else {
    toast.info(`Товар со штрихкодом "${barcode}" не найден.`)
  }
}

/**
 * Обработчик события @create от компонента ProductForm.
 */
const isCreating = ref(false)

/** Что отдаёт форма по «Создать»: фото — с размытой заглушкой, в том виде, в каком их ждёт стор */
interface CreatePayload {
  data: ProductInsert
  newImageFiles: Parameters<typeof adminProductsStore.createProduct>[1]
  attributeValues: AttributeValuePayload[]
}

async function handleCreate(payload: CreatePayload) {
  // Второй клик, пока создаётся товар, — не второй товар
  if (isCreating.value)
    return
  isCreating.value = true
  try {
    await createFromForm(payload)
  }
  finally {
    isCreating.value = false
  }
}

async function createFromForm(payload: CreatePayload) {
  const sku = initialSku.value.trim()
  if (sku && !payload.data.sku) {
    payload.data.sku = sku
  }
  if (asVariants.value)
    return createVariants(payload)

  // Ляжет в заказ поставщику — остаток 0 и скрыт до первой приёмки: остаток
  // приходит только с «Оприходовать», иначе вписанное и пришедшее сложатся (30.11.2026)
  const plan = newProductOrderPlan({
    fromOffer: Boolean(offerId),
    orderQuantity: orderQuantity.value,
    supplierId: payload.data.supplier_id,
    isActive: payload.data.is_active,
    stock: payload.data.stock_quantity,
  })
  const { quantity, ordering } = plan
  const showOnReceipt = plan.hideUntilReceipt
  payload.data.stock_quantity = plan.stock
  if (showOnReceipt)
    payload.data.is_active = false

  // Вызываем обновленный метод стора, который теперь проще
  const newProduct = await adminProductsStore.createProduct(
    payload.data,
    payload.newImageFiles,
  )

  if (newProduct) {
    if (offerId) {
      await adminFetch('/api/admin/supplier-offers/status', { method: 'POST', body: { ids: [offerId], status: 'added' } })
        .catch(() => toast.warning('Товар создан, но у поставщика не отмечен «Добавлен» — отметьте вручную'))
    }
    await putInGold(newProduct.id)
    let hidden = payload.data.is_active === false
    if (ordering) {
      const added = await addToSupplierOrder(newProduct, quantity, showOnReceipt)
      if (showOnReceipt)
        hidden = added.hidden
    }
    else if (offerId && quantity > 0) {
      toast.warning('В заказ поставщику товар не попал — в форме не выбран поставщик')
    }
    const valuesToSave = payload.attributeValues.map(value => ({
      ...value,
      product_id: newProduct.id, // Используем ID из `newProduct`
    }))
    await adminProductsStore.saveProductAttributeValues(newProduct.id, valuesToSave)

    // 🔥 КРИТИЧНО: Очищаем список товаров в Pinia store после создания
    // Это нужно, чтобы на странице списка товаров появился новый товар
    adminProductsStore.products = []

    // ✅ Уведомляем поисковики о новом товаре — скрытый скажет о себе при приёмке
    if (newProduct.slug && !hidden) {
      try {
        await notifyProduct(newProduct.slug)
        toast.success('✅ Товар создан и отправлен в поисковики')
      }
      catch (error) {
        console.error('SEO notification error:', error)
        toast.warning('⚠️ Товар создан, но не удалось уведомить поисковики')
      }
    }

    router.push('/admin/products')
  }
}

/**
 * Варианты — по товару на плитку (1.12.2026; с 14.12.2026 — из ленты над
 * фото): общие поля формы, а название, адрес, артикул, color_name, «Цвет»,
 * количество и фото — свои; группа вариаций одна. Из поста каждый ложится в
 * заказ поставщику своим количеством и до приёмки скрыт — как одиночный
 * товар (newProductOrderPlan). Без поста количество — остаток, а у этого
 * товара — остаток из формы. Уведомление — одно на всех.
 */
async function createVariants(payload: CreatePayload) {
  const fromOffer = Boolean(offerId)
  const ownStock = Math.max(0, Math.round(Number(payload.data.stock_quantity) || 0))
  // Без поста остаток этого товара — поле формы, а 0 — законный остаток: проверке «от 1» не отдаём
  const current = { color: stripColor.value, quantity: fromOffer ? stripQty.value : 1 }
  const { products, problems } = newGroupPlan({ name: payload.data.name, sku: payload.data.sku ?? null }, current, stripDrafts.value)
  if (problems.length) {
    toast.error('Варианты не заведены', { description: problems.join('. ') })
    return
  }
  const imagesOf = (i: number) => i === 0 || !stripDrafts.value[i - 1]?.images.length ? payload.newImageFiles : stripDrafts.value[i - 1]!.images
  const supplierId = payload.data.supplier_id
  if (fromOffer && !supplierId) {
    toast.error('Выберите поставщика', { description: 'Варианты ложатся в заказ поставщику — без поставщика заказ не собрать.' })
    return
  }
  // Адрес или артикул уже занят — не заводим ни одного: половина группы хуже, чем ничего
  const skus = products.flatMap(p => p.sku ? [p.sku] : [])
  const [bySlug, bySku] = await Promise.all([
    supabase.from('products').select('name').in('slug', products.map(p => p.slug)),
    skus.length ? supabase.from('products').select('name').in('sku', skus) : Promise.resolve({ data: [] as { name: string }[], error: null }),
  ])
  const checkError = bySlug.error ?? bySku.error
  if (checkError) {
    toast.error('Не удалось проверить, нет ли таких товаров на сайте', { description: checkError.message })
    return
  }
  const taken = [...new Set([...(bySlug.data ?? []), ...(bySku.data ?? [])].map(r => r.name))]
  if (taken.length) {
    toast.error('Такие товары уже есть на сайте', { description: `${taken.join('; ')}. Уберите эти варианты из списка или переименуйте.` })
    return
  }
  const { data: colorAttribute } = await supabase.from('attributes').select('id, attribute_options(id, value)').eq('slug', 'color').maybeSingle()
  // Группа, вписанная в форме вручную, — остаётся: варианты лягут к уже заведённым
  const groupId = (payload.data as { model_group_id?: string | null }).model_group_id || crypto.randomUUID()

  const made: { product: { id: string, slug: string | null }, variant: (typeof products)[number], showOnReceipt: boolean, hidden: boolean }[] = []
  for (const [i, variant] of products.entries()) {
    const stock = i === 0 ? ownStock : variant.quantity
    const plan = fromOffer
      ? newProductOrderPlan({ fromOffer: true, orderQuantity: variant.quantity, supplierId, isActive: payload.data.is_active, stock: 0 })
      : { stock, hideUntilReceipt: false }
    const data = {
      ...payload.data,
      name: variant.name,
      slug: variant.slug,
      sku: variant.sku,
      model_group_id: groupId,
      color_name: variant.colorName,
      stock_quantity: plan.stock,
      is_active: plan.hideUntilReceipt ? false : payload.data.is_active,
    } as ProductInsert
    const product = await adminProductsStore.createProduct(data, imagesOf(i), { quiet: true })
    if (!product)
      break
    const values = variantAttributeValues(payload.attributeValues, colorAttribute, variant.color)
    await adminProductsStore.saveProductAttributeValues(product.id, values.map(value => ({ ...value, product_id: product.id })))
    made.push({ product, variant, showOnReceipt: plan.hideUntilReceipt, hidden: data.is_active === false })
  }
  // Не заведён ни один — ошибку уже показал стор; остаёмся в форме
  if (!made.length)
    return

  if (offerId) {
    await adminFetch('/api/admin/supplier-offers/status', { method: 'POST', body: { ids: [offerId], status: 'added' } })
      .catch(() => toast.warning('Варианты заведены, но у поставщика не отмечены «Добавлен» — отметьте вручную'))
  }
  await putInGold(made[0]!.product.id)

  const ordered: string[] = []
  const notOrdered: string[] = []
  let orderNumber: number | null = null
  for (const m of fromOffer ? made : []) {
    try {
      const res = await adminFetch<{ number: number }>('/api/admin/deliveries/add', {
        method: 'POST',
        body: { productId: m.product.id, quantity: m.variant.quantity, showOnReceipt: m.showOnReceipt },
      })
      orderNumber = res.number
      ordered.push(`${m.variant.variant} — ${m.variant.quantity}`)
    }
    catch {
      notOrdered.push(m.variant.variant)
      // Не в заказе — не появится и с приёмкой: скрытым не оставляем
      if (m.showOnReceipt) {
        const { error } = await supabase.from('products').update({ is_active: true }).eq('id', m.product.id)
        m.hidden = Boolean(error)
      }
    }
  }
  if (ordered.length)
    forgetPick()

  const names = made.map(m => m.variant.variant).join(', ')
  const rest = products.slice(made.length).map(p => p.variant).join(', ')
  const description = [
    ordered.length ? `В заказ №${orderNumber} поставщику: ${ordered.join(', ')} шт. До приёмки варианты скрыты с сайта.` : '',
    rest ? `Не заведены: ${rest} — откройте любой заведённый вариант и добавьте их плиткой «+ Вариант»: лягут в ту же группу.` : '',
  ].filter(Boolean).join(' ')
  const summary = {
    description: description || undefined,
    action: ordered.length ? { label: 'Поставки', onClick: () => router.push('/admin/deliveries') } : undefined,
    duration: rest ? 20000 : 10000,
  }
  if (rest)
    toast.warning(`Заведено ${made.length} из ${products.length}: ${names}`, summary)
  else
    toast.success(`Заведено ${made.length} ${variantsWord(made.length)}: ${names}`, summary)
  if (notOrdered.length) {
    toast.warning(`В заказ поставщику не попали: ${notOrdered.join(', ')}`, {
      description: 'Они на сайте; заказать их можно в «К закупке».',
      duration: 15000,
    })
  }

  adminProductsStore.products = []
  // Скрытые скажут о себе поисковикам при приёмке
  for (const m of made) {
    if (m.hidden || !m.product.slug)
      continue
    try {
      await notifyProduct(m.product.slug)
    }
    catch (error) {
      console.error('SEO notification error:', error)
    }
  }
  router.push('/admin/products')
}
</script>

<template>
  <div class="p-4 md:p-8">
    <div class="max-w-4xl mx-auto">
      <h1 class="text-3xl font-bold mb-6">
        Новый товар
      </h1>

      <Card class="mb-8">
        <CardHeader>
          <CardTitle>Быстрый доступ по артикулу (SKU)</CardTitle>
          <CardDescription>
            Введите артикул существующего товара, чтобы перейти к его редактированию.
            Или оставьте поле пустым для создания нового товара.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div class="flex items-end gap-4">
            <div class="flex-grow">
              <Label for="sku-search">Артикул товара</Label>
              <Input
                id="sku-search"
                v-model="initialSku"
                placeholder="Например, LEGO-75313"
                @keyup.enter="searchProductBySku"
              />
            </div>
            <Button
              type="button"
              :disabled="isSearchingSku || !initialSku"
              @click="searchProductBySku"
            >
              <div v-if="isSearchingSku" class="flex items-center">
                <svg class="animate-spin -ml-1 mr-3 h-5 w-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                  <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
                  <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                </svg>
                Поиск...
              </div>
              <span v-else>Найти</span>
            </Button>
          </div>
          <div class="flex items-end gap-4">
            <div class="flex-grow">
              <Label for="barcode-search">Поиск по Штрихкоду</Label>
              <Input
                id="barcode-search" v-model="initialBarcode"
                @keyup.enter="searchProductByBarcode"
              />
            </div>
            <Button type="button" :disabled="isSearchingBarcode || !initialBarcode" @click="searchProductByBarcode">
              Найти
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card v-if="offer" class="mb-8" data-testid="draft-source">
        <CardHeader>
          <CardTitle>Из поста поставщика{{ offer.supplierName ? ` — ${offer.supplierName}` : '' }}</CardTitle>
          <CardDescription>
            <template v-if="draft?.name">
              Подставлено, что прочитал ИИ: название, артикул, закупочная цена, поставщик и фото. Тексты, раздел и бренд подбирает ИИ — ниже. Розничную цену задайте сами.
            </template>
            <template v-else>
              ИИ не прочитал товар в этом посте — подставлены только поставщик и фото.
            </template>
          </CardDescription>
        </CardHeader>
        <CardContent class="space-y-3">
          <p v-if="sameOurs" class="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" data-testid="draft-duplicate">
            Этот товар уже есть у нас: «{{ sameOurs.name }}», арт. {{ sameOurs.sku }}, {{ stockSentence(sameOurs.stock) }} Второй карточкой его заводить не нужно.
            <NuxtLink :to="`/admin/products/${sameOurs.id}`" class="font-medium underline">
              Открыть товар
            </NuxtLink>
          </p>
          <p v-else-if="similarOurs" class="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" data-testid="draft-similar">
            Похожий товар у нас: «{{ similarOurs.name }}», арт. {{ similarOurs.sku }}, {{ stockSentence(similarOurs.stock) }} Если это тот же товар — откройте его, а не заводите второй.
            <NuxtLink :to="`/admin/products/${similarOurs.id}`" class="font-medium underline">
              Открыть товар
            </NuxtLink>
          </p>
          <p class="line-clamp-4 whitespace-pre-line break-words text-sm text-muted-foreground" data-testid="draft-caption">
            {{ offer.caption || 'Без подписи' }}
          </p>
          <a :href="offer.postUrl" target="_blank" rel="noopener" class="text-sm text-primary hover:underline">Пост в Telegram</a>
        </CardContent>
      </Card>

      <Card v-if="offer" class="mb-8" data-testid="gold-on-save">
        <CardContent class="flex items-start gap-3 text-sm">
          <Checkbox
            id="gold-on-save"
            :model-value="toGold"
            class="mt-0.5"
            data-testid="gold-on-save-check"
            @update:model-value="toGold = $event === true"
          />
          <div class="space-y-1">
            <Label for="gold-on-save" class="mb-0 flex items-center gap-1.5 font-medium">
              <Star class="size-4 fill-amber-400 text-amber-500" />
              В эталоны
            </Label>
            <p class="text-muted-foreground text-pretty">
              После «Создать» описание и SEO-описание товара лягут в эталоны: Писатель и Описатель будут писать как этот текст.
            </p>
          </div>
        </CardContent>
      </Card>

      <Card v-if="offer && !asVariants" class="mb-8" data-testid="supplier-order">
        <CardContent class="space-y-2 text-sm">
          <div class="flex flex-wrap items-center gap-2">
            <Label for="supplier-order-qty" class="mb-0 font-medium">В заказ поставщику</Label>
            <Input
              id="supplier-order-qty"
              v-model.number="orderQuantity"
              type="number"
              inputmode="numeric"
              min="0"
              max="9999"
              class="h-9 w-20 text-center tabular-nums"
              data-testid="supplier-order-qty"
            />
            <span>шт.</span>
          </div>
          <p class="text-muted-foreground" data-testid="supplier-order-hint">
            <template v-if="Number(orderQuantity) > 0">
              После «Создать» товар ляжет в заказ своему поставщику — «Поставки» в «Умном закупе». До приёмки он скрыт с сайта:
              не привезёт поставщик — пустой карточки на сайте не будет.
            </template>
            <template v-else>
              0 — товар в заказ не попадёт и сразу будет на сайте.
            </template>
          </p>
          <p v-if="pickedQuantity" class="text-xs text-muted-foreground" data-testid="supplier-order-picked">
            Количество — из «В заказ» на «Товарах поставщиков».
          </p>
        </CardContent>
      </Card>

      <ProductForm
        ref="productForm"
        :draft="draft"
        :ai-fill="aiFill"
        :describer="!offerId && !asVariants"
        :stock-from-receipt="asVariants && offerId ? Math.max(variantsTotal, 1) : offerId ? Math.max(Math.round(Number(orderQuantity) || 0), 0) : 0"
        :stock-note="asVariants && offerId ? `Остаток придёт с приёмкой: у каждого варианта своё количество в заказ поставщику, всего ${variantsTotal}\u00A0шт.` : null"
        :create-label="asVariants ? `Завести ${variantCount} ${variantsWord(variantCount)}` : null"
        @create="handleCreate"
        @ai-filled="onAiFilled"
        @brand-created="createdBrand = $event"
      >
        <template #variants="{ preview }">
          <ProductVariantsStrip
            v-model:drafts="stripDrafts"
            v-model:color="stripColor"
            v-model:quantity="stripQty"
            :current-preview="preview"
            :members="[]"
            :quantity-mode="offerId ? 'order' : 'stock'"
            :show-current-quantity="Boolean(offerId)"
            :default-quantity="variantDefaultQty"
            :confirm="groupConfirm"
            :confirm-error="groupError"
            :saved="false"
            :save-word="asVariants ? `Завести ${variantCount} ${variantsWord(variantCount)}` : 'Создать товар'"
            @confirm="confirmGroup"
          />
        </template>
        <template v-if="pageWriter" #describer>
          <Card data-testid="ai-writer">
            <CardHeader class="grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4">
              <div class="row-span-2 w-[72px] sm:w-[88px]">
                <AdminCouncilRobot
                  role="describer"
                  :mood="describerMood"
                  :move="writer?.state === 'writing' ? 'rock' : null"
                  :failed="writer?.state === 'error'"
                  detail="mini"
                  blink
                  data-testid="ai-writer-robot"
                  :data-mood="describerMood"
                />
              </div>
              <CardTitle class="self-end">
                Описатель
              </CardTitle>
              <CardDescription class="self-start">
                <template v-if="!writer">
                  Напишу название, описание и SEO-описание, подберу раздел и бренд — обычно 10–30 секунд. Токены тратятся, только когда нажмёте «Сгенерировать»; ответ сохранится, и после перезагрузки страницы писать заново не придётся.
                </template>
                <template v-else-if="writer.state === 'writing'">
                  Пишу название и описание, подбираю раздел и бренд — обычно 10–30 секунд.
                </template>
                <template v-else-if="writer.state === 'done'">
                  {{ modelLabel(writer.result.model) }}{{ writer.result.photo ? ', по фото и подписи поста' : ', по подписи поста' }}. Проверьте тексты перед сохранением.
                </template>
                <template v-else>
                  Тексты не написаны — в форме то, что прочитано с фото.
                </template>
              </CardDescription>
            </CardHeader>
            <CardContent class="space-y-3 text-sm">
              <DescriberBrief v-if="writer?.state !== 'done' && (brief || !writer)" :brief="brief" :failed="briefFailed" />
              <Button
                v-if="!writer"
                type="button"
                size="sm"
                data-testid="ai-writer-start"
                @click="writeTexts"
              >
                <Sparkles class="mr-2 h-4 w-4" />
                Сгенерировать
              </Button>
              <p v-else-if="writer.state === 'writing'" class="flex items-center gap-2 text-muted-foreground" data-testid="ai-writer-status">
                <LoaderCircle class="w-4 h-4 animate-spin" />
                Пишу…
              </p>
              <p v-else-if="writer.state === 'error'" class="text-destructive" data-testid="ai-writer-error">
                {{ writer.message }}
              </p>
              <template v-else>
                <p v-if="writer.result.savedAt" class="text-muted-foreground" data-testid="ai-writer-saved">
                  <template v-if="writer.restored">
                    Написано {{ savedWhen(writer.result.savedAt) }} — взято сохранённое, токены не потрачены.
                  </template>
                  <template v-else>
                    Ответ сохранён — после перезагрузки страницы он вернётся без новых трат.
                  </template>
                </p>
                <p v-if="writer.filled" data-testid="ai-writer-filled">
                  {{ writer.filled.length ? `Подставлено в форму: ${writer.filled.join(', ')}.` : 'Эти поля вы уже заполнили сами — ответ ИИ не подставлен.' }}
                </p>
                <p data-testid="ai-writer-category">
                  Раздел: {{ writer.result.category?.path ?? 'ИИ не подобрал — выберите в форме' }}
                </p>
                <p data-testid="ai-writer-brand">
                  Бренд:
                  <template v-if="writer.result.brand">
                    {{ writer.result.brand.name }}
                  </template>
                  <template v-else-if="writer.result.newBrand">
                    «{{ writer.result.newBrand }}» — такого на сайте нет
                  </template>
                  <template v-else>
                    на товаре не указан — оставлен пустым
                  </template>
                </p>
                <div v-if="writer.result.demand" data-testid="ai-writer-demand">
                  <template v-if="writer.result.demand.length && writerInText">
                    <template v-if="writerInText.used.length">
                      <p>В тексте — запросы покупателей:</p>
                      <ul class="list-disc pl-5 break-words" data-testid="ai-writer-in-text">
                        <li v-for="p in writerInText.used" :key="p.phrase">
                          «{{ p.phrase }}» — {{ formatSearches(p.volume) }}
                        </li>
                      </ul>
                    </template>
                    <template v-if="writerInText.unused.length">
                      <p class="text-amber-700">
                        Не вошли в текст:
                      </p>
                      <ul class="list-disc pl-5 break-words text-amber-700" data-testid="ai-writer-not-in-text">
                        <li v-for="p in writerInText.unused" :key="p.phrase">
                          «{{ p.phrase }}» — {{ formatSearches(p.volume) }}
                        </li>
                      </ul>
                    </template>
                  </template>
                  <template v-else-if="writer.result.demand.length">
                    <p>Отдано модели — запросы покупателей:</p>
                    <ul class="list-disc pl-5 break-words">
                      <li v-for="p in writer.result.demand" :key="p.phrase">
                        «{{ p.phrase }}» — {{ formatSearches(p.volume) }}
                      </li>
                    </ul>
                  </template>
                  <p v-else class="text-muted-foreground">
                    Спроса по этому товару нет — текст написан без запросов покупателей.
                  </p>
                </div>
                <div v-if="writer.result.site?.length" data-testid="ai-writer-site">
                  <p>По этим запросам Google уже показывает сайт:</p>
                  <ul class="list-disc pl-5 break-words">
                    <li v-for="p in writer.result.site" :key="p.phrase">
                      «{{ p.phrase }}» — {{ formatShows(p.impressions) }}<template v-if="writer.result.inText && !writer.result.inText.includes(p.phrase)">
                        — <span class="text-amber-700">не в тексте</span>
                      </template>
                    </li>
                  </ul>
                </div>
                <p v-if="writerEyesLine" class="text-muted-foreground" data-testid="ai-writer-eyes">
                  {{ writerEyesLine }}
                </p>
                <p v-if="writer.result.rules" class="text-muted-foreground" data-testid="ai-writer-rules">
                  Правил из «Прокачать ИИ» учтено: {{ writer.result.rules }}
                </p>
                <ul v-if="writer.result.warnings.length" class="list-disc space-y-1 pl-5 text-amber-700" data-testid="ai-writer-warnings">
                  <li v-for="w in writer.result.warnings" :key="w">
                    {{ w }}
                  </li>
                </ul>
                <p v-if="writerUsage" class="text-muted-foreground" data-testid="ai-writer-usage">
                  <span class="block">{{ writerUsage.spent }}</span>
                  <template v-if="writerBudgetLines">
                    <span class="block">{{ writerBudgetLines.writer }}</span>
                    <span class="block font-medium text-foreground" data-testid="ai-writer-budget">{{ writerBudgetLines.left }}</span>
                    <span v-if="writerBudgetLines.cache" class="block text-xs">{{ writerBudgetLines.cache }}</span>
                  </template>
                  <span v-if="writerUsage.rate" class="block text-xs">{{ writerUsage.rate }}</span>
                </p>
              </template>

              <div v-if="writer?.state === 'done' && writer.result.newBrand" class="space-y-2 rounded-md border p-3" data-testid="ai-brand">
                <p v-if="createdBrand">
                  Бренд «{{ createdBrand.name }}» создан и выбран в форме.
                </p>
                <template v-else>
                  <p class="text-muted-foreground">
                    ИИ бренды в интернете не ищет — заполните бренд сами: в окне бренда есть кнопка «Промпт для нейросети» для его страницы.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    class="h-auto max-w-full whitespace-normal text-left"
                    data-testid="ai-brand-create"
                    @click="createNewBrand"
                  >
                    <Plus class="mr-2 h-4 w-4 shrink-0" />
                    Создать бренд «{{ writer.result.newBrand }}»
                  </Button>
                </template>
              </div>

              <Button
                v-if="writer && writer.state !== 'writing'"
                type="button"
                variant="outline"
                size="sm"
                data-testid="ai-writer-retry"
                @click="writeTexts"
              >
                <RefreshCw class="mr-2 h-4 w-4" />
                {{ writer.state === 'error' ? 'Повторить' : 'Написать заново' }}
              </Button>
            </CardContent>
          </Card>
        </template>
      </ProductForm>
    </div>
  </div>
</template>
