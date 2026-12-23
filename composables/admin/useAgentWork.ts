import type { InjectionKey, Ref } from 'vue'
import type { TeamPour } from '@/utils/aiAgentTeam'
import type { AkPanel } from '@/utils/aiKnowledge'
import type { AkCleanupResult } from '@/utils/aiKnowledgeCleanup'
import { toast } from 'vue-sonner'
import { useAgentTeam } from '@/composables/admin/useAgentTeam'
import { useBuyTeam } from '@/composables/admin/useBuyTeam'
import { adminFetch } from '@/utils/adminFetch'
import { teamPourOf } from '@/utils/aiAgentTeam'
import { plural } from '@/utils/restockOrder'

type Ok = Extract<AkPanel, { state: 'ok' }>

/** «Прокачать ИИ», пока открыта: её точные знания и как их перечитать */
export interface AgentWorkPage {
  panel: Ref<Ok | null>
  refresh: () => Promise<void>
}

/** Описание тоста — не длиннее двух строк на телефоне */
const STARTED_ELSEWHERE = 'Начат в другой вкладке или до перезагрузки — данные придут сами'
const KNOWLEDGE = '/admin/ai-knowledge'
/** Страницы, которые сами пишут черновики при открытии (useAgentDrafts с auto) */
const OWN_WRITER = ['/admin', '/admin/ai-drafts']

const num = (n: number) => n.toLocaleString('ru-RU')
const phrasesWord = (n: number) => `${num(n)} ${plural(n, 'запрос', 'запроса', 'запросов')}`
const errorText = (e: any, fallback: string) => e?.data?.message || e?.statusMessage || fallback

/**
 * Работа агентов во всей админке (8.12.2026). Владелец: роботы бегают по всем
 * разделам, «но при этом работа должна в действительности идти»; на план — «начинай».
 *
 * Сюда из «Прокачать ИИ» переехали налив Search Console и Merchant, чистка
 * запросов и обход Главного (useAgentTeam): макет админки живёт, пока открыта
 * любая её страница. Страница знаний, пока открыта, подключает свои точные
 * знания (attach) — обход видит их, а её кнопки зовут эти же функции.
 *
 * Уведомления — по кнопке и на «Прокачать ИИ», как раньше. На остальных
 * страницах обход молчит: что делается и чем кончилось, видно у роботов.
 */
