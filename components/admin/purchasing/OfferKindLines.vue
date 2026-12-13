<script setup lang="ts">
import type { OfferKind } from '@/utils/offerKind'
import { formatVolume } from '@/utils/marketDemand'
import { kindOursText } from '@/utils/offerKind'
import { plural } from '@/utils/restockOrder'

/**
 * Вид товара на карточке «Товаров поставщиков» (13.12.2026, utils/offerKind.ts):
 * показы сайта в Google и свои товары по словам запроса разбора ИИ, а не всей
 * темы. Стоит сразу под строкой с этим запросом; строки с запросом на карточке
 * нет — фраза здесь же.
 */
defineProps<{
  kind: OfferKind
  /** Запрос вида — когда его не показывает строка «Такое ищут как» */
  phrase?: string | null
}>()
</script>

<template>
  <div class="flex flex-col gap-0.5" data-testid="offer-kind">
    <span v-if="phrase" class="break-words text-muted-foreground">
      Такое ищут как<span class="text-[13px] font-semibold text-foreground" data-testid="offer-kind-phrase">{{ ` «${phrase}»` }}</span>
    </span>
    <span v-if="kind.site" class="break-words text-muted-foreground" data-testid="offer-kind-site">
      Google показал сайт {{ formatVolume(kind.site.impressions) }} {{ plural(kind.site.impressions, 'раз', 'раза', 'раз') }} за 3 месяца<template v-if="kind.site.top">
        · «{{ kind.site.top }}»
      </template>
    </span>
    <span :class="kind.ourTotal ? 'text-muted-foreground' : 'font-semibold text-red-700'" data-testid="offer-kind-ours">{{ kindOursText(kind) }}</span>
  </div>
</template>
