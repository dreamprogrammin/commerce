<script setup lang="ts">
import type { WarehouseData, WarehouseGood, WarehouseOrder } from '@/utils/warehouse'
import { useMediaQuery } from '@vueuse/core'
import { ArrowLeft, ArrowRight, Check, Copy, Minus, Plus, Send } from 'lucide-vue-next'
import { storeToRefs } from 'pinia'
import { toast } from 'vue-sonner'
import { useSupabaseStorage } from '@/composables/menuItems/useSupabaseStorage'
import { BUCKET_NAME_PRODUCT } from '@/constants'
import { useAdminRestockStore } from '@/stores/adminStore/adminRestockStore'
import { formatPrice } from '@/utils/formatPrice'
import { plural } from '@/utils/restockOrder'
import { interestText, priceLines, stockLeftDays, WAREHOUSE_BAYS, warehouseOrders, warehouseQty } from '@/utils/warehouse'

/*
 * «Пора заказать» под сценой склада (24.12.2026): отметить, поправить штуки,
 * собрать заказы по поставщикам, отправить и нажать «Заказал». Правки и заказы —
 * те же, что на странице «К закупке» (adminRestockStore, /api/admin/restock/orders).
 */
const props = defineProps<{ data: WarehouseData }>()
const emit = defineEmits<{ ordered: [] }>()
const selected = defineModel<string | null>('selected', { required: true })
/** Заказы собраны — вместо списка */
const collecting = defineModel<boolean>('collecting', { required: true })

const { getVariantUrl } = useSupabaseStorage()
const store = useAdminRestockStore()
const { drafts } = storeToRefs(store)
/** Цены — справа, на узком экране под строкой */
const side = useMediaQuery('(min-width: 1280px)')

const goods = computed(() => props.data.goods)
const all = ref(false)
const rows = computed(() => all.value ? goods.value : goods.value.slice(0, WAREHOUSE_BAYS))
const names = computed(() => new Map(props.data.suppliers.map(s => [s.id, s.name])))
const supplierOf = (g: WarehouseGood) => g.supplierId ? names.value.get(g.supplierId) ?? 'Поставщик' : null
const shown = computed(() => goods.value.find(g => g.id === selected.value) ?? (side.value ? goods.value[0] : undefined))
const compared = computed(() => !!shown.value && priceLines(shown.value, null).length > 1)

const qty = (g: WarehouseGood) => warehouseQty(g, drafts.value)
function setQty(g: WarehouseGood, value: number) {
  const n = Math.min(Math.max(value, 0), 999)
  // Совпало с правилом товара — правка не нужна
  store.setQuantity(g.supplierId!, g.id, n === g.restockQty ? null : n)
}
/** Правило с нулём штук: отметить — значит взять хотя бы одну */
const take = (g: WarehouseGood, on: boolean) => setQty(g, on ? Math.max(g.restockQty, 1) : 0)
function pick(g: WarehouseGood) {
  selected.value = !side.value && selected.value === g.id ? null : g.id
}

const orders = computed(() => warehouseOrders(props.data, drafts.value, new Date()))
const total = computed(() => orders.value.reduce((n, o) => ({ positions: n.positions + o.totals.positions, cost: n.cost + o.totals.cost, noCost: n.noCost + o.totals.withoutCost }), { positions: 0, cost: 0, noCost: 0 }))

const totalNote = computed(() => `${total.value.positions} ${plural(total.value.positions, 'товар', 'товара', 'товаров')} у ${orders.value.length} ${plural(orders.value.length, 'поставщика', 'поставщиков', 'поставщиков')}${total.value.noCost ? `, ${total.value.noCost} без цены` : ''}`)

/** Уже заказанное — остаётся карточкой, пока владелец не вернётся к списку */
const sent = ref<{ number: number, name: string, units: number }[]>([])
const busy = ref<string | null>(null)
watch(collecting, on => on && (sent.value = []))

async function copy(o: WarehouseOrder) {
  try {
    await navigator.clipboard.writeText(o.text)
    toast.success('Текст заказа скопирован', { description: o.supplier.name })
  }
  catch {
    toast.error('Не удалось скопировать')
  }
}
async function place(o: WarehouseOrder) {
  if (busy.value)
    return
  busy.value = o.supplier.id
  try {
    const saved = await adminFetch<{ number: number }>('/api/admin/restock/orders', {
      method: 'POST',
      body: { supplierId: o.supplier.id, items: o.rows.map(r => ({ productId: r.item.id, quantity: r.quantity })) },
    })
    // Только заказанное: добавленное вручную в «К закупке» остаётся там
    for (const r of o.rows)
      store.setQuantity(o.supplier.id, r.item.id, null)
    sent.value.push({ number: saved.number, name: o.supplier.name, units: o.totals.units })
    emit('ordered')
  }
  catch (error: any) {
    toast.error('Не удалось сохранить заказ', { description: error.data?.message || error.message })
  }
  finally {
    busy.value = null
  }
}
/** Сохранённый заказ до перечитывания остатков ещё в списке — второй раз не показываем */
const sentNames = computed(() => new Set(sent.value.map(s => s.name)))
const waiting = computed(() => orders.value.filter(o => !sentNames.value.has(o.supplier.name)))
</script>

