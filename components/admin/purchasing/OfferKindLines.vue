<script setup lang="ts">
import type { OfferKind } from '@/utils/offerKind'
import type { SerpCard } from '@/utils/serpCheck'
import { formatVolume } from '@/utils/marketDemand'
import { kindOursText } from '@/utils/offerKind'
import { plural } from '@/utils/restockOrder'
import { serpFewShops, serpOursText, serpRelatedText, serpShopsText } from '@/utils/serpCheck'

/**
 * Вид товара на карточке «Товаров поставщиков» (13.12.2026, utils/offerKind.ts):
 * показы сайта в Google и свои товары по словам запроса разбора ИИ, а не всей
 * темы. Стоит сразу под строкой с этим запросом; строки с запросом на карточке
 * нет — фраза здесь же. Ниже — выдача Google по этому запросу (utils/serpCheck.ts):
 * магазины или статьи, наше место, подсказки; не смотрели — кнопка.
 */
defineProps<{
  kind: OfferKind
  /** Запрос вида — когда его не показывает строка «Такое ищут как» */
  phrase?: string | null
  /** Выдача Google; null — миграции выдачи нет: ни строк, ни кнопки */
  serp?: { card: SerpCard | null, busy: boolean, error: string | null } | null
}>()
const emit = defineEmits<{ check: [] }>()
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
    <template v-if="serp">
      <span v-if="serp.card" class="break-words" :class="serpFewShops(serp.card) ? 'text-amber-700' : 'text-muted-foreground'" data-testid="offer-kind-serp">
        {{ serpShopsText(serp.card) }}{{ serp.card.ours ? ` · ${serpOursText(serp.card)}` : '' }}{{ serpFewShops(serp.card) ? ' · ищут узнать, а не купить' : '' }}
      </span>
      <span v-if="serp.card && serp.card.related.length" class="break-words text-muted-foreground" data-testid="offer-kind-related">{{ serpRelatedText(serp.card) }}</span>
      <button
        v-if="!serp.card"
        type="button"
        class="self-start text-left text-muted-foreground underline decoration-dotted underline-offset-2 hover:text-foreground disabled:no-underline"
        :disabled="serp.busy"
        data-testid="offer-kind-serp-check"
        @click="emit('check')"
      >
        {{ serp.busy ? 'Смотрю выдачу Google…' : 'Посмотреть выдачу Google' }}
      </button>
      <span v-if="serp.error" class="break-words text-red-700" data-testid="offer-kind-serp-error">{{ serp.error }}</span>
    </template>
  </div>
</template>
