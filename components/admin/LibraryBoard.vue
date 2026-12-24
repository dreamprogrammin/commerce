<script setup lang="ts">
import type { LibraryPage } from '@/utils/libraryFacts'
import type { LibraryRobotId, LibraryShelfId, LibraryTubeId } from '@/utils/libraryScene'
import type { LibraryPour, LibraryStage } from '@/utils/libraryStage'
import type { LibraryFocus } from '@/utils/libraryView'
import { onKeyStroke } from '@vueuse/core'
import { libraryDeeds } from '@/utils/libraryFacts'
import { LIBRARY_ROBOTS, LIBRARY_TUBES } from '@/utils/libraryScene'
import { libraryGlue, libraryOf, libraryView } from '@/utils/libraryView'

/*
 * Карточка «Библиотеки Ухтышки» — макет LibraryBoard.dc.html (Claude Design, 23.12.2026).
 *
 * Дом рисуется в условных пикселях и увеличивается целиком: компьютер 1062 × 620,
 * телефон 358 × 672. Каждая вещь — свой элемент со своим местом (libraryView);
 * едут transform и opacity. Какой сейчас кадр — решает useLibraryStage.
 */
const props = defineProps<{
  /** Кадр: меняется вместе со сценой */
  page: LibraryPage
  stage: LibraryStage
  /** Во сколько раз увеличен дом; 0 — место ещё не измерено */
  scale: number
  /** Открытая полка: она и дорожки к ней горят, пока открыта панель */
  shelf: LibraryShelfId | null
  /** Какие трубы наливаются прямо сейчас */
  pour: Record<LibraryPour, boolean>
}>()
const emit = defineEmits<{
  shelf: [id: LibraryShelfId]
  pour: [tubes: LibraryPour[]]
}>()

const L = computed(() => props.stage.L)
const wide = computed(() => L.value.id === 'desk')
/** Сцена чуть меньше макета — подписи держат 12 px */
const up = computed(() => Math.max(1, +(1 / (props.scale || 1)).toFixed(3)))

// ---------- на что навели и что открыли ----------

type Open = { kind: 'tube', id: LibraryTubeId } | { kind: 'robot', id: LibraryRobotId }
const hover = ref<LibraryFocus>({ shelf: null, robot: null })
const open = ref<Open | null>(null)
const focus = computed<LibraryFocus>(() => hover.value.shelf || hover.value.robot ? hover.value : { shelf: open.value ? null : props.shelf, robot: open.value?.kind === 'robot' ? open.value.id : null })
function on(shelf: LibraryShelfId | null = null, robot: LibraryRobotId | null = null) {
  hover.value = { shelf, robot }
}
function close() {
  open.value = null
  on()
}
onKeyStroke('Escape', close)
// На телефоне карточка стоит прямо в body: ушли со страницы — KeepAlive её не заберёт
onDeactivated(close)

const view = computed(() => libraryView(L.value, props.stage, props.page, focus.value, up.value))

function openShelf(id: LibraryShelfId, event: MouseEvent) {
  close()
  emit('shelf', id)
  // На телефоне панель снизу: полка поднимается над ней, чтобы были видны дорожки
  if (!wide.value)
    (event.currentTarget as HTMLElement).scrollIntoView({ block: 'start', behavior: 'smooth' })
}

/** Карточка трубы или робота: под подписью трубы, сбоку от робота, в зале — над его головой */
const card = computed(() => {
  const o = open.value
  if (!o)
    return null
  const k = props.scale
  const put = (x: number, y: number, above = false) => wide.value
    ? { left: `${Math.max(8, Math.min(L.value.w * k - 300, x * k))}px`, top: `${y * k}px`, translate: above ? '0 -100%' : undefined }
    : undefined
  if (o.kind === 'tube') {
    const t = L.value.tubes[o.id].tag
    // Обе трубы Google открывает один ключ: без него не нальётся и Merchant Center
    const closed = o.id !== 'dfs' && props.page.noKey
    const mail = o.id === 'dfs' ? null : props.page.mail[o.id]
    return {
      title: LIBRARY_TUBES[o.id].title,
      what: libraryGlue(LIBRARY_TUBES[o.id].what),
      at: closed ? 'Нужен ключ Search Console' : o.id === 'dfs' ? (props.page.counts.demand ? `${libraryOf(props.page.counts.demand, props.page.phrases)} фраз с цифрой` : 'Цифр ещё нет') : mail ? `Почта пришла: ${mail}${o.id === 'merchant' && props.page.denied ? `. Не допущено к показу — ${props.page.denied.toLocaleString('ru-RU')}` : ''}` : 'Почты ещё не было',
      tube: o.id === 'dfs' ? null : o.id,
      closed,
      style: put(t.right ? t.x - 292 / k : t.x, t.y + t.h + 8),
    }
  }
  const b = props.stage.bots[o.id]
  const deeds = libraryDeeds(props.page.log, o.id)
  return {
    title: LIBRARY_ROBOTS[o.id].name,
    robot: o.id,
    job: LIBRARY_ROBOTS[o.id].job,
    deeds,
    what: deeds.length ? null : props.page.mode === 'first' ? 'Дел ещё не было: сначала нужна почта из Google.' : null,
    style: b.floor === 1 ? put(b.x - 146 / k, b.y - 98, true) : put(b.x + 38, L.value.floor[b.floor]!.top + 40),
  }
})
const busy = computed(() => props.pour.gsc || props.pour.merchant)

