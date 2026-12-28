<script setup lang="ts">
/**
 * Окно «Добавить ребёнка» / «Редактировать данные» — для «Моих детей» и для
 * подбора игрушек (`/podbor`). Закрывается, только если запись сохранилась: об
 * успехе и об ошибке говорит `childrenStore`.
 */
import type { ChildrenRow } from '@/types'
import type { PickerGender } from '@/utils/toyPicker'
import { BIRTHDAY_BONUS } from '@/constants'
import { useChildrenStore } from '@/stores/publicStore/childrenStore'

const props = defineProps<{
  /** Кого правим; без него — новая запись. */
  child?: ChildrenRow | null
  /** Пол для новой записи, если он уже известен. */
  gender?: PickerGender | null
}>()
const emit = defineEmits<{
  added: [child: ChildrenRow]
  /** Нажали «Удалить» — подтверждение спрашивает страница. */
  remove: [child: ChildrenRow]
}>()
const open = defineModel<boolean>('open', { required: true })

const childrenStore = useChildrenStore()
const { children, isLoading } = storeToRefs(childrenStore)

const GENDERS = [
  { value: 'female', label: 'Девочка', icon: 'fluent-emoji-flat:girl' },
  { value: 'male', label: 'Мальчик', icon: 'fluent-emoji-flat:boy' },
] as const

const formData = ref<{ name: string, gender: PickerGender, birth_date: string }>({ name: '', gender: 'female', birth_date: '' })
const today = ref('')

watch(open, (isOpen) => {
  if (!isOpen)
    return
  today.value = new Date().toLocaleDateString('sv-SE')
  formData.value = {
    name: props.child?.name ?? '',
    gender: (props.child?.gender ?? props.gender ?? 'female') as PickerGender,
    birth_date: props.child?.birth_date.slice(0, 10) ?? '',
  }
})

async function handleSubmit() {
  if (props.child) {
    if (await childrenStore.updateChild(props.child.id, { ...formData.value }))
      open.value = false
    return
  }
  const added = await childrenStore.addChild({ ...formData.value })
  if (!added)
    return
  open.value = false
  emit('added', added)
}
</script>

