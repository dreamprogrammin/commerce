<script setup lang="ts">
import type { ChildrenRow } from '@/types'
import { profilePageShell } from '@/lib/shell'
import { useChildrenStore } from '@/stores/publicStore/childrenStore'
import { formatChildAge } from '@/utils/formatChildAge'

definePageMeta({
  layout: 'shell',
  shell: profilePageShell,
  profileBare: true, // страница рисует собственные карточки, обёртка layout не нужна
})

useHead({
  title: 'Мои дети',
})

const childrenStore = useChildrenStore()
const { children, isLoading } = storeToRefs(childrenStore)

useAsyncData('children-list', () => childrenStore.fetchChildren(), {
  server: false,
})

const isDialogOpen = ref(false)
const isDeleteConfirmOpen = ref(false)
const childToDelete = ref<ChildrenRow | null>(null)
const editingChild = ref<ChildrenRow | null>(null)

function openForNew() {
  editingChild.value = null
  nextTick(() => {
    isDialogOpen.value = true
  })
}

function openForEdit(child: ChildrenRow) {
  editingChild.value = child
  nextTick(() => {
    isDialogOpen.value = true
  })
}

function triggerDeleteConfirmation(child: ChildrenRow) {
  childToDelete.value = child
  isDialogOpen.value = false
  nextTick(() => {
    isDeleteConfirmOpen.value = true
  })
}

async function handleDeleteConfirm() {
  if (!childToDelete.value)
    return
  await childrenStore.deleteChild(childToDelete.value.id)
  childToDelete.value = null
  isDeleteConfirmOpen.value = false
}

// Расчёт возраста живёт в utils/formatChildAge.ts — он покрыт тестами
</script>

<template>
  <ProfileShell>
    <div class="flex flex-col gap-[18px]">
      <!-- Шапка раздела -->
      <div
        class="rounded-[clamp(18px,2vw,22px)] border border-border bg-white p-[clamp(16px,2.2vw,24px)] shadow-sm"
      >
        <div class="flex flex-wrap items-start justify-between gap-3.5">
          <div>
            <h1 class="mb-[5px] text-[clamp(24px,2.8vw,30px)] font-extrabold tracking-[-0.025em]">
              Мои дети
            </h1>
            <p class="max-w-[520px] text-sm font-medium text-muted-foreground">
              Управляйте информацией о детях для персонализированных рекомендаций
            </p>
            <NuxtLink v-if="children.length" to="/podbor" class="-mb-2 mt-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-primary hover:underline">
              Посмотреть игрушки по возрасту
              <Icon name="lucide:arrow-right" class="size-4" />
            </NuxtLink>
          </div>
          <button type="button" class="ch-add-btn bg-gradient-to-br from-blue-400 to-blue-600" @click="openForNew">
            <Icon name="lucide:plus" class="size-[19px]" />
            Добавить
          </button>
        </div>
      </div>

      <ClientOnly>
        <!-- Скелетон: та же сетка, чтобы высота не прыгала -->
        <div v-if="isLoading && children.length === 0" class="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
          <div
            v-for="i in 2"
            :key="i"
            class="flex animate-pulse items-center gap-4 rounded-[20px] border border-border bg-white p-[18px] shadow-sm"
          >
            <div class="size-16 flex-none rounded-[18px] bg-muted" />
            <div class="min-w-0 flex-1">
              <div class="mb-2.5 h-5 w-32 rounded bg-muted" />
              <div class="flex gap-2">
                <div class="h-6 w-24 rounded-full bg-muted" />
                <div class="h-6 w-24 rounded-full bg-muted" />
              </div>
            </div>
          </div>
        </div>

        <!--
        Пустого состояния отдельной карточкой нет: пунктирная плитка «Добавить
        ребёнка» замыкает сетку и при нуле детей остаётся единственной — так же,
        как в макете.
      -->
        <div v-else class="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
          <button
            v-for="child in children"
            :key="child.id"
            type="button"
            class="ch-card shadow-sm hover:shadow-md"
            @click="openForEdit(child)"
          >
            <span
              class="ch-avatar"
              :class="child.gender === 'male'
                ? 'border-blue-200 bg-gradient-to-br from-blue-50 to-blue-100'
                : 'border-pink-200 bg-gradient-to-br from-pink-50 to-pink-100'"
            >
              <Icon
                :name="child.gender === 'male' ? 'fluent-emoji-flat:boy' : 'fluent-emoji-flat:girl'"
                class="size-10"
              />
            </span>

            <span class="min-w-0 flex-1 text-left">
              <span class="block truncate text-lg font-extrabold text-foreground">
                {{ child.name }}
              </span>
              <span class="mt-2.5 flex flex-wrap gap-2">
                <span class="ch-chip">
                  <Icon name="lucide:cake" class="size-[13px] text-muted-foreground" />
                  {{ formatChildAge(child.birth_date) }}
                </span>
                <span class="ch-chip">
                  <Icon name="lucide:calendar" class="size-[13px] text-muted-foreground" />
                  {{ new Date(child.birth_date).toLocaleDateString('ru-RU') }}
                </span>
              </span>
            </span>

            <!-- Декоративный, а не кнопка: кликабельна вся карточка -->
            <span class="ch-chevron">
              <Icon name="lucide:chevron-right" class="size-5" />
            </span>
          </button>

          <button type="button" class="ch-add-tile" @click="openForNew">
            <span class="ch-add-tile__icon">
              <Icon name="lucide:plus" class="size-6" />
            </span>
            <span class="text-[14.5px] font-bold">Добавить ребёнка</span>
          </button>
        </div>

        <template #fallback>
          <div class="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
            <div
              v-for="i in 2"
              :key="i"
              class="h-[100px] animate-pulse rounded-[20px] border border-border bg-white shadow-sm"
            />
          </div>
        </template>
      </ClientOnly>

      <ProfileChildFormDialog v-model:open="isDialogOpen" :child="editingChild" @remove="triggerDeleteConfirmation" />

      <!-- Диалог подтверждения удаления -->
      <AlertDialog v-model:open="isDeleteConfirmOpen">
        <AlertDialogContent class="rounded-3xl" @open-auto-focus.prevent>
          <AlertDialogHeader>
            <div class="mx-auto mb-4 flex size-16 items-center justify-center rounded-full bg-destructive/10">
              <Icon name="lucide:alert-circle" class="size-8 text-destructive" />
            </div>
            <AlertDialogTitle class="text-center text-xl">
              Вы уверены?
            </AlertDialogTitle>
            <AlertDialogDescription class="text-center text-base">
              Это действие необратимо. Все данные о ребенке <strong>«{{ childToDelete?.name }}»</strong> будут удалены безвозвратно.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter class="flex-col-reverse gap-2 sm:flex-row">
            <AlertDialogCancel class="w-full rounded-full sm:w-auto" @click="childToDelete = null">
              Отмена
            </AlertDialogCancel>
            <AlertDialogAction
              class="w-full rounded-full bg-destructive hover:bg-destructive/90 sm:w-auto"
              @click="handleDeleteConfirm"
            >
              Да, удалить
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  </ProfileShell>
</template>

