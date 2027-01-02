<script setup lang="ts">
import type { PosterCard } from '@/utils/bannerPoster'
import { NuxtLink } from '#components'
import { useSupabaseStorage } from '@/composables/menuItems/useSupabaseStorage'
import { useEcommerceTracking } from '@/composables/useEcommerceTracking'
import { BUCKET_NAME_BANNERS, BUCKET_NAME_BRANDS } from '@/constants'
import { posterSrcset, posterSteps, posterVars, STAGE_STEPS, stageFile } from '@/utils/bannerPoster'

/**
 * Живой баннер магазина: слайд героя (`look="hero"`) или карточка в ряду
 * (`look="card"`). Тот же компонент рисует предпросмотр в админке.
 *
 * Картинка здесь одна — вырезанная игрушка. Фон, фраза, цена и наклейка —
 * обычная вёрстка: цена всегда из каталога, текст читают поиск и озвучка, а
 * слайд не режется по краям ни на каком экране.
 *
 * У баннера со сценой (`design.stage`) вместо игрушки лист: фон и игрушки с
 * тенями одной картинкой. Стоит он на том же месте и в том же масштабе, а слова
 * и цена всё так же живые.
 *
 * Размеры — в точках макета, одну точку задаёт `--u`. Она считается от коробки
 * баннера, а не от окна, поэтому один и тот же баннер одинаков на телефоне, на
 * большом мониторе и в маленьком окошке админки.
 */
const props = withDefaults(defineProps<{
  card: PosterCard
  look: 'hero' | 'card'
  /** Первый экран: игрушка качается сразу и раньше остального. */
  eager?: boolean
  /** `false` — до баннера ещё не долистали: игрушка появится потом. */
  withToy?: boolean
  /** `false` — без ссылки, для предпросмотра. */
  link?: boolean
}>(), { withToy: true, link: true })

const { getPublicUrl, getVariantUrl } = useSupabaseStorage()
const { trackSelectPromotion } = useEcommerceTracking()

/**
 * На телефоне файл берётся под 0,9 ширины игрушки: экраны там втрое плотнее
 * обычных, разницы не видно, а картинка на ступень легче — первый экран ждёт её.
 */
const PHONE = 0.9

/** Путь с «/» — файл самого сайта (public/banners), иначе — хранилище. */
const toyUrl = (path: string) => path.startsWith('/') ? path : getPublicUrl(BUCKET_NAME_BANNERS, path) ?? ''

const toy = computed(() => {
  const { image, design: { size, places: { s, m, l } } } = props.card
  const steps = posterSteps(size)
  const px = (n: number) => `${Math.round(n)}px`
  // Студия: игрушку только что вырезали, на хранилище её ещё нет
  const draft = image.startsWith('blob:')
  return {
    src: draft ? image : toyUrl(`${image}-${steps[Math.min(1, steps.length - 1)]}.webp`),
    srcset: draft ? undefined : posterSrcset(image, size, toyUrl),
    // Ширина игрушки на экране по видам — см. `--u` в стилях
    sizes: props.look === 'hero' && l
      ? `(min-width: 1536px) ${px(l.w * 1.09)}, (min-width: 1024px) ${px(l.w * 0.9)}, (min-width: 640px) ${px(m.w)}, ${px(s.w * PHONE)}`
      : `(min-width: 1536px) ${px(m.w)}, (min-width: 1280px) ${px(m.w * 0.82)}, (min-width: 1024px) ${px(s.w * 1.45)}, ${px(s.w * PHONE)}`,
    width: size[0],
    height: size[1],
  }
})

