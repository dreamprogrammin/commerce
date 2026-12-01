<script setup lang="ts">
import type { VariantRow } from '@/utils/offerVariants'
import { Plus, X } from 'lucide-vue-next'
import { emptyVariantRow, filledVariantRows, VARIANT_QTY_MAX, variantTotal } from '@/utils/offerVariants'
import { plural } from '@/utils/restockOrder'

/**
 * «Варианты из поста» на «Новом товаре» (1.12.2026): что ИИ увидел на фото —
 * списком, который можно поправить, и у каждого варианта своё количество в
 * заказ поставщику. Галочка снята — заведётся один товар, как раньше: так
 * бывает, когда поставщик не даёт выбрать цвет. ИИ вариантов не нашёл (или
 * пост прочитан до 1.12.2026) — та же галочка, а варианты вписывают сами.
 * См. utils/offerVariants.ts.
 */
const props = defineProps<{
  /** Сколько вариантов прочитал ИИ; меньше двух — не нашёл */
  seen: number
  /** Количество подставлено из «В заказ» на «Товарах поставщиков» */
  picked: boolean
  /** Сколько штук у нового варианта — как у прочитанных */
  defaultQuantity: number
}>()
const rows = defineModel<VariantRow[]>('rows', { required: true })
const enabled = defineModel<boolean>('enabled', { required: true })

const count = computed(() => filledVariantRows(rows.value).length)
const total = computed(() => variantTotal(rows.value))
const variantsWord = (n: number) => plural(n, 'вариант', 'варианта', 'вариантов')

function remove(key: number) {
  rows.value = rows.value.filter(r => r.key !== key)
}

function add() {
  rows.value = [...rows.value, emptyVariantRow(props.defaultQuantity)]
}
</script>

<template>
  <Card class="mb-8" data-testid="offer-variants-card">
    <CardHeader v-if="seen >= 2">
      <CardTitle>Варианты из поста</CardTitle>
      <CardDescription>
        ИИ увидел на фото {{ seen }}&nbsp;{{ variantsWord(seen) }}. Каждый станет отдельным товаром в одной группе вариаций: описание,
        раздел, бренд и цена — общие, вариант — в конце названия и в артикуле. Фото у всех пока одно, из поста; свои добавьте
        в карточке каждого варианта.
      </CardDescription>
    </CardHeader>
    <CardContent class="space-y-3 text-sm">
      <label class="flex items-start gap-2">
        <Checkbox v-model="enabled" class="mt-0.5" data-testid="variants-enabled" />
        <span v-if="seen >= 2">
          Завести каждый вариант отдельным товаром
          <span class="block text-xs text-muted-foreground">Поставщик не даёт выбрать цвет — снимите галочку, и заведётся один товар.</span>
        </span>
        <span v-else>
          Несколько цветов или видов — завести каждый отдельным товаром
          <span v-if="!enabled" class="block text-xs text-muted-foreground">ИИ вариантов на фото не нашёл. Видите их — поставьте галочку и впишите.</span>
        </span>
      </label>
      <template v-if="enabled">
        <p v-if="seen < 2" class="text-muted-foreground" data-testid="variants-manual">
          Каждый вариант станет отдельным товаром в одной группе вариаций: описание, раздел, бренд и цена — общие, вариант — в конце
          названия и в артикуле. Фото у всех пока одно, из поста.
        </p>
        <ul class="space-y-2" data-testid="variant-rows">
          <li v-for="(row, i) in rows" :key="row.key" class="flex items-center gap-2" data-testid="variant-row">
            <Input
              v-model="row.name"
              class="h-9 min-w-0 flex-1"
              placeholder="Цвет или вид"
              :aria-label="`Вариант ${i + 1}`"
              data-testid="variant-name"
            />
            <Input
              v-model.number="row.quantity"
              type="number"
              inputmode="numeric"
              min="1"
              :max="VARIANT_QTY_MAX"
              class="h-9 w-20 shrink-0 text-center tabular-nums"
              :aria-label="`Сколько заказать: ${row.name.trim() || `вариант ${i + 1}`}`"
              data-testid="variant-qty"
            />
            <span class="shrink-0">шт.</span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              class="size-9 shrink-0"
              :aria-label="`Убрать вариант ${row.name.trim() || i + 1}`"
              data-testid="variant-remove"
              @click="remove(row.key)"
            >
              <X class="size-4" />
            </Button>
          </li>
        </ul>
        <Button type="button" variant="outline" size="sm" data-testid="variant-add" @click="add">
          <Plus class="mr-2 size-4" />
          Добавить вариант
        </Button>
        <p class="text-muted-foreground" data-testid="variants-total">
          <template v-if="count >= 2">
            В заказ поставщику — {{ count }}&nbsp;{{ variantsWord(count) }}, всего {{ total }}&nbsp;шт. До приёмки варианты скрыты с сайта.
          </template>
          <template v-else>
            Вариантов меньше двух — заведётся один товар, как обычно.
          </template>
        </p>
        <p v-if="picked" class="text-xs text-muted-foreground" data-testid="variants-picked">
          Количество у каждого варианта — из «В заказ» на «Товарах поставщиков».
        </p>
      </template>
    </CardContent>
  </Card>
</template>
