<script setup lang="ts">
import type { CouncilSpeaker } from '@/utils/council'

/*
 * Робот в мерче «Ухтышка» — макет CouncilRobot.dc.html (Claude Design, 22.12.2026).
 * Рисунок целиком в SVG, шрифт логотипа не нужен: «У» с иконки магазина и
 * «Ухтышка» — контурами.
 *
 * role — кто это. Семеро за столом «Совета» — имена как в utils/council.ts; Ведущий
 * (host) и Главный (main) — один робот. Ещё Чистильщик (cleaner), Писатель (writer) и
 * Дизайнер (designer) из «Студии баннеров».
 * mood — лицо; sleep — глаза закрыты, над головой «z», look не действует.
 * squint — прищурился: один глаз закрыт, смотрит, ровно ли вырезано.
 * failed — сбой: на правом ухе мигает красная лампочка, при любом лице.
 * pose — правая рука (левая держит вещь), move — покачивается, пока говорит, или
 * идёт; look — куда повернулся, x и y от −1 до 1.
 * detail: full — весь мерч (от 90 px ширины), mini — «У» и одна главная вещь.
 * free — за рабочим столом: руки пустые. head — только голова, для аватаров.
 * hold — что в левой руке у Дизайнера; noRight — правую руку рисует сама
 * «Студия» (components/admin/studio/Worker.vue): она тянется до мольберта.
 *
 * Место под робота: 160 × 230 (голова — 152 × 130). Низ ног — на 98 % высоты.
 */
const props = withDefaults(defineProps<{
  role: CouncilSpeaker | 'cleaner' | 'writer' | 'designer'
  mood?: 'calm' | 'talk' | 'happy' | 'think' | 'work' | 'sleep' | 'squint'
  /** Сбой: мигает красная лампочка */
  failed?: boolean
  pose?: 'rest' | 'vote' | 'open' | 'point' | 'wave' | 'work'
  move?: 'rock' | 'hop' | null
  look?: { x: number, y: number } | null
  detail?: 'full' | 'mini'
  free?: boolean
  /** Только у Дизайнера */
  hold?: 'loupe' | 'pencil' | 'scissors' | 'brush' | null
  noRight?: boolean
  head?: boolean
  /** Место ещё пустое — бледный силуэт */
  ghost?: boolean
  /** Моргает; говорящему не нужно */
  blink?: boolean
  /** Подпись для диктора; нет — рисунок для украшения */
  label?: string
}>(), { mood: 'calm', pose: 'rest', move: null, look: null, detail: 'full', hold: null })

type Who = Exclude<CouncilSpeaker, 'host'> | 'cleaner' | 'writer' | 'designer'
type Wear = 'vest' | 'tee' | 'polo' | 'jumper' | 'apron' | 'overall' | 'shop' | 'smock'

/** main — корпус, dark — тень и руки, light — ладони; wear — во что одет */
const LOOK: Record<Who, { main: string, dark: string, light: string, wear: Wear }> = {
  main: { main: '#FFCB45', dark: '#EFA30F', light: '#FFE79E', wear: 'vest' },
  counter: { main: '#A48CF7', dark: '#7B5FE3', light: '#D9CEFF', wear: 'tee' },
  checker: { main: '#52CBD3', dark: '#1FA0AB', light: '#B5ECEF', wear: 'polo' },
  reader: { main: '#FF9DC2', dark: '#EC6C9F', light: '#FFD3E3', wear: 'apron' },
  assessor: { main: '#B7DC5E', dark: '#83B12B', light: '#E2F3B8', wear: 'apron' },
  describer: { main: '#D9A47A', dark: '#B0774A', light: '#F3D6BC', wear: 'apron' },
  seller: { main: '#FF8570', dark: '#E2583F', light: '#FFC9BE', wear: 'shop' },
  cleaner: { main: '#C2CDDD', dark: '#8C9BB5', light: '#D9E1ED', wear: 'overall' },
  writer: { main: '#C565B8', dark: '#96418C', light: '#F2CBEC', wear: 'jumper' },
  designer: { main: '#63B3F5', dark: '#2F7FD0', light: '#C6E2FB', wear: 'smock' },
}
const BIB = { strap: 'M54 118 L47 92 M106 118 L113 92', bib: 'M45 122 Q45 112 55 112 H105 Q115 112 115 122 L116 150 Q117 158 125 160 L170 168 V214 H-10 V168 L35 160 Q43 158 44 150 Z' }
/** Фартук цвета команды: Закуп — зелёный, Магазин — оранжевый; комбинезон Чистильщика — синий, SEO; у Дизайнера — фартук художника */
const APRON = {
  apron: { main: '#27AE60', dark: '#1B8A49', ...BIB },
  overall: { main: '#2F80ED', dark: '#1F66C7', ...BIB },
  shop: { main: '#F2994A', dark: '#CE6A1F', strap: 'M44 116 L38 90 M116 116 L122 90', bib: 'M30 120 Q30 109 41 109 H119 Q130 109 130 120 L131 158 L170 168 V214 H-10 V168 L29 158 Z' },
  smock: { main: '#F2994A', dark: '#CE6A1F', ...BIB },
}
/** Клавиши машинки Писателя: на маленьком их меньше, но крупнее */
const KEYS = {
  full: 'M-15 10.5 h.01 M-5 10.5 h.01 M5 10.5 h.01 M15 10.5 h.01 M-20 20 h.01 M-10 20 h.01 M0 20 h.01 M10 20 h.01 M20 20 h.01',
  mini: 'M-14 10.5 h.01 M0 10.5 h.01 M14 10.5 h.01 M-19 21 h.01 M-6.5 21 h.01 M6.5 21 h.01 M19 21 h.01',
}
/** Рукописная «У» с иконки uhti.kz (поле 100 × 100) */
const U = 'M80.3 13.8C77.9 11.2 75.9 10 74 10C70.5 10 68.6 15.5 67.1 20.2C63.8 29.7 62.2 39.6 56.1 48C52.6 53 49.6 55 46.3 55.1C42.6 55.2 41.2 52.4 41.2 48.3C41.2 41.5 44.8 33 46.4 25.3C48.2 16 43.6 9.9 36.3 9.9C26.8 9.9 19.2 18.6 19.2 26.3C19.2 31.6 22.4 34.3 28.1 33.7C27.3 32 27 30.2 27 28C27 21.4 30 14.9 34.9 14.9C37.7 14.9 38.7 17.4 38.7 20.4C38.7 27.5 33 39.2 33 49C33 57 36.4 61.3 43.6 61.3C49.5 61.3 54.6 58.6 58.7 53.4C58 61.8 54.8 74.1 49.7 80.4C47 83.7 43.9 85.3 40.7 85.3C36.6 85.3 34.4 82.9 34.4 79C34.4 76.5 35.1 74.3 35.8 72.7C31.2 73 27.3 76.2 27.3 81C27.3 87 32.6 90.3 39.6 90.3C46.5 90.3 51.6 87.3 54.9 84C64.6 74.2 68 49.2 71.9 35.2C73.1 31 74.4 26.7 76.1 22.7C77.4 19.8 78.8 16.6 80.3 13.8Z'
/** «Ухтышка» шрифтом логотипа, Montserrat Alternates 800 (кегль 200, от базовой линии) */
const WORD = 'M144 -140V-45Q144 -24 136 -9Q127 6 112 14Q96 22 75 22Q56 22 41 17Q26 12 15 4L30 -25Q40 -18 51 -14Q62 -11 73 -11Q89 -11 97 -18Q104 -26 104 -43V-49Q91 -33 67 -33Q40 -33 26 -48Q12 -63 12 -91V-140H51V-94Q51 -80 58 -73Q64 -66 77 -66Q89 -66 97 -73Q104 -80 104 -96V-140ZM234 0 215 -28 194 0H153L194 -54L154 -108H197L216 -81L236 -108H276L236 -56L278 0ZM471 -62V0H433V-56Q433 -67 429 -73Q425 -78 417 -78Q408 -78 403 -72Q398 -66 398 -54V0H360V-56Q360 -78 344 -78Q335 -78 330 -72Q324 -66 324 -54V0H286V-108H323V-97Q329 -104 337 -107Q345 -110 355 -110Q366 -110 375 -106Q384 -102 390 -93Q396 -101 406 -106Q416 -110 428 -110Q448 -110 460 -98Q471 -86 471 -62ZM488 -43V-108H526V-74Q530 -77 537 -79Q544 -80 554 -80Q574 -80 585 -70Q596 -60 596 -40Q596 -19 582 -8Q567 3 542 3Q488 3 488 -43ZM605 -108H643V0H605ZM558 -40Q558 -47 554 -51Q550 -55 542 -55Q537 -55 533 -53Q528 -51 526 -48V-40Q526 -32 530 -27Q534 -23 542 -23Q550 -23 554 -27Q558 -32 558 -40ZM837 -108V0H665V-108H703V-30H732V-108H770V-30H799V-108ZM909 -39H896V0H858V-108H896V-68H910L937 -108H977L940 -56L979 0H934ZM1102 -108V0H1066V-11Q1055 2 1034 2Q1019 2 1007 -5Q995 -12 988 -25Q980 -38 980 -54Q980 -71 988 -84Q995 -97 1007 -103Q1019 -110 1034 -110Q1053 -110 1064 -99V-108ZM1064 -54Q1064 -66 1058 -73Q1052 -80 1042 -80Q1032 -80 1025 -73Q1019 -66 1019 -54Q1019 -42 1025 -35Q1032 -28 1042 -28Q1052 -28 1058 -35Q1064 -42 1064 -54Z'

