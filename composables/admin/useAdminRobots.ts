import { useLocalStorage, usePreferredReducedMotion } from '@vueuse/core'

/**
 * Роботы по всей админке (8.12.2026): видны ли они сейчас.
 *
 * - hidden — кнопка «Спрятать роботов» в шапке; запоминается в браузере.
 *   Работа агентов при этом идёт как шла — прячется только картинка;
 * - still — в системе включено «Уменьшить движение»: по админке роботы не
 *   ходят, стоят на своих местах в «Команде агентов» на «Прокачать ИИ».
 *
 * Один ключ localStorage на всех: шапка, слой с роботами и «Команда агентов»
 * видят одно и то же (useLocalStorage синхронизирует экземпляры в документе).
 */
export function useAdminRobots() {
  const hidden = useLocalStorage('admin-robots-hidden', false)
  const motion = usePreferredReducedMotion()
  const still = computed(() => motion.value === 'reduce')
  const active = computed(() => !hidden.value && !still.value)
  return { hidden, still, active }
}
