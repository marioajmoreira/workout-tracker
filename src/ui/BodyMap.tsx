import type { ReactNode } from 'react'
import type { Muscle } from '../domain/types'
import { MUSCLE_LABELS } from '../domain/muscles'

// Original, hand-drawn front/back body map. Each region carries data-muscle=<id>.
// Coordinates are for one 150x300 figure; the back figure is offset by 160px.

type Shape =
  | { k: 'ell'; m: Muscle; cx: number; cy: number; rx: number; ry: number }
  | { k: 'rect'; m: Muscle; x: number; y: number; w: number; h: number }
  | { k: 'path'; m: Muscle; d: string }

const mirrorEll = (m: Muscle, cx: number, cy: number, rx: number, ry: number): Shape[] => [
  { k: 'ell', m, cx, cy, rx, ry },
  { k: 'ell', m, cx: 150 - cx, cy, rx, ry },
]

const FRONT: Shape[] = [
  { k: 'path', m: 'traps', d: 'M56 50 L69 43 L69 52 Z' },
  { k: 'path', m: 'traps', d: 'M94 50 L81 43 L81 52 Z' },
  ...mirrorEll('side_delts', 36, 62, 7, 10),
  ...mirrorEll('front_delts', 47, 60, 9, 10),
  { k: 'rect', m: 'chest', x: 56, y: 54, w: 18, h: 24 },
  { k: 'rect', m: 'chest', x: 76, y: 54, w: 18, h: 24 },
  ...mirrorEll('biceps', 36, 90, 7, 15),
  ...mirrorEll('forearms', 30, 128, 6, 18),
  { k: 'rect', m: 'abs', x: 64, y: 82, w: 22, h: 44 },
  { k: 'rect', m: 'obliques', x: 54, y: 84, w: 8, h: 38 },
  { k: 'rect', m: 'obliques', x: 88, y: 84, w: 8, h: 38 },
  ...mirrorEll('adductors', 69, 160, 5, 18),
  ...mirrorEll('quads', 58, 172, 11, 32),
  ...mirrorEll('calves', 59, 250, 8, 26),
]

const BACK: Shape[] = [
  { k: 'path', m: 'traps', d: 'M60 48 L75 40 L90 48 L75 72 Z' },
  ...mirrorEll('side_delts', 36, 62, 7, 10),
  ...mirrorEll('rear_delts', 47, 60, 9, 10),
  ...mirrorEll('triceps', 36, 92, 7, 15),
  ...mirrorEll('forearms', 30, 128, 6, 18),
  { k: 'rect', m: 'upper_back', x: 62, y: 72, w: 26, h: 18 },
  { k: 'path', m: 'lats', d: 'M55 70 L61 72 L66 112 L56 104 Z' },
  { k: 'path', m: 'lats', d: 'M95 70 L89 72 L84 112 L94 104 Z' },
  { k: 'rect', m: 'lower_back', x: 66, y: 104, w: 18, h: 22 },
  ...mirrorEll('glutes', 65, 140, 11, 13),
  ...mirrorEll('hamstrings', 60, 186, 10, 28),
  ...mirrorEll('calves', 59, 250, 9, 24),
]

export const NEUTRAL = '#e7e5e4'

function draw(shapes: Shape[], dx: number, fill: (m: Muscle) => string, prefix: string, onPick?: (m: Muscle) => void) {
  return shapes.map((s, i) => {
    const common = {
      key: `${prefix}${i}`,
      fill: fill(s.m),
      stroke: '#ffffff',
      strokeWidth: 1.5,
      'data-muscle': s.m,
      ...(onPick ? { onClick: () => onPick(s.m), style: { cursor: 'pointer' } } : {}),
      children: <title>{MUSCLE_LABELS[s.m]}</title>,
    }
    if (s.k === 'ell') return <ellipse {...common} cx={s.cx + dx} cy={s.cy} rx={s.rx} ry={s.ry} />
    if (s.k === 'rect') return <rect {...common} x={s.x + dx} y={s.y} width={s.w} height={s.h} rx={5} />
    return <path {...common} transform={`translate(${dx} 0)`} d={s.d} />
  })
}

export function BodyMap({ fill, label, onPick, overlay, frontOnly }: { fill: (m: Muscle) => string; label: string; onPick?: (m: Muscle) => void; overlay?: ReactNode; frontOnly?: boolean }) {
  return (
    <svg viewBox={frontOnly ? '0 0 150 300' : '0 0 310 300'} className={`block w-full mx-auto ${frontOnly ? 'max-w-[10rem]' : 'max-w-sm'}`} role="img" aria-label={label}>
      <circle cx={75} cy={24} r={14} fill="#d6d3d1" />
      {!frontOnly && <circle cx={235} cy={24} r={14} fill="#d6d3d1" />}
      {draw(FRONT, 0, fill, 'f', onPick)}
      {!frontOnly && draw(BACK, 160, fill, 'b', onPick)}
      {overlay}
      <text x={75} y={296} textAnchor="middle" fill="#57534e" fontSize={12}>Front</text>
      {!frontOnly && <text x={235} y={296} textAnchor="middle" fill="#57534e" fontSize={12}>Back</text>}
    </svg>
  )
}

export const PRIMARY = '#ff5a36'
export const SECONDARY = '#fdb8a3'

export function exerciseFill(primary: Muscle[], secondary: Muscle[]) {
  return (m: Muscle) => (primary.includes(m) ? PRIMARY : secondary.includes(m) ? SECONDARY : NEUTRAL)
}