<template>
  <section v-if="collecting" class="rounded-[20px] bg-background p-5 shadow-sm" aria-label="Заказы поставщикам" data-testid="warehouse-orders">
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="text-lg font-bold">
          {{ waiting.length ? `${waiting.length} ${plural(waiting.length, 'заказ готов', 'заказа готовы', 'заказов готовы')}` : 'Всё заказано' }}
        </h2>
        <p class="text-sm text-muted-foreground">
          {{ waiting.length ? 'Каждому поставщику свой. Отправьте и отметьте «Заказал»' : 'Заказы лежат в «Поставках»' }}
        </p>
      </div>
      <Button variant="outline" class="h-11" data-testid="warehouse-back" @click="collecting = false">
        <ArrowLeft class="size-4" />
        {{ waiting.length ? 'Изменить' : 'К списку' }}
      </Button>
    </div>
    <div class="grid gap-3.5" style="grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr))">
      <article v-for="o in waiting" :key="o.supplier.id" class="flex flex-col gap-3 rounded-2xl bg-muted/60 p-4" data-testid="warehouse-order-card">
        <h3 class="font-bold">
          {{ o.supplier.name }}
        </h3>
        <ul class="flex flex-1 flex-col gap-2 text-sm">
          <li v-for="r in o.rows" :key="r.item.id" class="flex justify-between gap-3">
            <span class="min-w-0">{{ r.item.name }}</span><b class="whitespace-nowrap">{{ r.quantity }} шт.</b>
          </li>
        </ul>
        <p v-if="o.extra" class="text-[13px] text-muted-foreground">
          Ещё {{ o.extra }} {{ plural(o.extra, 'товар добавлен', 'товара добавлены', 'товаров добавлены') }} вручную на странице
          <NuxtLink to="/admin/restock" class="text-primary hover:underline">
            «К закупке»
          </NuxtLink>: сюда не входит
        </p>
        <div>
          <b class="text-xl tabular-nums">{{ formatPrice(o.totals.cost) }} ₸</b>
          <span v-if="o.totals.withoutCost" class="block text-[13px] text-muted-foreground">без {{ o.totals.withoutCost }} {{ plural(o.totals.withoutCost, 'товара', 'товаров', 'товаров') }}: нет закупочной цены</span>
        </div>
        <div class="flex flex-wrap gap-2">
          <Button v-if="o.whatsapp" variant="outline" class="h-11 flex-[1_0_auto]" as-child>
            <a :href="o.whatsapp" target="_blank" rel="noopener" data-testid="warehouse-whatsapp"><Send class="size-4" /> WhatsApp</a>
          </Button>
          <Button variant="outline" class="h-11 flex-[1_0_auto]" @click="copy(o)">
            <Copy class="size-4" /> Текст
          </Button>
          <Button class="h-11 basis-full" :disabled="!!busy" data-testid="warehouse-place" @click="place(o)">
            {{ busy === o.supplier.id ? 'Сохраняю…' : 'Заказал' }}
          </Button>
        </div>
      </article>
      <article v-for="s in sent" :key="s.number" class="flex items-start gap-3 rounded-2xl bg-green-100 p-4 text-green-900" data-testid="warehouse-sent">
        <Check class="mt-0.5 size-5 shrink-0" />
        <span class="min-w-0"><b class="block">{{ s.name }}</b>Заказ №{{ s.number }} сохранён, {{ s.units }} шт.</span>
      </article>
    </div>
  </section>

  <section v-else-if="!goods.length" class="flex flex-col items-center gap-2 rounded-[20px] bg-background px-6 py-11 text-center shadow-sm" data-testid="warehouse-calm">
    <span class="flex size-14 items-center justify-center rounded-full bg-green-100 text-green-800"><Check class="size-7" /></span>
    <h2 class="text-lg font-bold">
      Заказывать нечего
    </h2>
    <p class="max-w-[380px] text-sm text-muted-foreground">
      Все товары выше своего порога. Когда что-то начнёт кончаться, оно появится здесь
    </p>
  </section>

  <div v-else class="flex items-start gap-4">
    <section class="min-w-0 flex-1 rounded-[20px] bg-background shadow-sm" aria-label="Пора заказать" data-testid="warehouse-list">
      <div class="px-5 pb-3.5 pt-5">
        <h2 class="text-lg font-bold">
          Пора заказать
        </h2>
        <p class="text-sm text-muted-foreground">
          Сколько брать — по правилу товара, можно изменить
        </p>
      </div>
      <ul>
        <li v-for="g in rows" :key="g.id" class="border-t" :class="shown?.id === g.id ? 'bg-primary/5' : ''" data-testid="warehouse-row" :data-good="g.id">
          <div class="wh-row">
            <input v-if="g.supplierId" type="checkbox" class="size-[22px] accent-primary" :checked="qty(g) > 0" :aria-label="`Заказать: ${g.name}`" data-testid="warehouse-take" @change="take(g, ($event.target as HTMLInputElement).checked)">
            <span v-else />
            <button type="button" class="flex min-h-14 min-w-0 items-center gap-3 rounded-xl p-1 text-left" :aria-pressed="shown?.id === g.id" data-testid="warehouse-pick" @click="pick(g)">
              <span class="size-12 shrink-0 overflow-hidden rounded-xl border bg-white">
                <img v-if="g.imageUrl" :src="getVariantUrl(BUCKET_NAME_PRODUCT, g.imageUrl, 'sm') ?? undefined" alt="" width="48" height="48" loading="lazy" class="size-full object-contain">
              </span>
              <span class="flex min-w-0 flex-col gap-1">
                <b class="line-clamp-2 text-[15px] leading-5">{{ g.name }}</b>
                <span class="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground">
                  <span class="rounded-md px-2 font-bold" :class="g.stock > 0 ? 'bg-amber-100 text-amber-900' : 'bg-red-100 text-red-800'">{{ stockLeftDays(g) }}</span>
                  <span>{{ supplierOf(g) ?? 'Без поставщика' }}<template v-if="g.costPrice"> · {{ formatPrice(g.costPrice) }} ₸</template></span>
                  <span v-if="interestText(g)" class="font-semibold text-primary" data-testid="warehouse-interest">{{ interestText(g) }}</span>
                </span>
              </span>
            </button>
            <div v-if="g.supplierId" class="wh-step">
              <button type="button" :aria-label="`Меньше: ${g.name}`" :disabled="!qty(g)" @click="setQty(g, qty(g) - 1)">
                <Minus class="size-4" />
              </button>
              <span aria-live="polite" data-testid="warehouse-qty">{{ qty(g) }}</span>
              <button type="button" :aria-label="`Больше: ${g.name}`" data-testid="warehouse-more" @click="setQty(g, qty(g) + 1)">
                <Plus class="size-4" />
              </button>
            </div>
            <NuxtLink v-else :to="`/admin/products/${g.id}`" class="wh-assign text-sm font-semibold text-primary hover:underline">
              Назначить поставщика
            </NuxtLink>
            <b class="wh-sum">{{ qty(g) ? g.costPrice ? `${formatPrice(g.costPrice * qty(g))} ₸` : 'цены нет' : '—' }}</b>
          </div>
          <AdminWarehousePrice v-if="!side && shown?.id === g.id" :good="g" :supplier="supplierOf(g)" class="px-4 pb-4 pt-1" />
        </li>
      </ul>
      <button v-if="goods.length > WAREHOUSE_BAYS" type="button" class="min-h-11 w-full border-t text-sm font-semibold text-primary hover:bg-primary/5" data-testid="warehouse-all" @click="all = !all">
        {{ all ? 'Свернуть' : `Показать ещё ${goods.length - WAREHOUSE_BAYS}` }}
      </button>
      <div class="flex flex-wrap items-center justify-between gap-3 border-t px-5 pb-[18px] pt-4">
        <div>
          <b class="text-2xl tabular-nums" data-testid="warehouse-total">{{ formatPrice(total.cost) }} ₸</b>
          <p class="text-sm text-muted-foreground" data-testid="warehouse-total-note">
            {{ totalNote }}
          </p>
        </div>
        <Button class="h-11" :disabled="!orders.length" data-testid="warehouse-collect" @click="collecting = true">
          Собрать заказ
          <ArrowRight class="size-4" />
        </Button>
      </div>
    </section>

    <section v-if="side && shown" class="w-[340px] shrink-0 rounded-[20px] bg-background p-5 shadow-sm" aria-label="Цены поставщиков" data-testid="warehouse-side">
      <h2 class="mb-3.5 text-lg font-bold">
        {{ compared ? 'У кого дешевле' : 'Цена поставщика' }}
      </h2>
      <b class="block leading-5">{{ shown.name }}</b>
      <span class="mb-3.5 block text-sm text-muted-foreground">Продаём за {{ formatPrice(shown.price) }} ₸</span>
      <AdminWarehousePrice :good="shown" :supplier="supplierOf(shown)" />
    </section>
  </div>
</template>