const clip = useId()
const who = computed<Who>(() => props.role === 'host' ? 'main' : props.role)
const paint = computed(() => LOOK[who.value])
const wear = computed(() => paint.value.wear)
const apron = computed(() => wear.value === 'apron' || wear.value === 'overall' || wear.value === 'shop' || wear.value === 'smock' ? APRON[wear.value] : null)
const blue = computed(() => wear.value === 'tee' || wear.value === 'polo' || wear.value === 'jumper')
const asleep = computed(() => props.mood === 'sleep')
const mini = computed(() => props.detail === 'mini')
/** Табличка с именем: на маленьком не читается, у рабочего стола её закрыл бы ноутбук */
const plate = computed(() => !mini.value && !(props.free && blue.value))

/** Что в руках: за рабочим столом руки пустые, на маленьком — одна главная вещь */
const item = computed(() => {
  const w = who.value
  const show = !props.head && !props.free
  const hold = w === 'designer' && !props.head ? props.hold : null
  return {
    plan: w === 'main' && show && !mini.value,
    chart: w === 'counter' && show,
    lens: w === 'checker' && !props.head && !(mini.value && props.free),
    papers: w === 'reader' && show,
    pencil: (w === 'describer' && show) || hold === 'pencil',
    loupe: hold === 'loupe',
    scissors: hold === 'scissors',
    brush: hold === 'brush',
    tag: w === 'describer' && show && !mini.value,
    help: w === 'seller' && !props.head && !mini.value,
    gift: w === 'seller' && show,
    broom: w === 'cleaner' && show,
    typer: w === 'writer' && show,
  }
})
/** Продавец с коробкой и Писатель с машинкой держат их двумя руками */
const hug = computed(() => item.value.gift || item.value.typer)

const arms = computed(() => {
  const i = item.value
  const up = props.pose === 'vote' || props.pose === 'wave' || props.pose === 'work'
  const [l, r] = props.free && props.pose === 'rest'
    ? [7, -7]
    : { rest: [24, -24], work: [24, -56], vote: [24, -139], open: [80, -80], point: [24, -84], wave: [24, -128] }[props.pose] as [number, number]
  // Левая ладонь — на краю того, что держит
  const hand: Partial<Record<Who, [number, number]>> = { main: [5, 191], counter: mini.value ? [8, 186] : [5, 191], reader: [16, 190], describer: [13, 165], seller: [46, 186], cleaner: [13, 165], writer: [46, 186], designer: [13, 165] }
  const [x, y] = hand[who.value] ?? [0, 0]
  const turn = (deg: number, cx: number) => ({ transform: `rotate(${deg}deg)`, transformOrigin: `${cx}px 128px` })
  return {
    left: turn(l, 31),
    right: turn(r, 129),
    len: up ? 68 : 48,
    handY: up ? 184 : 163,
    holdL: i.plan || i.chart || i.papers || i.pencil || i.broom || i.loupe || i.scissors || i.brush || hug.value,
    // Двумя руками — пока правая не занята
    holdR: hug.value && props.pose === 'rest',
    pathL: hug.value ? 'M35 129 Q15 141 14 163' : 'M34 128 Q13 141 9 168',
    pathR: 'M125 129 Q145 141 146 163',
    x,
    y,
  }
})

