<script setup lang="ts">
import type { GroupWriterInput } from '@/composables/admin/useVariantGroupText'
import type { AiProductFill, WriterBrief, WrittenOfferProduct } from '@/utils/aiWriter'
import { LoaderCircle, Plus, RefreshCw, Sparkles } from 'lucide-vue-next'
import DescriberBrief from '@/components/admin/products/DescriberBrief.vue'
import { writeFormText } from '@/composables/admin/useVariantGroupText'
import { adminFetch } from '@/utils/adminFetch'
import { aiBudgetLines, aiUsageLines } from '@/utils/aiCost'
import { modelLabel } from '@/utils/supplierOfferList'

/*
 * Описатель в самой форме товара (24.12.2026): владелец — «описателя можно
 * добавить в producform». Пишет по вписанному и главному фото и только по
 * кнопке. Вписанное человеком не затирает: его вариант такого поля показан
 * ниже с кнопкой «Подставить». У заведённого товара раздел и бренд не трогает.
 */
type TextField = 'name' | 'description' | 'seo_description'

const props = defineProps<{
  /** Вписанное в форму и главное фото — на момент нажатия */
  input: () => GroupWriterInput
  current: Record<TextField, string>
  /** Товар уже заведён — правка */
  saved: boolean
  /** Подставить ответ в нетронутые поля формы */
  fill: (fill: AiProductFill) => string[]
}>()
const emit = defineEmits<{
  (e: 'take', field: TextField, value: string): void
  (e: 'createBrand', name: string): void
}>()

const errorText = (e: any) => e?.data?.message || e?.statusMessage || 'Описатель не ответил'
const writing = ref(false)
const error = ref<string | null>(null)
const result = ref<WrittenOfferProduct | null>(null)
const filled = ref<string[]>([])
const hasName = computed(() => Boolean(props.current.name.trim()))
const mood = computed(() => writing.value ? 'work' : result.value && !error.value ? 'happy' : 'calm')

const brief = ref<WriterBrief | null>(null)
const briefOpen = ref(false)
const briefFailed = ref(false)
async function showBrief() {
  briefOpen.value = true
  brief.value = null
  briefFailed.value = false
  const { photo: _, ...product } = props.input()
  try {
    brief.value = await adminFetch<WriterBrief>('/api/admin/content-writer/form-brief', { method: 'POST', body: { product } })
  }
  catch {
    briefFailed.value = true
  }
}

async function write() {
  if (writing.value || !hasName.value)
    return
  writing.value = true
  error.value = null
  try {
    const r = await writeFormText(props.input())
    result.value = r
    briefOpen.value = false
    filled.value = props.fill({
      name: r.name,
      description: r.description,
      seoDescription: r.seoDescription,
      categoryId: props.saved ? null : r.category?.id ?? null,
      brandId: props.saved ? null : r.brand?.id ?? null,
    })
  }
  catch (e) {
    error.value = errorText(e)
  }
  finally {
    writing.value = false
  }
}

/** Чего в форме нет: поле человек вписал сам — решает он */
const offers = computed(() => {
  const r = result.value
  if (!r)
    return []
  const plain = (s: string) => s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
  return ([
    { field: 'name', label: 'Название', value: r.name },
    { field: 'description', label: 'Описание', value: r.description },
    { field: 'seo_description', label: 'SEO-описание', value: r.seoDescription },
  ] as { field: TextField, label: string, value: string }[])
    .filter(o => o.value && o.value !== props.current[o.field])
    .map(o => ({ ...o, text: plain(o.value) }))
})
const usage = computed(() => result.value?.usage ? aiUsageLines(result.value.model, result.value.usage) : null)
const budget = computed(() => result.value?.usage && result.value.budget ? aiBudgetLines(result.value.model, result.value.budget, result.value.usage) : null)
</script>

<template>
  <Card data-testid="describer-card">
    <CardHeader class="grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4">
      <div class="row-span-2 w-[72px] sm:w-[88px]">
        <AdminCouncilRobot
          role="describer"
          :mood="mood"
          :move="writing ? 'rock' : null"
          :failed="Boolean(error)"
          detail="mini"
          blink
        />
      </div>
      <CardTitle class="self-end">
        Описатель
      </CardTitle>
      <CardDescription class="self-start">
        <template v-if="writing">
          Пишу — обычно 10–30 секунд.
        </template>
        <template v-else-if="result">
          {{ modelLabel(result.model) }}{{ result.photo ? ', по фото и вписанному' : ', по вписанному' }}. Проверьте тексты перед сохранением.
        </template>
        <template v-else-if="!hasName">
          Впишите название товара, и я напишу описание. С фото получится точнее.
        </template>
        <template v-else-if="saved">
          Перепишу описание и SEO-описание. Пока не нажмёте «Сохранить изменения», на сайте ничего не поменяется.
        </template>
        <template v-else>
          Напишу описание и SEO-описание, подберу раздел и бренд. С фото получится точнее.
        </template>
      </CardDescription>
    </CardHeader>
    <CardContent class="space-y-3 text-sm">
      <DescriberBrief v-if="briefOpen" :brief="brief" :failed="briefFailed" />
      <p v-if="error" class="text-destructive" data-testid="describer-error">
        {{ error }}
      </p>
      <template v-if="result && !writing">
        <p v-if="filled.length" data-testid="describer-filled">
          Подставлено в форму: {{ filled.join(', ') }}.
        </p>
        <p v-if="!saved && !result.category">
          Раздел не подобран, выберите в форме.
        </p>
        <Button
          v-if="!saved && result.newBrand"
          type="button"
          variant="outline"
          size="sm"
          class="h-auto max-w-full whitespace-normal text-left"
          @click="emit('createBrand', result.newBrand)"
        >
          <Plus class="mr-2 h-4 w-4 shrink-0" />
          Создать бренд «{{ result.newBrand }}»
        </Button>
        <div v-for="o in offers" :key="o.field" class="flex items-start justify-between gap-3 rounded-xl bg-muted/50 p-3" data-testid="describer-offer" :data-field="o.field">
          <div class="min-w-0">
            <p class="font-medium">
              {{ o.label }} от Описателя
            </p>
            <p class="line-clamp-3 break-words text-muted-foreground">
              {{ o.text }}
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" class="shrink-0" @click="emit('take', o.field, o.value)">
            Подставить
          </Button>
        </div>
        <ul v-if="result.warnings.length" class="list-disc space-y-1 pl-5 text-amber-700">
          <li v-for="w in result.warnings" :key="w">
            {{ w }}
          </li>
        </ul>
        <p v-if="usage" class="text-muted-foreground" data-testid="describer-usage">
          <span class="block">{{ usage.spent }}</span>
          <span v-if="budget" class="block font-medium text-foreground">{{ budget.left }}</span>
        </p>
      </template>
      <div class="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" :variant="result ? 'outline' : 'default'" :disabled="writing || !hasName" data-testid="describer-write" @click="write">
          <LoaderCircle v-if="writing" class="mr-2 h-4 w-4 animate-spin" />
          <RefreshCw v-else-if="result || error" class="mr-2 h-4 w-4" />
          <Sparkles v-else class="mr-2 h-4 w-4" />
          {{ writing ? 'Пишу…' : error ? 'Повторить' : result ? 'Написать заново' : 'Сгенерировать' }}
        </Button>
        <Button v-if="hasName && !briefOpen && !result && !writing" type="button" variant="ghost" size="sm" data-testid="describer-show-brief" @click="showBrief">
          Что мне передали
        </Button>
      </div>
    </CardContent>
  </Card>
</template>