export function useAgentWork() {
  const route = useRoute()
  const onKnowledge = computed(() => route.path === KNOWLEDGE)
  const page = shallowRef<AgentWorkPage | null>(null)
  // Точные знания — пока страница подключена: она сама отключается, уходя. По маршруту
  // не судить — после «назад» маршрут в макете отстаёт от адреса, и обход вернувшейся
  // страницы шёл бы вслепую, не перечитав знаний и черновиков
  const exact = computed(() => !!page.value)
  const panel = computed(() => exact.value ? page.value!.panel.value : null)

  const refreshing = ref(false)
  const merchantRefreshing = ref(false)
  const cleaning = ref(false)

  async function refreshPanel() {
    if (exact.value)
      await page.value!.refresh()
  }
  /** Знания поменялись: сводка обхода и, если открыта, «Прокачать ИИ». Обход создаётся ниже — он зовёт эти же функции */
  let reloadLight: () => Promise<void> = async () => {}
  const knowledgeChanged = () => Promise.all([reloadLight(), refreshPanel()])

  /**
   * manual — кнопкой: налить в любом случае и сразу почистить новые запросы.
   * Обход Главного (manual = false) наливает, только если всё ещё старое, а чистит следующим шагом
   */
  async function refreshFromGoogle(manual = true): Promise<TeamPour> {
    if (refreshing.value)
      return 'busy'
    refreshing.value = true
    const loud = manual || onKnowledge.value
    try {
      const r = await adminFetch<{ phrases: number, pages: number, newPhrases: number } | { off: 'busy' | 'fresh' }>('/api/admin/ai-knowledge/refresh', { method: 'POST', body: { auto: !manual } })
      if ('off' in r) {
        if (r.off === 'busy' && manual)
          toast.info('Search Console уже наливается', { description: STARTED_ELSEWHERE })
        // Пока админка была открыта, налила другая вкладка — перечитать знания.
        // Обход перечитывает сам, один раз после обоих наливов
        if (r.off === 'fresh' && manual)
          await knowledgeChanged()
        return r.off
      }
      if (loud) {
        toast.success('Знания обновлены из Search Console', {
          description: `${phrasesWord(r.phrases)} по ${num(r.pages)} ${plural(r.pages, 'странице', 'страницам', 'страницам')}, новых — ${num(r.newPhrases)}`,
        })
      }
      // Новые запросы — агенту на чистку, без владельца; знания она перечитает в конце
      if (manual)
        runCleanup()
      return 'done'
    }
    catch (err) {
      if (loud)
        toast.error('Не обновилось', { description: errorText(err, 'Search Console не ответил') })
      return 'fail'
    }
    finally {
      refreshing.value = false
    }
  }

  async function refreshMerchant(manual = true): Promise<TeamPour> {
    if (merchantRefreshing.value)
      return 'busy'
    merchantRefreshing.value = true
    try {
      const r = await adminFetch<{ products: number, impressions: number, clicks: number, notEligible: number } | { off: 'busy' | 'fresh' }>('/api/admin/ai-knowledge/merchant', { method: 'POST', body: { auto: !manual } })
      if ('off' in r) {
        if (r.off === 'busy' && manual)
          toast.info('Merchant Center уже наливается', { description: STARTED_ELSEWHERE })
        if (r.off === 'fresh' && manual)
          await knowledgeChanged()
        return r.off
      }
      if (manual) {
        toast.success('Налито из Merchant Center', {
          description: `${num(r.products)} ${plural(r.products, 'товар', 'товара', 'товаров')}: ${num(r.impressions)} ${plural(r.impressions, 'показ', 'показа', 'показов')}, ${num(r.clicks)} ${plural(r.clicks, 'клик', 'клика', 'кликов')} в «Покупках»`,
        })
        await knowledgeChanged()
      }
      return 'done'
    }
    catch (err) {
      // Сам при открытии — молча: причина видна по кнопке «Налить свежее»
      if (manual)
        toast.error('Не налилось', { description: errorText(err, 'Merchant Center не ответил') })
      return 'fail'
    }
    finally {
      merchantRefreshing.value = false
    }
  }

  // План владельца 4.12: новые запросы после обновления проходят правила и
  // дешёвую модель; мусор — сразу в «Не использовать» с пометкой, вернуть — кнопкой
  async function runCleanup(manual = false): Promise<{ checked: number, hidden: number } | 'busy' | null> {
    if (cleaning.value)
      return 'busy'
    cleaning.value = true
    const loud = manual || onKnowledge.value
    const total = { checked: 0, hiddenAuto: 0, hiddenAi: 0 }
    let last: AkCleanupResult | null = null
    try {
      // Проход — до 750 запросов; дальше ещё, пока есть непроверенные (не больше 10 раз за раз)
      for (let i = 0; i < 10; i++) {
        last = await adminFetch<AkCleanupResult>('/api/admin/ai-knowledge/cleanup', { method: 'POST' })
        // Чистит другая вкладка или проход до перезагрузки — его итог придёт сам, по пульсу команды
        if (last.off === 'busy')
          break
        total.checked += last.checked
        total.hiddenAuto += last.hiddenAuto
        total.hiddenAi += last.hiddenAi
        if (!last.more)
          break
      }
      if (last?.off === 'busy' && !total.checked) {
        if (manual)
          toast.info('Чистка уже идёт', { description: 'Начата в другой вкладке или до перезагрузки — итог придёт сам' })
        return 'busy'
      }
      if (loud && (total.checked || manual)) {
        const hidden = total.hiddenAuto + total.hiddenAi
        toast.success(`Агент проверил ${phrasesWord(total.checked)}`, {
          description: hidden ? `Спрятал ${num(hidden)} — они в «Не использовать», вернуть можно кнопкой` : 'Мусора не нашёл',
        })
      }
      if (last?.off === 'key' && manual)
        toast.warning('ИИ не спрашивали — нет ключа модели', { description: 'Правила сработали; ключ — на странице «Модели ИИ»' })
      // Свой на месяц или общий на весь сайт — видно там же, где их пополняют
      if (last?.off === 'budget' && loud)
        toast.warning('ИИ не спрашивали — кончился бюджет', { description: 'Правила сработали. Сколько осталось — «Платные сервисы»' })
      if (last?.error && loud)
        toast.error('ИИ не ответил', { description: last.error })
      await knowledgeChanged()
      return { checked: total.checked, hidden: total.hiddenAuto + total.hiddenAi }
    }
    catch (err) {
      if (loud)
        toast.error('Чистка не прошла', { description: errorText(err, '') })
      return null
    }
    finally {
      cleaning.value = false
    }
  }

  const team = useAgentTeam({ panel, exact }, { pouring: computed(() => refreshing.value || merchantRefreshing.value), cleaning }, {
    // Знания — перечитать один раз после обоих наливов: шагу чистки нужно знать,
    // что налились новые запросы
    pour: async ({ gsc, merchant }) => {
      const parts = await Promise.all([gsc ? refreshFromGoogle(false) : null, merchant ? refreshMerchant(false) : null])
      if (parts.includes('done') || parts.includes('fresh'))
        await knowledgeChanged()
      return teamPourOf(parts)
    },
    clean: () => runCleanup(),
    refreshPanel,
  })
  reloadLight = team.loadLight

  // «Умный закуп» (11.12.2026): Главный один на всех — после знаний будит Читателя,
  // Оценщика и Описателя. Одна очередь: команды не спорят за модель и не мешают друг другу
  const buy = useBuyTeam()
  async function run(opts: { fresh?: boolean } = {}) {
    await team.run(opts)
    await buy.run()
  }
  /** Главный — каким его видят роботы по админке: пока будит закуп, его облака — про закуп */
  const main = computed(() => buy.running.value && buy.view.value ? buy.view.value.main : team.view.value.main)

  /**
   * «Прокачать ИИ» открылась (или вернулись на удержанную): её точные знания —
   * обходу; обход — заново, как только знания и список черновиков на месте
   */
  function attach(p: AgentWorkPage, opts: { first: boolean }) {
    page.value = p
    if (!opts.first) {
      run()
      return
    }
    team.drafts.refresh()
    const stop = watch([p.panel, () => team.drafts.data.value, () => team.drafts.error.value], ([v, d, e]) => {
      if (v && (d != null || e != null)) {
        queueMicrotask(() => stop())
        run({ fresh: true })
      }
    }, { immediate: true })
  }
  function detach(p: AgentWorkPage) {
    if (page.value === p)
      page.value = null
  }

  // Открыли админку не с «Прокачать ИИ» — обход по сводке, когда страница загрузит своё.
  // Дашборд и «На одобрение» сами проверяют итоги, считают спрос и пишут черновики —
  // там обход позже: сводка к тому времени покажет, что сделано, и он не повторит.
  // Со страницы знаний обход начнёт она сама
  onMounted(() => {
    if (!onKnowledge.value)
      setTimeout(() => run(), OWN_WRITER.includes(route.path) ? 8000 : 1500)
  })

  /**
   * Идёт совет (шаг 4 «Совета», 21.12.2026): участники уходят со своих мест на
   * «Прокачать ИИ» и «Умном закупе» с табличкой «На совете», гуляющие — в пункт
   * меню «Совет». Владелец выбрал: работа при этом идёт, роботы только нарисованы
   * на совете. Страница совета знает точно (councilHere), остальные — по пульсу.
   */
  const councilHere = ref<boolean | null>(null)
  const atCouncil = computed(() => councilHere.value ?? !!team.pulse.value?.council)

  return {
    view: team.view,
    main,
    atCouncil,
    councilHere,
    known: team.known,
    steps: team.steps,
    /** Черновики обхода — «Библиотеке»: лоток, эталоны, место до и после */
    drafts: team.drafts.state,
    /** Идёт обход знаний — плашка «идёт обход» в их сцене; у закупа — buy.running */
    running: team.running,
    /** Главный занят — идёт обход знаний или закупа (роботы по админке) */
    busy: computed(() => team.running.value || buy.running.value),
    buy,
    refreshing,
    merchantRefreshing,
    cleaning,
    refreshFromGoogle,
    refreshMerchant,
    runCleanup,
    run,
    attach,
    detach,
    onKnowledge,
  }
}

export type AgentWork = ReturnType<typeof useAgentWork>
export const AGENT_WORK: InjectionKey<AgentWork> = Symbol('agent-work')

/** Работа агентов из макета админки; вне админки её нет */
export function useInjectedAgentWork(): AgentWork {
  const work = inject(AGENT_WORK, null)
  if (!work)
    throw new Error('useInjectedAgentWork: нет макета админки (layouts/Admin.vue)')
  return work
}
