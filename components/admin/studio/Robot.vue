<script setup lang="ts">
import type { RobotVariant } from '@/composables/admin/useBannerRobot'
import { ROBOT_STEPS, useBannerRobot } from '@/composables/admin/useBannerRobot'
import { useStudio } from '@/composables/admin/useBannerStudio'

/** Робот «Дизайнер»: три готовых баннера одним нажатием и правки словами. */
const studio = useStudio()
const { step, problem, variants, tenge, canRun, run, reject } = useBannerRobot(studio)

const wish = ref('')
const HINTS = ['Веселее', 'Без шуток', 'Короче', 'На казахском']

const status = computed(() => step.value === 'cut' && studio.step.value === 'model'
  ? `Качает нейросеть для вырезки: ${Math.round(studio.loaded.value * 100)}%. Это один раз`
  : step.value && ROBOT_STEPS[step.value])

const taken = shallowRef<RobotVariant | null>(null)
async function take(variant: RobotVariant) {
  taken.value = variant
  await studio.take(variant)
  document.querySelector('#banner')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
}
</script>

<template>
  <Card class="py-0">
    <CardContent class="p-4">
      <div class="flex items-center gap-3">
        <span class="size-12 shrink-0"><AdminCouncilRobot role="designer" head :mood="step ? 'think' : 'calm'" /></span>
        <div class="min-w-0">
          <h2 class="font-semibold">
            Робот «Дизайнер»
          </h2>
          <p class="text-sm text-muted-foreground">
            Придумает фразы и соберёт три баннера. Около 25–50 ₸ за раз.
          </p>
        </div>
      </div>

      <form class="mt-3 grid gap-2" @submit.prevent="run(wish)">
        <Label for="studio-wish">{{ variants.length ? 'Что изменить' : 'Пожелание, если есть' }}</Label>
        <div class="flex flex-wrap gap-2">
          <Input id="studio-wish" v-model="wish" maxlength="300" placeholder="Например: сделай смешнее, для мальчика 5 лет" class="min-w-56 flex-1" />
          <Button type="submit" :disabled="!!step || !canRun">
            <Icon name="lucide:sparkles" class="size-4" />
            {{ variants.length ? 'Ещё три' : 'Придумать три баннера' }}
          </Button>
        </div>
        <div class="flex flex-wrap gap-1.5">
          <button v-for="hint in HINTS" :key="hint" type="button" class="rounded-full border px-2.5 py-1 text-xs hover:bg-muted" @click="wish = hint">
            {{ hint }}
          </button>
        </div>
      </form>
      <p v-if="!canRun" class="mt-2 text-sm text-muted-foreground">
        {{ studio.subject.value ? 'Сначала выберите игрушку и фото.' : 'Сначала выберите, о чём баннер.' }}
      </p>
      <p v-if="status" class="mt-3 text-sm text-muted-foreground" role="status">
        {{ status }}
      </p>
      <p v-if="problem" class="mt-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive" role="alert">
        {{ problem }}
      </p>

      <ul v-if="variants.length" class="mt-4 grid gap-4 sm:grid-cols-3">
        <li v-for="variant in variants" :key="variant.look.phrase" class="flex min-w-0 flex-col" data-testid="studio-variant">
          <AdminStudioSketch :variant="variant" />
          <p class="mt-1.5 text-sm font-medium">
            «{{ variant.look.phrase }}»
          </p>
          <p v-if="variant.why" class="text-xs text-muted-foreground">
            {{ variant.why }}
          </p>
          <p v-if="variant.dirty" class="text-xs text-amber-700">
            Вырезано неровно — подчистите или возьмите другое фото.
          </p>
          <div class="mt-auto flex gap-2 pt-2">
            <Button size="sm" :variant="taken === variant ? 'secondary' : 'default'" @click="take(variant)">
              {{ taken === variant ? 'Взято' : 'Взять' }}
            </Button>
            <Button size="sm" variant="ghost" @click="reject(variant)">
              Не то
            </Button>
          </div>
        </li>
      </ul>
      <p v-if="tenge" class="mt-3 text-xs text-muted-foreground">
        Потрачено на этот баннер: около {{ tenge }} ₸
      </p>
    </CardContent>
  </Card>
</template>
