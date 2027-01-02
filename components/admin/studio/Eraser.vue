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
const size = ref(40)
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
    ? { tool: 'brush', size: size.value * props.canvas.width / 500, points: [point, point] }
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
    <DialogContent class="sb sb-window">
      <DialogTitle>Подчистить вырезку</DialogTitle>
      <DialogDescription>
        {{ tool === 'brush' ? 'Проведите по лишнему — оно сотрётся.' : 'Обведите игрушку рамкой — всё снаружи исчезнет.' }}
      </DialogDescription>

      <div class="sb-wipe" :style="{ background: bg }">
        <canvas
          ref="sheet"
          :width="canvas.width"
          :height="canvas.height"
          data-testid="studio-eraser"
          @pointerdown="onDown"
          @pointermove="onMove"
          @pointerup="onUp"
          @pointercancel="onUp"
        />
      </div>

      <div class="sb-tools">
        <button type="button" class="sb-pick" :aria-pressed="tool === 'brush'" @click="tool = 'brush'">
          Ластик
        </button>
        <button type="button" class="sb-pick" :aria-pressed="tool === 'frame'" @click="tool = 'frame'">
          Рамка
        </button>
        <label class="sb-slider" :class="{ 'sb-idle': tool !== 'brush' }">Толщина<input v-model.number="size" type="range" min="8" max="120" step="4" aria-label="Толщина ластика"></label>
        <button type="button" class="sb-btn" :disabled="!strokes.length" @click="undo">
          <Icon name="lucide:undo-2" class="size-4" />
          Отменить
        </button>
      </div>

      <div class="sb-finish">
        <button type="button" class="sb-btn" @click="emit('close')">
          Закрыть
        </button>
        <button type="button" class="sb-btn sb-main" :disabled="!strokes.length" @click="emit('done', sheet!)">
          Готово
        </button>
      </div>
    </DialogContent>
  </Dialog>
</template>
