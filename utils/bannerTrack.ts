/**
 * Как листается слайдер баннеров (`components/home/BannerSlider.vue`).
 *
 * Лента — обычная прокрутка вбок с остановками (scroll-snap): палец и тачпад
 * ведёт сам браузер. Здесь остальное: стрелки, клавиши, мышь, какой баннер
 * сейчас открыт и «листается сам».
 *
 * Без Vue нарочно: на этом же файле работает макет, и правила у них одни.
 */

/** Сам листает раз в шесть секунд. */
export const BANNER_EVERY = 6000

/** Какая часть слайдера должна быть на экране, чтобы он листал сам. */
const SEEN = 0.6

export interface BannerTrackOptions {
  /** Открыт другой баннер. */
  onChange: (index: number) => void
  /** Пора готовить следующий: до показа три секунды — или слайдер тронули. */
  onSoon?: () => void
  /**
   * Чья видимость решает, листать ли самому. Верхний слайдер на телефоне прибит
   * к экрану и лежит под белым листом: он «виден» всегда, следить надо за его
   * распоркой.
   */
  seenBy?: Element | null
  /** Не листать самому и не ехать плавно: как при «уменьшить движение». */
  calm?: boolean
}

/** Все слайдеры страницы. Сам листает только один — тот, что на экране. */
const tracks = new Set<BannerTrack>()
let playing: BannerTrack | null = null
let timer: ReturnType<typeof setTimeout> | null = null

function clear() {
  if (timer)
    clearTimeout(timer)
  timer = null
}

/** Шаги чередуются: подготовить следующий баннер — показать его. */
function wait() {
  clear()
  timer = setTimeout(() => {
    playing?.soon()
    timer = setTimeout(() => {
      playing?.advance()
      wait()
    }, BANNER_EVERY / 2)
  }, BANNER_EVERY / 2)
}

/** Кому листать: из видных — тому, кого видно больше; поровну — верхнему. */
function choose() {
  let best: BannerTrack | null = null
  if (!document.hidden) {
    for (const track of tracks) {
      if (track.plays && track.seen >= SEEN && (!best || track.seen > best.seen))
        best = track
    }
  }
  if (best === playing)
    return
  playing = best
  if (best)
    wait()
  else
    clear()
}

export class BannerTrack {
  /** Какая часть слайдера на экране, 0…1. */
  seen = 0
  index = 0
  /** Тронули, навели мышь или перелистнули — сам больше не листает. */
  private touched = false
  private observer: IntersectionObserver
  private still = window.matchMedia('(prefers-reduced-motion: reduce)')
  private off = new AbortController()

  /** `box` — слайдер целиком, `el` — сама лента: её дети — баннеры. */
  constructor(private box: HTMLElement, private el: HTMLElement, private options: BannerTrackOptions) {
    const on = { signal: this.off.signal, passive: true }
    const touch = () => this.touch()

    el.addEventListener('scroll', () => this.sync(), on)
    box.addEventListener('pointerdown', touch, on)
    // Не mouseenter: он приходит и тогда, когда страницу прокрутили и слайдер сам
    // подъехал под стоящую мышь
    box.addEventListener('mousemove', e => (e.movementX || e.movementY) && this.touch(), on)
    box.addEventListener('focusin', touch, on)
    box.addEventListener('keydown', e => this.onKey(e), { signal: this.off.signal })
    el.addEventListener('wheel', e => Math.abs(e.deltaX) > Math.abs(e.deltaY) && this.touch(), on)
    el.addEventListener('mousedown', e => this.onMouse(e), on)
    // Баннер — ссылка с картинкой: без этого браузер потащит её саму
    el.addEventListener('dragstart', e => e.preventDefault(), { signal: this.off.signal })
    document.addEventListener('visibilitychange', choose, on)
    this.still.addEventListener('change', choose, on)

    this.observer = new IntersectionObserver((entries) => {
      this.seen = entries.at(-1)!.intersectionRatio
      choose()
    }, { threshold: [0, 0.3, SEEN, 0.8, 1] })
    // На компьютере распорка спрятана: слайдер — обычный блок, следим за ним
    const { seenBy } = options
    this.observer.observe(seenBy?.getClientRects().length ? seenBy : box)

    tracks.add(this)
    this.sync()
  }

