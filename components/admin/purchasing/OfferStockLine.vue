<script setup lang="ts">
import type { StockMatch } from '@/utils/offerStock'
import { stockText } from '@/utils/offerStock'

/**
 * «Есть у нас» на «Товарах поставщиков» (2.12.2026): наш товар с тем же или
 * похожим артикулом — сколько его на складе, ссылка на карточку, чей он
 * поставщик и не лежит ли уже в заказе. Сверка — utils/offerStock.ts.
 */
const props = defineProps<{
  ours: StockMatch[]
  /** Одной строкой — в виде «Список» */
  compact?: boolean
}>()

const top = computed(() => props.ours[0]!)
const title = computed(() => `${top.value.kind === 'same' ? 'Есть у нас' : 'Похожий у нас'} · ${stockText(top.value.stock)}`)
const label = computed(() => `«${top.value.name}»${top.value.kind === 'similar' ? `, арт. ${top.value.sku}` : ''}`)
</script>

<template>
  <span v-if="compact" class="break-words text-xs" :class="top.kind === 'same' ? 'text-green-800' : 'text-amber-800'" :data-kind="top.kind" data-testid="offer-row-ours">
    <span class="font-semibold">{{ title }}</span> ·
    <NuxtLink :to="`/admin/products/${top.id}`" class="underline underline-offset-2">{{ label }}</NuxtLink>
  </span>
  <div v-else class="flex flex-col gap-0.5 rounded-lg px-2.5 py-2 text-xs leading-snug" :class="top.kind === 'same' ? 'bg-green-50 text-green-900' : 'bg-amber-50 text-amber-900'" :data-kind="top.kind" data-testid="offer-ours">
    <span class="font-semibold" data-testid="offer-ours-title">{{ title }}</span>
    <NuxtLink :to="`/admin/products/${top.id}`" class="line-clamp-2 break-words underline underline-offset-2" data-testid="offer-ours-link">
      {{ label }}
    </NuxtLink>
    <span v-if="top.supplier === 'other'" data-testid="offer-ours-supplier">Поставщик у нас — «{{ top.supplierName ?? 'другой' }}»</span>
    <span v-if="top.ordered" data-testid="offer-ours-ordered">Уже в заказе №{{ top.ordered.number }} — {{ top.ordered.quantity }} шт.</span>
    <span v-if="ours.length > 1" class="opacity-80">С похожим артикулом ещё: {{ ours.length - 1 }}</span>
  </div>
</template>