/** Значки на доске: ждёт, идёт, готово, нечего делать, сбой */
const MARK = {
  done: { r: 7, bg: '#D3F3DF', ring: 'none', ink: '#148345', d: 'M4.4 7.8L6.7 10L10.8 5.4' },
  run: { r: 6, bg: '#fff', ring: '#C9DDFB', ink: '#2F80ED', d: 'M7.5 1.5A6 6 0 0 1 12.7 10.5' },
  wait: { r: 6, bg: '#fff', ring: '#C6CFDC', ink: 'none', d: 'M0 0' },
  skip: { r: 7, bg: '#EEF1F5', ring: 'none', ink: '#7B8798', d: 'M4.8 7.5H10.2' },
  fail: { r: 7, bg: '#FFE0DB', ring: 'none', ink: '#C4311C', d: 'M5 5L10 10M10 5L5 10' },
}
const path = computed(() => wide.value ? { under: 8, line: 4, dash: '9 7', dot: 6 } : { under: 6, line: 3, dash: '7 5', dot: 4.5 })
</script>

<template>
  <section class="lb-card" :class="{ 'lb-loading': view.loading }" aria-label="Библиотека Ухтышки" data-testid="library-board" :data-mode="page.mode">
    <div class="lb-top" role="status" :style="wide ? { top: `${Math.round(11 * Math.min(1.6, scale * scale))}px` } : undefined">
      <span class="lb-pill" :class="`lb-tone-${page.tone}`" data-testid="library-pill"><i /><span>{{ page.pill }}</span></span>
      <span class="lb-line" data-testid="library-line">{{ libraryGlue(page.line) }}</span>
      <NuxtLink v-if="page.link" :to="page.link.to" class="lb-line">
        {{ page.link.text }}
      </NuxtLink>
      <NuxtLink v-if="page.cta?.does === 'drafts'" to="/admin/ai-drafts" class="lb-main" data-testid="library-main">
        {{ page.cta.text }}
      </NuxtLink>
      <button v-else-if="page.cta" type="button" class="lb-main" :disabled="busy" data-testid="library-main" @click="emit('pour', ['gsc', 'merchant'])">
        {{ page.cta.text }}
      </button>
    </div>

    <!-- Высоту держит CSS: страница не прыгает, пока место не измерено. На сервере scale — 0, дома там нет -->
    <div class="lb-view">
      <div v-if="scale" class="lb-scene" :style="{ ...view.size, 'transform': scale === 1 ? 'none' : `scale(${scale})`, '--k': L.k, '--up': up }">
        <!-- дом, полки, трубы, лифт, мебель, тележки: каждая вещь — отдельный элемент -->
        <div v-for="q in view.pieces" :key="q.key" class="lb-piece" :class="q.css" :data-key="q.key" :style="q.style">
          <div class="lb-fill" :class="q.inner">
            <AdminLibraryThing :name="q.name" :w="q.w" :h="q.h" :options="q.options" />
          </div>
        </div>

        <span class="lb-counting" :class="{ 'lb-on': view.counting.shown }" :style="view.counting.style" />
        <span class="lb-draft" :class="{ 'lb-sent': view.draft.fly, 'lb-on': view.draft.typing && !view.draft.fly }" :style="view.draft.style"><i v-for="i in 5" :key="i" /></span>

        <!-- лоток светится, когда ждут владельца; вечером свет приглушён -->
        <span v-if="view.tray.lit" class="lb-glow" :style="view.tray.glow" />
        <span v-for="(d, i) in view.dusk" :key="i" class="lb-dim" :style="d" />

        <button
          v-for="s in view.hits.shelves"
          :key="s.id"
          type="button"
          class="lb-hit"
          :style="s.style"
          :aria-label="s.label"
          data-testid="library-shelf"
          :data-shelf="s.id"
          @click="openShelf(s.id, $event)"
          @mouseenter="on(s.id)"
          @mouseleave="on()"
          @focus="on(s.id)"
          @blur="on()"
        />

        <!-- навели: рамка полки и дорожки роботов их цветами -->
        <span v-for="f in view.frames" :key="f.key" class="lb-frame" :style="f.style" />
        <svg v-if="view.paths.length" class="lb-paths" aria-hidden="true" :width="L.w" :height="L.h">
          <g v-for="p in view.paths" :key="p.key" fill="none" stroke-linecap="round" stroke-linejoin="round">
            <path :d="p.d" stroke="#fff" :stroke-width="path.under" opacity=".9" />
            <path :d="p.d" :stroke="p.color" :stroke-width="path.line" :stroke-dasharray="path.dash" />
            <circle :cx="p.end[0]" :cy="p.end[1]" :r="path.dot" :fill="p.color" stroke="#fff" stroke-width="2" />
          </g>
        </svg>

        <button
          v-for="b in view.cast"
          :key="b.id"
          type="button"
          class="lb-bot"
          :style="b.style"
          :disabled="b.hidden"
          :aria-hidden="b.hidden || undefined"
          :aria-label="`${b.name}: три последних дела`"
          data-testid="library-robot"
          :data-robot="b.id"
          :data-mood="b.mood"
          @click="open = { kind: 'robot', id: b.id }"
          @mouseenter="on(null, b.id)"
          @mouseleave="on()"
          @focus="on(null, b.id)"
          @blur="on()"
        >
          <span class="lb-halo" :class="{ 'lb-on': b.halo }" />
          <span class="lb-fill" :class="b.act">
            <AdminCouncilRobot :role="b.id" :mood="b.mood" :pose="b.pose" :move="b.move ? 'hop' : null" :look="b.look" :failed="b.failed" detail="mini" blink />
          </span>
        </button>
        <span v-for="b in view.cast" :key="`name-${b.id}`" :class="b.tag.css" :style="b.tag.style"><span>{{ b.name }}</span></span>

        <!-- таблички полок и лотка: название и число -->
        <span v-for="p in view.plates" :key="p.id" class="lb-plate" :style="p.style" data-testid="library-plate" :data-shelf="p.id">
          <span v-for="x in p.lines" :key="x">{{ x }}</span><template v-if="p.n"><em>·</em><b :key="p.n" :class="p.pop">{{ p.n }}</b></template>
        </span>
        <NuxtLink to="/admin/ai-drafts" class="lb-plate" :class="{ 'lb-plate-lit': view.tray.lit }" :style="view.tray.style" data-testid="library-tray">
          <span v-for="x in view.tray.lines" :key="x">{{ x }}</span><template v-if="view.tray.n">
            <em>·</em><b :key="view.tray.n" class="lb-badge" :class="view.tray.pop">{{ view.tray.n }}</b>
          </template>
        </NuxtLink>
        <NuxtLink to="/admin/ai-drafts" class="lb-hit" :style="view.tray.hit" tabindex="-1" aria-hidden="true" />

        <span v-for="s in view.signs" :key="s.text" :class="s.css" :style="s.style">{{ s.text }}</span>

        <!-- подписи труб: когда пришла почта и лампа свежести -->
        <button
          v-for="(m, i) in view.tags"
          :key="m.id"
          type="button"
          class="lb-tag"
          :class="{ 'lb-tag-plain': m.lamp === null, 'lb-tag-closed': m.closed }"
          :style="m.style"
          :aria-label="view.hits.tubes[i]!.label"
          data-testid="library-tube"
          :data-tube="m.id"
          @click="open = { kind: 'tube', id: m.id }"
        >
          <span v-if="m.lamp !== null" class="lb-lamp" :style="{ '--lit': m.lamp }"><AdminLibraryThing name="bulb" :w="18" :h="21" :options="{ level: m.lamp }" /></span>
          <span><b v-for="x in m.name" :key="x">{{ x }}</b><small v-for="x in m.text" :key="x">{{ x }}</small></span>
        </button>

        <!-- доска «План на сегодня» -->
        <div v-if="view.planStyle" class="lb-plan" :style="view.planStyle" data-testid="library-plan">
          <h3>{{ view.planTitle }}</h3>
          <ol>
            <li v-for="r in view.plan" :key="r.id" :class="r.css" :data-step="r.id" :data-status="r.status">
              <svg aria-hidden="true" width="15" height="15" viewBox="0 0 15 15">
                <circle cx="7.5" cy="7.5" :r="MARK[r.status].r" :fill="MARK[r.status].bg" :stroke="MARK[r.status].ring" stroke-width="1.6" />
                <path :class="{ 'lb-spin': r.status === 'run' }" :d="MARK[r.status].d" fill="none" :stroke="MARK[r.status].ink" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
              </svg><span>{{ r.text }}</span>
            </li>
          </ol>
        </div>

        <span v-for="e in view.empty" :key="e.id" class="lb-note" :style="e.style">пока пусто</span>
        <span v-for="e in view.away" :key="e.id" class="lb-note lb-away" :style="e.style">{{ e.text }}</span>

        <!-- облако: что делает сейчас и серым — что дальше. Для диктора то же сказано вверху -->
        <div v-if="view.bubble.shown" :key="view.bubble.key" class="lb-say" :class="{ 'lb-say-left': view.bubble.side === 'left' }" :style="view.bubble.style" aria-hidden="true" data-testid="library-say">
          <div>
            <svg class="lb-tail" width="30" height="26" viewBox="0 0 30 26" :style="view.bubble.tail"><path d="M30 2Q14 7 1 17Q16 19 30 21Z" fill="#fff" /></svg>
            <span>{{ view.bubble.now }}</span>
            <span v-if="view.bubble.verdict" class="lb-verdict"><svg width="13" height="14" viewBox="0 0 13 14"><path d="M6.5 .8l5.4 6.3H8.8v6.1H4.2V7.1H1.1z" fill="#27AE60" /></svg><span>{{ view.bubble.verdict.was }}, {{ view.bubble.verdict.now }}</span></span>
            <small>{{ view.bubble.next }}</small>
          </div>
        </div>
      </div>
    </div>

    <!-- телефон: вместо облака — строка под зданием, под ней доска -->
    <div v-if="scale && !wide && !view.loading" class="lb-under">
      <div v-if="page.now" class="lb-now" :class="{ 'lb-now-live': page.mode === 'tour' }" data-testid="library-now">
        <b>Сейчас: {{ libraryGlue(page.now.text) }}</b>
        <span v-if="view.bubble.verdict" class="lb-verdict"><svg width="13" height="14" viewBox="0 0 13 14"><path d="M6.5 .8l5.4 6.3H8.8v6.1H4.2V7.1H1.1z" fill="#27AE60" /></svg><span>{{ view.bubble.verdict.was }}, {{ view.bubble.verdict.now }}</span></span>
        <small>{{ libraryGlue(page.now.next) }}</small>
      </div>
      <div class="lb-planned" data-testid="library-plan">
        <h3>{{ view.planTitle }}</h3>
        <ol>
          <li v-for="r in view.plan" :key="r.id" :class="r.css" :data-step="r.id" :data-status="r.status">
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 15 15">
              <circle cx="7.5" cy="7.5" :r="MARK[r.status].r" :fill="MARK[r.status].bg" :stroke="MARK[r.status].ring" stroke-width="1.6" />
              <path :class="{ 'lb-spin': r.status === 'run' }" :d="MARK[r.status].d" fill="none" :stroke="MARK[r.status].ink" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
            </svg><span>{{ r.text }}</span>
          </li>
        </ol>
      </div>
    </div>
  </section>

  <!-- карточка трубы или робота; на телефоне — снизу, поверх меню админки -->
  <Teleport to="body" :disabled="wide">
    <div v-if="card" class="lb" :class="{ 'lb-phone': !wide }">
      <button v-if="!wide" type="button" class="lb-shade" aria-label="Закрыть" @click="close" />
      <aside class="lb-pop-card" role="dialog" :aria-label="card.title" :style="card.style" data-testid="library-card">
        <header>
          <span v-if="card.robot" class="lb-face"><AdminCouncilRobot :role="card.robot" head class="lb-fill" /></span>
          <div>
            <h2>{{ card.title }}</h2>
            <small v-if="card.job">{{ card.job }}</small>
          </div>
          <button type="button" class="lb-x" aria-label="Закрыть" @click="close">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="#3C4860" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" /></svg>
          </button>
        </header>
        <p v-if="card.what">
          {{ card.what }}
        </p>
        <p v-if="card.at" class="lb-came">
          {{ card.at }}
        </p>
        <button v-if="card.tube" type="button" class="lb-main" :disabled="busy || card.closed" data-testid="library-pour" @click="emit('pour', [card.tube])">
          {{ pour[card.tube] ? 'Наливаю…' : 'Налить свежее' }}
        </button>
        <p v-else-if="!card.robot" class="lb-go">
          <NuxtLink to="/admin/demand">
            Открыть «Спрос»
          </NuxtLink>
        </p>
        <ol v-if="card.deeds?.length" class="lb-deeds">
          <li v-for="d in card.deeds" :key="d.at + d.text">
            <small>{{ d.at }}</small>{{ libraryGlue(d.text) }}
          </li>
        </ol>
      </aside>
    </div>
  </Teleport>
</template>
