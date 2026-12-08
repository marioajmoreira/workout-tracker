import { BODY_SITES, MUSCLES, type Muscle, type TableName } from '../domain/types'

/** A cell as the Sheets API returns it with valueRenderOption=UNFORMATTED_VALUE. */
export type Cell = string | number | boolean | null | undefined
export type Row = Cell[]

type Kind = 'text' | 'num' | 'num?' | 'int' | 'bool' | 'list' | 'muscles' | 'json' | 'date' | 'date?' | 'iso'

interface Column {
  name: string // Sheet header (also the record field, unless `field` is set)
  kind: Kind
  field?: string
}

export interface TableSpec {
  table: TableName
  tab: string
  key: string // 'id' or 'key' for settings
  columns: Column[]
}

const c = (name: string, kind: Kind, field?: string): Column => ({ name, kind, field })
const SYNC = [c('updated_at', 'iso'), c('deleted', 'bool')]

export const SPECS: TableSpec[] = [
  {
    table: 'equipment',
    tab: 'Equipment',
    key: 'id',
    columns: [c('id', 'text'), c('profile', 'text'), c('type', 'text'), c('name', 'text'), c('weight_kg', 'num'), c('quantity', 'int'), ...SYNC],
  },
  {
    table: 'exercises',
    tab: 'Exercises',
    key: 'id',
    columns: [
      c('id', 'text'), c('name', 'text'), c('equipment_type', 'text'), c('primary_muscles', 'muscles'), c('secondary_muscles', 'muscles'),
      c('default_mode', 'text'), c('implements', 'int'), c('track_1rm', 'bool'), c('form_cues', 'text'), c('substitutes', 'list'), c('components', 'list'), ...SYNC,
    ],
  },
  {
    table: 'routines',
    tab: 'Routines',
    key: 'id',
    columns: [c('id', 'text'), c('name', 'text'), c('definition_json', 'json', 'definition'), ...SYNC],
  },
  {
    table: 'sessions',
    tab: 'Sessions',
    key: 'id',
    columns: [
      c('id', 'text'), c('routine_id', 'text'), c('routine_name', 'text'), c('profile', 'text'), c('started_at', 'date'), c('ended_at', 'date?'),
      c('timer_methods_used', 'list'), c('device', 'text'), c('notes', 'text'), ...SYNC,
    ],
  },
  {
    table: 'sets',
    tab: 'Sets',
    key: 'id',
    columns: [
      c('id', 'text'), c('session_id', 'text'), c('date', 'date'), c('exercise_id', 'text'), c('exercise_name', 'text'), c('block_index', 'int'),
      c('method', 'text'), c('round', 'int'), c('set_number', 'int'), c('mode', 'text'), c('planned_reps_min', 'num?'), c('planned_reps', 'num?'),
      c('actual_reps', 'num?'), c('weight_kg', 'num?'), c('duration_s', 'num?'), c('rpe', 'num?'), c('feel', 'text'), c('notes', 'text'),
      c('device', 'text'), ...SYNC,
    ],
  },
  {
    table: 'health',
    tab: 'Health',
    key: 'id',
    columns: [
      c('id', 'text'), c('type', 'text'), c('started_at', 'date'), c('ended_at', 'date?'), c('duration_s', 'int'), c('target_s', 'num?'),
      c('temperature_c', 'num?'), c('breathing_pattern', 'text'), c('feel', 'text'), c('notes', 'text'), c('device', 'text'), ...SYNC,
    ],
  },
  {
    table: 'body',
    tab: 'Body',
    key: 'id',
    columns: [c('id', 'text'), c('date', 'date'), c('weight_kg', 'num?'), c('height_cm', 'num?'), c('bmi', 'num?'), ...BODY_SITES.map((s) => c(s, 'num?')), c('notes', 'text'), c('device', 'text'), ...SYNC],
  },
  {
    table: 'settings',
    tab: 'Settings',
    key: 'key',
    columns: [c('key', 'text'), c('value', 'text'), c('updated_at', 'iso')],
  },
]

export const specFor = (t: TableName) => SPECS.find((s) => s.table === t)!

/** Column letter for a 1-based index (1 -> A, 27 -> AA). */
export function colLetter(n: number): string {
  let s = ''
  while (n > 0) {
    const r = (n - 1) % 26
    s = String.fromCharCode(65 + r) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}

// ---------- Dates: ISO in the app <-> real Sheet dates (serial numbers, shown as dd/mm/yyyy hh:mm) ----------
const EPOCH = Date.UTC(1899, 11, 30)

/** ISO -> Sheets serial, using the device's local wall-clock time (the Sheet is set to Europe/London). */
export function isoToSerial(iso: string): number {
  const d = new Date(iso)
  const local = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds())
  return Math.round(((local - EPOCH) / 86400000) * 1e8) / 1e8
}

