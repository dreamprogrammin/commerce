import type { Trick } from './kit'
import { chalk } from './chalk'
import { cake, claw, growing, photos, podium, stickers, tiles, tower } from './crowd'
import { city, shadow, torn } from './paper'
import { blueprint, lens, postage, sound } from './print'
import { balloons, parcel } from './props'
import { closeup, dream, globe, marquee, peek, pixels, seesaw, theatre, torch } from './show'

/** Приёмы по имени сцены (`sets.ts`). */
export const TRICKS: Record<string, Trick> = {
  shadow,
  city,
  torn,
  parcel,
  balloons,
  chalk,
  sound,
  postage,
  lens,
  blueprint,
  stickers,
  tiles,
  growing,
  claw,
  tower,
  photos,
  cake,
  podium,
  closeup,
  torch,
  pixels,
  theatre,
  marquee,
  globe,
  dream,
  seesaw,
  peek,
}
export const trickOf = (id: string): Trick | null => TRICKS[id] ?? null
