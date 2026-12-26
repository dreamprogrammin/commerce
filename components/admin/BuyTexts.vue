<script setup lang="ts">
import type { BuyText } from '@/utils/buyTeam'
import { ExternalLink, Star } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { adminFetch } from '@/utils/adminFetch'
import { plural } from '@/utils/restockOrder'

/*
 * «На одобрение»: тексты Описателя (11.12.2026). Владелец: тексты новинкам —
 * «черновиком в „На одобрение“, как у Писателя; на сайт — только после
 * „Одобрить“». Описатель пишет новинкам поставщиков с высоким спросом; текст
 * лежит у товара поставщика. «Одобрить» открывает «На сайт» с этим текстом —
 * цену и остаток ставит владелец, товар появится на сайте, когда он сохранит
 * (форма отмечает пост «Добавил»). «Не брать» — пост в «Не брать», как на
 * «Товарах поставщиков».
 *
 * «В эталоны» (16.12.2026) — та же «На сайт», но с отметкой «В эталоны»
 * (?gold=1): текст, с которым товар сохранят, ляжет в эталоны, и Писатель с
 * Описателем будут подражать ему. Отметку можно снять в форме.
 *
 * С 24.12.2026 Описатель сам не пишет: новых текстов здесь не прибавится, а
 * прежние уже оплачены и ждут решения до 30 дней.
 */

const CARD = 'rounded-[20px] bg-background shadow-sm'
const texts = ref<BuyText[] | null>(null)
const busy = ref(new Set<string>())
const pending = computed(() => texts.value?.filter(t => t.status === 'new') ?? [])
const decided = computed(() => texts.value?.filter(t => t.status !== 'new').length ?? 0)
const when = (iso: string) => new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Almaty' }).format(new Date(iso))
const num = (v: number) => v.toLocaleString('ru-RU')
const errorText = (e: any) => e?.data?.message || e?.statusMessage || 'Не получилось'

async function load() {
  try {
    texts.value = (await adminFetch<{ texts: BuyText[] }>('/api/admin/buy-agent/texts')).texts
  }
  catch {
    // Тексты Описателя — дополнение к странице: не прочлись — блока просто нет
  }
}

async function skip(t: BuyText) {
  busy.value = new Set([...busy.value, t.offerId])
  try {
    await adminFetch('/api/admin/supplier-offers/status', { method: 'POST', body: { ids: [t.offerId], status: 'skipped' } })
    toast.success('Пост — в «Не брать»', { description: 'Вернуть можно на «Товарах поставщиков»' })
    await load()
  }
  catch (e) {
    toast.error('Не получилось', { description: errorText(e) })
  }
  finally {
    const next = new Set(busy.value)
    next.delete(t.offerId)
    busy.value = next
  }
}

onMounted(load)
</script>

<template>
  <section v-if="texts?.length" id="buy-texts" class="flex scroll-mt-4 flex-col gap-3" data-testid="buy-texts">
    <div class="flex flex-col gap-0.5 px-1">
      <h2 class="text-lg font-semibold">
        Тексты новинкам — от Описателя
      </h2>
      <p class="text-xs text-muted-foreground text-pretty">
        Эти тексты Описатель написал раньше, сам. Теперь он пишет только по вашей кнопке в форме товара. «Одобрить» откроет «На сайт» с этим текстом — цену и остаток ставите там, товар появится на сайте, когда сохраните. «В эталоны» — то же, и сохранённый текст станет эталоном: агенты будут писать как он.
      </p>
    </div>
    <p v-if="!pending.length" class="px-1 text-sm text-muted-foreground" data-testid="buy-texts-empty">
      Все тексты разобраны{{ decided ? ` — решено за 30 дней: ${num(decided)}` : '' }}.
    </p>
    <article v-for="t in pending" :key="`${t.offerId}:${t.item}`" class="flex gap-4 p-5" :class="CARD" data-testid="buy-text">
      <img v-if="t.photoUrl" :src="t.photoUrl" alt="" loading="lazy" class="size-20 shrink-0 rounded-xl bg-muted object-cover sm:size-24">
      <div class="flex min-w-0 flex-1 flex-col gap-1.5">
        <span class="break-words font-semibold" data-testid="buy-text-name">{{ t.name }}</span>
        <span class="text-xs text-muted-foreground" data-testid="buy-text-meta">
          <template v-if="t.volume != null && t.phrase">{{ num(t.volume) }} {{ plural(t.volume, 'поиск', 'поиска', 'поисков') }} в месяц по «{{ t.phrase }}» · </template>написан {{ when(t.writtenAt) }}
        </span>
        <p class="line-clamp-3 text-sm text-muted-foreground text-pretty" data-testid="buy-text-excerpt">
          {{ t.excerpt }}
        </p>
        <div class="mt-1 flex flex-wrap items-center gap-2">
          <Button size="sm" as-child>
            <NuxtLink :to="{ path: '/admin/products/new', query: { offer: t.offerId, item: t.item } }" data-testid="buy-text-approve">
              Одобрить — на сайт
            </NuxtLink>
          </Button>
          <Button size="sm" variant="outline" :disabled="busy.has(t.offerId)" data-testid="buy-text-skip" @click="skip(t)">
            Не брать
          </Button>
          <Button size="sm" variant="outline" as-child>
            <NuxtLink :to="{ path: '/admin/products/new', query: { offer: t.offerId, item: t.item, gold: 1 } }" title="Одобрить и положить в эталоны: откроется «На сайт», текст станет эталоном, когда сохраните товар" data-testid="buy-text-gold">
              <Star class="size-4 fill-amber-400 text-amber-500" />
              В эталоны
            </NuxtLink>
          </Button>
          <a :href="t.postUrl" target="_blank" rel="noopener" class="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            Пост <ExternalLink class="size-3" />
          </a>
        </div>
      </div>
    </article>
  </section>
</template>
