/*
 * Вещи мастерской «Студии баннеров» — рисунки из макета StudioThing.dc.html (Claude Design, 30.12.2026).
 * Каждая вещь отдельно: её двигают целиком, через transform.
 */
export interface StudioPath { d: string, fill: string, stroke?: string, width?: number, opacity?: number, transform?: string }
export interface StudioDrawing { w: number, h: number, paths: StudioPath[] }

export const STUDIO_ART = {
  arm: { w: 100, h: 20, paths: [
    { d: 'M0 0h100v20h-100z', fill: '#2F7FD0' },
  ] },
  ball: { w: 34, h: 32, paths: [
    { d: 'M9 5L17 1L26 4L32 12L31 22L24 30L13 31L4 25L1 15Z', fill: '#fff', stroke: '#C9D5E8', width: 1.8 },
    { d: 'M9 5L14 13L26 4 M14 13L10 22L1 15 M10 22L20 25L31 22 M20 25L24 30 M14 13L24 14L31 22', fill: 'none', stroke: '#D5DEEC', width: 1.8 },
  ] },
  basketBack: { w: 84, h: 92, paths: [
    { d: 'M4 86a38 6 0 1 0 76 0a38 6 0 1 0 -76 0z', fill: '#744A17', opacity: 0.1 },
    { d: 'M6 16H78L72 82A5 5 0 0 1 67 86H17A5 5 0 0 1 12 82Z', fill: '#E3C391' },
    { d: 'M6 16a36 7.5 0 1 0 72 0a36 7.5 0 1 0 -72 0z', fill: '#D3AC70' },
  ] },
  basketFront: { w: 84, h: 92, paths: [
    { d: 'M6 16Q42 31 78 16L72 82A5 5 0 0 1 67 86H17A5 5 0 0 1 12 82Z', fill: '#FCEBD0' },
    { d: 'M6 16Q42 31 78 16', fill: 'none', stroke: '#DDB079', width: 3.5 },
    { d: 'M9 45Q42 58 75 45 M11 66Q42 78 73 66', fill: 'none', stroke: '#DDB079', width: 2, opacity: 0.7 },
    { d: 'M24 25L28 84 M42 27V86 M60 25L56 84', fill: 'none', stroke: '#DDB079', width: 2, opacity: 0.45 },
  ] },
  board: { w: 248, h: 122, paths: [
    { d: 'M102 9L124 -7L146 9', fill: 'none', stroke: '#DDB079', width: 2.5 },
    { d: 'M120 -7a4 4 0 1 0 8 0a4 4 0 1 0 -8 0z', fill: '#C9D5E8' },
    { d: 'M10 8h228a10 10 0 0 1 10 10v94a10 10 0 0 1 -10 10h-228a10 10 0 0 1 -10 -10v-94a10 10 0 0 1 10 -10z', fill: '#FCEBD0', stroke: '#DDB079', width: 1.5 },
    { d: 'M14 17h220a5 5 0 0 1 5 5v86a5 5 0 0 1 -5 5h-220a5 5 0 0 1 -5 -5v-86a5 5 0 0 1 5 -5z', fill: '#F3D9B0' },
    { d: 'M50 40h.01M124 30h.01M198 48h.01M84 98h.01M164 102h.01M223 88h.01M22 82h.01', fill: 'none', stroke: '#DDB887', width: 4 },
  ] },
  brush: { w: 20, h: 104, paths: [
    { d: 'M10 0C4.5 8 .5 15 3.4 25H16.6C19.5 15 15.5 8 10 0Z', fill: '#F0407F' },
    { d: 'M7.5 9.5C5.8 13 5.6 16 6.2 19.5', fill: 'none', stroke: '#fff', width: 2.2, opacity: 0.6 },
    { d: 'M6 24h8a2.2 2.2 0 0 1 2.2 2.2v10.6a2.2 2.2 0 0 1 -2.2 2.2h-8a2.2 2.2 0 0 1 -2.2 -2.2v-10.6a2.2 2.2 0 0 1 2.2 -2.2z', fill: '#C9D5E8' },
    { d: 'M5 39H15L12.8 101A2.8 2.8 0 0 1 7.2 101Z', fill: '#FFC83D' },
  ] },
  easel: { w: 344, h: 392, paths: [
    { d: 'M22 384a150 8 0 1 0 300 0a150 8 0 1 0 -300 0z', fill: '#744A17', opacity: 0.07 },
    { d: 'M172 12V368', fill: 'none', stroke: '#E9CD9C', width: 9 },
    { d: 'M167 10L56 385', fill: 'none', stroke: '#DDB079', width: 13 },
    { d: 'M167 10L56 385', fill: 'none', stroke: '#FCEBD0', width: 10 },
    { d: 'M177 10L288 385', fill: 'none', stroke: '#DDB079', width: 13 },
    { d: 'M177 10L288 385', fill: 'none', stroke: '#FCEBD0', width: 10 },
    { d: 'M161 3h22a5 5 0 0 1 5 5v2a5 5 0 0 1 -5 5h-22a5 5 0 0 1 -5 -5v-2a5 5 0 0 1 5 -5z', fill: '#FCEBD0', stroke: '#DDB079', width: 1.5 },
    { d: 'M152 23h40a5 5 0 0 1 5 5v6a5 5 0 0 1 -5 5h-40a5 5 0 0 1 -5 -5v-6a5 5 0 0 1 5 -5z', fill: '#FCEBD0', stroke: '#DDB079', width: 1.5 },
    { d: 'M155 30.5a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z', fill: '#DDB079' },
    { d: 'M185 30.5a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z', fill: '#DDB079' },
  ] },
  easelWide: { w: 700, h: 520, paths: [
    { d: 'M350 12V500', fill: 'none', stroke: '#E9CD9C', width: 11 },
    { d: 'M343 10L176 512', fill: 'none', stroke: '#DDB079', width: 16 },
    { d: 'M343 10L176 512', fill: 'none', stroke: '#FCEBD0', width: 13 },
    { d: 'M357 10L524 512', fill: 'none', stroke: '#DDB079', width: 16 },
    { d: 'M357 10L524 512', fill: 'none', stroke: '#FCEBD0', width: 13 },
    { d: 'M336 3h28a6 6 0 0 1 6 6v2a6 6 0 0 1 -6 6h-28a6 6 0 0 1 -6 -6v-2a6 6 0 0 1 6 -6z', fill: '#FCEBD0', stroke: '#DDB079', width: 1.5 },
  ] },
  joint: { w: 20, h: 20, paths: [
    { d: 'M0 10a10 10 0 1 0 20 0a10 10 0 1 0 -20 0z', fill: '#2F7FD0' },
  ] },
  leaf: { w: 120, h: 92, paths: [
    { d: 'M8 3H112A5 5 0 0 1 117 8L119 84A5 5 0 0 1 114 89H6A5 5 0 0 1 1 84L3 8A5 5 0 0 1 8 3Z', fill: '#fff', stroke: '#D9E1ED', width: 1.5 },
  ] },
  ledge: { w: 336, h: 15, paths: [
    { d: 'M6 1h324a5 5 0 0 1 5 5v3a5 5 0 0 1 -5 5h-324a5 5 0 0 1 -5 -5v-3a5 5 0 0 1 5 -5z', fill: '#FCEBD0', stroke: '#DDB079', width: 1.5 },
    { d: 'M6 10.5H330', fill: 'none', stroke: '#DDB079', width: 2.5, opacity: 0.6 },
  ] },
  ledgeWide: { w: 700, h: 18, paths: [
    { d: 'M7 1h686a6 6 0 0 1 6 6v3a6 6 0 0 1 -6 6h-686a6 6 0 0 1 -6 -6v-3a6 6 0 0 1 6 -6z', fill: '#FCEBD0', stroke: '#DDB079', width: 1.5 },
    { d: 'M8 12.5H692', fill: 'none', stroke: '#DDB079', width: 2.8, opacity: 0.6 },
  ] },
  line1: { w: 92, h: 16, paths: [
    { d: 'M4 9q4 -7 8 0t8 0q4 -7 8 0t8 0q4 -7 8 0t8 0q4 -7 8 0t8 0q4 -7 8 0t8 0', fill: 'none', stroke: '#7F93B5', width: 3.4 },
  ] },
  line2: { w: 92, h: 16, paths: [
    { d: 'M4 9q4 -7 8 0t8 0q4 -7 8 0t8 0q4 -7 8 0t8 0q4 -7 8 0t8 0', fill: 'none', stroke: '#7F93B5', width: 3.4 },
  ] },
  line3: { w: 92, h: 16, paths: [
    { d: 'M4 9q4 -7 8 0t8 0q4 -7 8 0t8 0q4 -7 8 0t8 0', fill: 'none', stroke: '#7F93B5', width: 3.4 },
  ] },
  loupe: { w: 100, h: 128, paths: [
    { d: 'M50 96V120', fill: 'none', stroke: '#DB4680', width: 15 },
    { d: 'M50 96V120', fill: 'none', stroke: '#F0407F', width: 11 },
    { d: 'M6 50a44 44 0 1 0 88 0a44 44 0 1 0 -88 0z', fill: 'none', stroke: '#E0920A', width: 9 },
    { d: 'M6 50a44 44 0 1 0 88 0a44 44 0 1 0 -88 0z', fill: 'none', stroke: '#FFC83D', width: 7 },
    { d: 'M20 44C22 32 31 23 43 20.5', fill: 'none', stroke: '#fff', width: 5, opacity: 0.85 },
  ] },
  mug: { w: 78, h: 104, paths: [
    { d: 'M4 100a36 6 0 1 0 72 0a36 6 0 1 0 -72 0z', fill: '#744A17', opacity: 0.12 },
    { d: 'M25.2 64V22H30.8V64Z', fill: '#FFC83D', transform: 'rotate(-15 28 60)' },
    { d: 'M25.8 13h4.4a1.8 1.8 0 0 1 1.8 1.8v6.4a1.8 1.8 0 0 1 -1.8 1.8h-4.4a1.8 1.8 0 0 1 -1.8 -1.8v-6.4a1.8 1.8 0 0 1 1.8 -1.8z', fill: '#C9D5E8', transform: 'rotate(-15 28 60)' },
    { d: 'M23.5 14C21.5 6 26 2 28.5 -5C31 2 34.5 6 32.5 14Z', fill: '#F0407F', transform: 'rotate(-15 28 60)' },
    { d: 'M35.2 64V18H40.8V64Z', fill: '#8FE3CB', transform: 'rotate(3 38 60)' },
    { d: 'M35.8 9h4.4a1.8 1.8 0 0 1 1.8 1.8v6.4a1.8 1.8 0 0 1 -1.8 1.8h-4.4a1.8 1.8 0 0 1 -1.8 -1.8v-6.4a1.8 1.8 0 0 1 1.8 -1.8z', fill: '#C9D5E8', transform: 'rotate(3 38 60)' },
    { d: 'M32.5 10V-3Q38 -8 43.5 -3V10Z', fill: '#6B4EFF', transform: 'rotate(3 38 60)' },
    { d: 'M43.6 64V24H52.4V64Z', fill: '#FF8570', transform: 'rotate(20 48 60)' },
    { d: 'M43.6 24L48 11L52.4 24Z', fill: '#FFE7C7', transform: 'rotate(20 48 60)' },
    { d: 'M46.4 15.7L48 11L49.6 15.7Z', fill: '#27345A', transform: 'rotate(20 48 60)' },
    { d: 'M59 62h5a8 8 0 0 1 8 8v7a8 8 0 0 1-8 8h-5', fill: 'none', stroke: '#1F66C7', width: 6 },
    { d: 'M12 52H62V90A11 11 0 0 1 51 101H23A11 11 0 0 1 12 90Z', fill: '#2F80ED' },
    { d: 'M12 52a25 5.5 0 1 0 50 0a25 5.5 0 1 0 -50 0z', fill: '#1F66C7' },
    { d: 'M80.3 13.8C77.9 11.2 75.9 10 74 10C70.5 10 68.6 15.5 67.1 20.2C63.8 29.7 62.2 39.6 56.1 48C52.6 53 49.6 55 46.3 55.1C42.6 55.2 41.2 52.4 41.2 48.3C41.2 41.5 44.8 33 46.4 25.3C48.2 16 43.6 9.9 36.3 9.9C26.8 9.9 19.2 18.6 19.2 26.3C19.2 31.6 22.4 34.3 28.1 33.7C27.3 32 27 30.2 27 28C27 21.4 30 14.9 34.9 14.9C37.7 14.9 38.7 17.4 38.7 20.4C38.7 27.5 33 39.2 33 49C33 57 36.4 61.3 43.6 61.3C49.5 61.3 54.6 58.6 58.7 53.4C58 61.8 54.8 74.1 49.7 80.4C47 83.7 43.9 85.3 40.7 85.3C36.6 85.3 34.4 82.9 34.4 79C34.4 76.5 35.1 74.3 35.8 72.7C31.2 73 27.3 76.2 27.3 81C27.3 87 32.6 90.3 39.6 90.3C46.5 90.3 51.6 87.3 54.9 84C64.6 74.2 68 49.2 71.9 35.2C73.1 31 74.4 26.7 76.1 22.7C77.4 19.8 78.8 16.6 80.3 13.8Z', fill: '#fff', transform: 'translate(23.5 61) scale(.32)' },
  ] },
  note1: { w: 72, h: 64, paths: [
    { d: 'M5 9H67A3 3 0 0 1 70 12V58A3 3 0 0 1 67 61H5A3 3 0 0 1 2 58V12A3 3 0 0 1 5 9Z', fill: '#fff', stroke: '#D9E1ED', width: 1.5 },
    { d: 'M0 0q4 -7 8 0t8 0q4 -7 8 0t8 0q4 -7 8 0t8 0q4 -7 8 0t8 0q4 -7 8 0t8 0', fill: 'none', stroke: '#7F93B5', width: 3.4, transform: 'translate(12 28) scale(.62)' },
    { d: 'M0 18q4 -7 8 0t8 0q4 -7 8 0t8 0q4 -7 8 0t8 0q4 -7 8 0t8 0', fill: 'none', stroke: '#7F93B5', width: 3.4, transform: 'translate(12 28) scale(.62)' },
    { d: 'M0 36q4 -7 8 0t8 0q4 -7 8 0t8 0q4 -7 8 0t8 0', fill: 'none', stroke: '#7F93B5', width: 3.4, transform: 'translate(12 28) scale(.62)' },
    { d: 'M30 10a6 6 0 1 0 12 0a6 6 0 1 0 -12 0z', fill: '#F0407F' },
    { d: 'M32 8a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z', fill: '#fff', opacity: 0.7 },
  ] },
  note2: { w: 72, h: 64, paths: [
    { d: 'M5 9H67A3 3 0 0 1 70 12V58A3 3 0 0 1 67 61H5A3 3 0 0 1 2 58V12A3 3 0 0 1 5 9Z', fill: '#fff', stroke: '#D9E1ED', width: 1.5 },
    { d: 'M0 0q4 -7 8 0t8 0q4 -7 8 0t8 0q4 -7 8 0t8 0q4 -7 8 0t8 0q4 -7 8 0t8 0', fill: 'none', stroke: '#7F93B5', width: 3.4, transform: 'translate(12 28) scale(.62)' },
    { d: 'M0 18q4 -7 8 0t8 0q4 -7 8 0t8 0q4 -7 8 0t8 0', fill: 'none', stroke: '#7F93B5', width: 3.4, transform: 'translate(12 28) scale(.62)' },
    { d: 'M0 36q4 -7 8 0t8 0q4 -7 8 0t8 0', fill: 'none', stroke: '#7F93B5', width: 3.4, transform: 'translate(12 28) scale(.62)' },
    { d: 'M30 10a6 6 0 1 0 12 0a6 6 0 1 0 -12 0z', fill: '#FFC83D' },
    { d: 'M32 8a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z', fill: '#fff', opacity: 0.7 },
  ] },
  note3: { w: 72, h: 64, paths: [
    { d: 'M5 9H67A3 3 0 0 1 70 12V58A3 3 0 0 1 67 61H5A3 3 0 0 1 2 58V12A3 3 0 0 1 5 9Z', fill: '#fff', stroke: '#D9E1ED', width: 1.5 },
    { d: 'M0 0q4 -7 8 0t8 0q4 -7 8 0t8 0q4 -7 8 0t8 0q4 -7 8 0t8 0q4 -7 8 0t8 0', fill: 'none', stroke: '#7F93B5', width: 3.4, transform: 'translate(12 28) scale(.62)' },
    { d: 'M0 18q4 -7 8 0t8 0q4 -7 8 0t8 0q4 -7 8 0t8 0q4 -7 8 0t8 0', fill: 'none', stroke: '#7F93B5', width: 3.4, transform: 'translate(12 28) scale(.62)' },
    { d: 'M0 36q4 -7 8 0t8 0q4 -7 8 0t8 0q4 -7 8 0t8 0', fill: 'none', stroke: '#7F93B5', width: 3.4, transform: 'translate(12 28) scale(.62)' },
    { d: 'M30 10a6 6 0 1 0 12 0a6 6 0 1 0 -12 0z', fill: '#2F80ED' },
    { d: 'M32 8a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z', fill: '#fff', opacity: 0.7 },
  ] },
  palm: { w: 24, h: 24, paths: [
    { d: 'M0.5 12a11.5 11.5 0 1 0 23 0a11.5 11.5 0 1 0 -23 0z', fill: '#C6E2FB' },
  ] },
  peg: { w: 16, h: 34, paths: [
    { d: 'M5.5 1h5a4 4 0 0 1 4 4v24a4 4 0 0 1 -4 4h-5a4 4 0 0 1 -4 -4v-24a4 4 0 0 1 4 -4z', fill: '#FCEBD0', stroke: '#DDB079', width: 1.5 },
    { d: 'M8 3V31', fill: 'none', stroke: '#DDB079', width: 1.5 },
    { d: 'M1.5 14H14.5', fill: 'none', stroke: '#B8C4D6', width: 3 },
  ] },
  pencil: { w: 16, h: 84, paths: [
    { d: 'M8 0L1 18H15Z', fill: '#FFE7C7' },
    { d: 'M8 0L5.2 7.2H10.8Z', fill: '#27345A' },
    { d: 'M1 18h14v50h-14z', fill: '#FFC83D' },
    { d: 'M5.7 18h4.6v50h-4.6z', fill: '#FFE08A' },
    { d: 'M1 68h14v6h-14z', fill: '#C9D5E8' },
    { d: 'M1 74H15V77A7 6 0 0 1 1 77Z', fill: '#FF7BA5' },
  ] },
  scissors: { w: 56, h: 92, paths: [
    { d: 'M-4.5 3L-1.5 -43Q4.6 -39 5 -28L4.4 3Z', fill: '#C9D5E8', transform: 'rotate(9 28 44) translate(28 44)' },
    { d: 'M0 0L-9 15', fill: 'none', stroke: '#F0407F', width: 7.5, transform: 'rotate(9 28 44) translate(28 44)' },
    { d: 'M-22 27a9 13 0 1 0 18 0a9 13 0 1 0 -18 0z', fill: 'none', stroke: '#F0407F', width: 6.5, transform: 'rotate(9 28 44) translate(28 44) rotate(12 -13 27)' },
    { d: 'M4.5 3L1.5 -43Q-4.6 -39 -5 -28L-4.4 3Z', fill: '#DDE6F2', transform: 'rotate(-9 28 44) translate(28 44)' },
    { d: 'M0 0L9 15', fill: 'none', stroke: '#F0407F', width: 7.5, transform: 'rotate(-9 28 44) translate(28 44)' },
    { d: 'M4 27a9 13 0 1 0 18 0a9 13 0 1 0 -18 0z', fill: 'none', stroke: '#F0407F', width: 6.5, transform: 'rotate(-9 28 44) translate(28 44) rotate(-12 13 27)' },
    { d: 'M24.6 44a3.4 3.4 0 1 0 6.8 0a3.4 3.4 0 1 0 -6.8 0z', fill: '#8C9BB5' },
  ] },
  scissorsA: { w: 56, h: 92, paths: [
    { d: 'M-4.5 3L-1.5 -43Q4.6 -39 5 -28L4.4 3Z', fill: '#C9D5E8', transform: 'translate(28 44)' },
    { d: 'M0 0L-9 15', fill: 'none', stroke: '#F0407F', width: 7.5, transform: 'translate(28 44)' },
    { d: 'M-22 27a9 13 0 1 0 18 0a9 13 0 1 0 -18 0z', fill: 'none', stroke: '#F0407F', width: 6.5, transform: 'translate(28 44) rotate(12 -13 27)' },
  ] },
  scissorsB: { w: 56, h: 92, paths: [
    { d: 'M4.5 3L1.5 -43Q-4.6 -39 -5 -28L-4.4 3Z', fill: '#DDE6F2', transform: 'translate(28 44)' },
    { d: 'M0 0L9 15', fill: 'none', stroke: '#F0407F', width: 7.5, transform: 'translate(28 44)' },
    { d: 'M4 27a9 13 0 1 0 18 0a9 13 0 1 0 -18 0z', fill: 'none', stroke: '#F0407F', width: 6.5, transform: 'translate(28 44) rotate(-12 13 27)' },
    { d: 'M24.6 44a3.4 3.4 0 1 0 6.8 0a3.4 3.4 0 1 0 -6.8 0z', fill: '#8C9BB5' },
  ] },
  table: { w: 840, h: 172, paths: [
    { d: 'M-8 162a428 16 0 1 0 856 0a428 16 0 1 0 -856 0z', fill: '#744A17', opacity: 0.08 },
    { d: 'M46 0H794Q819 0 822 20L838 125Q841 153 814 153H26Q-1 153 2 125L18 20Q21 0 46 0Z', fill: '#DDB079', transform: 'translate(0 13)' },
    { d: 'M46 0H794Q819 0 822 20L838 125Q841 153 814 153H26Q-1 153 2 125L18 20Q21 0 46 0Z', fill: '#FCEBD0' },
    { d: 'M20 20Q23 1.5 46 1.5H794Q817 1.5 820 20', fill: 'none', stroke: '#fff', width: 2, opacity: 0.85 },
  ] },
  tableSmall: { w: 342, h: 122, paths: [
    { d: 'M-8 112a179 12.2 0 1 0 358 0a179 12.2 0 1 0 -358 0z', fill: '#744A17', opacity: 0.08 },
    { d: 'M46 0H296Q321 0 324 20L340 75Q343 103 316 103H26Q-1 103 2 75L18 20Q21 0 46 0Z', fill: '#DDB079', transform: 'translate(0 13)' },
    { d: 'M46 0H296Q321 0 324 20L340 75Q343 103 316 103H26Q-1 103 2 75L18 20Q21 0 46 0Z', fill: '#FCEBD0' },
    { d: 'M20 20Q23 1.5 46 1.5H296Q319 1.5 322 20', fill: 'none', stroke: '#fff', width: 2, opacity: 0.85 },
  ] },
} satisfies Record<string, StudioDrawing>

export type StudioThingName = keyof typeof STUDIO_ART
