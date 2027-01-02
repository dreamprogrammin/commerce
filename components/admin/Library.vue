<script setup lang="ts">
import type { AkPanel } from '@/utils/aiKnowledge'
import type { LibrarySource } from '@/utils/libraryFacts'
import type { LibraryShelfId } from '@/utils/libraryScene'
import type { LibraryPour } from '@/utils/libraryStage'
import { useElementSize } from '@vueuse/core'
import { useInjectedAgentWork } from '@/composables/admin/useAgentWork'
import { useBannerShelf } from '@/composables/admin/useBannerShelf'
import { useBuyerWords } from '@/composables/admin/useBuyerWords'
import { useLibraryStage } from '@/composables/admin/useLibraryStage'
import { libraryUpdated } from '@/utils/libraryFacts'
import { LIBRARY_DESK, LIBRARY_PHONE, LIBRARY_WIDE } from '@/utils/libraryScene'

/*
 * «Библиотека Ухтышки» на «Прокачать ИИ» — макет LibraryBoard.dc.html (Claude Design,
 * 23.12.2026), вместо «Команды агентов» и «Как это работает».
 *
 * Здесь только данные и кнопки: обход и наливы — из макета админки (useAgentWork),
 * кто куда идёт — useLibraryStage, рисует LibraryBoard. Свои запросы — «Как ищут
 * покупатели», общий с карточкой AkBuyerWords, и полка «Студии баннеров».
 */
const props = defineProps<{
  /** Ответ /api/admin/ai-knowledge; null — ещё грузится */
  panel: Extract<AkPanel, { state: 'ok' }> | null
  /** Перечитать его после правки на полке */
  reload: () => Promise<unknown>
}>()
const emit = defineEmits<{
  /** У библиотеки появилась своя главная кнопка — «Обновить» в заголовке бледнеет */
  main: [on: boolean]
}>()

const { data: buyer, refresh: rereadWords } = useBuyerWords()
const words = computed(() => buyer.value ? (buyer.value.state === 'ok' ? buyer.value.kinds : []).flatMap(k => k.words) : null)

const { data: banners, refresh: rereadBanners } = useBannerShelf()
// Фразы разбирают в студии: вернулись оттуда — перечитать
let left = false
onDeactivated(() => (left = true))
onActivated(() => {
  if (left)
    rereadBanners()
})

const work = useInjectedAgentWork()
// Оценщик посмотрел выдачу Google — слов прибавилось
watch(() => work.buy.steps.value.find(s => s.id === 'serp')?.status, (status) => {
  if (status === 'done')
    rereadWords()
})
const pour = computed<Record<LibraryPour, boolean>>(() => ({ gsc: work.refreshing.value, merchant: work.merchantRefreshing.value }))
const source = computed<LibrarySource>(() => ({
  panel: props.panel,
  drafts: work.drafts.value,
  words: words.value,
  view: work.view.value,
  running: work.running.value,
  pour: pour.value,
  buy: work.buy.steps.value,
  atCouncil: work.atCouncil.value,
  banners: banners.value,
}))

// Раскладку выбирает своё место, а не окно: слева ещё меню админки
const box = useTemplateRef<HTMLElement>('box')
const { width } = useElementSize(box)
const layout = computed(() => width.value >= LIBRARY_WIDE ? LIBRARY_DESK : LIBRARY_PHONE)
const scale = computed(() => layout.value === LIBRARY_DESK ? width.value / layout.value.w : Math.min(1.5, width.value / layout.value.w))
const phone = computed(() => width.value > 0 && layout.value === LIBRARY_PHONE)

const { stage, page } = useLibraryStage(() => source.value, () => layout.value)
watch(() => !!page.value.cta, on => emit('main', on), { immediate: true })

const shelf = ref<LibraryShelfId | null>(null)
// Страницу держит KeepAlive, а панель стоит прямо в body: сама она со страницей не уйдёт
onDeactivated(() => (shelf.value = null))
const updated = computed(() => libraryUpdated(source.value))

function refresh(tubes: LibraryPour[]) {
  if (tubes.includes('gsc'))
    work.refreshFromGoogle()
  if (tubes.includes('merchant'))
    work.refreshMerchant()
}
</script>

<template>
  <div class="lb" :class="{ 'lb-phone': phone }" data-testid="library">
    <div ref="box" class="lb-hold">
      <AdminLibraryBoard :page="page" :stage="stage" :scale="scale" :shelf="shelf" :pour="pour" @shelf="shelf = $event" @pour="refresh" />
    </div>
    <div class="lb-below">
      <AdminLibraryRoad :road="panel ? page.road : null" />
      <AdminLibraryLog :log="page.log" :money="page.money" :loading="!panel" />
    </div>
    <AdminLibraryPanel v-if="shelf && panel" :key="shelf" :shelf="shelf" :panel="panel" :total="page.counts[shelf]" :updated="updated[shelf] ?? null" :phone="phone" :reload="reload" :banners="banners ?? null" @close="shelf = null" />
  </div>
</template>

<style src="../../assets/css/library.css" />