  private get calm() {
    return this.options.calm || this.still.matches
  }

  get plays() {
    return !this.touched && !this.calm && this.el.childElementCount > 1
  }

  /** Перелистнуть рукой: после последнего — первый, и обратно. */
  go(index: number) {
    this.touch()
    this.show(index)
  }

  advance() {
    this.show(this.index + 1)
  }

  soon() {
    this.options.onSoon?.()
  }

  stop() {
    this.off.abort()
    this.observer.disconnect()
    tracks.delete(this)
    choose()
  }

  private touch() {
    this.soon()
    if (this.touched)
      return
    this.touched = true
    choose()
  }

  /** Где стоит баннер, если считать от начала ленты. */
  private at(index: number) {
    const slides = this.el.children as HTMLCollectionOf<HTMLElement>
    return slides[index]!.offsetLeft - slides[0]!.offsetLeft
  }

  private sync() {
    const { scrollLeft, scrollWidth, clientWidth, childElementCount: count } = this.el
    if (!count)
      return
    let near = 0
    for (let i = 1; i < count; i++) {
      if (Math.abs(this.at(i) - scrollLeft) < Math.abs(this.at(near) - scrollLeft))
        near = i
    }
    // Последняя карточка до левого края не доезжает, если рядом видна соседняя
    if (scrollLeft > 0 && scrollLeft >= scrollWidth - clientWidth - 2)
      near = count - 1
    if (near === this.index)
      return
    this.index = near
    this.options.onChange(near)
  }

  private show(index: number) {
    const count = this.el.childElementCount
    this.el.scrollTo({
      left: this.at((index + count) % count),
      behavior: this.calm ? 'instant' : 'smooth',
    })
  }

  private onKey(event: KeyboardEvent) {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (!step || event.altKey || event.ctrlKey || event.metaKey)
      return
    event.preventDefault()
    this.go(this.index + step)
  }

  /**
   * Протяжка мышью. На `mouse-`, а не `pointer-`: как только лента поехала,
   * Chrome отбирает указатель (та же грабля разобрана в `useRailScroll`).
   */
  private onMouse(event: MouseEvent) {
    const { el } = this
    if (event.button !== 0 || el.childElementCount < 2)
      return
    const start = { x: event.clientX, left: el.scrollLeft, index: this.index }
    // В уменьшенном окошке (предпросмотр) мышь проходит меньше, чем лента
    const zoom = el.getBoundingClientRect().width / el.offsetWidth || 1
    const off = new AbortController()
    let moved = 0

    window.addEventListener('mousemove', (e) => {
      moved = (e.clientX - start.x) / zoom
      if (!('drag' in el.dataset) && Math.abs(moved) < 4)
        return
      // Остановки на время протяжки снимает стиль [data-drag]
      el.dataset.drag = ''
      el.scrollLeft = start.left - moved
    }, { signal: off.signal })

    window.addEventListener('mouseup', () => {
      off.abort()
      if (!('drag' in el.dataset))
        return
      // Клик, которым кончилась протяжка, не должен открыть баннер под мышью
      const block = (e: Event) => {
        e.preventDefault()
        e.stopPropagation()
      }
      el.addEventListener('click', block, { capture: true, once: true })
      setTimeout(() => el.removeEventListener('click', block, true))

      const step = Math.abs(moved) > el.clientWidth * 0.12 ? -Math.sign(moved) : 0
      const last = el.childElementCount - 1
      this.show(Math.min(last, Math.max(0, start.index + step)))
      // Раньше остановки не вернуть: лента прыгнула бы, не доехав
      setTimeout(() => delete el.dataset.drag, this.calm ? 0 : 500)
    }, { signal: off.signal })
  }
}