export function serialToIso(serial: number): string {
  const ms = Math.round(serial * 86400000) + EPOCH
  const u = new Date(ms)
  return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), u.getUTCHours(), u.getUTCMinutes(), u.getUTCSeconds()).toISOString()
}

function parseDateCell(v: Cell): string | null {
  if (v === null || v === undefined || v === '') return null
  if (typeof v === 'number') return serialToIso(v)
  const s = String(v).trim()
  const uk = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/)
  if (uk) return new Date(+uk[3], +uk[2] - 1, +uk[1], +(uk[4] ?? 0), +(uk[5] ?? 0)).toISOString()
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

// ---------- Cell codecs ----------
const toNum = (v: Cell): number | null => {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.').trim())
  return Number.isFinite(n) ? n : null
}
const splitList = (v: Cell) =>
  String(v ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)

const MUSCLE_SET = new Set<string>(MUSCLES)
const toMuscle = (s: string) => s.toLowerCase().replace(/[\s-]+/g, '_')

function decode(kind: Kind, v: Cell): unknown {
  switch (kind) {
    case 'text':
      return v === null || v === undefined ? '' : String(v)
    case 'iso': {
      if (typeof v === 'number') return serialToIso(v)
      return parseDateCell(v) ?? ''
    }
    case 'num':
      return toNum(v) ?? 0
    case 'num?':
      return toNum(v)
    case 'int':
      return Math.round(toNum(v) ?? 0)
    case 'bool':
      return v === true || String(v).trim().toUpperCase() === 'TRUE'
    case 'list':
      return splitList(v)
    case 'muscles':
      return splitList(v).map(toMuscle).filter((m) => MUSCLE_SET.has(m)) as Muscle[]
    case 'json':
      try {
        return JSON.parse(String(v ?? ''))
      } catch {
        return undefined // invalid hand edit: caller keeps the local version
      }
    case 'date':
    case 'date?':
      return parseDateCell(v)
  }
}

function encode(kind: Kind, v: unknown): Cell {
  switch (kind) {
    case 'text':
    case 'iso':
      return v === null || v === undefined ? '' : String(v)
    case 'num':
    case 'int':
      return typeof v === 'number' ? v : 0
    case 'num?':
      return typeof v === 'number' ? v : ''
    case 'bool':
      return Boolean(v)
    case 'list':
    case 'muscles':
      return Array.isArray(v) ? v.join(', ') : ''
    case 'json':
      return JSON.stringify(v ?? null)
    case 'date':
    case 'date?':
      return typeof v === 'string' && v ? isoToSerial(v) : ''
  }
}

export function toRow(spec: TableSpec, record: Record<string, unknown>): Row {
  return spec.columns.map((col) => encode(col.kind, record[col.field ?? col.name]))
}

export type Decoded = { ok: true; record: Record<string, unknown> } | { ok: false; reason: string }

export function fromRow(spec: TableSpec, row: Row): Decoded {
  const record: Record<string, unknown> = {}
  spec.columns.forEach((col, i) => {
    record[col.field ?? col.name] = decode(col.kind, row[i])
  })
  const key = record[spec.key]
  if (!key || typeof key !== 'string') return { ok: false, reason: `missing ${spec.key}` }
  for (const col of spec.columns) if (col.kind === 'json' && record[col.field ?? col.name] === undefined) return { ok: false, reason: `invalid JSON in ${col.name}` }
  return { ok: true, record }
}

/** Stable fingerprint of a row's content, after normalising through decode/encode. */
export function rowHash(spec: TableSpec, record: Record<string, unknown>): string {
  const s = JSON.stringify(toRow(spec, record))
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(16) + ':' + s.length
}

/** Which columns are safe to change by hand in the Sheet. Shown in the README. */
export const SAFE_TO_EDIT: Record<string, string[]> = {
  Equipment: ['name', 'weight_kg', 'quantity', 'deleted'],
  Exercises: ['name', 'primary_muscles', 'secondary_muscles', 'form_cues', 'track_1rm', 'deleted'],
  Routines: ['name', 'deleted (definition_json only if you keep it valid JSON)'],
  Sessions: ['notes', 'deleted'],
  Sets: ['actual_reps', 'weight_kg', 'rpe', 'feel', 'notes', 'deleted'],
  Health: ['duration_s', 'temperature_c', 'feel', 'notes', 'deleted'],
  Body: ['date', 'weight_kg', 'height_cm', 'any measurement column', 'notes', 'deleted'],
  Settings: ['value'],
}
