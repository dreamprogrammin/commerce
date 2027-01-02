<script setup lang="ts">
import { useElementSize } from '@vueuse/core'
import { useStudio } from '@/composables/admin/useBannerStudio'
import { useRoom } from '@/composables/admin/useStudioRoom'
import { formatTenge } from '@/utils/formatPrice'
import { STUDIO_PLACES } from '@/utils/studio/places'
import { ROOM_TIGHT } from '@/utils/studio/room'

/**
 * Мастерская робота «Дизайнер» — макет StudioBoard.dc.html (Claude Design,
 * 30.12.2026). Один экран, пять состояний: ничего не выбрано, игрушка выбрана,
 * робот работает, три варианта, доводка. Что где стоит — utils/studio/room.ts.
 */
const { subject, toy, photo, photoUrl, hero, cutting, place } = useStudio()
const { space, width, mode, layout, calm, needToy, asking, trouble, made, spares, changing, byHand } = useRoom()

const box = useTemplateRef<HTMLElement>('box')
const { width: free } = useElementSize(box)
watch(free, now => space.value = now, { immediate: true })
// На телефоне комната — длинный столбик: робот работает и баннер стоит в самом верху
watch(mode, (now) => {
  if (layout.value.phone && (now === 'work' || now === 'tune'))
    box.value?.scrollIntoView({ block: 'start', behavior: calm.value ? 'auto' : 'smooth' })
}, { flush: 'post' })

const LEFT = ['', 'Остался один вариант', 'Осталось два варианта', 'Три варианта готовы']
const pill = computed<{ tone: 'wait' | 'run' | 'ready' | 'fail', text: string } | null>(() => {
  switch (mode.value) {
    case 'start':
      return trouble.value ? { tone: 'fail', text: 'Не получилось' } : { tone: 'wait', text: 'Робот свободен' }
    case 'work':
      return { tone: 'run', text: 'Робот работает' }
    case 'tune':
      return null
  }
  if (trouble.value)
    return { tone: 'fail', text: 'Не получилось' }
  if (mode.value === 'pick')
    return { tone: 'ready', text: `${LEFT[made.value]}${spares.value ? `, в запасе ещё ${spares.value}` : ''}` }
  if (needToy.value)
    return { tone: 'wait', text: 'Нужна игрушка' }
  return hero.value ? { tone: 'ready', text: 'Игрушка вырезана' } : cutting.value ? { tone: 'run', text: 'Вырезаем игрушку…' } : { tone: 'wait', text: 'Нужно фото' }
})

const picture = computed(() => {
  const path = photo.value?.startsWith('blob:') ? photo.value : toy.value?.photos[0]
  return path ? photoUrl(path, 'sm') : null
})
/** «14 290 ₸, скидка 10%», у раздела — «от 1 990 ₸», у новинки — её адрес. */
const about = computed(() => {
  const s = subject.value
  if (!s)
    return ''
  if (s.about === 'link' || s.minPrice == null)
    return s.about === 'link' ? s.href : ''
  if (s.about !== 'product')
    return `от\u00A0${formatTenge(s.minPrice)}`
  return `${formatTenge(s.minPrice)}${s.maxDiscount ? `, скидка\u00A0${Math.round(s.maxDiscount)}%` : ''}`
})
</script>

<template>
  <div ref="box" class="sb-hold">
    <!-- Ширину узнаём в браузере; до этого место держит CSS -->
    <div v-if="!width" class="sb-wait" />
    <section
      v-else
      class="sb sb-room"
      :class="[`sb-mode-${mode}`, { 'sb-phone': layout.phone, 'sb-tight': !layout.phone && width < ROOM_TIGHT }]"
      :style="layout.phone ? { width: `${width}px` } : undefined"
      aria-label="Мастерская робота «Дизайнер»"
      :data-mode="mode"
      data-testid="studio-room"
    >
      <div class="sb-floor" :style="{ transform: `translateY(${layout.phone ? (mode === 'work' ? -262 : 0) : -layout.lift}px)` }">
        <svg viewBox="0 0 1062 310" preserveAspectRatio="none" aria-hidden="true"><path d="M0 45H1062 M0 110H1062 M160 0L120 45 M430 0L410 45 M700 0L712 45 M930 0L968 45 M270 45L220 110 M560 45L560 110 M840 45L890 110 M120 110L40 210 M420 110L396 210 M700 110L720 210 M980 110L1040 210" stroke="#F0E6D4" stroke-width="1.5" fill="none" /></svg>
      </div>

      <div class="sb-top">
        <div v-if="mode === 'tune'" class="sb-tabs sb-places" role="tablist" aria-label="Куда баннер">
          <button v-for="item in STUDIO_PLACES" :key="item.id" type="button" role="tab" :aria-selected="place === item.id" @click="place = item.id">
            {{ item.name }}
          </button>
        </div>
        <span v-if="pill" class="sb-pill" :class="`sb-tone-${pill.tone}`" role="status" data-testid="studio-pill"><i /><span>{{ pill.text }}</span></span>
        <div v-if="subject" class="sb-about" :class="{ 'sb-slim': mode === 'tune' && !layout.phone }">
          <img v-if="picture" :src="picture" alt="">
          <span><small>О чём баннер</small><span class="sb-what"><b data-testid="studio-subject" :title="subject.name">{{ subject.name }}</b><span>{{ about }}</span></span></span>
          <button type="button" class="sb-btn sb-quiet" :aria-expanded="changing" @click="changing = !changing">
            Сменить
          </button>
        </div>
        <button v-if="mode === 'pick' || (mode === 'toy' && !needToy)" type="button" class="sb-btn" @click="byHand">
          Сделать самому
        </button>
      </div>
      <p v-if="layout.phone && mode === 'pick' && trouble" class="sb-fail sb-oops" role="alert">
        {{ trouble }}
      </p>

      <AdminStudioScene v-if="!layout.phone || (mode !== 'tune' && !needToy)" />
      <AdminStudioSubject v-if="asking" />
      <AdminStudioStage v-if="mode === 'tune'" />
      <AdminStudioRobot />
    </section>
  </div>
</template>
