<script setup lang="ts">
import type { AdminPromptKind } from '@/constants/adminPrompts'
import { toast } from 'vue-sonner'
import { buildAdminPrompt } from '@/constants/adminPrompts'
import { adminFetch } from '@/utils/adminFetch'

/**
 * Кнопка «Скопировать промпт» в формах товара, раздела и бренда: кладёт в
 * буфер обмена промпт для нейросети с тем, что уже заполнено в форме
 * (constants/adminPrompts.ts). Контент-менеджер вставляет его в ChatGPT или
 * Claude, дописывает факты с коробки, а ответ раскладывает по полям формы.
 */
const props = defineProps<{
  kind: AdminPromptKind
  data?: Record<string, string | number | null | undefined>
  /**
   * Чьи запросы взять из «Прокачать ИИ» (3.12.2026): товар, раздел или
   * бренд формы; у нового товара id ещё нет — тогда по выбранному разделу.
   */
  knowledge?: { id?: string | null, category?: string | null }
}>()

/*
 * Знания грузятся заранее, а не по клику: буфер обмена Safari и Firefox
 * пускают только сразу по нажатию, ожидание сети между ними — отказ.
 * Не загрузились (миграции нет, сеть) — промпт без них, как раньше.
 */
const known = ref<{ queries: string, rules: string[] } | null>(null)
let asked = ''

async function loadKnowledge() {
  const query = {
    kind: props.kind,
    ...(props.knowledge?.id ? { id: props.knowledge.id } : {}),
    ...(props.knowledge?.category ? { category: props.knowledge.category } : {}),
  }
  const key = JSON.stringify(query)
  if (key === asked)
    return
  asked = key
  try {
    const res = await adminFetch<{ queries: string, rules: string[] }>('/api/admin/ai-knowledge/prompt', { query })
    if (asked === key)
      known.value = res
  }
  catch {
    if (asked === key)
      known.value = null
  }
}

onMounted(() => {
  watch(() => [props.kind, props.knowledge?.id, props.knowledge?.category], loadKnowledge, { immediate: true })
})

const copied = ref(false)
let resetTimer: ReturnType<typeof setTimeout> | null = null

async function writeClipboard(text: string) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text)
    return
  }
  // Без https (локальный стенд по IP) Clipboard API нет — старый способ.
  const area = document.createElement('textarea')
  area.value = text
  area.style.position = 'fixed'
  area.style.opacity = '0'
  document.body.appendChild(area)
  area.select()
  const ok = document.execCommand('copy')
  area.remove()
  if (!ok)
    throw new Error('copy failed')
}

async function copy() {
  const queries = known.value?.queries ?? ''
  const rules = known.value?.rules ?? []
  try {
    await writeClipboard(buildAdminPrompt(props.kind, { ...props.data, ...(queries ? { queries } : {}) }, rules))
    copied.value = true
    if (resetTimer)
      clearTimeout(resetTimer)
    resetTimer = setTimeout(() => (copied.value = false), 2500)
    const added = [queries ? 'запросы из Google' : '', rules.length ? 'правила' : ''].filter(Boolean).join(' и ')
    toast.success('Промпт скопирован', {
      description: `Вставьте в ChatGPT или Claude, допишите факты с коробки в блок ДАННЫЕ.${added ? ` Из «Прокачать ИИ» добавлены ${added}.` : ''}`,
    })
  }
  catch {
    toast.error('Не удалось скопировать', { description: 'Браузер не дал доступ к буферу обмена.' })
  }
}

onBeforeUnmount(() => {
  if (resetTimer)
    clearTimeout(resetTimer)
})
</script>

<template>
  <Button type="button" variant="outline" size="sm" @click="copy">
    <Icon :name="copied ? 'lucide:check' : 'lucide:clipboard-copy'" class="w-4 h-4 mr-1.5" />
    {{ copied ? 'Скопировано' : 'Промпт для нейросети' }}
  </Button>
</template>
