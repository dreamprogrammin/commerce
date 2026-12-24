<script setup lang="ts">
import type { CouncilMessage, CouncilSpeaker } from '@/utils/council'
import { COUNCIL_SPEAKER_NAME } from '@/utils/council'
import { councilAsked, councilClock } from '@/utils/councilStage'

/*
 * Стенограмма «Совета»: что уже прозвучало за столом, целиком — в облачке
 * только начало. Идёт за сценой и всегда стоит у последней реплики: список
 * прижат к низу (column-reverse держит прокрутку там сам, без скрипта).
 */
defineProps<{
  lines: CouncilMessage[]
  /** Реплика, которая звучит сейчас */
  currentId: number | null
  /** Кто пишет следующую */
  writing: CouncilSpeaker | null
  /** Что написать, пока реплик нет */
  note: string
  /** Без своей прокрутки: на телефоне законченный совет читают целиком */
  free?: boolean
  /** Что ответил владелец — последней строкой */
  owner?: { at: string, text: string } | null
}>()
</script>

<template>
  <section class="flex flex-col overflow-hidden text-[#1C2740]" aria-label="Стенограмма" data-testid="council-talk">
    <h2 class="px-3.5 pb-1 pt-3 text-base font-extrabold leading-[22px] md:px-[18px] md:pt-[18px]">
      Стенограмма
    </h2>
    <p v-if="!lines.length && !writing && !owner" class="px-3.5 pb-[18px] pt-1 text-[15px] leading-[21px] text-[#5F6B7C] md:px-[18px] md:pb-5" data-testid="council-talk-empty">
      {{ note }}
    </p>
    <div v-else class="flex flex-col-reverse" :class="{ 'min-h-0 flex-1 overflow-y-auto [mask-image:linear-gradient(to_bottom,transparent_0,#000_14px)]': !free }">
      <ol class="flex shrink-0 flex-col gap-0.5 px-1.5 py-2 md:px-2 md:pb-3 md:pt-2.5" :class="{ 'min-h-full': !free }">
        <li
          v-for="m in lines"
          :key="m.id"
          class="flex gap-3 rounded-xl p-2 md:p-2.5"
          :class="{ 'bg-[#EAF2FE]': m.id === currentId }"
          data-testid="council-line"
          :data-speaker="m.speaker"
          :data-kind="m.kind"
          :data-current="m.id === currentId ? '' : undefined"
        >
          <span class="h-[38px] w-[42px] shrink-0 rounded-xl px-[3px] py-1" :class="m.id === currentId ? 'bg-white' : 'bg-[#F1F4F9]'">
            <AdminCouncilRobot :role="m.speaker" head />
          </span>
          <span class="flex min-w-0 flex-1 flex-col gap-px">
            <span class="flex items-baseline gap-2">
              <b class="min-w-0 flex-1 text-[15px] font-extrabold leading-5">
                {{ COUNCIL_SPEAKER_NAME[m.speaker] }}<span v-if="councilAsked(m)" class="font-semibold text-[#5F6B7C]"> → {{ councilAsked(m) }}</span>
              </b>
              <time :datetime="m.at" class="text-[13px] font-semibold leading-[19px] tabular-nums text-[#5F6B7C]">{{ councilClock(m.at, new Date(m.at)) }}</time>
            </span>
            <span class="text-[15px] font-medium leading-[21px] text-pretty [overflow-wrap:anywhere] md:text-base md:leading-[22px]" data-testid="council-line-body">{{ m.body }}</span>
            <!-- На какие цифры своего доклада опирается -->
            <span v-if="m.refs.length" class="text-xs leading-4 text-[#5F6B7C]" data-testid="council-line-refs">{{ m.refs.map(r => r.label).join(' · ') }}</span>
          </span>
        </li>
        <li v-if="owner" class="flex gap-3 rounded-xl p-2 md:p-2.5" data-testid="council-owner-line">
          <span class="flex h-[38px] w-[42px] shrink-0 items-center justify-center rounded-xl bg-[#1C2740] text-sm font-extrabold text-white" aria-hidden="true">Вы</span>
          <span class="flex min-w-0 flex-1 flex-col gap-px">
            <span class="flex items-baseline gap-2">
              <b class="min-w-0 flex-1 text-[15px] font-extrabold leading-5">Вы</b>
              <time :datetime="owner.at" class="text-[13px] font-semibold leading-[19px] tabular-nums text-[#5F6B7C]">{{ councilClock(owner.at, new Date(owner.at)) }}</time>
            </span>
            <span class="text-[15px] font-medium leading-[21px] md:text-base md:leading-[22px]">{{ owner.text }}</span>
          </span>
        </li>
        <li v-if="writing" class="px-2 py-1.5 text-sm font-semibold text-[#5F6B7C] md:px-2.5" data-testid="council-typing" :data-speaker="writing">
          {{ COUNCIL_SPEAKER_NAME[writing] }} пишет…
        </li>
      </ol>
    </div>
  </section>
</template>