const look = computed(() => {
  // Спит — голова опущена
  if (asleep.value)
    return { x: 0, y: 1 }
  const limit = (v = 0) => Math.max(-1, Math.min(1, v))
  return { x: limit(props.look?.x), y: limit(props.look?.y) }
})
const turn = computed(() => {
  const { x, y } = look.value
  const shift = (dx: number, dy = 0) => ({ transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)` })
  return {
    head: { transform: `translate(${(x * 3).toFixed(1)}px, ${(y * 2).toFixed(1)}px) rotate(${(x * 3).toFixed(1)}deg)`, transformOrigin: '80px 106px' },
    top: shift(-x * 4),
    ears: shift(-x * 6, -y * 2),
    face: shift(x * 9, y * 5),
    eyes: shift(x * 6, y * 3.5),
    hat: shift(x * 2),
    hatFront: shift(x * 7),
  }
})

/** Где что приколото: на маленьком главная вещь крупнее */
const at = computed(() => {
  const m = mini.value
  const big = m || props.head
  const shop = wear.value === 'shop'
  const badge: Record<Wear, [string, string]> = {
    vest: ['translate(112 143) scale(.88)', 'translate(112 150) scale(1.25)'],
    tee: ['translate(105 153) scale(.8)', 'translate(110 138) scale(1.2)'],
    polo: ['translate(111 148) scale(.82)', 'translate(112 146) scale(1.2)'],
    jumper: ['translate(53 118.3) scale(.6)', 'translate(44 128) scale(.94)'],
    apron: ['translate(80 131) scale(.9)', 'translate(80 140) scale(1.35)'],
    overall: ['translate(80 131) scale(.9)', 'translate(80 140) scale(1.35)'],
    shop: ['translate(57 118.3) scale(.6)', 'translate(80 131) scale(1.15)'],
    smock: ['translate(70 138.5) scale(.86)', 'translate(80 131)'],
  }
  return {
    badge: badge[wear.value][m ? 1 : 0],
    word: shop ? 'translate(35.7 149.3) scale(.0815)' : wear.value === 'jumper' ? 'translate(35.7 148.4) scale(.0815)' : 'translate(43 136.5) scale(.0705)',
    wordLine: shop ? '#CE6A1F' : '#1F66C7',
    chart: m ? 'translate(38 172) rotate(-8) scale(1.22)' : 'translate(31 178) rotate(-9)',
    lens: m ? 'translate(56 168) scale(1.25)' : props.free ? 'translate(62 145) scale(.86)' : 'translate(62 166)',
    papers: m ? 'translate(28 160) rotate(-10) scale(1.16)' : 'translate(24 161) rotate(-11)',
    pencil: m ? 'translate(14 160) rotate(-12) scale(1.12)' : 'translate(13 160) rotate(-13)',
    tool: m ? 'translate(14 160) rotate(-12) scale(1.12)' : 'translate(13 162) rotate(-13)',
    pocket: m ? 'translate(98 172) scale(1.18)' : 'translate(102 176.5) scale(1.06)',
    bigU: m ? 'translate(43.5 112) scale(.52)' : 'translate(48.5 110.5) scale(.415)',
    beretU: big ? 'translate(44 19) scale(1.2)' : 'translate(43 19)',
    gift: m ? 'translate(80 171) scale(1.1)' : 'translate(80 178) scale(.8)',
    broom: m ? 'translate(12 157) rotate(-8) scale(1.16)' : 'translate(12 165) rotate(-8)',
    typer: m ? 'translate(80 172) scale(1.16)' : 'translate(80 178) scale(.8)',
    crown: big ? 'translate(80 5) scale(1.16)' : 'translate(80 6)',
    scales: big ? 'translate(80 36) scale(-1.16 1.16) translate(-80 -36)' : 'translate(160 0) scale(-1 1)',
    spark: big ? 'translate(80 0) scale(1.16)' : 'translate(80 1)',
    quill: big ? 'translate(84 15) scale(1.12)' : 'translate(84 15)',
    lamp: big ? 'translate(141 47) scale(1.22)' : 'translate(141 49)',
    // На маленьком одна «z», но крупнее; у головы — не дальше края
    z: props.head ? 'translate(144.5 -6) scale(1.15)' : m ? 'translate(150 -7) scale(1.3)' : 'translate(156.5 -10) scale(1.1)',
    capU: m ? 'translate(58 -8) scale(.44)' : 'translate(60.5 -4.5) scale(.39)',
    earPencil: `translate(${(20 - look.value.x * 6).toFixed(1)} 47) scale(-1 1) rotate(27)`,
  }
})

/** У каждого свой такт, чтобы не моргали и не прыгали строем */
const beatNo = computed(() => Object.keys(LOOK).indexOf(who.value))
const beat = computed(() => ({ animationDelay: `-${(beatNo.value * 0.83).toFixed(2)}s` }))
const bodyStyle = computed(() => ({ animationDelay: `-${(beatNo.value * 0.19).toFixed(2)}s`, ...(props.ghost ? { opacity: 0.2, filter: 'grayscale(.55)' } : {}) }))
</script>

<template>
  <svg
    :viewBox="head ? '4 -18 152 130' : '0 -18 160 230'"
    class="block h-full w-full overflow-visible font-sans"
    :role="label ? 'img' : undefined"
    :aria-label="label"
    :aria-hidden="label ? undefined : true"
  >
    <g :class="move ? `cr-${move}` : asleep && 'cr-sleep'" :style="bodyStyle">
      <template v-if="!head">
        <clipPath :id="clip">
          <path d="M80 94 C112 94 138 124 138 156 C138 184 112 200 80 200 C48 200 22 184 22 156 C22 124 48 94 80 94 Z" />
        </clipPath>
        <!-- ножки и руки за корпусом -->
        <ellipse cx="57" cy="201" rx="20" ry="9.5" :fill="paint.dark" />
        <ellipse cx="103" cy="201" rx="20" ry="9.5" :fill="paint.dark" />
        <g v-if="!arms.holdL" class="cr-turn" :style="arms.left">
          <rect x="21" y="119" width="20" height="48" rx="10" :fill="paint.dark" />
          <rect v-if="blue" x="19.5" y="117" width="23" height="25" rx="10" fill="#1F66C7" />
          <circle cx="31" cy="163" r="11.5" :fill="paint.light" />
        </g>
        <g v-if="!arms.holdR && !noRight" class="cr-turn" :style="arms.right">
          <rect x="119" y="119" width="20" :height="arms.len" rx="10" :fill="paint.dark" />
          <rect v-if="blue" x="117.5" y="117" width="23" height="25" rx="10" fill="#1F66C7" />
          <circle cx="129" :cy="arms.handY" r="11.5" :fill="paint.light" />
        </g>
        <template v-if="arms.holdL">
          <path :d="arms.pathL" fill="none" :stroke="paint.dark" stroke-width="20" stroke-linecap="round" />
          <path v-if="blue" d="M34 128 Q24 134 18.5 142" fill="none" stroke="#1F66C7" stroke-width="23" stroke-linecap="round" />
        </template>
        <template v-if="arms.holdR">
          <path :d="arms.pathR" fill="none" :stroke="paint.dark" stroke-width="20" stroke-linecap="round" />
          <path v-if="blue" d="M126 128 Q136 134 141.5 142" fill="none" stroke="#1F66C7" stroke-width="23" stroke-linecap="round" />
        </template>
        <!-- корпус-неваляшка -->
        <path d="M80 94 C112 94 138 124 138 156 C138 184 112 200 80 200 C48 200 22 184 22 156 C22 124 48 94 80 94 Z" :fill="paint.main" />
        <!-- фирменная одежда -->
        <g :clip-path="`url(#${clip})`">
          <template v-if="wear === 'vest'">
            <path d="M44 88 H116 L100 158 L80 178 L60 158 Z" fill="#fff" />
            <path d="M-4 88 L56 88 L79 156 L79 189 L64 197 L-4 212 Z M164 88 L104 88 L81 156 L81 189 L96 197 L164 212 Z" fill="#2F80ED" />
            <path d="M56 88 L38 110 L54 125 L48 131 L79 162 L79 154 Z M104 88 L122 110 L106 125 L112 131 L81 162 L81 154 Z" fill="#1F66C7" />
            <circle cx="74" cy="172" r="3" fill="#FFD766" />
            <circle cx="74" cy="184" r="3" fill="#FFD766" />
            <path d="M80 119 L62 109 Q58.5 119 62 129 Z M80 119 L98 109 Q101.5 119 98 129 Z" fill="#FF6FA0" stroke="#FF6FA0" stroke-width="3" stroke-linejoin="round" />
            <circle cx="80" cy="119" r="5.4" fill="#DB4680" />
          </template>
          <template v-if="blue">
            <path d="M-4 88 H164 V180 Q80 197 -4 180 Z" fill="#2F80ED" />
            <path d="M-4 173 Q80 190 164 173 V180 Q80 197 -4 180 Z" fill="#1F66C7" />
          </template>
          <template v-if="wear === 'tee'">
            <path d="M50 88 H110 V97 Q80 126 50 97 Z" :fill="paint.main" />
            <path d="M49 95 Q80 127 111 95" fill="none" stroke="#fff" stroke-width="5" />
          </template>
          <template v-if="wear === 'polo'">
            <path d="M53 92 L80 121 L63 134 L41 106 Z M107 92 L80 121 L97 134 L119 106 Z" fill="#fff" stroke="#fff" stroke-width="3" stroke-linejoin="round" />
            <path d="M80 122 L80 142" stroke="#1F66C7" stroke-width="3" stroke-linecap="round" />
          </template>
          <template v-if="wear === 'jumper'">
            <path d="M50 88 H110 L80 128 Z" fill="#fff" />
            <path d="M47 88 L80 131 L113 88" fill="none" stroke="#1F66C7" stroke-width="7" stroke-linejoin="round" />
          </template>
          <template v-if="apron">
            <path :d="apron.strap" :stroke="apron.dark" stroke-width="10" fill="none" />
            <path :d="apron.bib" :fill="apron.main" stroke="#fff" stroke-width="3" />
            <path d="M-6 164 Q80 152 166 164 V171 Q80 159 -6 171 Z" :fill="apron.dark" />
          </template>
          <!-- краска на фартуке художника -->
          <template v-if="wear === 'smock'">
            <path d="M41 178 q8 -7 14 0 q5 8 -3 10.5 q-12 2 -11 -10.5 Z" fill="#8FE3CB" />
            <circle cx="35.5" cy="174.5" r="3" fill="#8FE3CB" />
            <path d="M60.5 188 q5 -4.5 9.5 0 q2.5 5.5 -3 6.5 q-7.5 1 -6.5 -6.5 Z" fill="#FFD766" />
          </template>
          <path d="M20 150 C18 182 46 203 80 203 C114 203 142 182 140 150 C134 176 110 190 80 190 C50 190 26 176 20 150 Z" fill="#16264D" opacity=".13" />
        </g>
        <template v-if="wear === 'overall'">
          <circle cx="54.5" cy="118.5" r="4.2" fill="#FFD766" />
          <circle cx="105.5" cy="118.5" r="4.2" fill="#FFD766" />
        </template>
        <!-- маленький логотип на кармане или большая «Ухтышка» на груди -->
        <template v-if="(wear === 'apron' || wear === 'overall') && apron && !mini">
          <rect x="54" y="171" width="52" height="21" rx="7.5" :fill="apron.dark" />
          <path transform="translate(60 185) scale(.0362)" :d="WORD" fill="#fff" />
        </template>
        <path v-if="(wear === 'tee' || wear === 'jumper' || wear === 'shop') && !mini" :transform="at.word" :d="WORD" fill="#fff" :stroke="at.wordLine" stroke-width="26" stroke-linejoin="round" paint-order="stroke" />
        <!-- фартук художника: кисть в кармане и большая «У» -->
        <template v-if="wear === 'smock' && apron">
          <g :transform="at.pocket">
            <g transform="translate(9 -6) rotate(13)">
              <path d="M-3.4 12 L-2.6 -17 H2.6 L3.4 12 Z" fill="#FFC83D" />
              <rect x="-3.6" y="-25" width="7.2" height="9" rx="1.6" fill="#C9D5E8" />
              <path d="M-4.6 -24.5 C-7 -33 -2.5 -38 .5 -45 C4 -38 7.5 -32 4.6 -24.5 Z" fill="#F0407F" />
              <path d="M-2.4 -31 C-2.2 -34.5 -.6 -37 .4 -40" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" opacity=".55" />
            </g>
            <path d="M-17 -9 H17 V6 A7 7 0 0 1 10 13 H-10 A7 7 0 0 1 -17 6 Z" :fill="apron.dark" />
            <path d="M-17 -4.5 H17" stroke="#fff" stroke-width="1.8" stroke-dasharray="3.4 2.6" opacity=".75" />
          </g>
          <path :transform="at.bigU" :d="U" fill="#fff" />
        </template>
        <!-- бейдж: «У» и табличка с именем -->
        <g :transform="at.badge">
          <template v-if="wear !== 'smock'">
            <rect x="-11" y="-11" width="22" height="22" rx="6" fill="#2F80ED" stroke="#fff" stroke-width="2.4" />
            <path transform="translate(-9.9 -10) scale(.2)" :d="U" fill="#fff" />
          </template>
          <g v-if="plate" transform="translate(0 20)" fill="#1C2740" font-weight="800" text-anchor="middle">
            <template v-if="who === 'main'">
              <rect x="-22.5" y="-6.5" width="45" height="13" rx="4" fill="#fff" />
              <text x="0" y="3.4" font-size="9.8" textLength="39" lengthAdjust="spacingAndGlyphs">Главный</text>
            </template>
            <template v-if="who === 'counter'">
              <rect x="-23" y="-6.5" width="46" height="21" rx="4" fill="#fff" />
              <text x="0" y="2.3" font-size="9.2" textLength="37" lengthAdjust="spacingAndGlyphs">Счётчик</text>
              <text x="0" y="11.4" font-size="9.2" textLength="31" lengthAdjust="spacingAndGlyphs">спроса</text>
            </template>
            <template v-if="who === 'checker'">
              <rect x="-27" y="-6.5" width="54" height="13" rx="4" fill="#fff" />
              <text x="0" y="2.9" font-size="8.4" textLength="49" lengthAdjust="spacingAndGlyphs">Проверяющий</text>
            </template>
            <template v-if="who === 'reader'">
              <rect x="-27.5" y="-6.75" width="55" height="13.5" rx="4" fill="#fff" />
              <text x="0" y="3.5" font-size="10.2" textLength="45.5" lengthAdjust="spacingAndGlyphs">Читатель</text>
            </template>
            <template v-if="who === 'assessor'">
              <rect x="-27.5" y="-6.75" width="55" height="13.5" rx="4" fill="#fff" />
              <text x="0" y="3.5" font-size="10.2" textLength="46.5" lengthAdjust="spacingAndGlyphs">Оценщик</text>
            </template>
            <template v-if="who === 'describer'">
              <rect x="-29" y="-6.75" width="58" height="13.5" rx="4" fill="#fff" />
              <text x="0" y="3.4" font-size="9.8" textLength="50.5" lengthAdjust="spacingAndGlyphs">Описатель</text>
            </template>
            <template v-if="who === 'seller'">
              <rect x="-28" y="-6.75" width="56" height="13.5" rx="4" fill="#fff" />
              <text x="0" y="3.4" font-size="10" textLength="48.5" lengthAdjust="spacingAndGlyphs">Продавец</text>
            </template>
            <template v-if="who === 'cleaner'">
              <rect x="-30" y="-6.75" width="60" height="13.5" rx="4" fill="#fff" />
              <text x="0" y="3.2" font-size="9.2" textLength="54" lengthAdjust="spacingAndGlyphs">Чистильщик</text>
            </template>
            <template v-if="who === 'writer'">
              <rect x="-27.5" y="-6.75" width="55" height="13.5" rx="4" fill="#fff" />
              <text x="0" y="3.5" font-size="10.2" textLength="46" lengthAdjust="spacingAndGlyphs">Писатель</text>
            </template>
            <template v-if="who === 'designer'">
              <rect x="-27.5" y="-6.75" width="55" height="13.5" rx="4" fill="#fff" stroke="#E3D2B4" />
              <text x="0" y="3.5" font-size="10.2" textLength="46" lengthAdjust="spacingAndGlyphs">Дизайнер</text>
            </template>
          </g>
        </g>
        <!-- вещи по работе -->
        <g v-if="item.plan" transform="translate(31 178) rotate(-9)">
          <rect x="-28" y="-21" width="56" height="42" rx="7.5" fill="#27345A" />
          <rect x="-23.5" y="-16.5" width="47" height="33" rx="4" fill="#fff" />
          <rect x="-17.5" y="-12" width="7" height="7" rx="2.2" fill="#2F80ED" />
          <rect x="-17.5" y="-3.2" width="7" height="7" rx="2.2" fill="#2F80ED" />
          <rect x="-17.5" y="5.6" width="7" height="7" rx="2.2" fill="#FFC83D" />
          <path d="M-5.5 -8.5 H17 M-5.5 .3 H11 M-5.5 9.1 H15" stroke="#AFC1DF" stroke-width="4" stroke-linecap="round" />
        </g>
        <g v-if="item.chart" :transform="at.chart">
          <rect x="-28" y="-21" width="56" height="42" rx="7.5" fill="#27345A" />
          <rect x="-23.5" y="-16.5" width="47" height="33" rx="4" fill="#fff" />
          <path d="M-14.5 13 V8 M-4.5 13 V4 M5.5 13 V0 M15.5 13 V-4" stroke="#8FE3CB" stroke-width="6.5" />
          <path d="M-15 1.5 L-5 -2.5 L4 -5.5 L15 -11.5 M7.5 -12.3 L15.6 -12 L14.2 -4.2" fill="none" stroke="#F0407F" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round" />
        </g>
        <template v-if="item.lens">
          <path d="M50 112 Q52 134 62 149 M110 112 Q92 138 64 149" fill="none" stroke="#FFC83D" stroke-width="3.6" stroke-linecap="round" />
          <g :transform="at.lens">
            <path d="M11 11 L24 24" stroke="#F0407F" stroke-width="9" stroke-linecap="round" />
            <circle cx="0" cy="0" r="15" fill="#E6F6FF" stroke="#FFC83D" stroke-width="6.5" />
            <path d="M-8 -2 C-7.5 -6 -4 -8.5 0 -8.5" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" />
          </g>
        </template>
        <g v-if="item.papers" :transform="at.papers">
          <rect x="-17" y="-26" width="44" height="58" rx="6" fill="#FF7BA5" transform="rotate(11)" />
          <rect x="-20" y="-28" width="44" height="58" rx="6" fill="#FFD766" transform="rotate(4.5)" />
          <rect x="-23" y="-29" width="44" height="58" rx="6" fill="#fff" stroke="#C9D5E8" stroke-width="1.8" />
          <path d="M-13 -23 H11 A5 5 0 0 1 16 -18 V-9 A5 5 0 0 1 11 -4 H-4 L-11 3 V-4 H-13 A5 5 0 0 1 -18 -9 V-18 A5 5 0 0 1 -13 -23 Z" fill="#2F80ED" />
          <circle cx="-9" cy="-13.5" r="2.3" fill="#fff" />
          <circle cx="-1" cy="-13.5" r="2.3" fill="#fff" />
          <circle cx="7" cy="-13.5" r="2.3" fill="#fff" />
          <path d="M-1 5 H14 M-16 13 H14 M-16 21 H4" stroke="#AFC1DF" stroke-width="4" stroke-linecap="round" />
        </g>
        <g v-if="item.pencil" :transform="at.pencil">
          <path d="M-8 -34 L0 -54 L8 -34 Z" fill="#FFE7C7" stroke="#FFE7C7" stroke-width="1.5" stroke-linejoin="round" />
          <path d="M-3.2 -46 L0 -54 L3.2 -46 Z" fill="#27345A" stroke="#27345A" stroke-width="2" stroke-linejoin="round" />
          <rect x="-8" y="-34" width="16" height="58" fill="#FFC83D" />
          <rect x="-2.7" y="-34" width="5.4" height="58" fill="#FFE08A" />
          <rect x="-8" y="24" width="16" height="6" fill="#C9D5E8" />
          <path d="M-8 30 H8 V35 A6 6 0 0 1 2 41 H-2 A6 6 0 0 1 -8 35 Z" fill="#FF7BA5" />
        </g>
        <!-- вещи Дизайнера: лупа, ножницы, кисть -->
        <g v-if="item.loupe" :transform="at.tool">
          <path d="M0 12 V-18" stroke="#F0407F" stroke-width="9.5" stroke-linecap="round" />
          <circle cx="0" cy="-41" r="20" fill="#E6F6FF" stroke="#FFC83D" stroke-width="7.5" />
          <path d="M-11 -43 C-10.5 -48.5 -6 -52 -1 -52.5" fill="none" stroke="#fff" stroke-width="4.6" stroke-linecap="round" />
        </g>
        <g v-if="item.scissors" :transform="at.tool">
          <path d="M-4.5 -13 L6 -50 Q10.5 -44 8.5 -35 L4 -11 Z" fill="#C9D5E8" />
          <path d="M4.5 -13 L-6 -50 Q-10.5 -44 -8.5 -35 L-4 -11 Z" fill="#DDE6F2" />
          <path d="M2 -12 L-7 6 M-2 -12 L7 6" stroke="#F0407F" stroke-width="6.5" stroke-linecap="round" />
          <ellipse cx="-9.5" cy="15" rx="7.5" ry="10.5" fill="none" stroke="#F0407F" stroke-width="6" transform="rotate(12 -9.5 15)" />
          <ellipse cx="9.5" cy="15" rx="7.5" ry="10.5" fill="none" stroke="#F0407F" stroke-width="6" transform="rotate(-12 9.5 15)" />
          <circle cx="0" cy="-15" r="3" fill="#8C9BB5" />
        </g>
        <g v-if="item.brush" :transform="at.tool">
          <path d="M-3 34 L-4.6 -18 H4.6 L3 34 A3 3 0 0 1 -3 34 Z" fill="#FFC83D" />
          <rect x="-5.8" y="-30" width="11.6" height="14" rx="2.4" fill="#C9D5E8" />
          <path d="M-7 -29 C-10.5 -42 -4 -49 .5 -59 C5.5 -49 10.5 -40 7 -29 Z" fill="#F0407F" />
          <path d="M-3.6 -38 C-3.4 -43 -1 -46.5 .4 -50.5" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" opacity=".55" />
        </g>
        <template v-if="item.tag">
          <path d="M112 163 Q121 163 124 170" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" />
          <g transform="translate(124 183) rotate(14)">
            <path d="M-12 -7 L0 -17 L12 -7 V13 A4 4 0 0 1 8 17 H-8 A4 4 0 0 1 -12 13 Z" fill="#FFE08A" stroke="#fff" stroke-width="2.6" stroke-linejoin="round" />
            <circle cx="0" cy="-9.5" r="2.5" fill="#1B8A49" />
            <path d="M-5.5 -2.5 H5.5 M-5.5 1.8 H5.5 M0 1.8 V11.5" fill="none" stroke="#1C2740" stroke-width="2.7" stroke-linecap="round" />
          </g>
        </template>
        <g v-if="item.help" transform="translate(104 121.5) rotate(3)" fill="#1C2740" font-weight="800" text-anchor="middle">
          <path d="M-14 -11 H14 A6 6 0 0 1 20 -5 V4.5 A6 6 0 0 1 14 10.5 H9 L10 15 L3 10.5 H-14 A6 6 0 0 1 -20 4.5 V-5 A6 6 0 0 1 -14 -11 Z" fill="#FFE08A" stroke="#fff" stroke-width="2.2" stroke-linejoin="round" />
          <text x="0" y="-1.6" font-size="8.6" textLength="16.5" lengthAdjust="spacingAndGlyphs">Чем</text>
          <text x="0" y="6.7" font-size="8.6" textLength="34" lengthAdjust="spacingAndGlyphs">помочь?</text>
        </g>
        <g v-if="item.gift" :transform="at.gift">
          <rect x="-31" y="-4" width="62" height="33" rx="6" fill="#8FE3CB" />
          <path d="M-31 16 H31 V23 A6 6 0 0 1 25 29 H-25 A6 6 0 0 1 -31 23 Z" fill="#5FC9AB" />
          <rect x="-36" y="-13" width="72" height="14" rx="5.5" fill="#B4F0E0" />
          <rect x="-6.5" y="-13" width="13" height="42" fill="#FF6FA0" />
          <path d="M0 -13 C-8 -32 -30 -33 -27 -20 C-25 -12 -10 -12 0 -13 Z M0 -13 C8 -32 30 -33 27 -20 C25 -12 10 -12 0 -13 Z" fill="#FF6FA0" />
          <path d="M-6 -15 C-10 -22 -18 -25 -20 -20 C-20 -16 -12 -15 -6 -15 Z M6 -15 C10 -22 18 -25 20 -20 C20 -16 12 -15 6 -15 Z" fill="#DB4680" />
          <circle cx="0" cy="-13" r="6" fill="#DB4680" />
        </g>
        <g v-if="item.broom" :transform="at.broom">
          <rect x="-3.8" y="-98" width="7.6" height="112" rx="3.8" fill="#C98A55" />
          <path d="M-1 -91 V4" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".45" />
          <path d="M-8.5 12 H8.5 Q11 26 21 43 Q0 51 -21 43 Q-11 26 -8.5 12 Z" fill="#FFC83D" stroke="#FFC83D" stroke-width="3" stroke-linejoin="round" />
          <path d="M-6 26 L-11 41 M0 25 V43.5 M6 26 L11 41" stroke="#E0920A" stroke-width="2.8" stroke-linecap="round" />
          <rect x="-11" y="7" width="22" height="9.5" rx="4" fill="#F0407F" />
        </g>
        <g v-if="item.typer" :transform="at.typer">
          <rect x="-18" :y="mini ? -37 : -31" width="36" height="32" rx="3.5" fill="#fff" stroke="#C9D5E8" stroke-width="1.8" />
          <path :transform="mini ? 'translate(0 -28)' : 'translate(0 -23)'" d="M-10.5 0 H10.5 M-10.5 7.5 H4" stroke="#AFC1DF" stroke-width="3.8" stroke-linecap="round" />
          <path d="M-26 -6 H26 L34 20 A7 7 0 0 1 27 29 H-27 A7 7 0 0 1 -34 20 Z" fill="#8FE3CB" />
          <path d="M-24 4 H24 L30.5 22 A4 4 0 0 1 27 27 H-27 A4 4 0 0 1 -30.5 22 Z" fill="#5FC9AB" />
          <rect x="-31" y="-13.5" width="62" height="11" rx="5.5" fill="#27345A" />
          <rect x="-38" y="-14.5" width="9" height="13" rx="4" fill="#FFC83D" />
          <rect x="29" y="-14.5" width="9" height="13" rx="4" fill="#FFC83D" />
          <path :d="mini ? KEYS.mini : KEYS.full" stroke="#fff" :stroke-width="mini ? 9 : 7.4" stroke-linecap="round" />
        </g>
        <!-- ладони поверх вещей; Продавец обнимает коробку, Писатель — машинку -->
        <template v-if="arms.holdL">
          <path v-if="hug" d="M14 163 Q17 184 44 186" fill="none" :stroke="paint.dark" stroke-width="20" stroke-linecap="round" />
          <circle :cx="arms.x" :cy="arms.y" r="11.5" :fill="paint.light" />
        </template>
        <template v-if="arms.holdR">
          <path d="M146 163 Q143 184 116 186" fill="none" :stroke="paint.dark" stroke-width="20" stroke-linecap="round" />
          <circle cx="114" cy="186" r="11.5" :fill="paint.light" />
        </template>
      </template>
      <g class="cr-turn" :style="turn.head">
        <!-- антенны: у Главного корона-звезда, у Читателя сообщение, у Оценщика весы -->
        <g class="cr-turn" :style="turn.top">
          <template v-if="who === 'main'">
            <path d="M80 36 V16" :stroke="paint.dark" stroke-width="8" stroke-linecap="round" />
            <g :transform="at.crown">
              <path d="M-22 14 L-27 -7 L-13 2 L0 -6 L13 2 L27 -7 L22 14 Z" fill="#F5A81C" stroke="#F5A81C" stroke-width="5" stroke-linejoin="round" />
              <path d="M-22 10 H22 V14 H-22 Z" fill="#E0920A" stroke="#E0920A" stroke-width="5" stroke-linejoin="round" />
              <path d="M0 -19 L4.5 -9.8 L14.6 -8.4 L7.3 -1.3 L9.1 8.7 L0 3.9 L-9.1 8.7 L-7.3 -1.3 L-14.6 -8.4 L-4.5 -9.8 Z" fill="#FFF0B8" stroke="#E0920A" stroke-width="7" stroke-linejoin="round" paint-order="stroke" />
            </g>
          </template>
          <template v-if="who === 'counter'">
            <path d="M80 36 Q79 14 92 7" fill="none" :stroke="paint.dark" stroke-width="7.5" stroke-linecap="round" />
            <circle cx="95" cy="4" r="9.5" fill="#FFC83D" />
          </template>
          <template v-if="who === 'reader'">
            <path d="M62 36 L53 14 M98 36 L106 14" fill="none" :stroke="paint.dark" stroke-width="7.5" stroke-linecap="round" />
            <circle cx="51" cy="8" r="8.5" fill="#FFC83D" />
            <path d="M101 -9 H121 A7 7 0 0 1 128 -2 V6 A7 7 0 0 1 121 13 H113 L105 20 L105 13 H101 A7 7 0 0 1 94 6 V-2 A7 7 0 0 1 101 -9 Z" fill="#2F80ED" />
            <circle cx="103.5" cy="2" r="2.5" fill="#fff" />
            <circle cx="111" cy="2" r="2.5" fill="#fff" />
            <circle cx="118.5" cy="2" r="2.5" fill="#fff" />
          </template>
          <g v-if="who === 'assessor'" :transform="at.scales">
            <path d="M80 40 V0" :stroke="paint.dark" stroke-width="7.5" stroke-linecap="round" />
            <path d="M45 4 L32 20 M45 4 L58 20 M115 -6 L102 10 M115 -6 L128 10" :stroke="paint.dark" stroke-width="3.2" stroke-linecap="round" />
            <path d="M45 4 L115 -6" :stroke="paint.dark" stroke-width="7" stroke-linecap="round" />
            <path d="M29 19 H61 A16 11 0 0 1 29 19 Z M99 9 H131 A16 11 0 0 1 99 9 Z" fill="#FFC83D" :stroke="paint.dark" stroke-width="3" stroke-linejoin="round" />
            <circle cx="80" cy="-1" r="6" fill="#FFC83D" />
          </g>
          <template v-if="who === 'seller'">
            <path d="M80 36 V12" :stroke="paint.dark" stroke-width="7.5" stroke-linecap="round" />
            <path d="M80 14 C70 4 66 -2 71 -7 C75 -10.5 79 -8 80 -5 C81 -8 85 -10.5 89 -7 C94 -2 90 4 80 14 Z" fill="#FFC83D" stroke="#FFC83D" stroke-width="4" stroke-linejoin="round" />
          </template>
          <template v-if="who === 'cleaner'">
            <path d="M80 36 V14" :stroke="paint.dark" stroke-width="7.5" stroke-linecap="round" />
            <g :transform="at.spark">
              <path d="M0 -17 Q2.8 -2.8 17 0 Q2.8 2.8 0 17 Q-2.8 2.8 -17 0 Q-2.8 -2.8 0 -17 Z" fill="#FFC83D" stroke="#FFC83D" stroke-width="3.5" stroke-linejoin="round" />
              <path transform="translate(22 -9) scale(.42)" d="M0 -17 Q2.8 -2.8 17 0 Q2.8 2.8 0 17 Q-2.8 2.8 -17 0 Q-2.8 -2.8 0 -17 Z" fill="#FFC83D" stroke="#FFC83D" stroke-width="4" stroke-linejoin="round" />
            </g>
          </template>
          <template v-if="who === 'writer'">
            <path d="M80 36 Q79 25 84 15" fill="none" :stroke="paint.dark" stroke-width="7.5" stroke-linecap="round" />
            <g :transform="at.quill">
              <path d="M0 3 C-7 -4 -8 -13 -3 -20 L1 -17 L0 -24 C5 -30 12 -33 20 -34 C22 -27 21 -19 17 -13 L12 -14 L14 -9 C10 -3 5 1 0 3 Z" fill="#2F80ED" stroke="#2F80ED" stroke-width="3" stroke-linejoin="round" />
              <path d="M-1 6 Q3 -11 15 -27" fill="none" stroke="#CFE2FC" stroke-width="3" stroke-linecap="round" />
            </g>
          </template>
        </g>
        <!-- уши и голова -->
        <g class="cr-turn" :style="turn.ears">
          <rect x="11" y="53" width="22" height="34" rx="10" :fill="paint.dark" />
          <rect x="127" y="53" width="22" height="34" rx="10" :fill="paint.dark" />
        </g>
        <rect x="22" y="30" width="116" height="78" rx="36" :fill="paint.main" />
        <path d="M22 70 A36 38 0 0 0 58 108 L102 108 A36 38 0 0 0 138 70 A36 29 0 0 1 102 99 L58 99 A36 29 0 0 1 22 70 Z" :fill="paint.dark" opacity=".5" />
        <path d="M35 53 C38 43 46 38 57 37.5" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".6" />
        <!-- экран-лицо -->
        <g class="cr-turn" :style="turn.face">
          <rect x="37" y="42" width="86" height="54" rx="25" fill="#27345A" />
          <g class="cr-turn" :style="turn.eyes">
            <ellipse cx="50.5" :cy="who === 'counter' ? 85.5 : 81" rx="6.2" ry="3.9" fill="#FF8FA8" opacity=".85" />
            <ellipse cx="109.5" :cy="who === 'counter' ? 85.5 : 81" rx="6.2" ry="3.9" fill="#FF8FA8" opacity=".85" />
            <g v-if="mood !== 'happy' && mood !== 'squint' && !asleep" :class="blink && 'cr-blink'" :style="beat">
              <ellipse cx="62" cy="67" rx="7.3" ry="9.2" fill="#fff" />
              <ellipse cx="98" cy="67" rx="7.3" ry="9.2" fill="#fff" />
            </g>
            <template v-if="mood === 'squint'">
              <path d="M54 69 Q62 64 70 69" fill="none" stroke="#fff" stroke-width="5.4" stroke-linecap="round" />
              <ellipse cx="98" cy="67" rx="7.3" ry="6.2" fill="#fff" />
              <path d="M89.5 55 Q98 50.5 106 54" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" />
            </template>
            <path v-if="mood === 'happy'" d="M53.5 70 Q62 56.5 70.5 70 M89.5 70 Q98 56.5 106.5 70" fill="none" stroke="#fff" stroke-width="5.8" stroke-linecap="round" stroke-linejoin="round" />
            <path v-if="asleep" d="M53.5 66 Q62 76.5 70.5 66 M89.5 66 Q98 76.5 106.5 66" fill="none" stroke="#fff" stroke-width="5.4" stroke-linecap="round" />
            <g :transform="who === 'counter' ? 'translate(0 5)' : undefined">
              <ellipse v-if="asleep" cx="80" cy="83" rx="4.2" ry="3.4" fill="#fff" />
              <path v-if="mood !== 'talk' && mood !== 'think' && mood !== 'squint' && !asleep" d="M72.5 80 Q80 87.5 87.5 80" fill="none" stroke="#fff" stroke-width="4.3" stroke-linecap="round" />
              <g v-if="mood === 'talk'" class="cr-mouth">
                <rect x="71.5" y="75.5" width="17" height="13" rx="6.5" fill="#fff" />
              </g>
              <path v-if="mood === 'think' || mood === 'squint'" d="M75 82 L85 82" fill="none" stroke="#fff" stroke-width="4.3" stroke-linecap="round" />
            </g>
            <!-- очки Счётчика -->
            <g v-if="who === 'counter'" fill="none" stroke="#FFC83D" stroke-width="4.8" stroke-linecap="round">
              <circle cx="61.5" cy="66" r="14.8" />
              <circle cx="98.5" cy="66" r="14.8" />
              <path d="M76.5 63.5 Q80 61 83.5 63.5 M46.8 63.5 L38.5 60 M113.2 63.5 L121.5 60" />
            </g>
          </g>
        </g>
        <!-- кепка, берет, карандаш на ухе -->
        <g v-if="who === 'checker'" class="cr-turn" :style="turn.hat">
          <path d="M30 42 C27 8 52 -10 80 -10 C108 -10 133 8 130 42 Z" fill="#2F80ED" />
          <path d="M30 42 C27 8 52 -10 80 -10 C60 -6 50 14 50 40 Z M130 42 C133 8 108 -10 80 -10 C100 -6 110 14 110 40 Z" fill="#1F66C7" opacity=".45" />
          <ellipse cx="80" cy="-10" rx="7.5" ry="4.5" fill="#FFC83D" />
          <g class="cr-turn" :style="turn.hatFront">
            <path :transform="at.capU" :d="U" fill="#fff" />
          </g>
          <path d="M24 40 C46 27 114 27 136 40 C147 47 144 56 133 53.5 C104 45 56 45 27 53.5 C16 56 13 47 24 40 Z" fill="#1F66C7" />
          <path d="M34 40 C54 32.5 106 32.5 126 40" fill="none" stroke="#5C9DF5" stroke-width="3.4" stroke-linecap="round" />
        </g>
        <g v-if="who === 'describer'" class="cr-turn" :style="turn.hat">
          <path d="M92 -8 Q92 -15 99 -16" fill="none" stroke="#DB4680" stroke-width="6" stroke-linecap="round" />
          <path d="M27 41 C8 28 22 2 62 -6 C106 -14 151 2 148 27 C146 42 120 46 84 46 C60 46 40 49 27 41 Z" fill="#FF6FA0" />
          <path d="M27 41 C40 49 60 46 84 46 C120 46 146 42 148 27 C140 35 112 37 82 37 C56 37 38 38 21 29 C22 34 24 38 27 41 Z" fill="#DB4680" />
          <path d="M38 14 C46 6 58 1 70 -1" fill="none" stroke="#fff" stroke-width="5.5" stroke-linecap="round" opacity=".55" />
        </g>
        <!-- берет Дизайнера — такой же, набекрень в другую сторону, со значком «У» -->
        <g v-if="who === 'designer'" class="cr-turn" :style="turn.hat">
          <g transform="translate(160 0) scale(-1 1)">
            <path d="M92 -8 Q92 -15 99 -16" fill="none" stroke="#DB4680" stroke-width="6" stroke-linecap="round" />
            <path d="M27 41 C8 28 22 2 62 -6 C106 -14 151 2 148 27 C146 42 120 46 84 46 C60 46 40 49 27 41 Z" fill="#FF6FA0" />
            <path d="M27 41 C40 49 60 46 84 46 C120 46 146 42 148 27 C140 35 112 37 82 37 C56 37 38 38 21 29 C22 34 24 38 27 41 Z" fill="#DB4680" />
            <path d="M38 14 C46 6 58 1 70 -1" fill="none" stroke="#fff" stroke-width="5.5" stroke-linecap="round" opacity=".55" />
          </g>
          <g :transform="at.beretU">
            <circle r="10.5" fill="#2F80ED" stroke="#fff" stroke-width="2.6" />
            <path transform="translate(-8.4 -8.6) scale(.17)" :d="U" fill="#fff" />
          </g>
        </g>
        <template v-if="who === 'assessor' && !mini && !head">
          <g :transform="at.earPencil">
            <path d="M-26 -5.5 L-40 0 L-26 5.5 Z" fill="#FFE7C7" stroke="#FFE7C7" stroke-width="1.5" stroke-linejoin="round" />
            <path d="M-35 -2 L-40 0 L-35 2 Z" fill="#27345A" stroke="#27345A" stroke-width="2" stroke-linejoin="round" />
            <rect x="-26" y="-5.5" width="36" height="11" fill="#2F80ED" />
            <rect x="-26" y="-1.8" width="36" height="3.6" fill="#8DBBF8" />
            <rect x="10" y="-5.5" width="4.5" height="11" fill="#C9D5E8" />
            <path d="M14.5 -5.5 H18 A4.5 5.5 0 0 1 18 5.5 H14.5 Z" fill="#FF7BA5" />
          </g>
          <g class="cr-turn" :style="turn.ears">
            <path d="M11 65 A10 12 0 0 1 31 65 V77 A10 10 0 0 1 11 77 Z" :fill="paint.dark" />
          </g>
        </template>
        <!-- сбой: красная лампочка на правом ухе, поверх кепки и берета -->
        <g v-if="failed" class="cr-turn" :style="turn.ears" data-testid="ak-bulb">
          <g :transform="at.lamp">
            <path d="M-10 1 V-5 A10 10 0 0 1 10 -5 V1 Z" fill="#9E1B1B" stroke="#fff" stroke-width="5" stroke-linejoin="round" paint-order="stroke" />
            <g class="cr-lamp">
              <circle cx="0" cy="-5" r="20" fill="#FF3B30" opacity=".26" />
              <path d="M-10 1 V-5 A10 10 0 0 1 10 -5 V1 Z" fill="#FF3B30" />
              <path d="M-5 -5.5 A5.5 5.5 0 0 1 -0.5 -10.5" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" opacity=".9" />
            </g>
            <rect x="-12.5" y="0" width="25" height="7" rx="3.5" fill="#27345A" />
          </g>
        </g>
      </g>
      <!-- спит: «z» над головой -->
      <g v-if="asleep" fill="none" stroke="#5B7DB8" stroke-linecap="round" stroke-linejoin="round">
        <g :transform="at.z">
          <path class="cr-z" d="M-7 -7.5 H7 L-7 7.5 H7" stroke-width="5.2" />
        </g>
        <g v-if="!mini && !head" transform="translate(138 -2) scale(.56)">
          <path class="cr-z cr-z2" d="M-7 -7.5 H7 L-7 7.5 H7" stroke-width="6.8" />
        </g>
      </g>
    </g>
  </svg>
</template>

<style scoped>
.cr-rock {
  transform-origin: 80px 208px;
  animation: cr-rock 1.15s ease-in-out infinite;
}
.cr-hop {
  transform-origin: 80px 208px;
  animation: cr-hop 0.62s ease-in-out infinite;
}
.cr-mouth {
  transform-origin: 80px 82px;
  animation: cr-mouth 0.34s ease-in-out infinite;
}
.cr-blink {
  transform-origin: 80px 67px;
  animation: cr-blink 5.2s linear infinite;
}
.cr-sleep {
  transform-origin: 80px 208px;
  animation: cr-sleep 3.6s ease-in-out infinite;
}
.cr-z {
  transform-box: fill-box;
  transform-origin: center;
  animation: cr-z 3.2s ease-in-out infinite;
}
.cr-z2 {
  animation-delay: -1.1s;
}
.cr-lamp {
  animation: cr-lamp 1s linear infinite;
}
.cr-turn {
  transition: transform 0.45s cubic-bezier(0.3, 0.8, 0.3, 1);
}
@keyframes cr-rock {
  0%,
  100% {
    transform: rotate(-3deg);
  }
  50% {
    transform: rotate(3deg);
  }
}
@keyframes cr-hop {
  0%,
  100% {
    transform: translateY(0) rotate(-5deg);
  }
  25% {
    transform: translateY(-11px) rotate(0);
  }
  50% {
    transform: translateY(0) rotate(5deg);
  }
  75% {
    transform: translateY(-11px) rotate(0);
  }
}
@keyframes cr-mouth {
  0%,
  100% {
    transform: scaleY(0.35);
  }
  50% {
    transform: scaleY(1);
  }
}
@keyframes cr-blink {
  0%,
  95%,
  100% {
    transform: scaleY(1);
  }
  97.5% {
    transform: scaleY(0.08);
  }
}
@keyframes cr-sleep {
  0%,
  100% {
    transform: scale(1, 1);
  }
  50% {
    transform: scale(1.012, 0.982);
  }
}
@keyframes cr-z {
  0%,
  100% {
    opacity: 0.6;
    transform: translate(-1.5px, 3px) scale(0.86);
  }
  50% {
    opacity: 1;
    transform: translate(1.5px, -3px) scale(1.06);
  }
}
@keyframes cr-lamp {
  0%,
  49% {
    opacity: 1;
  }
  50%,
  100% {
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .cr-rock,
  .cr-hop,
  .cr-mouth,
  .cr-blink,
  .cr-sleep,
  .cr-z,
  .cr-lamp {
    animation: none;
  }
  .cr-turn {
    transition: none;
  }
}
</style>
