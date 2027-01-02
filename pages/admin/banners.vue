<script setup lang="ts">
import type { Json } from '@/types'
import type { BannerCardRow, HomeBannerPlace, PosterDesign } from '@/utils/bannerPoster'
import { useAdminBanners } from '@/composables/admin/useAdminBanners'
import { useSupabaseStorage } from '@/composables/menuItems/useSupabaseStorage'
import { BUCKET_NAME_BANNERS } from '@/constants'
import { drawPosterCard, posterHiddenReason } from '@/utils/bannerPoster'

definePageMeta({ layout: 'admin' })
useHead({ title: 'Баннеры на главной' })

const { rowsOf, old, isLoading, error, saving, setActive, move, save, remove } = useAdminBanners()
const { getVariantUrlWide } = useSupabaseStorage()

const PLACES: { id: HomeBannerPlace, title: string, where: string }[] = [
  { id: 'homepage_hero', title: 'Большой слайдер', where: 'Самый верх главной. Следом идут картинки из раздела «Слайды»' },
  { id: 'homepage_sections', title: 'Разделы', where: 'Листаются в «Популярных категориях»' },
  { id: 'homepage_brands', title: 'Бренды', where: 'Листаются в «Популярных брендах»' },
]

const places = computed(() => PLACES.map(place => ({
  ...place,
  look: place.id === 'homepage_hero' ? 'hero' as const : 'card' as const,
  banners: rowsOf(place.id).map((row) => {
    const reason = posterHiddenReason(row)
    return {
      row,
      card: drawPosterCard(row),
      reason,
      status: !row.is_active
        ? { text: 'Спрятан', variant: 'outline' as const }
        : reason
          ? { text: 'Спрятался сам', variant: 'destructive' as const }
          : { text: 'На главной', variant: 'default' as const },
    }
  }),
})))

const edited = ref<BannerCardRow | null>(null)
async function onSave(patch: { phrase: string, label: string | null, design: PosterDesign }) {
  if (edited.value && await save(edited.value.id, patch))
    edited.value = null
}

interface Doomed { id: string, title: string, image_url: string | null, design?: Json | null }

// Окно открывает свой признак, а не сам баннер: кнопка «Удалить» закрывает окно
// раньше своего @click, и баннер обнулился бы до удаления
const deleteOpen = ref(false)
const toDelete = ref<Doomed | null>(null)
function askDelete(banner: Doomed) {
  toDelete.value = banner
  deleteOpen.value = true
}
</script>

<template>
  <div class="container mx-auto max-w-5xl px-4 py-8">
    <h1 class="text-2xl font-bold md:text-3xl">
      Баннеры на главной
    </h1>
    <p class="mt-1 max-w-2xl text-sm text-muted-foreground">
      Цены, скидки и число товаров подставляются из каталога сами. Закончилась
      игрушка с картинки — баннер прячется и вернётся вместе с ней.
    </p>

    <div v-if="isLoading" class="py-12 text-center text-muted-foreground">
      Загружаем…
    </div>

    <div v-else-if="error" class="mt-6 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-destructive">
      {{ error.message }}
    </div>

    <template v-else>
      <section v-for="place in places" :key="place.id" class="mt-8" :data-testid="place.id">
        <h2 class="text-lg font-bold">
          {{ place.title }}
        </h2>
        <p class="mb-3 text-sm text-muted-foreground">
          {{ place.where }}
        </p>

        <p v-if="!place.banners.length" class="rounded-xl border border-dashed py-6 text-center text-sm text-muted-foreground">
          Баннеров нет
        </p>

        <div v-else class="flex flex-col gap-3">
          <Card v-for="({ row, card, reason, status }, i) in place.banners" :key="row.id" class="py-0" data-testid="banner">
            <CardContent class="flex flex-col gap-4 p-4 md:flex-row md:items-center">
              <div v-if="card" class="flex items-start gap-3 md:w-3/5" :class="{ 'opacity-60': !row.is_active || reason }">
                <AdminBannersPreview :card="card" :look="place.look" device="computer" class="min-w-0 flex-[2.4]" />
                <AdminBannersPreview :card="card" :look="place.look" device="phone" class="min-w-0 flex-1" />
              </div>

              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-2">
                  <Badge :variant="status.variant">
                    {{ status.text }}
                  </Badge>
                  <span class="font-semibold">{{ card?.name || row.phrase }}</span>
                </div>
                <p v-if="reason" class="mt-1 text-sm text-muted-foreground">
                  {{ row.is_active ? 'Причина' : 'Пока нельзя показать' }}: {{ reason }}
                </p>

                <div class="mt-3 flex items-center gap-2">
                  <Switch
                    :id="`banner-${row.id}`"
                    :model-value="row.is_active"
                    :disabled="saving"
                    @update:model-value="(on: boolean) => setActive(row, on)"
                  />
                  <Label :for="`banner-${row.id}`" class="cursor-pointer">Показывать</Label>
                </div>

                <div class="mt-3 flex flex-wrap gap-2">
                  <Button v-if="card" variant="outline" size="sm" @click="edited = row">
                    <Icon name="lucide:pencil" class="size-4" />
                    Изменить
                  </Button>
                  <Button variant="outline" size="sm" aria-label="Поднять выше" :disabled="saving || i === 0" @click="move(row, -1)">
                    <Icon name="lucide:arrow-up" class="size-4" />
                  </Button>
                  <Button variant="outline" size="sm" aria-label="Опустить ниже" :disabled="saving || i === place.banners.length - 1" @click="move(row, 1)">
                    <Icon name="lucide:arrow-down" class="size-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    class="text-destructive"
                    aria-label="Удалить"
                    :disabled="saving"
                    @click="askDelete({ ...row, title: row.phrase.replaceAll('\n', ' ') })"
                  >
                    <Icon name="lucide:trash-2" class="size-4" />
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </section>

      <section v-if="old.length" class="mt-8">
        <h2 class="text-lg font-bold">
          Старые баннеры
        </h2>
        <p class="mb-3 text-sm text-muted-foreground">
          На сайте не показываются нигде: места для них давно нет.
        </p>
        <div class="flex flex-col gap-3">
          <Card v-for="banner in old" :key="banner.id" class="py-0">
            <CardContent class="flex items-center gap-4 p-4">
              <img
                v-if="banner.image_url"
                :src="getVariantUrlWide(BUCKET_NAME_BANNERS, banner.image_url, 'sm') ?? undefined"
                alt=""
                loading="lazy"
                class="h-14 w-36 shrink-0 rounded-md bg-muted object-cover"
              >
              <span class="min-w-0 flex-1 truncate">{{ banner.title }}</span>
              <Button variant="outline" size="sm" class="text-destructive" aria-label="Удалить" :disabled="saving" @click="askDelete(banner)">
                <Icon name="lucide:trash-2" class="size-4" />
              </Button>
            </CardContent>
          </Card>
        </div>
      </section>
    </template>

    <ClientOnly>
      <AdminBannersEditor v-if="edited" :key="edited.id" :row="edited" :saving="saving" @close="edited = null" @save="onSave" />
    </ClientOnly>

    <AlertDialog v-model:open="deleteOpen">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Удалить баннер?</AlertDialogTitle>
          <AlertDialogDescription>
            «{{ toDelete?.title }}» удалится насовсем. Чтобы убрать его с главной на
            время, достаточно выключить «Показывать».
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Отмена</AlertDialogCancel>
          <AlertDialogAction
            class="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            @click="toDelete && remove(toDelete)"
          >
            Удалить
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>
</template>