<style scoped>
/* Стили ниже намеренно лежат в @layer components.

   Scoped-стиль в SFC по умолчанию компилируется ВНЕ слоёв, а утилиты
   Tailwind живут в @layer utilities. Беслойное правило бьёт слой независимо
   от специфичности, поэтому свой класс молча отменял бы утилиту на том же
   элементе (так на проекте умирали `hidden`, `lg:flex` и `gap-[...]`).

   Внутри слоя порядок нормальный: components объявлен раньше utilities, и
   утилита всегда перебивает класс. Значит раскладку можно править классом
   в разметке, не трогая этот блок.

   Подробности и порядок слоёв: docs/SCOPED_STYLES_TAILWIND_LAYERS.md */

@layer components {
  /*
   * Основная кнопка-пилюля. Сам градиент задаётся утилитами
   * (bg-gradient-to-br from-blue-400 to-blue-600) на элементе, а не здесь:
   * var(--color-blue-*) существует только пока какая-то утилита их использует,
   * иначе Tailwind 4 вырежет переменные и в проде кнопка станет прозрачной.
   */
  .ch-add-btn {
    flex: none;
    height: 46px;
    padding: 0 20px;
    border-radius: 999px;
    border: none;
    color: #fff;
    font-size: 14.5px;
    font-weight: 700;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    box-shadow: 0 8px 20px rgb(43 127 255 / 0.3);
    transition:
      transform 0.14s ease,
      box-shadow 0.14s ease;
  }

  .ch-add-btn:hover:not(:disabled) {
    transform: translateY(-2px);
    box-shadow: 0 12px 26px rgb(43 127 255 / 0.4);
  }

  .ch-add-btn:disabled {
    opacity: 0.6;
    cursor: default;
  }

  /*
   * Карточка ребёнка — кликабельна целиком, поэтому button, а не div.
   * Тени намеренно НЕ здесь, а утилитами shadow-sm / hover:shadow-md на элементе:
   * в макете покой = --shadow-sm, наведение = --shadow-md (см. tokens/shadows.css),
   * и это ровно шкала Tailwind. Репозиторный --elevation-card слабее (shadow-xs),
   * а --elevation-card-hover наоборот shadow-xl — обе мимо макета.
   */
  .ch-card {
    display: flex;
    align-items: center;
    gap: 16px;
    width: 100%;
    padding: 18px;
    border: 1px solid var(--border);
    border-radius: 20px;
    background: var(--card);
    cursor: pointer;
    text-align: left;
    transition:
      box-shadow 0.18s ease,
      transform 0.18s ease;
  }

  .ch-card:hover {
    transform: translateY(-2px);
  }

  .ch-avatar {
    flex: none;
    width: 64px;
    height: 64px;
    border-radius: 18px;
    border-width: 1px;
    border-style: solid;
    display: grid;
    place-content: center;
  }

  .ch-chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 5px 11px;
    border-radius: 999px;
    background: var(--muted);
    font-size: 12.5px;
    font-weight: 600;
    color: var(--foreground);
  }

  .ch-chevron {
    flex: none;
    width: 40px;
    height: 40px;
    border-radius: 999px;
    border: 1px solid var(--border);
    background: var(--card);
    color: var(--muted-foreground);
    display: grid;
    place-content: center;
    transition:
      border-color 0.15s ease,
      color 0.15s ease;
  }

  .ch-card:hover .ch-chevron {
    border-color: var(--primary);
    color: var(--primary);
  }

  /* Пунктирная плитка — она же пустое состояние */
  .ch-add-tile {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    min-height: 112px;
    padding: 20px;
    border: 2px dashed var(--rating-empty);
    border-radius: 20px;
    background: transparent;
    color: var(--muted-foreground);
    cursor: pointer;
    transition: all 0.16s ease;
  }

  .ch-add-tile:hover {
    border-color: var(--primary);
    color: var(--primary);
    background: var(--brand-surface);
  }

  .ch-add-tile__icon {
    display: grid;
    place-content: center;
    width: 44px;
    height: 44px;
    border-radius: 999px;
    background: var(--brand-surface);
    color: var(--primary);
  }
}
</style>
