import type { ReceivingTaskResult } from '@/utils/receivingTasks'
import type { ReceiveResult, SupplierOrder } from '@/utils/supplierOrders'
import { toast } from 'vue-sonner'
import { useAdminRevalidateStore } from '@/stores/adminStore/adminRevalidateStore'
import { adminFetch } from '@/utils/adminFetch'
import { plural } from '@/utils/restockOrder'

/**
 * «Принять» — одно на окно приёмки (components/admin/purchasing/ReceiveOrderDialog.vue)
 * и «Оприходовать» сверки счёта с телефона на дне «Приёмки товаров»
 * (pages/admin/receiving/[day].vue, 28.11.2026): пришедшее — к остатку, кеш карточек — сразу, показанные новые
 * товары — поисковикам, итог — тостом. Ошибку бросает: что с ней делать, решает страница.
 */
export function useReceiveSubmit() {
  const revalidateStore = useAdminRevalidateStore()
  const { notifyProducts } = useSeoIndexing()

  /** Пришедшее — дальше: кеш карточек и поисковики; строки итога — для тоста */
  function afterReceive(result: Pick<ReceiveResult, 'received' | 'shown' | 'notified'>): string[] {
    // Кеш карточек сразу: уведомление «снова в наличии» ведёт на карточку,
    // а закешированная на сутки страница показала бы «нет в наличии»
    const productIds = result.received.map(r => r.product_id)
    if (productIds.length) {
      revalidateStore.enqueue({ productIds })
      revalidateStore.flushNow()
    }
    // Новый товар только что появился на сайте — поисковикам
    const shown = result.shown ?? []
    if (shown.length)
      void notifyProducts(shown.map(s => s.slug))
    return [
      result.notified ? `«Товар снова в наличии» ушло ${result.notified} ${plural(result.notified, 'покупателю', 'покупателям', 'покупателям')}` : '',
      shown.length ? `На сайте ${plural(shown.length, 'появился', 'появились', 'появились')} ${shown.length} ${plural(shown.length, 'новый товар', 'новых товара', 'новых товаров')}` : '',
    ]
  }

  async function receive(order: Pick<SupplierOrder, 'id' | 'number'>, quantities: Record<string, number>, close: boolean): Promise<ReceiveResult> {
    const result = await adminFetch<ReceiveResult>(`/api/admin/restock/orders/${order.id}/receive`, {
      method: 'POST',
      body: {
        items: Object.entries(quantities).map(([productId, quantity]) => ({ productId, quantity })),
        close,
      },
    })
    toast.success(`Принято ${result.units} шт. по заказу №${order.number}`, {
      description: [
        result.status === 'received' ? 'Заказ закрыт' : 'Заказ открыт — ждём остальное',
        ...afterReceive(result),
      ].filter(Boolean).join('. '),
    })
    return result
  }

  /**
   * Сверка счёта с телефона: штуки раскладывает по заказам задания база.
   * `revision` — номер счёта, который видели: телефон прислал новый — 409.
   */
  async function receiveTask(
    task: { id: string, revision: number },
    supplier: string,
    quantities: Record<string, number>,
    close: boolean,
  ): Promise<ReceivingTaskResult> {
    const result = await adminFetch<ReceivingTaskResult>(`/api/admin/receiving/tasks/${task.id}/receive`, {
      method: 'POST',
      body: {
        items: Object.entries(quantities).filter(([, n]) => n > 0).map(([productId, quantity]) => ({ productId, quantity })),
        revision: task.revision,
        close,
      },
    })
    const closed = result.orders.filter(o => o.status === 'received').map(o => `№${o.number}`)
    const open = result.orders.filter(o => o.status !== 'received').map(o => `№${o.number}`)
    toast.success(`Оприходовано ${result.units} шт. — ${supplier}`, {
      description: [
        closed.length ? `${closed.length > 1 ? 'Закрыты' : 'Закрыт'} ${closed.join(', ')}` : '',
        open.length ? `${open.join(', ')} — ждём остальное` : '',
        result.untouched.length ? `${result.untouched.map(n => `№${n}`).join(', ')} — ничего не пришло, ${result.untouched.length > 1 ? 'остались открытыми' : 'остался открытым'}` : '',
        ...afterReceive(result),
      ].filter(Boolean).join('. '),
    })
    return result
  }

  return { receive, receiveTask }
}
