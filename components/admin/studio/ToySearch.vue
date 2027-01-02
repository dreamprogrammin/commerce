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
  <div class="sb-search">
    <span class="sb-glyph"><Icon name="lucide:search" class="size-5" /></span>
    <input v-model="query" type="search" class="sb-field" placeholder="Название или артикул" aria-label="Найти игрушку" autocomplete="off">
    <div v-if="found && !found.length" class="sb-found">
      <p>Не нашлось. В студии видны только игрушки в наличии и с фото.</p>
    </div>
    <ul v-else-if="found" class="sb-found">
      <li v-for="item in found" :key="item.id">
        <button type="button" data-testid="studio-toy" @click="pick(item)">
          <img :src="getVariantUrl(BUCKET_NAME_PRODUCT, item.photos[0]!, 'sm') ?? undefined" alt="" loading="lazy">
          <span>
            <b>{{ item.name }}</b>
            <small>{{ formatTenge(item.price) }}<template v-if="item.discount">, скидка&nbsp;{{ Math.round(item.discount) }}%</template></small>
          </span>
        </button>
      </li>
    </ul>
  </div>
</template>