<template>
  <Dialog v-model:open="open">
    <!--
      [&>button]:hidden убирает штатный крестик shadcn. Именно утилитой, а не
      scoped-правилом: класс из этого пропа `cn()` кладёт прямо на элемент
      контента, тогда как scoped-атрибут data-v-* уходит на корень обёртки
      (DialogPortal → Teleport) и до контента не доезжает.
      Наши кнопки лежат внутри DialogHeader и form, прямыми потомками не
      являются и под селектор не попадают.
    -->
    <DialogContent
      class="rounded-3xl sm:max-w-[460px] [&>button]:hidden"
      @open-auto-focus.prevent
    >
      <DialogHeader>
        <div class="flex items-center justify-between gap-3">
          <DialogTitle class="text-[21px] font-extrabold tracking-[-0.02em]">
            {{ child ? 'Редактировать данные' : 'Добавить ребёнка' }}
          </DialogTitle>
          <!-- Свой крестик вместо штатного: в макете это кружок 38px с рамкой.
               Править общий components/ui/dialog/DialogContent.vue нельзя —
               он обслуживает все диалоги приложения. -->
          <button
            type="button"
            class="ch-close"
            aria-label="Закрыть"
            @click="open = false"
          >
            <Icon name="lucide:x" class="size-[19px]" />
          </button>
        </div>
        <DialogDescription class="sr-only">
          Эта информация поможет нам рекомендовать наиболее подходящие товары.
        </DialogDescription>
      </DialogHeader>

      <form class="space-y-[18px]" @submit.prevent="handleSubmit">
        <div>
          <Label for="name" class="mb-[7px] block text-[13.5px] font-bold">Имя</Label>
          <Input
            id="name"
            v-model="formData.name"
            placeholder="Например, Алма"
            class="h-12 rounded-[13px] text-[15px]"
            required
          />
        </div>

        <div>
          <span class="mb-[7px] block text-[13.5px] font-bold">Пол</span>
          <div class="flex gap-2.5">
            <button
              v-for="option in GENDERS"
              :key="option.value"
              type="button"
              class="ch-gender"
              :class="formData.gender === option.value ? 'ch-gender--on' : ''"
              :aria-pressed="formData.gender === option.value"
              @click="formData.gender = option.value"
            >
              <Icon :name="option.icon" class="size-[19px]" />
              {{ option.label }}
            </button>
          </div>
        </div>

        <div>
          <Label for="birth_date" class="mb-[7px] block text-[13.5px] font-bold">Дата рождения</Label>
          <Input
            id="birth_date"
            v-model="formData.birth_date"
            type="date"
            :max="today"
            class="h-12 rounded-[13px] text-[15px]"
            required
          />
          <!-- Подарков не больше трёх в год — четвёртому ребёнку не обещаем -->
          <p v-if="!child && children.length < 3" class="mt-2 flex items-start gap-1.5 text-[13px] leading-snug text-muted-foreground">
            <Icon name="lucide:gift" class="mt-px size-4 shrink-0 text-orange-500" />
            За неделю до дня рождения подарим {{ BIRTHDAY_BONUS }}
          </p>
        </div>

        <DialogFooter class="flex flex-col-reverse gap-2.5 pt-1.5 sm:flex-row sm:justify-between">
          <button
            v-if="child"
            type="button"
            class="ch-btn-ghost text-destructive"
            @click="emit('remove', child)"
          >
            <Icon name="lucide:trash-2" class="size-[18px]" />
            Удалить
          </button>
          <div class="flex justify-end gap-2.5">
            <button type="button" class="ch-btn-ghost text-foreground" @click="open = false">
              Отмена
            </button>
            <button
              type="submit"
              class="inline-flex h-[46px] items-center gap-2 rounded-full bg-gradient-to-br from-blue-400 to-blue-600 px-6 text-[14.5px] font-bold text-white shadow-[0_8px_20px_rgb(43_127_255/0.3)] transition-[transform,box-shadow] duration-150 enabled:hover:-translate-y-0.5 enabled:hover:shadow-[0_12px_26px_rgb(43_127_255/0.4)] disabled:opacity-60"
              :disabled="isLoading"
            >
              <Icon name="lucide:check" class="size-[18px]" />
              {{ isLoading ? 'Сохранение...' : 'Сохранить' }}
            </button>
          </div>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>

<style scoped>
/* @layer components — см. docs/SCOPED_STYLES_TAILWIND_LAYERS.md */
@layer components {
  .ch-close {
    flex: none;
    width: 38px;
    height: 38px;
    border-radius: 999px;
    border: 1px solid var(--border);
    background: var(--card);
    color: var(--muted-foreground);
    cursor: pointer;
    display: grid;
    place-content: center;
    transition: background 0.15s ease;
  }

  .ch-close:hover {
    background: var(--muted);
  }

  /*
   * Форма кнопки без цвета текста: цвет задаётся утилитой на месте
   * (text-foreground у «Отмены», text-destructive у «Удалить»).
   * Пока color жил здесь, он отменял text-destructive и кнопка удаления
   * была не красной — scoped-правило вне слоёв бьёт @layer utilities.
   */
  .ch-btn-ghost {
    height: 46px;
    padding: 0 20px;
    border-radius: 999px;
    border: 1px solid var(--border);
    background: var(--card);
    font-size: 14.5px;
    font-weight: 700;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    transition: background 0.15s ease;
  }

  .ch-btn-ghost:hover {
    background: var(--muted);
  }

  /* Переключатель пола вместо Select — как в макете */
  .ch-gender {
    flex: 1;
    height: 48px;
    border-radius: 13px;
    border: 1px solid var(--input);
    background: var(--card);
    color: var(--foreground);
    font-size: 14px;
    font-weight: 700;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    transition: all 0.15s ease;
  }

  .ch-gender--on {
    border: 2px solid var(--primary);
    background: var(--brand-surface);
    color: var(--primary);
  }
}
</style>