/** Листы сцены: свой у телефонного слайда, общий у остальных видов. */
const sheets = computed(() => {
  const { image, design: { stage, places: { s, m, l } } } = props.card
  if (!stage)
    return []
  const px = (n: number) => `${Math.round(n)}px`
  const sheet = (shot: 'l' | 's', sizes: string, media: string) => {
    const [width, height] = stage[shot]!
    const steps = STAGE_STEPS[shot]
    // Студия: лист только что нарисован, на хранилище его ещё нет
    const draft = stage.draft?.[shot]
    return {
      shot,
      media,
      sizes,
      width,
      height,
      src: draft ?? toyUrl(stageFile(image, shot, steps[1])),
      srcset: draft ? undefined : steps.map(w => `${toyUrl(stageFile(image, shot, w))} ${w}w`).join(', '),
    }
  }
  // Телефоны втрое плотнее обычных экранов: просим файл поменьше, разницы не видно
  return props.look === 'hero' && l
    ? [
        sheet('l', `(min-width: 1536px) ${px(l.w * 1.09)}, (min-width: 1024px) ${px(l.w * 0.9)}, ${px(m.w)}`, '(min-width: 600px), (orientation: landscape)'),
        ...(stage.s ? [sheet('s', px(s.w * 0.8), '(max-width: 599px) and (orientation: portrait)')] : []),
      ]
    : [sheet('l', `(min-width: 1536px) ${px(m.w)}, (min-width: 1280px) ${px(m.w * 0.82)}, (min-width: 1024px) ${px(s.w * 1.45)}, ${px(s.w * 0.7)}`, 'all')]
})

// Листов два, а нужен один: какой — решает ширина баннера, и ненужный браузер не
// качает (`display: none` и `lazy`). Первому слайду ждать разметки нельзя — просим заранее
if (props.eager && props.card.design.stage && !props.card.design.stage.draft) {
  useHead({
    link: sheets.value.map(({ shot, media, srcset, sizes, src }) => ({
      key: `bp-${props.card.id}-${shot}`,
      rel: 'preload',
      as: 'image' as const,
      href: src,
      imagesrcset: srcset,
      imagesizes: sizes,
      media,
      fetchpriority: 'high' as const,
    })),
  })
}

const logoUrl = computed(() => {
  const { logo } = props.card
  return !logo || /^(?:\/|data:)/.test(logo) ? logo : getVariantUrl(BUCKET_NAME_BRANDS, logo, 'sm')
})

const vars = computed(() => posterVars(props.card))

function onClick() {
  if (props.link)
    trackSelectPromotion(props.card.id, props.card.phrase.replaceAll('\n', ' '), props.look)
}
</script>

<template>
  <component
    :is="link ? NuxtLink : 'div'"
    :to="link ? card.href : undefined"
    :prefetch-on="link ? 'interaction' : undefined"
    class="bp"
    :class="[`bp--${look}`, { 'bp--staged': card.design.stage }]"
    :style="vars"
    @click="onClick"
  >
    <span class="bp__frame" :class="{ 'app-container': look === 'hero' }">
      <span class="bp__stage">
        <span class="bp__in">
          <span class="bp__text">
            <span v-if="logoUrl" class="bp__plate">
              <img
                :src="logoUrl"
                :alt="look === 'card' ? card.name : ''"
                decoding="async"
                :loading="eager ? 'eager' : 'lazy'"
              >
            </span>
            <span v-else-if="look === 'card' && card.name" class="bp__plate bp__plate--name">{{ card.name }}</span>
            <strong class="bp__phrase">{{ card.phrase }}</strong>
            <span v-if="look === 'hero' && card.label" class="bp__label">{{ card.label }}</span>
          </span>
          <span v-if="look === 'card'" class="bp__pill">
            <span v-if="card.count && card.price" class="bp__count">{{ card.count }}&nbsp;</span>{{ card.price || card.count || 'Смотреть' }}
          </span>
          <template v-if="card.design.stage">
            <span v-for="sheet in withToy ? sheets : []" :key="sheet.shot" :class="`bp__shot--${sheet.shot}`">
              <img
                class="bp__toy bp__sheet"
                :src="sheet.src"
                :srcset="sheet.srcset"
                :sizes="sheet.sizes"
                :width="sheet.width"
                :height="sheet.height"
                alt=""
                decoding="async"
                loading="lazy"
                :fetchpriority="eager ? 'high' : undefined"
              >
            </span>
          </template>
          <img
            v-else-if="withToy"
            class="bp__toy"
            :src="toy.src"
            :srcset="toy.srcset"
            :sizes="toy.sizes"
            :width="toy.width"
            :height="toy.height"
            alt=""
            decoding="async"
            :loading="eager ? 'eager' : 'lazy'"
            :fetchpriority="eager ? 'high' : undefined"
          >
          <span v-if="card.sticker" class="bp__mark"><small>{{ card.sticker.top }}</small>{{ card.sticker.big }}</span>
        </span>
      </span>
    </span>
  </component>
