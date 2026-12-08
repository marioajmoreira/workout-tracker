import Dexie, { type Table } from 'dexie'
import type { BodyEntry, Equipment, Exercise, HealthSession, OutboxEntry, Routine, Session, SetLog, SettingRow, TableName } from '../domain/types'

/** Per-row bookkeeping for sync: what the row looked like the last time we saw it in the Sheet. */
export interface RowMeta {
  table: TableName
  id: string
  /** Hash of the row's synced columns as last pulled/pushed. Used to detect hand edits in the Sheet. */
  hash: string
  /** The row's updated_at at that moment. Content changing without updated_at changing = a hand edit. */
  updated_at: string
}

export interface KV {
  key: string
  value: unknown
}

export class WorkoutDB extends Dexie {
  equipment!: Table<Equipment, string>
  exercises!: Table<Exercise, string>
  routines!: Table<Routine, string>
  sessions!: Table<Session, string>
  sets!: Table<SetLog, string>
  settings!: Table<SettingRow, string>
  health!: Table<HealthSession, string>
  body!: Table<BodyEntry, string>
  outbox!: Table<OutboxEntry, number>
  rowMeta!: Table<RowMeta, [TableName, string]>
  /** Device-local values that never sync (spreadsheetId, device name, seeded flag). */
  kv!: Table<KV, string>

  constructor(name = 'workout-tracker') {
    super(name)
    this.version(1).stores({
      equipment: 'id, profile, type, updated_at',
      exercises: 'id, name, equipment_type, updated_at',
      routines: 'id, name, updated_at',
      sessions: 'id, routine_id, started_at, updated_at',
      sets: 'id, session_id, exercise_id, date, [exercise_id+date], updated_at',
      settings: 'key',
      outbox: '++seq, [table+id]',
      rowMeta: '[table+id]',
      kv: 'key',
    })
    // v2: sauna and cold plunge sessions.
    this.version(2).stores({ health: 'id, type, started_at, updated_at' })
    // v3: body weight and measurements.
    this.version(3).stores({ body: 'id, date, updated_at' })
  }
}

export const db = new WorkoutDB()
