<script setup lang="ts">
/**
 * Подчистить вырезку руками: ластик стирает лишнее, рамка оставляет только то,
 * что внутри. Мазки помним по порядку — «Отменить» рисует всё заново без
 * последнего.
 */
const props = defineProps<{ canvas: HTMLCanvasElement, bg: string }>()
const emit = defineEmits<{ done: [canvas: HTMLCanvasElement], close: [] }>()

type Point = [x: number, y: number]
type Stroke = { tool: 'brush', size: number, points: Point[] } | { tool: 'frame', from: Point, to: Point }

const tool = ref<Stroke['tool']>('brush')
const size = ref([40])
const strokes = ref<Stroke[]>([])
const sheet = useTemplateRef<HTMLCanvasElement>('sheet')

function draw(framing: boolean) {
  const pen = sheet.value?.getContext('2d')
  if (!pen)
    return
  const { width, height } = props.canvas
  pen.clearRect(0, 0, width, height)
  pen.drawImage(props.canvas, 0, 0)
  strokes.value.forEach((stroke, i) => {
    pen.save()
    if (stroke.tool === 'brush') {
      pen.globalCompositeOperation = 'destination-out'
      pen.lineWidth = stroke.size
      pen.lineCap = pen.lineJoin = 'round'
      pen.beginPath()
      stroke.points.forEach(([x, y]) => pen.lineTo(x, y))
      pen.stroke()
    }
    else {
      const [x, y] = stroke.from
      const [w, h] = [stroke.to[0] - x, stroke.to[1] - y]
      // Рамку ещё тянут — только показываем её
      if (framing && i === strokes.value.length - 1) {
        pen.lineWidth = width / 200
        pen.strokeStyle = '#fff'
        pen.setLineDash([width / 60, width / 90])
        pen.strokeRect(x, y, w, h)
      }
      else {
        pen.globalCompositeOperation = 'destination-in'
        pen.fillRect(x, y, w, h)
      }
    }
    pen.restore()
  })
}
onMounted(() => draw(false))
watch(sheet, () => draw(false))

function at(event: PointerEvent): Point {
  const box = sheet.value!.getBoundingClientRect()
  const k = props.canvas.width / box.width
  return [(event.clientX - box.left) * k, (event.clientY - box.top) * k]
}

let drawing = false
function onDown(event: PointerEvent) {
  drawing = true
  sheet.value!.setPointerCapture(event.pointerId)
  const point = at(event)
  // Точка дважды: иначе одно касание ничего не сотрёт
  strokes.value.push(tool.value === 'brush'
    ? { tool: 'brush', size: size.value[0]! * props.canvas.width / 500, points: [point, point] }
    : { tool: 'frame', from: point, to: point })
  draw(true)
}
function onMove(event: PointerEvent) {
  const last = strokes.value.at(-1)
  if (!drawing || !last)
    return
  if (last.tool === 'brush')
    last.points.push(at(event))
  else
    last.to = at(event)
  draw(true)
}
function onUp() {
  if (!drawing)
    return
  drawing = false
  const last = strokes.value.at(-1)!
  // Ткнули, а не потянули: рамка нулевого размера стёрла бы всё
  if (last.tool === 'frame' && Math.min(Math.abs(last.to[0] - last.from[0]), Math.abs(last.to[1] - last.from[1])) < 20)
    strokes.value.pop()
  draw(false)
}
function undo() {
  strokes.value.pop()
  draw(false)
}
</script>

<template>
  <Dialog :open="true" @update:open="(open) => { if (!open) emit('close') }">
    <DialogContent class="max-h-[94vh] overflow-y-auto sm:max-w-3xl">
      <DialogHeader>
        <DialogTitle>Подчистить вырезку</DialogTitle>
        <DialogDescription>
          {{ tool === 'brush' ? 'Проведите по лишнему — оно сотрётся.' : 'Обведите игрушку рамкой — всё снаружи исчезнет.' }}
        </DialogDescription>
      </DialogHeader>

      <div class="flex justify-center rounded-lg p-3" :style="{ background: bg }">
        <canvas
          ref="sheet"
          :width="canvas.width"
          :height="canvas.height"
          class="max-h-[56vh] max-w-full cursor-crosshair touch-none"
          data-testid="studio-eraser"
          @pointerdown="onDown"
          @pointermove="onMove"
          @pointerup="onUp"
          @pointercancel="onUp"
        />
      </div>

      <div class="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div class="flex gap-2">
          <Button size="sm" :variant="tool === 'brush' ? 'default' : 'outline'" :aria-pressed="tool === 'brush'" @click="tool = 'brush'">
            <Icon name="lucide:eraser" class="size-4" />
            Ластик
          </Button>
          <Button size="sm" :variant="tool === 'frame' ? 'default' : 'outline'" :aria-pressed="tool === 'frame'" @click="tool = 'frame'">
            <Icon name="lucide:crop" class="size-4" />
            Рамка
          </Button>
        </div>
        <div v-if="tool === 'brush'" class="flex min-w-44 flex-1 items-center gap-3 text-sm">
          Толщина
          <Slider v-model="size" :min="8" :max="120" :step="4" aria-label="Толщина ластика" />
        </div>
        <Button variant="outline" size="sm" :disabled="!strokes.length" @click="undo">
          <Icon name="lucide:undo-2" class="size-4" />
          Отменить
        </Button>
      </div>

      <DialogFooter>
        <Button variant="outline" @click="emit('close')">
          Закрыть
        </Button>
        <Button :disabled="!strokes.length" @click="emit('done', sheet!)">
          Готово
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
