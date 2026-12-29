<script setup lang="ts">
import type { Database } from '@/types'
import type { StudioToy } from '@/utils/studio/subject'
import { useDebounceFn } from '@vueuse/core'
import { useSupabaseStorage } from '@/composables/menuItems/useSupabaseStorage'
import { BUCKET_NAME_PRODUCT } from '@/constants'
import { formatTenge } from '@/utils/formatPrice'
import { findToys } from '@/utils/studio/subject'

/** Найти игрушку по названию или артикулу: в наличии и с фото. */
const emit = defineEmits<{ pick: [toy: StudioToy] }>()

const supabase = useSupabaseClient<Database>()
const { getVariantUrl } = useSupabaseStorage()

const query = ref('')
const found = shallowRef<StudioToy[] | null>(null)

const search = useDebounceFn(async () => {
  const asked = query.value
  const toys = asked.trim().length < 2 ? null : await findToys(supabase, asked).catch(() => [])
  if (asked === query.value)
    found.value = toys
}, 300)
watch(query, search)

function pick(toy: StudioToy) {
  emit('pick', toy)
  query.value = ''
  found.value = null
}
</script>

<template>
  <div>
    <div class="relative">
      <Icon name="lucide:search" class="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input v-model="query" type="search" placeholder="Название или артикул" aria-label="Найти игрушку" class="pl-9" />
    </div>
    <p v-if="found && !found.length" class="mt-3 text-sm text-muted-foreground">
      Не нашлось. В студии видны только игрушки в наличии и с фото.
    </p>
    <ul v-else-if="found" class="mt-2 max-h-72 divide-y overflow-y-auto rounded-lg border">
      <li v-for="item in found" :key="item.id">
        <button type="button" class="flex w-full items-center gap-3 p-2 text-left hover:bg-muted" data-testid="studio-toy" @click="pick(item)">
          <img :src="getVariantUrl(BUCKET_NAME_PRODUCT, item.photos[0]!, 'sm') ?? undefined" alt="" loading="lazy" class="size-11 shrink-0 rounded-md bg-white object-contain">
          <span class="min-w-0 flex-1">
            <span class="line-clamp-2 text-sm leading-snug">{{ item.name }}</span>
            <span class="text-xs text-muted-foreground">
              {{ formatTenge(item.price) }}<template v-if="item.discount">, скидка {{ Math.round(item.discount) }}%</template>
            </span>
          </span>
        </button>
      </li>
    </ul>
  </div>
</template>