</template>

<style scoped>
/* Onest 800: кириллица с казахскими буквами, латиница, цифры, ₸ — 196 знаков,
   17 КБ. Лицензия — рядом с файлом, onest-poster-OFL.txt. */
@font-face {
  font-family: 'Onest Poster';
  font-style: normal;
  font-weight: 800;
  font-display: swap;
  src: url('~/assets/fonts/onest-poster-800.woff2') format('woff2');
}

/* Стили лежат в @layer components — почему, см. docs/SCOPED_STYLES_TAILWIND_LAYERS.md */
@layer components {
  .bp {
    display: block;
    color: var(--ink);
    /* Пока шрифт едет — системный, а не --font-sans: жирный системный почти той
       же ширины, и фраза не прыгает, а Nunito подменил бы его ещё раз */
    font-family: 'Onest Poster', system-ui, sans-serif;
    font-weight: 800;
    text-decoration: none;
  }

  .bp__frame,
  .bp__stage,
  .bp__in,
  .bp__text,
  .bp__phrase,
  .bp__label {
    display: block;
  }

  .bp__stage {
    position: relative;
  }

  /* Вид по умолчанию — телефонный (s); m и l включают правила @container ниже. */
  .bp__in {
    --w: var(--s-w);
    --x: var(--s-x);
    --b: var(--s-b);
    --r: var(--s-r);
    --mx: var(--s-mx);
    --my: var(--s-my);
    --fs: var(--s-fs);
    /* от какого края считать поперёк */
    --edge: 100%;
    /* мелкие слова на наклейке */
    --ms: 0.122;
    position: absolute;
    inset: 0;
  }

  .bp__toy {
    position: absolute;
    left: calc(var(--edge) + var(--x) * var(--u));
    bottom: calc(var(--b) * var(--u));
    width: calc(var(--w) * var(--u));
    max-width: none;
    height: auto;
    transform: translateX(-50%) rotate(calc(var(--r) * 1deg));
    /* Тень двойная, как от лампы: чёткая вплотную и мягкая дальше */
    filter: drop-shadow(
        calc(var(--sh) * var(--u)) calc(var(--sh) * 0.85 * var(--u)) calc(var(--sh) * 0.18 * var(--u)) rgb(0 0 0 / 0.2)
      )
      drop-shadow(
        calc(var(--sh) * 1.7 * var(--u)) calc(var(--sh) * 1.6 * var(--u)) calc(var(--sh) * 1.3 * var(--u))
          rgb(0 0 0 / 0.1)
      );
  }

  /* Лист сцены: тени на нём уже нарисованы, а край сливается с цветом баннера.
     Он шире самого баннера, и `min-width` здесь не лишний: на локальном сервере
     слои стилей идут в другом порядке, и общее `max-width: 100%` побеждает */
  .bp__sheet {
    min-width: calc(var(--w) * var(--u));
    filter: none;
    transform: translateX(-50%);
  }

  .bp__shot--l,
  .bp__shot--s {
    display: contents;
  }

  .bp--hero .bp__shot--l {
    display: none;
  }

  .bp__mark {
    position: absolute;
    z-index: 2;
    left: calc(var(--edge) + var(--mx) * var(--u));
    bottom: calc(var(--my) * var(--u));
    display: grid;
    place-content: center;
    width: calc(var(--d) * var(--u));
    height: calc(var(--d) * var(--u));
    border: calc(var(--d) * 0.05 * var(--u)) solid #fff;
    border-radius: 50%;
    background: var(--mark);
    color: var(--mark-ink);
    box-shadow: calc(var(--d) * 0.04 * var(--u)) calc(var(--d) * 0.06 * var(--u)) calc(var(--d) * 0.12 * var(--u))
      rgb(0 0 0 / 0.22);
    transform: translate(-50%, 50%);
    font-size: calc(var(--d) * var(--mk) * var(--u));
    letter-spacing: -0.03em;
    line-height: 1;
    text-align: center;
    white-space: nowrap;
  }

  .bp__mark small {
    display: block;
    margin-bottom: 0.32em;
    font-size: calc(var(--d) * var(--ms) * var(--u));
    letter-spacing: 0;
  }

  .bp__text {
    position: absolute;
    z-index: 1;
    max-width: 100%;
  }

  .bp__phrase {
    width: max-content;
    font-size: calc(var(--fs) * var(--u));
    font-weight: 800;
    letter-spacing: -0.028em;
    line-height: 1.03;
    white-space: pre;
  }

  .bp__plate {
    display: flex;
    align-items: center;
    justify-content: center;
    width: max-content;
    height: calc(var(--plate) * var(--u));
    padding: 0 calc(var(--plate) * 0.3 * var(--u));
    border-radius: calc(var(--plate) * 0.27 * var(--u));
    background: #fff;
    color: #17181c;
    line-height: 1;
    letter-spacing: -0.01em;
  }

  .bp__plate img {
    display: block;
    width: auto;
    max-width: none;
    height: calc(var(--plate) * 0.6 * var(--u));
  }

  /* ─── Слайд ─────────────────────────────────────────────────────────────── */
  .bp--hero {
    position: absolute;
    inset: 0;
    overflow: hidden;
    background: var(--bg);
  }

  /* Сверху и снизу место занимают шапка и белый лист страницы */
  .bp--hero .bp__frame {
    box-sizing: border-box;
    height: 100%;
    padding-top: var(--bp-top, 0px);
    padding-bottom: var(--bp-bottom, 0px);
  }

  .bp--hero .bp__stage {
    container: bp / size;
    height: 100%;
  }

  .bp--hero .bp__in {
    /* Safari до 16 не знает единиц контейнера: там размер берётся от окна */
    --u: min(calc(100vw / 390), calc(62vh / 540));
    --edge: 50%;
    --d: 106;
    --sh: 13;
    --plate: 42;
    --label: 20;
    --wrap: 352;
  }

  @supports (width: 1cqw) {
    .bp--hero .bp__in {
      --u: min(calc(100cqw / 358), calc(100cqh / 505));
    }
  }

  .bp--hero .bp__text {
    left: 0;
    top: calc(30 * var(--u));
  }

  .bp--hero .bp__plate {
    margin-bottom: calc(var(--plate) * 0.36 * var(--u));
  }

  /* Не мельче 19px: белым по цвету мельче читать трудно (WCAG, крупный текст) */
  .bp--hero .bp__label {
    margin-top: calc(var(--fs) * 0.3 * var(--u));
    font-size: max(19px, calc(var(--label) * var(--u)));
    letter-spacing: -0.012em;
    line-height: 1.2;
  }

  /* Рядом со словами — игрушки: длинная подпись идёт в две строки, цена не
     рвётся. Ширины — те же, что `wrap` в utils/studio/scene.ts */
  .bp--staged .bp__label {
    max-width: calc(var(--wrap) * var(--u));
  }

  /* Планшет: игрушка справа от слов */
  @container bp (min-aspect-ratio: 21/20) {
    .bp--hero .bp__in {
      --u: min(calc(100cqw / 704), calc(100cqh / 522));
      --w: var(--m-w);
      --x: var(--m-x);
      --b: var(--m-b);
      --r: var(--m-r);
      --mx: var(--m-mx);
      --my: var(--m-my);
      --fs: var(--m-fs);
      --edge: 100%;
      --d: 128;
      --sh: 18;
      --plate: 54;
      --label: 26;
      --wrap: 380;
    }

    .bp--hero .bp__text {
      top: 50%;
      transform: translateY(-50%);
    }

    .bp--hero .bp__shot--l {
      display: contents;
    }

    .bp--hero .bp__shot--s {
      display: none;
    }
  }

  /* Компьютер */
  @container bp (min-aspect-ratio: 7/4) {
    .bp--hero .bp__in {
      --u: min(calc(100cqw / 1320), calc(100cqh / 548));
      --w: var(--l-w);
      --x: var(--l-x);
      --b: var(--l-b);
      --r: var(--l-r);
      --mx: var(--l-mx);
      --my: var(--l-my);
      --fs: var(--l-fs);
      --d: 192;
      --sh: 24;
      --plate: 80;
      --label: 38;
      --wrap: 560;
    }

    /* Лист со сценой уже экрана — бока тают в цвет баннера; шире — виден целиком.
       Зазор слева и справа считаем от окна: баннер стоит в нём посередине */
    .bp--hero .bp__sheet {
      --left: calc(50vw + 50cqw + (var(--x) - var(--w) / 2) * var(--u));
      --right: calc(50vw - 50cqw - (var(--x) + var(--w) / 2) * var(--u));
      --soft: calc(var(--w) * 0.09 * var(--u));
      --melt: linear-gradient(
        90deg,
        transparent,
        #000 clamp(0px, var(--left) * 9999, var(--soft)),
        #000 calc(100% - clamp(0px, var(--right) * 9999, var(--soft))),
        transparent
      );
      -webkit-mask-image: var(--melt);
      mask-image: var(--melt);
    }
  }

  /* ─── Карточка в ряду ───────────────────────────────────────────────────── */
  .bp--card .bp__frame {
    container: bp / inline-size;
  }

  .bp--card .bp__stage {
    --u: min(1px, calc(81vw / 316));
    aspect-ratio: 316 / 196;
    overflow: hidden;
    border-radius: calc(22 * var(--u));
    background: var(--bg);
  }

  @supports (width: 1cqw) {
    .bp--card .bp__stage {
      --u: calc(100cqw / 316);
    }
  }

  .bp--card .bp__in {
    --d: 72;
    --sh: 8;
    --plate: 34;
    --ms: 0.138;
  }

  .bp--card .bp__text {
    left: calc(18 * var(--u));
    top: calc(16 * var(--u));
  }

  .bp--card .bp__plate--name {
    height: calc(var(--plate) * 0.83 * var(--u));
    font-size: calc(var(--plate) * 0.41 * var(--u));
  }

  .bp--card .bp__phrase {
    margin-top: calc(8 * var(--u));
  }

  /* «Ценник»: тёмным по белому — на цветном фоне мелкие цифры теряются */
  .bp__pill {
    position: absolute;
    z-index: 1;
    left: calc(18 * var(--u));
    bottom: calc(15 * var(--u));
    display: inline-flex;
    align-items: center;
    height: calc(32 * var(--u));
    padding: 0 calc(13 * var(--u));
    border-radius: 99px;
    background: #fff;
    color: #17181c;
    font-size: calc(15 * var(--u));
    letter-spacing: -0.01em;
    line-height: 1;
    white-space: nowrap;
  }

  .bp__count {
    display: none;
  }

  /* Компьютер. Карточка уже 500 (окно 1024–1279) остаётся в телефонном виде:
     в широком цена наезжала бы на игрушку. */
  @container bp (min-width: 500px) {
    .bp--card .bp__stage {
      /* одиночная карточка во всю строку — шире, но не выше соседей */
      --u: calc(100cqw / var(--bp-cols, 712));
      aspect-ratio: var(--bp-cols, 712) / 296;
      border-radius: calc(28 * var(--u));
    }

    .bp--card .bp__in {
      --w: var(--m-w);
      --x: var(--m-x);
      --b: var(--m-b);
      --r: var(--m-r);
      --mx: var(--m-mx);
      --my: var(--m-my);
      --fs: var(--m-fs);
      --d: 112;
      --sh: 10;
      --plate: 48;
      --ms: 0.122;
    }

    .bp--card .bp__text {
      left: calc(40 * var(--u));
      top: calc(34 * var(--u));
    }

    .bp--card .bp__phrase {
      margin-top: calc(12 * var(--u));
    }

    .bp__pill {
      left: calc(40 * var(--u));
      bottom: calc(34 * var(--u));
      height: calc(46 * var(--u));
      padding: 0 calc(22 * var(--u));
      font-size: max(14px, calc(18 * var(--u)));
    }

    .bp__count {
      display: inline;
      white-space: pre;
    }
  }

  a.bp:focus-visible {
    outline: none;
  }

  a.bp--card:focus-visible .bp__stage {
    outline: 3px solid var(--primary);
    outline-offset: 3px;
  }

  a.bp--hero:focus-visible .bp__stage {
    outline: 3px solid var(--ink);
    outline-offset: 4px;
  }
}
</style>
