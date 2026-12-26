<script setup lang="ts">
import type { WarehouseGood } from '@/utils/warehouse'
import { formatPrice } from '@/utils/formatPrice'
import { priceLines } from '@/utils/warehouse'

/**
 * Цены на товар у поставщиков — справа от списка «Пора заказать», а на узком
 * экране под строкой (24.12.2026). Только показывает: заказ уходит поставщику
 * товара, сменить его можно в карточке.
 */
const props = defineProps<{ good: WarehouseGood, supplier: string | null }>()
const lines = computed(() => priceLines(props.good, props.supplier))
const max = computed(() => Math.max(1, ...lines.value.map(l => l.price)))
const gain = computed(() => props.good.costPrice && props.good.price > 0 ? props.good.price - props.good.costPrice : null)
const day = (iso: string) => new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'Asia/Almaty' })
</script>

<template>
  <div class="flex flex-col gap-3.5" data-testid="warehouse-price">
    <ul v-if="lines.length" class="flex flex-col gap-2">
      <li v-for="(l, i) in lines" :key="i" class="flex flex-col gap-1.5 rounded-2xl border px-3.5 py-3" :class="l.own ? 'border-primary bg-primary/5' : ''" data-testid="warehouse-price-line">
        <span class="flex flex-wrap items-baseline justify-between gap-x-2">
          <b class="min-w-0 text-[15px]">{{ l.supplier }}</b>
          <b class="whitespace-nowrap text-[17px] tabular-nums">{{ formatPrice(l.price) }} ₸</b>
        </span>
        <span v-if="lines.length > 1" class="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
          <span class="block h-full rounded-full" :class="l.best ? 'bg-green-600' : 'bg-slate-400'" :style="{ width: `${l.price / max * 100}%` }" />
        </span>
        <span class="flex flex-wrap gap-x-2.5 text-[13px] text-muted-foreground">
          <span v-if="l.own">закупочная из карточки</span>
          <a v-else-if="l.postUrl" :href="l.postUrl" target="_blank" rel="noopener" class="text-primary hover:underline">пост от {{ day(l.postedAt!) }}</a>
          <span v-if="l.note">{{ l.note }}</span>
          <b v-if="l.best" class="text-green-800">дешевле всех</b>
          <span v-else-if="l.over">дороже на {{ formatPrice(l.over) }} ₸</span>
        </span>
      </li>
    </ul>
    <p v-else class="text-sm text-muted-foreground">
      Закупочной цены нет: впишите её в карточке товара.
    </p>
    <p v-if="lines.length === 1" class="text-[13px] text-muted-foreground">
      У других поставщиков этого товара в постах не нашлось.
    </p>
    <div v-if="gain != null" class="flex justify-between gap-3 rounded-2xl px-3.5 py-3 text-sm" :class="gain > 0 ? 'bg-green-100 text-green-900' : 'bg-red-600/10 text-red-800'">
      <span>{{ gain > 0 ? 'Заработаем с одной штуки' : 'Продаём дешевле закупки' }}</span>
      <b class="whitespace-nowrap text-base">{{ formatPrice(gain) }} ₸</b>
    </div>
    <NuxtLink :to="`/admin/products/${good.id}`" class="self-start text-sm font-semibold text-primary hover:underline">
      Открыть карточку товара
    </NuxtLink>
  </div>
</template>
